/* Independent speaker booklet. The two sets of numbers refer to the
   positions in the outline, not the stable internal keys of the animation. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const out=path.resolve(__dirname,'../..');
const {cues,additional,qa}=require('./speaker-text.cjs');
const {revision}=require('./release.json');
const faces=(require('./home-offline.json').css.match(/@font-face\s*\{[^}]*\}/g)||[]).filter(rule=>rule.includes('Onest')).join('\n');
function write(name,body) {
 const file=path.join(out,name),text=body.trim()+'\n';
 if(process.argv.includes('--check')) {
  if(!fs.existsSync(file)||fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')!==text)throw Error('Refresh '+name+' with node notes.cjs');
 } else fs.writeFileSync(file,text);
}
const two=n=>String(n).padStart(2,'0'),clock=sec=>Math.floor(sec/60)+':'+two(sec%60);
const solo=additional.map(([i])=>i),both=Array.from({length:44},(_,i)=>i).filter(i=>!solo.includes(i));
assert.equal(cues.length,30);assert.equal(both.length,30);
assert.equal(qa.length,8);assert.equal(additional.length,14);
assert(cues.every(([t],i)=>!i||cues[i-1][0]<t));
const parts=[
 [0,7,'Как я ищу тему','00:00–01:31','Начни уже с открытого титула. Нажимай пробел в начале каждой следующей реплики. Говорить можно во время движения курсора.'],
 [7,14,'От поиска к своей пометке','01:31–02:53','Покажи первый результат поиска. На регистрации поясни, что данные учебные. После вопроса про термос сделай короткую паузу.'],
 [14,22,'Карточка и модель памяти','02:53–04:48','Дай зрителям попробовать ответить до нажатия «Показать ответ». На графике назови оси, проследи за точкой и объясни пересечение.'],
 [22,30,'Что меняет ответ','04:48–06:25','Сначала покажи результат «Хорошо». Затем рассмотри независимый вариант «Снова». После последнего нажатия дождись пульсара.']
];
const top=(i,mark)=>`<header><div><i></i> Almanion <span>Мои конспекты</span></div><b>${mark}</b></header>`;
const foot=(i,tip)=>`<footer><span>${tip}</span><b>${two(i+1)} / 06</b></footer>`;
const page=([start,end,title,slot,tip],i)=>`<section id="p${i}">${top(i,slot)}
<h2>${title}</h2><p class="lead">${tip}</p>
<div class="heading"><span>Защита</span><span>Подробно</span><span>Реплика</span></div>
${cues.slice(start,end).map(([time,label,words],n)=>`<article id="s${start+n}"><div><b>${two(start+n)}</b><time>${clock(time)}</time></div><div class="full">${two(both[start+n])}</div><div><h3>${label}</h3><p>${words}</p></div></article>`).join('')}
${foot(i,'Пробел — дальше · ← — назад · M — управление')}</section>`;
const extra=`<section id="p4" class="extra">${top(4,'Дополнительные кадры')}
<h2>Как расширить рассказ</h2><p class="lead">Нажми M → «Подробно · 44». Текущая сцена останется на экране. В таблице — дополнительные остановки длинной версии. Их можно открыть отдельно через оглавление.</p>
<div class="heading"><span>Номер</span><span>Остановка</span><span>На что обратить внимание</span></div>
${additional.map(([id,label,words])=>`<article><b>${two(id)}</b><h3>${label}</h3><p>${words}</p></article>`).join('')}
${foot(4,'Время основного доклада не включает эти 14 остановок.')}</section>`;
const help=`<section id="p5" class="qa">${top(5,'Вопросы после защиты')}
<h2>Если спросят о деталях</h2><p class="lead">Сайт и исходный код проверены по версии ${revision.slice(0,7)}. Даты урока зафиксированы отдельно. Все расчёты выполняются без подключения к сети.</p>
${qa.map(([q,a])=>`<aside><h3>${q}</h3><p>${a}</p></aside>`).join('')}
${foot(5,'almanion.github.io · HTML, CSS, JavaScript · FSRS‑6')}</section>`;
write('Заметки-выступающего.html',`<!doctype html><html lang="ru"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Almanion — реплики для защиты</title><style>
${faces}
*{box-sizing:border-box}body{margin:0;background:#e9eff6;color:#17283f;font:18px/1.43 Onest,"Segoe UI",sans-serif}main,nav{max-width:970px;margin:auto;padding:0 20px}
nav{display:flex;align-items:center;justify-content:space-between;margin:22px auto;gap:12px;flex-wrap:wrap;font-size:15px}a,b,time,.over{color:#235285}a{text-underline-offset:4px}section{display:flex;flex-direction:column;margin:22px 0 34px;background:white;border-radius:20px;padding:38px 52px;box-shadow:0 5px 25px #0f42740c}
header,footer{display:flex;align-items:center;justify-content:space-between;color:#435d7c;font-size:.81em}header,.over,time,b,.full{font-variant-numeric:tabular-nums}header{font-weight:600;letter-spacing:.018em}header div{display:flex;align-items:center;gap:.45em;color:#204d80}header span{font-weight:420;color:#59728e;margin-left:.55em}footer{margin-top:1.55em;padding-top:.82em;border-top:1px solid #8aacca}header i{display:block;width:1em;height:1em;clip-path:polygon(50% 0,63% 37%,100% 50%,63% 63%,50% 100%,37% 63%,0 50%,37% 37%);background:#235285}
h2{font-size:1.84em;font-weight:595;margin:.53em 0 .11em;line-height:1.2;letter-spacing:-.03em}h3,p{margin:0}h3{font-size:1.02em;color:#142e4e;font-weight:630;padding-bottom:.12em}.lead{font-size:.92em;color:#47627d;margin:.37em 0 1.05em;line-height:1.39}
article,.heading{display:grid;grid-template-columns:4.2em 5.3em 1fr;border-top:1px solid #dfe6f0;padding:.77em 0;break-inside:avoid}
.heading{padding:.37em 0;color:#446887;border-top:0}.heading span{font-size:.75em}
article:target,section:target>header{background:#e8f4ff}time,b{display:block}time,.full{font-size:.85em;color:#506884}.full{padding:.23em 0 0 .8em}article b{font-size:1.14em;font-weight:650;line-height:1.35}
.extra article,.extra .heading{grid-template-columns:3.85em 11em 1fr}.extra article h3{padding-right:1em}.extra article{padding:.72em 0}.extra article b{font-size:1em}.qa h3{color:#204e80}aside{break-inside:avoid;padding:.65em 0;border-top:1px solid #dfe6f0}
@media screen and (max-width:710px){main{padding:0 9px}nav{padding:0 14px}section{padding:25px 14px}article,.heading{grid-template-columns:3.35em 4.55em 1fr}body{font-size:16px}article>div:last-child{grid-column:2/4}article .full{grid-column:1;grid-row:2;padding-left:0}article>div:first-child{grid-row:1}article>div:last-child{grid-row:1/3}.heading{display:none}.extra article{grid-template-columns:3em 1fr}.extra h3,.extra p{grid-column:2}h2{font-size:1.45em}header{font-size:.71em}footer span{max-width:78%}}
@page{size:A4;margin:13mm 16mm}
@media print{body{font:11.5pt/1.34 Onest,Arial,sans-serif;background:#fff;-webkit-print-color-adjust:exact}nav{display:none}main,section{margin:0;max-width:none;padding:0;box-shadow:none;border-radius:0}section{break-after:page;min-height:269mm}section:last-child{break-after:auto}footer{margin-top:auto}article{padding:2.6mm 0;grid-template-columns:15mm 19mm 1fr}.heading{grid-template-columns:15mm 19mm 1fr}#p2 article,#p3 article{padding:1.75mm 0}#p2,#p3{font-size:11.2pt}.extra{font-size:10.75pt}.extra article{padding:2.55mm 0}.qa{font-size:11.05pt}aside{padding:2.4mm 0}article:target,section:target>header{background:none}}
</style></head><body><nav><b>Речь на 6 мин 25 с</b><a href="#p0">Начало</a><a href="#p1">Аккаунт</a><a href="#p2">Карточки</a><a href="#p3">Очередь</a><a href="#p4">Подробно</a><a href="#p5">Вопросы</a></nav>
<main>${parts.map(page).join('')}${extra}${help}</main></body></html>`);
write('Запуск-и-управление.txt',`Almanion — Мои конспекты
Презентация для защиты · 30 остановок · около 6 минут 25 секунд

Распакуй комплект и открой Almanion.html в Edge или Chrome. Для показа
достаточно одного этого файла. Установка и интернет не нужны.
Файл с заметками открывай отдельно или распечатай первые четыре страницы.

Два экрана или репетиция
Открой Пульт.html на ноутбуке, если хочешь видеть свою реплику и время.
В Windows выбери Win + P → «Расширить». При дублировании текст будет виден всем.
Нажми «Открыть показ». На проектор перенеси только новое окно и нажми там F11.
Вернись к пульту. Команды работают в обоих окнах. «Старт» включает секундомер.
Номер открывает список реплик. Окно для зрителей не содержит заметок.
Для репетиции листай текст прямо в пульте, не открывая второе окно.

Пробел, → или Page Down       Следующее действие
← или Page Up                 Предыдущее состояние
Home / End                    Начало / пульсар
Клик по свободному месту      Следующее действие
M (клавиша Ь)                 Управление и номер остановки
Esc                           Закрыть панель или меню
F11 или «Экран»               Полный экран

На каждый шаг нажимай один раз. Во время движения повторные нажатия
не накапливаются. Заголовок первой сцены уже на экране при открытии.
Кнопка «Повторить» заново проигрывает последнее действие.
В меню «Движение» можно отключить полёты. На финале есть отдельная пауза.

«Защита · 30» — основной показ с номерами от 00 до 29.
«Подробно · 44» — расширенный вариант от 00 до 43. В оглавлении можно
переключить длительность и сразу перейти к нужному кадру.
В режиме «Защита» знак + означает, что текущий кадр был открыт в полной
версии. Стрелка продолжит с ближайшей следующей остановки.

Для вопросов открой M → «Алгоритм» → «Изменить график» или M →
«Ещё четыре примера». Доступны фильтрация блоков, строки таблиц,
чтение без сети и рукописный черновик. В нём можно писать мышью,
запустить «Написать пример» или выбрать оценку после раскрытия ответа.
Внутри примеров действуют стрелки и кнопки самой панели. Esc вернёт к показу.
После закрытия меню изменения графика не затрагивают карточку и очередь.

Отдельные пояснения и графики созданы для защиты. Регистрация, история,
пометка и ответы учебные. Пароль вводить не нужно. Ничего не отправляется.
Переход по ссылке almanion.github.io в финале требует подключения к сети.
Снимки интерфейса и алгоритм соответствуют версии ${revision.slice(0,7)}.
Расчётное время ответа — 12 октября 2026 года, 04:00 UTC.`);
console.log('Replicas:',cues.length,'Extra:',additional.length,'Questions:',qa.length);
