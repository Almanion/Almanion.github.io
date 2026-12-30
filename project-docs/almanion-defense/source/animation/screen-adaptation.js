/* Two actual responsive layouts of the same offline DOM, at its own breakpoints.
   The wide view is prepared once. Each viewport keeps a constant CSS width
   as the camera travels; transforms never squeeze or stretch the type. */
const ScreenAdaptation=(()=>{
 const phone={x:1284,y:123,w:554,h:862,z:554/390,tx:0,ty:0,panel:0};
 let comparison,wide,wideFrame;
 async function init(){
  resetUI(14);hide('demo-note',true);
  comparison=document.createElement('section');comparison.id='reader-comparison';comparison.hidden=true;
  comparison.setAttribute('aria-label','Один конспект в двух размерах');
  const label=document.createElement('h2');label.textContent='Один конспект на двух экранах';
  wide=document.createElement('div');wide.className='wide-reader';
  const chrome=$('chrome').cloneNode(true);chrome.className='navigation-chrome';chrome.removeAttribute('id');
  chrome.querySelector('#address').textContent='almanion.github.io/physics-10.html';
  chrome.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
  const vp=document.createElement('div');vp.className='navigation-viewport';
  wideFrame=document.createElement('iframe');wideFrame.setAttribute('sandbox','allow-same-origin');wideFrame.title='Тот же раздел физики на широком экране';
  wideFrame.style.cssText='width:1120px;height:698px;opacity:1';
  const ready=new Promise(r=>wideFrame.onload=()=>{if(wideFrame.contentDocument.getElementById(TOPIC))r()});
  wide.append(chrome,vp);vp.append(wideFrame);comparison.append(label,wide);$('stage').append(comparison);
  wideFrame.srcdoc='<!doctype html>'+frames.physics.contentDocument.documentElement.outerHTML;
  await ready;
  const d=wideFrame.contentDocument;
  d.querySelector('#accountBtn').outerHTML=ACCOUNT_EXAMPLE.avatar;
  comparison.hidden=false;comparison.style.visibility='hidden';
  await d.fonts.ready;wideFrame.contentWindow.scrollTo(0,Math.max(0,d.querySelector('#'+TOPIC+' h3').getBoundingClientRect().top-135));
  const selected=d.querySelector(TOC);let n=selected.parentElement;
  while(n&&n!==d.body){
   if(n.scrollHeight>n.clientHeight+10&&/auto|scroll/.test(d.defaultView.getComputedStyle(n).overflowY)){
    n.scrollTop+=selected.getBoundingClientRect().top-n.getBoundingClientRect().top-.45*n.clientHeight;
   }n=n.parentElement;
  }
  comparison.style.visibility='';comparison.hidden=true;
 }
 function state(s){
  if(!comparison)return;
  comparison.hidden=s!==28;comparison.style.opacity='';comparison.style.transform='';
 }
 function presence(t){
  comparison.hidden=t<=0;
  comparison.style.opacity=t;comparison.style.transform='translate3d('+((t-1)*72)+'px,0,0)';
 }
 async function transition(to){
  const from=step,forward=to===28,site=$('site'),panel=$('panel'),src={...cursor};
  Cosmos.holdFlight(from);
  let snapshot;
  try{
   if(forward){
    snapshot=await navigationSurface();snapshot.root.style.visibility='hidden';
   }
   const end=forward?{x:phone.x+phone.w-96,y:phone.y+527}:{...cursor};
   const ms=1460,mix=(a,b,t)=>a+(b-a)*t,smooth=Cosmos.volume.smooth;
   if(!forward){await direct(to);Object.assign(end,cursor);snapshot=await navigationSurface();await direct(from);}
   const foreground=snapshot.root;
   foreground.style.transformOrigin='0 50%';foreground.style.visibility='visible';
   if(!forward){mathState(to);NebulaJourney.checkpoint(to);$('stage').dataset.nebulaActive='true';}
   if(forward){
    resetUI(to);await layout(to,false);
    // Keep the overview intact until it has left the projection.
    mathState(from);NebulaJourney.checkpoint(from);
   }
   for(const node of [site,comparison,panel,foreground])node.style.willChange='transform,opacity';
   $('focus').style.opacity=0;
   const update=raw=>{
    const p=forward?raw:1-raw,q=smooth(p),out=smooth((p-.02)/.46),show=smooth((p-.275)/.50);
    foreground.style.opacity=String(1-out);foreground.style.transform=`translateX(${-78*out}px) scale(${1-.08*out})`;
    panel.style.opacity=String(1-smooth(p/.32));panel.style.transform='translateX('+(47*out)+'px)';
    presence(show);site.style.opacity=String(smooth((p-.42)/.43));
    site.style.transform=`translateX(${100*(1-q)}px) scale(${.82+q*.18})`;
    Object.assign(cursor,OpeningGuidance.path(src,end,raw,forward?70:-70));paintCursor();
    Cosmos.setFlight(raw,mix(780,960,q),540,!forward,{from,to,duration:ms/1000,external:true,start:0,span:1,jump:false});Cosmos.paintFlight();
   };
   update(0);await tween(ms,update,true);
  }finally{
   snapshot?.release();
   for(const n of [site,comparison,panel])n.style.willChange='';
   await direct(to);Cosmos.finishFlight();
  }
 }
 return{init,state,presence,transition,phone};
})();
