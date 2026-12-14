import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyMobileTailReplay} from '../scripts/qa-mobile-tail-replay.mjs';

test('mobile tail replay binds the single shipped continuation owner including optional native input',async()=>{
 const browserSource=readFileSync(new URL('../source/public/iceo.js',import.meta.url),'utf8');
 let opened=0;
 const openIsolated=async()=>{opened++;throw Error('CONTROLLED_BROWSER_BOUNDARY');};
 await assert.rejects(verifyMobileTailReplay({openIsolated,evaluate:()=>assert.fail('browser boundary not entered'),browserSource}),/CONTROLLED_BROWSER_BOUNDARY/);
 assert.equal(opened,1,'extraction must reach the isolated real-browser boundary');
 await assert.rejects(verifyMobileTailReplay({openIsolated,evaluate:()=>assert.fail(),browserSource:browserSource+'\nasync function showNewsPage(extra) {}'}),/strictly equal|present exactly once/);
 assert.equal(opened,1,'a second owner must be rejected before browser interaction');
});
