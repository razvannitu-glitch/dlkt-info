import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {authenticationEmailRedirect} from '../.build/src/identity/email-locale.js';
import {PUBLIC_ORIGIN} from '../.build/src/share/link.js';
import {LOCALES} from '../.build/src/i18n/catalog.js';

const canonical='https://www.dlkt.info';
const retired=/www\.dlkt\.ee|info\.dlkt\.ee/u;
function files(dir){
 return readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
  const path=join(dir,entry.name);return entry.isDirectory()?files(path):entry.isFile()&&/\.(?:ts|mjs|js|html|json|webmanifest)$/u.test(entry.name)?[path]:[];
 });
}

test('active source, served page templates and OTP template contain no retired INFO link',()=>{
 for(const path of [...files('src'),...files('api'),...files('templates'),...files('public').filter(path=>/\.html$/u.test(path))]){
  assert.doesNotMatch(readFileSync(path,'utf8').replaceAll('\\',''),retired,path);
 }
 assert.equal(PUBLIC_ORIGIN,canonical);
 for(const locale of LOCALES)assert.equal(authenticationEmailRedirect(locale.code),canonical+'/account?lang='+encodeURIComponent(locale.code));
});

test('legacy-host rules redirect every path to the single canonical origin without replacing the query',()=>{
 const config=JSON.parse(readFileSync('vercel.public.json','utf8'));
 const aliases=['www.dlkt.ee','info.dlkt.ee','dlkt.ee','dlkt.info','dlkt-info.vercel.app'];
 const rules=config.redirects.filter(rule=>Array.isArray(rule.has)&&rule.has.some(condition=>condition.type==='host'));
 assert.equal(rules.length,aliases.length);
 for(const host of aliases){
  const matches=rules.filter(rule=>rule.has.length===1&&new RegExp('^(?:'+rule.has[0].value+')$','u').test(host));
  assert.equal(matches.length,1,host);
  const rule=matches[0];
  assert.equal(rule.source,'/:path*');assert.equal(rule.destination,canonical+'/:path*');
  assert.equal(rule.permanent,true);assert.equal(Object.hasOwn(rule,'statusCode'),false);
  assert.equal(Object.hasOwn(rule,'query'),false);
 }
 for(const host of ['www.dlkt.info','world.dlkt.ee','dlkt-fixture.vercel.app','wwwXdlktXee','www.dlkt.ee.attacker.invalid']){
  assert.equal(rules.some(rule=>new RegExp('^(?:'+rule.has[0].value+')$','u').test(host)),false,host);
 }
 assert.ok(config.redirects.some(rule=>rule.source==='/mat/:path*'&&rule.destination==='https://world.dlkt.ee/mat/:path*'),'the separate product route retains its original destination');
});

test('production attestation and operational readback retain the canonical origin and strict release gates',()=>{
 const attestation=readFileSync('../lib/production-attestation.mjs','utf8');
 assert.match(attestation,/DLKT_INFO_CONNECTIONS_ORIGIN !== 'https:\/\/www\.dlkt\.info'/u);
 assert.doesNotMatch(attestation,retired);
 const readback=readFileSync('../scripts/verify-official-readback.mjs','utf8');
 assert.match(readback,/OFFICIAL_ORIGIN='https:\/\/www\.dlkt\.info'/u);
 assert.match(readback,/receipt\.gitCommitSha===expected\.sha/u);
 assert.match(readback,/manifestSha256===manifestHash/u);
});
