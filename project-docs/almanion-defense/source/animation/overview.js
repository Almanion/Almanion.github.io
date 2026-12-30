/* Move the full-width reader into the workspace. Each native breakpoint is
   laid out once. Both copies share one clipped frame and a fixed toolbar. */
async function enterLearningOverview(target){
 const from=step,forward=target===15,site=$('site'),panel=$('panel'),ring=$('focus');
 const guide=LearningMotion.overviewPoint,ms=1480,smooth=Cosmos.volume.smooth,lerp=(a,b,t)=>a+(b-a)*t;
 Cosmos.holdFlight(from);
 let full,wide,compact,begin,finish,area,motion;
 const largePointer=()=>QuickAccess.point(12);
 try{
  if(!forward){await direct(14);hide('demo-note',true);step=from;}
  else await QuickAccess.followNote();
  wide={...pose};begin=largePointer();
  area=await navigationSurface();full=area.root;full.style.zIndex='6';
  resetUI(15);mathState(15);await layout(15,false);
  $('stage').dataset.nebulaActive='true';NebulaJourney.checkpoint(15);
  compact={...pose};finish=guide();
  focus(LEARN_CONTROL);
  LearningMotion.mark(15);
  const join=$('connector').querySelector('.overview-join'),labels=[...$('nebula-map').children];
  join.style.strokeDasharray='1';
  area.content.style.width='100%';area.content.style.height='100%';
  motion=readerMorph(area,wide,compact,-1);
  site.style.willChange='width,height,transform';panel.style.willChange='opacity,transform';
  const deltaX=wide.x-compact.x,deltaY=wide.y-compact.y;
  function paint(raw){
   const p=forward?raw:1-raw,q=smooth((p-.035)/.52);
   const width=lerp(wide.w,compact.w,q),height=lerp(wide.h,compact.h,q);
   const tx=(1-q)*deltaX,ty=(1-q)*deltaY;
   const rect={width:width+'px',height:height+'px',left:(compact.x+tx)+'px',top:(compact.y+ty)+'px'};
   Object.assign(full.style,rect);Object.assign(site.style,rect);
   motion.update(Math.min(1,p/.79),true);
   const show=smooth((p-.54)/.31);
   $('connector').style.opacity=String(smooth((p-.68)/.2));
   join.style.strokeDashoffset=String(1-smooth((p-.68)/.29));
   $('formula').style.opacity=String(smooth((p-.76)/.23));
   panel.style.opacity=String(show);panel.style.transform='translate3d('+(44*(1-show))+'px,0,0)';
   labels.forEach((n,i)=>{const a=smooth((p-.61-i*.07)/.23);n.style.opacity=String(a);n.style.translate='0 '+(10*(1-a))+'px'});
   ring.style.opacity=String(smooth((p-.76)/.19));
   Object.assign(cursor,OpeningGuidance.path(begin,finish,Math.min(1,p/.83),-48));
   paintCursor();
   Cosmos.setFlight(raw,970,520,!forward,{from,to:target,start:0,span:1,duration:ms/1000,external:true,jump:false});Cosmos.paintFlight();
  }
  paint(0);await tween(ms,paint,true);
 }finally{
  motion?.release();area?.release();$('formula').style.opacity='';$('connector').style.opacity='';
  site.style.willChange=panel.style.willChange='';
  await direct(target);
  if(!forward){
   Object.assign(cursor,begin);paintCursor();$('focus').style.opacity=0;
   await Promise.all([QuickAccess.editor(true,'list'),QuickAccess.park(14)]);
   await direct(14);
  }
  Cosmos.finishFlight();
 }
}
