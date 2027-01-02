# GeoLab Studio — accepted frontend direction

Status: BlueprintJS selected by maintainer, 2026-12-12. This document describes the target, not shipped functionality. Dockview and ECharts are the agreed complementary tools; validate integrations in the implementation change.

## Product structure

GeoLab is a scientific engineering workspace, not a marketing site or a reporting-only dashboard. Desktop-first interaction is the priority. Keep the public overview/documentation separate from daily work.

Слева находится панель объектов, вся область правее неё — рабочая. Отдельного меню страниц нет: пользователь открывает содержимое из дерева. Описание изменения: `openspec/changes/introduce-object-panel`.

| Элемент | Назначение | Адрес |
| --- | --- | --- |
| Панель объектов | Импорт, открытие и сохранение проекта, дерево и поиск, язык, тема, предупреждение о статусе прототипа | на каждой странице |
| Рабочая область | Графики и таблицы выбранного набора или проекта | `/workspace` |
| Импорт | Разбор локального файла, столбцы и единицы, опубликованные наборы, каталог источников | `/import`, `/import#sources` |
| Капиллярная лаборатория | Готовый экран с капиллярными кривыми | `/capillary` |
| Модель | Вкладка рабочей области с данными, условиями и результатом расчёта | `/workspace` |
| Каталог моделей | Модели по группам, открывается кнопкой «+» раздела «Модели» | `/models` |
| Гидростатическое давление | Расчёт через Core, открывается из каталога моделей | `/hydrostatic` |

Прежние адреса работают через `replaceState`, параметры запроса сохраняются:

| Прежний адрес | Куда ведёт |
| --- | --- |
| `/`, `/explorer`, `/#explorer` | `/workspace` |
| `/database`, `/manager` | `/import` с пояснением, что страница убрана |
| `/datasets`, `/#data` | `/import#sources` |
| `/#lab` | `/capillary` |

Studio больше не запрашивает вход и не читает закрытую базу. Данные в базу загружаются вне Studio. Для администраторов возможно отдельное приложение, его объём не определён.

Дерево не хранит состояние. Функция `objectTree` из `src/objects/nodes.ts` строит узлы из наборов сеанса, открытого проекта и текущего адреса. Идентификаторы узлов не зависят от языка. Состояние и команды проекта принадлежат `src/project/useProject.ts`.

Общих панелей в рабочей области нет. Описание изменения: `openspec/changes/select-data-in-object-tree`.

### Выбор данных

Выборки и категории — узлы дерева с галочками. Они принадлежат сеансу и живут в `src/workspace/dataSession.ts`, правила галочек описаны чистыми функциями в `src/workspace/viewSets.ts`.

- Галочки действуют на весь экран. Выборка меняет графики своего набора, графики других наборов остаются прежними. Вкладку можно отвязать кнопкой «Свой набор», тогда галочки меняют только её, пока она активна. Дерево подписывает, чей набор показан.
- Кросс-плот строит ряд на каждую отмеченную выборку, не больше 24. Гистограмма, таблица и кривые берут объединение, где каждая строка учтена один раз. Без галочек видны все строки.
- На глубинных треках выборка связанного набора ограничивает только точки керна.
- Точки выключенной категории серые. Расчёты, число точек и экспорт от категорий не зависят.
- Выборка и категория хранят свой цвет, поэтому галочки не перекрашивают остальные ряды.
- Условия выборки открываются отдельной вкладкой. Выделение остаётся общим в пределах экрана.
- Настройки открываются внутри своей вкладки. График передаёт их через `useChartSettingsHost` и не знает, где они показаны. Новые виды графиков используют этот же хук и `useScientificSelection`.

### Графики и таблицы

График, таблица и глубинные треки — объекты сеанса. Вкладка только показывает объект, поэтому её закрытие ничего не удаляет.

- `src/workspace/screens.ts` описывает объект: вид, имя, набор данных, настройки. Функции создания, копии, удаления и отмены чистые. Имя по умолчанию хранится как вид и номер и переводится при показе, имя пользователя не переводится.
- Настройки лежат в `chart.settings` в виде простых значений JSON с версией, см. `src/workspace/chartSettings.ts`. Компонент читает и пишет их хуком `useKept(kept, ключ, начальное значение, кодек)`. Новые виды графиков хранят настройки только так.
- Столбец сохраняется по идентификатору поля через `fieldCodec`, а не по номеру. Если поля больше нет, график называет его и ждёт выбора, соседнее поле не подставляется.
- Временное состояние — страница таблицы, черновик фильтра, операция выделения — в объект не входит.
- Свой набор вкладки остаётся с графиком после её закрытия.
- Щелчок по набору в дереве открывает его таблицу, щелчок по каротажу — треки. Удаление графика отменяется кнопкой в дереве. Удаление набора удаляет его графики и называет их число.

### Экраны

Экран — вкладки с раскладкой, а не набор данных. На нём стоят графики любых наборов, и один график может стоять на нескольких экранах.

- `src/workspace/screens.ts` описывает экран, `src/workspace/layout.ts` — его раскладку: дерево строк и колонок, не больше четырёх областей. Обе части чистые и не зависят от Dockview. `src/workspace/dockLayout.ts` переводит раскладку в Dockview и обратно, поэтому формат библиотеки нигде не хранится.
- Вкладки меняются только через `setLayout`, `openTab` и `closeTab` в `dataSession.ts`. Перетаскивание возвращается тем же путём. Меню вкладки делает всё, что делает мышь.
- На окне уже 960 px показана одна область. Сохранённая раскладка не меняется и возвращается в широком окне.
- Источник график получает по своему `sourceId` через `sourceOf` из `WorkspacePage.tsx`. Строки разных наборов связывает только подтверждённая связь, когда на экране есть обе таблицы.
- Галочки и выделение принадлежат экрану, свой набор и настройки — графику. График на двух экранах может показывать разные выборки с одними осями.
- Импорт создаёт экран с именем набора. График, которого нет ни на одном экране, открывается во всю рабочую область и становится экраном, когда к нему добавляют второй.
- В памяти остаются три последних экрана. Остальные восстанавливаются из объектов сеанса. Экран с неприменёнными условиями выборки не выгружается.
- Удаление экрана не удаляет графики и отменяется кнопкой в дереве.

### Модели

Описание изменения: `openspec/changes/add-leverett-model`. Модель — это `ChartObject` вида `leverett`, поэтому имя, копия, удаление с отменой, вкладка и сохранение у неё общие с графиками. Настройки лежат в поле `model` и меняются только целиком. Раздел дерева «Модели» отбирает такие объекты через `isModel`.

- `src/models/leverettModel.ts` собирает вход Core в СИ из таблицы, связанной таблицы или опубликованного набора и считает его отпечаток. Отпечаток результата, который не совпал с отпечатком входа, означает «Устарело».
- `src/models/useModels.ts` раздаёт состояние моделей и служит источником строк для их графиков. Такой график хранит источник `model:<модель>:<часть>`, а `baseSource` находит за ним исходный набор.
- `src/models/modelTables.ts` строит из результата таблицы, линии и настройки графиков. Строки таблиц несут ссылки исходных записей, поэтому выделение общее с исходной таблицей на том же экране.
- Набор выборок у модели свой. Её графики показывают его же: `setOwner` возвращает модель вместо графика.
- Проверка предсказания запускается только кнопкой: тот же вход уходит в Core с ключом `leaveOut`, а поток сообщает число готовых подборов. Ответ лежит в результате модели в поле `prediction`. Новый расчёт его сбрасывает, файлы без него открываются.
- Результат сохраняется в файле отдельным объектом `model-result`. Если он не помещается в предел размера, модель рассчитывается заново после открытия. Расчёт сам по себе не считается правкой проекта.

Глинистость (`openspec/changes/add-log-models`) — первая модель вида `depth`: она читает кривую открытого LAS. Вид объекта `shale`, настройки в поле `shale`.

- `src/models/shaleModel.ts` собирает вход Core в gAPI, отпечаток, таблицу, линии и настройки графиков. `ShalePanel.tsx` рисует страницу, общая часть страниц лежит в `ModelFrame.tsx`.
- Рассчитанная кривая — это `LogSource` с идентификатором `model:<модель>:log` на глубинах файла. Её рисуют глубинные треки, в списке данных её нет. Линии модели приходят в треки через `marks`, в гистограмму через `lines`.
- Результат помнит файл, кривую и первую строку интервала. При чтении проекта они сверяются с кривыми, результат другого файла отбрасывается.

Пористость — вид `porosity`, настройки в поле `porosity`, расчёт `src/models/porosityModel.ts`. Три записи каталога создают один вид и отличаются полем `method`.

- Вход другой модели хранится как ссылка `model:<модель>` в настройках. В отпечаток зависимой модели входит отпечаток результата входной, поэтому изменение идёт по цепочке. Пока входной модели нет, она не рассчитана или устарела, зависимая не считается и держит прежний результат с отметкой «Устарело».
- `src/models/useLogCalculation.tsx` запускает расчёт моделей каротажа. Открытая страница считает сама. Закрытую зависимую модель догоняет `LogModelFollowers`, если её вход изменился в этом сеансе. Открытие проекта само расчёт не запускает.
- Сравнение с керном строит `compareCore`: ближайший отсчёт не дальше одного шага, без сдвига глубин. Строки его таблицы несут ссылки керна, поэтому выделение у них общее. Выбор керна не входит в отпечаток расчёта.
- Общее для моделей каротажа чтение кривых и интервала лежит в `src/models/logInput.ts`.

Насыщенность — вид `saturation`, настройки в поле `saturation`, расчёт `src/models/saturationModel.ts`.

- Модель пористости отдаёт общую пористость для Арчи и эффективную для Симанду. Что именно нужно, называет получатель: `supplyFor(модель, 'total' | 'effective' | 'shale')`. В отпечаток входят только те входы и числа, которые читает выбранная формула.
- Подсказка Rw — отдельный запрос к Core (`task: 'water'`). Её ответ живёт на странице и в проект не сохраняется.
- Строки таблиц моделей каротажа ссылаются на файл и номер отсчёта. `DockWorkspace` добавляет их в общее выделение экрана, поэтому точки, выделенные на графике Пикетта, отмечены штрихами у своих глубин на планшете (`selectedDepths` в `logs/trackModel.ts`).
- Общее построение таблиц моделей каротажа лежит в `src/models/logTable.ts`.

Расчёт по отсчётам пластов (`openspec/changes/calculate-log-models-by-beds`) — необязательное поле `beds` в настройках глинистости, пористости и насыщенности. В нём идентификатор разбивки, без него модель читает кривые.

- `src/models/bedInput.ts` превращает разбивку в `LogSource`, где строка равна пласту, а кривые стоят на своих местах. Поэтому подготовка входа и запросы к Core у обоих источников общие.
- Результат хранит снимок пластов и отсчётов в `input.beds`. По нему строятся таблица, ступени на треках (`bedSteps`) и графики, даже если разбивку удалили. Отпечаток входа включает границы и отсчёты.
- Строки таблицы ссылаются на пласт так же, как таблица отсчётов, поэтому выделение у них общее. Номера полей результата те же, что у расчёта по кривой, и `memorySchema` ищет столбец по номеру поля, а не по месту.

Проницаемость по керну (`openspec/changes/add-core-permeability-models`) — вид `permeability`, настройки в поле `permeability`, расчёт `src/models/permeabilityModel.ts`. Читает таблицу керна или опубликованный набор, как J-функция, но только одну таблицу.

- Две записи каталога создают один вид и отличаются полем `equation` (`fzi`, `r35`). R35 требует вид проницаемости (`flow`).
- Кривая по каротажу — отдельный вид `permeabilityLog` (`src/models/permeabilityLogModel.ts`), источник — файл ГИС. Она читает модель керна и модель пористости. Класс назван своими границами, а не номером: сдвинутая граница требует выбрать класс заново. Пересчёт общий с моделями ГИС (`useLogCalculation.tsx`).
- Заготовка границ FZI — отдельный запрос к Core (`task: 'preset'`). Формул FZI в Studio нет.
- Строки таблицы результата несут ссылки исходных записей, поэтому выделение общее с керном.
- Выборки по классам — обычные условия по имени образца, скважине и условию опыта. Их идентификаторы хранит модель. Совпадение проверяет `compareSubsets`: сравниваются условия, а не имена. Копия модели чужих выборок не помнит.
- Линия с полем `series` не повторяется в легенде, если на графике есть точки этого класса.

Цепочка расчёта (`openspec/changes/add-model-chains`) — вид `chain`, `src/models/chainModel.ts`. Она хранит ссылки на модели глинистости, пористости и насыщенности и ничего не считает: формулы, результаты и отпечатки остаются в моделях. Файл, источник значений и интервал меняет только цепочка, сразу во всех трёх моделях (`changeCommon`, `changeFile`), и снимает подтверждения. `soundChains` при открытии проекта проверяет состав, общий вход и связи. Таблица цепочки — часть `chain` источника модели насыщенности. Копия (`copyChain`) получает свои модели и результаты с переписанными ссылками. Перенос на другой файл (`applyChain`) снимает подтверждения и хранит в `origin`, откуда взяты числа. `joinPlan` и `joinChain` собирают цепочку из готовых моделей.

Относительные проницаемости (`openspec/changes/add-relative-permeability-models`) — вид `relativePermeability`, расчёт `src/models/relativeModel.ts`. Вход — таблица или опубликованный набор, либо введённые параметры. Во втором случае у модели пустой `sourceId`: она работает без данных. Часть источника графика может назвать один образец (`points@имя`), чтобы кривые многих образцов не закрывали друг друга. Кори и LET — один вид с полем `equation`. Расчёт LET сам подбирает Кори по тем же точкам (`rival`), поэтому для сравнения вторая модель не нужна. Общая кривая группы включается настройкой `common`, группу задают отмеченные выборки дерева.

Проницаемость по ЯМК (`openspec/changes/add-nmr-permeability-models`) — вид `nmrPermeability`, расчёт `src/models/nmrModel.ts`. Вход — спектр T2 с известными границами или две кривые файла: `porosity_fraction` и `bound_fluid_fraction` либо `relaxation_time_s`. Две записи каталога создают один вид и отличаются полем `equation` (`coates`, `sdr`). Настройка по керну (`src/models/nmrCore.ts`, `NmrCoreBlock.tsx`) идёт в том же расчёте: образцы входят в него и в отпечаток, а результат хранит пары, поэтому график против керна открывается без Python. Сдвиги увязки действуют только на образцы. Коэффициент меняется только кнопкой, поле `fitted` хранит его происхождение и прежнее значение.

- Спектр любого вида переводится в отдельные амплитуды в долях (`spectrumReader`) и запоминается на файл.
- `TrackMark` с полем `spectrum` — время на треке этого спектра, так нарисованы отсечки. Без поля это значение кривой.
- Сравнение двух моделей — источник с частью `with-<модель>`. Строки стоят на общих глубинах файла.

Совместная интерпретация ГИС (`openspec/changes/add-joint-log-model`) — вид `joint`, расчёт `src/models/jointModel.ts`. Читает от двух до четырёх кривых файла (ГК, плотность, нейтронный, акустика) и, если выбрано, сопротивление. Единицы страницы и порядок кривых заданы в `jointLogs`. Результат — рассчитанные кривые одного источника `log`: каждая кривая имеет постоянный номер из `order`, не рассчитанная остаётся пустой и в списках не предлагается. Иначе после смены настроек готовый график показал бы чужую кривую. Новые кривые добавляются только в конец. Рассчитанные кривые методов стоят в единицах файла и рисуются в одном масштабе с замером. Блок сравнения с керном `CoreCheck.tsx` общий с пористостью, но здесь керн переносится на глубины файла по увязке. Планшет с цепочкой берёт готовые кривые её моделей. Другие модели этот результат пока не читают, по пластам модель не считает.

Расчёт кривых по своим формулам (`openspec/changes/add-curve-calculator`) — вид `calculator`, папка `src/calculator/`, язык в Core: `curve_formula.py` и `curve_formula.ts`. Он считается сразу при чтении в `useModels.ts` (`calculatorOf`), поэтому записи результата у него нет: в проекте лежат текст, входы с единицами, величины и номера строк. Вход хранится как `curve:<номер>` или `model:<модель>:<номер кривой>`. Номер строки постоянен и переживает переименование, на него опираются треки, таблицы и другие расчёты; строка без результата оставляет пустую кривую на своём месте. Круг находит `findCircle`: выбор в списке недоступен, а файл с кругом не открывается. Если входная модель изменилась и ещё не пересчитана, расчёт показывает её прежний результат с отметкой «Устарело». Поле `division` называет разбивку для функций по пласту, поле `beds` — разбивку, отсчёты которой заменяют глубины. Модели берут строку расчёта как `model:<расчёт>:<номер>` через `supplyFor`. Отпечаток такого входа считается по самим значениям с точностью до семи цифр, поэтому правка текста без изменения чисел модель не пересчитывает. `findCircle` проходит и через модели.

Перечень моделей лежит в `src/models/catalog.ts`, страницу рисует `ModelCatalog.tsx`. Группа называет измерения, по которым считает модель. В дереве стоят только созданные модели, до первого полного расчёта с отметкой «не рассчитана» (описание изменения: `openspec/changes/add-model-catalog`).

Новая модель добавляет запись в каталог, вид в `ChartKind`, свою страницу, таблицы, окно теории и справку у каждого параметра.

### Ручная интерпретация

Папка `src/picking/`. Результаты принадлежат файлу LAS, а не графику, поэтому их видят все треки этой скважины.

- `layering.ts` описывает разбивку, породы, место перетаскиваемой границы и шаги отмены без React. Деление, слияние и притяжение берутся из Core: `log_picking.ts`.
- `useInterpretation.ts` держит разбивки сеанса и их историю, его подключает `useDataSession`. История в файл не попадает.
- `usePicking.ts` — состояние инструмента одной панели: режим, выбранное, притяжение, клавиши.
- `PickingOverlay.tsx` рисует границы и колонку поверх `TrackChart`. Пока границу тянут, её место хранится только здесь, кривые не перерисовываются. Сеанс меняется один раз, при отпускании.
- `readings.ts` описывает отсчёты разбивки: столбцы, ручные значения, расчёт по пластам. Расчётные значения не хранятся, а считаются из кривых и запоминаются на пласт, поэтому сдвиг границы пересчитывает два пласта. Ручное значение лежит в единице файла вместе с границами, при которых его выбрали.
- `ReadingLayer.tsx` рисует линии отсчётов поверх треков и двигает их. Место во время движения хранится только здесь.
- `readingTable.ts` строит таблицу отсчётов, `usePickedSources.ts` отдаёт её графикам как источник `picking:<разбивка>:<файл>`, рядом с таблицами моделей. Идентичность строки следует за пластом, а не за его номером. Номера полей не меняются, когда столбцы добавляют и убирают.
- Величины, их единицы, единицы показа, шкалы треков и системы единиц берутся из `src/geolab/units/dictionary.ts`. Studio не хранит своих множителей. Функция `unitRule` даёт множитель и сдвиг единицы, `unitConversion` — переход между двумя единицами, `applyRule` его применяет. `unitFactor` и `logUnitFactor` возвращают один множитель и отказывают для единиц со сдвигом, то есть для °C и °F. Для показа значений берите правило, а не множитель.
- Код своей единицы сам говорит, что она значит: `kgf/cm² = 98066.5 Pa`. Поэтому ей не нужен набор ни в Studio, ни в воркере, ни в Python. Человеку показывайте `unitLabel(code)`. Кривая LAS, единица которой понята через набор, получает при загрузке код с обозначением из файла.
- `WorkspaceUnits` — имя встроенной системы или копия своей. Единицу величины в ней даёт `systemUnit` из `workspace/unitSystem.ts`. У кривой трека `unit: null` означает «по системе», пустая строка — «как в файле»; шкала в обоих случаях хранится в единице файла. `TracksPanel` один раз переводит сохранённые треки в видимые (`drawnCurve`, `drawnCore`), настройки меняют сохранённые.
- Идентификатор своей величины сам называет размерность и встроенную основу: `own:<размерность>:<основа или пусто>:<ключ>`. Поэтому единицы известны без набора, в том числе в воркерах и в Python. Там, где модель или график ждёт встроенную величину, сравнивайте `baseQuantity(id)`.
- `src/dictionary/` хранит наборы: `set.ts` и `csv.ts` описывают слои, проверку, подсказку и файлы без React, `store.ts` пишет наборы в OPFS и ведёт отмену, `DictionaryPage.tsx` показывает страницу. У набора на диске один файл на ревизию. Запись идёт под общей блокировкой и отказывает, если на диске другая ревизия.
- `src/dictionary/lists.ts` описывает списки пород и горизонтов для набора и проекта: проверку, отличия и перенос выбранных. `listCsv.ts` читает их из CSV. `ListSection.tsx` — один редактор для страницы и окна над треками. Он правит черновик и сохраняет его целиком.
- Новый сеанс берёт списки активного набора, пока в нём нет источников. `describeChanges` не считает это правкой. Сохранение списка проекта (`saveRocks`, `saveUnits`) принимает замены удалённых записей и переносит их в прежние состояния разбивок, чтобы отмена не теряла породу.
- Имя величины дают `useQuantities().nameOf` и `choices`. Порядок: копия сеанса, активный набор, встроенный словарь. Копию использованных своих величин держит `Session` в `main.tsx`.
- `logs/sampleTable.ts` строит таблицу файла каротажа. Её источник называется так же, как файл, и отдаётся только при показе таблицы. Она хранится, пока открыт файл, поэтому правка пластов её не пересобирает. Строки совпадают со строками таблиц моделей каротажа.
- `matching.ts` описывает увязку файла: опорная кривая, наборы кривых с общими границами, интервалы керна. Увязка одна на файл LAS. Увязанные глубины считаются один раз на набор и не хранятся.
- `useMatching.ts` — состояние инструмента: что двигается, выбранная граница, сходство. `MatchLayer.tsx` рисует двигаемые кривые и керн на своём Canvas, а `TrackChart` их в это время не рисует. Сеанс меняется один раз, при отпускании.
- Исходные глубины остаются в `LogSource`. Треки и отсчёты получают увязанные через `matchedDepths` и `coreShift`. Модели читают глубины файла и показывают `MatchWarning`.
- `stratigraphy.ts` описывает горизонты проекта и кровли файла, `useStratigraphy.ts` хранит горизонт в руке, `StrataLayer.tsx` рисует колонку возраста и кровли, `StrataTable.tsx` повторяет всё без указателя. Список один на проект (`Interpretation.units`), кровли лежат по файлам (`Interpretation.strata`) и ссылаются на горизонт по идентичности, поэтому переименование действует во всех скважинах.
- Увязка и стратиграфия хранят по одному объекту на файл. Их изменение, отмена, удаление и возврат идут через `useFileObjects` в `useInterpretation.ts`.
- Графики отсчётов уходят вместе с разбивкой после подтверждения, отмена возвращает и их.
- Выбранный вариант хранит `ChartObject.layering`: нет значения — первый вариант файла, пустая строка — не показывать.

### Сохранение сеанса

Файл проекта хранит весь сеанс. Формат описан в [Portable project IO](project-io.md).

- `src/project/snapshot.ts` переводит сеанс в записи файла и обратно. Этот слой не знает о DuckDB. Новый вид объекта добавляют здесь, иначе он потеряется при сохранении.
- `src/adapters/project/session.ts` пишет и читает записи. Открытие заменяет сеанс целиком после проверки всего файла: `App` в `main.tsx` монтирует `Session` заново с новым снимком.
- Отметку «Не сохранено» даёт сравнение отпечатка сеанса. Настройки графиков сообщают об изменении через `useKept`. Активная вкладка и выделение изменением не считаются.
- `src/project/convert.ts` переводит файл версии 1 в снимок сеанса. Если у проекта есть то, чего нет на экранах, он открывается в прежнем окне `ProjectDock` с причиной.
- `src/adapters/recovery.ts` держит копию несохранённого сеанса в OPFS. Она хранит те же записи, что и файл проекта. Копией владеет вкладка, у которой есть её блокировка Web Locks.

## Local projects

The target workflow is to create or open a project, import local data or select public releases, analyze and calculate on-device, then export the project as a local file. The user can reopen that file in Studio and resume work in a later session. Studio projects belong to one user. Local project files, private datasets, and results remain on the user's device. Fetching public releases is a separate read flow.

The Studio project workflow and database schema are described in [Portable Studio projects](studio-projects.md).

## Локализация

Используйте действующий механизм переключения языка Studio и каталоги переводов. В новых сценариях храните подписи, подсказки, сообщения об ошибках и доступные имена элементов отдельно от состояния и научных данных. Используйте стабильные ключи, именованные подстановки и формы множественного числа. Для отсутствующего перевода предусмотрите запасной язык.

Смена языка должна сохранять открытый проект, раскладку, фильтры, выделение и выбранные единицы. Локаль может менять формат отображения чисел и дат. Исходные значения, явные настройки импорта, научные идентификаторы и единицы хранения от неё не зависят. При проверке интерфейса учитывайте длинные переводы и читаемость на обоих поддерживаемых языках.

## Visual system

Use Blueprint Core, Icons and Table where suitable; one primary UI library. Centralize design tokens and theme adapters for Blueprint, Dockview and ECharts. Proposed starting defaults: Inter/system fallback, 13–14 px text, small spacing, restrained borders, minimal shadows, neutral slate with blue accent and semantic warning/error colors. Tune for legibility and accessibility; color alone never conveys selection or quality. Provide light and dark theme, export-friendly chart styling and keyboard navigation. Do not copy Petrel branding.

## Workspace

Use Dockview for tabs, split/dock/resize and layout serialization. Start with crossplot, histogram, curve plot and data table; panel instances have independent configuration and stable IDs. Add/close/move/resize panels; expand and restore where supported. Floating/pop-out panels are deferred until tested. Use ECharts for scientific charts with explicit quantities, units, scale and missing-data handling.

Keep dataset/source, query/selection, workspace, and panel settings distinct. Source -> dataset/release -> reproducible selection -> workspace. Shared filters and linked highlighting should operate via stable namespaced entity IDs and explicit entity relationships, not visual row offsets. A selected sample may map to multiple experiments/curve points; do not infer matches. Separate temporary selection, persistent filters and saved groups. Allow independent panel queries/scopes where needed.

Persist versioned workspace JSON (dataset/release references, query, filters, panel configuration, dock layout, schema version). Do not persist raw scientific datasets or credentials in layout storage. Start local-first with graceful reset/recovery and explicit export/import later. Shared workspaces and multi-user server persistence need their own approved spec. Plan templates: general petrophysics, capillary analysis, QA and model comparison.

## Boundaries and dependencies

Studio calls Core through a local browser adapter for scientific models and data operations. Studio owns file selection, import mapping controls, workspace state and visual presentation. Shared validation and transformations belong to Core.

React/TypeScript/Vite remain the frontend foundation; ECharts is already in the active Data Explorer branch. Keep Python numerical core, data adapters, query logic, panel registry and UI shell separate. Blueprint Table is a candidate for scientific tables; measure virtualized performance and keyboard behavior before replacing existing tables. React Router and Zustand are candidates for routing and workspace state; React Hook Form/TanStack Query are optional, not required upfront. Do not introduce all dependencies at once.

## Delivery sequence

1. App shell and Blueprint migration with functional parity and route compatibility.
2. Separate data workflows and improve navigation/import/database/source views.
3. Dockview workspace and reusable panel registry.
4. Linked selection and query/identity semantics.
5. Versioned local workspace persistence, templates and reproducibility.
6. Scientific tools, model comparison and future extensions.

Existing Data Explorer PR must be reconciled before applying shell changes. No database redesign or new infrastructure is implied by this decision.

## Shell implementation notes

Studio keeps the lightweight routing adapter in `src/routes.ts`. Pages stay mounted while hidden, and each dataset visited in `/workspace` keeps its own mounted charts, so moving through the tree preserves chart settings. Named subsets carry independent filters and can be overlaid with explicit unit mapping. The object tree uses its own markup, because the Blueprint `Tree` component provides no ARIA tree roles or keyboard navigation. Theme, panel width and collapsed state are stored locally and contain no measurement data. Scientific chart canvases retain a light plotting palette in both interface themes. Detached windows follow the surrounding UI theme.
