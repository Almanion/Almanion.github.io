/* Production and marches on the long front. One half-second economic clock
 * per camp. Both the clock and pending orders are part of the save. */
(function (root) {
  "use strict";
  const common = typeof module !== "undefined" && module.exports;
  const M = common ? require("./front-map") : root.SignalFrontMap;
  const WARNING = 14, MAX_STOCK = 14;
  const moduleTimes = [170, 230, 300];
  // Rear sectors industrialise while the previous line is being fought over.
  // They may muster a defence before they are authorised to send a column.
  const industry = [0,330,620,930,1140];
  const mobilisation = [0,840,1260,1620,2040];
  const names = ["Форпост", "Генератор", "Турель", "Тяжёлый цех"];
  const north = [[2040,500],[840,1400],[840,2040]];
  const south = [[2160,3320],[2160,2400],[1440,2040]];
  // A column crosses one pass at a time. Avoid repeated whole-map path
  // searches as individual members correct their formation.
  const passes = [
    [[4400,680],[4400,3880]], [[8800,940],[8800,3860]],
    [[13120,820],[13120,4060]], [[17600,680],[17600,4040]],
  ];
  const coords = p => ({x:p.x,y:p.y});
  function route(from, goal, lane) {
    const path = [];
    if (goal.x < from.x) {
      for (let i=passes.length-1;i>=0;i--) {
        const [x,y] = passes[i][lane];
        if (x < from.x-100 && x > goal.x+100) path.push({x,y});
      }
      if (goal.x<1320 && from.x>2320)
        for (const [x,y] of lane ? south : north) path.push({x,y});
    }
    return path;
  }
  function seed(s, spawn) {
    s.campaign.camps = M.bases.map((b,i)=>{
      const source = spawn(b.kind,b.x,b.y,b.sector);
      return {source:source.id,modules:[],active:b.zone===0,work:0,
        reserve:2,cooldown:145+(i%2)*90,warning:0,waves:0,target:null};
    });
  }
  const building = (s,camp,i) => camp.modules.length>i &&
    s.units.some(u=>u.id===camp.modules[i] && u.hp>0);
  const same=(a,b)=>a && a.x===b.x && a.y===b.y;
  function post(f,goal) {
    if (f.revision!==2 || !goal) return false;
    return f.stage===4 ? same(goal,M.beacon) :
      f.stage===3 ? same(goal,M.jammer) || same(goal,M.terminal) :
      f.stage===2 && M.array.some(p=>same(goal,p));
  }
  // An active transmitter gives away its position. At the curtain the
  // garrison instead needs a recent sighting, never the player's orders.
  function alarm(s,E) {
    const f=s.front;
    if (f.revision!==2) return null;
    if (f.stage===2 && f.sync>0) return M.array;
    if (f.stage===4) return [M.beacon,M.beacon];
    if (f.stage!==3) return null;
    const seen=p=>s.units.some(u=>u.hp>0 && u.team && u.ai?.seen &&
      s.t-u.ai.seenAt<8 && E.dist(u.ai.seen,p)<1080);
    const north=!s.terminal.alarm && seen(M.terminal) && M.terminal,
      south=E.living(s,"jammer") && seen(M.jammer) && M.jammer;
    return north || south ? [north || south,south || north] : null;
  }
  function composition(s, camp, index) {
    const power=building(s,camp,0), heavy=building(s,camp,2),
      first=camp.waves===0 && index<2, lane=index%2;
    // The local column has a screening pair ahead of the heavy weapons.
    // Cutting the workshop removes the armour and indirect fire.
    if (post(s.front,camp.target)) {
      const relief = heavy ? (lane
        ? ["warden","flamer","tank","rocket","runner","tank","bomber","rocket"]
        : ["warden","sentinel","rocket","tank","mortar","flamer","warden","rocket"]) :
        power ? ["warden","runner","rocket","flamer","sentinel"] :
        ["sentinel","runner","sentinel","runner"];
      return relief.slice(0,Math.min(4+s.front.stage,Math.floor(camp.reserve)));
    }
    const lineup = first ? ["sentinel","runner"] :
      heavy ? (lane
        ? ["warden","flamer","tank","rocket","bomber","sentinel","tank","runner","rocket"]
        : ["warden","rocket","tank","sentinel","mortar","warden","flamer","sentinel","rocket"]) :
      power ? ["warden",lane?"flamer":"rocket","sentinel","runner","bomber","sentinel"] :
      ["sentinel","runner","sentinel","runner"];
    const size = first ? 2 : (s.front.revision===2 ? 4 : 3) +
      Math.min(3,camp.waves) + (heavy?2:0) + (index>=6?1:0);
    return lineup.slice(0,Math.min(size,Math.floor(camp.reserve)));
  }
  function chooseTarget(s,E,index,camp) {
    const source=M.bases[index], base=E.living(s,"base");
    // A broadcast gives away the position of a transmitting antenna. All
    // other forward targets must have been scouted by a real unit.
    if (s.front.revision!==2 && s.front.stage===4 && s.front.upload>0 && source.zone===4) return coords(M.beacon);
    if (s.front.revision!==2 && s.front.stage===2 && s.front.sync>0 && source.zone===2) return coords(M.array[index%2]);
    if (s.front.stage===0 && s.front.link>0 && source.zone===0) return coords(M.relay);
    if (s.campaign.squadSeq%3===2) {
      let best, weight=Infinity;
      for (const p of s.campaign.intel) {
        if (p.id===base.id || s.t-p.seenAt>300) continue;
        const score=E.dist(p,source)+1.2*(s.t-p.seenAt);
        if (score<weight) { best=p; weight=score; }
      }
      if (best) return coords(best);
    }
    return coords(base);
  }
  function launch(s,E,camp,index,source,spawn,slots) {
    const goal=camp.target, lane=index%2, members=[];
    for (const kind of composition(s,camp,index)) {
      if (members.length>=slots) break;
      const p=E.spawnPoint(s,source,kind);
      if (!p) break;
      members.push(spawn(kind,p.x,p.y,source.sector));
    }
    if (!members.length) return 0;
    const squad=++s.campaign.squadSeq, path=route(source,goal,lane),
      rally={x:source.x+(goal.x>=source.x?120:-120),y:source.y};
    if (!E.free(rally.x,rally.y,24,E.navigation(s))) Object.assign(rally,coords(source));
    for (const u of members) Object.assign(u.ai,{
      home:coords(source),goal:coords(goal),route:camp.waves%100,raid:true,squad,
      assembleUntil:s.t+5,regroupUntil:0,rally:coords(rally),waypoints:path.map(coords),
    });
    camp.reserve-=members.length;
    camp.waves++;
    E.emit(s,"reinforce",source.x,source.y,{team:1});
    return members.length;
  }
  function threatened(s,E,source) {
    return source.hp<E.C[source.kind].hp || s.units.some(u=>!u.team && u.hp>0 &&
      !u.care?.inside && Math.abs(u.x-source.x)<1700 && E.dist(source,u)<1700);
  }
  function canMarch(s,E,index,source) {
    const zone=M.bases[index].zone;
    return s.front.stage>=zone || s.t>=mobilisation[zone] || threatened(s,E,source);
  }
  function develop(s,E,camp,index,source,spawn,room) {
    const site=M.bases[index], level=camp.modules.length;
    if (!camp.active) {
      camp.active = s.front.stage>=site.zone || s.t>=industry[site.zone] || threatened(s,E,source);
      if (!camp.active) return 0;
    }
    // A power cut slows production even if the factory is already online.
    // Damaged supply lines never replace a demolished building.
    const powered=building(s,camp,0), dt=.5;
    camp.reserve=Math.min(MAX_STOCK,camp.reserve+dt/(powered?(s.front.revision===2?18:19):36));
    camp.cooldown=Math.max(0,camp.cooldown-dt);
    if (level>=moduleTimes.length) return 0;
    camp.work=Math.min(moduleTimes[level],camp.work+dt*(level && !powered ? .45 : 1));
    if (camp.work<moduleTimes[level] || room<1) return 0;
    const p=site.sockets[level];
    if (s.units.some(u=>u.hp>0 && !u.care?.inside && E.dist(u,p)<E.C[p.kind].r+E.C[u.kind].r)) return 0;
    const part=spawn(p.kind,p.x,p.y,source.sector);
    camp.modules.push(part.id);
    camp.work=0;
    E.emit(s,"build",p.x,p.y,{team:1,kind:p.kind});
    // The local garrison comes from the same stock as offensive waves.
    // Once a module has been built its escort cannot be farmed or replaced.
    if (site.zone && room>1 && camp.reserve>=1) {
      const kind=level===0 ? "sentinel" : level===1 ? (index%2 ? "flamer" : "rocket") :
        (index%2 ? "tank" : "mortar");
      const at=E.spawnPoint(s,source,kind);
      if (at) {
        spawn(kind,at.x,at.y,source.sector);
        camp.reserve--;
        return 2;
      }
    }
    return 1;
  }
  function tick(s,E,spawn,room) {
    const f=s.front, camps=s.campaign.camps;
    // The operation may be saved at any of the 60 simulation ticks per second.
    if (Math.round(s.t/E.DT)%30!==0) return;
    const base=E.living(s,"base");
    if (!base) return;
    const active=new Set(), calls=alarm(s,E);
    const cover=[0,0];
    let attackers=0;
    for (const u of s.units) if (u.hp>0 && u.ai?.raid) {
      active.add(u.ai.squad);
      attackers++;
      // A column that has cleared a forward objective continues west.
      const g=u.ai.goal;
      if (post(f,g)) {
        if (calls) for (let j=0;j<2;j++) if (same(g,calls[j])) cover[j]++;
        continue;
      }
      if (g && g.x!==base.x && E.dist(u,g)<160 &&
          !s.units.some(v=>!v.team && v.hp>0 && !v.care?.inside && E.dist(v,g)<480)) {
        u.ai.goal=coords(base);
        u.ai.waypoints=route(u,base,u.sector==="south"?1:0);
        u.think=0;
      }
    }
    const slots=Math.min(room, 24+5*Math.min(4,f.stage)-attackers);
    const limit=3+Math.min(2,f.stage);
    let next=-1, due=-1, response=null;
    for (const [i,camp] of camps.entries()) {
      const source=s.units.find(u=>u.id===camp.source);
      if (!source.hp) {
        camp.warning=0;
        camp.target=null;
        if (f.radio?.index===i && f.radio.count===0) f.radio=null;
        continue;
      }
      room-=develop(s,E,camp,i,source,spawn,room);
      if (camp.warning>0) {
        camp.warning-=.5;
        if (!camp.warning) {
          const n=launch(s,E,camp,i,source,spawn,Math.min(room,slots));
          room-=n;
          const powered=building(s,camp,0);
          camp.cooldown=!n ? 18 : post(f,camp.target) ? (powered?78:142) : f.revision===2
            ? (camp.waves===1?190:powered?132:205)
            : (camp.waves===1?210:powered?150:225);
          f.radio=n ? {index:i,at:s.t,count:n,goal:camp.target} : null;
          if(n){
            const reports=f.reports ||= [];
            reports.push(f.radio);
            if(reports.length>4)reports.shift();
          }
          camp.target=null;
        }
        continue;
      }
      if (!camp.active || camp.cooldown>0 || camp.reserve<2 || !canMarch(s,E,i,source)) continue;
      // Round-robin within a priority band prevents an older factory starving
      // an eastern yard. Each column consumes a real, slowly replenished stock.
      const local=M.bases[i].zone===f.stage;
      // Western marches can last several minutes. Reserve a formation
      // for a local response, still within the same unit and supply caps.
      const relief=local && calls &&
        cover[i%2]<(f.stage===4 && f.upload>0 ? 8 : 3) ? calls[i%2] : null;
      if (active.size>=limit+(relief?1:0)) continue;
      const signal=local && f.revision!==2 &&
        ((f.stage===2 && f.sync>0) || (f.stage===4 && f.upload>0));
      const priority=(i-f.cursor+camps.length)%camps.length - (signal||relief?camps.length:0);
      if (next<0 || priority<due) { next=i; due=priority; response=relief; }
    }
    if (f.radio && s.t>f.radio.at+30) f.radio=null;
    if ((f.radio && (!f.radio.count || f.radio.at>s.t-6)) || s.t<f.nextRaid || next<0 || slots<3 || room<3) return;
    const camp=camps[next], goal=response ? coords(response) : chooseTarget(s,E,next,camp);
    camp.warning=WARNING;
    camp.target=goal;
    f.radio={index:next,at:s.t+WARNING,count:0,goal};
    f.cursor=(next+1)%camps.length;
    const acceleration=Math.min(15,Math.floor(s.t/240));
    f.nextRaid=s.t+(f.revision===2 ? Math.max(52,102-10*f.stage-acceleration)
      : Math.max(58,115-11*f.stage-acceleration));
    E.emit(s,"front-warning",goal.x,goal.y,{index:next});
  }
  function validate(s,E) {
    const f=s.front, c=s.campaign, byId=new Map(s.units.map(u=>[u.id,u]));
    const num=(v,max)=>Number.isFinite(v) && v>=0 && v<=max;
    const int=(v,max)=>Number.isInteger(v) && num(v,max);
    const at=(u,p)=>same(u,p) && u.kind===p.kind && u.team===1;
    const point=p=>p && num(p.x,M.W) && num(p.y,M.H);
    let waves=0, pending=0;
    const staticIds=new Set();
    if (!num(f.nextRaid,s.t+116) || !int(f.cursor,M.bases.length-1) ||
        c.camps.length!==M.bases.length) return false;
    for (const [i,camp] of c.camps.entries()) {
      const b=M.bases[i], u=byId.get(camp.source);
      if (!at(u,b) || u.sector!==b.sector || typeof camp.active!=="boolean" ||
          !Array.isArray(camp.modules) || camp.modules.length>3 ||
          !num(camp.work,moduleTimes[camp.modules.length]||0) ||
          !num(camp.reserve,MAX_STOCK) || !num(camp.cooldown,235) ||
          !int(camp.warning*2,WARNING*2) || !int(camp.waves,c.squadSeq) ||
          (!camp.active && (camp.waves || camp.modules.length || camp.warning || camp.work)) ||
          (camp.warning>0 ? !point(camp.target) || f.radio?.index!==i || f.radio.count!==0 ||
            !same(camp.target,f.radio.goal) || Math.abs(f.radio.at-s.t-camp.warning)>.51 : camp.target!==null))
        return false;
      waves+=camp.waves;
      pending+=camp.warning>0 ? 1 : 0;
      staticIds.add(u.id);
      for (const [j,id] of camp.modules.entries()) {
        const part=byId.get(id);
        if (!at(part,b.sockets[j]) || part.sector!==b.sector) return false;
        staticIds.add(id);
      }
    }
    if (waves!==c.squadSeq || pending>1) return false;
    const reports=f.reports===undefined?[]:f.reports;
    if(!Array.isArray(reports) || reports.length>Math.min(waves,4) ||
       reports.some((p,i)=>!p || !int(p.index,M.bases.length-1) || !int(p.count,9) || !p.count ||
         !point(p.goal) || !num(p.at,s.t) || (i && p.at<=reports[i-1].at)))return false;
    const r=f.radio;
    if (r!==null && (!r || !int(r.index,M.bases.length-1) || !int(r.count,9) ||
        !point(r.goal) || !num(r.at,s.t+WARNING+.01) || r.at<s.t-31 ||
        (r.count===0)!==(pending===1))) return false;
    for (const [kind,x,y] of M.guards) if (!E.C[kind].speed) {
      const u=s.units.find(v=>at(v,{kind,x,y}));
      if (!u) return false;
      staticIds.add(u.id);
    }
    const jammer=s.units.find(v=>v.kind==="jammer");
    if (!same(jammer,M.jammer)) return false;
    staticIds.add(jammer.id);
    return s.units.every(u=>!u.team || E.C[u.kind].speed || staticIds.has(u.id));
  }
  const api={seed,tick,validate,route,composition,building,moduleTimes,names,WARNING,canMarch};
  if (common) module.exports=api;
  else root.SignalFrontBases=api;
})(typeof globalThis !== "undefined" ? globalThis : window);
