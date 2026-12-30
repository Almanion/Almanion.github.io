/* Three permanent objects in the star field also mark the three chapters.
   Ordinary slides keep a fixed camera; only chapter boundaries move it. */
window.NebulaJourney=(()=>{
 const stage=document.getElementById('stage'),F=1100,insideZ=3.45,slideZ=3.78;
 const entry={x:.08,y:.12,z:1.45},isOverview=s=>s===15||s===NEBULA_RETURN;
 const homes=[[1230,520,145,-.32],[1670,520,145,.38],[1450,810,140,-.7]];
 const clouds=homes.map(([x,y,r,angle],group)=>{const z=4.65,d=z-entry.z;return{group,wx:entry.x+(x-960)*d/F,wy:entry.y+(y-540)*d/F,z,r:r*d/F,angle};});
 const cameras=clouds.map(n=>{const d=n.z-insideZ;return{x:n.wx-380*d/F,y:n.wy,z:insideZ};});
 const nodes=LEARNING_ORDER.slice(1).map((s,i)=>({s,index:i,group:learningGroup(s),camera:{...cameras[learningGroup(s)]}}));
 const textures=[];let active=false,travel=false,position=15,flight=null,stats={clouds:0,drawMs:0};
 const clamp=x=>Math.max(0,Math.min(1,x)),smooth=x=>{x=clamp(x);return x*x*x*(10+x*(-15+6*x))},mix=(a,b,t)=>a+(b-a)*t;
 const owns=s=>LEARNING_ORDER.includes(s)||s===NEBULA_RETURN;
 function cameraAt(s){if(isOverview(s))return{...entry};return LEARNING_ORDER.includes(s)?{...cameras[learningGroup(s)]}:null;}
 const pointerAt=s=>LearningMotion.pointer(s);
 async function init(){
  const image=new Image();image.src=NEBULA_IMAGE;await image.decode();
  for(const hue of [0,32,-28]){
   const sharp=document.createElement('canvas');sharp.width=960;sharp.height=1152;const g=sharp.getContext('2d');
   // Preserve the photographic dust lanes while dissolving the image into
   // the star field along a broad ellipse, with no straight edges or rim.
   g.filter=`saturate(.85) hue-rotate(${hue}deg)`;g.drawImage(image,250,180,800,960,0,0,960,1152);g.filter='none';g.globalCompositeOperation='destination-in';
   g.save();g.translate(480,576);g.scale(480,576);
   const mask=g.createRadialGradient(0,-.04,.08,0,0,.98);
   for(const [stop,alpha] of [[0,1],[.24,1],[.48,.86],[.68,.43],[.84,.09],[1,0]])mask.addColorStop(stop,`rgba(255,255,255,${alpha})`);
   g.fillStyle=mask;g.fillRect(-1,-1,2,2);g.restore();
   const soft=document.createElement('canvas');soft.width=960;soft.height=1152;const h=soft.getContext('2d');h.filter='blur(10px)';h.drawImage(sharp,0,0);textures.push({sharp,soft});
  }
 }
 function visibleClouds(camera){return clouds.filter(n=>{const d=n.z-camera.z;if(d<=.2)return false;const p=Cosmos.volume.project(n,camera),r=F*n.r/d;return p.x+r*1.6>=0&&p.x-r*1.6<=1920&&p.y+r*1.6>=0&&p.y-r*1.6<=1080;});}
 function paintBackdrop(context,camera){
  const began=performance.now(),visible=visibleClouds(camera),overview=clamp((insideZ-camera.z)/(insideZ-entry.z));
  if(textures.length){context.save();context.globalCompositeOperation='screen';
   for(const n of visible){const d=n.z-camera.z,p=Cosmos.volume.project(n,camera),r=F*n.r/d,t=textures[n.group];context.save();context.translate(p.x,p.y);context.rotate(n.angle);
    context.globalAlpha=(1-overview)*.32;context.drawImage(t.soft,-r,-r*1.2,r*2,r*2.4);
    context.globalAlpha=.10+.83*overview;context.drawImage(t.sharp,-r,-r*1.2,r*2,r*2.4);context.restore();
   }context.restore();
  }
  stats={...stats,clouds:visible.length,drawMs:performance.now()-began,amount:visible.length?1:0,camera:{...camera}};
 }
 function paint(camera){const count=visibleClouds(camera).length;stats={...stats,clouds:count,camera:{...camera},amount:count?1:0};}
 function decorate(s){
  if(s===35&&DefenseRoute.answerPass)s=18;
  if(!owns(s))return;
  const group=learningGroup(s);
  // Public labels explain which part is provided by the project. Ordinal
  // numbers and the two run lengths belong only on the presenter's controls.
  const source={
   16:'ALMANION · ОТБОР БЛОКОВ',17:'ALMANION · СОЗДАНИЕ КАРТОЧКИ',
   35:'ALMANION · СВЯЗЬ С КОНСПЕКТОМ',18:'УЧЕНИК · САМООЦЕНКА',
   19:'УЧЕБНЫЙ ПРИМЕР · 12 ОКТЯБРЯ',20:'FSRS‑6 · МОДЕЛЬ ПАМЯТИ',
   21:'FSRS‑6 · КРИВАЯ ЗАБЫВАНИЯ',22:'FSRS‑6 · КРИВАЯ ЗАБЫВАНИЯ',
   23:'FSRS‑6 · ЦЕЛЕВАЯ ВЕРОЯТНОСТЬ',24:'ALMANION → FSRS‑6 · ОТВЕТ',
   25:'FSRS‑6 → ALMANION · РЕЗУЛЬТАТ',26:'FSRS‑6 · НОВЫЙ ИНТЕРВАЛ',
   27:'ALMANION · ДРУГОЙ ИСХОД',36:'FSRS‑6 · РАСЧЁТ',37:'FSRS‑6 · ВЫБОР ЦЕЛИ',
   38:'FSRS‑6 · УСТОЙЧИВОСТЬ',39:'FSRS‑6 · ТРУДНОСТЬ',
   40:'FSRS‑6 · СРАВНЕНИЕ ОЦЕНОК',41:'ALMANION · ОЧЕРЕДЬ',
   42:'FSRS‑6 · ДРУГОЙ ИСХОД'
  };
  $('panel').querySelector('.eyebrow').textContent=source[s]||'УЧИТЬ · КАК ЭТО РАБОТАЕТ';
  $('model-route').innerHTML=LEARNING_GROUPS.map((name,i)=>`<span class="${i===group?'current':i<group?'passed':''}">${name}</span>`).join('');
 }
 function checkpoint(s){
  if(travel)return;
  active=owns(s);position=s;stage.dataset.nebulaActive=String(active);
  decorate(s);
  // The text row is part of the final measurement. This also handles a
  // direct jump to the question, when the chapter breadcrumb was empty.
  if(s===17)LearningMotion.mark(s);
  Cosmos.paintFlight();
 }
 const handles=(from,to)=>owns(from)&&owns(to);
 async function turnPage(from,target){
  // Keep the site, page heading and star field in the same coordinate
  // system. Animate only the changed rows; no full-frame screenshot wipe.
  Cosmos.holdFlight(from);
  await LearningMotion.act(from,target);
  const html=document.documentElement,source={...cursor},outgoing=LearningMotion.layers(from,target);
  const clip=await LearningMotion.prepareWindow(from,target),launch=LearningMotion.startPlot(from,target);
  const reverse=LEARNING_ORDER.indexOf(target)<LEARNING_ORDER.indexOf(from);
  travel=true;position=from;stage.dataset.nebulaKind='page';html.classList.add('nebula-page-turn');
  function record(p){
   flight={from,to:target,kind:'page',progress:p,camera:{...Cosmos.telemetry.camera},cursor:{...cursor},copy:1,offset:{x:0,y:0},scale:1,amount:1,clouds:stats.clouds,scene:position};
   stage.dataset.nebulaProgress=p.toFixed(4);
  }
  try{
   Cosmos.setFlight(0,1340,530,false,{from,to:target,start:0,span:1,external:true});
   Cosmos.paintFlight();record(0);
   await tween(155,p=>{
    const f=1-smooth(p);
    LearningMotion.fade(outgoing,f,reverse?8:-8);
    if(from===17)$('connector').style.opacity=String(f);
    if([24,38,39,25,26,42,27].includes(from)&&![24,38,39,25,26,42,27].includes(target))$('focus').style.opacity=f;
    record(.13*p);
   },true);
   LearningMotion.fade(outgoing,1);
   await direct(target);position=target;decorate(target);Object.assign(cursor,source);paintCursor();
   const change=LearningMotion.frames(from,target),connect=launch?.connect();
   try{
    clip?.paint(0);change.frame(0);connect?.(0);record(.13);
    await tween(change.timing,p=>{clip?.paint(p);change.frame(p);connect?.(p);record(.13+.87*p)},true);
   }finally{change.release()}
  }finally{
   launch?.release();clip?.release();html.classList.remove('nebula-page-turn');travel=false;
   delete stage.dataset.nebulaKind;delete stage.dataset.nebulaProgress;
   await direct(target);Cosmos.finishFlight();checkpoint(target);
  }
 }
 async function transition(target){
  if(reduced){await direct(target);return;}
  const from=step,bothInside=!isOverview(from)&&!isOverview(target),kind=bothInside?(learningGroup(from)===learningGroup(target)?'page':'pan'):!isOverview(target)?'enter':'exit';
  if(kind==='page'){await turnPage(from,target);return;}
  const a=Cosmos.volume.at(from),b=Cosmos.volume.at(target),source={...cursor};let end;Cosmos.holdFlight(from);
  $('connector').style.opacity=0;
  // Resolve the real destination after layout. Both snapshots are prepared
  // in the same task so the audience always sees the outgoing checkpoint.
  await direct(target);end=from===15&&target===16?LearningMotion.landing():{...cursor};await direct(from);
  if(from===15&&target===16){await OpeningGuidance.press(LEARN_CONTROL);Object.assign(source,cursor);}
  travel=true;active=true;position=from;stage.dataset.nebulaActive='true';stage.dataset.nebulaTravel='true';stage.dataset.nebulaKind=kind;
  const duration=kind==='pan'?2130:2530,dx=b.x-a.x,dy=b.y-a.y;
  function frameAt(p){
   const q=Cosmos.volume.flightProgress(p),incoming=p>=.5;
   Cosmos.setFlight(p,1340,530,false,{from,to:target,start:0,span:1,duration:duration/1000,external:true});Cosmos.paintFlight();const camera=Cosmos.telemetry.camera,anchor=incoming?b:a;
   const copy=kind==='pan'?(incoming?smooth((q-.515)/.29):1-smooth((q-.195)/.29)):(incoming?smooth((p-.515)/.405):1-smooth((p-.08)/.405));
   // The text floats slightly nearer than the nebula centre. Limit
   // lateral parallax so its last line leaves only once its ink has faded.
   const depth=kind==='pan'?Math.max(.92,slideZ-camera.z):Math.max(1.7,slideZ-camera.z);
   const x=F*(anchor.x-camera.x)/depth,y=F*(anchor.y-camera.y)/depth;
   stage.style.setProperty('--nebula-copy',copy);stage.style.setProperty('--nebula-x',x+'px');stage.style.setProperty('--nebula-y',y+'px');stage.style.setProperty('--nebula-panel','1');
   const arc=Math.sin(Math.PI*p);Object.assign(cursor,{x:Math.max(40,Math.min(1868,mix(source.x,end.x,smooth(p))+Math.sign(dx)*75*arc)),y:Math.max(45,Math.min(1000,mix(source.y,end.y,smooth(p))+Math.sign(dy)*95*arc))});paintCursor();

   flight={from,to:target,kind,progress:p,camera:{...camera},cursor:{...cursor},copy,offset:{x,y},scale:1,amount:1,clouds:stats.clouds,scene:position};stage.dataset.nebulaProgress=p.toFixed(4);
  }
  try{
   frameAt(0);await tween(duration*.5,t=>frameAt(t*.5),true);
   await direct(target);position=target;decorate(target);
   if(from===15&&target===16)LearningMotion.landing();
   frameAt(.5);await tween(duration*.5,t=>frameAt(.5+t*.5),true);
   if(from===15&&target===16){
    stage.dataset.nebulaTravel='false';Cosmos.finishFlight();
    await LearningMotion.pick();
   }
  }
  finally{travel=false;stage.dataset.nebulaTravel='false';delete stage.dataset.nebulaProgress;delete stage.dataset.nebulaKind;for(const key of ['copy','x','y','panel'])stage.style.removeProperty('--nebula-'+key);await direct(target);Cosmos.finishFlight();checkpoint(target);}
 }
 return{init,owns,handles,cameraAt,pointerAt,checkpoint,paint,paintBackdrop,transition,backdropKey:'world',get travelling(){return travel},get stats(){return{...stats,flight}},get nodes(){return nodes.map(n=>({...n,camera:{...n.camera}}))}};
})();
