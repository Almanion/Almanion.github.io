/* Offline smoke test in fresh Playwright profiles, including two display
   ratios outside the 16:9 design size. The full motion suite runs in Edge. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const assert=require('node:assert/strict'),crypto=require('node:crypto'),pw=require('playwright');
const out=path.resolve(__dirname,'../..'),evidence=path.join(out,'evidence-v2'),file=path.join(out,'Almanion.html');
const config=[['chromium',1366,768,'Europe/Moscow'],['firefox',1280,800,'America/Los_Angeles'],['webkit',1600,900,'Asia/Tokyo'],['msedge',1024,768,'Europe/Moscow']];
const run=process.argv[2]||'',dir=path.resolve(process.argv[3]||path.join(out,'../../.qa/compatibility'));
fs.mkdirSync(dir,{recursive:true});
(async()=>{
 const cases=[],errors=[],requests=[];
 for(const [name,width,height,timezoneId] of config){
  if(run&&!run.split(',').includes(name))continue;
  const engine=name==='msedge'?pw.chromium:pw[name];
  const browser=await engine.launch(name==='msedge'?{channel:'msedge'}:{});
  try{
   const p=await browser.newPage({viewport:{width,height},reducedMotion:'reduce',timezoneId,locale:'ru-RU',serviceWorkers:'block'});
   p.setDefaultTimeout(30000);
   p.on('pageerror',e=>{errors.push([name,e.message]);console.error(name,e.message.slice(0,200))});
   await p.route(/^https?:/,r=>{requests.push(r.request().url());r.abort()});
   // Win WebKit offline emulation also rejects the file: URL itself.
   // Block and count all HTTP requests from before navigation on every
   // engine. Switch WebKit's transport off after it reads the disk file.
   if(name!=='webkit')await p.context().setOffline(true);
   const preview=label=>p.screenshot({path:path.join(dir,name+'-'+label+'.png')});
   try{
    await p.goto(pathToFileURL(file).href);
    await p.waitForFunction(()=>window.DEMO);
    if(name==='webkit')await p.context().setOffline(true);
    const start=await p.evaluate(()=>[DEMO.mode,DEMO.step,DEMO.stops.length,DEMO.order.length,DEMO.GOOD.stability,DEMO.GOOD.difficulty,DEMO.GOOD.scheduledDays,new Date(DEMO.GOOD.due).toISOString()]);
    assert.deepEqual(start,['short',0,30,44,32.02672948,4.99022837,32,'2026-11-13T04:00:00.000Z']);
    await p.waitForTimeout(330);await p.keyboard.press('Space');await p.waitForFunction(()=>!DEMO.busy&&DEMO.step===33);
    const checks=await p.evaluate(async()=>{
     const r=[];
     for(const [i,s] of DEMO.order.entries()){
      gate=0;await DEMO.go(s,{instant:true});
      const a=$('stage').getBoundingClientRect();
      if(DEMO.step!==s||DEMO.busy||a.left< -2||a.right>innerWidth+2||a.top< -2||a.bottom>innerHeight+2)throw Error('stage '+i);
      const b=$('panel').getBoundingClientRect();
      const last=[...$('panel').children].filter(n=>n.getClientRects().length);
      let overflow=0;
      if(NebulaJourney.owns(s)&&last.length&&b.height>0){
       overflow=Math.max(0,Math.round(Math.max(...last.map(n=>n.getBoundingClientRect().bottom))-b.bottom));
      }
      r.push({i,s,overflow});
     }
     return r;
    });
    const go=async s=>p.evaluate(async s=>{gate=0;await DEMO.go(s,{instant:true})},s);
    for(const s of [1,3,6,13,16,17,20,22,25,26,28,34]){
     await go(s);await preview(s);
    }
    await go(22);
    await p.keyboard.press('m');await p.locator('#detail-open').click();
    await p.locator('[data-tab="4"]').click();await p.locator('#lab-good').click();
    assert.equal(await p.locator('#lab-plot').getAttribute('data-stability'),'32.02672948');
    await preview('graph');await p.keyboard.press('Escape');
    await p.locator('#details').waitFor({state:'hidden'});
    if(!await p.locator('#examples-open').isVisible())await p.keyboard.press('m');
    await p.locator('#examples-open').click();await p.locator('[data-example="3"]').click();
    const sheet=p.frameLocator('#examples-view iframe').locator('.kc-ink-paper');
    await sheet.waitFor();await p.locator('#demo-ink').click();
    await p.waitForFunction(()=>!SketchDemo.writing);
    const ink=await sheet.evaluate(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>50));
    assert(ink);await preview('sketch');await p.keyboard.press('Escape');
    await p.locator('#examples').waitFor({state:'hidden'});assert.equal(await p.evaluate(()=>DEMO.step),22);
    const overflow=checks.filter(c=>c.overflow>2);console.log(name,'overflow',JSON.stringify(overflow));
    assert.deepEqual(overflow,[]);
    const sample={name,network:name==='webkit'?'HTTP blocked before file navigation, offline emulation after read':'HTTP blocked and offline before navigation',version:browser.version(),viewport:[width,height],timezoneId,stops:checks.length,overflow,graph:true,ink,model:start.slice(4)};
    cases.push(sample);console.log('PASS',name,sample.version,checks.length,'states');
   }catch(e){await preview('error').catch(()=>{});throw e}
  }finally{await browser.close()}
 }
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
 assert(cases.length>0);
 const proof={htmlSha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),offline:true,cases,errors,requests};
 fs.mkdirSync(evidence,{recursive:true});
 const dest=run?path.join(dir,run+'.json'):path.join(evidence,'browsers-verification.json');
 fs.writeFileSync(dest,JSON.stringify(proof,null,2)+'\n');
})().catch(err=>{console.error(err);process.exit(1)});
