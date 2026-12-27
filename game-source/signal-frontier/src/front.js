/* Operation «Дальний рубеж». */
(function (root) {
  "use strict";
  const common = typeof module !== "undefined" && module.exports;
  const M = common ? require("./front-map") : root.SignalFrontMap;
  const Bases = common ? require("./front-bases") : root.SignalFrontBases;
  const HOLD = 45, ORE = 960, SYNC = 60, UPLOAD = 120;
  const stages = [
    {name:"Створ", action:"Захватить ретранслятор", detail:"Уничтожьте северный или южный форпост. Удерживайте узел тремя бойцами 45 с."},
    {name:"Литейная", action:"Запитать линию", detail:"Исследуйте сеть управления. Добывайте сплав у Кварцевого уступа или в Лагуне. Засчитываются обе жилы."},
    {name:"Параллакс", action:"Свести антенны", detail:"Разделите отряд. На каждой антенне одновременно должны стоять по два бойца в течение 60 с."},
    {name:"Завеса", action:"Закрепиться на востоке", detail:"Нужен оперативный контур. За антеннами постройте экстрактор, казармы или тяжёлый цех. Снесите глушитель или взломайте терминал разведчиком с модулем взлома."},
    {name:"Горизонт", action:"Передать сигнал", detail:"Уничтожьте цитадель артиллерией или обойдите её после взлома. Удерживайте станцию тремя бойцами 120 с."},
  ];
  const stops = [M.relay,M.veins[0],M.array[0],M.jammer,M.beacon];
  const targets=[[M.relay,"Створ"],[M.array[0],"Сев. антенна"],[M.array[1],"Юж. антенна"],
    [M.jammer,"Глушитель"],[M.terminal,"Терминал"],[M.beacon,"Станция"]];
  function targetName(goal,base) {
    if (base && goal.x===base.x && goal.y===base.y) return "Штаб";
    for (const [p,name] of targets) if (p.x===goal.x && p.y===goal.y) return name;
    return "Передовая";
  }
  const footholds = ["wind","rift"].map(id=>M.mines.find(m=>m.id===id));
  const fieldBase = (s,live=true)=>s.units.find(u=>!u.team && (!live || u.hp>0) &&
    u.x>=13200 && u.construction && !u.build && !u.construction.cancelled &&
    ["barracks","foundry","outpost"].includes(u.kind));
  // A report contains only intercepted launch data. Stale sightings are
  // assembled from the scout's frozen building records, never live enemy AI.
  function intelligence(s) {
    const reports=s.front.reports || [];
    const marks=s.recon.memory[0].filter(p=>p.type==="unit" && p.team===1);
    const find=p=>marks.find(m=>m.kind===p.kind && m.x===p.x && m.y===p.y);
    const bases=[];
    for(const [index,b] of M.bases.entries()){
      const fort=find(b);
      if(!fort && index>=2 && !reports.some(r=>r.index===index) && s.front.radio?.index!==index)continue;
      bases.push({
        index, name:b.name, x:b.x, y:b.y, zone:b.zone,
        down:fort?.hp===0, seenAt:fort?.seenAt,
        modules:b.sockets.map(find).flatMap((p,i)=>p?.hp>0?[Bases.names[i+1]]:[]),
      });
    }
    return bases;
  }
  const labels = [
    ["Кварц · север","Шлак · юг"],["Уступ · север","Лагуна · юг"],
    ["Северная","Южная"],["Глушитель","Терминал"],["Цитадель","Терминал"],
  ];
  // Keep the journal and the map in agreement, even when research at home
  // is the current prerequisite for a distant operation.
  function destinations(s, task) {
    const stage=s.front.stage;
    if (stage===5) return [];
    if (task.buildEast) return footholds.map((p,i)=>({...p,name:i?"Южный разлом":"Перешеек"}));
    const sites=[M.bases.slice(0,2), M.veins, M.array, [M.jammer,M.terminal], [M.bases[9],M.terminal]];
    const choices=task.points.length===1 && !task.atBase
      ? [task.target] : sites[stage];
    return choices.map((p,i)=>({x:p.x,y:p.y,name:choices.length===1?"К цели":labels[stage][i]}));
  }
  const rings = [
    [{...M.relay,r:175,need:3}],[],
    M.array.map(p=>({...p,r:165,need:2})),[],
    [{...M.beacon,r:190,need:3}],
  ];
  function seed(s,spawn) {
    s.version=16;
    s.campaign.id=M.profile;
    s.front={revision:2,stage:0,marks:[],link:0,sync:0,upload:0,approach:null,cursor:0,nextRaid:0,radio:null,reports:[]};
    for (const u of s.units) u.map=M.id;
    Object.assign(s.relay,M.relay);
    Object.assign(s.terminal,M.terminal);
    s.campaign.mines=M.mines.map(m=>({...m,remaining:m.stock}));
    s.caches=M.caches.map(p=>({...p,taken:false,charge:0}));
    Bases.seed(s,spawn);
    spawn("jammer",M.jammer.x,M.jammer.y);
    for (const [kind,x,y] of M.guards) spawn(kind,x,y);
  }
  function protectedPoints(s) {
    const points=[...rings[0],...rings[2],...rings[4],{...M.jammer,r:52}];
    for (const [i,camp] of s.campaign.camps.entries())
      if (s.units.some(u=>u.id===camp.source && u.hp>0)) {
        points.push({...M.bases[i],r:85});
        for (const p of M.bases[i].sockets) points.push({...p,r:78});
      }
    return points;
  }
  const complete=s=>s.front.stage===5;
  const standing=(s,index)=>s.units.some(u=>u.id===s.campaign.camps[index].source && u.hp>0);
  const firstDown=s=>!standing(s,0)||!standing(s,1);
  const secured=(s,stage)=>!standing(s,2*stage) && !standing(s,2*stage+1);
  const extracted=s=>M.veins.reduce((n,m)=>{
    const vein=s.campaign.mines.find(v=>v.id===m.id);
    return n+vein.stock-vein.remaining;
  },0);
  function occupation(s,E,p) {
    let count=0, contested=false;
    for (const u of s.units) {
      if (u.hp<=0 || u.care?.inside || !E.C[u.kind].speed || u.kind==="drone" ||
          Math.abs(u.x-p.x)>p.r || Math.abs(u.y-p.y)>p.r ||
          E.dist(u,p)>p.r || !E.clear(u,p)) continue;
      if (u.team) contested=true;
      else count++;
    }
    return {count,contested:count>0 && contested,ready:count>=p.need && !contested};
  }
  const nearest=(s,E,ps)=>ps.reduce((a,b)=>E.dist(E.hero(s),a)<=E.dist(E.hero(s),b)?a:b);
  function advance(s,E) {
    const f=s.front;
    f.marks.push(s.t);
    f.stage++;
    if (f.stage===1) {
      s.phase=3;
      s.checkpoint=2;
      Object.assign(s.relay,{online:true,charge:1,stability:1,started:s.t});
    }
    if (f.revision===2 && f.stage===4) {
      // The final link is public even before the first upload.
      // Leave space for the link confirmation before the first intercept.
      for (const camp of s.campaign.camps.slice(2*f.stage)) camp.cooldown=Math.min(camp.cooldown,8);
      f.nextRaid=s.t+8;
    }
    // Link completion is a radio event. It reveals a waypoint, never the
    // garrison, current health or industry in an unobserved district.
    const p=f.stage===5?M.beacon:objective(s,E).target;
    E.emit(s,"front-link",p.x,p.y,{stage:f.stage});
  }
  function tick(s,E,dt,spawn,room) {
    const f=s.front;
    Bases.tick(s,E,spawn,room);
    if (!E.living(s,"base") || !E.hero(s).hp || complete(s)) return;
    if (f.stage===1) {
      if (s.campaign.tier>=2 && extracted(s)>=ORE) advance(s,E);
      return;
    }
    if (f.stage===3) {
      if (s.campaign.tier<3 || !fieldBase(s) || (E.living(s,"jammer") && !s.terminal.alarm)) return;
      f.approach=s.terminal.alarm?"infiltration":"siege";
      advance(s,E);
      return;
    }
    if (f.stage===4 && s.terminal.alarm) f.approach="infiltration";
    if ((f.stage===0 && !firstDown(s)) ||
        (f.stage===4 && !s.terminal.alarm && E.living(s,"citadel"))) return;
    const points=rings[f.stage];
    if (!points.every(p=>occupation(s,E,p).ready)) return;
    const key=f.stage===0?"link":f.stage===2?"sync":"upload",
      limit=f.stage===0?HOLD:f.stage===2?SYNC:UPLOAD;
    const before=f[key];
    // Clearing both launch sites buys a faster transfer, without requiring
    // the player to mop up every unit or wait after a successful siege.
    f[key]=Math.min(limit,before+dt*(secured(s,f.stage)?3:1));
    if (f.stage===0) s.relay.charge=f[key]/HOLD;
    if (before===0 || (f.stage===4 && before<UPLOAD/2 && f.upload>=UPLOAD/2)) {
      for (const camp of s.campaign.camps.slice(2*f.stage,2*f.stage+2))
        camp.cooldown=Math.min(camp.cooldown,6);
      if (f.stage>=2) f.nextRaid=Math.min(f.nextRaid,s.t+8);
    }
    if (f[key]>=limit) advance(s,E);
  }
  function progress(s,E) {
    const f=s.front, stage=f.stage;
    const held=(rings[stage]||[]).map(p=>occupation(s,E,p));
    if (stage===0) return {held,need:HOLD,value:f.link,blocked:!firstDown(s)};
    if (stage===1) return {held,need:ORE,value:Math.min(ORE,extracted(s)),blocked:s.campaign.tier<2};
    if (stage===2) return {held,need:SYNC,value:f.sync,blocked:false};
    if (stage===3) return {held,need:1,value:!E.living(s,"jammer") || s.terminal.alarm?1:0,blocked:s.campaign.tier<3};
    return {held,need:UPLOAD,value:f.upload,blocked:!!E.living(s,"citadel") && !s.terminal.alarm};
  }
  function objective(s,E) {
    const stage=s.front.stage, p=progress(s,E);
    const task=(title,hint,choices,radius=62,target=nearest(s,E,choices))=>({
      id:"front-"+stage,title,hint,target:{x:target.x,y:target.y},radius,intel:true,
      held:p.held,points:choices.map(a=>({x:a.x,y:a.y})),progress:p.value/p.need,
    });
    if (stage===5) return task("Сигнал передан","Все районы на связи",[M.beacon]);
    if (stage===0 && p.blocked) {
      const army=s.units.some(u=>u.kind==="barracks" && u.hp>0);
      if (!army && s.campaign.tier===1)
        return {...task("Построить казармы","Стройка · подготовьте отряд для штурма",[E.living(s,"base")||M.relay]),atBase:true};
      return task("Разрушить один форпост","На выбор · Кварц на севере или Шлак на юге",M.bases.slice(0,2));
    }
    if (stage===1) {
      if (p.blocked) return {...task("Исследовать сеть управления","Технологии · поднимите базу до II уровня",[E.living(s,"base")||M.relay]),atBase:true};
      const posts=s.units.filter(u=>u.kind==="outpost" && u.hp>0 && M.veins.some(m=>m.id===u.site));
      const workers=s.units.filter(u=>u.kind==="drone" && u.hp>0 && posts.some(b=>b.id===u.node));
      const mine=posts.find(b=>workers.some(u=>u.node===b.id)) || posts.find(b=>!b.build) || posts[0];
      const hint=!mine?"Поставьте экстрактор у любой из двух жил":mine.build?"Дождитесь постройки экстрактора":
        workers.length?"Зондов на линии · "+workers.length+" · обе жилы дают сплав":"Назначьте зонды на новые жилы";
      return task("Добыть сплав · "+p.value+" / "+ORE,hint,
        M.veins,52,M.veins.find(m=>m.id===mine?.site)||nearest(s,E,M.veins));
    }
    if (stage===3) {
      if (p.blocked) return {...task("Оперативный контур · III","Технологии · два экстрактора и материя",[E.living(s,"base")||M.jammer]),atBase:true};
      if (!fieldBase(s)) {
        const site=s.units.find(u=>!u.team && u.x>=13200 && u.hp>0 && u.build &&
          ["barracks","foundry","outpost"].includes(u.kind));
        return {...task(site?"Достроить восточную базу":"Закрепиться на востоке",
          "За антеннами · экстрактор, казармы или тяжёлый цех",site?[site]:footholds,80),buildEast:!site};
      }
      return task("Отключить помехи","Снести глушитель или взломать терминал на севере",[M.jammer,M.terminal],60,s.economy.kit?M.terminal:M.jammer);
    }
    if (stage===4 && p.blocked)
      return task("Прорвать заслон","Артиллерия по цитадели или взлом северного терминала",[M.bases[9],M.terminal],66,M.bases[9]);
    const disputed=p.held.findIndex(v=>v.contested);
    const pts=rings[stage], i=disputed>=0?disputed:Math.max(0,p.held.findIndex(v=>!v.ready)),
      point=pts[i], hold=p.held[i], count=Math.min(point.need,hold.count)+"/"+point.need;
    const hint=hold.contested ? (stage===2 ? (i?"Южная":"Северная")+" антенна · враг в круге" :
      "Враг в зоне · зачистите круг") :
      stage===2 ? "Север "+Math.min(2,p.held[0].count)+"/2 · Юг "+Math.min(2,p.held[1].count)+"/2 · одновременно" :
      "Бойцы в круге · "+count+(hold.ready?" · удерживайте":" · без зондов");
    const time=Math.floor(p.value)+"/"+p.need+" с"+(secured(s,stage)?" ×3":"");
    const result=task((stage===0?"Створ":stage===2?"Антенны":"Передача")+" · "+time,hint,pts,point.r,point);
    if (hold.contested) result.contested=true;
    return result;
  }
  function validate(s,E) {
    const f=s.front, c=s.campaign;
    if (s.version!==16 || c.id!==M.profile || c.balance!==1 || c.resources!==2 ||
        !f || (f.revision!==undefined && f.revision!==2) || !Number.isInteger(f.stage) || f.stage<0 || f.stage>5 ||
        !Array.isArray(f.marks) || f.marks.length!==f.stage ||
        f.marks.some((t,i)=>!Number.isFinite(t) || t<0 || t>s.t || (i && t<=f.marks[i-1])) ||
        !Bases.validate(s,E)) return false;
    for (const [index,key,limit] of [[0,"link",HOLD],[2,"sync",SYNC],[4,"upload",UPLOAD]]) {
      const v=f[key];
      if (!Number.isFinite(v) || v<0 || v>limit || (f.stage>index)!==(v===limit) ||
          (f.stage<index && v) || v>3*((f.marks[index]??s.t)-(f.marks[index-1]||0))+.001)
        return false;
    }
    if (s.phase!==(f.stage?3:0) || s.relay.charge!==f.link/HOLD ||
        s.relay.stability!==(f.stage?1:0) || s.relay.started!==(f.marks[0]||0) ||
        (f.link>0 && !firstDown(s)) ||
        (f.stage>=2 && (c.tier<2 || extracted(s)<ORE)) ||
        (s.terminal.alarm && (!s.economy.kit || f.stage<3)) ||
        (f.stage>=4 ? c.tier<3 || !fieldBase(s,false) || (s.terminal.alarm ? f.approach!=="infiltration" :
          f.approach!=="siege" || !!E.living(s,"jammer")) : f.approach!==null) ||
        (f.stage<4 && !E.living(s,"citadel")) ||
        (f.upload>0 && !s.terminal.alarm && E.living(s,"citadel")) ||
        (s.status==="won")!==complete(s)) return false;
    return true;
  }
  const api = {...M,Bases,stages,stops,rings,HOLD,ORE,SYNC,UPLOAD,seed,tick,protectedPoints,
    occupation,progress,objective,destinations,targetName,intelligence,fieldBase,footholds,complete,validate};
  if (common) module.exports=api;
  else root.SignalFront=api;
})(typeof globalThis !== "undefined" ? globalThis : window);
