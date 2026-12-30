/* Stable scene IDs keep the verified FSRS scenes intact; route order is explicit.
   Account forms are captured from real account.js. The defense never runs Auth. */
const SCENE_ORDER=[0,33,1,2,3,4,5,6,7,8,9,10,11,30,31,32,12,13,14,...LEARNING_ORDER,NEBULA_RETURN,28,29,34];
const sceneIndex=s=>SCENE_ORDER.indexOf(s),adjacentScene=(s,delta)=>SCENE_ORDER[Math.max(0,Math.min(SCENE_ORDER.length-1,sceneIndex(s)+delta))];
const isAccountScene=s=>s>=30&&s<=32;
const AccountScene=(()=>{
 const email=ACCOUNT_EXAMPLE.email,password='DemoOnly42',initialButtons=new Map();
 // Project one desktop layout through a moving crop. Reflowing a narrower
 // iframe first exposed the bottom and right edges during the zoom.
 const width=1440,height=810,readerPose={x:168,y:57,w:1584,h:932,z:1.1,tx:0,ty:0,panel:0};
 const accountPose={x:74,y:84,w:950,h:890,z:1.22,tx:0,ty:0,panel:0};
 accountPose.tx=(accountPose.w-width*accountPose.z)/2;
 accountPose.ty=(accountPose.h-42-height*accountPose.z)/2;
 const easeRange=(p,start,span)=>OpeningGuidance.smooth(Math.min(1,Math.max(0,(p-start)/span)));
 function init(){
  const pane=document.createElement('aside');pane.id='account-story';pane.setAttribute('aria-label','Пояснение регистрации и синхронизации');$('stage').appendChild(pane);
  const label=document.createElement('div');label.id='account-site-label';label.textContent='';$('stage').appendChild(label);
  for(const f of Object.values(frames)){
   const d=f.contentDocument,b=d.getElementById('accountBtn');initialButtons.set(d,f===frames.home?b.outerHTML:ACCOUNT_EXAMPLE.guest);
   let ov=d.getElementById('accountOverlay');if(!ov){ov=d.createElement('div');ov.id='accountOverlay';ov.className='auth-overlay hidden';d.body.appendChild(ov)}
  }
 }
 function signed(s){return s===32||(s>=12&&s<=29)||LEARNING_ORDER.includes(s)||s===NEBULA_RETURN}
 function reset(s){
  for(const f of Object.values(frames)){
   const d=f.contentDocument,btn=d.getElementById('accountBtn');btn.outerHTML=initialButtons.get(d);
   if(signed(s)){
    d.getElementById('accountBtn').outerHTML=ACCOUNT_EXAMPLE.avatar;
    if(f===frames.home)d.getElementById('accountBtn').classList.add('home-account-btn');
   }
   const ov=d.getElementById('accountOverlay');ov.innerHTML='';ov.hidden=true;ov.classList.add('hidden');ov.setAttribute('aria-hidden','true');
  }
  $('account-story').style.visibility=isAccountScene(s)?'visible':'hidden';$('account-story').style.opacity=isAccountScene(s)?'1':'0';$('account-story').style.transform='';
  $('account-site-label').style.visibility='hidden';
  if(isAccountScene(s)){form(s===30?'login':s===31?'register':'success');if(s===31)fill();story(s)}else $('account-story').replaceChildren();
 }
 function form(mode){const ov=find('#accountOverlay');ov.innerHTML=ACCOUNT_EXAMPLE[mode];ov.hidden=false;ov.classList.remove('hidden');ov.setAttribute('aria-hidden','false');}
 function fill(){find('#accEmail').value=email;find('#accPass').value=password;find('#accPassConfirm').value=password;}
 function network(){return `<svg id="account-network" viewBox="0 0 740 265" role="img" aria-label="Компьютер, личный аккаунт, другое устройство"><path class="network-line" d="M153 104C225 104 259 95 322 95M418 95C483 95 511 104 583 104"/><g data-node="computer"><rect class="network-surface" x="41" y="61" width="112" height="80" rx="10"/><path d="M26 151h142M78 141v10m38-10v10" stroke="#7699bd" stroke-width="3"/><path d="M60 84h58M60 98h37M60 112h47" stroke="#709ccb" stroke-width="3"/><text x="98" y="190" text-anchor="middle">Компьютер</text></g><g data-node="account"><circle class="network-surface" cx="370" cy="95" r="48"/><circle cx="370" cy="82" r="12" fill="none" stroke="#c7e4ff" stroke-width="2"/><path d="M348 118v-7q0-13 22-13t22 13v7" fill="none" stroke="#c7e4ff" stroke-width="2"/><text x="370" y="190" text-anchor="middle">Один аккаунт</text></g><g data-node="phone"><rect class="network-surface" x="583" y="42" width="67" height="114" rx="13"/><path d="M604 52h25M609 144h17M595 76h35M595 92h27M595 108h33" stroke="#709ccb" stroke-width="2.5"/><text x="617" y="190" text-anchor="middle">Другое устройство</text></g><circle data-transfer class="network-point" cx="153" cy="104" r="4" opacity="0"/><text x="370" y="240" text-anchor="middle" style="font-size:17px;fill:#8da6c4">После входа в тот же аккаунт · при подключении к сети</text></svg>`}
 function story(s){
  const panel=$('account-story');panel.dataset.phase=s;
  const route='<div class="account-route">'+['Войти','Создать','Продолжить'].map((x,i)=>(i?'<i></i>':'')+(i===s-30?'<b>'+x+'</b>':'<span>'+x+'</span>')).join('')+'</div>';
  const benefit=(id,head,copy)=>'<div class="account-benefit"><span>'+id+'</span><div><strong>'+head+'</strong><p>'+copy+'</p></div></div>';
  const content=s===30?'<h2>Зачем нужен аккаунт?</h2><p class="account-lead">Читать конспекты можно сразу. Вход нужен, чтобы продолжить работу на другом устройстве.</p>'+
   benefit('01','Мои пометки','Вопросы и пояснения к отдельным блокам')+
   benefit('02','Мои повторения','Оценки, история и сроки для каждой карточки'):
   s===31?'<h2>Регистрация по почте</h2><p class="account-lead">Перед отправкой сайт проверяет, совпадают ли оба пароля.</p>'+
   benefit('01','Проверка в браузере','При ошибке можно сразу исправить второе поле.')+
   benefit('02','Firebase Authentication','Сервис создаёт аккаунт и возвращает идентификатор пользователя.'):
   '<h2>Одна история учёбы</h2><p class="account-lead">Синхронизация переносит мои пометки и прогресс между устройствами.</p>'+network()+
   benefit('→','Подтверждение почты','Можно открыть профиль сейчас или сделать это позже.');
  panel.innerHTML='<div class="account-eyebrow">ЛИЧНЫЙ АККАУНТ · УЧЕБНЫЙ ПРИМЕР</div>'+route+content;
 }
 async function arrange(animate){
  const f=frames.physics;
  f.style.width=width+'px';f.style.height=height+'px';$('camera').style.width=f.style.width;
  await movePose(accountPose,animate?720:0);
 }
 // A single RAF callback ties the paper, modal, explanation and pointer to
 // one crop, including a delayed first paint on a slow projector.
 async function travel(to,decorate){
  const origin={...pose},keys=Object.keys(to);
  function paint(t){
   const u=ease(t);
   for(const k of keys)pose[k]=origin[k]+(to[k]-origin[k])*u;
   if(t===1)Object.assign(pose,to);
   Cosmos.cameraMove(origin,to,u);drawPose();decorate(t);
  }
  paint(0);await tween(880,paint,true);
 }
 async function park(s){const r=box('#accountOverlay .auth-modal');await OpeningGuidance.glide({x:r.x+r.w+36,y:s===31?box('#accSubmit').y+20:r.y+Math.min(110,r.h*.36)},360,-18);}
 async function explain(s){const pane=$('account-story');await tween(120,t=>{pane.style.opacity=1-t;pane.style.transform=`translateY(${-8*t}px)`});story(s);await tween(300,t=>{pane.style.opacity=t;pane.style.transform=`translateY(${14*(1-t)}px)`});pane.style.transform='';}
 async function enter(target,forward){
  if(reduced||!forward){
   if(!reduced&&!isAccountScene(step)){await direct(target);const pane=$('account-story');await tween(300,t=>{pane.style.opacity=t});return;}
   if(!reduced){const panel=find('#accountOverlay .auth-modal');await tween(135,t=>panel.style.opacity=1-t)}
   await direct(target);
   if(!reduced){const panel=find('#accountOverlay .auth-modal');await tween(185,t=>panel.style.opacity=t);panel.style.opacity=''}
   return;
  }
  if(target===30){
   await prepareTarget('#accountBtn');await OpeningGuidance.press('#accountBtn');
   step=30;resetUI(30);mathState(30);const pane=$('account-story');pane.style.opacity=0;
   const overlay=find('#accountOverlay'),modal=find('#accountOverlay .auth-modal'),from={...cursor};
   const dest=OpeningGuidance.screen(modal.getBoundingClientRect(),accountPose);
   const landing={x:dest.x+dest.w+36,y:dest.y+Math.min(110,dest.h*.36)};
   const flight=t=>{
    const form=easeRange(t,.14,.67),text=easeRange(t,.695,.305);
    overlay.style.opacity=easeRange(t,0,.37);
    modal.style.opacity=form;modal.style.transform=`translateY(${23*(1-form)}px) scale(${.946+.054*form})`;
    pane.style.opacity=text;pane.style.transform=`translateX(${27*(1-text)}px)`;
    Object.assign(cursor,OpeningGuidance.path(from,landing,t,-49));paintCursor();
   };
   await travel(accountPose,flight);
   overlay.style.opacity='';modal.style.cssText='';pane.style.cssText='visibility:visible;opacity:1';
  }else if(target===31){
   await OpeningGuidance.press('#accToggle');const old=find('#accountOverlay .auth-modal'),r=old.getBoundingClientRect();
   form('register');const modal=find('#accountOverlay .auth-modal'),next=modal.getBoundingClientRect();
   const a=modal.animate([{opacity:.35,transform:`translateY(${r.y-next.y}px) scaleY(${r.height/next.height})`},{opacity:1,transform:'none'}],{duration:420,easing:'cubic-bezier(.22,.7,.2,1)'});await Promise.all([a.finished,explain(31)]);
   const fields=[['#accEmail',email],['#accPass',password],['#accPassConfirm',password]];
   for(const [selector,value] of fields){await OpeningGuidance.press(selector,OpeningGuidance.hit(selector),null,240);for(const c of value){find(selector).value+=c;await wait(selector==='#accEmail'?22:14)}}
   step=31;await park(31);
  }else{
   await OpeningGuidance.press('#accSubmit');const modal=find('#accountOverlay .auth-modal');
   await tween(260,t=>{modal.style.opacity=1-t;modal.style.transform=`scale(${1-.04*t})`});hide('accountOverlay',true);
   form('success');step=32;
   find('#accountBtn').outerHTML=ACCOUNT_EXAMPLE.avatar;
   const menu=find('#accountOverlay .auth-modal');
   await Promise.all([explain(32),tween(420,t=>{menu.style.opacity=t;menu.style.transform=`translateY(${15*(1-t)}px)`})]);
   menu.style.cssText='';await park(32);
   const dot=$('account-network').querySelector('[data-transfer]');
   await tween(1000,t=>{const q=OpeningGuidance.smooth(t),x=153+430*q;dot.setAttribute('cx',x);dot.setAttribute('cy',104-9*Math.sin(Math.PI*q));dot.setAttribute('opacity',Math.sin(Math.PI*t));},true);dot.setAttribute('opacity','0');
  }
  // Normalize input values, attributes, highlights and empty inline styles.
  await direct(target);
 }
 async function leave(){
  const overlay=find('#accountOverlay'),pane=$('account-story'),modal=overlay.querySelector('.auth-modal');
  if(!reduced){
   if(find('#registrationLater'))await OpeningGuidance.press('#registrationLater');
   else if(find('#accClose'))await OpeningGuidance.press('#accClose');
  }
  const from={...cursor},to={x:readerPose.x+390,y:readerPose.y+322};
  await travel(readerPose,t=>{
   const exit=easeRange(t,0,.30),slide=easeRange(t,0,.44);
   pane.style.opacity=1-exit;pane.style.transform=`translateX(${24*exit}px)`;
   if(modal){modal.style.opacity=1-slide;modal.style.transform=`translateY(${12*slide}px) scale(${1-.052*slide})`}
   overlay.style.opacity=1-easeRange(t,.31,.63);
   Object.assign(cursor,OpeningGuidance.path(from,to,t,-25));paintCursor();
  });
  hide('accountOverlay',true);overlay.style.opacity='';
  pane.style.visibility='hidden';pane.style.transform='';$('account-site-label').style.visibility='hidden';
 }
 return{init,reset,layout:arrange,park,enter,leave,signed,width,height};
})();
