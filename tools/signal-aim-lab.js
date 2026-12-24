"use strict";
// Deterministic, offline comparison. No player telemetry. Every trajectory comes
// from real 60 Hz simulation steps; test routes are disjoint by operation seed.
const assert=require("node:assert/strict");
const E=require("../game-source/signal-frontier/src/engine.js");
const {create,courses,vehicleCourse,analyticCourse,weights:shipped}=require("../game-source/signal-frontier/src/tactics.js");
function random(seed){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}
const {sin,cos,hypot,min,max}=Math;
function trajectories(seed){
  const rand=random(seed),s=E.make("frontier-9",{resources:2,arc:true});
  // Empty lanes for recording. Combat will be evaluated separately.
  s.units=s.units.filter(u=>!u.team||!E.C[u.kind].speed);
  const h=E.hero(s),allies=s.units.filter(u=>u.kind==="rifle");
  allies[1].kind="armored";allies[1].drive={speed:0,heading:0};
  allies[2].kind="artillery";
  const tracks=[h,...allies].map(u=>({kind:u.kind,points:[],u,orderAt:0}));
  let angle=rand()*6.28,turn=0,speed=0,until=0;
  for(let i=0;i<60*26;i++){
    if(i>=until){
      const mode=rand();
      speed=mode<.12?0:mode<.38?.5+.5*rand():1;
      angle=rand()<.33?angle+Math.PI:rand()*Math.PI*2;
      if(h.x<400)angle=0;if(h.x>1600)angle=Math.PI;
      if(h.y<1900)angle=Math.PI/2;if(h.y>3000)angle=-Math.PI/2;
      until=i+Math.floor(14+rand()**1.5*175);
      turn=mode>.79?(rand()-.5)*.084:0;
    }
    for(const t of tracks.slice(1)){
      if(i<t.orderAt)continue;
      const u=t.u,r=E.C[u.kind].r;
      for(let j=0;j<20;j++){
        const point={x:360+rand()*1330,y:1870+rand()*1240};
        if(!E.free(point.x,point.y,r,E.navigation(s))) continue;
        u.path=E.pathTo(u,point,r);
        if(u.path.length)break;
      }
      t.orderAt=i+Math.round(22+rand()*265);
    }
    angle+=turn;
    E.step(s,{x:speed*cos(angle),y:speed*sin(angle),dash:i===until-1&&rand()<.095});
    if(s.status!=="playing")throw Error("unexpected end");
    for(const t of tracks)t.points.push({x:t.u.x,y:t.u.y});
  }
  return tracks;
}
const sampleGap=10; // observation interval, in fixed steps
function samples(seed) {
  const rand=random(seed^0x37b95261),list=[];
  for(const {kind,points:p} of trajectories(seed)) {
    const top=E.C[kind].speed,r=E.C[kind].r+2;
    for(let i=sampleGap*2;i<p.length-150;i+=7) {
      const now=p[i],last=p[i-sampleGap],older=p[i-2*sampleGap];
      const k=60/sampleGap,vx=(now.x-last.x)*k,vy=(now.y-last.y)*k;
      const speed=hypot(vx,vy);
      if(speed<8||speed>top*1.05)continue;
      const enemy=["sentinel","warden","turret","bastion"][Math.floor(rand()*4)];
      const burst=enemy==="sentinel"||enemy==="warden",muzzle=E.C[enemy].r+9;
      const range=E.balance.units[enemy].range,angle=rand()*6.28318530718;
      const d=90+rand()*(range-90),dx=cos(angle)*d,dy=sin(angle)*d;
      const from={x:now.x-dx,y:now.y-dy};
      const px=(last.x-older.x)*k,py=(last.y-older.y)*k;
      const {features,offsets}=courses(dx,dy,vx,vy,px,py,burst,muzzle);
      // Sweep a 2 px bolt along each candidate bearing against the recorded
      // silhouette. Open field replay, no extra collision bodies or cover.
      function hits([ox,oy]) {
        const ax=dx+ox,ay=dy+oy,length=hypot(ax,ay);
        const ux=ax/length,uy=ay/length;
        let n=0;
        for(const t of burst?[23,33,43]:[22]){
          for(let j=0;j<=Math.floor(range*60/520);j++){
            const x=p[i+t+j].x-from.x,y=p[i+t+j].y-from.y;
            const along=x*ux+y*uy;
            const end=muzzle+(j+1)*520/60;
            if(along<end-520/60-r)break;
            if(along>end+r)continue;
            const delta=max(0,end-520/60-along,along-end);
            if(delta*delta+(x*uy-y*ux)**2<=r*r){n++;break;}
          }
        }
        return n;
      }
      const shots=burst?3:1;
      const y=offsets.map(hits);
      const simple=analyticCourse(features);
      list.push({x:features,y,shots,kind,old:hits([vx*min(.55,d/520),vy*min(.55,d/520)]),simple});
    }
  }
  return list;
}
const input=8,width=6,outputs=4;
function init(rand){
  const initial=()=>rand()*1.6-.8;
  return Array.from({length:width*(input+1)+outputs*(width+1)},initial);
}
const h=Array(width),o=Array(outputs),dh=Array(width);
function forward(x,w){
  let k=0;
  for(let j=0;j<width;j++) {
    let v=w[k++];
    for(let i=0;i<input;i++)v+=w[k++]*x[i];
    h[j]=Math.tanh(v);
  }
  for(let j=0;j<outputs;j++){
    let v=w[k++];
    for(let i=0;i<width;i++)v+=w[k++]*h[i];
    o[j]=1/(1+Math.exp(-v));
  }
}
function train(data){
  const rng=random(0xd017),w=init(rng);
  for(let epoch=0;epoch<30;epoch++){
    const lr=.014/(1+epoch*.11);
    for(let i=data.length-1;i>0;i--){
      const j=Math.floor(rng()*(i+1)),v=data[i];data[i]=data[j];data[j]=v;
    }
    for(const {x,y,shots} of data){
      forward(x,w);
      let k=(input+1)*width;
      dh.fill(0);
      for(let j=0;j<outputs;j++){
        const g=lr*(y[j]-o[j]*shots);
        w[k++]+=g;
        for(let i=0;i<width;i++){dh[i]+=w[k]*g;w[k++]+=g*h[i];}
      }
      k=0;
      for(let j=0;j<width;j++){
        const g=dh[j]*(1-h[j]*h[j]);
        w[k++]+=g;
        for(let i=0;i<input;i++)w[k++]+=g*x[i];
      }
    }
  }
  return w.map(v=>+v.toFixed(5));
}
function report(data,w){
  const totals={};
  for(const {x,y,kind,old,simple,shots} of data){
    const pick=kind==="armored"?vehicleCourse(x,w):kind==="hero"?simple:2;
    for(const key of [kind,"all"]){
      const row=totals[key]??={shots:0,prior:0,still:0,constant:0,arcRule:0,hybrid:0,oracle:0};
      row.shots+=shots;row.prior+=old;row.still+=y[0];row.constant+=y[2];
      row.arcRule+=y[simple];row.hybrid+=y[pick];row.oracle+=max(...y);
    }
  }
  console.table(totals);
}
function trials(base,count){
  const data=[];
  for(let i=0;i<count;i++)data.push(...samples(base+i*65537));
  return data;
}
// A controlled test range in the real operation. Keep run length, driving
// orders, wind-up and projectile physics identical. The unarmed target uses
// the normal vehicle steering, including braking, reversals and short turns.
function fieldTrial(index, select) {
  const rand = random(index * 86597 + 0x9ca763);
  const kind = ["turret", "sentinel", "warden", "bastion"][Math.floor(index / 3) % 4];
  const s = E.make("frontier-9", {resources: 2, arc: true});
  const u = s.units.find(v => v.kind === kind);
  const car = E.living(s, "rifle"), hero = E.hero(s);
  s.units = [hero, E.living(s, "base"), car, u,
    ...s.units.filter(v => v !== u && v.team && !E.C[v.kind].speed)];
  Object.assign(hero, {x: 220, y: 2670});
  Object.assign(car, {
    x: 880, y: 2520 + Math.round(rand() * 160 - 80),
    kind: "armored", hp: E.C.armored.hp, cool: 36,
    drive: {heading: rand() * Math.PI * 2 - Math.PI, speed: 0},
  });
  const point = {x: 1160, y: [2330,2490,2720][index % 3]};
  assert(E.free(point.x, point.y, E.C[kind].r, E.navigation(s)));
  Object.assign(u, point, {cool: 1.15, angle: Math.PI});
  Object.assign(u.ai, {home: point, seen: null, seenAt: 0, raid: false});
  E.refreshRecon(s);
  const predictor = create(E, select);
  let next = 0, shots = 0, hits = 0, covered = 0;
  for (let frame = 0; frame < 18 * 60; frame++) {
    if (frame >= next) {
      for (let j = 0; j < 20; j++) {
        const x = 590 + rand() * 685, y = 2070 + rand() * 850;
        if (E.free(x, y, E.C.armored.r, E.navigation(s)) && E.orderUnits(s, [car.id], x, y)) break;
      }
      next = frame + Math.floor(37 + rand() * 155);
    }
    const before = u.combat.mode;
    E.step(s);
    // At the start of the warning, replace only the choice of trajectory.
    // Once locked, all subsequent steps use the unmodified game simulation.
    if (before === "idle" && u.combat.mode === "aim" && u.target.id === car.id) {
      const aim = predictor.aim(s, u, car, E.stats(s, u, car));
      if (select === vehicleCourse) {
        // Check the comparison point is still the actual lock frame. An
        // earlier or later target sample would bias the two baselines.
        assert.equal(aim.x, u.target.x);
        assert.equal(aim.y, u.target.y);
      } else {
        Object.assign(u.target, {x: aim.x, y: aim.y});
        u.combat.angle = Math.atan2(aim.y - u.y, aim.x - u.x);
      }
    }
    if (!E.clear(u, car)) covered++;
    for (const event of s.events) {
      if (event.type === "shot" && event.team === 1 && event.kind === kind) shots++;
      if (event.type === "hit" && event.team === 0 && E.dist(event, car) < 5) hits++;
    }
    assert(car.hp > 0 && s.status === "playing", "a sample ended prematurely");
  }
  return {shots, hits, covered};
}
function fieldReport() {
  const methods = {linear: () => 2, curve: analyticCourse, trained: vehicleCourse};
  const results = {};
  for (let i = 0; i < 96; i++) {
    let control;
    for (const [mode, policy] of Object.entries(methods)) {
      const row = results[mode] ||= {shots: 0, hits: 0, covered: 0};
      const trial = fieldTrial(i, policy);
      control ||= trial;
      assert.equal(trial.shots, control.shots, "unequal salvo on route " + i);
      assert.equal(trial.covered, control.covered, "different cover on route " + i);
      for (const key of Object.keys(row)) row[key] += trial[key];
    }
  }
  console.table(results);
  assert(results.trained.hits > Math.max(results.linear.hits, results.curve.hits));
}
// Split by whole operations, never randomly shuffle adjacent frames from the
// same route into validation. Only armored targets contribute any gradients.
if(require.main===module){
  if(process.argv.includes("--field")){
    fieldReport();
    if(!process.argv.includes("--train")&&!process.argv.includes("--test"))process.exit(0);
  }
  if(process.argv.includes("--train")){
    const data=trials(11437,64).filter(t=>t.kind==="armored");
    const weights=train(data);
    console.log("Training examples",data.length);
    console.log(JSON.stringify(weights));
    assert.deepEqual(weights,shipped,"aim weights differ from the deterministic training run");
  }
  // With --test, use a separate set unseen in development.
  const final=process.argv.includes("--test");
  const validation=trials(final?0x791b6ca2:0x4ab57217,final?40:28);
  console.log(final?"Test":"Validation",validation.length,"windows");
  report(validation,shipped);
}
