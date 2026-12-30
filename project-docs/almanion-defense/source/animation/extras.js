/* A sandbox for questions after the talk. Only the extra window changes.
   The reader, queue, model time and cursor on the main stage are untouched. */
const Examples=(()=>{
 const byId=id=>document.getElementById(id);
 const modal=byId('examples'),view=byId('examples-view');
 const {chemistry,library,filters}=EXTRA_CASES;
 const names=['Фильтр блоков','Строки таблиц','Чтение без сети','Черновик'];
 const ns=filters.all.visible.length,n=filters.only.visible.length;
 const words=[
  [
   ['Как найти все определения?', 'В разделе 1.6 есть определения, замечания, эксперимент и выкладки. В меню «Все блоки» можно оставить только то, что хочется перечитать.', 'Физика · 10 класс','Оставить определения'],
   ['Видны только определения', 'Фильтр меняет вид страницы. Исходный конспект остаётся целым. Все типы блоков можно вернуть одной командой.', n+' определения из '+ns+' блоков','Вернуть все блоки']
  ],[
   ['У таблиц есть свой режим', 'В химии каждая строка таблицы может стать отдельной карточкой. В теме «Функциональные группы и классы соединений» их '+chemistry.n+'.', chemistry.all+' карточек в пяти темах','Начать занятие'],
   ['Что я помню об этом классе?', 'Вопрос взят из столбца с названием класса соединений. Попробуйте назвать его структурную группу и суффикс.', chemistry.name,'Показать ответ'],
   ['Ответ собран из той же строки', 'На обороте видны структура, название класса, префикс и суффикс. Ссылка «К строке в конспекте» возвращает к исходной записи.', 'Химия · 10 класс','Вернуться к выбору']
  ],[
   ['В дороге пропадает сеть', 'Заранее выберу «Читать без сети» и скачаю физику. Сайт сохранит на устройстве страницу, формулы, изображения и другие нужные файлы.', library.title,'Показать загруженную копию'],
   ['Копия готова к чтению', 'Сайт проверяет полученные файлы и только после этого отмечает предмет как доступный. Если обновление прервётся, останется предыдущая копия.',library.fileCount+' файлов в этой сборке','Показать без сети'],
   ['Интернет отключён', 'Кнопка «Читать» у физики по-прежнему доступна. Для остальных конспектов понадобится подключение, чтобы сначала скачать их.', 'Библиотека на устройстве','Открыть физику'],
   ['Формулы на месте', 'Это тот же раздел 1.6. Я могу перечитать вывод и проверить, как связаны давление, объём и температура газа, даже в дороге.', 'Физика · 10 класс · без сети','Вернуться к библиотеке']
  ],[
   ['Как связаны ΔΘ и ΔT?', 'После «Термостата» идёт постоянная Больцмана. На телефоне под вопросом есть черновик. Напишите соотношение мышью или пальцем. Можно показать готовую запись.', 'Физика · следующая карточка','Показать ответ'],
   ['Сравните с конспектом', 'Теперь можно сверить выражение с выводом, развернуть свой черновик и попробовать любую из четырёх оценок. Это отдельная копия занятия.', 'Физика · самопроверка','Новая попытка']
  ]
 ];
 let tab=0,part=0,frame,clock=0,prepared=false,ready;
 const frameStyle=`
  html,body{height:100%;margin:0;overflow:hidden!important;scrollbar-width:none;background:#10121c}
  #case-view{display:flex;align-items:center;justify-content:center;min-height:100%;padding:0!important}
  #case-view *,#case-view *:before,#case-view *:after{animation:none!important;transition:none!important;caret-color:transparent}
  #case-view :is([hidden],.hidden){display:none!important}
  #case-view .reader-tool-dialog[open]{margin:auto;opacity:1!important;transform:none!important;visibility:visible!important}
  #case-view #case-block{width:100%;align-self:stretch;overflow:hidden;padding:0 6px}
  #case-view #case-block .topic{display:block!important;opacity:1!important;margin:0;padding:16px}
  #case-view #case-block .topic-title{font-size:25px;line-height:1.26}
  #case-view #case-block .topic>.definition-box{margin-block:8px;padding-block:12px}
  #case-view #case-block.saved-section{padding:27px 14px 0}
  #case-view .saved-section .derivation-content{display:block!important;max-height:none;overflow:visible}
  #case-view .saved-section .topic .katex-display{margin:.75em 0}
  #case-view .saved-section .topic .derivation-content{padding:18px 22px}
  #case-view .offline-subject:nth-child(n+5){display:none}
  #case-view .offline-dialog .reader-tool-body{padding-block:15px}
  #case-view #case-block .note-filter{z-index:8}
  #case-view #case-block .note-filter-popover{max-height:605px!important;right:4px;left:auto}
  #case-view:not(.ink-demo) .kc-sketch-controls,#case-view:not(.ink-demo) #kcSketch{display:none!important}
  #case-view.ink-demo .kc-grade[aria-pressed=true]{outline:2px solid #9ed5ff;outline-offset:1px}
  #case-view.ink-demo .kc-ink-paper{cursor:crosshair}
  #case-view.ink-demo #kcBack:not([hidden])~#kcSketch .kc-ink-surface{min-height:188px}
  #case-view.ink-demo #kcBack .katex-display{margin:.48em auto}
  #case-view.ink-demo #kcBack br+br{display:none}
  #case-view.ink-demo .kc-content{scrollbar-width:none}
  #case-view.ink-demo .kc-card-context,#case-view.ink-demo .kc-head{pointer-events:none}
  #case-view.ink-demo #kcReviewClose{pointer-events:auto}
  #case-view .offline-dialog{width:min(95%,760px);max-height:94vh}
  #case-view .offline-dialog .reader-tool-body{overflow:hidden}
  #case-view .reader-tool-body::-webkit-scrollbar{display:none}
  #case-view .kc-select-scroll{scrollbar-width:none}
 `;
 function size(){
  if(!frame||!modal.open)return;
  const [w,h]=tab===0?[742,840]:tab===1?(part===0?[698,853]:[577,670]):tab===3?[656,834]:part===3?[725,628]:[732,652];
  const k=Math.min(view.clientWidth/w,view.clientHeight/h);
  Object.assign(frame.style,{width:w+'px',height:h+'px',transform:'translate(-50%,-50%) scale('+k+')'});
 }
 function create(){
  frame=document.createElement('iframe');frame.setAttribute('tabindex','-1');frame.title='Фрагмент интерфейса Almanion';// A sandbox without scripting hides <canvas> pixels in Chromium.
  // This trusted, local-only document is instead locked down by CSP below.
  return new Promise(r=>{
   frame.onload=async()=>{
    if(!frame.contentDocument?.getElementById('case-view'))return;
    await frame.contentDocument.fonts.ready;prepared=true;r();
   };
   view.append(frame);
   frame.srcdoc='<!doctype html><html lang="ru" data-exp="prism-dark" data-theme="dark" style="--note-scale:1"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; script-src &apos;none&apos;; style-src &apos;unsafe-inline&apos;; font-src data:; img-src data:; form-action &apos;none&apos;; base-uri &apos;none&apos;"><style>'+SITE.physics.css+frameStyle+'</style><body class="experimental exp-prism reader-page exp-reader-active exp-dark" id="case-view"></body></html>';
  });
 }
 function paint(){
  size();const d=frame.contentDocument;
  const writing=tab===3;
  d.body.classList.toggle('ink-demo',writing);
  frame.style.pointerEvents=writing?'auto':'none';frame.tabIndex=writing?0:-1;
  frame.title=writing?'Карточка с интерактивным черновиком':'Фрагмент интерфейса Almanion';
  modal.classList.toggle('ink-demo',writing);
  d.body.dataset.noteSubject=tab===1?'chemistry-10':'physics-10';
  d.body.classList.toggle('kc-dialog-open',tab===1||writing);
  const reading=tab===2&&part===3;
  if(writing)SketchDemo.render(frame,part,advance);
  else if(tab===0||reading){
   const item=frames.physics.contentDocument.getElementById(TOPIC),block=d.importNode(item,true);
   block.classList.add('exp-reader-current');block.removeAttribute('hidden');block.setAttribute('aria-hidden','false');
   const sel=reading?{visible:['mendeleev-clapeyron-derivation','state-equation-definition']}:part?filters.only:filters.all;
   block.querySelectorAll('button,.personal-note-btn,.copy-block-btn').forEach(n=>n.remove());
   for(const node of block.querySelectorAll('[data-kc-id]'))if(!sel.visible.includes(node.dataset.kcId))node.remove();
   if(reading){
    // Same excerpt as the main flight. Copy the original KaTeX nodes, including
    // their MathML and accessible descriptions, instead of typesetting it again.
    const text=block.querySelector('.derivation-content');
    const start=[...text.childNodes].find(n=>n.textContent.includes('После подстановки'));
    if(start)while(start.previousSibling)start.previousSibling.remove();
    d.body.innerHTML='<div id="case-block" class="saved-section"></div>';
   }else d.body.innerHTML='<div id="case-block">'+(part?filters.saved:filters.all).menu+'</div>';
   d.getElementById('case-block').append(block);
  }else if(tab===1){
   d.body.innerHTML=[chemistry.choice,chemistry.question,chemistry.back][part];
   const box=d.querySelector('.kc-select-scroll');
   if(box){void d.body.offsetHeight;const e=d.querySelector('.kc-deck.selected');if(e&&e.getBoundingClientRect().bottom>box.getBoundingClientRect().bottom)box.scrollTop+=e.getBoundingClientRect().bottom-box.getBoundingClientRect().bottom+12;}
  }else d.body.innerHTML=[library.before,library.ready,library.disconnected][part];
  d.documentElement.scrollTo(0,0);
  const el=tab===0||reading?d.getElementById('case-block'):tab===1||writing?d.querySelector('.kc-modal'):d.querySelector('dialog');
  if(el&&!reduced)el.animate([{opacity:.42,translate:'0 12px'},{opacity:1,translate:'0 0'}],{duration:280,easing:'cubic-bezier(.16,.76,.32,1)'});
 }
 async function select(t,p=0){
  if(tab===3&&t!==3)SketchDemo.release(true);
  const revision=++clock;tab=t;part=p;
  const [title,copy,meta,action]=words[t][p];
  byId('example-title').textContent=title;byId('example-copy').textContent=copy;
  byId('example-meta').textContent=meta;byId('example-next').textContent=action;
  byId('example-count').textContent=(p+1)+' / '+words[t].length;
  byId('example-prev').disabled=!p;
  for(const n of modal.querySelectorAll('[data-example]'))n.setAttribute('aria-pressed',String(+n.dataset.example===t));
  if(!ready)ready=create();await ready;
  if(revision!==clock||!modal.open)return;
  paint();
 }
 const advance=d=>{
  if(tab===3){
   if(SketchDemo.writing)return;
   if(part===1&&d===1)SketchDemo.release(true);
  }
  select(tab,(part+d+words[tab].length)%words[tab].length);
 };
 function init(){
  byId('examples-tabs').innerHTML=names.map((name,i)=>'<button data-example="'+i+'">'+name+'</button>').join('');
  byId('examples-tabs').onclick=e=>{if(e.target.dataset.example&&!SketchDemo.writing)select(+e.target.dataset.example)};
  byId('example-next').onclick=e=>{if(e.detail<=1)advance(1)};
  byId('example-prev').onclick=()=>advance(-1);
  byId('examples-open').onclick=()=>{
   if(busy||modal.open)return;
   modal.showModal();select(0);byId('example-next').focus({preventScroll:true});
  };
  modal.addEventListener('keydown',e=>{
   if(e.altKey||e.ctrlKey||e.metaKey||!['ArrowRight','ArrowLeft','PageUp','PageDown'].includes(e.key))return;
   e.preventDefault();if(e.repeat)return;
   const prev=['ArrowLeft','PageUp'].includes(e.key);
   if(!prev||part>0)advance(prev?-1:1);
  });
  modal.addEventListener('close',()=>{clock++;SketchDemo.release(true)});
  new ResizeObserver(()=>{if(prepared)size()}).observe(view);
 }
 return{init};
})();
