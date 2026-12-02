import test from 'node:test';
import assert from 'node:assert/strict';
import {assertFiniteProgress} from '../scripts/qa-card-motion.mjs';

// These are assertion-boundary fixtures, not browser observations. Native
// playback and detached-node evidence still have to pass the offline browser QA.
function started(key='article-a',changes={}){
 return {
  key,samples:8,startTime:1_000,minTime:0,maxTime:96,minY:1,maxY:8,
  progress:96,movement:7,pendingAtFirstSample:true,readyState:'resolved',readyError:null,
  cancelled:false,detachedOnCancel:false,duration:240,iterations:1,fill:'none',
  easing:'cubic-bezier(0.22, 1, 0.36, 1)',
  keyframes:[
   {offset:0,transform:'translateY(8px)',opacity:.94},
   {offset:1,transform:'translateY(0px)',opacity:1},
  ],
  ...changes,
 };
}
function aborted(key='article-a',changes={}){
 return started(key,{
  samples:1,startTime:null,minTime:0,maxTime:0,minY:8,maxY:8,progress:0,movement:0,
  pendingAtFirstSample:true,readyState:'rejected',readyError:'AbortError',
  cancelled:true,detachedOnCancel:true,...changes,
 });
}
function report(records,mobile=true,changes={}){
 const width=mobile?390:1440;
 return {
  label:'native-guard-fixture',frames:24,elapsed:420,expired:false,records,
  media:{coarse:mobile,noHover:mobile,reduced:false,touchPoints:mobile?1:0},
  activeEffects:0,documentWidth:width,viewportWidth:width,...changes,
 };
}
function rejects(records,message){
 assert.throws(()=>assertFiniteProgress(report(records),{mobile:true}),{code:'ERR_ASSERTION'},message);
}

for(const mobile of [true,false]){
 test('native guard accepts one normally progressing '+(mobile?'mobile':'desktop')+' effect',()=>{
  const effect=started('article-a',{pendingAtFirstSample:false});
  assert.strictEqual(assertFiniteProgress(report([effect],mobile),{mobile}),effect);
 });
}

test('native guard accepts a finite zero timeline start and the exact time/sample minimum',()=>{
 const effect=started('article-a',{
  startTime:0,samples:3,minTime:0,maxTime:32,progress:32,minY:7.4,maxY:8,movement:.6,
 });
 assert.strictEqual(assertFiniteProgress(report([effect]),{mobile:true}),effect);
});

test('native guard accepts one proven pre-start detach followed by its progressing replacement',()=>{
 const first=aborted(),replacement=started('article-a',{startTime:1_200});
 assert.strictEqual(assertFiniteProgress(report([first,replacement]),{mobile:true}),replacement);
});

test('native guard applies the retry allowance independently to each story identity',()=>{
 const first=aborted('article-a'),other=started('article-b'),replacement=started('article-a');
 assert.strictEqual(assertFiniteProgress(report([first,other,replacement]),{mobile:true}),other);
});

const missingAbortEvidence=[
 ['pending state was false at the first observation',{pendingAtFirstSample:false}],
 ['pending state was not observed',{pendingAtFirstSample:undefined}],
 ['the original ready promise is still pending',{readyState:'pending'}],
 ['the original ready promise resolved',{readyState:'resolved'}],
 ['the ready rejection was not AbortError',{readyError:'TypeError'}],
 ['the ready rejection has no error name',{readyError:null}],
 ['no native cancellation event was observed',{cancelled:false}],
 ['cancellation did not detach the original node',{detachedOnCancel:false}],
 ['detachment was not observed',{detachedOnCancel:undefined}],
 ['the original acquired a finite native start time',{startTime:900}],
 ['the original has an invalid timeline value',{startTime:Number.NaN}],
 ['the original start time was not observed as null',{startTime:undefined}],
 ['the original clock was already above zero',{minTime:1,maxTime:1}],
 ['the original clock advanced',{maxTime:1,progress:1}],
 ['the original transform moved',{minY:7.9,movement:.1}],
];
for(const [reason,changes]of missingAbortEvidence){
 test('native guard rejects a claimed pre-start retry when '+reason,()=>{
  rejects([aborted('article-a',changes),started('article-a')],reason);
 });
}

test('native guard rejects a cancelled card with no progressing successor',()=>{
 rejects([aborted()],'an aborted original alone cannot prove that the user saw motion');
});

test('native guard cannot borrow another story progress to excuse an aborted identity',()=>{
 rejects([aborted('article-a'),started('article-b')],'the replacement must have the same stable identity');
});

const insufficientReplacement=[
 ['fewer than three effect samples',{samples:2}],
 ['less than 32 ms of native progress',{maxTime:31,progress:31}],
 ['exactly 0.5 px of movement',{minY:7.5,movement:.5}],
 ['no transform movement',{minY:8,movement:0}],
 ['no finite native start time',{startTime:null}],
 ['a pending native ready promise',{readyState:'pending'}],
 ['a rejected native ready promise',{readyState:'rejected',readyError:'AbortError'}],
];
for(const [reason,changes]of insufficientReplacement){
 test('native guard rejects a retry successor with '+reason,()=>{
  // The independent card deliberately proves global progress. The original's
  // own replacement must meet every condition; another card cannot mask it.
  rejects([aborted('article-a'),started('article-a',changes),started('article-b')],reason);
 });
}

test('native guard rejects a normal effect that never proves movement',()=>{
 rejects([started('article-a',{minY:8,movement:0})],'a definition and elapsed time are not visible movement');
});

test('native guard rejects an animation replay after the first native effect already started',()=>{
 rejects([started('article-a'),started('article-a',{startTime:1_500})],'two started effects are not a pre-start retry');
});

test('native guard rejects a second started effect even when the first had too few samples',()=>{
 rejects([started('article-a',{samples:1,maxTime:0,progress:0,minY:8,movement:0}),started('article-a')],
  'a started effect cannot regain retry credit by lacking frame evidence');
});

test('native guard rejects retry credit fabricated by an abort after a successful effect',()=>{
 rejects([started('article-a'),aborted('article-a')],
  'the confirmed abort must precede the progressing replacement in observation order');
});

test('native guard rejects more than two attempts for one identity even when both aborts are proven',()=>{
 rejects([aborted('article-a'),aborted('article-a'),started('article-a')],
  'repeated pre-start cancellations cannot create an unbounded retry path');
});

test('native guard rejects a third attempt after a valid retry already progressed',()=>{
 rejects([aborted('article-a'),started('article-a'),started('article-a',{startTime:1_500})],
  'a successful replacement consumes the per-identity retry allowance');
});

const changedDefinition=[
 ['duration',{duration:241}],
 ['iteration count',{iterations:2}],
 ['retained fill',{fill:'forwards'}],
 ['easing',{easing:'linear'}],
 ['entry displacement',{keyframes:[
  {offset:0,transform:'translateY(9px)',opacity:.94},
  {offset:1,transform:'translateY(0px)',opacity:1},
 ]}],
 ['entry opacity',{keyframes:[
  {offset:0,transform:'translateY(8px)',opacity:0},
  {offset:1,transform:'translateY(0px)',opacity:1},
 ]}],
];
for(const [reason,changes]of changedDefinition){
 test('native guard retains the shipped '+reason+' requirement on an otherwise progressing retry',()=>{
  rejects([aborted('article-a'),started('article-a',changes)],reason);
 });
}

test('native guard cannot accept a progressing effect from an expired capture',()=>{
 assert.throws(()=>assertFiniteProgress(report([started()],true,{expired:true}),{mobile:true}),{code:'ERR_ASSERTION'});
});

test('native guard still requires real mobile pointer and hover media',()=>{
 const trace=report([started()],true);
 trace.media={coarse:false,noHover:false,reduced:false,touchPoints:0};
 assert.throws(()=>assertFiniteProgress(trace,{mobile:true}),{code:'ERR_ASSERTION'});
});

test('native guard cannot use a reduced-motion capture as positive animation evidence',()=>{
 const trace=report([started()],true);
 trace.media.reduced=true;
 assert.throws(()=>assertFiniteProgress(trace,{mobile:true}),{code:'ERR_ASSERTION'});
});

test('native guard retains the horizontal-overflow failure',()=>{
 assert.throws(()=>assertFiniteProgress(report([started()],true,{documentWidth:393}),{mobile:true}),{code:'ERR_ASSERTION'});
});
