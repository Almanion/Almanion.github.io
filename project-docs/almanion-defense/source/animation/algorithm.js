/* A sandbox for questions. It reads the same fixed input and the same
   implementation as the talk, but owns its two local parameters and its SVG. */
const Algorithm=(()=>{
 const names=['Снова','Трудно','Хорошо','Легко'];
 const pad=x=>String(x).padStart(2,'0');
 function date(ms){
  const d=new Date(ms);
  return [pad(d.getUTCDate()),pad(d.getUTCMonth()+1),d.getUTCFullYear()].join('.')+' · '+pad(d.getUTCHours())+':'+pad(d.getUTCMinutes());
 }
 const weight=i=>'<msub><mi>w</mi><mn>'+i+'</mn></msub>';
 const formula=(math,description)=>'<div class="working"><math display="block" aria-label="'+description+'">'+math+'</math></div>';
 const heading=(label,headline)=>'<small class="algorithm-source">'+label+'</small><h3>'+headline+'</h3>';
 const update=()=>heading('FSRS‑6 · next_recall_stability()','Как меняется устойчивость после успешного ответа')+
  formula('<msup><mi>S</mi><mo>′</mo></msup><mo>=</mo><mi>S</mi><mo>(</mo><mn>1</mn><mo>+</mo><mi>K</mi><mo>·</mo><mi>H</mi><mo>·</mo><mi>E</mi><mo>)</mo>'+
   '<mspace width="1.25em"/><mi>K</mi><mo>=</mo><msup><mi>e</mi>'+weight(8)+'</msup><mo>(</mo><mn>11</mn><mo>−</mo><mi>D</mi><mo>)</mo><msup><mi>S</mi><mrow><mo>−</mo>'+weight(9)+'</mrow></msup><mo>(</mo><msup><mi>e</mi><mrow>'+weight(10)+'<mo>(</mo><mn>1</mn><mo>−</mo><mi>R</mi><mo>)</mo></mrow></msup><mo>−</mo><mn>1</mn><mo>)</mo>',
   'Новое S равно прежнему S, умноженному на сумму единицы и произведения K, H и E')+
  '<p>Для «Хорошо» оба множителя H и E равны 1. При S = 10, D = 5 и R = 0,9 библиотека получает K ≈ '+fmt(GOOD.stability/INITIAL.stability-1,4)+'.</p>'+
  '<p class="algorithm-conclusion">10 × (1 + '+fmt(GOOD.stability/INITIAL.stability-1,4)+') ≈ '+fmt(GOOD.stability)+' дня</p>'+
  '<p>Для «Трудно» H принимает значение w₁₅. Для «Легко» E принимает значение w₁₆. Остальные множители H и E равны 1. Коэффициенты w заданы в библиотеке FSRS‑6. У «Снова» отдельная формула.</p>';
 function outcomes(){
  return heading('Review · 12 октября 2026 года, 04:00 UTC','Что было бы при другой оценке?')+
   '<p>Все четыре расчёта начинаются с одной и той же карточки. Она прошла пять повторений без ошибок. Прошло 10 дней, S = 10 дней, D = 5 и R = 90%.</p>'+
   '<div class="results-scroll"><table><thead><tr><th>Оценка</th><th>S′ в днях</th><th>D′</th><th>Интервал</th><th>Следующий показ, UTC</th></tr></thead><tbody>'+
    OUTCOMES.map((o,i)=>'<tr'+(i===2?' class="chosen"':'')+'><th scope="row">'+names[i]+'</th><td>'+fmt(o.stability,8)+'</td><td>'+fmt(o.difficulty,8)+'</td><td>'+span(o)+'</td><td>'+date(o.due)+'</td></tr>').join('')+
   '</tbody></table></div><p>«Снова» запускает переобучение. Almanion также запрашивает два подтверждения после «Снова» и одно после «Трудно». Они могут появиться раньше очередного расчётного срока.</p>';
 }
 function span(o){
  if(o.scheduledDays===0)return Math.round((o.due-NOW)/60000)+' мин';
  const n=o.scheduledDays;
  return n+' '+(n%100>=11&&n%100<=14?'дней':n%10===1?'день':n%10>=2&&n%10<=4?'дня':'дней');
 }
 function priority(){
  const score=window.__kcFSRS.recommendationScore({...INITIAL},NOW);
  return heading('Almanion · recommendationScore()','Какая из карточек нужна сейчас?')+
   '<p>Для обычных изученных карточек, срок которых уже наступил, выше поднимается карточка с большим приоритетом P.</p>'+
   formula('<mi>P</mi><mo>=</mo><mn>8</mn><mrow><mo>(</mo><mn>1</mn><mo>−</mo><mi>R</mi><mo>)</mo></mrow><mo>+</mo><mi>min</mi><mo>(</mo><mn>4</mn><mo>,</mo><mfrac><mi>L</mi><mrow><mi>max</mi><mo>(</mo><mn>0,25</mn><mo>;</mo><mi>S</mi><mo>)</mo></mrow></mfrac><mo>)</mo><mo>+</mo><mn>0,08</mn><mi>D</mi><mo>+</mo><mfrac><mrow><mn>2</mn><mi>ℓ</mi></mrow><mrow><mi>max</mi><mo>(</mo><mn>1</mn><mo>;</mo><mi>n</mi><mo>)</mo></mrow></mfrac>',
    'Приоритет зависит от вероятности забыть, просрочки, трудности и доли забываний')+
   '<p>L — просрочка в днях, ℓ — число забываний, n — число повторений. У «Термостата» нет просрочки и забываний. Остаются два слагаемых.</p>'+
   '<p class="algorithm-conclusion">8 × (1 − 0,9) + 0,08 × 5 = '+fmt(score,1)+'</p>'+
   '<p>Обучение, переобучение и подтверждения имеют свои правила. После отбора Almanion чередует до трёх повторений с одной новой карточкой, пока есть оба вида.</p>';
 }
 function origin(){
  return heading('ts-fsrs 5.4.2 · Open Spaced Repetition','Где проходит граница между сайтом и библиотекой?')+
   '<div class="algorithm-parts"><section><h4>Код Almanion</h4><p>Извлекает карточку из конспекта, показывает ответ, получает самооценку и вызывает планировщик. Затем обновляет очередь и сохраняет прогресс.</p></section>'+
   '<section><h4>Библиотека FSRS‑6</h4><p>По состоянию, оценке и времени пересчитывает S и D и назначает срок. Для Review берёт полные дни. На графике кривая непрерывная.</p></section></div>'+
   '<div class="algorithm-branch"><b>Основной пример</b><span>R = (1 + b · t / S)<sup>−a</sup> при a = 0,1542 и b ≈ 0,98034649. Цель в Almanion равна 90%.</span></div>'+
   '<div class="algorithm-branch"><b>Резервная ветка</b><span>В knowledge-check.js есть расчёт с DECAY = −0,5 и FACTOR = 19/81. При доступном планировщике он не участвует в этом примере Review.</span></div>';
 }
 function lab(){
  return '<div class="lab"><div class="lab-figure">'+heading('Модель FSRS‑6 · без изменения занятия','Когда кривая пересечёт цель?')+
   '<svg id="lab-plot" viewBox="0 0 720 380" role="img"></svg></div>'+
   '<section class="lab-controls"><label for="lab-s">Устойчивость S <output id="lab-s-value"></output></label><input id="lab-s" type="range" min="2" max="40" step="0.01" value="10">'+
   '<label for="lab-r">Целевой уровень r <output id="lab-r-value"></output></label><input id="lab-r" type="range" min="80" max="97" step="1" value="90">'+
   '<div class="lab-result" aria-live="polite"><small>Идеальный интервал</small><strong id="lab-out"></strong><p id="lab-reason"></p></div>'+
   '<div class="lab-buttons"><button id="lab-good">После «Хорошо»</button><button id="lab-reset">Сбросить</button></div></section></div>';
 }
 function mountLab(){
  const slider=$('lab-s'),level=$('lab-r'),svg=$('lab-plot');let stability=INITIAL.stability;
  function paint(){
   const s=stability,r=Number(level.value)/100,ideal=s/B*(Math.pow(r,-1/A)-1);
   // Keep the 0–40 axis fixed for the talk. Extend it continuously only
   // if the selected intersection would leave the plot.
   const days=Math.max(40,1.15*ideal),stride=days<54?5:days<100?10:20;
   const x=d=>65+620*d/days,y=v=>311-270*(v-.65)/.35;
   const yr=y(r),xi=x(ideal);
   const plot=(s,cl)=>'<path d="'+Array.from({length:451},(_,i)=>{
    const t=i/450*days;
    return (i?'L':'M')+x(t).toFixed(3)+' '+y(R(t,s)).toFixed(3);
   }).join('')+'" class="'+cl+'"/>';
   const line=(x,y,x2,y2,extra='')=>'<path d="M'+x+' '+y+' L'+x2+' '+y2+'" class="grid '+extra+'"/>';
   const label=(x,y,text,align='middle',c='')=>'<text x="'+x+'" y="'+y+'" text-anchor="'+align+'" class="'+c+'">'+text+'</text>';
   let drawing='<defs><clipPath id="lab-bounds"><rect x="64" y="35" width="623" height="277"/></clipPath></defs>';
   drawing+=label(65,21,'Вероятность вспомнить, %','start')+label(375,374,'Дни после повторения');
   for(let v=65;v<=100;v+=5)drawing+=line(65,y(v/100),685,y(v/100))+label(53,y(v/100)+6,v,'end');
   for(let d=0;d<=days;d+=stride)drawing+=line(x(d),311,x(d),317)+label(x(d),339,d);
   drawing+='<g clip-path="url(#lab-bounds)">'+line(65,yr,xi,yr,'guide')+line(xi,yr,xi,311,'guide')+plot(s,'current')+'</g>'+
    '<circle cx="'+xi+'" cy="'+yr+'" r="13" fill="#87caff25"/><circle data-mark cx="'+xi+'" cy="'+yr+'" r="6.4" fill="#effaff" stroke="#8ac5fa" stroke-width="2"/>'+
    label(xi+(xi>560?-14:15),yr-14,level.value+'%',xi>560?'end':'start','mark');
   svg.innerHTML=drawing;
   const precise=v=>v.toLocaleString('ru-RU',{maximumFractionDigits:2});
   const dur=precise(ideal);
   const value=precise(s)+' дн.';
   $('lab-s-value').textContent=value;$('lab-r-value').textContent=level.value+'%';
   slider.setAttribute('aria-valuetext',value);level.setAttribute('aria-valuetext',level.value+'%');
   $('lab-out').textContent=dur+' дн.';svg.setAttribute('aria-label','Цель '+level.value+'% достигается через '+dur+' дн.');
   $('lab-reason').textContent=(r===.9?'При 90% интервал равен S.':r>.9?'Цель выше 90%. Повторить нужно раньше.':'Цель ниже 90%. Можно повторить позже.')+' Показан расчёт до округления и корректировок расписания.';
   svg.dataset.stability=s;svg.dataset.target=r;svg.dataset.interval=ideal;svg.dataset.days=days;
  }
  slider.oninput=()=>{stability=Number(slider.value);paint()};level.oninput=paint;
  $('lab-reset').onclick=()=>{stability=INITIAL.stability;slider.value=stability;level.value=90;paint()};
  $('lab-good').onclick=()=>{stability=GOOD.stability;slider.value=stability;level.value=90;paint()};
  paint();
 }
 function open(tab=0){
  const body=$('detail-body');
  body.innerHTML=[update,outcomes,priority,origin,lab][tab]();body.scrollTop=0;
  for(const n of $('detail-tabs').children)n.setAttribute('aria-pressed',String(Number(n.dataset.tab)===tab));
  if(!$('details').open)$('details').showModal();
  if(tab===4)mountLab();
  if(!reduced)body.animate([{opacity:.45,translate:'0 7px'},{opacity:1,translate:'0 0'}],{duration:245,easing:'ease-out'});
 }
 return{open};
})();
function detail(tab=0){Algorithm.open(tab)}
