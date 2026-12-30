/* This file is embedded only in Пульт.html. The audience window is an
   ordinary document with its own event handling and animation clock. */
'use strict';
const by=id=>document.getElementById(id);
const pad=n=>String(n).padStart(2,'0'),stamp=t=>Math.floor(t/60)+':'+pad(Math.floor(t%60));
const short=ALL.filter(s=>!s.extra),route=()=>mode==='short'?short:ALL;
let mode='short',cue=ALL[0],linked=null,api=null,connecting=false,version=0,held=false,remoteBusy=false;
let lock=0,watch=0,modal=false,elapsed=0,started=null,linkedDoc,observe=null;
const clock=()=>Math.floor((elapsed+(started==null?0:performance.now()-started))/1000);
function timeUpdate(){
 const seconds=clock(),word=stamp(seconds);
 if(by('elapsed').textContent!==word)by('elapsed').textContent=word;
 by('timer').textContent=started!==null?'Пауза':seconds?'Продолжить':'Старт';
}
by('timer').onclick=()=>{
 if(started===null)started=performance.now();else{elapsed+=performance.now()-started;started=null}
 timeUpdate();
};
by('reset').onclick=()=>{elapsed=0;started=null;timeUpdate()};
function connection(kind,msg){
 document.body.dataset.link=kind;
 if(by('feedback').textContent!==msg)by('feedback').textContent=msg;
 by('launch').textContent=connecting?'Открываем…':api?'К показу ↗':'Открыть показ ↗';
 by('launch').disabled=connecting;
}
const unavailable=()=>!!(remoteBusy||connecting||modal||held);
const allowed=()=>!unavailable()&&performance.now()>=lock;
const next=dir=>dir>0?route().find(v=>v.full>cue.full):route().slice().reverse().find(v=>v.full<cue.full);
function buttons(){
 const busy=unavailable();
 by('prev').disabled=busy||!next(-1);
 by('next').disabled=busy||!next(1);
 by('again').disabled=busy||!api||cue.full===0;
 by('chapters').disabled=busy;
 const msg=connecting?'Запускается показ':modal?'В показе открыто меню':remoteBusy||held?'Идёт переход':'';
 if(by('state').textContent!==msg)by('state').textContent=msg;
}
function draw(){
 const list=route(),soon=next(1),off=mode==='short'&&cue.extra,idx=list.indexOf(off?next(-1):cue);
 by('route').textContent=mode==='full'?'Подробно':'Защита';
 by('index').textContent=pad(idx)+(off?' +':'')+' / '+(list.length-1);
 by('schedule').textContent=cue.extra?'Дополнительная остановка':'По плану в '+stamp(cue.time);
 by('current').textContent=cue.label;by('words').textContent=cue.body;
 by('direction').textContent=soon?'Дальше':'После выступления';
 by('nextTitle').textContent=soon?soon.label:'Вопросы комиссии';
 by('nextTime').textContent=soon&&!soon.extra?stamp(soon.time):'';
 by('meter').innerHTML=list.map((_,n)=>'<i class="'+(n===idx?'current':n<idx?'past':'')+'"></i>').join('');
 buttons();
}
function update(full,kind){
 const entry=ALL[full];
 if(!entry||!['short','full'].includes(kind))return;
 if(entry===cue&&kind===mode)return;
 cue=entry;mode=kind;draw();
 if(by('list').open)outline();
}
function detach(message){
 clearInterval(watch);if(observe)observe.disconnect();
 ++version;observe=linkedDoc=api=linked=null;
 connecting=modal=held=remoteBusy=false;
 connection('issue',message);buttons();
}
const closed='Показ закрыт. Реплика сохранена. Можно открыть новое окно или продолжить репетицию здесь.';
function refresh(){
 if(!linked)return;
 try{
  if(linked.closed)return detach(closed);
  if(linked.document!==linkedDoc)return detach('Окно показа изменилось. Нажми «Открыть показ», чтобы продолжить с этой реплики.');
  if(!api)return;
  if(api!==linked.DEMO||!linkedDoc.getElementById('stage'))return detach(closed);
  const old=remoteBusy,dialog=modal;
  modal=!!linkedDoc.querySelector('dialog[open]');
  remoteBusy=api.busy;
  if(!remoteBusy&&!held){update(api.index,api.mode);if(old)lock=performance.now()+240}
  if(dialog!==modal||old!==remoteBusy)buttons();
  if(remoteBusy&&by('list').open)by('list').close();
 }catch{detach('Показ больше не связан с пультом. Открой его заново.')}
}
function toggleAction(kind){
 if(kind==='home')return ALL[0];
 if(kind==='end')return ALL.at(-1);
 if(kind==='replay')return cue;
 return next(kind==='prev'?-1:1);
}
function intended(kind){
 if(!api||unavailable()||performance.now()<lock)return;
 const candidate=toggleAction(kind);
 // Native capture listeners may run microtasks before the stage receives
 // the key. Wait for the default action to accept or reject the request.
 const session=version;
 setTimeout(()=>{if(version===session&&candidate&&api?.busy)update(candidate.full,mode)},0);
}
async function send(action,entry=null){
 if(!allowed())return;
 const target=entry||toggleAction(action);
 if(!target||target===cue&&action!=='replay')return;
 if(!api){if(action!=='replay'){update(target.full,mode);lock=performance.now()+260}return}
 const gen=version;
 held=true;
 try{
  const result=entry?api.go(api.order[target.full],{instant:true}):api.move(action);
  if(api.busy)update(target.full,mode);
  buttons();await result;
 }catch{if(gen===version)detach('Окно показа недоступно. Открой его заново.')}
 finally{if(gen===version){held=false;lock=performance.now()+245;refresh();buttons()}}
}
function launch(){
 if(connecting)return;
 refresh();
 if(api){linked.focus();return}
 const popup=window.open('about:blank','_blank','popup,width=1200,height=675,resizable=yes');
 if(!popup){connection('issue','Браузер заблокировал новое окно. Разреши всплывающие окна для файла или открой Almanion.html отдельно.');return}
 const gen=++version;
 linked=popup;connecting=true;
 connection('pending','Открываю зрительское окно. На проекторе должны быть только анимация и курсор.');
 buttons();
 try{
  const doc=popup.document;doc.open();doc.write(PROJECTION);doc.close();linkedDoc=doc;
  const start=performance.now();
  function attach(){
   if(gen!==version)return;
   try{
    if(popup.closed)return detach(closed);
    if(!popup.DEMO){
     if(performance.now()-start>45000)return detach('Показ не успел открыться. Для обычного запуска используй Almanion.html.');
     setTimeout(attach,55);return;
    }
    api=popup.DEMO;
    if(api.order.length!==ALL.length)throw Error('Mismatched copy');
    api.setMode(mode);
    const ready=cue.full?api.go(api.order[cue.full],{instant:true}):Promise.resolve(true);
    ready.then(()=>{
     if(gen!==version)return;
     connecting=false;
     observe=new MutationObserver(refresh);
     observe.observe(doc.getElementById('stage'),{attributes:true,attributeFilter:['data-busy','data-route','data-step']});
     for(const dialog of doc.querySelectorAll('dialog'))observe.observe(dialog,{attributes:true,attributeFilter:['open']});
     // Let the reader start speaking as soon as the audience sees the action.
     // Keep the audience's normal keyboard, menu and double-click rules.
     doc.addEventListener('keydown',e=>{
      if(e.metaKey||e.altKey||e.ctrlKey||e.repeat||e.target.closest('dialog'))return;
      const a=actions[e.key];if(a)intended(a);
     },true);
     doc.addEventListener('click',e=>{
      if(e.detail>1||e.target.closest('dialog'))return;
      const btn=e.target.closest('button');
      if(['prev','next','replay'].includes(btn?.id))intended(btn.id);
      else if(!e.target.closest('button,a,nav')&&doc.getElementById('controls').dataset.open!=='true')intended('next');
     },true);
     watch=setInterval(refresh,350);
     connection('live','Показ открыт отдельно. Перенеси его на проектор и нажми там F11.');
     buttons();refresh();
    }).catch(()=>{if(gen===version)detach(closed)});
   }catch{if(gen===version)detach(closed)}
  }
  attach();
 }catch{detach('Браузер не открыл окно показа. Открой файл Almanion.html отдельно.')}
}
function outline(){
 const list=route();
 for(const button of document.querySelectorAll('[data-mode]'))button.setAttribute('aria-pressed',String(button.dataset.mode===mode));
 by('items').replaceChildren(...list.map((entry,i)=>{
  const button=document.createElement('button'),n=document.createElement('span');
  n.textContent=pad(i);button.append(n,document.createTextNode(entry.label));button.dataset.full=entry.full;
  if(entry===cue)button.setAttribute('aria-current','step');
  button.onclick=()=>{if(!allowed())return;by('list').close();send('jump',entry)};
  return button;
 }));
}
by('launch').onclick=launch;
by('chapters').onclick=()=>{if(!allowed())return;outline();by('list').showModal();by('items').querySelector('[aria-current]')?.scrollIntoView({block:'nearest'})};
by('questions').onclick=()=>by('answers').showModal();
by('guidance').onclick=()=>by('guide').showModal();
for(const button of document.querySelectorAll('[data-mode]')){
 button.onclick=()=>{
  const desired=button.dataset.mode;
  if(unavailable()||api&&!api.setMode(desired))return;
  update(cue.full,desired);
 };
}
for(const [id,action] of [['next','next'],['prev','prev'],['again','replay']]){
 by(id).onclick=e=>{if(e.detail<=1)send(action)};
}
const actions={' ':'next',ArrowRight:'next',PageDown:'next',ArrowLeft:'prev',PageUp:'prev',Home:'home',End:'end'};
document.addEventListener('keydown',e=>{
 if(e.ctrlKey||e.altKey||e.metaKey||e.target.closest('dialog'))return;
 const action=actions[e.key];if(!action)return;
 e.preventDefault();if(!e.repeat&&!document.querySelector('dialog[open]'))send(action);
});
window.addEventListener('focus',refresh);
setInterval(timeUpdate,250);timeUpdate();draw();
