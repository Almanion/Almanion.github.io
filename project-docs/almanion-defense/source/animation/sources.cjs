/* Evidence accompanying the recorded release, generated from the same
   snapshots as the presentation. Does not read the user's browser profile. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const json=file=>JSON.parse(fs.readFileSync(path.join(__dirname,file+'.json'),'utf8'));
const {revision,hashes,generator,referenceOverrides}=json('release'),p=json('physics'),q=json('search-example'),e=json('extras'),h=json('home'),example=json('../../Числовой-пример');
for(const c of [p,q,h,e,json('account-example'),example])assert.equal(c.revision,revision);
const excerpts=Object.values(require('./fsrs-excerpts.cjs'));
const source=`https://github.com/Almanion/Almanion.github.io/blob/${revision}`;
const doc=String.raw`ALMANION — МОИ КОНСПЕКТЫ
Что проверено для защиты

Публичный сайт https://almanion.github.io/
Код https://github.com/Almanion/Almanion.github.io/tree/${revision}
Исходная сборка сайта ${revision}
Состояние интерфейса сверено 30 декабря 2026 года. Номера строк ниже относятся к этой версии.
Время расчёта карточки зафиксировано отдельно — 12 октября 2026 года, 04:00 UTC.

1. ЗАДАЧА И МАТЕРИАЛЫ

README.md, project-docs/Постановка_задачи_Almanion.html, project-docs/Дорожная_карта_Almanion.html
Назначение проекта, структура материалов и задачи разработки. Начало работы в 9 классе, нынешний класс и аудитория взяты из рассказа автора. Планы из дорожной карты не использовались для подтверждения готовых функций.

Визуальная часть проверена по собранным страницам. Для показанных действий записаны DOM, стили и состояния компонентов. Файлы home.json, physics.json, account-example.json и search-example.json лежат в source/animation. Декорации космоса, курсор, движение камеры, графики и пояснения справа сделаны специально для выступления. Данные пользователя вымышлены. Пароль, письмо или запрос в рабочую базу для воспроизведения не нужны.

2. МАРШРУТ В КОНСПЕКТЕ

index.html, home-dashboard.js, home-stars.js, page-transitions.js
init(), visibleItems(), render(), refreshLinks(), draw(), syncMotion(). В этой сборке по умолчанию выбран 10 класс. У гостя в примере три недавние страницы. При возвращении после физики видны «Физика», «МатЦентр», «Химия». Новый демонстрационный аккаунт и записи гостя разделены. Порядок посещений задан при записи. Зимняя иллюстрация и звёздный фон страницы входят в ресурсы сайта.

Исходники учебных разделов хранятся в content. Сборщик готовит страницы по manifest.json. Для физики проверены sections/molekulyarnaya-fizika.json и sections/izmereniya-i-pogreshnosti.json, для химии — разделы из content/chemistry-10/sections. В частности, строка с карбоновыми кислотами находится в organicheskaya-himiya.json.

${source}/physics-10.html#L128-L139
Раздел 1.6 «Температура и уравнение состояния идеального газа». Первый блок с data-kc-id="thermostat-definition" даёт вопрос «${p.test.term}» и ответ «${example.card.answer}». Отдельная личная пометка в ответ не входит.
Идентификатор карточки ${p.test.id}
Следующее определение — «${p.test.nextCard}». Для него показано соотношение ΔΘ = kΔT.

В конце вывода уравнения Менделеева — Клапейрона встречаются записи pV = νRT и pV = (m/μ)RT. Список extractCards([topic], ['formula']) в этом разделе содержит ${e.sketch.formulas.length} формул. Из данного вывода самостоятельно извлекается последняя, с массой и молярной массой. Её sourceId — ${e.sketch.formulas.at(-1).id}. Основной пример посвящён определению. Точная разметка формул сохранена в extras.json → sketch.formulas.

note-runtime.js, experimental-reader.js, settings.js, search.js
ensure(), openLearning(), goToId(), animateThemeChange(), loadBuiltIndex(), setScope(), render(), openResult(), findPassage(), landOn(). Внутри 1.6 по запросу «${q.query}» нет совпадений. В области «Эта страница» найдено ${q.results.length}. Первый результат — «${q.destination.title}», physics-10.html, строка 690. В строке 694 находится определение «Абсолютная погрешность». Браузер выделяет «${q.destination.match.word}» и оставляет ${q.destination.match.gap} пикселей под панелью. На сайте выделение снимается при взаимодействии или через три секунды. В презентации оно сохраняется до следующего действия. Смена темы сохраняет место чтения. В оглавлении читателя видны 42 пронумерованных раздела, в выборе для занятия учтены ${p.check.articles} тем. Общий поисковый индекс сборщика содержит ${generator.search.entries} записей разных типов. Это число не является количеством конспектов.

account.js, personal-notes.js, kc-storage.js
openLoginModal(), createUserWithEmailAndPassword(), currentOwner(), saveNote(), setScope(). Проверена форма с подтверждением пароля, затем окно «Аккаунт создан» с выбором «Подтвердить почту» или «Позже». Для показа выбран второй вариант. Проверены добавление пометки и возврат к блоку через список личных пометок. Настоящие формы отрисованы в чистом профиле с локальной заменой сервиса авторизации. Сетевая доставка письма и синхронизация между реальными аккаунтами в этом опыте не проверялись.

3. МОДУЛЬ «УЧИТЬ» И ПРОВЕРКА ЗНАНИЙ

${source}/knowledge-check.js
434   CARD_TYPES задаёт поддерживаемые блоки и формулировки заданий.
724   stableCardId() связывает вопрос с предметом, темой, типом и источником.
787   displayedFormulas() учитывает включения, исключения и повторы. В обычном выводе выбирается последняя отдельная подходящая формула. У сложных многострочных записей и явной разметки есть отдельные правила.
843   extractTableRows() формирует задачу по строке таблицы с ключевой ячейкой.
886   extractTopicCards() получает термин, содержимое ответа и идентификатор.
957   extractCards() ограничивает выборку по темам и видам материала.
2472  releaseSketch() и attachSketch() связывают черновик с конкретной попыткой.
2624  reveal() открывает ответ и варианты самооценки.
2665  grade(G) проверяет, открыт ли ответ, вызывает sessionTransition(), затем persistState() и persistSession(). Работа ученика оценивается им самим.

В окне «Учить» до изменения настроек доступны 348 заданий. После снятия выбора и отметки 1.6 остаётся 11. Без формул остаётся 6, без выводов — 4 определения. Одно определение назначено к повторению и три ещё не изучались. После «Хорошо» остаётся три вопроса. В работе проверены ${excerpts.length} выдержек из исходных функций. Их точное положение сверяет fsrs-excerpts.cjs.

4. ПЛАНИРОВЩИК И ОЧЕРЕДЬ

${source}/vendor/ts-fsrs.umd.js
FSRS-6 реализован в ts-fsrs 5.4.2, Open Spaced Repetition. Алгоритм, коэффициенты и их начальные значения принадлежат библиотеке. Лицензия MIT приложена. Almanion извлекает задания, показывает их, хранит ответы и формирует очередь занятия.
716   computeDecayFactor() возвращает decay = −0,1542 и factor = 0,98034649.
721   forgetting_curve() вычисляет (1 + factor · elapsed_days / stability)^decay. В исполняемом выражении нет дополнительного деления на 9.
769   calculate_interval_modifier() вычисляет множитель интервала для заданной вероятности.
874   next_interval() округляет, ограничивает и применяет apply_fuzz().
925   next_recall_stability() изменяет устойчивость при успешном ответе.
1738  get_retrievability() берёт число полных дней из даты последнего ответа. График в презентации соединяет точки непрерывной кривой модели.

knowledge-check.js
81    getFsrsScheduler() задаёт цель 0,90, верхнюю границу 36 500 дней, разброс интервалов и короткие шаги 1 и 5 минут.
241   retrievability() использует планировщик в Review, fsrsState = 2. Для остальных состояний или если вызов недоступен, предусмотрено выражение с DECAY = −0,5 и FACTOR = 19/81. Эта ветка не использовалась для графика FSRS-6.
297   projectBase() передаёт состояние, время и самооценку в scheduler.next().
521   persistState() записывает состояние карточки и историю в хранилище сайта.
979   recommendationScore() оценивает приоритет. Для обычной карточки Review
      P = 8(1−R) + min(4, L/max(0,25, S)) + 0,08D + 2ℓ/max(1,n).
      L — просрочка в днях, ℓ — забывания, n — число повторений. В примере P = 1,2.
1008  mixRecommendedQueue() добавляет новые задания между группами изученных.
1019  buildRecommendation() отделяет новые карточки и отбирает те, у которых наступил срок. Ожидающее и уже доступное подтверждение получает прибавку 1000. Для learning и relearning действует собственный приоритет с базой 100.
1075  pendingSuccessesAfterGrade() после «Снова» требует не меньше двух подтверждений, после «Трудно» — не меньше одного. «Хорошо» и «Легко» уменьшают счётчик на единицу, пока он положителен.
1165  sessionTransition() считает основную оценку через project(). Для дополнительной проверки сохраняет S, D и reps, добавляет событие confirmation. Повторный показ возможен через минуту. Пока нужны подтверждения, карточка встаёт после двух или четырёх других элементов с учётом длины очереди. При последнем подтверждении для карточки вне Review код переводит её в Review и уточняет дату.
1354  fmtInterval() подписывает назначенные 32 дня как «1 мес».

Числа, точные даты, четыре независимых исхода, данные для проверки графика и отдельная последовательность 2 → 1 → 0 находятся в Числовой-пример.json. Для перепроверки достаточно Node.js и команды node source/animation/example.cjs --check из папки презентации.

5. ДОПОЛНИТЕЛЬНЫЕ ДЕМОНСТРАЦИИ

note-filter.js и раздел 1.6. Фильтр оставляет ${e.filters.only.visible.length} определения из ${e.filters.all.visible.length} видимых блоков. Проверены список блоков в настройках и результат после закрытия панели.
chemistry-10.html и extractTableRows(). Проверены 35 строк в пяти темах химии. В теме «Функциональные группы и классы соединений» доступно ${e.chemistry.n} заданий. Для «${e.chemistry.name}» открылись ${e.chemistry.fields} поля ответа.
offline-library.js, tools/build-offline.js. С помощью download() установлен комплект «${e.library.title}». Во время проверки он содержал ${e.library.fileCount} файлов, ${e.library.bytes} байт. После отключения сети заново открыты раздел и формула. В показ включены состояния установки и чтения уже загруженной страницы.
study-ink.js. В самостоятельном примере работает mount() с хранилищем в памяти. Проверены рисование, ластик, отмена, повтор, раскрытие и четыре независимые оценки для новой карточки «${e.sketch.name}». Новая попытка не переписывает ответ к основной карточке.

6. СВЕРКА С ИСХОДНЫМ КОДОМ

В справочной копии home-dashboard.js личный адрес в проверке видимости географии заменён на demo@example.invalid. Для показа используются записанные состояния главной страницы. В HTML эта справочная копия не исполняется.
SHA-256 копии для раздачи ${referenceOverrides['home-dashboard.js']}
Исходник ${source}/home-dashboard.js

source/animation/release.json хранит контрольные суммы SHA-256 исходных файлов в кодировке UTF-8 после приведения переводов строк к LF. site-resource-manifest.json перечисляет ${json('site-resource-manifest').length} ресурсов сборки. manifest.json содержит раздельные суммы автономной и веб-версии.
${Object.entries(hashes).map(([file,hash])=>hash+'  '+file).join('\n')}
`;
const dest=path.resolve(__dirname,'../../Проверенные-источники.txt');
if(process.argv.includes('--check'))assert.equal(fs.readFileSync(dest,'utf8').replace(/\r\n/g,'\n'),doc);
else fs.writeFileSync(dest,doc);
console.log(Object.keys(hashes).length,'site files,',excerpts.length,'exact excerpts,',q.results.length,'search results');
