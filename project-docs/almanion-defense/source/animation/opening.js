function openingState(s){IntroFlight.state(s)}

function styledClone(node){
 const copy=node.cloneNode(true),original=[node,...node.querySelectorAll('*')],cloned=[copy,...copy.querySelectorAll('*')];
 // Snapshot only painted/layout properties, not hundreds of custom/vendor
 // properties. Read the complete batch before writing the detached clone.
 const keys='display position box-sizing width height min-width min-height max-width max-height margin padding gap row-gap column-gap flex flex-direction flex-wrap align-items align-content align-self justify-content justify-items justify-self grid-template-columns grid-template-rows grid-column grid-row overflow border border-radius background color opacity box-shadow transform transform-origin font-family font-size font-weight font-style line-height letter-spacing text-align text-decoration white-space vertical-align object-fit fill stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray visibility'.split(' ');
 const styles=original.map(n=>{const css=n.ownerDocument.defaultView.getComputedStyle(n);return keys.map(k=>css.getPropertyValue(k))});
 cloned.forEach((n,i)=>{n.removeAttribute('id');n.style.cssText='';keys.forEach((k,j)=>n.style.setProperty(k,styles[i][j]))});
 return copy;
}

async function enterPhysics(reverse=false){
 Cosmos.holdFlight(step);
 const h=frames.home.contentDocument,source=h.querySelector(anchors[2]);
 const clamp=x=>Math.max(0,Math.min(1,x)),smooth=x=>{x=clamp(x);return x*x*(3-2*x)},mix=(a,b,t)=>a+(b-a)*t;
 const home={x:168,y:154,w:1584,h:851,z:1.1},final={x:168,y:57,w:1584,h:932,z:1.1};
 const screenBox=n=>{const r=n.getBoundingClientRect();return{x:home.x+r.x*home.z,y:home.y+42+r.y*home.z,w:r.width*home.z,h:r.height*home.z}};
 const r=screenBox(source),labelSource=source.querySelector('h2'),labelBox=screenBox(labelSource),iconSource=source.querySelector('.subject-icon'),iconBox=screenBox(iconSource);
 const sourceStyle=h.defaultView.getComputedStyle(labelSource),sourceSize=parseFloat(sourceStyle.fontSize)*home.z;
 const surface=await navigationSurface('physics',{...final,tx:0,ty:0},'almanion.github.io/physics-10.html');
 const {root:portal,content:sheet,copy:physics}=surface;
 portal.className='physics-portal';sheet.classList.add('portal-document');
 const d=physics.contentDocument,title=d.querySelector('.reader-subject'),tr=title.getBoundingClientRect(),ts=d.defaultView.getComputedStyle(title);
 const target={x:tr.x*final.z,y:42+tr.y*final.z,size:parseFloat(ts.fontSize)*final.z,line:parseFloat(ts.lineHeight)*final.z};
 const cursorDeparture=OpeningGuidance.point(1,h,{...home,tx:0,ty:0}),cursorArrival=OpeningGuidance.point(2,d,{...final,tx:0,ty:0});
 // A single real heading moves from the subject card into the page header.
 // The cached page never changes its layout or reparses its fonts in flight.
 const label=document.createElement('div');label.className='portal-title';label.textContent=labelSource.textContent.trim();const gradeSuffix=document.createElement('span');gradeSuffix.textContent=title.textContent.slice(label.textContent.length);label.append(gradeSuffix);
 const icon=document.createElement('div');icon.className='portal-icon';
 const iconCopy=styledClone(iconSource);
 for(const use of iconCopy.querySelectorAll('use')){
  const symbol=h.querySelector(use.getAttribute('href'));
  if(symbol){const group=document.createElementNS('http://www.w3.org/2000/svg','g');group.innerHTML=symbol.innerHTML;use.replaceWith(group)}
 }
 icon.appendChild(iconCopy);portal.append(label,icon);
 const site=$('site'),previousVisibility=source.style.visibility;
 portal.style.cssText='left:0;top:0;visibility:hidden;transform-origin:0 0';
 label.style.fontFamily=ts.fontFamily;label.style.color=ts.color;
 title.style.visibility='hidden';
 const fromLine=parseFloat(sourceStyle.lineHeight)*home.z,fromWeight=parseFloat(sourceStyle.fontWeight),toWeight=parseFloat(ts.fontWeight);
 const fromSpacing=(parseFloat(sourceStyle.letterSpacing)||0)*home.z,toSpacing=(parseFloat(ts.letterSpacing)||0)*final.z;
 function frameAt(raw){
  const p=reverse?1-raw:raw,q=clamp((p-Cosmos.flightTiming.start)/Cosmos.flightTiming.span),g=Cosmos.volume.flightProgress(q);
  const x=mix(r.x,final.x,g),y=mix(r.y,final.y,g),w=mix(r.w,final.w,g),height=mix(r.h,final.h,g);
  const k=Math.max(w/final.w,height/final.h),tuck=smooth((p-.158)/.223),reveal=smooth((p-.14)/.258);
  portal.dataset.progress=p.toFixed(4);portal.dataset.phase=p<.08?'focus':p<.14?'flight':p<.398?'reveal':'arrival';
  portal.flightBounds={x,y,w,h:height};
  Object.assign(portal.style,{transform:`translate(${x}px,${y}px)`,width:w+'px',height:height+'px',borderRadius:mix(20,23,g)+'px',visibility:'visible'});
  sheet.style.transform='scale('+k+')';sheet.style.opacity=reveal;sheet.style.visibility=reveal?'visible':'hidden';
  const type=mix(sourceSize,target.size*k,tuck);gradeSuffix.style.opacity=String(smooth((p-.29)/.23));
  Object.assign(label.style,{transform:`translate(${mix(labelBox.x-r.x,target.x*k,tuck)}px,${mix(labelBox.y-r.y,target.y*k,tuck)}px)`,fontSize:type+'px',
   fontWeight:Math.round(mix(fromWeight,toWeight,tuck)),lineHeight:mix(fromLine,target.line*k,tuck)+'px',letterSpacing:mix(fromSpacing,toSpacing*k,tuck)+'px'});
  icon.style.transform=`translate(${iconBox.x-r.x}px,${iconBox.y-r.y}px) scale(${home.z*(1+.18*tuck)})`;icon.style.opacity=1-smooth((p-.143)/.197);
  site.style.opacity=1-smooth((p-.115)/.305);
  site.style.transform='scale('+(1+.075*smooth(p/.42))+')';
  $('route-copy').style.opacity=1-smooth(p/.24);$('focus').style.opacity=1-smooth(p/.09);
  const guide=OpeningGuidance.path(cursorDeparture,cursorArrival,q,-46);
  Object.assign(cursor,guide);paintCursor();
  Cosmos.setFlight(raw,mix(r.x+r.w/2,960,g),mix(r.y+r.h/2,510,g),reverse,{external:true,from:reverse?2:1,to:reverse?1:2});
  Cosmos.paintFlight();
 }
 try{
  if(!reverse){await prepareTarget(anchors[2]);await OpeningGuidance.press(anchors[2],cursorDeparture,null,280);}
  if(reverse){resetUI(1);await layout(1,false);}
  focus(anchors[2]);source.style.visibility='hidden';site.style.transformOrigin=(r.x+r.w/2-home.x)+'px '+(r.y+r.h/2-home.y)+'px';
  frameAt(0);await tween(Cosmos.flightTiming.openingMs,frameAt,true);
 }finally{
  source.style.visibility=previousVisibility;title.style.visibility='';label.remove();icon.remove();
  sheet.classList.remove('portal-document');sheet.style.opacity='';surface.release();
  site.style.opacity='';site.style.transform='';site.style.transformOrigin='';
  await direct(reverse?1:2);Cosmos.finishFlight();
 }
}
