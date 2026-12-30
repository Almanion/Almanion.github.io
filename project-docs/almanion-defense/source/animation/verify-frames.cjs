/* Sample the real tween functions on a controlled clock. This complements
   the live RAF, keyboard, offline and geometry tests. Optional PNG capture:
   node verify-frames.cjs <output-directory> [16,17,...] (short stop indices).
   The first two jumps, the choice of filters, reveal and curve all use
   non-uniform easing. Check rendered DOM/SVG results, not just keyframes. */
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('url'),crypto=require('node:crypto');
const out=path.resolve(__dirname,'../..'),file=path.join(out,'Almanion.html'),ev=path.join(out,'evidence-v2');
const directory=process.argv[2],want=process.argv[3]?.split(',').map(Number);
if(directory)fs.mkdirSync(directory,{recursive:true});
const hash=o=>crypto.createHash('sha256').update(o).digest('hex');
(async()=>{
 const b=await chromium.launch({channel:'msedge'});
 try{
  const p=await b.newPage(),errors=[],requests=[],cases=[];
  p.setDefaultTimeout(18000);
  p.on('pageerror',e=>errors.push(e.message));await p.route(/^https?:/,r=>{requests.push(r.request().url());r.abort()});
  await p.context().setOffline(true);
  await p.exposeFunction('saveSample',async name=>{
   if(directory)await p.screenshot({path:path.join(directory,name+'.png')});
  });
  for(const [width,height] of [[1366,768],[1920,1080]]){
   await p.setViewportSize({width,height});await p.goto(pathToFileURL(file).href);
   await p.waitForFunction(()=>window.DEMO);
   const model=await p.evaluate(()=>{
    const api=window.__kcFSRS;
    const points=[0,5,10,20,30].map(t=>[t,DEMO.R(t,10)*100,api.retrievability({...INITIAL},INITIAL.last+t*86400000)*100]);
    const branch=LearningMotion.trace.retry.map(q=>[q.state.pendingConfirmations,q.state.stability,q.state.difficulty]);
    return {points,b:B,id:LearningMotion.review.id,due:GOOD.due,newS:GOOD.stability,newD:GOOD.difficulty,scheduled:GOOD.scheduledDays,branch,hard:LearningMotion.trace.hard.state.pendingConfirmations};
   });
   assert(Math.abs(model.b-.98034649)<1e-8);
   assert.deepEqual([model.newS,model.newD,model.scheduled],[32.02672948,4.99022837,32]);
   assert.equal(new Date(model.due).toISOString(),'2026-11-13T04:00:00.000Z');
   assert.deepEqual(model.branch.map(r=>r[0]),[2,1,0]);assert.equal(model.hard,1);
   assert(model.branch.every(r=>r[1]===model.branch[0][1]&&r[2]===model.branch[0][2]));
   for(const [i,[t,math,native]] of model.points.entries()){
    const published=[100,94.034429,90,84.588465,80.938810][i];
    assert(Math.abs(math-published)<1e-6&&Math.abs(native-published)<.00001,'day '+t+' '+math+' '+native);
   }
   await p.evaluate(({grab,width,want})=>{
    const f=n=>String(n).padStart(3,'0');
    window.captureMotion=async idx=>{
     const src=DEMO.stops[idx-1],dest=DEMO.stops[idx];
     if(step!==src){gate=0;await DEMO.go(src,{instant:true})}gate=0;
     const log=actionLog.length;
     const rec={idx,src,dest,width,frames:0,passes:0,labels:[],counts:[],headings:[],curve:[],jump:[],cursorMax:0,notes:[]};
     let start,prev;
     const check=(test,txt)=>{if(!test)throw Error(width+' '+idx+' '+rec.frames+' '+txt)};
     const collect=(arr,n)=>{if(n!==arr[arr.length-1])arr.push(n)};
     const keep=grab&&width===1366&&(!want||want.includes(idx));
     function frame(p,ms){
      rec.frames++;
      const {x,y}=cursor;
      check(Number.isFinite(x+y)&&x>=0&&y>=0&&x<=1920&&y<=1080,'cursor '+x+' '+y);
      if(prev)rec.cursorMax=Math.max(rec.cursorMax,Math.round(Math.hypot(x-prev.x,y-prev.y)));
      prev={x,y};
      const camera=Cosmos.telemetry.camera;
      check(camera&&[camera.x,camera.y,camera.z].every(Number.isFinite),'camera');
      if([1,2].includes(idx)&&ms>=2900){
       const outgoing=$(idx===1?'intro-copy':'intro-description'),incoming=$(idx===1?'intro-description':'site');
       const a=+outgoing.style.opacity,b=+incoming.style.opacity,k=Number(incoming.style.transform.match(/scale\(([^)]+)/)?.[1]);
       rec.jump.push([p,a,b,k]);check(k>0&&k<=1.00001,'intro scale');
      }
      if([10,11,12].includes(idx)&&isAccountScene(step)&&currentPage==='physics'){
       const f=frames.physics.getBoundingClientRect(),v=$('viewport').getBoundingClientRect();
       const gap=Math.max(f.top-v.top,f.left-v.left,v.right-f.right,v.bottom-f.bottom);
       rec.accountSamples=(rec.accountSamples||0)+1;
       rec.accountGap=Math.max(rec.accountGap||0,Math.round(100*gap)/100);
       check(gap<.65,'reader viewport edge exposed '+gap);
       const pane=$('account-story');
       if(+pane.style.opacity>.001&&pane.style.visibility!=='hidden'&&ms===880){
        check($('site').getBoundingClientRect().right<=pane.getBoundingClientRect().left+1,'account covered explanation');
       }
      }
      if(idx===7&&ms===900){
       const live=frames.physics.contentDocument,old=navigationCache.physics.copy.contentDocument;
       const n=live.querySelector('[data-kc-id="absolyutnaya-pogreshnost-definition"] strong');
       check(live.defaultView.scrollY>200,'missing search scroll');
       check(x+42<box(n).x||p<.30||y>box(n).y+box(n).h,'pointer obstructs passage');
       const a=old.querySelector('.nav-menu'),b=live.querySelector('.nav-menu');
       check(a.style.visibility==='hidden'&&b.style.visibility!=='hidden','duplicate outlines');
       rec.searchSamples=(rec.searchSamples||0)+1;
      }
      if([8,9].includes(idx)&&[6,7,8,9].includes(step)&&currentPage==='physics'){
       const d=frames.physics.contentDocument,n=d.querySelector('[data-kc-id="absolyutnaya-pogreshnost-definition"] strong');
       const dy=n.getBoundingClientRect().top-74;
       rec.searchDrift=Math.max(rec.searchDrift||0,Math.abs(dy));
       check(Math.abs(dy)<1.1,'theme shifted search '+dy);
      }
      if(idx===3&&ms===Cosmos.flightTiming.openingMs){
       const sheet=document.querySelector('.portal-document'),atom=document.querySelector('.portal-icon');
       const visible=Math.max(+sheet.style.opacity,+atom.style.opacity);
       rec.minPhysicsFace=Math.min(rec.minPhysicsFace??1,visible);
       check(visible>=.32,'empty physics portal');
      }
      if([4,5,12,13].includes(idx)){
       const nav=navigationCache.physics,copy=nav.copy.contentDocument;
       if(nav.root.classList.contains('navigation-surface')){
        const words=[...copy.querySelectorAll('.demo-reading-title span')];
        if(words.length){
         rec.titleChecks=(rec.titleChecks||0)+1;
         const boxes=words.map(n=>n.getBoundingClientRect());
         for(const [i,r] of boxes.entries()){
          const prev=boxes[i-1];
          if(prev&&Math.abs(prev.y-r.y)<.58*r.height){
           const gap=r.x-prev.right;
           rec.minWordGap=Math.min(rec.minWordGap??100,Math.round(100*gap)/100);
           check(gap>=2,'words collided '+i+' '+gap);
          }
          if(idx===4){
           const mat=new DOMMatrixReadOnly(nav.copy.style.transform);
           const t=OpeningGuidance.screen(r,{x:parseFloat(nav.root.style.left),y:parseFloat(nav.root.style.top),
            z:mat.a,tx:mat.e,ty:mat.f});
           check(x<t.x-1||x>t.x+t.w+1||y<t.y-1||y>t.y+t.h+1,'pointer obscures title '+i);
          }
         }
        }
        if(ms===1040&&step!==13){
         const heading=find('.exp-reader-current .topic-title').getBoundingClientRect();
         check(heading.y>=60&&heading.bottom<248,'article enters outside reader '+heading.y);
         rec.topicChecks=(rec.topicChecks||0)+1;
        }
       }
      }
      if(step===16&&idx===14){
       const n=find('#kcSelectOverlay'),total=find('#kcStartCount');
       const state=n?.dataset.selection,amount=+total?.textContent;
       if(state){
        const label=$('scene-body').querySelector('[data-pick-total]');
        check(parseInt(label.textContent)===amount,'picker count '+state);
        collect(rec.labels,state);collect(rec.counts,amount);
       }
      }
      if(idx===16&&step===35){
       const title=$('panel-title').textContent;
       collect(rec.headings,title);check(!$('panel').querySelector('.eyebrow').innerText.includes('1 / 2'),'chapter');
       check(!title.includes('прогресс'),'identity stop must not flash in the short route');
      }
      if([19,20,24].includes(idx)&&step===dest){
       const g=$('graph'),marker=g._parts?.point;
       if(marker&&marker.isConnected&&g.firstChild){
        const px=+marker.getAttribute('cx'),py=+marker.getAttribute('cy');
        const s=idx===24?GOOD.stability:10,t=(px-76)/884*40;
        const r=(1+(Math.pow(.9,-1/.1542)-1)*t/s)**(-.1542);
        check(Math.abs(py-(266-800*(r-.75)))<.00005,'point position '+px+' '+py+' t '+t);
        check(Math.abs(+g._parts.clip.getAttribute('width')-px+73)<.0001,'clip');
        check(g._parts.recall.textContent.endsWith(g._parts.label.textContent),'counter');
        collect(rec.curve,Math.round(t*1e7)/1e7);
       }
      }
      if(idx===25&&step===26&&$('panel').dataset.phase==='19'){
       check($('sv').textContent==='10,00'&&$('dv').textContent==='5,00'&&$('tv').textContent==='10','wrong starting state for Again');
       check($('insight').textContent.includes('90%')&&!$('graph').firstChild,'prior curve persisted into alternative');
       check($('panel').querySelector('.eyebrow').innerText.includes('ДРУГОЙ ИСХОД'),'same-card fork');
       rec.branchFrames=(rec.branchFrames||0)+1;
       if(actionLog.length>log)rec.reviewAtClick=true;
      }
      if(step===13||step===14){
       const n=find('#demo-note');if(n&&n.querySelector('[data-note-navigate]'))collect(rec.notes,'saved');else if(n?.querySelector('textarea'))collect(rec.notes,'draft');
      }
     }
     const savedTween=tween,savedWait=wait;
     try{
      wait=async()=>{};
      tween=async(ms,fn,linear=false)=>{
       if(reduced||ms<=0){fn(1);return}
       const pass=++rec.passes,divs=ms>=6300?70:ms>=2500?64:Math.max(4,Math.ceil(ms/48));
       for(let i=0;i<=divs;i++){
        const t=i/divs;fn(linear?t:ease(t));
        frame(t,ms);
        if(keep&&ms>=390&&[0,.25,.5,.75,1].map(n=>Math.round(divs*n)).includes(i)){
         Cosmos.paintFlight();
         await window.saveSample('s'+f(idx)+'-'+f(pass)+'-'+f(i));
        }
       }
      };
      check(await DEMO.move('next'),'move');
      check(step===dest&&!busy,'settle '+step);
     }finally{tween=savedTween;wait=savedWait}
     const clicks=actionLog.slice(log);
     for(const {point:a,pose:v,rect:r,selector} of clicks){
      check(r?.w&&r?.h&&a.x>=r.x&&a.x<=r.x+r.w&&a.y>=r.y&&a.y<=r.y+r.h,'pointer missed '+selector);
      check(a.x>=v.x-1&&a.x<=v.x+v.w+1&&a.y>=v.y+40&&a.y<=v.y+v.h+1,'pointer outside '+selector);
     }
     rec.clicks=clicks.map(c=>c.selector);
     if(dest===41)check(find('#kcQuestionTitle').textContent.trim()==='Постоянная Больцмана','queue after good');
     if(dest===17)check(!$('panel').innerText.includes('поддерживает одинаковую температуру')&&!find('#kcBack').getClientRects().length,'answer was shown before the reveal');
     if(dest===18)check(find('#kcGrades').getBoundingClientRect().height>0&&find('#kcBack').innerText.includes('поддерживает одинаковую температуру'),'ratings and real answer');
     return rec;
    };
   },{grab:!!directory,width,want});
   const steps=await p.evaluate(()=>DEMO.stops.length),observed=[];
   for(let i=1;i<steps;i++){
    const rec=await p.evaluate(i=>window.captureMotion(i),i);
    if(i===3)assert(rec.minPhysicsFace>.32);
    if(i===7)assert(rec.searchSamples>16,'search fold');
    if([8,9].includes(i))assert(rec.searchDrift<=1,'theme scroll held');
    if([10,11,12].includes(i))assert(rec.accountSamples>13&&rec.accountGap<.65,'account edge sample '+i);
    if(i===25)assert(rec.branchFrames>12&&rec.reviewAtClick,'show the same 12 October review before Again');
    if([4,5,13].includes(i))assert(rec.titleChecks>10&&rec.minWordGap>2,'reader words '+i);
    if([4,12].includes(i))assert(rec.topicChecks>12,'measured title in reader '+i);
    if(rec.idx===14){
     const first=rec.labels.indexOf('initial');
     assert.deepEqual(rec.labels.slice(first),['initial','clear','empty','allKinds','noFormula','picked']);
     assert.deepEqual(rec.counts.slice(rec.counts.indexOf(348)),[348,0,11,6,4]);
    }
    if(rec.idx===16)assert.deepEqual(rec.headings,['Сначала вспомнить, затем оценить']);
    if(rec.idx===13)assert(rec.clicks.includes('[data-note-navigate]'));
    if([19,20,24].includes(i)){
     const start=i===20?5:0,end=i===19?5:i===20?10:model.newS;
     assert(rec.curve.length>10&&Math.abs(rec.curve[0]-start)<.00001&&Math.abs(rec.curve.at(-1)-end)<.00001,'curve '+i+' '+rec.curve.join(','));
     assert(rec.curve.every((t,j)=>!j||t>=rec.curve[j-1]),'monotone '+i);
    }
    if(i<=2){
     const prevGone=rec.jump.find(s=>s[1]<=.001);
     assert(prevGone&&prevGone[0]<.33,'early departure');
     assert(rec.jump.every((p,i)=>!i||p[3]>=rec.jump[i-1][3]),'arrival has no reverse motion');
     assert(rec.jump.every(([t,a,b])=>Math.max(a,b)>.035),'no blank cut');
     rec.departure=prevGone[0];rec.jump=rec.jump.filter((s,i)=>i%8===0);
    }
    observed.push(rec);
   }
   cases.push({width,height,model,observed});
   console.log(width,'PASS',observed.reduce((n,r)=>n+r.frames,0),'sampled frames and',observed.flatMap(r=>r.clicks).length,'click locations.');
  }
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  fs.mkdirSync(ev,{recursive:true});
  fs.writeFileSync(path.join(ev,'frames-verification.json'),JSON.stringify({htmlSha256:hash(fs.readFileSync(file)),errors,requests,cases},null,2)+'\n');
 }finally{await b.close()}
})().catch(err=>{console.error(err);process.exit(1)});
