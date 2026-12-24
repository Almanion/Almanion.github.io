/* Southern arc of the Ashen Junction. Only a new western deployment owns
 * this layout. No coordinates, knowledge or balances of older saves migrate. */
(function (root) {
  "use strict";
  const T = typeof module !== "undefined" && module.exports ? require("./terrain") : root.SignalTerrain,
    D = typeof module !== "undefined" && module.exports ? require("./districts") : root.SignalDistricts;
  const id = "districts-arc", W = 4400, H = 4960;
  const regions = [
    ["S19", "Соляная низина", 160, 3960, 1000, 840, 0],
    ["S20", "Ремонтное кольцо", 1400, 4000, 880, 880, 1],
    ["S21", "Стеклянный разлом", 2520, 4080, 1000, 800, 1],
    ["S22", "Приливная станция", 3680, 3120, 640, 1400, 2],
    ["S23", "Восточный карниз", 3680, 1440, 640, 1440, 2],
    ["S24", "Метеопост", 3720, 280, 560, 920, 2],
  ].map(([id, name, x, y, w, h, level]) => ({ id, name, x, y, w, h, level }));
  const cuts = [
    [160,3960,160,240], [160,4600,240,200], [880,4640,280,160], [1040,3960,120,160],
    [1400,4000,240,120], [1400,4680,160,200], [2160,4760,120,120],
    [2520,4080,120,200], [3160,4080,160,80], [3280,4640,240,240], [2520,4800,240,80],
    [3680,3120,120,120], [4200,3120,120,280], [4120,4360,200,160], [3680,3800,160,160],
    [3680,1440,200,120], [4160,1960,160,280], [4200,2640,120,240],
    [3720,280,160,160], [4120,280,160,80], [3720,1040,120,160],
  ];
  const links = [
    ["salt-bridge",400,3680,240,360,0,0],
    ["salt-walk",960,3680,40,400,0,0],
    ["ring-ramp",1000,4280,560,240,0,1,"x"],
    ["arsenal-spur",2080,3680,200,480,1,1],
    ["glass-bridge",2200,4520,440,200,1,1],
    ["glass-spur",2640,3640,240,560,1,1],
    ["tide-ramp",3240,4200,640,240,1,2,"x"],
    ["tide-spur",3280,3440,520,160,1,2,"x"],
    ["rim-bridge",3800,2720,240,560,2,2],
    ["citadel-rear",3440,2080,360,240,2,2],
    ["weather-bridge",4000,1080,160,480,2,2],
    ["weather-spur",3440,640,400,200,2,2],
  ].map(([id,x,y,w,h,from,to,axis]) => ({id,x,y,w,h,from,to,axis}));
  const walls = [
    [240,4340,200,80,"ridge"], [680,4040,160,120,"ridge"], [680,4520,120,80,"rail"],
    [1560,4120,200,120,"depot"], [1960,4520,120,120,"barrier"], [1640,4680,120,120,"rail"],
    [2760,4320,120,80,"ridge"], [3120,4640,120,160,"depot"],
    [3960,4000,200,120,"factory"], [4160,3560,80,200,"rail"], [3840,3320,120,80,"barrier"],
    [3760,1840,160,120,"comms"], [4000,2320,160,120,"depot"], [4160,2560,80,80,"rail"],
    [3920,440,200,120,"comms"], [4120,840,80,120,"barrier"],
  ].map(([x,y,w,h,role]) => ({x,y,w,h,role}));
  const roads = [
    [[520,3520],[520,4380],[1080,4400],[1800,4400],[1880,4480],[1880,4620],[1960,4700],[2100,4700],
      [2180,4620],[2640,4620],[3160,4320],[3900,4320],[3900,4160],[3880,4070],[3880,3560]],
    [[2140,3440],[2140,4200],[1820,4400]],
    [[2760,3480],[2760,4220],[3020,4220],[3160,4320]],
    [[3240,3520],[3920,3520],[4030,3410],[4030,3290],[3920,3180],[3920,2840],[3920,2640],
      [3840,2380],[3840,2200],[4080,1880],[4080,740],[3400,740]],
    [[3200,2200],[3840,2200]],
  ];
  const gate = {x:3560,y:2080,w:40,h:240,gate:"rim"};
  const locks = [{x:4040,y:1720}, {x:3860,y:2600}];
  const capsule = {x:360,y:2860}, ring = {x:1800,y:4400};
  const antennae = [{x:440,y:1140}, {x:1760,y:680}];
  const vein = {id:"glass",x:3000,y:4560,stock:1440};
  const mines = [...D.mines,vein,{id:"storm",x:3920,y:920,stock:480,resource:"matter"}];
  const caches = [...D.caches,{id:"S-C01",x:360,y:4240},{id:"S-C02",x:4160,y:4280}];
  const guards = [
    ["runner",520,4100],["sentinel",760,4320],["sentinel",840,4640],
    ["runner",1920,4240],["sentinel",2120,4680],
    ["warden",2960,4280],["sentinel",3240,4500],["rocket",2680,4440],
    ["flamer",4040,3840],["warden",3960,3240],["tank",4040,3520],["sentinel",4080,4200],
    ["warden",4020,2640],["bomber",4100,2480],["sentinel",3980,2060],["mortar",4240,1800],
    ["tank",3980,1560],["rocket",4220,1600],
    ["sentinel",3800,660],["runner",4160,680],["warden",4040,1000],
  ];
  // These are actual soldiers stationed on either approach. Scouting and
  // clearing the routes before starting the ring prevents the counterattack.
  const relief = [
    [["runner",900,4420],["sentinel",840,4480],["runner",800,4360]],
    [["sentinel",2700,4600],["flamer",2660,4740],["runner",2800,4700]],
  ];
  const districts = [...D.regions,...regions];
  const blocked = [...D.walls,...walls,gate];
  let terrain, closed, opened;
  function geometry() {
    return terrain ||= T.create({ W,H,regions,links,cuts });
  }
  function world(s, base) {
    if (!closed) {
      closed = { ...base,id,W,H,regions:districts,districts,links:[...base.links,...links],
        walls:blocked,roads:[...D.roads,...roads],revision:"rim-closed" };
      opened = { ...closed,walls:blocked.slice(0,-1),revision:"rim-open" };
    }
    return s?.arc?.open ? opened : closed;
  }
  const enabled = s => s?.version === 15 && s?.campaign?.id === "frontier-9";
  const identifies = s => s === id || s?.id === id || s?.map === id || enabled(s);
  function seed(s, spawn) {
    s.arc = { rescue:0,charge:0,sync:0,hold:0,open:false,locks:0,extracted:false };
    s.version = 15;
    for (const u of s.units) u.map = id;
    for (const [kind,x,y] of guards) spawn(kind,x,y);
    for (const team of relief) for (const [kind,x,y] of team) spawn(kind,x,y);
    for (const p of locks) spawn("turret",p.x,p.y);
    s.campaign.mines = mines.map(m=>({...m,remaining:m.stock}));
    s.caches = caches.map(c=>({...c,taken:false,charge:0}));
  }
  function protectedPoints(s) {
    return [...(s.arc.rescue ? [] : [{...capsule,r:48}]),
      ...antennae.map(p=>({...p,r:70})),{...ring,r:140}];
  }
  const ALLOY = 80, MATTER = 40, QUOTA = 96, SYNC = 8, HOLD = 20;
  const near = (u,p,r) => Math.abs(u.x-p.x)<=r && Math.abs(u.y-p.y)<=r &&
    (u.x-p.x)**2+(u.y-p.y)**2 <= r*r;
  const mobile = (u,E) => u.hp>0 && !u.care?.inside && u.kind!=="drone" && E.C[u.kind].speed>0;
  const inRing = (u,E) => near(u,ring,136) && mobile(u,E) && E.clear(u,ring);
  const extracted = s => vein.stock - s.campaign.mines.find(m=>m.id===vein.id).remaining;
  const contact = (s,E,p) => s.units.some(u=>!u.team && near(u,p,82) && mobile(u,E) && E.clear(u,p));
  function interaction(s,E) {
    const h = E.hero(s);
    if (!s.arc.rescue && !h.care && near(h,capsule,76) && E.visible(s,0,capsule))
      return {type:"rescue",target:capsule,allowed:true,progress:s.arc.charge,label:"Забрать экипаж"};
    return null;
  }
  function radar(s, team) {
    if (team || s.arc.sync!==SYNC) return [];
    return antennae.map((p,i)=>({...p,id:"array-"+i,radius:620,map:id}));
  }
  function signal(s,E,key,point,stage="done") {
    E.emit(s,"field-task",point.x,point.y,{key,stage});
  }
  function respond(s,E,group) {
    // Divert the existing patrol by moving its home post. The normal guard
    // behaviour still decides when to engage, approach, break off or retreat.
    const team = relief[group];
    let moved = 0;
    for (const [i,[kind,x,y]] of team.entries()) {
      const u = s.units.find(u=>u.hp>0 && u.team && u.kind===kind && u.ai?.home.x===x && u.ai.home.y===y);
      if (!u) continue;
      u.ai.home = {x:ring.x+(group?1:-1)*60,y:ring.y+(i-1)*60};
      u.think = 0;
      moved++;
    }
    if (moved) signal(s,E,"ring",ring,group?"east":"west");
  }
  const increment = (v,dt,max) => v+dt >= max-1e-8 ? max : v+dt;
  function tick(s,E,dt,pickingUp) {
    const a=s.arc, h=E.hero(s), base=E.living(s,"base");
    if (a.rescue===0) {
      a.charge = pickingUp ? increment(a.charge,dt/1.5,1) : Math.max(0,a.charge-dt);
      if (a.charge===1) {
        a.rescue=1;
        signal(s,E,"rescue",capsule,"return");
      }
    } else if (a.rescue===1 && base && h.hp>0 && !h.care && near(h,base,128) && E.clear(h,base)) {
      a.rescue=2;
      s.economy.alloy+=ALLOY;
      signal(s,E,"rescue",base);
    }
    if (a.sync<SYNC && antennae.every(p=>contact(s,E,p))) {
      a.sync=increment(a.sync,dt,SYNC);
      if (a.sync===SYNC) signal(s,E,"array",antennae[0]);
    }
    if (a.hold<HOLD) {
      let ours=false, blocked=false;
      for (const u of s.units) {
        if (!inRing(u,E)) continue;
        if (u.team) blocked=true; else ours=true;
      }
      if (ours && !blocked) {
        const before=a.hold;
        a.hold=increment(a.hold,dt,HOLD);
        if (!before) respond(s,E,0);
        if (before<9 && a.hold>=9) respond(s,E,1);
        if (a.hold===HOLD) signal(s,E,"ring",ring);
      }
    } else {
      for (const u of s.units)
        if (!u.team && u.hp>0 && E.C[u.kind].speed && u.hp<E.C[u.kind].hp && !u.care &&
          u.repair===0 && near(u,ring,175) && E.clear(u,ring))
          u.hp=Math.min(E.C[u.kind].hp,u.hp+dt*8);
    }
    if (!a.extracted && extracted(s)>=QUOTA) {
      a.extracted=true;
      s.economy.matter+=MATTER;
      signal(s,E,"glass",vein);
    }
    if (a.open) return;
    for (const u of s.units) if (u.kind==="turret" && u.hp<=0)
      for (let i=0;i<locks.length;i++)
        if (u.x===locks[i].x && u.y===locks[i].y) a.locks |= 1<<i;
    if (a.locks===3) {
      a.open=true;
      E.construction.invalidate(s);
      E.refreshRecon(s);
      signal(s,E,"rim",locks[0]);
    }
  }
  function validate(s) {
    if (!enabled(s)) return s.arc===undefined;
    const a=s.arc, valid=(v,max)=>Number.isFinite(v) && v>=0 && v<=max;
    if (!a || s.east!==undefined || s.campaign.resources!==2 ||
        ![0,1,2].includes(a.rescue) || !valid(a.charge,1) || (a.rescue>0)!==(a.charge===1) ||
        !valid(a.sync,SYNC) || !valid(a.hold,HOLD) || a.extracted!==(extracted(s)>=QUOTA) ||
        ![0,1,2,3].includes(a.locks) || a.open!==(a.locks===3)) return false;
    return locks.every((p,i)=>{
      const towers=s.units.filter(u=>u.kind==="turret" && u.team===1 && u.x===p.x && u.y===p.y);
      return towers.length===1 && (towers[0].hp<=0)===!!(a.locks & (1<<i));
    });
  }
  const tasks = {
    rescue:{name:"Последняя капсула", reward:"+80 сплава", hint:"У капсулы удерживайте кнопку действия. Верните экипаж на главную базу."},
    array:{name:"Стереосигнал", reward:"Постоянный обзор у обеих антенн", hint:"Поставьте по бойцу у каждой антенны на 8 секунд. Разведчик тоже подходит."},
    ring:{name:"Тёплый пуск", reward:"Ремонт и лечение · 8 ед./с", hint:"Удерживайте площадку бойцами 20 секунд. Враг в круге останавливает запуск."},
    glass:{name:"Глубокая жила", reward:"+40 тёмной материи", hint:"Постройте экстрактор у жилы в разломе. Назначьте зонды и добудьте 96 сплава."},
    rim:{name:"Обход цитадели",reward:"Мост в тыл цитадели", hint:"Уничтожьте обе сторожевые башни на восточном карнизе. Мост откроется для всей армии."},
  };
  const names = Object.keys(tasks);
  function complete(s,key) {
    const a=s.arc;
    return key==="rescue"?a.rescue===2:key==="array"?a.sync===SYNC:key==="ring"?a.hold===HOLD:
      key==="glass"?a.extracted:key==="rim" && a.open;
  }
  function count(s) {
    return names.reduce((n,key)=>n+Number(complete(s,key)),0);
  }
  // Waypoints are intercepted coordinates only. No live enemy/vein information
  // is needed for the journal, even while the target remains in the fog.
  function points(s,key) {
    const a=s.arc;
    switch (key) {
      case "rescue":return a.rescue?[{x:320,y:2560}]:[capsule];
      case "array":return antennae;
      case "ring":return [ring];
      case "glass":return [vein];
      case "rim":return a.open?[{x:3580,y:2200}]:!a.locks?locks:[locks[a.locks===1?1:0]];
      default:return [];
    }
  }
  function progress(s,E,key) {
    const a=s.arc;
    if (complete(s,key)) return "Завершено";
    switch (key) {
      case "rescue":return a.rescue?"Верните экипаж на базу":a.charge?"Эвакуация · "+Math.floor(a.charge*100)+"%":"Заберите экипаж";
      case "array":return "Антенны "+antennae.filter(p=>contact(s,E,p)).length+"/2 · "+Math.floor(a.sync)+"/8 с";
      case "ring":{
        const contested=s.units.some(u=>u.team && inRing(u,E) && E.visible(s,0,u));
        return (contested?"Враг в круге":"Удерживайте круг")+" · "+Math.floor(a.hold)+"/20 с";
      }
      case "glass":return "Добыто "+Math.min(QUOTA,extracted(s))+"/96 сплава";
      case "rim":return "Башни · "+(a.locks?1:0)+"/2";
      default:return "";
    }
  }
  const api = {id,geometry,world,enabled,identifies,regions,districts,links,cuts,walls,roads,gate,locks,guards,relief,
    mines,caches,capsule,antennae,ring,vein,seed,protectedPoints,interaction,radar,tick,validate,
    ALLOY,MATTER,QUOTA,SYNC,HOLD,tasks,names,count,complete,points,progress};
  if (typeof module !== "undefined" && module.exports) module.exports=api;
  else root.SignalArc=api;
})(typeof globalThis !== "undefined" ? globalThis : window);
