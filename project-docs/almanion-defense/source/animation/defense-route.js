/* Keep full scene IDs stable. Presenter mode groups ordinary interface gestures,
   while additional derivations remain accessible from the complete outline. */
const DefenseRoute=(()=>{
 const short=[0,33,1,2,3,4,5,6,8,10,30,32,13,15,16,17,18,19,20,21,22,23,24,25,26,27,41,28,29,34];
 const all=SCENE_ORDER, index=s=>all.indexOf(s);
 const modes={short,full:all};
 const group=new Map([
  ['6/8',[7]],['8/10',[9]],['10/30',[11]],['30/32',[31]],['32/13',[12]],
  ['13/15',[14]],['17/18',[35]],['41/28',[NEBULA_RETURN]]
 ]);
 const docs={
  8:'Сменить тему в настройках',10:'Вернуться к недавним страницам',30:'Открыть физику и войти',32:'Создать аккаунт',
  13:'Задать вопрос к определению',15:'Сохранить вопрос и перейти к «Учить»',18:'Открыть ответ и сравнить',
  24:'Выбрать «Хорошо»',25:'Как изменились S и D',27:'Сравнить со «Снова»',28:'Один конспект на двух экранах',29:'Что получилось'
 };
 let mode=new URLSearchParams(location.search).get('mode')==='full'?'full':'short';
 let running=false,speed=1,answerPass=false;
 const order=()=>modes[mode];
 function nearby(s,dir){
  const list=order(),i=index(s);
  return dir>0?list.find(v=>index(v)>i)??34:list.slice().reverse().find(v=>index(v)<i)??0;
 }
 function entries(s){
  const list=order(),active=list.includes(s)?s:nearby(s,-1);
  return {list,active,at:list.indexOf(active),extended:active!==s};
 }
 function indicate(){
  const {list,at,extended}=entries(step),part=String(at).padStart(2,'0')+' / '+(list.length-1);
  $('status').textContent=part+(extended?' + ':' · ')+(mode==='short'&&docs[step]||titles[step]);
  $('progress').style.width=at/(list.length-1)*100+'%';
  $('stage').dataset.route=mode;
  for(const n of document.querySelectorAll('[data-route-mode]')){
   n.setAttribute('aria-pressed',String(n.dataset.routeMode===mode));n.disabled=running||busy;
  }
  $('controls-toggle').setAttribute('aria-label','Управление. '+$('status').textContent);
 }
 function outline(){
  const {list,active}=entries(step);
  $('toc-items').innerHTML=list.map((s,i)=>'<button data-step="'+s+'" '+(s===active?'aria-current="step" class="selected"':'')+'><span>'+String(i).padStart(2,'0')+'</span>'+(mode==='short'&&docs[s]||titles[s])+'</button>').join('');
  $('toc').dataset.route=mode;
 }
 function set(next){
  if(busy||running||!Object.hasOwn(modes,next))return false;
  mode=next;indicate();if($('toc').open)outline();
  if(NebulaJourney.owns(step))NebulaJourney.checkpoint(step);
  return true;
 }
 function plan(a,b){
  if(mode==='full'||a===b)return [b];
  const reverse=index(a)>index(b),key=reverse?b+'/'+a:a+'/'+b;
  if(reverse&&['30/32','32/13'].includes(key))return [b];
  const path=group.get(key)?.slice()||[];
  if(reverse)path.reverse();
  return [...path,b];
 }
 async function move(action){
  if(running||busy||performance.now()<gate)return false;
  const replay=action==='replay',jump=action==='home'||action==='end';
  const end=jump?(action==='home'?0:34):replay?step:nearby(step,action==='next'?1:-1);
  if(!replay&&end===step)return false;
  if(jump||reduced||end===0&&replay)return transition(end,{replay,instant:jump||reduced||end===0});
  const from=replay?nearby(end,-1):step,route=plan(from,end);
  if(route.length===1&&Math.abs(index(from)-index(end))<=1)return transition(end,{replay});
  running=true;busy=true;answerPass=route.includes(35)&&!order().includes(35);controls();
  try{
   if(replay)await direct(from);
   for(let i=0;i<route.length;i++){
    const s=route[i];
    speed=route.length>1&&![15,17,18,28,35,43].includes(s)?1.21:1;
    await transition(s,{chained:true});
    if(i<route.length-1&&s!==35)await wait([14,31].includes(s)?630:150);
   }
   return true;
  }finally{speed=1;answerPass=false;running=false;busy=false;gate=performance.now()+240;controls()}
 }
 return {order,move,set,outline,indicate,entries,nearby,plan,get mode(){return mode},get speed(){return speed},get active(){return running},get answerPass(){return answerPass}};
})();
