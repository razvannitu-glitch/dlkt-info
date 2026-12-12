import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {handleNewsPage} from '../.build/api/news-page.js';
import {LOCALES} from '../.build/src/i18n/locale.js';
import {NEWSROOM_MAX_BYTES, newsroomRevisionPayload, parseNewsroomReadings} from '../.build/src/iceo/newsroom-readings.js';

const base = '/api/news-page?view=readings&lang=';
const archived = JSON.parse(readFileSync(new URL('../src/iceo/reviewed-originals.fr.json',import.meta.url)));
const french = {version:1,locale:'fr',rows:archived};
const example = archived[0];
const reply = (body,options={}) => new Response(body,{headers:{'Content-Type':'text/plain; charset=utf-8'},...options});
const data = snapshot => reply(JSON.stringify(snapshot));
function resign(row,locale='fr') {
  return {...row,revision:locale+'-'+createHash('sha256').update(newsroomRevisionPayload(row)).digest('hex').slice(0,24)};
}
async function call(url,fetcher,{method='GET',headers={}}={}) {
  const response = {statusCode:0,headers:{},setHeader(key,value){this.headers[key]=value;},end(body){this.body=body;}};
  await handleNewsPage({url,method,headers},response,null,Date.now,fetcher);
  return response;
}

test('all supported languages accept independently published empty snapshots',async()=>{
  for(const {code:locale} of LOCALES){
    const snapshot={version:1,locale,rows:[]};
    const r=await call(base+locale,async (url,options)=>{
      assert.equal(url,'https://raw.githubusercontent.com/razvannitu-glitch/dlkt-info/refs/heads/dlkt-newsroom/readings/'+locale+'.json');
      assert.equal(options.credentials,'omit');
      assert.equal(options.redirect,'error');
      assert.ok(options.signal instanceof AbortSignal);
      return data(snapshot);
    });
    assert.equal(r.statusCode,200);
    assert.deepEqual(JSON.parse(r.body),snapshot);
    assert.equal(r.headers['Cache-Control'],'public, max-age=0, s-maxage=30, must-revalidate');
  }
});

test('published singleton batches and a complete story can use the same read service',async()=>{
  const story=resign({...example,key:'story:'+'a'.repeat(64)});
  const snapshot={...french,rows:[...archived,story]};
  const r=await call(base+'fr',async()=>data(snapshot));
  assert.equal(r.statusCode,200);
  assert.deepEqual(JSON.parse(r.body),snapshot);
  const head=await call(base+'fr',async(_url,options)=>{
    assert.deepEqual(Object.keys(options.headers),['Accept']);
    assert.equal(options.method,'GET');
    return data(snapshot);
  },{method:'HEAD',headers:{authorization:'Bearer test',cookie:'test=1'}});
  assert.equal(head.statusCode,200); assert.equal(head.body,''); assert.equal(head.headers['Cache-Control'],'no-store');
});

test('overlapping readers share an upstream read per language and can immediately see a later correction',async()=>{
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  const reads=[];
  const fetcher=async url=>{
    const locale=url.endsWith('/fr.json')?'fr':'ro';
    reads.push(locale);
    await gate;
    return data(locale==='fr'&&reads.filter(value=>value==='fr').length===1?french:{version:1,locale,rows:[]});
  };
  const readers=Array.from({length:12},(_,index)=>call(base+'fr',fetcher,index===0?{method:'HEAD',headers:{cookie:'fixture=1'}}:{}));
  const romanian=call(base+'ro',fetcher);
  release();
  const replies=await Promise.all(readers);
  assert.deepEqual(reads.sort(),['fr','ro']);
  assert.equal(replies[0].body,'');assert.equal(replies[0].headers['Cache-Control'],'no-store');
  for(const reply of replies.slice(1)){assert.equal(reply.statusCode,200);assert.deepEqual(JSON.parse(reply.body),french);}
  assert.deepEqual(JSON.parse((await romanian).body),{version:1,locale:'ro',rows:[]});
  assert.deepEqual(JSON.parse((await call(base+'fr',fetcher)).body),{version:1,locale:'fr',rows:[]});
  assert.equal(reads.length,3);
});

test('an invalid shared reading response releases the language for a clean retry',async()=>{
  let count=0;
  const fetcher=async()=>++count===1?data({...french,locale:'ro'}):data(french);
  const rejected=await Promise.all([call(base+'fr',fetcher),call(base+'fr',fetcher)]);
  assert.deepEqual(rejected.map(result=>result.statusCode),[503,503]);
  assert.ok(rejected.every(result=>result.headers['Cache-Control']==='no-store'));
  assert.equal((await call(base+'fr',fetcher)).statusCode,200);
  assert.equal(count,2);
});

test('caller-controlled addresses, selectors, mixed query modes and writes cannot choose an upstream',async()=>{
  let calls=0;
  const fetcher=async()=>{calls++;return data(french);};
  for(const url of [base+'bad',base+'FR',base+'fr&city=123',base+'fr&sources=invalid',base+'fr&cursor=token',
    base+'fr&lang=ro',base+'fr&view=readings',base+'fr&url=https://example.org','/api/news-page?view=readings',
    '/api/news-page?view=other&lang=fr',base+'..%2Fprivate',base+'fr#fragment']){
    const r=await call(url,fetcher);assert.equal(r.statusCode,400);assert.equal(r.headers['Cache-Control'],'no-store');
  }
  assert.equal((await call(base+'fr',fetcher,{method:'POST'})).statusCode,405);
  assert.equal(calls,0);
});

test('refusals, timeout, malformed data, excessive payload and wrong language remain distinct from valid empty',async()=>{
  const brokenFetch=async()=>{throw new DOMException('Deadline','TimeoutError');};
  for(const fetcher of [brokenFetch,async()=>reply('missing',{status:404}),
    async()=>reply('',{status:302,headers:{location:'https://example.org'}}),async()=>reply('{bad'),
    async()=>reply('x',{headers:{'content-type':'text/plain','content-length':String(NEWSROOM_MAX_BYTES+1)}}),
    async()=>reply(' '.repeat(NEWSROOM_MAX_BYTES+1)),async()=>reply(new Uint8Array([0xff])),
    async()=>reply('{}',{headers:{'content-type':'text/html'}}),async()=>data({...french,locale:'en'}),
    async()=>data({...french,rows:[{...example,summary:'Modified without a new review revision.'}]})]){
    const r=await call(base+'fr',fetcher);
    assert.equal(r.statusCode,503);assert.deepEqual(JSON.parse(r.body),{error:'NEWSROOM_READINGS_UNAVAILABLE'});
    assert.equal(r.headers['Cache-Control'],'no-store');
  }
});

test('every row must identify its exact original and unique editorial evidence',()=>{
  for(const invalid of [null, {...french,rows:null}, {...french,version:2}, {...french,extra:true},
    {...french,rows:[example,example]}, {...french,rows:[...Array(2049).fill(example)]}]){
    assert.equal(parseNewsroomReadings(invalid,'fr'),null);
  }
  for(const change of [{key:'story:'+ '0'.repeat(63)}, {key:'unknown'}, {evidenceSha256:'x'},
    {revision:'ro-'+ '1'.repeat(24)}, {revision:'fr-example'}, {summary:example.title},
    {url:'https://example.org/#fragment'}, {evidence:[]}, {evidence:[{url:'https://other.example/a',note:'unbound'}]},
    {evidence:[...example.evidence,example.evidence[0]]}, {evidence:[{url:'https://user:pwd@example.org/',note:'info'}]},
    {evidence:[{url:'javascript:alert(0)',note:'info'}]}, {summary:'line\nbreak'}]) {
    assert.equal(parseNewsroomReadings({...french,rows:[{...example,...change}]},'fr'),null);
  }
});

test('prepared catalogue verifies actual title and summary and reports omissions without changing legacy delivery',async()=>{
 const romanian={title:'Consiliul local a aprobat un nou plan pentru transportul public după o dezbatere îndelungată.',
  summary:'Locuitorii vor beneficia de servicii suplimentare de transport public în cadrul noului program de investiții.'};
 const english={title:'The city council approved a new public transport plan after a lengthy debate on Tuesday.',
  summary:'Local residents will receive additional public transport services under the new investment programme.'};
 const patches=[romanian,english,{...romanian,summary:english.summary},{...romanian,summary:'DLKT'}];
 const rows=patches.map((fields,index)=>resign({...example,...fields,key:'article:'+String(index+1).repeat(24)},'ro'));
 let upstream={version:1,locale:'ro',rows},calls=0;
 const fetcher=async()=>{calls++;return data(upstream);};
 const prepared=base+'ro&prepared=1';
 const [old,first,second]=await Promise.all([call(base+'ro',fetcher),call(prepared,fetcher),call(prepared,fetcher)]);
 assert.equal(calls,1);assert.deepEqual(JSON.parse(old.body),upstream);
 for(const r of [first,second]){
  assert.equal(r.statusCode,200);
  assert.deepEqual(JSON.parse(r.body),{...upstream,rows:[rows[0]]});
  assert.equal(r.headers['X-DLKT-Catalog-Rows'],'4');assert.equal(r.headers['X-DLKT-Prepared-Rows'],'1');
 }
 assert.equal(old.headers['X-DLKT-Prepared-Rows'],undefined);
 // Same key but changed editorial revision must not reuse language readiness.
 const changed=resign({...rows[0],...english},'ro');
 upstream={...upstream,rows:[changed]};
 const corrected=await call(prepared,fetcher);
 assert.deepEqual(JSON.parse(corrected.body),{...upstream,rows:[]});
 assert.equal(corrected.headers['X-DLKT-Catalog-Rows'],'1');assert.equal(corrected.headers['X-DLKT-Prepared-Rows'],'0');
 assert.equal(calls,2);
 for(const url of [base+'ro&prepared=0',prepared+'&prepared=1',prepared+'&city=683506',prepared+'&lang=fr']){
  assert.equal((await call(url,fetcher)).statusCode,400);
 }
 assert.equal(calls,2);
});
