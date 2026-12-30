const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('url'),crypto=require('node:crypto');
const out=path.resolve(__dirname,'../..'),file=path.join(out,'Almanion.html'),ev=path.join(out,'evidence-v2');
const directory=process.argv[2]||path.resolve(out,'../../.qa/examples');
fs.mkdirSync(directory,{recursive:true});
(async()=>{
 const b=await chromium.launch({channel:'msedge'});
 try{
  const p=await b.newPage(),errors=[],requests=[],cases=[];
  p.setDefaultTimeout(7500);
  p.on('pageerror',e=>errors.push(e.message));await p.route(/^https?:/,r=>{requests.push(r.request().url());r.abort()});
  await p.context().setOffline(true);
  for(const [width,height] of [[1366,768],[1920,1080]]){
   await p.setViewportSize({width,height});await p.goto(pathToFileURL(file).href);
   await p.waitForFunction(()=>window.DEMO);
   const snapshot=()=>p.evaluate(()=>[DEMO.step,DEMO.mode,DEMO.cursor,DEMO.pose,$('graph').innerHTML,$('sv').textContent,JSON.stringify(LearningMotion.trace)]);
   await p.evaluate(()=>DEMO.go(22,{instant:true}));const earlier=await snapshot();
   await p.keyboard.press('m');
   await p.screenshot({path:path.join(directory,'menu-'+width+'.png')});
   await p.locator('#examples-open').click();
   await p.waitForFunction(()=>$('examples-view').querySelector('iframe')?.contentDocument?.querySelector('#case-block'));
   for(const [t,last] of [[0,1],[1,2],[2,3]]){
    await p.locator('[data-example="'+t+'"]').click();
    for(let i=0;i<=last;i++){
     if(i)await p.keyboard.press('ArrowRight');
     await p.waitForTimeout(330);
     const state=await p.evaluate(([t,i])=>{
      const f=$('examples-view').querySelector('iframe'),d=f.contentDocument,w=f.contentWindow;
      const selector=t===0?(i?'[data-kc-id="state-equation-definition"]':'.note-filter-done'):t===1?(i===0?'.kc-deck.selected':i===1?'#kcFront':'#kcGrades'):i===3?'[data-kc-id="state-equation-definition"]':'[data-offline-subject="physics-10"]';
      const n=d.querySelector(selector);const r=n?.getBoundingClientRect();
      let clipped=[];
      if(t===1&&i===2){
       const end=d.querySelector('#kcContent').getBoundingClientRect().bottom;
       clipped=[...d.querySelectorAll('.kc-table-field')].filter(k=>k.getBoundingClientRect().bottom>end+1).map(k=>k.textContent)
      }
      return{clipped,title:$('example-title').textContent,progress:$('example-count').textContent,selector,rect:r&&[r.x,r.y,r.right,r.bottom].map(Math.round),frame:[w.innerWidth,w.innerHeight],
       visible:!!r&&r.width>0&&r.height>0&&r.y>=-1&&r.bottom<w.innerHeight+2&&r.x>=-1&&r.right<w.innerWidth+2,
       overflow:$('example-story').scrollHeight-$('example-story').clientHeight,
       body:d.body.innerText.trim().replace(/\s+/g,' ').slice(0,700),count:d.querySelectorAll('#case-block [data-kc-id]:not(article)').length,
       selected:d.querySelectorAll('.note-filter input:checked').length,fields:d.querySelectorAll('.kc-table-field').length,
       formulas:[...d.querySelectorAll('.saved-section .katex-display')].filter(k=>k.getBoundingClientRect().height>0&&k.getBoundingClientRect().bottom<=w.innerHeight).length};
     },[t,i]);
     cases.push({width,t,i,...state});
     await p.screenshot({path:path.join(directory,'case-'+width+'-'+t+'-'+i+'.png')});
     assert.equal(state.progress,(i+1)+' / '+(last+1));assert.deepEqual(await snapshot(),earlier);
    }
    await p.keyboard.press('ArrowLeft');assert.equal(await p.locator('#example-count').textContent(),last+' / '+(last+1));
   }
   await p.keyboard.press('Escape');assert.deepEqual(await snapshot(),earlier);
   await p.keyboard.press('Escape');assert(!(await p.locator('nav').isVisible()));
  }
  fs.writeFileSync(path.join(directory,'geometry.json'),JSON.stringify(cases,null,2));
  for(const c of cases){
   assert(c.visible,'visible '+c.width+' '+c.t+'/'+c.i+' '+JSON.stringify([c.rect,c.frame]));
   assert(c.overflow<2,'right column fits');assert.deepEqual(c.clipped,[],'all chemistry fields must be visible');
   if(c.t===0&&c.i===1)assert.equal(c.count,4);
   if(c.t===1&&c.i===2){assert.equal(c.fields,4);assert(c.body.includes('Карбоновые кислоты'))}
   if(c.t===2&&c.i===2)assert(c.body.includes('Нет сети')&&c.body.includes('Доступно без сети'));
   if(c.t===2&&c.i===3){assert.equal(c.formulas,2);assert(c.body.includes('Менделеева'))}
  }
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  fs.writeFileSync(path.join(ev,'extras-verification.json'),JSON.stringify({htmlSha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),errors,requests,states:cases.map(({body,...x})=>x)},null,2));
  console.log('PASS 9 optional states at 1366 and 1920 with offline assets, unchanged main story and queue.');
 }finally{await b.close()}
})().catch(err=>{console.error(err);process.exit(1)});
