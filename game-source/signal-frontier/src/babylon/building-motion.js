// All moving parts use the same local axes as the pixel authoring rig. The
// height of a joint and the unit's quarter turn determine its screen pivot.
// Offsets are transmitted on the existing instance batch, with no new mesh.
const TAU=Math.PI*2;
const cycle=t=>t-Math.floor(t);
const clamp=t=>Math.max(0,Math.min(1,t));
const wave=t=>.5-.5*Math.cos(t*TAU);
const ease=t=>t*t*(3-2*t);
const spin={base:[.29,.49],outpost:[.4,.85],condenser:[.42,.97]};
const bays={base:[0,34],barracks:[-6,43],foundry:[0,44],outpost:[-17,53],bunker:[0,46]};

export class BuildingMotion {
  constructor(batch){
    this.batch=batch;
    // Local inertia only. Never write animation clocks or timers into the
    // observed units. Weak keys also release completed games and previews.
    this.rotors=new WeakMap();
  }
  setup(angle,scale,time,seed,frozen){
    this.angle=angle;this.scale=scale;
    this.c=Math.round(Math.cos(angle));this.s=Math.round(Math.sin(angle));
    this.time=time;this.seed=seed;this.frozen=frozen;
  }
  part(key,phase,x=0,y=0,z=0,cast=true,sx=1,sy=sx){
    const v=this.scale,c=this.c,s=this.s;
    this.batch.paint(key,this.angle,phase,v*sx,v*sy,v*(x*c-y*s),.73*v*(x*s+y*c-z),cast);
  }
  drive(unit,active){
    const [idle,working]=spin[unit.kind],goal=active?1:0;
    if(this.frozen){
      this.rotor=0;this.power=goal;
      return;
    }
    let m=this.rotors.get(unit);
    // Keep the angular position continuous across deliveries. A long absence
    // or a rewound gallery clip starts directly at the observed operating speed.
    if(!m||m.at>this.time||this.time-m.at>1){
      m={at:this.time,phase:cycle(this.seed+this.time*(active?working:idle)),load:goal};
      this.rotors.set(unit,m);
    }else if(m.at!==this.time){
      const dt=this.time-m.at,rate=goal?2.45:1.55;
      const next=m.load+Math.sign(goal-m.load)*Math.min(Math.abs(goal-m.load),rate*dt);
      m.phase=cycle(m.phase+dt*(idle+(working-idle)*(m.load+next)*.5));
      m.load=next;m.at=this.time;
    }
    this.rotor=m.phase;this.power=ease(m.load);
  }
  assembly(u,delivery,exit,recruit){
    const job=u.jobs?.[0];
    const timed=job?.duration>0&&Number.isFinite(job.remaining);
    // The animation of the work itself follows time actually spent on the
    // current order. A stalled queue cannot continue assembling the vehicle.
    this.work=this.frozen?0:timed?job.duration-job.remaining:this.time;
    this.progress=timed?clamp(1-job.remaining/job.duration):.5;
    this.hasOrder=!!job;
    this.vehicle=job?.action==="armored"||job?.action==="artillery"?job.action:null;
    this.lower=this.vehicle&&timed?ease(clamp((this.progress-.93)/.065)):0;
    this.operating=this.hasOrder&&(!timed||job.remaining>0);
    // A repair or a technology can use this same queue but has no exit.
    const launch=recruit&&timed&&job.remaining<.62&&bays[u.kind]?
      ease(clamp(1-job.remaining/.62)):0;
    const opening=Math.max(delivery,exit,launch);
    if(!this.angle&&bays[u.kind])
      this.part(u.kind+".door",this.frozen&&opening?1:opening);
    if(opening&&bays[u.kind]){
      const [x,y]=bays[u.kind];
      this.part("dock.light",cycle(this.time*2),x,y,6,false);
    }
  }
  factory(){
    const running=this.operating,p=this.progress,k=this.vehicle;
    // Two lengthwise beads joined across the front and back of the hull.
    // The carriage slows at the corners, parking clear of the hatch when
    // the vehicle is released. Only the small torch head generates sparks.
    const phase=cycle(this.work*.49+this.seed),track=phase*4,side=Math.floor(track);
    const t=ease(track-side),reach=running?
      Math.min(1,this.work*2.7,clamp(((k ? .67 : 1)-p)*14)):0;
    const u=side===0?-14:side===1?28*t-14:side===2?14:14-28*t;
    const v=side===0?t*34-17:side===1?17:side===2?17-t*34:-17;
    const x=u*reach;
    let y=-30+(30+v)*reach;
    if(this.hasOrder)this.part("foundry.active",p);
    if(k&&p>=.4){
      // Reuse the actual hull, wheels and gun. The hoist carries the turret
      // down the rails, lowers it into its socket, then returns on its own.
      // All offsets are in the workshop's axes, including a west-facing bay.
      const size=this.scale,forward=this.angle+Math.PI*.5;
      const settle=ease(clamp((p-.4)/.07));
      const z=34+6*(1-settle)-92*this.lower;
      const edge=this.lower?size*(this.c?-7:-9):undefined;
      this.batch.paint(k+".chassis",forward,0,size,size,0,-.73*z*size,false,-1000,edge);
      if(p>=.67){
        const slide=ease(clamp((p-.67)/.08)),drop=ease(clamp((p-.75)/.045));
        const away=ease(clamp((p-.795)/.085)),offset=-29*(1-slide);
        const check=this.frozen?0:.46*Math.sin(TAU*ease(clamp((p-.85)/.08)));
        y=offset-30*away;
        this.batch.paint(k+".turret",forward+check,0,size,size,
          -offset*this.s*size,.73*(offset*this.c-z-12*(1-drop))*size,false,-1000,edge);
      }
    }
    const lift=k?ease(clamp(Math.min(p-.6,.95-p)/.07)):0;
    this.part("foundry.bridge",lift,0,y,50);
    this.part("foundry.carriage",cycle(running?this.work*1.7:this.time*.6),x,y,56+Math.min(6,Math.floor(lift*7))*2);
    if(reach>.94&&!this.frozen)this.part("foundry.torch",cycle(this.work*1.91),x,y+4,53,false);
  }
  extraction(){
    const t=this.rotor,h=this.power>.25;
    for(let i=0;i<4;i++)
      this.part(h?"outpost.active":"outpost.idle",cycle(t-.25*i),-36+16*i,-26,48);
    for(const y of [-32,32])this.part("outpost.fan",cycle(t*3+(y<0?.65:0)),49,y,46,false);
  }
  condenser(){
    const t=this.rotor,v=this.power,glow=v>.38;
    const a=cycle(t*2),lift=46+18*v+(3+v)*Math.sin(TAU*t);
    for(let i=0;i<4;i++){
      const sign=i===0||i===3?1:-1;
      this.part("condenser.coil",glow?cycle(t+(sign<0?.45:0)+.33):.2,
        i%2?37:-37,i<2?-37:37,44,false);
    }
    this.part("condenser.back",t);
    if(v>.12)this.part("condenser.stream",a,0,0,30,false,1,.4+.82*v);
    // Energy travels from the four corner coils in opposite pairs. Two
    // particles at a time keep the silhouette and nearby miners readable.
    if(glow&&!this.frozen){
      for(let i=0;i<2;i++){
        const f=t,p=1-ease(cycle(f*2));
        const sign=i===0?-1:1;
        this.part("condenser.mote",cycle(f*2),sign*37*p,(f<.5?1:-1)*sign*37*p,
          45+(lift-45)*(1-p)+8*Math.sin(p*Math.PI),false);
      }
    }
    this.part(glow?"condenser.active":"condenser.idle",t,0,0,lift);
    this.part("condenser.front",t);
  }
  run(unit,extracting,healing,guarded){
    const k=unit.kind,active=this.operating||extracting;
    if(spin[k])this.drive(unit,active);
    switch(k){
      case "base":
        if(!unit.defense)this.part(this.power>.42?"base.active":"base.idle",this.rotor);
        break;
      case "barracks":
        for(let i=0;i<3;i++)
          this.part(this.operating?"barracks.active":"barracks.idle",
            cycle((this.operating?this.work*.79:this.time*.5)+this.seed-i/3),-25+19*i,-7,46);
        break;
      case "foundry":this.factory();break;
      case "outpost":
        this.extraction();
        if(healing)this.part("outpost.care",cycle(this.time*1.35),0,0,0,false);
        break;
      case "bunker":
        this.part(guarded?"bunker.occupied":"bunker.scan",cycle(this.time*(guarded?.69:.37)+this.seed));
        break;
      case "arsenal":
        this.part(this.operating?"arsenal.active":"arsenal.idle",
          cycle(this.operating?this.work*.71:this.time*.53+this.seed));
        break;
      case "logistics":{
        const t=cycle(this.time*.29+this.seed),travel=ease(clamp((wave(t)-.11)/.78));
        this.part("logistics.idle",cycle(2*t),0,31*travel-15.5,29);
        break;
      }
      case "condenser":this.condenser();break;
    }
  }
  construction(w,d,progress,crew){
    const phase=crew?cycle(this.time*.32+this.seed):0;
    const x=(wave(phase)*.72-.36)*w,y=(wave(phase*2+.25)*.66-.33)*d;
    const t=crew?cycle(phase*4):0;
    this.batch.paint("site.crane",0,0,w/112,d/112,x);
    this.batch.paint("site.clamp",0,t,1,1,x,.73*(y-53*d/112));
    if(crew&&!this.frozen&&progress<.96)
      this.batch.paint("fx.weld",0,t,.85,.85,x,.73*(y-46*d/112),false);
  }
}
