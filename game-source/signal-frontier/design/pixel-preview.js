// Local art inspection only. These previews feed the shipped SpriteModels the
// same poses, attack clocks and service activities it receives in an operation.
const $=id=>document.getElementById(id);
const labels={
  demo:"Обзор",idle:"Покой",walk:"Движение",aim:"Прицеливание",fire:"Огонь",reload:"Перезарядка",
  link:"Терминал",dash:"Рывок",heal:"Лечение",shield:"Защита",work:"Добыча",weld:"Ремонт",
  cargo:"Доставка",matter:"Тёмная материя",build:"Строительство",train:"Производство",
  occupied:"Гарнизон",care:"Лазарет",guard:"Оборона",open:"Без щита",off:"Нет питания",
  blast:"Подрыв",damage:"Повреждение",wreck:"Обломки",memory:"Память тумана"
};
const actions={
  hero:"walk fire reload dash link",rifle:"walk fire",medic:"walk heal",shield:"walk shield fire",grenadier:"walk aim fire reload",
  scout:"walk",drone:"walk work cargo matter weld",armored:"walk fire",artillery:"walk aim fire",
  runner:"walk aim fire",bomber:"walk blast",flamer:"walk aim fire",tank:"walk aim fire",mortar:"walk aim fire",
  sentinel:"walk aim fire",warden:"walk aim fire",rocket:"walk aim fire",
  base:"train guard",outpost:"build train care guard",barracks:"build train",foundry:"build train howitzer",arsenal:"build train",
  bunker:"build occupied",logistics:"build",condenser:"build train",bastion:"fire",citadel:"fire open",turret:"fire",
  carrier:"walk damage","power-node":"off",
};
const groups=[
  ["Отряд",["hero","rifle","shield","medic","grenadier","scout","drone","armored","artillery"]],
  ["База",["base","barracks","foundry","outpost","logistics","arsenal","bunker","condenser"]],
  ["Противник",["sentinel","runner","warden","rocket","bomber","flamer","tank","mortar","turret","jammer","bastion","bastion-south","citadel"]],
  ["Архив",["carrier","archive-gate","power-node","archive-depot"]]
];
const armour=["armored","tank","artillery","mortar"];
let clips,walking,travel=0,previous=0;
function title(kind,key){
  if(key==="wreck"&&kind==="carrier")return "Нужен ремонт";
  if(key==="howitzer")return "Сборка артиллерии";
  if(key==="train"){
    if(kind==="condenser")return "Добыча материи";
    if(kind==="outpost")return "Переработка сплава";
    if(kind==="arsenal")return "Исследование";
    if(kind==="foundry")return "Сборка бронемашины";
    if(kind==="barracks")return "Подготовка бойцов";
  }
  return labels[key];
}
function element(type,id,text){
  const node=document.createElement(type);node.id=id;node.textContent=text;return node;
}
export function setup(view,roster,choose){
  // Keep the inspection deck clear of the classic map's walls when the
  // wide mobile camera pulls back. Never mutate the shared battlefield.
  const map=view.map.bind(view);
  let deck;
  view.map=world=>{
    if(world.id!=="classic")return map(world);
    if(!deck)deck={...world,walls:[]};
    return map(deck);
  };
  const select=$("model");
  select.replaceChildren();
  for(const [name,keys] of groups){
    const group=document.createElement("optgroup");group.label=name;
    for(const key of keys){
      const item=roster.find(a=>a.kind===key);
      const title=key==="warden"?"Тяжёлый страж":item.title;
      group.append(new Option(title,key));
    }
    select.append(group);
  }
  document.querySelector("h1").textContent="Тактический пиксель";
  document.title="Предел сигнала · Тактический пиксель";
  document.querySelector("header a").href="../../../games/signal-frontier/?renderer=pixel";
  document.querySelector("footer small").hidden=true;
  $("field").setAttribute("aria-label","Пиксельная модель из игры");
  $("stage-label").textContent="";
  for(const dir of [-1,1]){
    const button=element("button",dir<0?"previous":"next",dir<0?"‹":"›");
    button.setAttribute("aria-label",dir<0?"Предыдущая модель":"Следующая модель");
    button.onclick=()=>choose(select.options[(select.selectedIndex+dir+select.length)%select.length].value);
    if(dir<0)select.before(button);else select.after(button);
  }
  const speed=element("select","speed","");
  speed.setAttribute("aria-label","Скорость показа");
  for(const v of [1,.5,.25])speed.append(new Option(String(v).replace(".",",")+"×",String(v)));
  $("pause").before(speed);
  // Follow links to another workshop even when the gallery is already open.
  window.addEventListener("hashchange",()=>{
    const key=location.hash.slice(1);
    if(select.value!==key)choose(key);
  });
  document.addEventListener("keydown",event=>{
    if(event.target.matches("input,select,button,a"))return;
    if(event.key==="ArrowLeft")$("previous").click();
    if(event.key==="ArrowRight")$("next").click();
    if(event.key===" "){event.preventDefault();$("pause").click();}
  });
  // A virtual treadmill keeps the feet centred while accumulating real
  // distance in the existing motion cache, even when the preview is slowed.
  const pose=view.pose.bind(view);
  view.pose=(u,s,ui)=>{
    if(!window.SignalEngine.C[u.kind].speed)return pose(u,s,ui);
    if(s.t<previous)travel=0;
    const dt=Math.max(0,s.t-previous);previous=s.t;
    if(walking)travel+=dt*window.SignalEngine.C[u.kind].speed;
    const a=u.drive?.heading??u.angle;
    return pose({...u,x:travel*Math.cos(a),y:travel*Math.sin(a)},s,ui);
  };
}
export function selectKind(kind){
  clips=actions[kind]?.split(" ")||[];
  const items=["demo","idle",...clips];
  if(!items.includes("damage"))items.push("damage");
  if(kind!=="archive-gate")items.push("wreck");
  if(!window.SignalEngine.C[kind].speed)items.push("memory");
  $("state").replaceChildren(...items.map(key=>new Option(title(kind,key),key)));
  const angle=$("angle"),building=window.SignalEngine.construction.shapes[kind];
  angle.step=building?90:1;
  angle.max=building?270:359;
  angle.value=window.SignalEngine.C[kind].speed?22:0;
  travel=previous=0;
}
export function speed(){return Number($("speed").value);}
export function arrange(){
  const stage=$("stage");
  stage.style.top=(document.querySelector("header").getBoundingClientRect().bottom+4)+"px";
  stage.style.bottom=(innerHeight-document.querySelector("footer").getBoundingClientRect().top+4)+"px";
}
export function sample(kind,state,time,angle,u,s,origin,view){
  const building=!window.SignalEngine.C[kind].speed;
  const duration=building?4.6:2.2;
  const demo=state==="demo";
  // Show the working mechanism immediately. The construction sequence can
  // be inspected in its own mode without demolishing the preview every loop.
  const list=building?[...clips.filter(k=>k!=="build"),"idle"]:["idle",...clips];
  const action=demo?list[Math.floor(time/duration)%list.length]:state;
  const t=demo?time%duration:time,period=t%1.25,part=period/1.25;
  $("stage-label").textContent=demo&&list.length>1?title(kind,action):"";
  walking=action==="walk"||action==="cargo"||action==="matter"||action==="dash";
  const hit=action==="damage",shot=action==="fire"||action==="guard";
  const pulse=kind==="rifle"||kind==="hero"?period%.31:period;
  const aiming=action==="aim"||action==="blast";
  const burst=action==="fire"&&kind==="flamer";
  const rotating=armour.includes(kind)||["turret","bastion","citadel"].includes(kind);
  const aim=angle+(rotating&&state!=="memory"&&action!=="idle"?Math.sin(t*2)*.67:0);
  u.x=origin.x;u.y=origin.y;
  u.hp=action==="wreck"?0:hit?window.SignalEngine.C[kind].hp*.28:window.SignalEngine.C[kind].hp;
  u.hit=hit&&period<.12?.12:0;
  u.flash=action==="heal"?Math.max(0,.24-period%.6):shot?Math.max(0,.1-pulse):0;
  u.cool=action==="reload"?2.6*(1-part):shot&&["hero","rifle","shield"].includes(kind)?
    Math.max(0,window.SignalEngine.C[kind].rate-pulse):0;
  u.combat={mode:aiming?"aim":burst?"fire":"idle",angle:aim,total:1.25,time:aiming?1.25-period:0};
  u.wind=u.combat.time;
  if(armour.includes(kind)){u.angle=aim;u.drive={heading:angle,speed:walking?80:0};}
  if(kind==="shield")u.guard={angle,lift:action==="shield"?Math.min(1,part*3):shot?1:0,
    pulse:action==="shield"?Math.max(0,.16-Math.abs(period-.8)):0};
  if(kind==="grenadier")u.grenadeAim=aiming?{remaining:.65*(1-part)}:null;
  u.work=action==="work"?"gather":"idle";
  u.cargo=["matter","cargo"].includes(action)?4:0;u.cargoType=action==="matter"?"matter":"alloy";
  const order=t%duration,production=action==="train"||action==="howitzer";
  const product=kind==="foundry"?(action==="howitzer"?"artillery":"armored"):
    kind==="barracks"?"rifle":kind==="base"?"drone":kind==="arsenal"?"armor":null;
  u.defense=action==="guard";
  u.jobs=production?[{action:product,duration,remaining:duration-order}]:[];
  u.build=action==="build"?6*(1-(demo?t/duration:(time%5)/5)):0;
  s.dashT=action==="dash"?.2-t%.2:0;
  s.reload=action==="reload"?1.1-t%1.1:0;
  s.terminal.channeling=action==="link";
  s.relay.online=action==="open";
  if(kind==="power-node")s.east={power:action==="off",upload:0};
  view.modelExits.clear();
  if(production&&time>=duration&&order<.85&&kind!=="condenser"&&kind!=="outpost")
    view.modelExits.set(u.x+":"+u.y,time-order);
  return action;
}
export function service(view,u,action){
  if(action==="care")view.infirmaryActivity.set(u.id,[{care:{inside:true}}]);
  if(action==="build")view.buildingActivity.set(u.id,[{active:true}]);
  if(action==="occupied")view.garrisonActivity.set(u.id,
    ["scout","grenadier","medic","rifle"].map((kind,slot)=>({kind,angle:slot===1?-.7:.7,
      flash:Math.max(0,.1-(view.modelClock+slot*.31)%1.3),care:{slot,inside:true,garrison:true}})));
  if(action==="weld")view.workerActivity.set(u.id,{arrived:true,active:true,
    contact:{x:u.x+Math.cos(u.angle)*21,y:u.y+Math.sin(u.angle)*21}});
}
