/** Captured before the initiating observer removes its touch listeners. */
export interface NewsScrollInput {
 readonly touch:Readonly<{x:number;y:number}>|null;
}
export interface NewsScrollSettlement {
 active():boolean;
 complete(reveal:()=>void):boolean;
 cancel():void;
}
const QUIET_SCROLL_MS=100;
const activeSettlements=new WeakMap<Window,()=>void>();
/** Owns presentation only. The caller commits a validated duplicate checkpoint
 * before complete(); this helper never starts or repeats a continuation. */
export function beginNewsScrollSettlement(view:Window,input:NewsScrollInput,ownsAction:()=>boolean):NewsScrollSettlement {
 activeSettlements.get(view)?.();
 const doc=view.document;
 let touch=input.touch?{...input.touch}:null,touchConfirmed=input.touch!==null,startedWithTouch=input.touch!==null,closed=false,reveal:(()=>void)|null=null,timer:number|null=null,lastMotion=view.performance.now();
 const cancel=():void=>{
  if(closed)return;closed=true;reveal=null;
  if(activeSettlements.get(view)===cancel)activeSettlements.delete(view);
  if(timer!==null){view.clearTimeout(timer);timer=null;}
  view.removeEventListener('scroll',scroll,true);view.removeEventListener('touchmove',move,true);view.removeEventListener('touchend',end,true);
  view.removeEventListener('touchcancel',cancelTouch,true);view.removeEventListener('touchstart',start,true);view.removeEventListener('pointerdown',pointer,true);
  view.removeEventListener('wheel',wheel,true);view.removeEventListener('keydown',newInput,true);view.removeEventListener('click',newInput,true);
  view.removeEventListener('focusin',newInput,true);view.removeEventListener('blur',cancel,true);view.removeEventListener('pagehide',cancel,true);
  doc.removeEventListener('visibilitychange',visibility,true);
 };
 const active=():boolean=>{
  if(closed)return false;
  let owned=false;try{owned=ownsAction();}catch{cancel();return false;}
  if(!owned||doc.visibilityState!=='visible'||doc.querySelector('dialog[open]')){cancel();return false;}
  return true;
 };
 const schedule=():void=>{
  if(timer!==null){view.clearTimeout(timer);timer=null;}
  if(!active()||!reveal||touch!==null)return;
  const remaining=QUIET_SCROLL_MS-(view.performance.now()-lastMotion);
  if(remaining>0){timer=view.setTimeout(schedule,remaining);return;}
  const complete=reveal;cancel();complete();
 };
 const motion=():void=>{lastMotion=view.performance.now();schedule();};
 const scroll=():void=>{if(active())motion();};
 const interactive=(event:Event):boolean=>event.target instanceof Element
  &&event.target.closest('dialog,[role="dialog"],[role="alertdialog"],input,textarea,select,[contenteditable],[role="textbox"],[role="listbox"],[role="combobox"]')!==null;
 // Another swipe can continue the same pending scan. Hold presentation until
 // that touch also ends; its first upward/sideways motion still cancels it.
 const start=(event:TouchEvent):void=>{
  if(!event.isTrusted||!active())return;
  const point=event.touches.length===1?event.touches[0]:undefined;
  if(!point||!Number.isFinite(point.clientX)||!Number.isFinite(point.clientY)||event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||interactive(event)){cancel();return;}
  startedWithTouch=true;touchConfirmed=false;touch={x:point.clientX,y:point.clientY};motion();
 };
 const pointer=(event:PointerEvent):void=>{if(event.isTrusted&&event.pointerType!=='touch')cancel();};
 const move=(event:TouchEvent):void=>{
  if(!event.isTrusted||!active())return;
  const point=event.touches.length===1?event.touches[0]:undefined;
  if(!touch||!point||event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||interactive(event)){cancel();return;}
  const down=touch.y-point.clientY,sideways=Math.abs(touch.x-point.clientX);
  if(Math.max(Math.abs(down),sideways)<8)return;
  if(down<=0||sideways>down){cancel();return;}
  touchConfirmed=true;touch={x:point.clientX,y:point.clientY};motion();
 };
 const end=(event:TouchEvent):void=>{
  if(!event.isTrusted||!active())return;
  if(event.defaultPrevented||event.touches.length!==0||touch!==null&&!touchConfirmed){cancel();return;}
  touch=null;motion();
 };
 const cancelTouch=(event:TouchEvent):void=>{if(event.isTrusted)cancel();};
 const wheel=(event:WheelEvent):void=>{
  if(!event.isTrusted||!active())return;
  if(startedWithTouch||event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||interactive(event)
   ||event.deltaY<=0||Math.abs(event.deltaX)>event.deltaY){cancel();return;}
  motion();
 };
 const newInput=(event:Event):void=>{if(event.isTrusted)cancel();};
 const visibility=():void=>{if(doc.visibilityState!=='visible')cancel();};
 if(touch&&(!Number.isFinite(touch.x)||!Number.isFinite(touch.y)))cancel();
 if(active()){
  activeSettlements.set(view,cancel);
  const options={capture:true,passive:true};
  view.addEventListener('scroll',scroll,options);view.addEventListener('touchmove',move,options);view.addEventListener('touchend',end,options);
  view.addEventListener('touchcancel',cancelTouch,options);view.addEventListener('touchstart',start,options);view.addEventListener('pointerdown',pointer,options);
  view.addEventListener('wheel',wheel,options);view.addEventListener('keydown',newInput,options);view.addEventListener('click',newInput,options);
  view.addEventListener('focusin',newInput,options);view.addEventListener('blur',cancel,options);view.addEventListener('pagehide',cancel,options);
  doc.addEventListener('visibilitychange',visibility,options);
 }
 return {active,cancel,complete(callback:()=>void):boolean{
  if(!active()||reveal!==null)return false;
  reveal=callback;schedule();return true;
 }};
}
