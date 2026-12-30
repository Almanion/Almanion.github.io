/* Three speaker-controlled planes. Absolute camera time, reversible transforms;
   no cloned website, accumulating CSS animations, timers or remote resources. */
const IntroFlight=(()=>{
 const owns=s=>s===0||s===33,clamp=t=>Math.max(0,Math.min(1,t));
 const smooth=t=>{t=clamp(t);return t*t*t*(10+t*(-15+6*t))};
 const demoPose={x:168,y:154,w:1584,h:851,z:1.1,tx:0,ty:0,panel:0};
 const parking={0:{x:1234,y:602},33:{x:1470,y:755}};
 const portal={0:{x:998,y:498},33:{x:1409,y:733}};
 function state(s){
  const title=$('intro-copy'),description=$('intro-description'),site=$('site');
  for(const [n,visible] of [[title,s===0],[description,s===33]]){
   n.style.opacity=visible?'1':'0';n.style.visibility=visible?'visible':'hidden';n.style.transform='none';n.style.transformOrigin='';
   n.setAttribute('aria-hidden',String(!visible));
  }
  site.style.visibility=owns(s)?'hidden':'visible';site.style.opacity='';site.style.transform='';site.style.transformOrigin='';
  $('intro-cue').style.opacity=owns(s)?'1':'0';
  $('route-copy').style.opacity=s===1?'1':'0';$('route-copy').style.transform='none';
  $('stage').dataset.intro=owns(s)?'true':'false';
  delete $('stage').dataset.introProgress;delete $('stage').dataset.introPhase;
 }
 async function park(s){Object.assign(cursor,parking[s]);paintCursor();}
 function pair(a,b){return (a===0&&b===33)||(a===33&&b===0)||(a===33&&b===1)||(a===1&&b===33);}
 async function transition(target){
  const from=step;
  if(reduced||!pair(from,target)){await direct(target);return;}
  const reverse=target===0||from===1,first=(from===0||target===0),sourceID=first?0:33,destID=first?33:1;
  const source=$(first?'intro-copy':'intro-description'),dest=first?$('intro-description'):$('site');
  const sourcePark=parking[sourceID],hit=portal[sourceID],ms=first?3000:3010;
  // Prepare the real homepage once, at its final layout, before animating only
  // its composited transform. The initial hidden surface never occludes stars.
  if(!first){resetUI(1);mathState(1);await layout(1,false);state(from);}
  const arrival=first?parking[33]:OpeningGuidance.point(1,frames.home.contentDocument,demoPose);
  Cosmos.holdFlight(from);
  if(!first&&!reverse){
   dest.style.willChange='transform, opacity';dest.style.transform='scale(.179)';
   dest.style.visibility='visible';dest.style.opacity='.001';
  }
  if(!reverse){await OpeningGuidance.glide(hit,first?430:295,-28);Cosmos.press(cursor.x,cursor.y,false);await wait(95);}
  source.style.visibility='visible';dest.style.visibility='visible';
  source.style.willChange=dest.style.willChange='transform, opacity';
  if(!first)focus(anchors[2]);
  const ring=$('focus'),cue=$('intro-cue'),route=$('route-copy'),stage=$('stage');
  const center=first?{x:960,y:501}:{x:960,y:526};
  // Both planes and the exposure share a single camera sample. Only the
  // trailing edge of the near type can coexist with the distant silhouette.
  source.style.transformOrigin=first?'53.17% 48.93%':'50% 50%';
  dest.style.transformOrigin='50% 50%';
  const cy=first?526:demoPose.y+demoPose.h/2;
  function paint(raw){
   const p=reverse?1-raw:raw,t=clamp((p-.04)/.90),q=Cosmos.volume.flightProgress(t);
   const departure=q/.171,out=1/Math.max(.125,1-departure),incoming=1/(5.6-4.6*q);
   source.style.transform=`scale(${out})`;
   source.style.opacity=String(1-smooth((departure-.40)/.60));
   dest.style.transform=`scale(${incoming})`;
   dest.style.opacity=String(smooth((departure-.805)/.505));
   route.style.opacity=first?'0':String(smooth((p-.72)/.20));
   cue.style.opacity=String(1-smooth(p/.15)+(first?smooth((p-.8)/.2):0));
   ring.style.opacity=first?'0':String(smooth((p-.88)/.12));
   // Follow a point on the *approaching* plane. Keep the pointer just
   // beyond its lower edge while the distant page is still thumbnail size.
   const clearance=1-smooth((q-.41)/.48);
   const aim={x:960+(arrival.x-960)*incoming+(first?29:78)*clearance,
              y:cy+(arrival.y-cy)*incoming+(first?22:79)*clearance};
   Object.assign(cursor,OpeningGuidance.path(hit,aim,clamp(p/.44),first?-28:-40));paintCursor();
   stage.dataset.introProgress=p.toFixed(4);
   stage.dataset.introPhase=q<.171?'departure':q<.66?'passage':q<.9?'approach':'arrival';
   Cosmos.setFlight(raw,center.x,center.y,reverse,{from,to:target,duration:ms/1000,start:reverse?.06:.04,span:.90,external:true});
   Cosmos.paintFlight();
  }
  try{
   paint(0);await tween(ms,paint,true);
   if(reverse)await OpeningGuidance.glide(sourcePark,first?390:290,28);
  }finally{
   source.style.willChange=dest.style.willChange='';
   // Rebuild the exact checkpoint, shared by Next, Back, Replay and outline.
   await direct(target);Cosmos.finishFlight();
  }
 }
 return{owns,handles:(a,b)=>owns(a)||owns(b),state,park,transition,parking,portal};
})();
