import { Mesh } from "@babylonjs/core/Meshes/mesh.js";
import { Vector2 } from "@babylonjs/core/Maths/math.vector.js";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial.js";
import { Texture } from "@babylonjs/core/Materials/Textures/texture.js";
import { Constants } from "@babylonjs/core/Engines/constants.js";
import "@babylonjs/core/Meshes/thinInstanceMesh.js";
import "@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration.js";

// One orthographic card and one stencil pass per atlas page. Four instance
// attributes carry the anchor/depth, projected bounds, atlas UVs and flags.
// Move the card along the camera ray, keeping its depth constant through the
// feet, body and barrel. A ground-plane billboard would clip the feet.
const vertex=`precision highp float;
attribute vec3 position;
uniform mat4 viewProjection;
uniform vec2 mapSize;
#include<instancesDeclaration>
varying vec2 tile,mask;
varying vec4 style;
varying float floorZ;
void main(){
#ifdef INSTANCES
  vec2 delta=world1.xy+position.xy*world1.zw;
  float x=world0.x+delta.x,y=world0.y;
  float dy=delta.y/.73;
  floorZ=world0.z;
  tile=world2.xy+position.xy*world2.zw;
  style=vec4(world3.xyz,delta.y-world3.w);
#ifdef CAST
  // Project the same cutout towards the light's ground direction. No separate
  // circles, double-darkened limbs, or shadows hovering beyond a cliff edge.
  float girth=smoothstep(18.,54.,world3.y);
  float rise=-dy*mix(1.,.62,girth)+girth*10.;
  float away=-dy*mix(.55,.88,girth)+girth*.13*world3.y;
  vec3 p=vec3(x+.42*rise,floorZ+.44,-(y+away));
  if(world3.y<0.){gl_Position=vec4(2.,2.,2.,1.);return;}
#else
  float front=world0.w;
  vec3 p=vec3(x,floorZ+.5*(front-dy),-(y+.5*(front+dy)));
#endif
  mask=vec2(p.x,-p.z)/mapSize;
  gl_Position=viewProjection*vec4(p,1.);
#else
  gl_Position=vec4(2.,2.,2.,1.);
#endif
}`;
const fragment=`precision highp float;
uniform sampler2D sprites,fogMask,heightMap;
uniform float bias;
varying vec2 tile,mask;
varying vec4 style;
varying float floorZ;
void main(){
  vec4 texel=texture2D(sprites,tile,bias);
  if(texel.a<.43||style.w<0.)discard;
  float opacity=abs(style.x);
  if(opacity<.999&&fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.9898,78.233)))*43758.5453)>opacity)discard;
#ifdef CAST
  vec4 ground=texture2D(heightMap,mask);
  if(mask.x<0.||mask.y<0.||mask.x>1.||mask.y>1.||ground.g<.5||abs(ground.r*255.-floorZ)>3.5)discard;
  if(texture2D(fogMask,mask).g<.5)discard;
  gl_FragColor=vec4(.02,.035,.10,.39);
#else
  // Negative style codes clip terrain doors and blueprints to visible ground.
  if(style.z<0.&&texture2D(fogMask,mask).g<.5)discard;
  vec3 rgb=texel.rgb/texel.a;
  if(style.z< -1.5){
    float light=dot(rgb,vec3(.27,.58,.15));
    rgb=mix(vec3(.055,.20,.27),vec3(.59,1.,.96),light);
    rgb+=vec3(.02,.11,.09)*step(.72,fract(tile.y*256.));
  }else if(style.x<0.){
    float grey=dot(rgb,vec3(.299,.587,.114));
    rgb=mix(rgb,vec3(grey),.88)*.5;
  }else if(style.z>0.)rgb=mix(rgb,vec3(1.,.79,.53),style.z);
  gl_FragColor=vec4(rgb,1.);
#endif
}`;

function asset(file){
  const module=new URL(import.meta.url),url=new URL("assets/sprites/"+file,module);
  url.search=module.search;
  return url.href;
}
async function loadTexture(scene,index,size){
  const texture=await new Promise((resolve,reject)=>{
    const error=()=>reject(Error("Не загружена страница спрайтов "+index));
    const page=new Texture(asset("page-"+index+".png"),scene,false,false,Texture.NEAREST_LINEAR_MIPLINEAR,
      ()=>resolve(page),error);
    page.wrapU=page.wrapV=Texture.CLAMP_ADDRESSMODE;
    page.anisotropicFilteringLevel=1;
  });
  const actual=texture.getSize();
  if(actual.width!==size[0]||actual.height!==size[1])throw Error("Размеры текстуры не совпадают с описанием");
  return texture;
}

class Page {
  constructor(scene,texture,index){
    this.nodes=[];
    this.count=0;
    for(const casts of [true,false]){
      const name=(casts?"sprite-shadow-":"sprites-")+index;
      const material=new ShaderMaterial(name,scene,{vertexSource:vertex,fragmentSource:fragment},{
        attributes:["position"],uniforms:["viewProjection","world","mapSize","bias"],
        samplers:["sprites","fogMask","heightMap"],needAlphaBlending:casts,defines:casts?["#define CAST"]:[]});
      material.backFaceCulling=false;material.disableDepthWrite=casts;
      if(casts){
        material.stencil.enabled=true;material.stencil.func=Constants.NOTEQUAL;material.stencil.funcRef=1;
        material.stencil.opStencilDepthPass=Constants.REPLACE;
      }
      material.setTexture("sprites",texture);
      const mesh=new Mesh(name,scene);
      mesh.setVerticesData("position",[0,0,0,1,0,0,1,1,0,0,1,0]);
      mesh.setIndices([0,1,2,0,2,3]);mesh.material=material;
      mesh.isPickable=false;mesh.alwaysSelectAsActiveMesh=true;mesh.doNotSyncBoundingInfo=true;
      mesh.renderingGroupId=casts?1:2;mesh.freezeWorldMatrix();mesh.setEnabled(false);
      this.nodes.push(mesh);
    }
    this.grow(128);
  }
  grow(capacity){
    this.capacity=capacity;
    const previous=this.data;
    this.data=new Float32Array(capacity*16);
    if(previous)this.data.set(previous);
    for(const mesh of this.nodes)mesh.thinInstanceSetBuffer("matrix",this.data,16,false);
  }
  begin(){this.count=0;this.start=Infinity;this.end=0;}
  put(card){
    if(this.count===this.capacity)this.grow(this.capacity*2);
    const index=this.count++*16;
    for(let i=0;i<16;i++){
      if(this.data[index+i]===card[i])continue;
      this.data[index+i]=card[i];
      this.start=Math.min(this.start,index+i);
      this.end=index+i+1;
    }
  }
  commit(view,bias){
    const map=view.gpuMap;
    for(const mesh of this.nodes){
      if(this.map!==map)mesh.material.setVector2("mapSize",new Vector2(map.world.W,map.world.H))
        .setTexture("fogMask",view.mask).setTexture("heightMap",map.terrain.heightTexture);
      mesh.setEnabled(this.count>0);
      mesh.thinInstanceCount=this.count;
      if(!this.count)continue;
      mesh.material.setFloat("bias",bias);
      if(this.end>this.start)mesh.thinInstancePartialBufferUpdate("matrix",this.data.subarray(this.start,this.end),this.start);
    }
    this.map=map;
    return this.end>this.start?(this.end-this.start)*8:0;
  }
}

// The angle only selects a hand-authored bearing. No 2D rotations of the
// billboard: the muzzle, tread, lighting and ground contact change together.
export function bearing(dirs,a){
  if(dirs===1)return 0;
  if(dirs<0)return (Math.round(-a*2/Math.PI)%4+4)%4;
  return Math.round((.5+Math.atan2(Math.sin(a),Math.abs(Math.cos(a)))/Math.PI)*(dirs-1));
}

export class SpriteBatch {
  constructor(view){
    this.view=view;this.pages=[];this.card=new Float32Array(16);
    this.uploadBytes=0;this.cards=0;this.activePages=0;
  }
  async load(people,walkers){
    const controller=new AbortController();
    let timer;
    try{
      const timeout=new Promise((_,reject)=>{
        timer=setTimeout(()=>{controller.abort();reject(Error("Время загрузки спрайтов истекло"));},20000);
      });
      const response=await Promise.race([fetch(asset("atlas.json"),{signal:controller.signal}),timeout]);
      if(!response.ok)throw Error("Нет описания спрайтов");
      const data=await Promise.race([response.json(),timeout]);
      if(!data.clips?.["hero.idle"]||!data.sizes?.length||!data.rects?.length)throw Error("Повреждено описание спрайтов");
      // An older cached atlas can display the landing pose but lacks the
      // foot contacts. Reject it before the first move and before GPU uploads.
      for(const kind of [...people,...walkers]){
        const gait=data.strides?.[kind];
        if(!Array.isArray(gait)||!Number.isFinite(gait[0])||gait[0]<=0||
            !Number.isFinite(gait[1])||gait[1]<=0||gait[1]>=1||
            !data.clips[kind+".walk"]?.[0]||
            (people.has(kind)&&!data.clips[kind+".stride"]?.[0]))
          throw Error("Нет данных шага для модели "+kind);
      }
      const textures=await Promise.race([Promise.all(data.sizes.map((size,i)=>loadTexture(this.view.scene,i,size))),timeout]);
      this.clips=data.clips;
      this.strides=data.strides;
      this.rects=data.rects;
      this.sizes=data.sizes;
      this.pages=textures.map((texture,i)=>new Page(this.view.scene,texture,i));
    }finally{clearTimeout(timer);}
  }
  begin(){
    this.cards=0;this.uploadBytes=0;this.activePages=0;
    for(const page of this.pages)page.begin();
  }
  origin(point,floor,depth,opacity,hit){
    const c=this.card;
    c[0]=point.x;c[1]=point.y;c[2]=floor;
    this.depth=depth;this.layer=0;
    c[12]=opacity;c[14]=hit;
  }
  paint(key,angle=0,phase=0,sx=1,sy=sx,dx=0,dy=0,cast=true,cut=-1000,bottom){
    const [n,dirs,density,ids]=this.clips[key];
    const index=bearing(dirs,angle)*n+Math.min(n-1,Math.max(0,Math.floor(phase*n)));
    const region=this.rects[ids[index]],page=region[0],size=this.sizes[page];
    const x=sx*(dirs>1&&Math.cos(angle)<0?-1:1)/density,y=sy/density,c=this.card;
    c[3]=this.depth+this.layer++*.12;
    c[4]=dx+region[5]*x;c[5]=dy+region[6]*y;c[6]=region[3]*x;c[7]=region[4]*y;
    c[8]=region[1]/size[0];c[9]=region[2]/size[1];c[10]=region[3]/size[0];c[11]=region[4]/size[1];
    // Clip a descending vehicle at the lip of the workshop lift. Shorten
    // both the quad and its UVs; the remaining metal keeps its pixel scale.
    if(bottom!==undefined){
      const visible=bottom-c[5];
      if(visible<=0)return;
      if(visible<c[7]){c[11]*=visible/c[7];c[7]=visible;}
    }
    c[13]=cast?this.depth:-1;c[15]=cut;
    this.pages[page].put(c);
    if(region.length>7){
      this.tipX=dx+region[7]*x;this.tipY=dy+region[8]*y;
    }
    this.cards++;
  }
  commit(){
    // Limit the mip footprint at overview zoom so adjacent poses never bleed
    // through the four-pixel gaps between frames.
    const v=this.view,bias=Math.min(-.08,Math.log2(Math.max(.01,v.camera.scale*v.dpr*v.renderScale*2.35)));
    for(const page of this.pages){
      this.uploadBytes+=page.commit(v,bias);
      if(page.count)this.activePages++;
    }
  }
  restore(){for(const page of this.pages){page.grow(page.capacity);page.map=null;}}
  diagnostics(){
    return {pages:this.pages.length,cards:this.cards,batches:this.activePages,uploadBytes:this.uploadBytes,
      frames:this.rects.length,clips:Object.keys(this.clips).length,
      textureBytes:this.sizes.reduce((bytes,[w,h])=>{
        for(;;){
          bytes+=w*h*4;if(w===1&&h===1)return bytes;
          w=Math.max(1,w>>1);h=Math.max(1,h>>1);
        }
      },0)};
  }
}
