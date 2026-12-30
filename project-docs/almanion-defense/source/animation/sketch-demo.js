/* Mobile practice runs the release's original study-ink.js. Its only
   storage and preferences are per-modal Maps. Closing disposes of both. */
const SketchDemo=(()=>{
 let active,entry,d,storage,pens,source,turn=0,flight=0,listen,overlay;
 const attempt='defense/boltzmann';
 const name='kc_ink_v1:example:/physics-10.html';
 const store=()=>{const m=new Map();return{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
 const $=id=>document.getElementById(id);
 function release(leave=false){
  if(flight)cancelAnimationFrame(flight);
  flight=0;
  overlay?.remove();overlay=null;
  if(listen)d.removeEventListener('keydown',listen);listen=null;
  if(active)active.destroy(leave);active=null;
  if(leave){storage=pens=source=undefined;turn=0}
  $('demo-ink').hidden=true;$('demo-ink').onclick=null;
  $('example-next').disabled=false;
 }
 function create(){
  entry=d.getElementById('kcSketch');entry.hidden=false;
  active=source.mount(entry,attempt,'example');
  if(turn)active.answer();
 }
 function render(frame,part,move){
  release();
  d=frame.contentDocument;turn=part;
  if(!storage){
   storage=store();pens=new Map();
   const runtime={devicePixelRatio:Math.max(window.devicePixelRatio,1.5),AlmanionKCStorage:pens,
    addEventListener:(...args)=>window.addEventListener(...args),removeEventListener:(...args)=>window.removeEventListener(...args)};
   source=makeInk(runtime,d,storage,{pathname:'/physics-10.html'});
  }
  d.body.innerHTML=part?EXTRA_CASES.sketch.back:EXTRA_CASES.sketch.question;
  d.querySelectorAll('a,button,input').forEach(n=>{
   if(n.closest('#kcSketch,#kcGrades,#kcFront')||n.id==='kcReviewClose')return;
   n.tabIndex=-1;n.style.pointerEvents='none';
  });
  const control=$('demo-ink');control.hidden=!!part;
  function enable(){
   if(!entry||turn)return;
   const pending=flight||!entry.querySelector('[data-action=clear]')?.disabled;
   control.disabled=Boolean(pending);
   control.textContent=flight?'Пишу формулу…':pending?'Записано':'Написать пример';
  }
  create();enable();
  control.onclick=()=>handwriting(enable);
  d.getElementById('kcReviewClose').onclick=()=>$('examples').close();
  d.getElementById('kcFront').onclick=e=>{if(e.detail<=1)move(1)};
  const box=d.getElementById('kcGrades');
  box.onclick=e=>{
   const button=e.target.closest('button[data-g]');if(!button)return;
   const g=Number(button.dataset.g);
   // The next question is new. Project each grade from the same queue after
   // the thermostat's Good, without consuming the first question or the ink.
   const run=LearningMotion.trace.good.session,item=run.queue[0];
   const result=window.__kcFSRS.sessionTransition(run,item,g,NOW);
   const answer=window.__kcFSRS.fmtInterval(result.state.intervalDays);
   const grade=button.querySelector('.kc-grade-lbl').innerText;
   const extra=result.state.pendingConfirmations;
   $('example-meta').textContent='Отдельный расчёт · новая карточка';
   $('example-title').textContent='«'+grade+'» · '+answer;
   $('example-copy').textContent='Карточка «Постоянная Больцмана» новая. Планировщик применяет начальные шаги обучения.'+
    (extra?' После этой оценки нужно '+(extra===2?'два подтверждения.':'одно подтверждение.'):' Дополнительные подтверждения не нужны.')+
    ' Можно выбрать другую оценку из того же исходного состояния.';
   for(const node of box.querySelectorAll('button'))node.setAttribute('aria-pressed',String(node===button));
  };
  listen=e=>{
   if(e.key==='Escape'){e.preventDefault();$('examples').close();return}
   if(e.defaultPrevented||e.repeat||e.ctrlKey||e.altKey||e.metaKey)return;
   if(['ArrowRight','PageDown','ArrowLeft','PageUp'].includes(e.key)){
    e.preventDefault();if(e.key==='ArrowRight'||e.key==='PageDown')move(1);else if(part)move(-1);
   }
  };
  d.addEventListener('keydown',listen);
  const c=entry.querySelector('canvas');
  c.addEventListener('pointerup',enable);c.addEventListener('pointercancel',enable);
  entry.addEventListener('click',enable);
  // A collapsed drawing is available after revealing the model answer.
  if(part){
   const scroll=d.getElementById('kcContent');
   entry.querySelector('.kc-sketch-toggle').addEventListener('click',()=>{
    scroll.scrollTop=entry.querySelector('#kcSketchBody').hidden?0:scroll.scrollHeight;
   });
  }
 }
 // Trace an original handwritten ΔΘ = k ΔT on a transparent temporary sheet.
 // At the last sample the identical paths become ordinary editable ink.
 function handwriting(enable){
  if(!active||turn||flight||!entry.querySelector('[data-action=clear]').disabled)return;
  const toggle=entry.querySelector('.kc-sketch-toggle');
  if(toggle.getAttribute('aria-expanded')==='false')toggle.click();
  const canvas=entry.querySelector('canvas'),rect=canvas.getBoundingClientRect();
  const aspect=rect.height/rect.width;
  if(!aspect)return;
  const paths=[
   'M12 61 Q23 35 33 12 Q37 34 48 59 L13 61',
   'M83 11 C52 6 42 70 77 61 C100 56 105 13 83 11',
   'M68 35 Q77 34 87 34',
   'M117 30 L149 28','M117 45 L149 43',
   'M185 6 C181 30 178 47 176 61',
   'M203 26 L180 44 Q188 43 198 61',
   'M222 61 L243 11 C246 26 252 45 259 59 L222 61',
   'M267 14 Q286 10 313 11','M291 13 Q286 38 282 62'
  ];
  const history=JSON.parse(storage.getItem(name)||'null');
  const bounds=history?.bounds||{width:360,height:360*aspect};
  const ratio=Math.min(1,bounds.height/100),sample=[];
  for(const cmd of paths){
   const vector=document.createElementNS('http://www.w3.org/2000/svg','path');
   vector.setAttribute('d',cmd);
   const len=vector.getTotalLength(),points=[];
   for(let i=0;i<=Math.ceil(len);i++){
    const pt=vector.getPointAtLength(Math.min(i,len));
    points.push((pt.x-162)*ratio,(pt.y-34)*ratio);
   }
   sample.push({tool:'blue',width:2.55,points});
  }
  const done=()=>{
   flight=0;overlay?.remove();overlay=null;
   const prior=history?.history.slice(0,history.count)||[],strokes=[...prior,...sample];
   active.destroy(true);
   const fresh=d.createElement('div');fresh.id='kcSketch';entry.replaceWith(fresh);
   storage.setItem(name,JSON.stringify({attempt,count:strokes.length,history:strokes,bounds,view:{x:0,y:0,zoom:1}}));
   pens.set('kc_preferences_v3_ink','blue');create();watch();enable();
   $('example-next').disabled=false;
  };
  function watch(){
   const paper=entry.querySelector('canvas');
   paper.addEventListener('pointerup',enable);paper.addEventListener('pointercancel',enable);
   entry.addEventListener('click',enable);
  }
  if(reduced){done();return}
  const host=canvas.parentElement;
  overlay=d.createElement('canvas');overlay.width=canvas.width;overlay.height=canvas.height;
  Object.assign(overlay.style,{position:'absolute',inset:'0',width:'100%',height:'100%',touchAction:'none',cursor:'wait',zIndex:'3'});
  host.style.position='relative';host.append(overlay);
  const g=overlay.getContext('2d'),k=Math.min(overlay.width/bounds.width,overlay.height/bounds.height);
  g.setTransform(k,0,0,k,overlay.width*.5,overlay.height*.5);g.lineCap='round';g.lineJoin='round';
  g.strokeStyle=getComputedStyle(entry).getPropertyValue('--kc-ink-blue').trim()||'#9bc5ff';
  const sep=19,total=sample.reduce((s,n)=>s+n.points.length/2+sep,0);
  let start;
  function draw(t){
   start??=t;
   let left=Math.floor((t-start)/1775*total);
   if(left>=total){done();return}
   g.clearRect(-bounds.width,-bounds.height,bounds.width*2,bounds.height*2);
   for(const stroke of sample){
    const arr=stroke.points,end=Math.min(left,arr.length/2);
    if(end<1)break;
    g.lineWidth=stroke.width;g.beginPath();g.moveTo(arr[0],arr[1]);
    for(let i=1;i<end;i++)g.lineTo(arr[i*2],arr[i*2+1]);
    g.stroke();
    if(end<arr.length/2){g.beginPath();g.arc(arr[2*end-2],arr[2*end-1],3.3,0,7);g.fillStyle='#98d1ff';g.fill()}
    left-=end+sep;
   }
   flight=requestAnimationFrame(draw);
  }
  flight=requestAnimationFrame(draw);enable();$('example-next').disabled=true;
 }
 return {render,release,get writing(){return !!flight}};
})();
