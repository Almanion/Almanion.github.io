/* The same real reader DOM reflows as the camera moves closer. No cropped
   paragraphs, replacement screenshots or independent topic mockups. */
const READER_WIDTH=1120,READER_ZOOM=1584/READER_WIDTH,READER_HEIGHT=890/READER_ZOOM;
const OVERVIEW_WIDTH=810;
function readerDimensions(s,expanded=false){
 // Use the reader's own media queries. One CSS pixel in the compact
 // mobile review is larger on the projector than the rest of the website.
 if(s===15)return{w:OVERVIEW_WIDTH,h:826*OVERVIEW_WIDTH/924};
 if(s===4)return{w:960,h:890/1.65};
 if(s===3||s===5)return{w:READER_WIDTH,h:READER_HEIGHT};
 if(s===28)return{w:390,h:580};
 if(s===16)return{w:710,h:826*710/924};
 if(s===17&&!expanded)return{w:526,h:826*526/924};
 if(s>=17&&s<=27)return{w:450,h:628*450/700};
 return{w:1440,h:810};
}
function readerCollapsed(on){ReaderStates.sidebar(on)}
// The page search highlights the inflected word in a definition. Restore
// the scanner's actual Range rather than estimating a scroll in slide pixels.
// The highlight lasts for the speaking pause and clears on the next action.
const SearchLanding=(()=>{
 const key='note-search-match';
 const record=()=>SEARCH_EXAMPLE.destination.match;
 const selector=()=> '[data-kc-id="'+record().block+'"] > strong';
 function range(d){
  const n=d.querySelector(selector()),text=n.firstChild,word=record().word;
  const start=text.data.toLowerCase().indexOf(word);
  if(start<0)throw Error('Missing recorded search passage');
  const r=d.createRange();r.setStart(text,start);r.setEnd(text,start+word.length);return r;
 }
 function mark(d,on){
  const win=d.defaultView;
  if(win.CSS?.highlights&&win.Highlight){
   if(on)win.CSS.highlights.set(key,new win.Highlight(range(d)));
   else win.CSS.highlights.delete(key);
  }else if(on||d.querySelector(selector()+' mark')){
   // Older engines get the very same position and a local inline highlight.
   const n=d.querySelector(selector());
   if(on&&!n.querySelector('mark')){
    const m=d.createElement('mark');m.style.cssText='padding:0;background:#ffdf85;color:#251b03';
    range(d).surroundContents(m);
   }else if(!on)n.textContent=n.textContent;
  }
  d.documentElement.toggleAttribute('data-search-hit',on);
 }
 function align(s){
  const d=frames.physics.contentDocument,w=d.defaultView;
  const button=d.querySelector('#searchInput');
  button.value=SEARCH_QUERY;
  button.setAttribute('aria-expanded','false');
  ReaderStates.bar(true);
  const bar=d.querySelector('.note-reader-controls');
  const gap=bar.offsetHeight+(parseFloat(w.getComputedStyle(bar).top)||0)+record().gap;
  const match=d.querySelector(selector()+' mark')?.getBoundingClientRect()||range(d).getBoundingClientRect();
  const to=w.scrollY+match.top-gap;
  if(Math.abs(to-w.scrollY)>.51)w.scrollTo({top:to,behavior:'instant'});
  mark(d,s===6);
 }
 function park(){
  // The gutter to the left of the matched term is wide enough for the
  // whole arrow. Its luminous edge stays clear of the definition itself.
  const r=box(selector());
  return {x:r.x-76,y:r.y+Math.max(4,r.h*.45)};
 }
 return{align,mark,park,selector};
})();
// Position the gap before «После подстановки…» under the sticky reader bar.
// The previous display equation clears the bar at both reader widths.
const FORMULA_TOP=271;
function centreContents(id=TOPIC){
 const n=find('a[href="#'+id+'"]');let p=n?.parentElement;
 while(p&&p!==doc().body){if(p.scrollHeight>p.clientHeight+10&&/auto|scroll/.test(doc().defaultView.getComputedStyle(p).overflowY)){const r=n.getBoundingClientRect(),pr=p.getBoundingClientRect();scrolled.add(p);p.scrollTop=Math.max(0,Math.min(p.scrollHeight-p.clientHeight,p.scrollTop+r.top-pr.top+r.height/2-p.clientHeight*.52));}p=p.parentElement;}
}
// Read the actual wrapped text at both native breakpoints once. A word
// changing lines must first clear its neighbours before moving sideways.
// No manual copy of a heading or font metrics is needed.
function movingReaderTitle(copy,live,before,after,remember,hidden){
 function measure(d){
  const n=d.querySelector('.exp-reader-current .topic-title');
  if(!n)return null;
  const r=n.getBoundingClientRect();
  if(!r.height||r.top<0||r.bottom>d.defaultView.innerHeight)return null;
  const tree=d.createTreeWalker(n,NodeFilter.SHOW_TEXT),range=d.createRange(),words=[];
  let node;
  while(node=tree.nextNode()){
   const css=d.defaultView.getComputedStyle(node.parentElement);
   for(const hit of node.data.matchAll(/\S+/gu)){
    range.setStart(node,hit.index);range.setEnd(node,hit.index+hit[0].length);
    const rect=range.getBoundingClientRect();
    words.push({text:hit[0],x:rect.x,y:rect.y,row:Math.round((rect.y-r.y)/parseFloat(css.lineHeight)),
     fontSize:parseFloat(css.fontSize),css});
   }
  }
  return{n,words};
 }
 const a=measure(copy),b=measure(live);
 if(!a||!b||!a.words.length||a.words.length!==b.words.length||
    a.words.some((w,i)=>w.text!==b.words[i].text))return;
 const root=copy.createElement('div'),factor=after.z/before.z;
 root.className='demo-reading-title';root.setAttribute('aria-hidden','true');
 root.style.cssText='position:fixed;inset:0;z-index:997;pointer-events:none;overflow:hidden';
 const spans=a.words.map((word,i)=>{
  const o=copy.createElement('span'),end=b.words[i];
  o.textContent=word.text;o.style.cssText='position:absolute;left:0;top:0;white-space:pre;will-change:transform;transform-origin:0 0;display:block';
  for(const key of ['font-family','font-size','font-weight','font-style','font-variation-settings','line-height','letter-spacing','color']){
   o.style.setProperty(key,word.css.getPropertyValue(key),'important');
  }
  root.appendChild(o);
  return{o,word,end,ratio:factor*end.fontSize/word.fontSize};
 });
 copy.body.appendChild(root);hidden.push(()=>root.remove());
 const range=copy.createRange();
 for(const item of spans){
  range.selectNodeContents(item.o);
  const local=range.getBoundingClientRect();item.dx=local.x;item.dy=local.y;
 }
 remember(a.n,{visibility:'hidden'});remember(b.n,{visibility:'hidden'});
 const smooth=Cosmos.volume.smooth,lerp=(x,y,t)=>x+(y-x)*t;
 return(p,resize)=>{
  const t=resize?smooth((p-.04)/.66):smooth((p-.035)/.89);
  for(const {o,word:a,end:b,ratio,dx,dy} of spans){
   const down=b.row>a.row,up=b.row<a.row;
   const tx=down?smooth((p-.29)/.65):up?smooth((p-.06)/.65):t;
   const ty=down?smooth((p-.04)/.31):up?smooth((p-.65)/.31):t;
   const z=lerp(1,ratio,tx);
   // Origin is the glyph bounds, independent of OS font line-box rounding.
   const x=lerp(a.x,b.x*factor,tx)-dx*z;
   const gap=(b.row-a.row)*a.fontSize*1.22;
   const y=lerp(a.y,b.y*factor,t)+gap*(ty-t)-dy*z;
   o.style.transform='translate3d('+x+'px,'+y+'px,0) scale('+z+')';
  }
 };
}
// During a search jump keep the logo and query anchored. Fold the actual
// results under the input and move the toolbar and live outline into the
// released space. No two lists are visible on the same scanline.
function foldSearchResults(a,b,remember){
 const visible=n=>n.d.querySelector('#searchResultsPanel')?.getBoundingClientRect().height>0;
 const from=visible(a),to=visible(b);
 if(from===to||!a.width||!b.width)return;
 const results=from?a:b,reader=from?b:a;
 const outer=results.d.querySelector('#searchResultsPanel'),r=outer.getBoundingClientRect();
 const items=['.sidebar-actions','.print-export-menu-slot','.nav-menu'];
 const rows=items.map(sel=>remember(reader.rail.querySelector(sel),{willChange:'translate'}));
 const ratio=reader.rail.getBoundingClientRect().width/results.rail.getBoundingClientRect().width;
 const end=reader.rail.querySelector('.sidebar-actions').getBoundingClientRect().top;
 const header=r.top-results.rail.getBoundingClientRect().top;
 const depth=r.bottom-r.top;
 const height=results.rail.getBoundingClientRect().height;
 const smooth=Cosmos.volume.smooth;
 for(const selector of items)remember(results.rail.querySelector(selector),{visibility:'hidden'});
 remember(outer,{willChange:'transform,opacity,clip-path'});
 remember(results.rail,{willChange:'transform,clip-path',transformOrigin:'left top'});

 remember(reader.rail,{willChange:'transform,clip-path',transformOrigin:'left top'});
 return (p,w)=>{
  const t=from?p:1-p,k=smooth((t-.085)/.65);
  const clip=header+depth*(1-k);
  const top=clip*ratio;
  const dy=top-end;
  results.rail.style.scale=String(w/results.width);
  reader.rail.style.scale=String(w/reader.width);
  results.rail.style.clipPath='inset(0 0 '+Math.max(0,height-clip)+'px 0)';
  outer.style.transform='translate3d(0,'+(-depth*k*.44)+'px,0)';
  outer.style.clipPath='inset('+(depth*k*.44)+'px 0 0 0)';
  outer.style.opacity=String(1-smooth((t-.08)/.37));
  for(const n of rows)n.style.translate='0 '+Math.max(0,dy)+'px';
  reader.rail.style.clipPath='inset('+Math.max(0,top-.25)+'px 0 0 0)';
  // Hand the header back only once both layouts are exactly aligned.
  if(t===1){results.rail.style.opacity=0;reader.rail.style.clipPath='none'}
  else results.rail.style.opacity=1;
 };
}
// Two pre-laid-out views keep the navigation rail and reading area separate.
function readerMorph(area,before,after,side=1,searchJump=false){
 const copy=area.copy.contentDocument,live=frames.physics.contentDocument;
 const hidden=[],remember=(n,props)=>{
  const prior=n.getAttribute('style');hidden.push(()=>prior===null?n.removeAttribute('style'):n.setAttribute('style',prior));
  Object.assign(n.style,props);return n;
 };
 const get=(d,p)=>{
  const rail=d.querySelector('#sidebar'),main=d.querySelector('main');
  const ar=main.getBoundingClientRect(),r=rail.getBoundingClientRect(),cx=(ar.x+ar.width/2)*p.z,cy=(p.h-42)/2;
  const anchor=(cy/p.z-ar.top);
  return{d,p,rail,main,button:d.querySelector('#readerRail'),cx,cy,origin:'50% '+anchor+'px',anchor,mainHeight:ar.height,
   left:r.left*p.z,right:r.right*p.z,width:r.width*p.z};
 };
 const a=get(copy,before),b=get(live,after),clamp=Cosmos.volume.smooth;
 const mix=(a,b,t)=>a+(b-a)*t;
 remember(area.copy,{background:'transparent'});
 remember($('viewport'),{background:live.defaultView.getComputedStyle(live.body).backgroundColor});
 for(const n of [copy.documentElement,copy.body])remember(n,{background:'transparent'});
 const vp=area.content.querySelector('.navigation-viewport');
 const title=movingReaderTitle(copy,live,before,after,remember,hidden);
 // A shared heading or the real typeset result connects both layouts.
 // The element is rendered once in the reader, with the original web fonts.
 let follow=null;
 for(const selector of [FORMULA+' .base','.reader-subject']){
  const first=copy.querySelector(selector),last=live.querySelector(selector);
  if(!first||!last)continue;
  const r=first.getBoundingClientRect(),s=last.getBoundingClientRect();
  if(!r.width||!s.width||r.y<0||s.y<0||r.bottom>copy.defaultView.innerHeight||s.bottom>live.defaultView.innerHeight)continue;
  // Attach to the topmost cached reader, so opaque strips of the outgoing
  // document never cover this title or equation.
  const layer=first.cloneNode(true),css=copy.defaultView.getComputedStyle(first);
  const finalScale=s.height*after.z/(r.height*before.z);
  const anchor=copy.createElement('div');
  anchor.setAttribute('aria-hidden','true');anchor.className='demo-reading-anchor';
  Object.assign(anchor.style,{position:'fixed',zIndex:998,top:0,left:0,width:r.width+'px',height:r.height+'px',willChange:'transform',transformOrigin:'left top',pointerEvents:'none'});
  if(selector!=='.reader-subject')anchor.classList.add('katex');
  for(const key of ['font-family','font-size','font-weight','font-style','letter-spacing','line-height','color','text-align','white-space','display','padding','border','background','text-shadow','text-transform','box-sizing']){
   layer.style.setProperty(key,css.getPropertyValue(key),'important');
  }
  Object.assign(layer.style,{margin:0,position:'relative',left:0,top:0,width:r.width+'px',height:r.height+'px'});
  anchor.append(layer);copy.body.appendChild(anchor);hidden.push(()=>anchor.remove());
  remember(first,{visibility:'hidden'});remember(last,{visibility:'hidden'});
  follow=t=>{
   const x=mix(r.x,s.x*after.z/before.z,t),y=mix(r.y,s.y*after.z/before.z,t);
   anchor.style.transform='translate3d('+x+'px,'+y+'px,0) scale('+mix(1,finalScale,t)+')';
  };
  break;
 }
 remember(area.content.querySelector('.navigation-chrome'),{visibility:'hidden'});
 remember(vp,{background:'transparent',overflow:'hidden'});
 area.root.style.boxShadow='none';area.root.style.borderColor='transparent';area.root.style.background='transparent';
 const collapsing=a.right>0&&b.right<=0,expanding=a.right<=0&&b.right>0;
 for(const n of [a,b]){
  remember(n.rail,{willChange:'transform,opacity',transformOrigin:'left top'});
  remember(n.main,{willChange:'transform,opacity',transformOrigin:n.origin});
  if(n.button)remember(n.button,{});
 }
 // The outgoing rail can show search results only on the departure half.
 // Fade that shorter section separately before revealing its new state.
 const fold=searchJump&&foldSearchResults(a,b,remember);
 const output=copy.querySelector('#searchResultsPanel');
 if(output&&!output.hidden)remember(output,{});
 const update=(p,resize=false)=>{
  const t=clamp(p),u=1-t,centre=mix(a.cx,b.cx,t),w=mix(a.width,b.width,t);
  const blend=resize?clamp((p-.37)/.325):clamp((p-.185)/.415);
  if(follow)follow(t);
  if(title)title(p,resize);
  const current=mix(a.right,b.right,resize?clamp((p-.02)/.64):t);
  // Match a single screen-space seam across the two pre-scaled viewports.
  // This avoids drawing ghost copies of the body and keeps text legible.
  const stagger=resize?0:1,depth=resize?1:1-.055*u,oldDepth=resize?1-.105*t:1-.055*t;
  const seam=mix(-48,Math.max(a.p.h,b.p.h)+12,blend);
  function crop(n,scale,departing){
   const y=n.anchor+(seam-n.cy)/(scale*n.p.z);
   const v=Math.max(0,Math.min(n.mainHeight,departing?y:n.mainHeight-y));
   n.main.style.clipPath=departing?'inset('+v+'px 0 0 0)':'inset(0 0 '+v+'px 0)';
  }
  crop(a,oldDepth,true);crop(b,depth,false);
  const retreat=resize?clamp((p-.04)/.66)*(b.cx-a.cx):centre-a.cx+side*t*stagger*20;
  a.main.style.transform='translate3d('+(retreat/a.p.z)+'px,0,0) scale('+oldDepth+')';
  b.main.style.transform='translate3d('+(((centre-b.cx-side*u*16)*stagger)/b.p.z)+'px,0,0) scale('+depth+')';
  if(fold)fold(p,w);
  else if(expanding||collapsing){
   const open=expanding?b:a;
   open.rail.style.translate=((current-open.right)/open.p.z)+'px 0';
   if(a.button)a.button.style.opacity=String(1-clamp(p/.23));
   if(b.button)b.button.style.opacity=String(clamp((p-.72)/.28));
  }else{
   a.rail.style.scale=String(w/a.width);b.rail.style.scale=String(w/b.width);
   a.rail.style.opacity=String(1-clamp((p-.54)/.225));
   b.rail.style.opacity=String(clamp((p-.39)/.27));
  }
  if(!fold&&output&&!output.hidden)output.style.opacity=String(1-clamp(p/.27));
 };
 return{update,release(){hidden.reverse().forEach(fn=>fn())}};
}
async function turnReader(to,{instantScroll=false,side=1,destination=null,duration=660}={}){
 const area=await navigationSurface(),old=area.root,source={...cursor},previous=step;
 const main=$('camera'),frame=frames.physics;let motion;
 try{
  Object.assign(frame.style,{width:readerDimensions(to).w+'px',height:readerDimensions(to).h+'px'});
  main.style.width=frame.style.width;
  readerCollapsed(to===4);
  Object.assign(pose,{z:to===4?1.65:to===3||to===5?READER_ZOOM:1.1,tx:0,ty:0});drawPose();
  if(to===2)topic(false);if(to===6)topic(SEARCH_TOPIC);
  if(to===5||to===3&&previous!==2||to===4)topic(true);
  if(previous===5){hide('searchResultsPanel',true);find('#searchInput').value='';}
  restoreScroll();if(to===5||instantScroll)await scrollToTarget(FORMULA,0,FORMULA_TOP);
  if(to===3&&previous!==2)centreContents();
  if(to===5){ensureVisible('#searchInput');ReaderStates.bar(true)}
  if(to===6){centreContents(SEARCH_TOPIC);SearchLanding.align(6)}
  else if(previous===6){
   SearchLanding.mark(frame.contentDocument,false);
   setSearchScope('page');hide('searchResultsPanel',false);find('#searchInput').value=SEARCH_QUERY;
  }
  // Keep the frame and toolbar fixed while the sidebar opens/closes.
  const approach=to===6?SearchLanding.park():destination||OpeningGuidance.point(to),left=side>0;
  const detour=previous===2&&to===3;
  old.style.zIndex=7;
  motion=readerMorph(area,area.pose,pose,side,previous===6||to===6);
  function paint(raw){
   motion.update(raw);
   let pointer=OpeningGuidance.path(source,approach,raw,left?30:-38);
   // Travel around the line break. The pointer clears the last word
   // before the second line moves left towards the contents column.
   if(detour){
    const shift=Cosmos.volume.smooth((raw-.115)/.885),drop=1-Math.pow(1-Math.min(1,raw/.54),2);
    pointer={x:source.x+(approach.x-source.x)*shift,
     y:source.y+(approach.y-source.y)*drop+22*Math.sin(Math.PI*shift)};
   }
   Object.assign(cursor,pointer);paintCursor();
  }
  paint(0);await tween(duration,paint,true);
 }finally{
  motion?.release();area.release();
 }
}
async function readingTransition(target,reverse=false){
 $('focus').style.opacity=0;
 if(target===3&&!reverse){
  await turnReader(3,{destination:{x:619,y:416},duration:705});
  const scrolling=[];
  let n=find(TOC).parentElement;
  while(n&&n!==doc().body){
   if(n.scrollHeight>n.clientHeight+10&&/auto|scroll/.test(getComputedStyle(n).overflowY))scrolling.push(n);
   n=n.parentElement;
  }
  const start=scrolling.map(n=>n.scrollTop);
  centreContents();const end=scrolling.map(n=>n.scrollTop);scrolling.forEach((n,i)=>n.scrollTop=start[i]);
  await tween(440,t=>scrolling.forEach((n,i)=>n.scrollTop=start[i]+(end[i]-start[i])*t));
  await OpeningGuidance.press(TOC,OpeningGuidance.hit(TOC),null,285);
  await topicFlight(TOPIC);
 }else if(target===4&&step===3){
  await OpeningGuidance.press('.sidebar-collapse-btn',OpeningGuidance.hit('.sidebar-collapse-btn'),null,610);
  await turnReader(4,{destination:{x:882,y:255},side:-1});
  const win=doc().defaultView,n=find(FORMULA),total=Math.max(0,win.scrollY+n.getBoundingClientRect().top-FORMULA_TOP);
  const from={...cursor};
  await tween(1280,t=>{
   const y=total*Cosmos.volume.smooth(t);win.scrollTo(0,y);ReaderStates.bar(y>115);
   Object.assign(cursor,OpeningGuidance.path(from,{x:1200,y:656},t,-90));paintCursor();
  },true);
 }else if(target===3){
  await turnReader(3,{duration:875});
 }else if(target===4){
  await turnReader(4,{instantScroll:true,side:-1});
 }else if(target===2){
  await turnReader(2,{side:-1,duration:740});
 }else if(target===6){
  await OpeningGuidance.press('.search-result-item',OpeningGuidance.hit('.search-result-item'),null,310);
  await turnReader(6,{side:-1,duration:900});
 }else if(target===5){
  await turnReader(5,{destination:{x:622,y:295},duration:740});
  find('#searchInput').value=SEARCH_QUERY;hide('searchResultsPanel',false);
 }
 step=target;resetUI(target);mathState(target);await layout(target,false);
 await endCursor(target);readingFocus(target);
}
function readingFocus(s){
 if(s===3)focus('#'+TOPIC+' h3');
 if(s===5)focus('.search-result-item');
 if(s===4)focus(FORMULA+' .base');
 // On the search landing the site itself highlights the matched word.
}
