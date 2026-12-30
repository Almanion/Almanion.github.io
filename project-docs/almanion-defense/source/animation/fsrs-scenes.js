/* Explanatory graphics, separate from the captured site. All numerical values
   use the pinned FSRS library and the fixed INITIAL / NOW in director.js. */
const forget='<math><mi>R</mi><mrow><mo>(</mo><mi>t</mi><mo>,</mo><mi>S</mi><mo>)</mo></mrow><mo>=</mo><msup><mrow><mo>(</mo><mn>1</mn><mo>+</mo><mi>b</mi><mfrac><mi>t</mi><mi>S</mi></mfrac><mo>)</mo></mrow><mrow><mo>−</mo><mi>a</mi></mrow></msup></math>';
const interval='<math><mi>I</mi><mrow><mo>(</mo><mi>r</mi><mo>,</mo><mi>S</mi><mo>)</mo></mrow><mo>=</mo><mfrac><mi>S</mi><mi>b</mi></mfrac><mo>(</mo><msup><mi>r</mi><mrow><mo>−</mo><mn>1</mn><mo>/</mo><mi>a</mi></mrow></msup><mo>−</mo><mn>1</mn><mo>)</mo></math>';
function graph(t,newer=false){
 const S=newer?GOOD.stability:INITIAL.stability,probability=R(t,S);
 const x=v=>76+884*v/40,y=r=>266-200*(r-.75)/.25;
 const node=$('graph'),key=String(newer);
 const curve=(s,style)=>{
  let d='';
  for(let n=0;n<=400;n++){const day=n/10;d+=(n?'L':'M')+x(day).toFixed(3)+','+y(R(day,s)).toFixed(3)}
  return `<path d="${d}" fill="none" class="${style}"/>`;
 };
 if(!node.firstChild||node.dataset.curve!==key){
  node.dataset.curve=key;
  const cross=x(S),level=y(.9);
  node.innerHTML=`<text x="76" y="23" class="axislabel">Расчётная вероятность вспомнить, %</text>
   ${[75,80,85,90,95,100].map(n=>`<line x1="76" x2="960" y1="${y(n/100)}" y2="${y(n/100)}"/><text x="60" y="${y(n/100)+7}" text-anchor="end">${n}</text>`).join('')}
   <path d="M76 58V266H960" fill="none" stroke="#90a9c5" stroke-width="1.5"/>
   ${[0,5,10,15,20,25,30,35,40].map(n=>`<path d="M${x(n)} 266v7" stroke="#9ab4d4"/><text x="${x(n)}" y="297" text-anchor="middle">${n}</text>`).join('')}
   <text x="518" y="337" text-anchor="middle" class="axislabel">Дни после ${newer?'нового ':''}повторения</text>
   ${newer?curve(INITIAL.stability,'past-curve'):''}
   ${curve(S,'future-curve')}
   <defs><clipPath id="curve-reveal"><rect x="73" y="0" width="0" height="347"/></clipPath></defs>
   <g clip-path="url(#curve-reveal)">${curve(S,'live-curve')}</g>
   <g data-guides><path d="M76 ${level}H${cross}V266" stroke="#a8d6ff" stroke-width="2.3" stroke-dasharray="7 6" fill="none"/>
   <text x="${cross+13}" y="${level+36}" class="cross-label">${newer?'S′ ≈ '+fmt(S):'t = S = 10'}</text></g>
   <circle data-halo r="16"/><circle data-point r="7" stroke-width="2.6"/><text data-label class="point-label"></text>`;
  $('curve-clock').innerHTML='<span data-quantity="t">t = <b></b></span><strong data-quantity="R"></strong>';
  node._parts={clip:node.querySelector('#curve-reveal rect'),point:node.querySelector('[data-point]'),halo:node.querySelector('[data-halo]'),guides:node.querySelector('[data-guides]'),label:node.querySelector('[data-label]'),time:$('curve-clock').querySelector('b'),recall:$('curve-clock').querySelector('strong')};
 }
 const v=node._parts,px=x(t),py=y(probability),exact=Math.abs(t-S)<1e-7;
 const percentage=(exact?'90':t===0?'100':fmt(100*probability))+'%';
 const days=v=>{
  if(!Number.isInteger(v))return 'дня';
  const k=v%10;
  if(v%100>=11&&v%100<=14)return 'дней';
  return k===1?'день':k>=2&&k<=4?'дня':'дней';
 };
 const units=days(t);
 const time=fmt(t,Number.isInteger(t)?0:2)+' '+units;
 v.clip.setAttribute('width',px-73);
 for(const item of [v.point,v.halo]){item.setAttribute('cx',px);item.setAttribute('cy',py)}
 v.guides.setAttribute('opacity',Cosmos.volume.smooth((t/S-.76)/.215));
 v.label.setAttribute('x',Math.min(854,px+19));v.label.setAttribute('y',py-11);v.label.textContent=percentage;
 v.time.textContent=time;v.recall.textContent='R = '+percentage;
 node.setAttribute('aria-label',`Прошло ${time}. Вероятность вспомнить ${percentage}. Устойчивость ${fmt(S,Number.isInteger(S)?0:2)} ${days(S)}.`);
}
function showExcerpt(key,append=false){
 const quote=FSRS_EXCERPTS[key],node=$('code');
 const escape=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
 node.dataset.excerpt=key;
 const label=document.createElement('span');label.className='code-source';label.textContent=`${quote.file} · ${quote.fn} · ${quote.startLine===quote.endLine?'строка':'строки'} ${quote.startLine}${quote.endLine===quote.startLine?'':'–'+quote.endLine}`;
 const code=document.createElement('code');code.innerHTML=escape(quote.code).replace(/\b(const|if|return|new)\b|\b\d+(?:\.\d+)?\b/g,(word,keyword)=>`<span class="code-${keyword?'keyword':'number'}">${word}</span>`);
 if(!append)node.replaceChildren();
 code.dataset.key=key;
 node.append(label,code);node.style.display='block';
}
function mathState(s){
 // In the short talk the intermediate stop is only a camera position.
 // Keep the new heading fixed until the real "Показать ответ" click.
 if(s===35&&DefenseRoute.answerPass){
  mathState(18);
  for(const id of ['scene-body','code','insight'])$(id).style.display='none';
  return;
 }
 if(s===NEBULA_RETURN)s=15;if(s>=35){mathState(learningBase(s));renderLearningDetails(s);return;}
 const wide=s===18||s>=19&&s<=27,panel=$('panel');panel.dataset.phase=s;panel.classList.toggle('model-wide',wide);$('connector').innerHTML='';
 const display=(id,on,kind='block')=>$(id).style.display=on?kind:'none';
 for(const id of ['source-block','formula','coeff','legend','params','graph','interval','code','alternative','scene-body','curve-clock','curve-key'])display(id,false);
 for(const id of ['graph','scene-body','code','interval','alternative','curve-clock','curve-key'])$(id).innerHTML='';delete $('code').dataset.excerpt;$('graph').setAttribute('aria-label','График вероятности вспоминания');display('insight',true);
 display('math-site-label',wide);$('math-site-label').textContent='';display('math-site-label',false);
 const heads={15:'Когда повторять?',16:'Выбрать, что повторять',17:'Из определения в карточку',18:'Сначала вспомнить, затем оценить',19:'У каждой карточки своя история',20:'Как оценить шанс вспомнить',21:'Пять дней после повторения',22:'Что означает S = 10 дней',23:'Когда назначить повторение',24:'Что происходит после «Хорошо»',25:'Что изменил уверенный ответ',26:'Новый ответ — новый отсчёт',27:'Если вспомнить не удалось'};
 $('panel-title').textContent=heads[s]||'';
 const contexts={15:'FSRS‑6 оценивает шанс вспомнить ответ.',16:'Раздел и тип блока определяют, какие карточки попадут в занятие.',17:'Из названия получается вопрос. Попробуйте дать определение по памяти.',18:'Ученик сравнивает свой ответ с определением и сам выбирает оценку.',19:'Карточку «Термостат» уже повторяли пять раз. Для расчёта нужны устойчивость памяти S, трудность карточки D и время t.',20:'Чем больше прошло времени t, тем ниже вероятность R. При большой устойчивости S она снижается медленнее.',21:'Со 2 по 7 октября устойчивость S остаётся равной 10 дням.',22:'К 12 октября прошло ровно десять дней. Точка дошла до уровня, при котором пора повторить карточку.',23:'В Almanion выбран целевой уровень 90%. Ищем время, когда кривая достигнет этого уровня.',24:'В планировщик поступают прежнее состояние, время ответа и оценка 3.',25:'FSRS‑6 пересчитывает S и D. Almanion записывает ответ в историю и обновляет очередь.',26:'С 12 октября отсчёт начинается заново.',27:'После «Снова» Almanion добавляет короткие подтверждения.'};
 $('context').textContent=contexts[s]||'';

 panel.insertBefore($('model-route'),$('panel-title'));
 $('model-owner').textContent='Almanion · декабрь 2026  /  FSRS‑6 · Open Spaced Repetition';
 $('formula').innerHTML=forget;display('formula',[15,20,21,22].includes(s));display('coeff',s===20);display('legend',s===20,'grid');
 $('legend').innerHTML='<span data-quantity="t"><b>t</b><strong>Время</strong>дни после повторения<em>t = 0</em></span>'+
  '<span data-quantity="S"><b>S</b><strong>Устойчивость</strong>время до уровня 90%<em>S = 10 дней</em></span>'+
  '<span data-quantity="R"><b>R</b><strong>Вероятность</strong>шанс вспомнить ответ<em><i class="initial-sample"></i>R = 100%</em></span>';
 for(const n of $('formula').querySelectorAll('mi'))if(['t','S','R'].includes(n.textContent))n.dataset.quantity=n.textContent;
 display('params',[19,25].includes(s),'flex');$('sv').textContent=fmt(s>=25?GOOD.stability:10);$('dv').textContent=fmt(s>=25?GOOD.difficulty:5);$('tv').textContent=s>=25?'0':'10';
 $('params').children[0].firstChild.textContent=s>=25?'Новое S, дни':'Устойчивость S, дни';$('params').children[1].firstChild.textContent=s>=25?'Новое D (шкала 1–10)':'Трудность D (1–10)';$('params').children[2].firstChild.textContent=s>=25?'Отсчёт t, дни':'Время t, дни';
 const bodies={
 15:'<div id="nebula-map" aria-label="Первые остановки: выбор материала, карточка, её история"><span>01 · Выбор материала</span><span>02 · Карточка</span><span>03 · Её история</span></div>',
 16:'<div class="selection-explainer"><small>ТЕМА</small><h3 data-pick-topic>1.6 · Температура и уравнение состояния</h3><small>ТИПЫ КАРТОЧЕК</small><h3 data-pick-kind>Определения</h3><strong data-pick-total>4 карточки</strong><p data-pick-tip>Три новые. «Термостат» пора повторить.</p></div>',
 17:'<div class="extraction"><div><span>Заголовок блока</span><b></b><em>→ вопрос</em></div><div><span>Текст определения</span><b class="hidden-answer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="4" y="10" width="16" height="12" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3M12 15v2.5"/></svg>Пока скрыт</b><em>→ ответ</em></div></div>',
 18:'<div class="rating-guide"><div><b>1 · Снова</b><span>Не вспомнил</span></div><div><b>2 · Трудно</b><span>Вспомнил с усилием</span></div><div><b>3 · Хорошо</b><span>Вспомнил уверенно</span></div><div><b>4 · Легко</b><span>Вспомнил без усилий</span></div></div>',
 19:'<div class="time-bridge"><div><small>ПОСЛЕДНИЙ ОТВЕТ</small><b>2 октября</b></div><span>10 дней →</span><div><small>ТЕКУЩИЙ ОТВЕТ</small><b>12 октября</b></div></div>',
 22:'<div class="model-equation"><math><mi>R</mi><mo>(</mo><mi>S</mi><mo>,</mo><mi>S</mi><mo>)</mo><mo>=</mo><mn>0,9</mn></math><span>S — время снижения вероятности вспоминания до 90%</span></div>',
 24:'<div class="input-row"><span>Состояние<b>S = 10 · D = 5</b></span><span>Время<b>12 октября</b></span><span>Оценка G<b>3 · Хорошо</b></span></div><div class="handoff"><span>Код Almanion</span><i>→</i><strong>FSRS‑6</strong><i>→</i><span>Новый срок</span></div><p class="body-note">Фрагмент реального вызова: <b>G</b> — выбранная оценка, <b>now</b> — время ответа.</p>',
 25:'<div class="change-labels"><span>S &nbsp;10 → '+fmt(GOOD.stability)+' дня</span><span>D &nbsp;5 → '+fmt(GOOD.difficulty)+'</span></div><p class="body-note">В истории теперь <b>'+LearningMotion.trace.good.state.reps+' повторений</b>. В очереди осталось <b>'+LearningMotion.trace.good.session.queue.length+' карточки</b>.</p>',
 26:'<div class="schedule-result"><strong>'+GOOD.scheduledDays+' <span>дня</span></strong><div><b>12 октября → 13 ноября</b><span>Назначенный срок в этом примере</span></div></div>',
 27:'<div class="confirmation-path"><div>'+LearningMotion.trace.retry.map(event=>'<b>'+event.state.pendingConfirmations+'</b>').join('<span>«Хорошо» →</span>')+'</div><p>«Хорошо» и «Легко» уменьшают счётчик. При коротком подтверждении S и D сохраняются.</p></div>'
 };
 if(bodies[s]){display('scene-body',true);$('scene-body').innerHTML=bodies[s]}
 if(s===17){
  const card=LearningMotion.review;
  $('scene-body').querySelector('.extraction b').textContent=card.term;
 }
 if([21,22,26].includes(s)){display('graph',true);display('curve-clock',true,'flex');graph(s===21?5:s===22?10:GOOD.stability,s===26);if(s===26){display('curve-key',true,'flex');$('curve-key').innerHTML='<span class="old">До ответа · S = 10 дней</span><span>После ответа · S′ ≈ 32,03 дня</span>'}}
 if(s===23){display('interval',true);$('interval').innerHTML='<div class="interval-question">Цель &nbsp; <b>R(I, S) = 0,90</b></div><div class="interval-formula">'+interval+'</div><div class="interval-solve"><span>При r = 0,90</span><i>→</i><strong>I = S</strong></div><div class="interval-example">При S = 10 дней точка достигнет цели <b>через 10 дней</b></div><small>До округления и корректировок расписания</small>'}
 if(s===27){display('alternative',true,'grid');$('alternative').innerHTML='<div><b>1 · Снова</b><span>Нужны '+LearningMotion.trace.retry[0].state.pendingConfirmations+' уверенных ответа</span></div><div><b>2 · Трудно</b><span>Нужен '+LearningMotion.trace.hard.state.pendingConfirmations+' уверенный ответ</span></div>'}
 const excerpts={16:'selection',17:'extraction',18:'rating',19:'state',23:'retention',24:'schedule',25:'transition',27:'confirmations'};
 if(excerpts[s])showExcerpt(excerpts[s]);
 if(s===25)showExcerpt('save',true);
 const messages={15:'Мой код отвечает за материал и занятие, библиотека — за расчёт памяти.',16:'Тип блока и тема ограничивают набор карточек.',17:'Ссылка «К блоку в конспекте» возвращает к исходному определению.',18:'До раскрытия ответа код не принимает оценку. Интервалы на кнопках — прогнозы.',19:'S и D хранят состояние памяти именно этой карточки. Даты примера фиксированы.',20:'R — прогноз модели, а не измерение знаний и не процент освоения предмета.',21:'7 октября модель даёт 94,03%. До цели в 90% ещё пять дней.',22:'Повторение «Термостата» назначено на сегодня, 12 октября.',23:'В настройках планировщика эта константа передаётся как request_retention.',24:'Тем же расчётом код заранее получает интервалы для всех четырёх кнопок.',25:'Сохраняются новое состояние карточки и текущая сессия занятия.',26:'На кнопке «1 мес». В этом примере планировщик назначил 32 дня.',27:'При коротком подтверждении код сохраняет S и D.'};
 $('insight').textContent=messages[s]||'';
 // Keep the slide's main evidence, rather than repeat it below the code.
 if([15,16,18,19,23,25,27].includes(s))display('insight',false);
 if(s===20)$('insight').textContent='2 октября, сразу после ответа. С этого момента начнём отсчёт.';
 if(s===27){$('context').textContent='После ошибки карточка возвращается в очередь. Сколько уверенных ответов нужно для закрепления?';}
 // Keep one reading order after repeated direct jumps, backward navigation and replay.
 for(const id of ['source-block','formula','coeff','legend','params','curve-key','curve-clock','graph','interval','alternative','scene-body','code','insight','model-owner'])panel.appendChild($(id));
}
