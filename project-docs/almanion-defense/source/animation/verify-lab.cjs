/* The optional chart has no write access to the stage's question, schedule,
   camera or queue. Test both the numeric model and the visible intersection. */
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('url'),crypto=require('node:crypto');
const out=path.resolve(__dirname,'../..'),file=path.join(out,'Almanion.html'),ev=path.join(out,'evidence-v2');
const directory=process.argv[2]||path.resolve(out,'../../.qa/algorithm');
fs.mkdirSync(directory,{recursive:true});
(async()=>{
 const b=await chromium.launch({channel:'msedge'});
 try{
  const p=await b.newPage(),errors=[],requests=[],cases=[],layout=[];
  p.setDefaultTimeout(7500);
  p.on('pageerror',e=>errors.push(e.message));await p.route(/^https?:/,r=>{requests.push(r.request().url());r.abort()});
  await p.context().setOffline(true);
  for(const [width,height] of [[1366,768],[1920,1080]]){
   await p.setViewportSize({width,height});await p.goto(pathToFileURL(file).href);
   await p.waitForFunction(()=>window.DEMO);
   const snapshot=()=>p.evaluate(()=>[DEMO.step,DEMO.mode,DEMO.cursor,DEMO.pose,$('graph').innerHTML,$('sv').textContent,JSON.stringify(LearningMotion.trace),[...DEMO.OUTCOMES]]);
   await p.evaluate(()=>DEMO.go(22,{instant:true}));const earlier=await snapshot();
   await p.keyboard.press('m');
   await p.locator('#detail-open').click();
   for(let i=0;i<5;i++){
    await p.locator('[data-tab="'+i+'"]').click();await p.waitForTimeout(300);
    const metrics=await p.evaluate(()=>{
     const d=$('detail-body'),s=d.querySelector('.working,.results-scroll');
     return {w:d.scrollWidth-d.clientWidth,h:d.scrollHeight-d.clientHeight,math:s?s.scrollWidth-s.clientWidth:0,
      heading:d.querySelector('h3').innerText,accepted:d.querySelector('tbody .chosen')?.innerText};
    });
    layout.push({width,i,...metrics});
    await p.screenshot({path:path.join(directory,'lab-'+width+'-'+i+'.png')});
    if(i===1)assert(metrics.accepted.includes('13.11.2026')&&metrics.accepted.includes('32,02672948'));
    assert.deepEqual(await snapshot(),earlier);
   }
   const point=async()=>p.evaluate(()=>{
    const svg=$('lab-plot'),mark=svg.querySelector('[data-mark]'),n=svg.dataset;
    const days=Number(n.days),s=Number(n.stability),r=Number(n.target);
    return {days,s,r,ideal:Number(n.interval),plottedX:(Number(mark.getAttribute('cx'))-65)/620*days,
     plottedY:(311-Number(mark.getAttribute('cy')))/270*.35+.65,answer:$('lab-out').textContent};
   });
   const first=await point();
   assert.equal(first.s,10);assert.equal(first.r,.9);assert.equal(first.answer,'10 дн.');
   await p.locator('#lab-r').focus();await p.keyboard.press('ArrowRight');assert.equal((await point()).r,.91);
   await p.locator('#lab-good').click();const after=await point();
   assert.equal(after.s,32.02672948);assert.equal(after.r,.9);assert.equal(after.answer,'32,03 дн.');
   for(const [s,r] of [[2,97],[2,80],[10,95],[10,90],[10,80],[32.03,89],[40,80],[40,97]]){
    await p.evaluate(([s,r])=>{
     for(const [id,v] of [['lab-s',s],['lab-r',r]]){$(id).value=v;$(id).dispatchEvent(new Event('input',{bubbles:true}))}
    },[s,r]);
    if(s===10&&r===95)await p.screenshot({path:path.join(directory,'lab-'+width+'-95.png')});
    const result=await point();assert.equal(result.r,r/100);assert.equal(result.s,s);cases.push({width,...result});
   }
   cases.push({width,...first},{width,...after});
   await p.locator('#lab-reset').click();assert.deepEqual(await point(),first);
   await p.keyboard.press('Escape');assert.deepEqual(await snapshot(),earlier);
   await p.keyboard.press('Escape');assert(!(await p.locator('nav').isVisible()));
  }
  fs.writeFileSync(path.join(directory,'lab-report.json'),JSON.stringify({cases,layout},null,2));
  for(const rec of cases){
   const a=.1542,factor=Math.pow(.9,-1/a)-1;
   assert(Math.abs(Math.pow(1+factor*rec.plottedX/rec.s,-a)-rec.r)<1e-8);
   assert(Math.abs(rec.plottedX-rec.ideal)<1e-10);
   assert(Math.abs(rec.plottedY-rec.r)<1e-10);
   assert(rec.plottedX>0&&rec.plottedX<rec.days);
  }
  for(const x of layout)assert(x.w<=2&&x.h<=2&&x.math<=2,'fitted '+JSON.stringify(x));
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  fs.mkdirSync(ev,{recursive:true});
  fs.writeFileSync(path.join(ev,'lab-verification.json'),JSON.stringify({htmlSha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),layout,cases,errors,requests},null,2)+'\n');
  console.log('PASS 5 algorithm panels and 20 independent curve intersections at 1366 and 1920.');
 }finally{await b.close()}
})().catch(err=>{console.error(err);process.exit(1)});
