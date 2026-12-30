'use strict';
const $=id=>document.getElementById(id), NOW=RELEASE.now,INITIAL={...RELEASE.initial};
const OUTCOMES=[1,2,3,4].map(g=>window.__kcFSRS.project({...INITIAL},g,NOW)),GOOD=OUTCOMES[2];
const A=.1542,B=FSRS.computeDecayFactor(A).factor,R=(t,s)=>Math.pow(1+B*t/s,-A),fmt=(v,d=2)=>v.toLocaleString('ru-RU',{maximumFractionDigits:d,minimumFractionDigits:d});
const TOPIC=RELEASE.topic,TOC=`a[href="#${TOPIC}"]`,SEARCH_TOPIC='pogreshnosti-izmereniy',SEARCH_QUERY='погрешности',FORMULA='#demo-final-formula';
const titles=['Almanion — Мои конспекты','Физика в 10 классе','Физика','Оглавление: раздел 1.6','Уравнение состояния','Поиск: погрешности','Открыть найденный раздел','Настройки','Тёмная тема','Вернуться к материалу','Три недавние страницы','Физика из быстрого доступа','Вернуться к термостату','Записать свой вопрос','Сохранить пометку','Обзор разделов «Учить»','Выбор материала','Из определения в карточку','Открыть ответ','Состояние изученной карточки','Формула забывания','От 0 до 5 дней','От 5 до 10 дней','Когда повторять','Самооценка: Хорошо','Новое состояние памяти','Новый отсчёт времени','Если ответ не вспомнился','На двух экранах','Итоги проекта'];
titles.push('Вход в аккаунт','Регистрация','Аккаунт создан');
titles.push('О проекте · от конспекта к повторению','У пульсара · завершение путешествия');
Object.entries(LEARNING_TITLES).forEach(([id,title])=>titles[id]=title);titles[NEBULA_RETURN]='Возвращение к трём туманностям';
let step=0,busy=true,reduced=matchMedia('(prefers-reduced-motion: reduce)').matches,scale=1,gate=0,currentPage='home',pose={x:168,y:57,w:1584,h:932,z:1.1,tx:0,ty:0,panel:0},cursor={x:1550,y:850};
const frames={},held=new Set(),actionLog=[],scrolled=new Set();
// Capturing scroll events records only containers that actually moved.
// Resetting a checkpoint no longer measures every node of both full notes.
function restoreScroll(){for(const n of scrolled){if(n.isConnected)n.scrollTo(0,0)}scrolled.clear();for(const f of Object.values(frames))f.contentWindow.scrollTo(0,0)}
function size(){scale=Math.min(innerWidth/1920,innerHeight/1080);$('stage').style.transform=`translate(-50%,-50%) scale(${scale})`;}
addEventListener('resize',size);size();
function ease(t){return t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2}
function tween(ms,fn,linear=false){
 if(reduced||ms<=0){fn(1);return Promise.resolve()}
 ms/=DefenseRoute.speed;
 // The timestamp for the first RAF may predate a costly layout in this
 // task. Count only time after the first visible frame. A temporarily busy
 // renderer cannot jump over the middle of a click or a short cursor glide.
 return new Promise((resolve,reject)=>{
  let last,elapsed=0,behind=0;
  function tick(now){
   if(last!==undefined){
    const dt=Math.max(0,now-last),limit=ms>1080?56:42;
    const advance=Math.min(limit,dt+Math.min(behind,dt*(ms>1900?.23:.12)));
    elapsed+=advance;
    // Repay dropped frames over several pictures. Never fast-forward
    // the whole segment after a background tab or a blocked compositor.
    behind=Math.min(ms>1900?282:128,Math.max(0,behind+dt-advance));
   }
   const t=Math.min(1,elapsed/ms);
   try{fn(linear?t:ease(t))}catch(e){reject(e);return}
   last=now;
   if(t<1)requestAnimationFrame(tick);else resolve();
  }
  requestAnimationFrame(tick);
 });
}
function wait(ms){return reduced?Promise.resolve():new Promise(r=>setTimeout(r,ms/DefenseRoute.speed))}
function drawPose(){Object.assign($('site').style,{left:pose.x+'px',top:pose.y+'px',width:pose.w+'px',height:pose.h+'px'});$('camera').style.transform=`translate(${pose.tx}px,${pose.ty}px) scale(${pose.z})`;$('panel').style.transform=`translateX(${(1-pose.panel)*-950}px)`;$('panel').style.opacity=pose.panel;}
async function movePose(to,ms=1000){if(Object.keys(to).every(k=>Math.abs(pose[k]-to[k])<.00001)){Object.assign(pose,to);drawPose();return}const from={...pose};await tween(ms,t=>{for(const k in to)pose[k]=from[k]+(to[k]-from[k])*t;Cosmos.cameraMove(from,to,t);drawPose()});Object.assign(pose,to);drawPose()}
function paintCursor(){Object.assign($('cursor').style,{left:cursor.x+'px',top:cursor.y+'px'})}
function doc(){return frames[currentPage].contentDocument}
function find(sel){return doc().querySelector(sel)}
function box(sel){const n=typeof sel==='string'?find(sel):sel;if(!n)return null;const r=n.getBoundingClientRect();return{x:pose.x+pose.tx+r.x*pose.z,y:pose.y+42+pose.ty+r.y*pose.z,w:r.width*pose.z,h:r.height*pose.z}}
async function moveCursor(sel,ms=520){const r=typeof sel==='string'?box(sel):sel;if(!r)return;const to={x:r.x+(r.w||0)*.58,y:r.y+(r.h||0)*.55},from={...cursor};if(Math.hypot(to.x-from.x,to.y-from.y)<.5){Object.assign(cursor,to);paintCursor();return}await tween(ms,t=>{cursor.x=from.x+(to.x-from.x)*t;cursor.y=from.y+(to.y-from.y)*t;Cosmos.steer(to.x-from.x,t);paintCursor()});Object.assign(cursor,to);paintCursor()}
function ensureVisible(sel){const n=find(sel);if(!n)return;let p=n.parentElement;while(p&&p!==doc().body){if(p.scrollHeight>p.clientHeight+10&&/auto|scroll/.test(doc().defaultView.getComputedStyle(p).overflowY)){const r=n.getBoundingClientRect(),pr=p.getBoundingClientRect();scrolled.add(p);if(r.top<pr.top||r.bottom>pr.bottom)p.scrollTop+=r.top-pr.top-p.clientHeight*.4;}p=p.parentElement;}}
function focus(sel){const r=box(sel);if(!r)return;Object.assign($('focus').style,{left:r.x-5+'px',top:r.y-5+'px',width:r.w+10+'px',height:r.h+10+'px',opacity:1})}
async function click(sel,action,duration=520){await moveCursor(sel,duration);actionLog.push({selector:sel,point:{...cursor},rect:box(sel),pose:{...pose}});focus(sel);Cosmos.press(cursor.x,cursor.y,reduced);await wait(180);action?.();await wait(70);$('focus').style.opacity=0;}
function hide(id,yes){const el=doc().getElementById(id);if(el){el.classList.toggle('hidden',yes);el.hidden=yes;el.setAttribute('aria-hidden',String(yes))}}
function page(name){currentPage=name;Object.entries(frames).forEach(([n,f])=>f.classList.toggle('active',n===name));$('address').textContent='almanion.github.io'+(name==='physics'?'/physics-10.html':'/');}
function theme(dark){
 for(const f of Object.values(frames)){
  const d=f.contentDocument;
  d.body.classList.toggle('exp-dark',dark);
  d.documentElement.dataset.theme=dark?'dark':'light';
  d.documentElement.dataset.exp=dark?'prism-dark':'prism-light';
  d.querySelectorAll('[data-exp-theme]').forEach(n=>{
   const on=n.dataset.expTheme===(dark?'dark':'light');
   n.setAttribute('aria-pressed',String(on));
  });
 }
}
function topic(temp=true){ReaderStates.topicState(typeof temp==='string'?temp:temp?TOPIC:ReaderStates.first)}
function grade(n){const d=frames.home.contentDocument;d.querySelector('.grade-tabs').dataset.activeGrade=String(n);d.querySelectorAll('[data-grade-panel]').forEach(e=>{const on=e.dataset.gradePanel===String(n);e.hidden=!on;e.classList.toggle('active',on)});d.querySelectorAll('.grade-tab').forEach(e=>{e.classList.toggle('active',e.dataset.grade===String(n));e.setAttribute('aria-selected',e.dataset.grade===String(n))})}
function reveal(on){
 const q=find('#kcQuestion');
 q.hidden=on;q.classList.toggle('is-revealed',on);
 hide('kcBack',!on);hide('kcGrades',!on);hide('kcGradeGuide',!on);hide('kcFront',on);
}
function resetUI(scene){
 let s=learningBase(scene);
 if(s===33)s=0;
 if(s===34)s=29;
 restoreScroll();page(pageForStep(scene));theme(s>=8);grade(10);
 topic(s>=6&&s<=9?SEARCH_TOPIC:s>=3&&s!==11&&!isAccountScene(s));
 readerCollapsed(s===4||s===15);
 ReaderStates.cardState(scene===41);
 for(const f of Object.values(frames)){
  const d=f.contentDocument;
  for(const id of ['settingsModal','kcSelectOverlay','kcReviewOverlay','searchResultsPanel','demo-note']){
   const n=d.getElementById(id);if(n){n.classList.add('hidden');n.hidden=true;n.setAttribute('aria-hidden','true')}
  }
  d.querySelectorAll('.demo-target').forEach(n=>n.classList.remove('demo-target'));
  d.defaultView.scrollTo(0,0);
 }
 if(s===7||s===8)hide('settingsModal',false);
 if(s===5){setSearchScope('page');hide('searchResultsPanel',false);find('#searchInput').value=SEARCH_QUERY}
 else if(find('#searchInput'))find('#searchInput').value=s>=6&&s<=9?SEARCH_QUERY:'';
 if(s>=6&&s<=9)SearchLanding.align(s);
 else SearchLanding.mark(frames.physics.contentDocument,false);
 if(s===16){LearningMotion.select('picked');hide('kcSelectOverlay',false);find('.kc-select-scroll').scrollTop=0}
 if(s>=17&&s<=27){hide('kcReviewOverlay',false);if(scene!==41)reveal(s>=18)}
 openingState(scene);
 $('focus').style.opacity=0;$('final').style.opacity=0;$('caption').replaceChildren();$('caption').hidden=true;
 ScreenAdaptation.state(scene);AccountScene.reset(scene);QuickAccess.reset(scene);PulsarScene.decorate(scene);
}
async function scrollToTarget(sel,ms=600,offset=130){const n=find(sel);if(!n)return;const win=doc().defaultView,from=win.scrollY,to=Math.max(0,from+n.getBoundingClientRect().top-offset);await tween(ms,t=>win.scrollTo(0,from+(to-from)*t))}
async function camera(sel,z=1.4,ms=800,vertical=.4){const n=find(sel);if(!n)return;z=Math.max(z,pose.w/(parseFloat(frames[currentPage].style.width)||1440),(pose.h-42)/(parseFloat(frames[currentPage].style.height)||810));const fw=parseFloat(frames[currentPage].style.width)||1440,fh=parseFloat(frames[currentPage].style.height)||810;const r=n.getBoundingClientRect();let tx=pose.w*.5-(r.x+r.width*.5)*z,ty=(pose.h-42)*vertical-(r.y+r.height*.5)*z;tx=Math.min(0,Math.max(pose.w-fw*z,tx));ty=Math.min(0,Math.max(pose.h-42-fh*z,ty));await movePose({z,tx,ty},ms)}
async function layout(s,animate=true){const expanded=s===18||s>=35&&s<=42;s=learningBase(s);if(s===33)s=0;if(s===34)s=29;if(s===29){
  $('camera').style.width='1440px';await movePose(QuickAccess.result,0);return;
 }if(QuickAccess.owns(s)){await QuickAccess.layout(s,animate);return}if(isAccountScene(s)){await AccountScene.layout(animate);return}const dur=animate?600:0;const oldReduced=reduced;if(!animate)reduced=true;const compact=s>=15&&s<=27,mobile=s===28;const fw=parseFloat(frames.physics.style.width)||1440,fh=parseFloat(frames.physics.style.height)||810;const dimensions=readerDimensions(s,expanded),resizeFrame=(fw===dimensions.w&&fh===dimensions.h)?Promise.resolve():tween(dur,t=>{frames.physics.style.width=(fw+(dimensions.w-fw)*t)+'px';frames.physics.style.height=(fh+(dimensions.h-fh)*t)+'px'});$('camera').style.width=dimensions.w+'px';await movePose(s===0?{x:830,y:240,w:1020,h:616,z:1020/1440,tx:0,ty:0,panel:0}:s===1?QuickAccess.recent:mobile?ScreenAdaptation.phone:compact?(s>=19||expanded?{x:62,y:195,w:700,h:670,panel:1}:{x:62,y:92,w:924,h:868,panel:1}):{x:168,y:57,w:1584,h:932,panel:0},dur);
 await resizeFrame;
 if(s===1||s===2||s===29){await movePose({z:1.1,tx:0,ty:0},dur)}
 else if(s===3){centreContents();await movePose({z:READER_ZOOM,tx:0,ty:0},dur);readingFocus(s)}
 else if(s===4){await scrollToTarget(FORMULA,animate?600:0,FORMULA_TOP);await movePose({z:1.65,tx:0,ty:0},dur);readingFocus(s)}
 else if(s===5){await movePose({z:READER_ZOOM,tx:0,ty:0},dur);await scrollToTarget(FORMULA,0,FORMULA_TOP)}
 else if(s===6||s===9){await movePose({z:1.1,tx:0,ty:0},dur)}
 else if(s===7||s===8){await camera('.settings-modal-content',1.06,dur,.48)}
 else if(s===15){await movePose({z:924/OVERVIEW_WIDTH,tx:0,ty:0},dur)}
 else if(s>=16&&s<=27){await movePose({z:pose.w/dimensions.w,tx:0,ty:0},dur)}
 ReaderStates.setupFor(s);reduced=oldReduced;
}
const anchors=['#gradeTab9','#gradeTab10','#gradePanel10 a[href="physics-10.html"]',TOC,FORMULA,'#searchInput','.search-result-item','#settingsButtonSidebar','[data-exp-theme="dark"]','#settingsDoneBtn','.sidebar-header a','#homeQuickGrid [data-quick-id="physics-10"]',TOC,ReaderStates.saved,'[data-note-save]','#knowledgeCheckBtn','#knowledgeCheckBtn','#kcStart','#kcFront','#kcFront','#kcFront','#kcFront','#kcFront','#kcFront','.kc-grade[data-g="3"]','.kc-grade[data-g="3"]','.kc-grade[data-g="3"]','.kc-grade[data-g="1"]','#'+TOPIC,'#homeQuickGrid'];
async function endCursor(s){if(s===6||s===9){await OpeningGuidance.glide(SearchLanding.park(),365,-20);return}if(s===7||s===8){const r=box('.settings-modal-content');const v=box('[data-exp-theme="dark"]');await OpeningGuidance.glide({x:r.x+r.w+41,y:v.y+v.h*.83},410,28);return}if(s===29){const a=box('#homeQuickGrid [data-quick-id="physics-10"]');Object.assign(cursor,{x:a.x+a.w*.84,y:a.y+a.h+20});paintCursor();return}if(s===28){Object.assign(cursor,{x:pose.x+pose.w-96,y:pose.y+527});paintCursor();return}if(s===15||s===NEBULA_RETURN){Object.assign(cursor,LearningMotion.overviewPoint());paintCursor();return}if(NebulaJourney.owns(s)){Object.assign(cursor,NebulaJourney.pointerAt(s));paintCursor();return;}if(s===34){Object.assign(cursor,{x:1230,y:535});paintCursor();return}if(IntroFlight.owns(s)){await IntroFlight.park(s);return}if(QuickAccess.owns(s)){await QuickAccess.park(s);return}if(isAccountScene(s)){await AccountScene.park(s);return}if(s>=1&&s<=5){await OpeningGuidance.park(s);return}}
function controls(){DefenseRoute.indicate();$('prev').disabled=step===0||busy;$('next').disabled=step===34||busy;$('replay').disabled=busy;$('motion').textContent=reduced?'Движение: выкл.':'Движение: вкл.';$('stage').dataset.step=step;$('stage').dataset.busy=busy;}
async function direct(s){const prevMotion=reduced;reduced=true;try{step=s;resetUI(s);mathState(s);await layout(s,false);await endCursor(s);linkScene(s);readingFocus(s);if(s===15||s===NEBULA_RETURN)focus(LEARN_CONTROL);PulsarScene.checkpoint(s,true);NebulaJourney.checkpoint(s);controls()}finally{reduced=prevMotion}}
function linkScene(s){
 $('connector').style.opacity='';
 if(NebulaJourney.owns(s))LearningMotion.mark(s);
}
async function prepareTarget(sel){ensureVisible(sel);let r=box(sel);if(r&&(r.x<pose.x||r.x+r.w>pose.x+pose.w||r.y<pose.y+42||r.y+r.h>pose.y+pose.h)){if(!find(sel).closest('.sidebar,.settings-modal,.auth-overlay,.home-quick-dialog'))await scrollToTarget(sel,450);await camera(sel,1.25,550,.43)}}
async function transition(target,{replay=false,instant=false,chained=false}={}){
 if(!chained&&(busy||performance.now()<gate))return false;if(!SCENE_ORDER.includes(target))return false;if(target===step&&!replay)return false;busy=true;controls();const before=step,oldReduced=reduced;if(instant)reduced=true;if(replay){await direct(adjacentScene(target,-1));}const forward=target===adjacentScene(step,1);Cosmos.begin(step,target,reduced);
 try{if(reduced||(!chained&&!replay&&Math.abs(sceneIndex(step)-sceneIndex(target))!==1)){await direct(target);return true}if((step===NEBULA_RETURN&&target===28)||(step===28&&target===NEBULA_RETURN)){await ScreenAdaptation.transition(target);return true}if((step===14&&target===15)||(step===15&&target===14)){await enterLearningOverview(target);return true}if(NebulaJourney.handles(step,target)){await NebulaJourney.transition(target);return true}if(step===34||target===34){await PulsarScene.transition(target);return true}if(IntroFlight.handles(step,target)){await IntroFlight.transition(target);return true}if(isAccountScene(target)){if(!reduced&&pageForStep(step)!==pageForStep(target))await navigationFlight(target);else await AccountScene.enter(target,forward);return true}if(isAccountScene(step))await AccountScene.leave();if(!reduced&&QuickAccess.handles(step,target)){await QuickAccess.transition(target);return true}if(forward&&target===2&&!reduced){await enterPhysics();return true}if(before===2&&target===1&&!reduced){await enterPhysics(true);return true}if(pageForStep(step)!==pageForStep(target)&&!reduced){await navigationFlight(target);return true}if(forward&&target===5&&!reduced){await openingSearch();return true}if(before>=2&&before<=6&&target>=2&&target<=6){await readingTransition(target,!forward);return true}if(before===8&&target===7&&!reduced){await click('[data-exp-theme="light"]');await animateDemoTheme(false)}if(forward){
 if([7,8,9].includes(target)){const sel=anchors[target];if(find(sel)){await prepareTarget(sel);await OpeningGuidance.press(sel)}}
 if(target===8)await animateDemoTheme(true);
 }


 step=target;resetUI(step);mathState(step);
 if(step===7&&forward){
  const n=find('.settings-modal-content');
  if(n)await n.animate([{opacity:0,transform:'translateY(14px) scale(.985)'},{opacity:1,transform:'none'}],{duration:380,easing:'cubic-bezier(.22,.7,.2,1)'}).finished;
 }
 await layout(step,true);

 mathState(step);linkScene(step);await endCursor(step);readingFocus(step);
 }finally{await Cosmos.settle();Cosmos.stop(step);reduced=oldReduced;PulsarScene.checkpoint(step,reduced);NebulaJourney.checkpoint(step);if(!chained){busy=false;gate=performance.now()+240}controls()}return true}
function toc(){
 if(busy||$('toc').open)return;
 DefenseRoute.outline();
 $('toc').showModal();
 const chosen=$('toc-items').querySelector('.selected');
 chosen.focus({preventScroll:true});chosen.scrollIntoView({block:'nearest'});
}
for(const action of ['next','prev','replay'])$(action).onclick=e=>{
 if(e.detail>1||busy||performance.now()<gate)return;
 showControls(false);
 $('controls-toggle').focus({preventScroll:true});
 DefenseRoute.move(action);
};
for(const button of document.querySelectorAll('[data-route-mode]'))button.onclick=()=>DefenseRoute.set(button.dataset.routeMode);
$('toc-open').onclick=toc;$('detail-open').onclick=()=>{if(!busy)detail()};$('motion').onclick=()=>{if(!busy){reduced=!reduced;PulsarScene.setMotion(reduced);controls()}};$('fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch(e){$('status').textContent='Для полного экрана нажмите F11'}};
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());$('toc-items').onclick=e=>{const b=e.target.closest('[data-step]');if(b){$('toc').close();showControls(false);$('controls-toggle').focus({preventScroll:true});gate=0;transition(+b.dataset.step,{instant:true})}};$('detail-tabs').onclick=e=>{if(e.target.dataset.tab)detail(+e.target.dataset.tab)};
function showControls(on){$('controls').dataset.open=String(on);$('controls-toggle').setAttribute('aria-expanded',String(on));}
$('controls-toggle').onclick=()=>showControls($('controls').dataset.open!=='true');
document.addEventListener('keydown',e=>{if(!e.target.closest('dialog')&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&(e.code==='KeyM'||e.key.toLowerCase()==='m')&&!e.repeat){e.preventDefault();showControls($('controls').dataset.open!=='true');return}if(e.key==='Escape'&&!e.target.closest('dialog')&&$('controls').dataset.open==='true'){showControls(false);$('controls-toggle').focus();return}if(e.target.closest('dialog')||e.ctrlKey||e.altKey||e.metaKey)return;const map={' ':'next',ArrowRight:'next',PageDown:'next',ArrowLeft:'prev',PageUp:'prev',Home:'home',End:'end'};if(!map[e.key])return;e.preventDefault();if(e.repeat||held.has(e.code))return;held.add(e.code);showControls(false);DefenseRoute.move(map[e.key])});addEventListener('keyup',e=>held.delete(e.code));addEventListener('blur',()=>held.clear());$('stage').onclick=e=>{if(e.target.closest('button,a,dialog,nav')||e.detail>1)return;if($('controls').dataset.open==='true'){showControls(false);return}DefenseRoute.move('next')};
async function init(){for(const name of ['home','physics']){const data=SITE[name],f=document.createElement('iframe');f.title=name==='home'?'Главная Almanion':'Конспект по физике';f.setAttribute('sandbox','allow-same-origin');frames[name]=f;const ready=new Promise(r=>f.onload=()=>{if(f.contentDocument.getElementById(name==='home'?'homeQuickGrid':'kcFront'))r()});$('camera').appendChild(f);f.srcdoc=`<!doctype html><html lang="ru" data-exp="prism-light" style="--note-scale:1"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${data.css}\n${READER_OVERRIDES}\nhtml{scroll-behavior:auto!important}#demo-offline#demo-offline,#demo-offline#demo-offline *,#demo-offline#demo-offline *::before,#demo-offline#demo-offline *::after{animation:none!important;transition:none!important;caret-color:transparent!important}[hidden]{display:none!important}.hidden{display:none!important}.fade-in{opacity:1!important;transform:none!important}body{overflow-x:hidden}</style><body id="demo-offline" class="${data.classes}" ${Object.entries(data.attributes||{}).map(([k,v])=>k+'="'+v+'"').join(' ')}>${data.body}</body></html>`;await ready;await f.contentDocument.fonts.ready;f.contentDocument.addEventListener('scroll',e=>{if(e.target.nodeType===1)scrolled.add(e.target)},true);if(name==='home')await HomeBackground.init(f);f.contentDocument.querySelectorAll('.subject-card').forEach(n=>n.style.setProperty('transition','none','important'));f.contentDocument.querySelectorAll('a').forEach(a=>a.removeAttribute('target'));if(name==='physics')ReaderStates.init(f.contentDocument);}
 Examples.init();AccountScene.init();QuickAccess.init();LearningMotion.init();await initNavigationCache();await ScreenAdaptation.init();await PulsarScene.init();await NebulaJourney.init();
 const was=reduced;reduced=true;await direct(0);reduced=was;busy=false;controls();$('loading').remove();window.DEMO={go:transition,move:DefenseRoute.move,setMode:DefenseRoute.set,get mode(){return DefenseRoute.mode},get stops(){return DefenseRoute.order().slice()},get stopIndex(){return DefenseRoute.entries(step).at},get step(){return step},get busy(){return busy},get pose(){return{...pose}},get cursor(){return{...cursor}},setReduced:v=>{reduced=v;PulsarScene.setMotion(v);controls()},box,frames,R,GOOD,INITIAL,OUTCOMES,titles,order:SCENE_ORDER.slice(),get index(){return sceneIndex(step)},detail,actionLog};}
init();
