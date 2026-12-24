import { SpriteBatch } from "./sprite-batch.js";
import { BuildingMotion } from "./building-motion.js";
const TAU=Math.PI*2;
const clamp=t=>Math.max(0,Math.min(1,t));
const cycle=t=>t-Math.floor(t);
const people=new Set(["hero","rifle","medic","shield","grenadier","sentinel","warden","rocket"]);
const walkers=new Set(["scout","drone","runner","bomber","flamer"]);
const armour=new Set(["armored","tank","artillery","mortar","carrier"]);
const staticKeys=new Set(["base","barracks","foundry","arsenal","logistics","bunker","outpost","condenser"]);
const entrances=new Set(["base","barracks","foundry","outpost","bunker"]);
const heights={base:62,barracks:64,foundry:73,outpost:72,bunker:54,arsenal:62,logistics:45,condenser:70};

// A presentation of the observed operation. Only the view's motion cache
// persists between frames. Pose selection never advances gameplay or its RNG.
export class SpriteModels {
  constructor(view,E){
    this.view=view;this.E=E;this.batch=new SpriteBatch(view);
    this.motion=new BuildingMotion(this.batch);
    this.extractors=new Set();this.known=new Set();
    this.foundations=new Map();this.coveredDeposits=new Set();
  }
  load(){return this.batch.load(people,walkers);}
  restore(){this.batch.restore();}
  commit(){this.batch.commit();}
  diagnostics(){return this.batch.diagnostics();}
  beginFrame(s){
    this.batch.begin();
    this.extractors.clear();this.foundations.clear();this.coveredDeposits.clear();
    for(const unit of s.units){
      if(unit.kind==="drone"&&unit.hp>0&&(unit.work==="gather"||(unit.cargo&&unit.work==="return")))this.extractors.add(unit.node);
      if(unit.team||this.E.C[unit.kind].speed)continue;
      // Decommissioned buildings persist in the simulation. A replacement
      // on that pad owns its silhouette and shadow, including while it builds.
      const key=unit.x*8192+unit.y,previous=this.foundations.get(key);
      if(!previous||unit.hp>0||(previous.hp<=0&&previous.id<unit.id))
        this.foundations.set(key,unit);
      if(unit.kind==="condenser"&&unit.hp>0&&unit.site)this.coveredDeposits.add(unit.site);
    }
  }
  place(point,depth,memory=false,opacity=1,hit=0){
    this.batch.origin(point,this.E.elevation(point.x,point.y,this.view.mapId),depth,memory?-opacity:opacity,hit);
  }
  draw(u,s,ui,memory=false){
    const kind=u.kind,def=this.E.C[kind];
    this.u=u;this.s=s;this.memory=memory;
    this.frozen=memory||ui.reduced;
    this.localTime=this.frozen?0:s.t;
    this.seed=this.frozen?0:cycle(u.id*.61803398875);
    this.flash=this.frozen||u.hp<=0||!(u.flash>1e-6)?0:clamp(u.flash/.1);
    const locking=u.combat&&(u.combat.mode!=="idle"||!def.speed||kind==="tank");
    this.aim=kind==="hero"&&ui.aim?this.E.aimAngle(u,ui.aim):locking?u.combat.angle:u.angle??0;
    this.windup=u.combat?.mode==="aim"?clamp(1-u.combat.time/(u.combat.total||1)):0;
    this.pose=memory?null:this.view.pose(u,s,ui);
    this.a=this.pose?.angle??u.angle??0;
    // A turn in place must not start a walk. Averaging the left and right
    // probes cancels rotation and gives the actual map distance travelled.
    const gait=this.batch.strides?.[kind],pose=this.pose;
    this.walk=!!(pose?.move>.01&&pose.translating);
    this.step=this.contact=0;
    this.plantX=this.plantY=0;
    if(this.walk&&gait){
      const [stride,duty]=gait,biped=people.has(kind);
      const count=this.batch.clips[kind+(biped?".stride":".walk")][0];
      this.step=cycle(this.seed+(pose.left+pose.right)/(2*stride));
      this.footBearing=pose.direction;
      if(kind==="hero"&&s.dashT>0){
        // A single lunge, never a fast-forwarded loop of tiny steps.
        this.contact=this.step=.12+.38*clamp(1-s.dashT/.2);
      }else{
        // Backpedal when firing over the retreating side. Reversing the
        // phase about mid-stance preserves the world position of the shoe.
        if(kind==="hero"&&Math.cos(pose.direction-this.aim)<-.6){
          this.footBearing+=Math.PI;
          this.step=cycle(duty-this.step);
        }
        // Use the nearest authored pose. Cancel the distance travelled
        // between leg samples. Whole chassis must keep moving continuously.
        if(biped){
          const key=Math.round(this.step*count)/count,error=(key-this.step)*stride;
          this.plantX=error*Math.cos(this.footBearing);
          this.plantY=error*Math.sin(this.footBearing)*.73;
        }
        this.contact=cycle(this.step+.5/count);
      }
    }
    this.opacity=memory?1:this.view.wreckOpacity(u,s);
    this.hit=!this.frozen&&u.hp>0&&u.hit>0?.58:0;
    if(staticKeys.has(kind)){
      if(u.hp<=0&&!memory){
        const latest=this.foundations.get(u.x*8192+u.y);
        if(latest&&latest.id!==u.id)return;
      }
      this.colony();return;
    }
    if(kind==="archive-gate"){
      if(u.hp>0)this.gate(u,0,1,memory);
      return;
    }
    this.place(u,def.r*(def.speed?.93:1.04),memory,this.opacity,this.hit);
    if(u.hp<=0&&kind!=="carrier"){
      this.batch.paint(this.fortKey()+".wreck",def.speed?this.a:0);
      if(!def.speed)this.damage(def.r*1.6);
      return;
    }
    if(people.has(kind))this.infantry();
    else if(walkers.has(kind))this.walker();
    else if(armour.has(kind))this.vehicle();
    else {this.fort();this.damage(def.r*1.6);}
  }
  loop(rate){return cycle(this.localTime*rate+this.seed);}
  effect(name,phase,scale,dx,dy,angle=0){
    if(!this.frozen)this.batch.paint("fx."+name,angle,phase,scale,scale,dx,dy,false);
  }
  muzzle(a,scale,name="fire"){
    if(this.flash)this.effect(name,1-this.flash,scale,this.batch.tipX,this.batch.tipY,a);
  }
  infantry(){
    const {batch,u,s,aim:a,flash,step,walk}=this,kind=u.kind,hero=kind==="hero",medic=kind==="medic";
    const shield=u.guard&&globalThis.SignalUnitModels.shieldPose(u,this.frozen);
    const plate=()=>{
      const dx=this.frozen?0:-(u.guard.pulse||0)*12;
      const hit=batch.card[14];
      if(dx<0)batch.card[14]=.56;
      batch.paint("shield.plate",shield.a,shield.lift,1,1,Math.cos(shield.a)*dx,Math.sin(shield.a)*dx*.73);
      batch.card[14]=hit;
    };
    const away=shield&&Math.sin(shield.a)<-.12;
    if(hero&&s.dashT>0)
      this.effect("boost",1-s.dashT/.2,1,0,0,Math.atan2(s.dashY||0,s.dashX||0));
    if(away)plate();
    batch.paint(kind+(walk?".stride":".stance"),walk?this.footBearing:a,this.contact,1,1,this.plantX,this.plantY);
    let clip=walk?"walk":"idle",phase=walk?step:this.loop(hero?.68:kind==="warden"?.38:.5);
    // At 60 Hz the scout fires every ten steps, but light only lasts six.
    // Keep the weapon shouldered through that gap instead of lowering and
    // lifting it on every round. The legs continue their own stride.
    const shouldered=!this.frozen&&u.cool>0&&
      (hero?!s.dashT&&!s.reload:kind==="rifle"||kind==="shield");
    if(medic&&u.flash>0){
      clip="heal";phase=this.frozen?.5:1-u.flash/.24;
    }else if(flash||shouldered){
      clip="fire";phase=1-flash;
    }else if(hero&&s.dashT>0&&!this.frozen){
      clip="dash";phase=1-s.dashT/.2;
    }else if(hero&&s.reload>0){
      clip="reload";phase=this.frozen?.5:1-s.reload/1.1;
    }else if(hero&&(s.terminal?.channeling||s.terminals?.some(t=>t.channeling)||(!s.arc?.rescue&&s.arc?.charge>0))){
      clip="link";phase=this.loop(1.6);
    }else if(kind==="grenadier"&&u.grenadeAim){
      clip="aim";phase=this.frozen?1:1-u.grenadeAim.remaining/this.E.GRENADE.windup;
    }else if(kind==="grenadier"&&u.cool>0){
      clip="reload";phase=this.frozen?.5:1-u.cool/this.E.C.grenadier.rate;
    }else if(u.team&&(u.combat?.mode==="aim"||u.combat?.mode==="fire"||u.wind>0)){
      clip="aim";phase=this.frozen?1:u.combat?this.windup:clamp(1-(u.wind||0)/.65);
    }else if(u.team&&!this.frozen&&u.cool>0&&!walk){
      clip="vent";phase=1-u.cool/this.E.C[kind].rate;
    }
    // Weight settles into the planted leg. Equipment, firing and reloading
    // share this offset so the muzzle and held item stay attached.
    const travel=walk?this.pose.move:0;
    const drop=travel*(kind==="shield"||kind==="warden"?.64:.91)*Math.sin(2*TAU*step-.4);
    const sway=travel*.58*Math.cos(TAU*step-1);
    batch.paint(kind+"."+clip,a,phase,1,1,walk?sway*Math.sin(this.footBearing):0,drop);
    if(clip==="heal")this.effect("heal",phase,.8,batch.tipX,batch.tipY);
    else if(flash){
      const size=kind==="rocket"?.88:hero?.61:.5;
      this.muzzle(a,size,hero||u.team?"fire":"ion");
      if(kind==="rifle"||hero)this.effect("brass",1-flash,.75,Math.cos(a)*5,-15);
    }
    if(shield&&!away)plate();
    if(shield&&u.guard.pulse)this.effect("block",1-u.guard.pulse/.16,1,0,0,shield.a);
  }
  walker(){
    const {batch,u,walk,flash}=this,kind=u.kind;
    let clip=walk?"walk":"idle",angle=this.a,phase=walk?this.contact:this.loop(kind==="scout"?.37:.64);
    if(kind==="drone"){
      const job=this.view.workerActivity.get(u.id);
      if(job?.arrived){
        angle=Math.atan2(job.contact.y-u.y,job.contact.x-u.x);
        clip="weld";phase=job.active?this.loop(1.83):0;
      }else if(u.work==="gather"&&!walk){
        clip="gather";phase=this.loop(1.24);
      }
      batch.paint("drone."+clip,angle,phase);
      if(job?.arrived&&job.active)this.effect("weld",this.loop(2.4),1,batch.tipX,batch.tipY);
      if(u.cargo)batch.paint(u.cargoType==="matter"?"drone.matter":"drone.alloy",angle,clamp((u.cargo-1)/4));
      return;
    }
    const burning=kind==="flamer"&&u.combat?.mode==="fire";
    if(burning||flash&&(kind==="runner"||kind==="flamer")){
      clip="fire";angle=this.aim;phase=burning?this.loop(3.6):1-flash;
    }else if(u.combat?.mode==="aim"||u.wind>0){
      clip="aim";angle=this.aim;phase=this.frozen?1:u.combat?this.windup:clamp(1-u.wind/.22);
    }else if(kind==="flamer"&&!this.frozen&&!walk&&u.cool>0){
      clip="vent";phase=1-u.cool/this.E.C.flamer.rate;
    }
    batch.paint(kind+"."+clip,angle,phase);
    if(burning)this.effect("flame",this.loop(3.6)*.8,.96,batch.tipX,batch.tipY,angle);
  }
  vehicle(){
    const {u,batch,pose,aim,flash}=this,kind=u.kind,angle=u.drive?.heading??this.a;
    const turn=pose?.turn||0,steer=kind==="armored"&&Math.abs(turn)>.3;
    const phase=kind==="armored"?cycle((pose?.left+pose?.right||0)/76):cycle((pose?.left||pose?.right||0)/13);
    const side=turn*(Math.cos(angle)<0?-1:1);
    batch.paint(kind+(steer?side>0?".right":".left":".chassis"),angle,phase);
    if(kind==="carrier"){
      if(u.hp>0)batch.paint("carrier.archive",angle,this.loop(.91));
      if(u.hp<360||this.s.east?.immobilized)batch.paint("fx.warning",0,this.loop(1.4),1,1,0,-29,false);
    }else{
      const cycling=kind==="artillery"&&u.cool>0&&!flash;
      const armed=cycling||u.combat?.mode==="aim"||u.wind>0;
      const progress=this.frozen?1:cycling?clamp(1-u.cool/this.E.C.artillery.rate):
        u.combat?this.windup:clamp(1-(u.wind||0)/.65);
      batch.paint(kind+(armed?".charge":".turret"),aim,armed?progress:flash);
      const barrel=kind==="mortar"?Math.atan2(batch.tipY+11,batch.tipX*.73):aim;
      this.muzzle(barrel,kind==="armored"?.65:1.04,u.team?"fire":"ion");
    }
    if(u.hp>0&&u.hp<this.E.C[kind].hp*.3)this.effect("smoke",this.loop(1.5),.81,-Math.cos(angle)*15,-15-Math.sin(angle)*9);
  }
  damage(width){
    const {u,s}=this;
    if(this.frozen||u.hp>this.E.C[u.kind].hp*.3)return;
    const age=u.hp>0?0:s.t-u.deadAt;
    if(!(age>=0&&age<3.2))return;
    // A damaged plant vents from a corner, leaving the central mechanism
    // and the production indicator legible. Smoke dies away on the wreck.
    const size=Math.min(1.46,width/68)*(1-age/3.2);
    const x=width*(u.id%2?.28:-.24),y=u.hp>0?-width*.23:-7;
    this.effect("smoke",this.loop(1.36),size,x,y);
    if(u.hp>0&&this.loop(.63)<.15)this.effect("weld",this.loop(3),.87*size,x,y);
  }
  colony(){
    const {E,view,batch,u,s,memory}=this,kind=u.kind;
    const turn=u.construction?.turn||0,angle=-turn*TAU/4,shape=E.construction.shapes[kind];
    const scale=kind==="base"?1:u.construction?E.construction.shape(u)[0]/shape[0]:E.C[kind].r*1.8/(shape[0]*40);
    const w=shape?shape[turn%2]*40*scale:86,d=shape?shape[1-turn%2]*40*scale:86;
    this.place(u,d*.5+4,memory,this.opacity,this.hit);
    if(u.hp<=0){
      batch.paint(kind+".wreck",angle,0,scale);
      this.damage(w);
      return;
    }
    const motion=this.motion;
    motion.setup(angle,scale,this.localTime,this.seed,this.frozen);
    if(u.build>0){
      const total=s.campaign?E.development.items(s)[kind]?.time||6:6;
      const progress=clamp(1-u.build/total);
      const crew=!memory&&view.buildingActivity.get(u.id)?.some(v=>v.active);
      batch.paint("site.pad",0,0,w/112,d/112);
      batch.paint("site.back",0,0,w/112,d/112);
      batch.paint(kind+".body",angle,0,scale,scale,0,0,true,.73*(d*.5-progress*(d+heights[kind]*scale)));
      motion.construction(w,d,progress,crew);
      batch.paint("site.front",0,0,w/112,d/112);
      return;
    }
    batch.paint(kind+".body",angle,0,scale);
    const delivery=memory?0:view.deliveryOpening(u,s);
    const exit=!memory&&entrances.has(kind)?view.doorOpening(u,s):0;
    const healing=!memory&&kind==="outpost"&&view.infirmaryActivity.get(u.id)?.some(v=>v.care.inside);
    const guarded=!memory&&kind==="bunker"&&view.garrisonActivity.get(u.id)?.some(v=>v.care.inside);
    motion.assembly(u,delivery,exit,E.C[u.jobs?.[0]?.action]?.speed>0);
    motion.run(u,!memory&&(this.extractors.has(u.id)||delivery>0),healing,guarded);
    if(!memory&&kind==="bunker")this.ports(scale);
    if(u.defense){
      batch.paint("guard",this.aim,this.flash,scale,scale,0,-.73*E.MOUNTS[kind]*scale);
      this.muzzle(this.aim,.7*scale,"ion");
    }
    this.damage(w);
  }
  shieldOpening(on){
    // Shield gameplay changes immediately. Only the now-inert metal
    // posts retract. Never replay a transition learnt behind the fog.
    if(this.frozen){this.lastShield=null;return Infinity;}
    const t=this.localTime,old=this.lastShield;
    if(!old||t<old.t||t-old.t>.42||old.id!==this.u.id){
      this.lastShield={id:this.u.id,on,t,lost:-Infinity};
      return Infinity;
    }
    if(old.on&&!on)old.lost=t;
    old.t=t;old.on=on;
    return t-old.lost;
  }
  ports(scale){
    const {u,view,E,batch}=this;
    const crew=view.garrisonActivity.get(u.id);
    if(!crew)return;
    for(const member of crew){
      if(!member.care.inside)continue;
      const port=E.support.port(u,member.care.slot);
      const dx=(port.x-u.x)*scale,dy=(port.y-u.y-port.mountHeight)*scale*.73;
      const sight=member.kind==="scout",medic=member.kind==="medic";
      const key=sight?"sight":medic?"medic":member.kind==="grenadier"?"launcher":"gun";
      const shot=this.frozen?0:clamp((member.flash||0)/.1);
      const angle=member.angle||0;
      batch.paint("port."+key,angle,sight||medic?this.loop(1.3):shot,scale,scale,dx,dy);
      if(shot&&!sight&&!medic)this.effect("ion",1-shot,.55*scale,batch.tipX,batch.tipY,angle);
    }
  }
  fortKey(){
    const u=this.u;
    return u.kind==="bastion"&&(u.sector==="south"||(!u.sector&&u.y>this.E.map(this.s).H*.6))?"south":u.kind;
  }
  fort(){
    const {u,batch,s,E,aim,flash}=this,kind=this.fortKey();
    batch.paint(kind+".body");
    switch(kind){
      case "power-node":
        if(this.memory||!s.east?.power)batch.paint("power-node.coil",0,this.loop(.91));
        return;
      case "archive-depot":
        for(let i=-1;i<=1;i++)
          batch.paint("archive-depot.read",0,cycle(this.loop(.78)-i*.24),1,1,i*18,-.73*59,false);
        return;
      case "jammer":batch.paint("jammer.spin",0,this.loop(.54));return;
      case "citadel":{
        const shield=s.fog?u.shielded:E.shielded(s);
        const elapsed=this.shieldOpening(shield);
        // Rear emitters first, then the post nearest the player.
        for(let i=0;i<3;i++){
          const x=i===2?0:i?33:-33,y=.73*(i===2?38:-19);
          const extension=clamp(1-(elapsed-.075*i)/.56);
          batch.paint(shield?"citadel.post":"citadel.open",0,extension*extension*(3-2*extension),1,1,x,y);
          if(shield)batch.paint("citadel.shield",0,cycle(this.loop(.76)+i/3),1,1,x,y);
        }
        break;
      }
      case "turret":batch.paint("turret.sensor",0,this.loop(.76));break;
      case "south":
        for(let i=0;i<4;i++){
          const t=cycle(this.loop(.87)+i*.25);
          batch.paint("south.alarm",0,t,1,1,i%2?28:-28,.73*((i<2?-20:20)-46));
        }
        break;
      case "bastion":{
        const t=this.loop(.66);
        for(let i=-1;i<=1;i+=2)
          batch.paint("bastion.alarm",0,cycle(t+i*.17),1,1,i*31,-.73*39,false);
        break;
      }
    }
    const key=kind==="turret"?"defense":kind==="citadel"?"lance":"battery";
    const scale=kind==="turret"?.86:1;
    batch.paint(key,aim,flash,scale,scale,0,-.73*(E.MOUNTS[u.kind]||24));
    this.muzzle(aim,kind==="turret"?.62:1);
  }
  gate(point,opening,scale,memory,terrain=false){
    for(const sign of [-1,1]){
      const centre={x:point.x,y:point.y+sign*(58+opening*116)*scale};
      this.place(centre,58*scale,memory,this.opacity||1,terrain?-1:this.hit);
      this.batch.paint("archive-gate.body",0,0,1.12,scale);
      this.batch.paint("archive-gate.signal",0,memory?0:this.loop(.6),1.12,scale,0,0,false);
    }
  }
  landmark(point,kind,memory){
    if(!point||point.unknown||!this.view.inView(point.x,point.y,140))return;
    const key=point.x*8192+point.y;
    if(memory&&this.known.has(key))return;
    if(!memory)this.known.add(key);
    if(point.taken)return;
    const {batch}=this;
    const ore=kind==="mine",depth=ore?28:kind==="cache"?12:17;
    if(ore&&this.coveredDeposits.has(point.id))return;
    this.place(point,depth,memory);
    const t=memory||this.frozen?0:this.localTime+cycle(key*.618);
    if(ore){
      const resource=point.resource==="matter"?"matter":"alloy";
      batch.paint(resource+(point.remaining>0?".full":".empty"));
      if(t&&point.remaining>0&&cycle(t*.4)<.18)
        batch.paint(resource+".gleam",0,cycle(t*.4)/.18,1,1,0,0,false);
    }else{
      const active=kind==="cache"||point.online||point.side===0;
      batch.paint(kind+".body");
      batch.paint(kind+(active?".online":".standby"),0,cycle(t*.55));
    }
  }
  fieldSites(s){
    const {E,view,batch}=this,A=E.arc;
    const visible=(p,draw)=>{
      if(!view.inView(p.x,p.y,150))return;
      const memory=s.fog&&!E.visible(s,0,p);
      if(memory&&!E.explored(s,0,p))return;
      draw(memory,memory||this.frozen?0:s.t);
    };
    if(s.front){
      for(const p of E.front.array)visible(p,(memory,t)=>{
        this.place(p,18,memory);
        batch.paint("array.body");
        batch.paint(s.front.stage>2?"array.link":"array.receive",0,cycle(t*.42));
      });
      const p=E.front.beacon;
      visible(p,(memory,t)=>{
        this.place(p,6,memory);
        batch.paint("dock.body");
        batch.paint("dock.progress",0,s.front.upload/E.front.UPLOAD);
        this.place(p,18,memory);
        batch.paint("array.body");
        batch.paint("array.link",0,cycle(t*.42));
      });
      return;
    }
    visible(A.capsule,(memory,t)=>{
      this.place(A.capsule,17,memory);
      batch.paint(s.arc.rescue?"pod.empty":"pod.body");
      if(!s.arc.rescue)batch.paint("pod.lamp",0,cycle(t*1.6),1,1,0,0,false);
    });
    for(const p of A.antennae)visible(p,(memory,t)=>{
      this.place(p,18,memory);
      batch.paint("array.body");
      batch.paint(s.arc.sync===A.SYNC?"array.link":"array.receive",0,cycle(t*.42));
    });
    for(const side of [-1,1]){
      const p={x:A.ring.x+side*102,y:A.ring.y};
      visible(p,(memory,t)=>{
        this.place(p,15,memory);
        batch.paint("ring."+side+(s.arc.hold===A.HOLD?".repair":".idle"),0,cycle(t*.86));
      });
    }
    if(!s.arc.open){
      const point={x:A.gate.x+A.gate.w/2,y:A.gate.y+A.gate.h/2};
      const live=!s.fog||view.fogPaths.visible.solids.has(A.gate);
      if(view.inView(point.x,point.y,200)&&(live||view.fogPaths.explored.solids.has(A.gate)))
        this.gate(point,0,1,!live);
    }
  }
  ventilation(s){
    const {view,batch,E}=this;
    // The static plate already carries stopped blades for explored roofs,
    // reduced motion and the Canvas fallback.
    if(this.frozen||view.gpuMap?.terrain.art.ground!=="ready")return;
    const world=s.fog?.world||E.map(s);
    if(this.roofWorld!==world){
      this.roofWorld=world;
      this.vents=world.walls.filter(w=>w.fan);
    }
    for(const wall of this.vents){
      const p=wall.fan;
      if(!view.inView(p.x,p.y,110)||(s.fog&&!view.fogPaths.visible.solids.has(wall)))continue;
      batch.origin(p,E.elevation(p.x,p.y,world)+54,36,1,0);
      batch.paint("roof.impeller",0,cycle(s.t*.73+p.x*.03),1,1,0,0,false);
    }
  }
  scenery(s,ui){
    this.frozen=ui.reduced;this.localTime=this.frozen?0:s.t;this.seed=0;this.opacity=1;this.hit=0;
    this.known.clear();
    const draw=(source,memory)=>{
      for(const mine of source.campaign?.mines||[])this.landmark(mine,"mine",memory);
      for(const cache of source.caches||[])this.landmark(cache,"cache",memory);
      this.landmark(source.relay,"relay",memory);
      for(const p of source.terminals||[source.terminal])this.landmark(p,"console",memory);
      for(const p of source.watch||[])this.landmark(p,"watch",memory);
    };
    draw(s,false);
    if(s.fog?.memory)draw(s.fog.memory,true);
    this.ventilation(s);
    if(s.arc||s.front)this.fieldSites(s);
    const plot=ui.placement?.result;
    if(plot?.allowed){
      // A blueprint shares the finished shell and its facing. It owns no
      // building state, animation, shadow, hit target or minimap marker.
      const u=plot.preview,box=this.E.construction.rect(u);
      this.place(u,box.h*.5+4,false,1,-2);
      this.batch.paint(u.kind+".body",-u.construction.turn*TAU/4,0,1,1,0,0,false);
    }
    if(!s.east)return;
    const dock=this.E.east.dock,terminal={x:4880,y:3000,online:s.east.service};
    if(this.view.inView(dock.x,dock.y,180)&&this.E.visible(s,0,dock)){
      this.place(dock,5);
      this.batch.paint("dock.body",0,0,1,1,0,0,false);
      this.batch.paint("dock.progress",0,s.east.upload||0,1,1,0,0,false);
    }
    if(this.E.visible(s,0,terminal))this.landmark(terminal,"console",false);
    for(const wall of (s.fog?.world||this.E.map(s)).walls){
      if(!wall.gate||wall.gate==="direct")continue;
      const centre={x:wall.x+wall.w/2,y:wall.y+wall.h/2};
      if(!this.view.inView(centre.x,centre.y,300))continue;
      const open=wall.gate==="entrance"&&s.east.open?clamp((s.t-s.east.openedAt)/1.2):0;
      this.gate(centre,open,wall.h/232,false,true);
    }
  }
}
