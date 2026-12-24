import {BabylonView,createPixelView} from '../../../games/signal-frontier/babylon-view.js';
const pixel=new URLSearchParams(location.search).get("renderer")==="pixel"?await import("./pixel-preview.js"):null;
const E=window.SignalEngine,$=id=>document.getElementById(id),catalog=await fetch('BABYLON_ART_REFERENCES.json').then(r=>r.json()),
  view=pixel?await createPixelView($("field")):new BabylonView($('field')),origin=pixel?{x:823,y:485}:{x:180,y:750};
let scene,unit,kind,reference,time=0,previous=0,running=true,frame=0,pose=null;
const titles={medic:'Медик',shield:'Щитоносец',grenadier:'Гранатомётчик',armored:'Бронемашина',warden:'Страж',flamer:'Огнемётчик',
  bomber:'Подрывник',tank:'Танк',mortar:'Миномёт',condenser:'Конденсатор',carrier:'Носитель архива','archive-gate':'Архивные ворота','power-node':'Узел питания','archive-depot':'Хранилище архива'};
const roster=[...catalog.assets,...Object.keys(E.C).filter(k=>!catalog.assets.some(a=>(a.engineKind||a.kind)===k)).map(kind=>({kind,title:titles[kind]||kind}))];
const hostile=new Set(['runner','sentinel','warden','rocket','flamer','bomber','tank','mortar','jammer','turret','bastion','citadel','archive-gate','archive-depot','power-node']);
for(const item of roster){const option=document.createElement('option');option.value=item.kind;option.textContent=item.title;$('model').append(option);}
pixel?.setup(view,roster,choose);
function layout(){
  if(pixel)return pixel.arrange();
  const aside=document.querySelector('aside'),stage=$('stage');
  if(innerWidth<=700&&innerHeight>innerWidth){
    const top=document.querySelector('header').getBoundingClientRect().bottom+10,bottom=document.querySelector('footer').getBoundingClientRect().top-12,
      height=Math.min(170,Math.max(104,(bottom-top)*.28));
    aside.style.top=top+'px';aside.style.height=height+'px';$('reference').style.height=(height-16)+'px';
    stage.style.top=(aside.hidden?top:top+height+12)+'px';stage.style.bottom=(innerHeight-bottom)+'px';
  }else {aside.removeAttribute('style');stage.removeAttribute('style');$('reference').removeAttribute('style');}
}
function choose(value){
  reference=roster.find(a=>a.kind===value)||roster[0];kind=reference.engineKind||reference.kind;
  $('model').value=reference.kind;document.querySelector('aside').hidden=!!pixel||!reference.preview;
  if(!pixel&&reference.preview){
    $('reference').src=reference.preview;$('reference').alt=reference.title+' — выбранный рисунок';
    $('reference-note').textContent=reference.note||reference.promptId+' · исходный рисунок из вашей библиотеки.';
  }else{$('reference').removeAttribute('src');$('reference').alt='';$('reference-note').textContent='';}
  $('angle').value=E.C[kind].speed?'35':'0';
  pixel?.selectKind(kind);
  scene=E.make('classic');unit={...E.hero(scene),id:1,kind,team:hostile.has(kind)?1:0,hp:E.C[kind].hp,
    ...origin,angle:0,jobs:[],build:0,cargo:0,path:[],work:'idle',combat:{mode:'idle',angle:0,time:0,total:.65}};
  if(E.construction.shapes[kind])unit.construction={turn:0,footprint:[...E.construction.shapes[kind]],builderId:null};
  if(reference.sector)unit.sector=reference.sector;
  else if(pixel&&kind==="bastion")unit.sector="north";
  scene.units=[unit];scene.heroId=unit.id;scene.bullets=[];scene.events=[];scene.caches=[];
  scene.relay.unknown=true;scene.terminal.unknown=true;view.reset(scene);time=0;previous=0;pose=null;
  history.replaceState(null,'','#'+reference.kind);layout();paint();
}
function armourWidth(kind){
  return ["tank","artillery","mortar","armored"].includes(kind)?122:kind==="carrier"?88:kind==="hero"?98:kind==="drone"||kind==="scout"?68:86;
}
function paint(){
  const state=$('state').value,angle=Number($('angle').value)*Math.PI/180,walking=state==='walk'&&E.C[kind].speed>0;
  // A paused preview may only draw once after a turn. Fit the new footprint.
  if(unit.construction)unit.construction.turn=((Math.round(-angle/(Math.PI/2))%4)+4)%4;
  const rect=$('stage').getBoundingClientRect(),building=!E.C[kind].speed,
    w=unit.construction?E.construction.shape(unit)[0]*40:building?E.C[kind].r*1.8:75,
    h=unit.construction?E.construction.shape(unit)[1]*40:building?E.C[kind].r*1.6:70,
    zoom=pixel?Math.min(building?4:9,rect.width/(building?Math.max(w,h)+34:armourWidth(kind)),rect.height/(building?h*.73+86:84)):
      Math.max(.3,Math.min(building?4:8,rect.width/(w+35),rect.height/((h+(building?95:40))*.73)));
  scene.t=time;scene.reload=state==='reload'?1.1-(time%1.1):0;scene.dashT=0;
  unit.x=origin.x+(walking?Math.cos(angle)*Math.sin(time*.75)*14:0);unit.y=origin.y+(walking?Math.sin(angle)*Math.sin(time*.75)*14:0);
  unit.angle=angle;unit.hp=state==='wreck'?0:state==='damage'?E.C[kind].hp*.35:E.C[kind].hp;
  unit.hit=state==='damage'&&time%1<.1?.1:0;unit.flash=state==='fire'&&time%.8<.1?.1-time%.8:0;
  unit.combat={mode:state==='aim'?'aim':'idle',angle,time:state==='aim'?.65-(time%.65):0,total:.65};unit.wind=unit.combat.time;
  unit.build=state==='build'?6*(1-(time%8)/8):0;unit.cargo=kind==='drone'?Math.floor(time%5):0;unit.work=state==='work'?'gather':'idle';
  const action=pixel?.sample(kind,state,time,angle,unit,scene,origin,view);
  scene.observationTask={target:null};scene.fog=undefined;
  view.tactical={overview:false,x:origin.x,y:origin.y-(pixel?19:12),zoom};
  const ui={mode:'tactical',modelPreview:true,reduced:false,selectionIds:[],mapArea:{x:rect.left,y:rect.top,right:rect.right,bottom:rect.bottom}};
  // Exercise the real memory path without inventing new activity in explored fog.
  view.camera={x:origin.x,y:origin.y-(pixel?19:12),scale:zoom};
  const draw=view.models.draw,service=view.serviceActivity;
  view.serviceActivity=s=>{service.call(view,s);if(pixel)return pixel.service(view,unit,action);if(kind==='bunker'&&state==='occupied')view.garrisonActivity.set(unit.id,Array.from({length:4},()=>({care:{inside:true}})));};
  if(state==='memory')view.models.draw=(u,s,ui)=>draw.call(view.models,u,s,{...ui,memory:true},true);
  view.render(scene,ui,1/60);view.models.draw=draw;view.serviceActivity=service;
  $('degrees').value=$('angle').value+'°';const d=view.diagnostics();$('stats').textContent=pixel?'WebGL 2 · '+$('model').selectedOptions[0].text:d.parts+' подвижных узлов · '+d.drawCalls+' вызовов сцены';
  pose={time,state,angle,kind};
  if(!running&&!document.hidden&&view.memoryNeedsRefine&&!frame)frame=requestAnimationFrame(()=>{frame=0;paint();});
}
function tick(now){frame=0;if(previous)time+=Math.min(.05,(now-previous)/1000)*(pixel?.speed()||1);previous=now;paint();if(running&&!document.hidden)frame=requestAnimationFrame(tick);}
function playback(){if(frame)cancelAnimationFrame(frame);frame=0;previous=0;$('pause').textContent=running?'Остановить анимацию':'Продолжить';$('pause').setAttribute('aria-pressed',String(!running));layout();if(running&&!document.hidden)frame=requestAnimationFrame(tick);else paint();}
$('model').addEventListener('change',()=>choose($('model').value));$('state').addEventListener('change',()=>{time=0;view.reset(scene);paint();});$('angle').addEventListener('input',paint);
$('pause').addEventListener('click',()=>{running=!running;playback();});addEventListener('resize',()=>{view.resize();layout();paint();});document.addEventListener('visibilitychange',playback);
choose(location.hash.slice(1)||'hero');playback();
window.SignalModelGallery={choose,pause(){running=false;playback();},state(value,preserveActivity=false){$('state').value=value;if(!preserveActivity){time=0;view.reset(scene);}paint();},
  angle(value){$('angle').value=String(value);paint();},advance(seconds){time+=seconds;paint();},snapshot:()=>structuredClone(scene),diagnostics:()=>({pose,graphics:view.diagnostics()}),view:()=>view};
