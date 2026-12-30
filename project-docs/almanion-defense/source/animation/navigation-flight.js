/* The departure/arrival surfaces use the actual captured DOM, including
   viewport, theme and every scroll offset. No live site/network is involved. */
const pageForStep=s=>s<=1||s===33||s===34||s===10||s===29?'home':'physics';
const navigationCache={};
async function initNavigationCache(){
 // Keep the frame roots attached: reparenting an iframe reloads its document.
 // The CSS/fonts are parsed once under the loading screen, not during a flight.
 for(const name of ['home','physics']){
  const root=document.createElement('div');root.className='navigation-cache';root.style.cssText='position:absolute;visibility:hidden;pointer-events:none';
  const content=document.createElement('div');content.className='navigation-content';
  const chrome=$('chrome').cloneNode(true);chrome.className='navigation-chrome';chrome.removeAttribute('id');chrome.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
  const viewport=document.createElement('div');viewport.className='navigation-viewport';
  const copy=document.createElement('iframe');copy.title='Переход между страницами';copy.setAttribute('sandbox','allow-same-origin');
  const ready=new Promise(resolve=>copy.onload=()=>{if(copy.contentDocument?.body?.id==='demo-offline')resolve()});
  viewport.append(copy);content.append(chrome,viewport);root.append(content);$('stage').append(root);
  copy.srcdoc='<!doctype html>'+frames[name].contentDocument.documentElement.outerHTML;
  await ready;await copy.contentDocument.fonts.ready;navigationCache[name]={root,content,copy,chrome};
 }
}
// The KaTeX markup is immutable and already present in the spare reader.
 // Synchronise only the chrome, overlays and active article. Cloning the
 // whole body for every gesture invalidated thousands of typeset glyphs.
function syncReaderSurface(original,target){
 const sync=(src,dest)=>{
  for(const a of [...dest.attributes])if(!src.hasAttribute(a.name))dest.removeAttribute(a.name);
  for(const a of src.attributes)if(dest.getAttribute(a.name)!==a.value)dest.setAttribute(a.name,a.value);
 };
 sync(original.documentElement,target.documentElement);sync(original.body,target.body);
 const replace=['#readerRail','.sidebar','.note-reader-controls','.exp-reader-footer','#accountOverlay',ReaderStates.saved];
 for(const key of ['#settingsModal','#kcReviewOverlay','#kcSelectOverlay','#demo-note']){
  if(!original.querySelector(key)?.hidden)replace.push(key);
 }
 for(const selector of replace){
  const src=original.querySelector(selector),dest=target.querySelector(selector);
  if(!src||!dest)continue;
  const n=target.importNode(src,true);dest.replaceWith(n);
  for(const control of n.querySelectorAll('input[id],textarea[id]')){
   const input=original.getElementById(control.id);if(input)control.value=input.value;
  }
 }
 for(const selector of ['#demo-note','#kcReviewOverlay','#kcSelectOverlay','#settingsModal','.sidebar-expand-btn','.main-content']){
  const a=original.querySelector(selector),b=target.querySelector(selector);if(a&&b)sync(a,b);
 }
 const from=original.querySelectorAll('.topic,.content-section'),to=target.querySelectorAll('.topic,.content-section');
 from.forEach((s,i)=>sync(s,to[i]));
 SearchLanding.mark(target,original.documentElement.hasAttribute('data-search-hit'));
}
async function navigationSurface(name=currentPage,saved={...pose},address=$('address').textContent){
 const f=frames[name],original=f.contentDocument,{root,content,copy,chrome}=navigationCache[name];
 // Only the containers tracked by the viewer can have moved. Reading
 // scrollTop for every math glyph forced a layout before each launch.
 const offsets=[];
 for(const n of scrolled){
  if(n.ownerDocument!==original||!n.isConnected||(!n.scrollLeft&&!n.scrollTop))continue;
  const path=[];let child=n;
  while(child&&child!==original.body){const parent=child.parentElement;if(!parent)break;path.unshift(Array.prototype.indexOf.call(parent.children,child));child=parent}
  if(child===original.body)offsets.push([path,n.scrollLeft,n.scrollTop]);
 }
 const target=copy.contentDocument;
 if(name==='physics')syncReaderSurface(original,target);
 else{
  for(const a of [...target.documentElement.attributes])target.documentElement.removeAttribute(a.name);
  for(const a of original.documentElement.attributes)target.documentElement.setAttribute(a.name,a.value);
  target.body.replaceWith(target.importNode(original.body,true));
 }
 root.className='navigation-surface';root.style.cssText='';Object.assign(root.style,{left:saved.x+'px',top:saved.y+'px',width:saved.w+'px',height:saved.h+'px',visibility:'hidden'});
 content.style.cssText='';Object.assign(content.style,{width:saved.w+'px',height:saved.h+'px'});
 chrome.children[chrome.children.length-2].textContent=address;
 Object.assign(copy.style,{width:f.style.width||'1440px',height:f.style.height||'810px',opacity:1,transformOrigin:'0 0',transform:`translate(${saved.tx}px,${saved.ty}px) scale(${saved.z})`});
 for(const [path,x,y] of offsets){const n=path.reduce((parent,i)=>parent?.children[i],target.body);if(n)n.scrollTo(x,y)}copy.contentWindow.scrollTo(original.defaultView.scrollX,original.defaultView.scrollY);
 root.style.visibility='visible';
 const release=()=>{root.querySelector('.navigation-face')?.remove();root.className='navigation-cache';root.style.cssText='position:absolute;visibility:hidden;pointer-events:none';content.style.visibility='';content.style.transform='';delete root.flightBounds;delete root.dataset.phase;delete root.dataset.progress;delete root.dataset.direction;};
 return{root,content,copy,pose:saved,release};
}
function navigationHeading(node,p){
 const r=node.getBoundingClientRect(),c=node.ownerDocument.defaultView.getComputedStyle(node);
 return{x:p.x+p.tx+r.x*p.z,y:p.y+42+p.ty+r.y*p.z,size:parseFloat(c.fontSize)*p.z,line:parseFloat(c.lineHeight)*p.z,weight:parseFloat(c.fontWeight),family:c.fontFamily,color:c.color};
}
function navigationCard(){
 const candidates=['#homeQuickGrid [data-quick-id="physics-10"]','#gradePanel10 a[href="physics-10.html"]'];
 for(const selector of candidates){const n=find(selector),r=n&&box(n);if(r&&r.x>=pose.x&&r.y>=pose.y+42&&r.y+r.h<pose.y+pose.h)return{r,node:n,copy:styledClone(n),heading:n.querySelector('h2')?navigationHeading(n.querySelector('h2'),pose):null};}
 return{r:{x:pose.x+pose.w*.48,y:pose.y+pose.h*.45,w:pose.w*.25,h:pose.h*.25},node:null};
}
async function navigationFlight(target){
 const from=step,entering=currentPage==='home',clamp=x=>Math.max(0,Math.min(1,x)),soft=x=>{x=clamp(x);return x*x*(3-2*x)},mix=(a,b,t)=>a+(b-a)*t;
 const comparing=from===28||target===28;
 const guided=(from===10&&target===11)||(from===11&&target===10);
 Cosmos.holdFlight(from);
 // UI clicks belong to the ordinary route only; outline navigation has no fake click.
 if(target===11&&from===10){await prepareTarget(anchors[11]);await OpeningGuidance.press(anchors[11],OpeningGuidance.hit(anchors[11]),null,360)}
 if(target===10&&from===9){
  const logo='.sidebar-header a';
  await prepareTarget(logo);
  const r=box(logo);
  await OpeningGuidance.press(logo,{x:r.x+r.w*.58,y:r.y+r.h*.55},null,495);
 }
 const cursorDeparture={...cursor};
 let card=entering?navigationCard():null,old=await navigationSurface(),arrival=null,portal=null,sharedTitle=null;
 const hide=['panel','math-site-label','opening','connector','final','account-story','account-site-label'];
 const restoreLayers=()=>hide.forEach(id=>$(id).style.visibility=id.startsWith('account-')?(isAccountScene(target)?'visible':'hidden'):'');
 try{
  hide.forEach(id=>$(id).style.visibility='hidden');$('site').style.visibility='hidden';
  const quiet=reduced;reduced=true;
  try{step=target;resetUI(target);mathState(target);await layout(target,false);await endCursor(target);}
  finally{reduced=quiet}
  $('site').style.visibility='hidden';const cursorArrival={...cursor};Object.assign(cursor,cursorDeparture);paintCursor();linkScene(target);readingFocus(target);
  hide.forEach(id=>$(id).style.visibility='hidden');
  if(target===10||from===10){$('recent-visit').hidden=false;$('recent-visit').style.opacity=target===10?'0':'1';}
  if(comparing)QuickAccess.closing(entering?1:0);
  if(!entering)card=navigationCard();
  arrival=await navigationSurface();arrival.root.style.zIndex='9';old.root.style.zIndex='10';
  const foreground=entering?arrival:old,background=entering?old:arrival,full=foreground.pose;
  portal=foreground.root;portal.classList.add('navigation-portal');portal.dataset.direction=entering?'in':'out';portal.style.zIndex='11';portal.style.transformOrigin='0 0';portal.style.left=portal.style.top='0px';portal.style.willChange='transform,opacity';
  const face=document.createElement('div');face.className='navigation-face';
  if(card.node){const n=card.copy;Object.assign(n.style,{width:'100%',height:'100%',margin:'0',position:'relative'});n.querySelectorAll('use').forEach(u=>{const symbol=frames.home.contentDocument.querySelector(u.getAttribute('href'));if(symbol){const g=document.createElementNS('http://www.w3.org/2000/svg','g');g.innerHTML=symbol.innerHTML;u.replaceWith(g)}});face.append(n)}else{face.innerHTML='<span>Физика</span>';}
  Object.assign(face.style,{width:card.r.w+'px',height:card.r.h+'px',right:'auto',bottom:'auto',transformOrigin:'0 0',transform:`scale(${full.w/card.r.w},${full.h/card.r.h})`});
  portal.append(face);$('stage').dataset.flight='true';Cosmos.holdFlight(from);
  let headingTarget=null;
  if(guided&&card.heading){
   const heading=foreground.copy.contentDocument.querySelector('.reader-subject');headingTarget=navigationHeading(heading,foreground.pose);heading.style.visibility='hidden';face.querySelector('h2').style.visibility='hidden';
   sharedTitle=document.createElement('div');sharedTitle.className='navigation-flight-title';sharedTitle.innerHTML='Физика<span> · 10 класс</span>';sharedTitle.style.fontFamily=headingTarget.family;sharedTitle.style.color=headingTarget.color;$('stage').append(sharedTitle);
   $('cursor').style.visibility='';Object.assign(cursor,cursorDeparture);paintCursor();
  }
  await tween(Cosmos.flightTiming.navigationMs,raw=>{
   const p=entering?raw:1-raw,g=Cosmos.volume.flightProgress(clamp((p-Cosmos.flightTiming.start)/Cosmos.flightTiming.span)),show=soft((p-.162)/.292),r=card.r;
   const k=mix(r.w/full.w,1,g);
   const x=mix(r.x,full.x,g),y=mix(r.y,full.y,g),w=mix(r.w,full.w,g);
   // As the card expands we uncover the portrait / desktop viewport. Its
   // contents always have square pixels, including the first legible frame.
   const h=mix(r.h,full.h,g),visibleHeight=Math.min(full.h,h/k);
   portal.dataset.progress=raw.toFixed(4);portal.flightBounds={x,y,w,h};
   Object.assign(portal.style,{transform:`translate(${x}px,${y}px) scale(${k})`,height:visibleHeight+'px',borderRadius:mix(18,23,g)/k+'px'});
   face.style.transform=`scale(${full.w/r.w})`;face.style.height=(visibleHeight*r.w/full.w)+'px';
   foreground.content.style.visibility=show?'visible':'hidden';
   face.style.opacity=String(1-show);face.firstElementChild.style.opacity=String(1-soft((p-.185)/.24));
   background.root.style.opacity=String(1-soft((p-.12)/.345));
   const center={x:r.x+r.w/2,y:r.y+r.h/2};background.root.style.transformOrigin=(center.x-background.pose.x)+'px '+(center.y-background.pose.y)+'px';background.root.style.transform=`scale(${1+.052*soft(p/.50)})`;
   if(sharedTitle){
    const a=card.heading,b=headingTarget,l=soft((p-.152)/.25);
    sharedTitle.firstElementChild.style.opacity=String(soft((p-.293)/.24));
    Object.assign(sharedTitle.style,{left:(x+mix(a.x-r.x,(b.x-full.x)*k,l))+'px',top:(y+mix(a.y-r.y,(b.y-full.y)*k,l))+'px',
     fontSize:mix(a.size,b.size*k,l)+'px',fontWeight:Math.round(mix(a.weight,b.weight,l)),lineHeight:mix(a.line,b.line*k,l)+'px'});
   }
   if(comparing){ScreenAdaptation.presence(soft((p-.57)/.36));QuickAccess.closing(1-p)}
   if(target===10||from===10)$('recent-visit').style.opacity=String(1-soft(p/.285));
   Object.assign(cursor,OpeningGuidance.path(cursorDeparture,cursorArrival,raw,entering?-62:62));paintCursor();
   Cosmos.setFlight(raw,mix(center.x,full.x+full.w/2,g),mix(center.y,full.y+full.h/2,g),!entering,{from,to:target,duration:Cosmos.flightTiming.navigationMs/1000,external:true});Cosmos.paintFlight();
  },true);
 }finally{
  sharedTitle?.remove();old.release();arrival?.release();$('site').style.visibility='';restoreLayers();
  await direct(target);Cosmos.finishFlight();
 }
}
// The long 1.6 article used to inherit the focal point of a 4360px parent.
// Keep both headings in the visible pane and uncover the lesson from its
// title down. The real sidebar, controls and saved scroll stay in the shot.
async function topicFlight(id,destination=null){
 const prior=find('.exp-reader-current');
 if(!prior||prior.id===id)return;
 const from=step,to=destination??(id===SEARCH_TOPIC?6:3);
 const source={...cursor},smooth=Cosmos.volume.smooth,area=await navigationSurface();
 const old=area.copy.contentDocument.querySelector('.exp-reader-current'),next=find('#'+id);
 const saved=[old,next].map(n=>n.getAttribute('style'));
 const wipe=CSS.supports('mask-image','linear-gradient(transparent,black)');
 Cosmos.holdFlight(from);
 try{
  Object.assign(area.root.style,{zIndex:7,boxShadow:'none',willChange:'opacity'});
  if(wipe)Object.assign(area.root.style,{
   maskImage:'linear-gradient(to bottom,transparent 49.35%,#000 50.65%)',
   maskRepeat:'no-repeat',maskSize:'100% 235%'
  });
  topic(id);doc().defaultView.scrollTo(0,0);
  const end=destination===12?QuickAccess.point(12):OpeningGuidance.point(to);
  for(const n of [old,next]){
   const h=n.querySelector('.topic-title').getBoundingClientRect(),r=n.getBoundingClientRect();
   n.style.transformOrigin=(h.x-r.x)+'px '+(h.y-r.y+h.height*.5)+'px';
   n.style.willChange='transform';
  }
  function approach(p){
   const q=smooth(p),u=1-q,progress=smooth((p-.045)/.55);
   old.style.transform='translate3d(0,'+(-12*progress)+'px,0) scale('+(1+.038*progress)+')';
   next.style.transform='translate3d(0,'+(12*u)+'px,0) scale('+(1-.085*u)+')';
   if(wipe)area.root.style.maskPosition='0 '+(100*(1-progress))+'%';
   else area.root.style.opacity=String(1-progress);
   Object.assign(cursor,OpeningGuidance.path(source,end,p,53));paintCursor();
   Cosmos.setFlight(p,960,500,false,{from,to,duration:1.04,start:0,span:1,jump:false,external:true});
   Cosmos.paintFlight();
  }
  approach(0);await tween(1040,approach,true);
 }finally{
  [old,next].forEach((n,i)=>saved[i]===null?n.removeAttribute('style'):n.setAttribute('style',saved[i]));
  area.release();Cosmos.finishFlight();
 }
}
