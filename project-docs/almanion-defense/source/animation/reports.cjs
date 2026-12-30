/* Collect only verified reports for the exact offline build. Does not ship
   screenshots, user directories, timing logs from older builds or local paths. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const out=path.resolve(__dirname,'../..'),root=path.resolve(out,'../..'),ev=path.join(out,'evidence-v2');
const read=file=>fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
const digest=text=>crypto.createHash('sha256').update(text).digest('hex');
const manifest=JSON.parse(read(path.join(out,'manifest.json')));
const html=read(path.join(out,'Almanion.html')),publicFile=path.join(fs.existsSync(path.join(root,'knowledge-check.js'))?root:out,'presentation/index.html');
assert.equal(digest(html),manifest.sha256);
const published=require('./public-page.cjs').published(html);
if(fs.existsSync(publicFile)&&!process.argv.includes('--offline-only'))assert.equal(digest(read(publicFile)),manifest.publicSha256,'Public presentation out of sync');
assert.equal(digest(published),manifest.publicSha256,'Unexpected distribution markup');
const tests=['all','intro','first-five','search-theme','reading','account','quick-access','card-hint','fsrs-navigation','opening','flight','cursor','star-volume','cosmos','pulsar','nebula','explanations','extras','lab','ink','frames','defense','browsers'];
const inputs={nebula:'nebula/chapter-verification.json',explanations:'presentation-explanations/verification.json'};
const reports={};
for(const name of tests){
 const file=name==='all'?'verification.json':name+'-verification.json',to=path.join(ev,file);
 const raw=read(inputs[name]&&process.argv.includes('--collect')?path.join(root,'.qa',inputs[name]):to);
 const r=JSON.parse(raw);
 assert.equal(r.htmlSha256||r.sha256,manifest.sha256,'Run verify'+(name==='all'?'':'-'+name)+'.cjs again');
 for(const k of ['errors','requests','compositionIssues'])if(Array.isArray(r[k]))assert.deepEqual(r[k],[],name+' '+k);
 assert(!/file:\/\/\/|[A-Za-z]:[\\/]+Users[\\/]|@gmail\.com|@yandex\./i.test(raw),'Local identifiers found in '+name);
 if(inputs[name]&&process.argv.includes('--collect'))fs.writeFileSync(to,raw);
 reports[name]={file,report:r};
}
const {all:{report:general},defense:{report:defense},frames:{report:frames},intro:{report:intro}}=reports;
const count=defense.counts;
assert.equal(general.states,44);assert.equal(count.next,58);assert.equal(count.back,58);assert.equal(count.replay,60);
for(const key of ['offline','forward','backward','replay','outline','repeatGuard','doubleClickGuard','fullscreen','alternativeRestores'])assert.equal(general[key],true,key);
assert.equal(reports.explanations.report.citations.length??Object.keys(reports.explanations.report.citations).length,14);
assert.equal(reports.pulsar.report.literalCursorFracture,true);
const search=reports['search-theme'].report;
assert.equal(search.results,4);assert.equal(search.landings.length,2);
assert(search.landings.every(r=>r.match==='погрешность'&&Math.abs(r.gap-20)<1&&r.clear));
const sample=frames.cases.map(c=>{
 const transitions=c.observed.length,clicks=c.observed.flatMap(t=>t.clicks),samples=c.observed.reduce((n,r)=>n+r.frames,0);
 assert.equal(transitions,29);assert.equal(clicks.length,34);assert(samples>1800);
 return{width:c.width,height:c.height,transitions,samples,clicks:clicks.length,counts:c.observed[13].counts};
});
const audit={site:manifest.revision,htmlSha256:manifest.sha256,publicSha256:manifest.publicSha256,tests:tests.length,
 reports:Object.values(reports).map(({file})=>file),stops:{defense:30,full:44},controls:count,
 animatedAndReduced:true,replay:true,offline:true,frames:sample,
 search:{query:search.query,count:search.results,landing:search.landings[0].block,selection:search.landings[0].match},
 introduction:intro.flights.map(r=>({width:r.width,to:r.target,durationMs:Math.round(r.flightMs),priorPlaneGoneMs:Math.round(r.foregroundClearedAtMs),layerCount:r.crossedForegroundLayers.length,starDrawP95Ms:+r.drawP95.toFixed(2)})),
 model:{initialR:.9,stability:general.model.good?.stability||frames.cases[0].model.newS,difficulty:frames.cases[0].model.newD,due:new Date(frames.cases[0].model.due).toISOString(),confirmations:frames.cases[0].model.branch.map(c=>c[0])},
 caveat:'Счётчик samples обозначает выборки управляемой временной шкалы. Это не частота кадров. Измерения времени относятся к локальному прогону.'};
assert.equal(audit.model.stability,32.02672948);
const data=JSON.stringify(audit,null,2)+'\n';
const auditFile=path.join(ev,'defense-qa.json');
if(process.argv.includes('--check'))assert.equal(read(auditFile),data);
else fs.writeFileSync(auditFile,data);
console.log(audit.tests,'checks,',sample.map(s=>s.samples).join(' + '),'samples,',audit.model.due,audit.htmlSha256);
