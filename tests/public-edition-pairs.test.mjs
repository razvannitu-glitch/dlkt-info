import test from 'node:test';
import assert from 'node:assert/strict';
import {publicJson} from '../scripts/qa-public-city.mjs';

test('the public edition observer negotiates the same complete-source pairs as the reader on every page',async t=>{
 const seen=[];
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  seen.push([url.pathname,new Headers(init.headers).get('X-DLKT-Edition-Pairs')]);
  return Response.json({ok:true});
 });
 for(const path of ['/api/news-page?readingFields=3','/api/news-page?cursor=abc&readingFields=3','/api/news-page?sources=abc','/api/news-page?readingFields=2','/api/places?id=683506'])await publicJson(path,256);
 assert.deepEqual(seen,[['/api/news-page','1'],['/api/news-page','1'],['/api/news-page',null],['/api/news-page',null],['/api/places',null]]);
});
