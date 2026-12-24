(function(root){
  "use strict";
  // A plain catalogue link uses sprites on hardware WebGL 2. A software GPU
  // would only add a second rasterizer; release that probe and keep Canvas.
  function hardwareSurface(){
    try{
      const surface=document.createElement("canvas");
      const gl=surface.getContext("webgl2",{failIfMajorPerformanceCaveat:true,stencil:true,
        alpha:false,antialias:true,preserveDrawingBuffer:false,powerPreference:"high-performance"});
      if(!gl)return null;
      const debug=gl.getExtension("WEBGL_debug_renderer_info");
      const renderer=gl.getParameter(debug?debug.UNMASKED_RENDERER_WEBGL:gl.RENDERER);
      if(!/swiftshader|llvmpipe|softpipe|software|basic render|warp/i.test(renderer))return surface;
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }catch{}
    return null;
  }
  const route=new URLSearchParams(location.search).get("renderer");
  let surface=route?null:hardwareSurface();
  const requested=route==="babylon"?"babylon":route==="pixel"||surface?"pixel":"canvas";
  const status={requested,active:"canvas",error:null};
  let View=root.SignalView,prepared=null;
  const links=document.querySelectorAll("a[data-renderer]");
  function selected(id){
    for(const link of links){
      if(link.dataset.renderer===id)link.setAttribute("aria-current","page");
      else link.removeAttribute("aria-current");
    }
  }
  for(const link of links) {
    const target=new URL(location.href);
    target.searchParams.set("renderer",link.dataset.renderer);
    link.href=target.href;
  }
  selected(requested);
  if(requested!=="canvas"){
    document.documentElement.dataset.renderLoading="true";
    // The menu handlers also wait for the renderer. Don't lose the first
    // tap on Settings while the sprite pages are still being decoded.
    for(const button of document.querySelectorAll("#start,#start-front,#start-east,#continue,#new-game,#home [data-open]"))
      button.disabled=true;
    const label=document.createElement("p");label.id="renderer-loading";label.setAttribute("role","status");
    label.textContent=requested==="pixel"?"Готовим спрайты…":"Готовим 3D-сцену…";
    document.querySelector(".home-content").append(label);
  }
  const ready=requested==="canvas"?Promise.resolve():import("./babylon-view.js?v=0.45.0").then(async module=>{
    if(requested==="pixel")prepared=await module.createPixelView(document.getElementById("field"),surface);
    else View=module.BabylonView;
  }).catch(error=>{status.error=String(error.message||error);}).finally(()=>{surface=null;});
  root.SignalGraphics={ready,status,create(canvas){
    try{
      const view=prepared||new View(canvas);prepared=null;
      status.active=view.rendererId||"canvas";selected(status.active);
      return view;
    }catch(error){
      status.error=String(error.message||error);status.active="canvas";selected("canvas");
      return new root.SignalView(canvas);
    }
  }};
})(window);
