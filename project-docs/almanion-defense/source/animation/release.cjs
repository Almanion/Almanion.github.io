/* One public site release for both the recorded UI and executable model. */
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../../../..'),site=path.join(root,'_site');
const revision='e313dd69cc59f5dd9f2d638b0a6d21253f21fab1';
const read=(p)=>fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n');
const write=(name,value)=>fs.writeFileSync(path.join(__dirname,name),typeof value==='string'?value:JSON.stringify(value));
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const now=Date.parse('2026-10-12T04:00:00.000Z'),topic='temperatura-i-uravnenie-sostoyaniya';
const initial={v:3,phase:'review',fsrsState:2,stability:10,difficulty:5,reps:5,lapses:0,learningSteps:0,scheduledDays:10,last:now-864000000,lastReview:now-864000000,due:now,pendingConfirmations:0};
const note='Почему термос не является термостатом?';
const host='https://almanion.github.io/';
const inputs=['index.html','physics-10.html','chemistry-10.html','note-filter.js','offline-library.js','tools/build-offline.js','study-ink.js','account.js','home-stars.js','home-dashboard.js','page-transitions.js','personal-notes.js','bookmarks.js','note-runtime.js','experimental-reader.js','search.js','knowledge-check.js','kc-storage.js','vendor/ts-fsrs.umd.js','settings.js','firebase-config.js',
 'content/physics-10/manifest.json','content/physics-10/sections/molekulyarnaya-fizika.json',
 'content/physics-10/sections/izmereniya-i-pogreshnosti.json','content/chemistry-10/manifest.json',
 ...['alkany','elektronnyy-pasport','himicheskaya-svyaz','organicheskaya-himiya'].map(name=>'content/chemistry-10/sections/'+name+'.json')];
const sources=()=>Object.fromEntries(inputs.map(file=>[file,sha(read(path.join(root,file)))]));
function refresh(){
 const git=require('node:child_process').execFileSync;
 const referenceOverrides={};
 for(const file of inputs){
  const current=read(path.join(root,file)),pinned=git('git',['show',revision+':'+file],{cwd:root,encoding:'utf8',maxBuffer:10e6}).replace(/\r\n/g,'\n');
  if(current!==pinned)throw Error('Release drift in '+file);
  if(file==='home-dashboard.js'){
   // Only the recorded layout is needed. A private address in an unrelated
   // visibility predicate has no place in the school handout.
   const copy=dashboardForHandout(current);
   referenceOverrides[file]=sha(copy);
   write('../reference/'+file,copy);
   continue;
  }
  if(['note-filter.js','offline-library.js','study-ink.js','account.js','home-stars.js','knowledge-check.js','vendor/ts-fsrs.umd.js','kc-storage.js','page-transitions.js','personal-notes.js'].includes(file))
   write('../reference/'+path.basename(file),current);
 }
 const build=JSON.parse(read(path.join(site,'_build.json')));
 write('release.json',JSON.stringify({revision,hashes:sources(),generator:build.generator,now,topic,initial,note,referenceOverrides},null,2)+'\n');
}
function dashboardForHandout(source){
 let count=0;
 const copy=source.replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,()=>{count++;return 'demo@example.invalid'});
 if(count!==1)throw Error('Review the dashboard before including it in the handout');
 return copy;
}
async function isolated(browser,size={width:1440,height:810}){
 const page=await browser.newPage({viewport:size,timezoneId:'Europe/Moscow',locale:'ru-RU',serviceWorkers:'block',reducedMotion:'reduce'});
 page.setDefaultTimeout(7500);
 const writes=[];
 await page.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(!['GET','HEAD'].includes(r.request().method())){writes.push(url.pathname);return r.abort()}
  if(url.origin+'/'!==host||/single-visit|firebase-analytics/.test(url.pathname))return r.abort();
  const file=path.join(site,decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':''));
  if(!file.startsWith(site+path.sep)||!fs.existsSync(file))return r.abort();
  return r.fulfill({path:file});
 });
 page.on('pageerror',e=>console.warn('Site diagnostic:',e.message.slice(0,125)));
 // Freeze seasonal markup to the release date. Only the test scheduler is
 // moved to October, after the reader and account scope have been loaded.
 await page.clock.setFixedTime(new Date('2026-12-30T12:00:00Z'));
 await page.addInitScript(()=>{let seed=20261230;Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)});
 return{page,writes};
}
// A local backend for DOM recording only. The presentation ships no auth SDK.
function fakeAccount(){
 if(window.firebase?.apps?.length)return;
 const snapshot={val:()=>null,exists:()=>false,forEach:()=>{}};
 let listener;
 const ref={on(){},off(){},once:()=>Promise.resolve(snapshot),set:()=>Promise.resolve(),update:()=>Promise.resolve(),child:()=>ref,push:()=>ref,orderByChild:()=>ref,limitToLast:()=>ref,orderByKey:()=>ref};
 const auth={useDeviceLanguage(){},currentUser:null,setPersistence:()=>Promise.resolve(),onAuthStateChanged(cb){listener=cb;queueMicrotask(()=>cb(null))},createUserWithEmailAndPassword(email,password){window.demoAuthCalls.push({email,length:password.length});auth.currentUser={uid:'school-demo',email,displayName:'',providerData:[],emailVerified:false};listener(auth.currentUser);return Promise.resolve({user:auth.currentUser})},signOut:()=>Promise.resolve()};
 const makeAuth=()=>auth;makeAuth.Auth={Persistence:{LOCAL:'local',SESSION:'session',NONE:'none'}};
 const makeDatabase=()=>({ref:()=>ref});makeDatabase.ServerValue={TIMESTAMP:0};
 window.demoAuthCalls=[];window.firebase={apps:[{}],auth:makeAuth,database:makeDatabase};window.firebaseConfig={};
}
async function account(page){
 await page.evaluate(fakeAccount);
 const source=read(path.join(root,'account.js'));
 await page.evaluate(()=>document.getElementById('runtimeAccountButton')?.remove());
 await page.addScriptTag({content:source});
 await page.waitForFunction(()=>window.AlmanionAccount&&document.getElementById('accountBtn'));
}
module.exports={root,site,sha,read,write,host,revision,sources,initial,now,topic,note,isolated,account,refresh,dashboardForHandout};
if(require.main===module)refresh();
