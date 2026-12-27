import { Engine } from "@babylonjs/core/Engines/engine.js";
import { Scene } from "@babylonjs/core/scene.js";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera.js";
import { Camera } from "@babylonjs/core/Cameras/camera.js";
import { Matrix, Vector2, Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import { Color4 } from "@babylonjs/core/Maths/math.color.js";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture.js";
import { Texture } from "@babylonjs/core/Materials/Textures/texture.js";
import { Parts } from "./babylon/batches.js";
import { Models } from "./babylon/models.js";
import { SpriteModels } from "./babylon/sprite-models.js";
import { materials } from "./babylon/materials.js";
import { buildTerrain, loadTerrainTexture } from "./babylon/terrain.js";
import { fogUpdateRect } from "./babylon/fog-updates.js";

const E=globalThis.SignalEngine,Legacy=globalThis.SignalView,Y=.73;
export class BabylonView extends Legacy {
  constructor(canvas,{pixel=false,surface=null}={}) {
    super(canvas,{alpha:true,cacheFloor:false});this.rendererId=pixel?"pixel":"babylon";
    this.gpuCanvas=surface||document.createElement("canvas");this.gpuCanvas.id="world3d";
    this.gpuCanvas.setAttribute("aria-hidden","true");
    Object.assign(this.gpuCanvas.style,{position:"fixed",inset:"0",width:"100%",height:"100%",pointerEvents:"none"});
    canvas.before(this.gpuCanvas);
    try {
      this.engine=new Engine(this.gpuCanvas,true,{preserveDrawingBuffer:false,stencil:true,alpha:false,powerPreference:"high-performance"},false);
      this.renderScale = new URLSearchParams(location.search).get("scale3d") === "70" ? 0.7 : 1;
      this.resizeWorld();
      if(this.engine.webGLVersion<2)throw Error("Для 3D-режима нужен WebGL 2");
      // Software WebGL gains nothing from a GPU-to-GPU copy. Keep its exact
      // CPU raster and typed-array uploads, including headless renderers.
      this.canvasFogUpload=!/swiftshader|llvmpipe|softpipe|software|basic render|warp/i.test(this.engine.getGlInfo().renderer);
      this.scene=new Scene(this.engine);this.scene.clearColor=new Color4(.025,.055,.075,1);
      for(let group=0;group<4;group++)this.scene.setRenderingAutoClearDepthStencil(group,false);
      this.camera3d=new FreeCamera("shared-camera",new Vector3(0,10000,-10000),this.scene);
      this.camera3d.mode=Camera.ORTHOGRAPHIC_CAMERA;this.camera3d.minZ=1;this.camera3d.maxZ=40000;
      this.scene.activeCamera=this.camera3d;
      this.materials=materials(this.scene,pixel);this.parts=new Parts(this.scene,this.materials.main,this.materials.shadow);
      this.models=pixel?new SpriteModels(this,E):new Models(this.parts,E,this);
      if(pixel)this.orbitView=new Vector3();
      this.gpuMap=null;this.terrainTextures=new Map();this.timings={};this.fogUploads=0;
      this.refreshSamples=new Float32Array(32);this.refreshCount=0;
      this.cameraStride=0;this.refreshPeriod=null;this.cameraDrawGap=1000/90;
      this.previousUnits=new Map();this.previousBullets=new WeakMap();
      this.resetInterpolation();
      this.lost=false;this.drawnUnits=0;
      this.gpuCanvas.addEventListener("webglcontextlost",()=>{this.lost=true;window.dispatchEvent(new Event("signal-renderer-lost"));});
      this.engine.onContextRestoredObservable.add(()=>{this.parts.restore();this.models.restore?.();this.lost=false;this.maskKey=null;window.dispatchEvent(new Event("signal-renderer-restored"));});
      document.body.dataset.renderer=this.rendererId;
    } catch(error){this.engine?.dispose();this.gpuCanvas.remove();throw error;}
  }
  makeGround(){return {faces:[]};}
  resetInterpolation() {
    this.previousTime=null;this.visibleUnits=null;this.presentationTime=null;this.zoomAnchor=null;
  }
  captureStep(s) {
    this.previousTime=s.t;
    for(const u of s.units) {
      if(u.hp<=0)continue;
      let p=this.previousUnits.get(u.id);
      if(!p){p={};this.previousUnits.set(u.id,p);}
      p.time=s.t;p.kind=u.kind;p.x=u.x;p.y=u.y;p.angle=u.angle||0;
      p.combatAngle=u.combat?.angle;
      if (u.drive) p.heading = u.drive.heading;
      p.inside=!!u.care?.inside;p.visible=!u.team||!!this.visibleUnits?.has(u.id);
    }
    if(this.previousUnits.size>512)for(const [id,p]of this.previousUnits)if(p.time!==s.t)this.previousUnits.delete(id);
    for(const b of s.bullets) {
      let p=this.previousBullets.get(b);
      if(!p){p={};this.previousBullets.set(b,p);}
      p.time=s.t;p.x=b.x;p.y=b.y;p.age=b.age;
    }
  }
  presentation(s,ui) {
    const alpha=ui.interpolation;
    this.presentationTime=s.t;
    if(ui.mode!=="playing"){this.visibleUnits=null;return s;}
    const observed=E.fogged(s)&&!s.fog?E.observe(s):s;
    this.visibleUnits=new Set(observed.units.map(u=>u.id));
    if(!Number.isFinite(alpha)||alpha<0||alpha>=1||this.previousTime===null||
        Math.abs(s.t-this.previousTime-E.DT)>1e-7)return s;
    const world=E.map(s),blend=(a,b)=>a+(b-a)*alpha,
      blendAngle=(a,b)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*alpha,
      units=observed.units.map(u=>{
        const p=this.previousUnits.get(u.id);
        // Reveals, spawns, deaths, shelter changes and teleports appear at
        // their current observed state. Only a continuous live move is blended.
        if(!p||p.time!==this.previousTime||p.kind!==u.kind||!p.visible||u.hp<=0||
            p.inside!==!!u.care?.inside)return u;
        const rotating=Number.isFinite(p.combatAngle)&&Number.isFinite(u.combat?.angle)&&p.combatAngle!==u.combat.angle;
        const steering = u.drive && Number.isFinite(p.heading) && p.heading !== u.drive.heading;
        if(p.x===u.x&&p.y===u.y&&p.angle===u.angle&&!rotating&&!steering)return u;
        if(Math.hypot(u.x-p.x,u.y-p.y)>32||
            Math.abs(E.elevation(u.x,u.y,world)-E.elevation(p.x,p.y,world))>8)return u;
        const next={...u,x:blend(p.x,u.x),y:blend(p.y,u.y),angle:blendAngle(p.angle,u.angle||0)};
        if (steering) next.drive={...u.drive,heading:blendAngle(p.heading,u.drive.heading)};
        if (rotating) next.combat={...u.combat,angle:blendAngle(p.combatAngle,u.combat.angle)};
        return next;
      }),
      bullets=observed.bullets.map(b=>{
        const p=this.previousBullets.get(b);
        return p?.time===this.previousTime?{...b,x:blend(p.x,b.x),y:blend(p.y,b.y),age:blend(p.age,b.age)}:b;
      });
    this.presentationTime=this.previousTime+E.DT*alpha;
    return {...observed,units,bullets,t:this.presentationTime};
  }
  tacticalFrameDue(now,lastDraw,interval) {
    // Match a whole number of display refreshes in combat and tactical view.
    // The simulation keeps its fixed step; presentation blends between steps.
    if(interval>0&&interval<=50){
      this.refreshSamples[this.refreshCount++]=interval;
      if(this.refreshCount===this.refreshSamples.length){
        this.refreshCount=0;
        const refresh=this.refreshSamples.sort()[8],ratio=(1000/60)/refresh;
        // Occasional missed callbacks and timestamp jitter should not switch
        // cadence at the midpoint between two possible display divisors.
        const changed=this.refreshPeriod!==null&&Math.abs(refresh/this.refreshPeriod-1)>.12;
        if(!this.cameraStride||changed||Math.abs(ratio-this.cameraStride)>.58)
          this.cameraStride=Math.max(1,Math.round(ratio));
        this.refreshPeriod=refresh;
        this.cameraDrawGap=refresh*(this.cameraStride-.5);
      }
    }
    return now-lastDraw>=this.cameraDrawGap;
  }
  zoomAt(factor,x,y) {
    const scale=this.tactical.overview?this.camera.scale:this.tactical.zoom,
      next=E.clamp(scale*factor,this.zoomFloor(),1.7);
    if(!this.tactical.overview&&next===this.tactical.zoom)return;
    delete this.tactical.frameIds;
    if(!this.zoomAnchor||this.zoomAnchor.x!==x||this.zoomAnchor.y!==y)
      this.zoomAnchor={x,y,worldX:this.camera.x+(x-this.origin.x)/this.camera.scale,
        worldY:this.camera.y+(y-this.origin.y)/(this.camera.scale*Y),originX:this.origin.x,originY:this.origin.y};
    const a=this.zoomAnchor;
    this.tactical.overview=false;this.tactical.zoom=next;
    this.tactical.x=a.worldX-(x-this.origin.x)/next;
    this.tactical.y=a.worldY-(y-this.origin.y)/(next*Y);
    a.targetX=this.tactical.x;a.targetY=this.tactical.y;
  }
  pinchAt(anchor,a,b){this.zoomAnchor=null;super.pinchAt(anchor,a,b);}
  pan(x,y){if(x||y)this.zoomAnchor=null;super.pan(x,y);}
  focus(x,y){this.zoomAnchor=null;super.focus(x,y);}
  prepareFrame(s,ui,dt) {
    const a=this.zoomAnchor;
    // Idle tactical views can go seconds without a draw. A new wheel or pinch
    // gesture starts now; it must not spend that idle time advancing the zoom.
    const framePeriod=(this.refreshPeriod||1000/60)*(this.cameraStride||1)/1000;
    const cameraDt=ui.mode==="tactical"&&a
      ?Math.min(dt,framePeriod*(this.cameraSettled?1:1.5)):dt;
    const frame=super.prepareFrame(s,ui,dt,cameraDt);
    if(a){
      if(ui.mode!=="tactical"||ui.selecting||ui.placement||this.tactical.overview||
          this.origin.x!==a.originX||this.origin.y!==a.originY||
          this.tactical.x!==a.targetX||this.tactical.y!==a.targetY)this.zoomAnchor=null;
      else{
        // Keep the world point under the pointer throughout scale easing.
        // Independently easing x/y and scale makes that point drift mid-zoom.
        this.camera.x=a.worldX-(a.x-this.origin.x)/this.camera.scale;
        this.camera.y=a.worldY-(a.y-this.origin.y)/(this.camera.scale*Y);
      }
    }
    return frame;
  }
  resizeWorld() {
    this.engine.setHardwareScalingLevel(1/(this.dpr*this.renderScale));
    this.engine.setSize(
      Math.max(1,Math.round(this.canvas.width*this.renderScale)),
      Math.max(1,Math.round(this.canvas.height*this.renderScale)),
    );
  }
  resize(){this.zoomAnchor=null;super.resize();if(this.engine)this.resizeWorld();}
  reset(s){super.reset(s);this.maskKey=null;this.fogPaths={};this.resetInterpolation();this.previousUnits.clear();this.previousBullets=new WeakMap();}
  fogPath(fog,kind) {
    const prefix=this.mapId+":"+(fog.geometryRevision||"")+":",
      sources=kind==="visible"&&fog.observers.map(u=>[u.id,u.x,u.y,u.radius].join(":")),
      code=prefix+fog[kind+"Code"]+(sources?":"+sources.join(","):""),old=this.fogPaths[kind];
    if(old?.code===code)return old.path;
    const empty=()=>({left:Infinity,top:Infinity,right:-Infinity,bottom:-Infinity});
    const maskPath=new Path2D(),bounds=empty();
    const include=(box,x,y)=>{
      box.left=Math.min(box.left,x);box.top=Math.min(box.top,y);
      box.right=Math.max(box.right,x);box.bottom=Math.max(box.bottom,y);
    };
    const append=entry=>{
      include(bounds,entry.box.left,entry.box.top);
      include(bounds,entry.box.right,entry.box.bottom);
      maskPath.addPath(entry.path);
    };
    let polygons;
    if(sources){
      // A sprite moving on one side of the front must not rebuild each
      // stationary unit's outline on the other. Keep one generation only,
      // with exact world coordinates and the original nonzero winding order.
      const previous=this.sightPaths;
      this.sightPaths=new Map();
      polygons=fog.observers.map((u,i)=>{
        const key=prefix+sources[i];
        let entry=previous?.get(key);
        if(!entry){
          const path=new Path2D(),polygon=[],box=empty();
          for(const p of E.visionArea(fog.world||this.mapId,u,u.radius).points){
            if(polygon.length)path.lineTo(p.x,p.y);
            else path.moveTo(p.x,p.y);
            include(box,p.x,p.y);
            polygon.push([p.x,p.y]);
          }
          path.closePath();
          entry={polygon,path,box};
        }
        this.sightPaths.set(key,entry);
        append(entry);
        return entry.polygon;
      });
    }else{
      polygons=Legacy.fogContours(fog,this.contourMemo ||= {});
      // A small discovery can leave dozens of holes and islands intact.
      // The contour builder shares immutable points. Reuse a closed path
      // only if all of its points are identical and in the same order.
      const previous=this.exploredPaths;
      this.exploredPaths=new Map();
      for(const polygon of polygons){
        let entry=previous?.get(polygon[0]);
        if(!entry||entry.polygon.length!==polygon.length||polygon.some((p,i)=>p!==entry.polygon[i])){
          const path=new Path2D(),box=empty();
          for(let i=0;i<polygon.length;i++){
            const p=polygon[i];
            if(i)path.lineTo(p[0],p[1]);else path.moveTo(p[0],p[1]);
            include(box,p[0],p[1]);
          }
          path.closePath();
          entry={polygon,path,box};
        }
        this.exploredPaths.set(polygon[0],entry);
        append(entry);
      }
    }
    // Rays stop at the facade. Reuse Canvas knowledge of the near faces for
    // the whole roof, without granting sight of the ground beyond it. Keep
    // these rectangles out of simulation sight, HUD clips and map contours.
    const solids=new Set();
    if(fog.world&&(this.rendererId==="pixel"||fog.world.id===E.arc.id||fog.world.id===E.front?.id)){
      for(const wall of fog.world.walls){
        if(wall.mission||wall.unitId||(wall.gate&&wall.gate!=="rim"))continue;
        if(this.wallKnown(wall,fog,kind))solids.add(wall);
      }
    }
    this.fogPaths[kind]={code,polygons,path:null,maskPath,bounds,solids};return null;
  }
  fogClip(c,fog,kind) {
    this.fogPath(fog,kind);const region=this.fogPaths[kind];
    region.path ||= this.projectFog(region.polygons);c.clip(region.path);
  }
  preloadTerrain(id) {
    this.nextTerrain=id;
    this.artFor(id,this.gpuMap?.id);
  }
  artFor(id,keep) {
    const pixel=this.rendererId==="pixel";
    if(pixel){
      const plate=k=>k===E.front?.id?"front":k==="districts-east"?"east":k===E.arc.id?"arc":k==="districts"?"west":"deck";
      id=plate(id);keep=plate(keep);
    }
    // The home preview and the next operation can overlap. They share one cliff texture.
    for(const [key,entry] of this.terrainTextures){
      if(key===id||key===keep||key==="cliff"||key==="orbit")continue;
      entry.texture?.dispose();this.terrainTextures.delete(key);
    }
    for(const key of pixel?[id,"cliff","orbit"]:[id,"cliff"])if(!this.terrainTextures.has(key))
      this.terrainTextures.set(key,loadTerrainTexture(this.scene,key,pixel));
    const art={ground:this.terrainTextures.get(id),cliff:this.terrainTextures.get("cliff")};
    if(pixel)art.orbit=this.terrainTextures.get("orbit");
    return art;
  }
  map(world) {
    if(this.gpuMap?.id===world.id){this.gpuMap.world=world;return;}
    this.gpuMap?.terrain.dispose();this.mask?.dispose();
    const terrain=buildTerrain(this.scene,this.materials.terrain,E,world,this.artFor(world.id,this.nextTerrain),()=>{this.memoryNeedsRefine=true;}),
      // Bound backing storage on long maps without shrinking the familiar western maps.
      max=Math.min(world.id===E.front?.id?4096:Infinity,Math.ceil(Math.max(3840,world.W,world.H)*2048/3840),
        this.engine.getCaps().maxTextureSize),scale=max/Math.max(world.W,world.H),
      width=Math.ceil(world.W*scale),height=Math.ceil(world.H*scale);
    // A hardware renderer can upload a crop directly from a drawable canvas.
    // Request CPU storage only for the path that actually reads pixel arrays.
    const maskCanvas=document.createElement("canvas");maskCanvas.width=width;maskCanvas.height=height;
    this.maskContext=maskCanvas.getContext("2d",{willReadFrequently:!this.canvasFogUpload});
    this.mask=new DynamicTexture("world-visibility",maskCanvas,this.scene,false,Texture.BILINEAR_SAMPLINGMODE);
    this.mask.wrapU=this.mask.wrapV=Texture.CLAMP_ADDRESSMODE;this.mask.hasAlpha=false;
    this.maskKey=null;this.fogDirtyTiles=new Set();
    for(const m of Object.values(this.materials)){m.setVector2("mapSize",new Vector2(world.W,world.H));m.setTexture("fogMask",this.mask);}
    this.materials.shadow.setTexture("heightMap",terrain.heightTexture);
    this.gpuMap={id:world.id,world,terrain,width,height,columns:Math.ceil(width/256),windowed:Math.max(world.W,world.H)>3840};
  }
  visibility(s) {
    this.fogUploadBytes=0;this.fogPaintPixels=0;
    const fog=s.fog,enabled=!!fog;
    this.materials.main.setFloat("fogEnabled",enabled?1:0);this.materials.shadow.setFloat("fogEnabled",enabled?1:0);
    this.materials.terrain.setFloat("fogEnabled",enabled?1:0);
    if(fog){this.fogPath(fog,"visible");this.fogPath(fog,"explored");}
    const key=enabled?this.fogPaths.visible.code+"|"+this.fogPaths.explored.code:"clear";
    if(key===this.maskKey){if(this.gpuMap.windowed)this.uploadFogWindow();return;}
    const c=this.maskContext,{width,height,world}=this.gpuMap,
      next=fog?{exploredCode:fog.exploredCode,observers:fog.observers,exploredBounds:this.fogPaths.explored.bounds,
        visibleWalls:this.fogPaths.visible.solids,knownWalls:this.fogPaths.explored.solids}:null,
      rect=this.maskKey?fogUpdateRect(this.maskFog,next,world,width,height):{x:0,y:0,width,height};
    c.save();c.setTransform(1,0,0,1,0,0);
    // Use the same conservative pixel bounds as the exact texture update.
    // Keep world-space paths intact so clipping preserves antialias coverage.
    c.beginPath();c.rect(rect.x,rect.y,rect.width,rect.height);c.clip();
    c.fillStyle=enabled?"#000":"#ffff00";c.fillRect(rect.x,rect.y,rect.width,rect.height);
    this.fogPaintPixels=rect.width*rect.height;
    if(fog) {
      c.scale(width/world.W,height/world.H);
      for(const kind of ["explored","visible"]) {
        c.fillStyle=kind==="visible"?"#ffff00":"#ff0000";c.fill(this.fogPaths[kind].maskPath,"nonzero");
        for(const wall of this.fogPaths[kind].solids)c.fillRect(wall.x,wall.y,wall.w,wall.h);
      }
    }
    c.restore();
    if(!this.maskKey){
      // Allocate once. Later updates replace pixels without recreating the GPU texture.
      this.mask.update(false);this.fogUploadBytes=width*height*4;
      this.checkFogTransfer=true;
      this.fogDirtyTiles.clear();
    }else{
      if(this.gpuMap.windowed){
        for(let y=Math.floor(rect.y/256);y<Math.ceil((rect.y+rect.height)/256);y++)for(let x=Math.floor(rect.x/256);x<Math.ceil((rect.x+rect.width)/256);x++)this.fogDirtyTiles.add(y*this.gpuMap.columns+x);
        this.uploadFogWindow();
      }else{
        this.uploadFogRect(rect.x,rect.y,rect.width,rect.height);
      }
    }
    this.maskFog=next;
    this.maskKey=key;this.fogUploads++;
  }
  uploadFogRect(x,y,width,height) {
    const c=this.maskContext,texture=this.mask.getInternalTexture();
    if(this.canvasFogUpload){
      // WebGL 2 accepts a canvas as the source for texSubImage2D. Babylon
      // handles the texture binding and orientation for both upload paths.
      const gl=this.engine._gl;
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS,x);gl.pixelStorei(gl.UNPACK_SKIP_ROWS,y);
      try{
        this.engine.updateTextureData(texture,c.canvas,x,y,width,height);
        // Check once per allocation/restore. Some WebGL implementations
        // reject this overload without throwing a JavaScript exception.
        if(this.checkFogTransfer&&gl.getError()!==gl.NO_ERROR)this.canvasFogUpload=false;
        this.checkFogTransfer=false;
      }catch{this.canvasFogUpload=false;}
      finally{gl.pixelStorei(gl.UNPACK_SKIP_PIXELS,0);gl.pixelStorei(gl.UNPACK_SKIP_ROWS,0);}
    }
    if(!this.canvasFogUpload){
      const pixels=c.getImageData(x,y,width,height).data;
      this.engine.updateTextureData(texture,pixels,x,y,width,height);
    }
    this.fogUploadBytes+=width*height*4;
  }
  uploadFogWindow(){
    // Keep the complete mask. Synchronize stale texture tiles before they
    // enter the camera, including margin for elevated geometry and shadows.
    // Camera movement alone never repaints fog or uploads an already current tile.
    const {world,width,height}=this.gpuMap,c=this.camera,scale=c.scale,pad=320,
      left=(c.x-this.origin.x/scale-pad)*width/world.W,
      right=(c.x+(this.width-this.origin.x)/scale+pad)*width/world.W,
      top=(c.y-this.origin.y/(scale*Y)-pad)*height/world.H,
      bottom=(c.y+(this.height-this.origin.y)/(scale*Y)+pad)*height/world.H;
    for(const key of this.fogDirtyTiles){
      const columns=this.gpuMap.columns,x=key%columns*256,y=Math.floor(key/columns)*256;
      if(x>right||x+256<left||y>bottom||y+256<top)continue;
      this.uploadFogRect(x,y,Math.min(256,width-x),Math.min(256,height-y));
      this.fogDirtyTiles.delete(key);
    }
  }
  syncCamera() {
    const cam=this.camera,scale=cam.scale,
      x=cam.x+(this.width*.5-this.origin.x)/scale,
      y=cam.y+(this.height*.5-this.origin.y)/(scale*Y),
      top=this.height*Math.SQRT1_2/(2*scale*Y),
      // A tall viewport can see past the near plane at a five-sector fit.
      // Moving the orthographic camera along its axis preserves the projection.
      distance=Math.max(10000,top*Math.SQRT1_2+1200);
    this.camera3d.maxZ=Math.max(40000,2*distance+top+1000);
    this.camera3d.position.set(x,distance,-y-distance);this.camera3d.setTarget(new Vector3(x,0,-y));
    this.camera3d.orthoLeft=-this.width/(2*scale);this.camera3d.orthoRight=this.width/(2*scale);
    this.camera3d.orthoTop=top;this.camera3d.orthoBottom=-top;
    if(this.orbitView){
      // Distant stars move slower than the platforms. Even at full overview
      // the sky still spans a screen and small stars stay legible.
      const parallax=.89,extent=Math.max(1260,this.width,this.height)*(.91+.21*scale);
      this.orbitView.set(x*parallax,y*Y*parallax,scale/extent);
      this.materials.terrain.setVector3("orbitView",this.orbitView);
    }
  }
  project(x,y,height=0) {
    const p=Vector3.Project(new Vector3(x,this.z(x,y)+height,-y),Matrix.IdentityReadOnly,
      this.scene.getTransformMatrix(),this.camera3d.viewport.toGlobal(this.width,this.height));
    return {x:p.x,y:p.y};
  }
  render(s,ui,dt) {
    if(this.lost)return;
    let time=performance.now();const frame=this.prepareFrame(this.presentation(s,ui),ui,dt);s=frame.s;
    this.timings.prepare=performance.now()-time;time=performance.now();
    this.map(frame.world);this.visibility(s);this.syncCamera();
    this.timings.fog=performance.now()-time;time=performance.now();this.parts.begin();this.drawnUnits=0;
    this.models.beginFrame?.(s);
    this.models.scenery(s,ui);
    const current=new Set(s.units.map(u=>u.id));
    for(const u of s.fog?.memory?.units||[])if(!current.has(u.id)&&!E.C[u.kind].speed&&this.inView(u.x,u.y,250))this.models.draw(u,s,{...ui,memory:true},true);
    for(const u of s.units) {
      if(u.care?.inside||!this.inView(u.x,u.y,250)||!this.wreckOpacity(u,s))continue;
      this.models.draw(u,s,ui);this.drawnUnits++;
    }
    this.parts.opacity=1;
    for(const b of s.bullets) {
      const z=E.projectileHeight(b)??this.z(b.x,b.y)+16,speed=Math.hypot(b.vx,b.vy)||1,
        length=b.kind==="grenade"?6:b.kind==="shell"?10:b.kind==="missile"?15:11;
      if(b.kind==="grenade")this.parts.part("sphere",b.x,b.y,z-3,6.6,6.6,6.6,0,"#dce6bc",-10000,false,true);
      this.parts.beam(b.x-b.vx/speed*length,b.y-b.vy/speed*length,z,b.x,b.y,z,b.kind==="missile"?2:1.2,b.team?"#efae8c":"#d5f4df",-10000,false,true);
    }
    this.models.commit?.();
    this.parts.commit();this.timings.models=performance.now()-time;time=performance.now();
    // Sample readiness *before* submitting. A shader can finish during
    // scene.render(), after its mesh was skipped. In that case even a still
    // camera needs another frame. Optional terrain art wakes the view on load.
    this.memoryNeedsRefine=this.scene.meshes.some(mesh=>mesh.isEnabled()&&mesh.isVisible&&!mesh.isReady(true));
    const beforeCalls=this.engine._drawCalls?.current||0;
    this.engine.beginFrame();this.scene.render();this.engine.endFrame();this.timings.submit=performance.now()-time;
    this.lastDrawCalls=(this.engine._drawCalls?.current||0)-beforeCalls;
    this.overlay(s,ui,dt,frame);
  }
  overlay(s,ui,dt,frame) {
    const c=this.c,cam=this.camera;
    c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,this.canvas.width,this.canvas.height);
    if(ui.modelPreview)return;
    c.setTransform(this.dpr,0,0,this.dpr,0,0);c.save();c.translate(this.origin.x,this.origin.y);c.scale(cam.scale,cam.scale*Y);c.translate(-cam.x,-cam.y);
    for(const u of s.units) {
      if(u.grenadeAim)this.grenadeMark(c,s,u.grenadeAim,u.grenadeAim.remaining/E.GRENADE.windup);
      if(u.care?.inside||u.hp<=0)continue;
      const selected=!u.team&&(ui.selectionIds!=null?ui.selectionIds.includes(u.id):ui.mode==="tactical"&&u.group===ui.group);
      if(selected) {
        this.groundRing(c,u.x,u.y,E.C[u.kind].r+10,"#c8edda",2);
        if(u.guard)this.shieldArc(c,u);
        if(ui.mode==="tactical"&&u.path?.length){c.setLineDash([5,7]);this.groundLine(c,[[u.x,u.y],...u.path.map(p=>[p.x,p.y])],"#b6e6d17a",2);c.setLineDash([]);const p=u.path.at(-1);this.groundRing(c,p.x,p.y,12,"#c8edda",2);}
        if(ui.mode==="tactical"&&u.rally){c.setLineDash([5,8]);this.groundLine(c,[[u.x,u.y],[u.rally.x,u.rally.y]],"#b2d6bf65",1);c.setLineDash([]);this.groundRing(c,u.rally.x,u.rally.y,14,"#b2d6bf",1.5);}
        if(ui.mode==="tactical"&&u.construction){const b=E.construction.rect(u);this.groundLine(c,[[b.x,b.y],[b.x+b.w,b.y],[b.x+b.w,b.y+b.h],[b.x,b.y+b.h],[b.x,b.y]],"#c8edda",2);}
      }
      const area=E.dangerArea(s,u);if(area)this.danger(c,area,u.combat.time/Math.max(.01,u.combat.total),ui.reduced,s.t);
      if(u.wind>0&&u.target&&!["runner","flamer","bomber","mortar"].includes(u.kind)&&!(u.kind==="bastion"&&area)){
        c.save();c.globalAlpha=.3+.4*(u.combat?1-u.combat.time/u.combat.total:Math.max(0,.65-u.wind));
        const a=this.p(u.x,u.y,E.MOUNTS[u.kind]||19),b=this.p(u.target.x,u.target.y);
        c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle="#f4ae89";c.lineWidth=1.4;c.stroke();
        this.groundRing(c,u.target.x,u.target.y,u.kind==="rocket"?20:13,"#f4ae89",u.kind==="rocket"?2:1);c.restore();
      }
      if(u.kind==="citadel"&&(s.fog?u.shielded:E.shielded(s)))this.groundRing(c,u.x,u.y,E.C.citadel.r+12,"#efae8c88",2);
      if(u.hp<E.C[u.kind].hp||ui.mode==="tactical") {
        const r=E.C[u.kind].r,y=u.y-this.z(u.x,u.y)+r+11;
        c.fillStyle="#102832";c.fillRect(u.x-r,y,r*2,3);c.fillStyle=u.team?"#d29c83":"#9cd8c7";c.fillRect(u.x-r,y,r*2*Math.max(0,u.hp)/E.C[u.kind].hp,3);
      }
    }
    for(const b of s.bullets)if(b.kind==="grenade")this.grenadeMark(c,s,{x:b.tx,y:b.ty},b.life/b.duration,true);
    this.statusOverlay(c,s,ui);
    if(ui.placement)this.placementOverlay(c,s,ui.placement);
    const task=s.observationTask||E.objective(s);
    if(!s.front&&task.target&&!task.target.unknown&&!ui.fieldTask)this.groundRing(c,task.target.x,task.target.y,task.radius,"#d5dab078",1.4);
    // Existing feedback and construction effects retain their observed events,
    // seeded animation and tactical-pause clock while migrating independently.
    this.effects(c,dt,ui,frame.active,s);c.restore();this.productionBars(s,ui);
  }
  statusOverlay(c,s,ui) {
    if(ui.mode==="tactical")for(const mine of s.campaign?.mines||[]) {
      if(mine.unknown||!this.inView(mine.x,mine.y,130))continue;
      c.font="10px Segoe UI";c.textAlign="center";c.fillStyle="#b1c8b8";
      const crew=E.development.logistics(s)?E.development.miningStatus(s,mine):null;
      c.fillText(String(mine.remaining)+(mine.resource==="matter"?" ◇":"")+(crew===null?"":" · "+crew.used+"/"+crew.capacity),mine.x,mine.y-this.z(mine.x,mine.y)+54);
    }
    for(const camp of s.campaign?.camps||[]) {
      const source=s.units.find(u=>u.id===camp.source&&u.hp>0);if(!source)continue;
      if(camp.warning>0)this.groundRing(c,source.x,source.y,65+(ui.reduced?0:Math.sin(s.t*5)*4),"#e4a57a99",2);
    }
    const progress=(item,value,r=39)=>{
      if(!item||item.unknown||!value||!this.inView(item.x,item.y))return;
      c.save();c.translate(item.x,item.y-this.z(item.x,item.y));c.beginPath();c.arc(0,0,r,-Math.PI/2,-Math.PI/2+Math.min(1,value)*Math.PI*2);c.strokeStyle="#b6f0d7";c.lineWidth=2;c.stroke();c.restore();
    };
    progress(s.relay,s.relay.charge? s.relay.progress??s.relay.charge:0,51);
    for(const cache of s.caches||[])if(!cache.taken)progress(cache,cache.charge,22);
    for(const terminal of s.terminals||[s.terminal])progress(terminal,terminal?.channeling?terminal.charge:terminal?.window/7,36);
  }
  diagnostics() {
    return {renderer:this.rendererId,backend:"WebGL "+this.engine.webGLVersion,version:Engine.Version,
      ...(this.rendererId==="pixel"?{sprites:this.models.diagnostics()}:{}),
      renderScale:this.renderScale,renderSize:[this.gpuCanvas.width,this.gpuCanvas.height],
      units:this.drawnUnits,...this.parts.diagnostics(),drawCalls:this.lastDrawCalls||0,
      terrainTriangles:this.gpuMap?.terrain.triangles||0,terrainArt:{...this.gpuMap?.terrain.art},fogTransfer:this.canvasFogUpload?"canvas":"pixels",fogUploads:this.fogUploads,fogUploadBytes:this.fogUploadBytes||0,fogPaintPixels:this.fogPaintPixels||0,timings:{...this.timings},lost:this.lost};
  }
  dispose(){this.gpuMap?.terrain.dispose();this.mask?.dispose();this.parts?.dispose();this.scene?.dispose();this.terrainTextures?.clear();this.engine?.dispose();this.gpuCanvas?.remove();}
}

export async function createPixelView(canvas,surface){
  const view=new BabylonView(canvas,{pixel:true,surface});
  try{
    // Start the optional repeating terrain tiles alongside the atlas. A slow
    // ground image must never hold the start screen or hide the geometry.
    view.artFor("deck");
    await view.models.load();
    return view;
  }catch(error){
    view.dispose();delete document.body.dataset.renderer;
    throw error;
  }
}
