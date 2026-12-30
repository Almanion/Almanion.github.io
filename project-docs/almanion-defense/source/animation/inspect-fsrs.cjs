/* Contact sheet inputs for every lesson stop, in actual presentation order. */
'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const out=path.resolve(__dirname,'../..');
const dir=path.resolve(process.argv[2]||path.join(out,'evidence-v2','lesson'));
fs.mkdirSync(dir,{recursive:true});
(async()=>{
 const b=await chromium.launch({channel:'msedge'});
 try{
  const p=await b.newPage({viewport:{width:1920,height:1080},reducedMotion:'reduce'});
  await p.context().setOffline(true);
  await p.goto(pathToFileURL(path.resolve(out,'Almanion.html')).href+'?mode=full');
  await p.waitForFunction(()=>window.DEMO);
  const items=await p.evaluate(()=>DEMO.stops.map((s,i)=>[s,i]).filter(([s])=>NebulaJourney.owns(s)));
  for(const [s,i] of items){
   const state=await p.evaluate(async s=>{
    gate=0;await DEMO.go(s,{instant:true});
    const panel=$('panel'),box=panel.getBoundingClientRect();
    return {title:$('panel-title').textContent,extent:Math.round(box.height),padding:Math.round(box.bottom-Math.max(...[...panel.children].filter(n=>n.getClientRects().length).map(n=>n.getBoundingClientRect().bottom)))};
   },s);
   console.log(i,state);
   await p.screenshot({path:path.join(dir,`lesson-${i}.png`)});
  }
 }finally{await b.close()}
})().catch(err=>{console.error(err);process.exit(1)});
