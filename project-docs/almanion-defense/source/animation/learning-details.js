/* Each stop isolates one operation or formula; values use the pinned scheduler. */
function renderLearningDetails(s){
 const intervalLabel=o=>{if(o.intervalDays<1)return Math.round(o.intervalDays*1440)+' мин';const n=Math.round(o.intervalDays),last=n%10,tail=n%100;return n+' '+(last===1&&tail!==11?'день':last>=2&&last<=4&&(tail<12||tail>14)?'дня':'дней');};
 const panel=$('panel'),show=(id,kind='block')=>$(id).style.display=kind;
 for(const id of ['source-block','formula','coeff','legend','params','graph','interval','code','alternative','scene-body','curve-clock','curve-key','insight'])$(id).style.display='none';
 panel.dataset.phase=s;panel.classList.add('model-wide');$('panel-title').textContent=LEARNING_TITLES[s];
 const lead={35:'Содержание и прогресс связаны устойчивым идентификатором. Поэтому повторение продолжает историю той же карточки.',36:'Формула сравнивает прошедшее время с устойчивостью. Важна доля t / S.',37:'Чем выше желаемая вероятность вспомнить, тем раньше нужно повторить карточку.',38:'Разбираем успешный ответ «Хорошо» для уже изученной карточки. Здесь поправки H и E равны единице.',39:'Трудность D меняется по самооценке. Для «Хорошо» прямое изменение равно нулю, остаётся плавное усреднение.',40:'Каждую оценку проверим отдельно. Во всех четырёх случаях S = 10, D = 5 и прошло 10 дней.',41:'После «Хорошо» занятие продолжается. Теперь нужно вспомнить определение постоянной Больцмана.',42:'«Снова» — отдельная ветка FSRS. Она уменьшает устойчивость и запускает переобучение.'};
 $('context').textContent=lead[s];
 const eq=(formula,caption='')=>`<div class="learning-equation"><math>${formula}</math>${caption?`<p>${caption}</p>`:''}</div>`;
 const mi=v=>`<mi>${v}</mi>`,mn=v=>`<mn>${v}</mn>`,mo=v=>`<mo>${v}</mo>`;
 const content={
 35:'<div class="identity-path"><div><small>ИСТОЧНИК</small><strong>Страница → тема → блок</strong><p>Идентификатор блока связывает карточку с конспектом.</p></div><div><small>СОСТОЯНИЕ</small><strong>S, D, история и следующий срок</strong><p>Текст карточки и состояние памяти хранятся раздельно.</p></div></div>',
 36:'<div class="calculation-steps"><div><span>Прошло полсрока устойчивости</span><strong>t / S = 5 / 10 = 0,5</strong></div><div><span>Подставляем коэффициент b</span><strong>1 + b · 0,5 ≈ 1,49017</strong></div><div><span>Возводим в степень −a</span><strong>R ≈ 1,49017<sup>−0,1542</sup> ≈ 0,94034</strong></div><div><span>Переводим в проценты</span><strong>94,03%</strong></div></div>',
 37:'<div class="retention-comparison">'+[.95,.90,.80].map(r=>`<div class="${r===.9?'chosen':''}"><span>${Math.round(r*100)}% <small>цель</small></span><strong>${r===.9?'10':fmt(10/B*(Math.pow(r,-1/A)-1),1)} <small>${r===.9?'дней':'дня'}</small></strong><p>${r===.95?'Повторять раньше':r===.9?'Настройка Almanion':'Повторять реже'}</p></div>`).join('')+'</div><p class="body-note">Сравнение для S = 10 дней. Это идеальные интервалы до округления и правил библиотеки.</p>',
 38:eq('<msup><mi>S</mi><mo>′</mo></msup><mo>=</mo><mi>S</mi><mo>(</mo><mn>1</mn><mo>+</mo><mi>K</mi><mo>)</mo>')+eq('<mi>K</mi><mo>=</mo><msup><mi>e</mi><msub><mi>w</mi><mn>8</mn></msub></msup><mo>(</mo><mn>11</mn><mo>−</mo><mi>D</mi><mo>)</mo><msup><mi>S</mi><mrow><mo>−</mo><msub><mi>w</mi><mn>9</mn></msub></mrow></msup><mo>(</mo><msup><mi>e</mi><mrow><msub><mi>w</mi><mn>10</mn></msub><mo>(</mo><mn>1</mn><mo>−</mo><mi>R</mi><mo>)</mo></mrow></msup><mo>−</mo><mn>1</mn><mo>)</mo>','w — обученные коэффициенты библиотеки FSRS‑6')+`<div class="numeric-result">10 · (1 + ${fmt(GOOD.stability/10-1,3)}) ≈ <strong>${fmt(GOOD.stability)} дня</strong></div>`,
 39:eq('<mi>ΔD</mi><mo>=</mo><mo>−</mo><msub><mi>w</mi><mn>6</mn></msub><mo>(</mo><mi>G</mi><mo>−</mo><mn>3</mn><mo>)</mo><mspace width="1em"/><mo>→</mo><mspace width="1em"/><mn>0</mn>','Для G = 3 — «Хорошо»')+eq('<msup><mi>D</mi><mo>′</mo></msup><mo>=</mo><msub><mi>w</mi><mn>7</mn></msub><msub><mi>D</mi><mn>0</mn></msub><mo>(</mo><mn>4</mn><mo>)</mo><mo>+</mo><mo>(</mo><mn>1</mn><mo>−</mo><msub><mi>w</mi><mn>7</mn></msub><mo>)</mo><mi>D</mi>','Усреднение с базовой трудностью D₀(4); результат ограничен шкалой 1–10')+`<div class="numeric-result">D: 5 → <strong>${fmt(GOOD.difficulty)}</strong></div>`,
 40:'<table class="outcome-table"><thead><tr><th>Оценка</th><th>Новое S</th><th>Новое D</th><th>Следующий показ</th></tr></thead><tbody>'+OUTCOMES.map((o,i)=>`<tr class="${i===2?'chosen':''}"><th>${['Снова','Трудно','Хорошо','Легко'][i]}</th><td>${fmt(o.stability)}</td><td>${fmt(o.difficulty)}</td><td>${intervalLabel(o)}</td></tr>`).join('')+'</tbody></table><p class="body-note">Длительные интервалы относятся к Review. После «Снова» сначала действует короткий шаг переобучения.</p>',
 41:queueExample(),
 42:eq('<msup><mi>S</mi><mo>′</mo></msup><mo>=</mo><msub><mi>w</mi><mn>11</mn></msub><msup><mi>D</mi><mrow><mo>−</mo><msub><mi>w</mi><mn>12</mn></msub></mrow></msup><mo>[</mo><msup><mrow><mo>(</mo><mi>S</mi><mo>+</mo><mn>1</mn><mo>)</mo></mrow><msub><mi>w</mi><mn>13</mn></msub></msup><mo>−</mo><mn>1</mn><mo>]</mo><msup><mi>e</mi><mrow><msub><mi>w</mi><mn>14</mn></msub><mo>(</mo><mn>1</mn><mo>−</mo><mi>R</mi><mo>)</mo></mrow></msup>','Формула забывания с ограничениями библиотеки')+`<div class="failure-result"><span>Устойчивость после «Снова»</span><strong>${fmt(OUTCOMES[0].stability)} дня</strong><p>Сначала — ${Math.round(OUTCOMES[0].intervalDays*1440)} минута переобучения, затем отдельные подтверждения Almanion.</p></div>`
 };
 $('scene-body').innerHTML=content[s];show('scene-body');
 const codes={35:'identity',38:'recall',39:'difficulty',41:'queue',42:'forgetting'};
 if(codes[s])showExcerpt(codes[s]);
 const notes={35:'Изменение порядка блоков не должно превращать их в новые карточки.',36:'Через 10 дней t / S = 1, и та же формула даёт R = 90%.',37:'Высокая цель означает более частые повторения.',38:'Успешное вспоминание при меньшем R даёт модели больше информации.',39:'Для «Трудно» и «Легко» G отличается от 3: прямое изменение уже не нулевое.',40:'Эти результаты не складываются в цепочку: у всех один исходный Review.',41:'Будущая дата не исчезает: карточка вернётся, когда наступит её срок.',42:'Уменьшение S рассчитывает FSRS; короткие подтверждения организует Almanion.'};
 $('insight').textContent=notes[s];if([36,37,40].includes(s))show('insight');
 for(const id of ['scene-body','code','insight','model-owner'])panel.appendChild($(id));
}
// The two paths below start with the same four definitions in the reader.
function queueExample(){
 const {good,retry}=LearningMotion.trace,id=LearningMotion.review.id;
 const queue=retry[0].session.queue,at=queue.findIndex(e=>e.cardId===id);
 const seconds=(queue[at].availableAt-NOW)/1000;
 return '<div class="queue-story">'+
  '<div><b>01</b><section><strong>После «Хорошо»</strong><p>«Термостат» назначен на 13 ноября. В очереди осталось '+good.session.queue.length+' карточки.</p></section></div>'+
  '<div><b>02</b><section><strong>Если выбрать «Снова»</strong><p>Карточка вернётся на '+(at+1)+'-е место. Подтверждение доступно через '+seconds+' с.</p></section></div>'+
  '<div><b>03</b><section><strong>Как чередуются карточки</strong><p>Режим «Учить» чередует до трёх повторений с одной новой карточкой.</p></section></div></div>';
}
