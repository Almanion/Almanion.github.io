const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('url'),crypto=require('node:crypto');
const out=path.resolve(__dirname,'../..'),file=path.join(out,'Almanion.html'),ev=path.join(out,'evidence-v2');
const directory=process.argv[2]||path.resolve(out,'../../.qa/sketch');
fs.mkdirSync(directory,{recursive:true});
(async()=>{
 const b=await chromium.launch({channel:'msedge'});
 try{
  const p=await b.newPage(),errors=[],requests=[],cases=[];
  p.setDefaultTimeout(7500);
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});await p.route(/^https?:/,r=>{requests.push(r.request().url());r.abort()});
  await p.context().setOffline(true);
  for(const [width,height] of [[1366,768],[1920,1080]]){
   await p.setViewportSize({width,height});await p.goto(pathToFileURL(file).href);
   await p.waitForFunction(()=>window.DEMO);
   const screenshot=n=>p.screenshot({path:path.join(directory,'ink-'+width+'-'+n+'.png')});
   const snapshot=()=>p.evaluate(()=>[DEMO.step,DEMO.mode,DEMO.cursor,DEMO.pose,$('graph').innerHTML,$('sv').textContent,JSON.stringify(LearningMotion.trace),[...Object.keys(sessionStorage)],[...Object.keys(localStorage)]]);
   await p.evaluate(()=>DEMO.go(41,{instant:true}));const earlier=await snapshot();
   await p.keyboard.press('m');
   await p.locator('#examples-open').click();
   await p.locator('[data-example="3"]').click();
   const ui=p.frameLocator('#examples-view iframe'),sheet=ui.locator('.kc-ink-paper');
   await sheet.waitFor();await p.waitForTimeout(360);
   const filled=()=>sheet.evaluate(c=>{
    const pix=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let n=0;for(let i=3;i<pix.length;i+=4)n+=pix[i]>0?1:0;return n;
   });
   assert.equal(await filled(),0);
   const rect=await sheet.boundingBox();await screenshot('start');
   const visibleInk=async()=>{
    const png=await p.screenshot({clip:await sheet.boundingBox()});
    const {data}=require('pngjs').PNG.sync.read(png);
    let blue=0;
    for(let i=0;i<data.length;i+=4)if(data[i+2]>159&&data[i+2]>data[i]+48&&data[i+1]>90)blue++;
    return blue;
   };
   const blank=await visibleInk();assert.equal(blank,0);
   const stroke=async()=>{
    const r=await sheet.boundingBox();
    await p.mouse.move(r.x+r.width*.16,r.y+r.height*.33);await p.mouse.down();
    await p.mouse.move(r.x+r.width*.42,r.y+r.height*.21,{steps:10});await p.mouse.move(r.x+r.width*.78,r.y+r.height*.60,{steps:10});
    await p.mouse.up();
   };
   await stroke();const ink=await filled();
   assert(ink>120,'user ink '+ink);
   await ui.locator('[data-action="undo"]').click();assert.equal(await filled(),0);
   await ui.locator('[data-action="redo"]').click();assert((await filled())>120);
   await ui.locator('[data-action="clear"]').click();assert.equal(await filled(),0);
   await p.locator('#demo-ink').click();
   await p.waitForFunction(()=>SketchDemo.writing);
   await p.waitForTimeout(750);await screenshot('trace');
   await p.waitForFunction(()=>!SketchDemo.writing);
   const example=await filled();await screenshot('sample');assert(example>900,'worked example');
   const physicalInk=await visibleInk();assert(physicalInk>350,'the browser must actually display the pen strokes');
   await ui.locator('[data-action="undo"]').click();assert((await filled())<example);
   await ui.locator('[data-action="redo"]').click();assert(Math.abs(await filled()-example)/example<.015,'stable drawing after rerasterizing');
   await ui.locator('#kcFront').click();
   await ui.locator('#kcBack .katex-display').waitFor();
   await p.waitForTimeout(310);await screenshot('check');assert(await sheet.isHidden());
   await ui.locator('.kc-sketch-toggle').click();await sheet.waitFor();
   const review=await filled();assert(review>800,'drawing available after reveal');
   const extraScroll=await sheet.evaluate(c=>{const v=c.ownerDocument.getElementById('kcContent');return v.scrollHeight-v.clientHeight});
   assert(extraScroll<=2,'visible draft and correct formula should fit together. Overflow '+extraScroll);
   await screenshot('compare');await ui.locator('.kc-sketch-toggle').click();
   const results=[];
   for(let g of [1,2,3,4]){
    const pick=ui.locator('[data-g="'+g+'"]');
    const before=await pick.locator('.kc-grade-iv').textContent();await pick.click();
    const message=await p.locator('#example-title').innerText();results.push([before,message]);
    if(g===3)await screenshot('rating');
    assert(message.endsWith(before),'forecast '+before+' equals '+message);
   }
   await p.locator('#example-prev').click();await sheet.waitFor();assert(Math.abs(await filled()-example)/example<.015,'stable drawing after rerasterizing');
   await p.locator('#example-next').click();await p.locator('#example-next').click();await sheet.waitFor();assert.equal(await filled(),0);
   await p.evaluate(()=>DEMO.setReduced(true));await p.locator('#demo-ink').click();assert((await filled())>900);
   await p.locator('[data-example="0"]').click();await p.locator('[data-example="3"]').click();await sheet.waitFor();
   assert.equal(await filled(),0);await p.waitForTimeout(140);await stroke();
   await p.keyboard.press('Escape');await p.locator('#examples').waitFor({state:'hidden'});
   assert.deepEqual(await snapshot(),earlier);
   cases.push({width,height,rect,ink,example,review,physicalInk,results});console.log(width,ink,example,review,results);
  }
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  fs.mkdirSync(ev,{recursive:true});
  fs.writeFileSync(path.join(ev,'ink-verification.json'),JSON.stringify({htmlSha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),cases,errors,requests},null,2)+'\n');
  console.log('PASS local pen input and drawing, erase/undo/redo, four independent ratings, reset, no persistent changes.');
 }finally{await b.close()}
})().catch(err=>{console.error(err);process.exit(1)});
