/* The captured reader disables site animations, including its legacy themes.
   A short scoped rule temporarily enables native color transitions only for
   the visible part of this page. CSS handles color(srgb), !important values
   and pseudo-elements without a per-node style read/write loop in JS. */
async function animateDemoTheme(dark=true){
 if(reduced){theme(dark);return;}
 const d=doc(),win=d.defaultView;
 const origin=find('[data-exp-theme="'+(dark?'dark':'light')+'"]').getBoundingClientRect();
 const cx=origin.x+origin.width/2,cy=origin.y+origin.height/2;
 const style=d.createElement('style'),nodes=[];
 // The softened reader behind the modal is one composited layer. Animating
 // hundreds of barely visible formula elements cost more than the modal.
 const prior=await navigationSurface(),layer=prior.root;
 const card=find('.settings-modal-content'),r=card.getBoundingClientRect();
 const x=r.left*pose.z+pose.tx+1,y=42+r.top*pose.z+pose.ty+1;
 const right=x+r.width*pose.z,bottom=y+r.height*pose.z,round=16*pose.z;
 layer.style.boxShadow='none';layer.style.background='transparent';layer.style.borderColor='transparent';
 layer.querySelector('.navigation-chrome').style.visibility='hidden';
 layer.style.willChange='opacity';
 layer.style.clipPath=`path(evenodd, "M1 43 H${pose.w-1} V${pose.h-1} H1 Z M${x+round} ${y} H${right-round} Q${right} ${y} ${right} ${y+round} V${bottom-round} Q${right} ${bottom} ${right-round} ${bottom} H${x+round} Q${x} ${bottom} ${x} ${bottom-round} V${y+round} Q${x} ${y} ${x+round} ${y} Z")`;
 const properties='background-color,color,border-color,fill,stroke,opacity';
 const scope=':is(#demo-offline#demo-offline#demo-offline,#demo-offline#demo-offline#demo-offline *)';
 const groups=Array.from({length:11},(_,i)=>'html[data-illumination="'+i+'"],'+[ '', '::before', '::after' ].map(p=>scope+'[data-illumination="'+i+'"]'+p).join(',')+
  '{transition-property:'+properties+'!important;transition-duration:850ms!important;transition-delay:'+(17*i)+'ms!important;transition-timing-function:cubic-bezier(.36,.06,.18,1)!important}').join('\n');
 // Only collect visible boxes. The offscreen KaTeX documents must never
 // be walked on each frame (or have thousands of CSS transitions started).
 for(const n of d.querySelectorAll('.settings-modal-content,.settings-modal-content *')){
  const r=n.getBoundingClientRect();
  if(!r.width||!r.height||r.bottom<0||r.top>win.innerHeight||r.right<0||r.left>win.innerWidth)continue;
  const delay=Math.min(10,Math.round(Math.hypot(r.x+r.width/2-cx,r.y+r.height/2-cy)/92));
  nodes.push({n,delay});
 }
 try{
  for(const {n,delay} of nodes)n.setAttribute('data-illumination',delay);
  style.textContent=groups+'#settingsModal .settings-modal-content{isolation:isolate;will-change:transform;contain:paint}';d.head.append(style);
  // One flush records the start palette before we change the native classes.
  void d.documentElement.offsetWidth;
  $('stage').dataset.themeTransition=dark?'dark':'light';
  theme(dark);
  void d.documentElement.offsetWidth;
  await tween(1050,t=>{
   layer.style.opacity=String(1-Cosmos.volume.smooth((t-.05)/.84));
   Cosmos.themeProgress(t);
  },true);
 }finally{
  style.remove();
  layer.querySelector('.navigation-chrome').style.visibility='';
  prior.release();
  for(const {n} of nodes)n.removeAttribute('data-illumination');
  delete $('stage').dataset.themeTransition;Cosmos.themeProgress(null);
 }
}
