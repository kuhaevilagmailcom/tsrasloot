// =============================================
//  Озеро «Рыбалки» в 3D: вода, небо, облака, дальний берег, солнце, мостки, свет, круги, всплески, бурун.
//  Лето, вид от первого лица с мостков. Стиль наклейки, как у уточки: чистые насыщенные заливки, резкие блики,
//  две ступени света вместо плавной тени. Снасть, камеру и улов ведёт fishing-scene3d.js.
//
//  ── Файлы ──
//  Вода разнесена по файлам. Здесь ядро, общее для всех: краски FISHING_WATER3D_TONES и числа FISHING_WATER3D_LOOK, сборщик граней,
//  конструктор (uniform, порядок сборки), кадр (update), качество, интерфейс для сцены, свет, общие куски шейдеров (_glslTones,
//  _glslNumbers, _glslEdges, склейка _glslBackdrop). Части, у каждой своя зона картинки: fishing-water3d-surface.js поверхность воды,
//  рябь и снимок отражения; fishing-water3d-shallows.js дно и предметы у мостков; fishing-water3d-shore.js дальний берег, настоящий
//  и рисованный; fishing-water3d-sky.js небо, солнце и облака; fishing-water3d-fx.js круги, всплески, пятна и капли;
//  fishing-water3d-wake.js бурун и тело под водой. Часть это класс с методами; FishingWater3D.assemble один раз переносит их в прототип
//  воды, дальше класс работает как написанный одним файлом. Файлы приходят в любом порядке; не пришла любая часть: конструктор
//  бросает ошибку, а сцена до него не доходит и остаётся в 2D. Кто что правит: devtools/FISHING-POLISH.md.
//
//  ── Тона, FISHING_WATER3D_TONES ниже: по ним подбираются краски улова, лески и удилища ──
//  Небо           зенит #2a8ff0, середина #58c1ff, у горизонта #c4f0ff. Облака #ffffff, теневой бок #aed5fa, низ #8abdeb
//  Солнце         ядро #fffbe0, ободок диска #ffd95c, кольцо и лучи #ffe88a, тёплый воздух вокруг #ffedd9. Стоит впереди слева и низко: азимут −10° (от −Z к +X), высота 5,8°
//  Дальний берег  настоящий: краски набора shore.glb (хвоя, листва, стволы) плюс воздух #a9dcf5, луг #8fdc5a, пляж #f3e6a0.
//                 Рисованный (упрощённое качество и пока набор в пути): картина настоящего в тех же красках, своих тонов у него нет
//  Вода           у мостков #3fe3cf (сквозь неё видно песок #eedca0), дальше #12b6ea, глубокая #0b7ad4,
//                 к горизонту светлеет до дымки #c9f0ff. Блики #ffffff, на солнечной дорожке #fff4b8, пена #f6fffb
//  Мостки         доска #e8ab5e и #dc9a4e, торец #b9733a, столб #a8693a, спил #f0c98a, камни #a39b86
//  Зелень         кувшинка #3fc45a с бликом #86e06a, цветок #ffffff и #ff9ec4, серединка #ffd527, камыш #5cc84e, початок #8a4f2a
//  Свет           основной тёплый #fff1c4, небо #cfeeff, отсвет снизу #8fdc9a, подсветка от камеры #bfe4ff.
//                 Тень не чёрная: это та же краска, умноженная примерно на 0,62 и чуть синее
//  Что из этого следует. Фон почти весь сине-бирюзовый и зелёный, поэтому улов читается в тёплых красках: жёлтый, оранжевый,
//  красный, розовый, кремовый, с тёмным контуром того же тона, как у уточки (#ffd527 с контуром #fa9016). Голубого, бирюзового
//  и травяного зелёного в улове лучше избегать. Леска над водой светлая (#fffdf0), над небом её видно хуже: там она короткая.
//  Удилище тёплое тёмное (#5a3320) с жёлтыми кольцами (#ffd527), поплавок красный с белым, как на значке игры.
//
//  ── Координаты и числа ядра ──
//  Правая система, Y вверх, метр. Вода в плоскости y = 0, озеро это круг радиусом FISHING_WATER3D_LOOK.far (110) с центром в начале
//  координат, взгляд вдоль −Z. Высота глаз, берег, ширина коридора улова и места заброса задаёт ядро (FISHING_WORLD в fishing-scene.js).
//  Сцена передаёт их опциями конструктора, свои значения (FISHING_WATER3D_LOOK.world) только запасные и равны ядру:
//  eyeY     высота глаз над водой, 1,5. От неё считаются отражение берега и рисованный берег
//  shoreZ   где на оси Z берег ядра, место у мостков, куда доводят улов: −1,2, то есть −near ядра. Торец настила ставится
//           на 0,35 м ближе к игроку (look.pier.end = shoreZ + 0,35 = −0,85), чтобы улов не уходил под доски
//  veer     метров вбок на метр дальности при полном уводе, 0,25. Коридор |x| < veer |z| + 0,35 свободен от предметов
//  farZ     дальний предел улова на оси Z, −11,2
//  spots    места заброса: массив z или объектов с полем z, по умолчанию −5,7, −7,7, −9,7. farZ и spots пока только
//           хранятся в look.world: коридор улова свободен по всей длине и без них
//  Всё, что стоит в воде у мостков, расставлено от этих чисел: сдвинуло ядро берег или расширило коридор, предметы едут вместе с ними.
//  Мостки: настил на высоте pier.top (0,42), ширина pier.width (1,8), виден внизу поля, когда оно высокое. Кромка воды позади
//  игрока у z ≈ 1,3, дно уходит вниз: 0,5 м под концом настила, 1 м на z = −3, 2 м на z = −7. В кадре по сторонам коридора: два
//  старых столба слева (x ≈ −1,1, z ≈ −2,5 и −3,9), валун справа (x ≈ 1,4, z ≈ −3), кувшинки и камыш от z = −4,5 до −13.
//  Камера сцены: 52° по ширине поля, в покое наклон 12,5° и верх поля на высоте 13,5°. В ожидании и борьбе она наезжает
//  (до 1,85, тогда в стороны видно на 14,8°) и наклоняется за уловом: верх поля от 9° на низком поле до 20° на высоком, а у самого
//  берега небо уходит из кадра. Поэтому солнце низкое, а облака стоят от 4° до 20°. Камере нужны near 0,1 и far не меньше 800:
//  холмы лежат до 260 м, облака от 330 до 780 м (у сцены far 900).
//
//  ── Как подключить ──
//  const water = new FishingWater3D(THREE, { quality, lite, still, eyeY, shoreZ, farZ, veer, spots, redraw });
//  scene.add(water.group);                 // в группе всё: вода, небо, берег, мостки, зелень, свет, эффекты
//  каждый кадр: const busy = water.update(dt, state);  renderer.render(scene, camera);
//  Фон сцены и scene.fog не нужны: небо закрывает весь экран, дымка уже в красках. Для своих дальних предметов есть water.fog
//  (THREE.Fog в цвет дымки), он не назначен сцене сам. Ещё опции: decor: false без зелени и камней, pier: { end, width, top },
//  seed, shore: false без настоящего берега (всегда рисованный).
//  redraw: функция без аргументов, новая и необязательная. Вода зовёт её, когда набор берега догрузился и ей нужен кадр вне очереди
//  (у сцены это host.redraw). Без неё берег встанет при первом же своём кадре: в покое, где кадров нет, это значит на следующем забросе.
//
//  ── Что есть у объекта ──
//  group                           THREE.Group, добавить в сцену один раз
//  look                            числа озера: look.world (числа ядра, с которыми вода собрана), look.pier и остальное. Сцена читает
//                                  отсюда место солнца на небе (sunAzimuth, sunElevation, sunSize, градусы) и может взять look.rimDir:
//                                  откуда светить контровым светом, со стороны нарисованного солнца, (−0,55, 0,6, −0,58)
//  sun                             Vector3, куда смотреть, чтобы увидеть основной свет: (−0,5, 0,8, 0,3) до нормировки. Для своих
//                                  материалов сцены. Это не то место, где солнце нарисовано на небе, см. «Свет»
//  lights                          { sky, key, fill }: свет сцены, лежит в group. См. «Свет»
//  fog                             THREE.Fog в цвет дымки, по желанию
//  under                           как показать своё тело под водой, см. «Тело под водой»
//  update(dt, state)               dt в секундах. Двигает волны и эффекты. Возвращает true, пока идёт свой эффект (круг, всплеск,
//                                  бурун) или встаёт на место берег: такие кадры нужны все. false значит покой, см. «Покой». Из state
//                                  читается только still: булево значение включает и выключает «меньше движения» на ходу
//  ripple(position, strength, kind) круг на воде в точке (берутся x и z). strength от 0,2 до 2, обычно 1: поплавок встал 1,
//                                  подёргивание перед рывком 0,4–0,6. kind по желанию: 'dive' воронка под кругом (нырок
//                                  поплавка), 'soft' тихий бледный круг без изгиба отражения
//  splash(position, size)          всплеск: брызги, пена и три круга. size от 0,3 до 2,5: заброс 0,6, рывок 1, улов вылетает 1,5–2
//  wake(position, direction, strength, out)  след за уловом. Звать каждый кадр, пока улов тянут: position где тело режет воду,
//                                  а пока оно в глубине, где в воду входит леска; direction куда тело плывёт (x, z), длина вектора от 0,2 до 4
//                                  читается как длина тела в метрах; strength от 0 до 1 сила хода, выше 1,2 удар хвостом в точке position (один
//                                  на вызов, out тогда его сила); out от 0 до 1: насколько тело вышло из воды. Что и как часто ставить
//                                  (круги от лески, дуги следа, венец капель), модуль решает сам, см. шапку fishing-water3d-wake.js
//  heightAt(x, z)                  высота длинной волны в точке, метры, в пределах ±0,022: по ней можно качать поплавок
//  setQuality(level, lite)         'full' или 2: полное; 'simple', 1 или 0: упрощённое; 'still': «меньше движения» с полной картинкой,
//                                  а при lite = true с упрощённой. Смена между полным и упрощённым пересобирает шейдер воды
//                                  (один раз, заметная пауза на слабом телефоне), повтор того же уровня ничего не стоит
//  setStill(flag)                  то же, что state.still
//  shoreState                      где сейчас настоящий берег: idle, loading, built, warming, warm, shown, none или off, см. «Берег»
//  idleFrameMs                     сколько миллисекунд можно ждать между кадрами в покое: 33, 50 или Infinity
//  pixelRatio                      какую плотность холста стоит дать рендереру на этом качестве, уже с учётом devicePixelRatio
//  dispose()                       отдать геометрию, материалы и текстуры. Группу из сцены убирает сцена
//  Сборка по шагам (необязательно): опция staged: true оставляет сборку озера генератором в поле raising: тот, кто создал воду, ведёт
//  его до конца кусками между кадрами и только потом берёт group и зовёт методы. Опция chore(шаги, ошибка): кому отдать долгую работу
//  после сборки (набор берега), тоже генератором. settle(renderer): генератор работы, которая иначе пришлась бы на первый кадр
//  (картина рисованного берега, заливка текстур). Без этих опций и вызовов всё идёт одним куском, как прежде
//
//  ── Свет: его видят удилище и улов ──
//  lights.sky   HemisphereLight, сверху #cfeeff, снизу #8fdc9a, сила 2,1: основная заливка, тени от неё цветные и светлые
//  lights.key   DirectionalLight #fff1c4, сила 2,4, светит слева сверху и чуть из-за спины: на свет смотрит (−0,5, 0,8, 0,3),
//               это же направление лежит в поле sun
//  lights.fill  DirectionalLight #bfe4ff, сила 0,9, от камеры справа: на свет смотрит (0,5, 0,35, 0,8)
//  Солнце на небе нарисовано впереди слева и низко, а основной свет поднят и сдвинут к камере нарочно: так сторона улова
//  и снасти, обращённая к игроку, освещена, а не уходит в тень. Сторона та же, левая, поэтому глазу это не мешает.
//  У дальнего берега свет свой, сильнее сбоку, с той же левой стороны: на свет смотрит (−0,78, 0,6, 0,06), look.shoreLight.
//  У облаков свет задан не в мире, а относительно взгляда на ком (вправо, вверх, к игроку): (−0,27, 0,84, 0,47), look.cloudLight. Солнце переставляется вместе со всем,
//  что от него зависит: sunAzimuth и четыре направления света лежат рядом в FISHING_WATER3D_LOOK, берег зеркалится по знаку азимута.
//  Теней от предметов нет. Силы подобраны под обычные материалы three (Lambert, Toon, Standard) без тональной кривой
//  (renderer.toneMapping = NoToneMapping) и с выводом в sRGB: проверено на шарах цвета уточки. Материалы самого модуля свет
//  сцены не читают, у них та же схема внутри; они пишут цвет прямо в sRGB и в тональную кривую не попадают.
//
//  ── Как устроена вода ──
//  Поверхность (один проход, рябь, блики, отражение, прозрачность у мостков) описана в шапке fishing-water3d-surface.js.
//  Порядок отрисовки: берег, дно и мостки идут обычными непрозрачными предметами, вода в непрозрачном проходе с renderOrder 5
//  и смешиванием, небо с renderOrder 6, облака с 6,5 (со смешиванием, глубину не пишут). Непрозрачные предметы сцены с renderOrder меньше 5 рисуются до воды; прозрачные
//  рисуются после и глубину воды учитывают. Круги и пена воды лежат на y = 0,012 с renderOrder 7, капли с renderOrder 8.
//
//  ── Берег: настоящий и рисованный ──
//  Расстановка, настоящий берег из набора shore.glb, его шаги (shoreState), снимок отражения и рисованный берег описаны
//  в шапке fishing-water3d-shore.js.
//
//  ── Облака ──
//  Тела облаков, их расклад, свет, ход и рисунок для отражения, а также солнце на небе описаны в шапке fishing-water3d-sky.js.
//
//  ── Тело под водой: для сцены ──
//  Поле under: как сцене показать тело улова под водой и как подключить его к своему материалу, описано в шапке fishing-water3d-wake.js.
//
//  ── Качество ──
//  full     всё: крупная и мелкая рябь, блики и штрихи, отражение берега и облаков, прозрачность у мостков и дно с камнями, пена вокруг столбов,
//           валуна и камыша, круги гнут отражение, настоящий берег (161 экземпляр, 10 вызовов, 36 тысяч треугольников).
//           5 выборок текстур на точку воды (две ряби, облака, снимок берега, карта глубины; пока настоящий берег проявляется,
//           ещё картина рисованного), 1 на точку неба. Дно под прозрачной водой рисуется вторым слоем и берёт ещё 2 выборки ряби
//           на свой свет; столько же берёт свет воды на точку тела улова (на упрощённом 1)
//  simple   одна крупная рябь, блики и штрихи по ней, отражение неба и картины рисованного берега (облаков в отражении нет), вода непрозрачная, дна, камней
//           и пены у предметов нет, песок и свет на нём подмешаны в цвет воды, брызг вдвое меньше, берег рисованный, набор
//           не грузится. 3 выборки на точку воды (рябь, ещё одна её выборка на свет на песке и картина берега). Для слабых устройств
//  Облака на обоих качествах одни и те же, телами (1 вызов, 304 треугольника): при смене качества небо не меняется
//  still    «меньше движения»: волны, облака, лучи и зелень стоят, круг и всплеск появляются и гаснут на месте без разлёта
//           и брызг. Это не уровень картинки, а признак поверх него: options.still, state.still или setStill
//  Сборка при старте: текстуры и геометрия, в том числе облака, считаются в конструкторе. Берег собирается позже, когда придёт набор, отдельной
//  задачей вне кадра; снимок отражения занимает один кадр.
//
//  ── Покой ──
//  Вода живая, но медленная. Когда update вернул false и у сцены своего движения нет, хватает кадра раз в idleFrameMs:
//  30 кадров в секунду на full, 20 на simple. На still картинка не меняется вовсе: один кадр и тишина до следующего события.
//  Скрытую вкладку и уход с экрана ведёт сцена: модуль своих таймеров и requestAnimationFrame не заводит.
//
//  ── Что нельзя ──
//  Имена верхнего уровня только с приставкой FISHING_WATER3D или FishingWater3D: файлы игры делят одну область имён.
//  Модуль не знает, что на крючке, и не должен отличаться от заброса к забросу.
// =============================================

const FISHING_WATER3D_TONES = {
    skyTop: '#2a8ff0',
    skyMid: '#58c1ff',
    skyLow: '#c4f0ff',
    sun: '#fffbe0',
    sunHalo: '#ffe88a',
    sunAir: '#ffedd9',
    sunRim: '#ffd95c',
    cloud: '#ffffff',
    cloudShade: '#aed5fa',
    cloudDeep: '#8abdeb',
    air: '#a9dcf5',
    waterShallow: '#3fe3cf',
    waterMid: '#12b6ea',
    waterDeep: '#0b7ad4',
    haze: '#c9f0ff',
    foam: '#f6fffb',
    glint: '#ffffff',
    glintSun: '#fff4b8',
    drop: '#7fd8f5',
    sand: '#eedca0',
    sandDeep: '#d9cf9c',
    stone: '#a39b86',
    stoneLit: '#d3c9aa',
    grass: '#7cd456',
    beach: '#f3e6a0',
    beachShade: '#d6c68c',
    meadow: '#8fdc5a',
    meadowShade: '#52b262',
    slope: '#62c868',
    slopeShade: '#3a9a66',
    plank: '#e8ab5e',
    plankAlt: '#dc9a4e',
    plankEdge: '#b9733a',
    post: '#a8693a',
    postTop: '#f0c98a',
    rope: '#f6e9c8',
    pad: '#3fc45a',
    padLit: '#86e06a',
    petal: '#ffffff',
    petalPink: '#ff9ec4',
    pollen: '#ffd527',
    reed: '#5cc84e',
    reedDark: '#2f9a48',
    cattail: '#8a4f2a',
    lightKey: '#fff1c4',
    lightSky: '#cfeeff',
    lightGround: '#8fdc9a',
    lightFill: '#bfe4ff',
};

const FISHING_WATER3D_LOOK = {
    // Радиус озера: на нём стоит рисованный берег, настоящий везде ближе
    far: 110,
    // Числа ядра (FISHING_WORLD в fishing-scene.js), запасные: сцена передаёт свои опциями eyeY, shoreZ, farZ, veer, spots.
    // eye высота глаз, shore где на оси Z берег ядра (туда доводят улов), far дальний предел улова по Z,
    // veer метров вбок на метр дальности, spots места заброса по Z
    world: { eye: 1.5, shore: -1.2, far: -11.2, veer: 0.25, spots: [-5.7, -7.7, -9.7] },
    // Солнце: азимут от −Z к +X и высота, градусы. Стоит слева от середины кадра (справа вверху поля шкала натяжения) и низко,
    // в просвете над дальним берегом, где лес и холмы нарочно ниже. Камера сцены в покое видит небо до высоты 13,5° и на 26°
    // в стороны, на самом сильном наезде на 14,8° в стороны: диск с лучами остаётся в кадре целиком.
    // Берег задуман для солнца справа: при отрицательном азимуте он весь ставится зеркально, см. _shoreRadius
    sunAzimuth: -10,
    sunElevation: 5.8,
    sunSize: 1.25,
    // Основной свет и подсветка: куда смотреть, чтобы увидеть источник. shoreLight: свет для дальнего берега, сильнее сбоку,
    // с той же левой стороны, где солнце на небе: у крон виден широкий теневой бок. cloudLight: свет для облаков, задан не в мире,
    // а относительно взгляда на ком [вправо, вверх, к игроку]: слева, сверху и немного спереди. У каждого кома белые верх и левый бок,
    // тень справа снизу, и так на любом азимуте и высоте: облако плывёт, а свет на нём не меняется.
    // rimDir: откуда контровой свет на снасти и улове у сцены, со стороны нарисованного солнца; сама вода его не читает
    keyDir: [-0.5, 0.8, 0.3],
    fillDir: [0.5, 0.35, 0.8],
    shoreLight: [-0.78, 0.6, 0.06],
    cloudLight: [-0.27, 0.84, 0.47],
    rimDir: [-0.55, 0.6, -0.58],
    // Мостки. end: торец настила, запасной; на деле он ставится в pierGap метрах перед берегом ядра, чтобы улов не уходил под настил
    pier: { end: -0.85, back: 3.4, width: 1.8, top: 0.42, plank: 0.17 },
    pierGap: 0.35,
    // Берег позади: кромка воды z = shoreZ − shoreCurve * x², дно уходит вниз как slope * d + bend * d²
    shoreZ: 1.3,
    shoreCurve: 0.04,
    bedSlope: 0.15,
    bedBend: 0.012,
    depthMax: 4,
    // Карта у мостков для шейдера воды: глубина и близость предметов. Левый дальний угол, сторона в метрах, сторона в точках.
    // 512 точек это 4,7 см на точку: при 256 пенный воротник у столба радиусом 7,5 см выходил гранёным
    map: { x: -12, z: -20, size: 24, cells: 512 },
    // Пена держится на таком расстоянии от предмета, метры
    foamReach: 0.6,
    // Рисованный дальний берег: высота над водой на круге радиусом far, которой отвечает верх его картины, метры. Самое высокое
    // на вид дерево расстановки достаёт до 24 м. Размер холста и его ширина по азимуту: FISHING_WATER3D_PAINT в fishing-water3d-shore.js
    silMax: 28,
    // Облака. cloudRepeat: сколько раз их набор повторяется по кругу (3 значит сектор 120°, камера видит не больше 70°).
    // cloudLow и cloudHigh: тангенс высоты нижнего и верхнего края рисунка облаков для отражения, cloudMap его размер в точках.
    // cloudDrift: скорость хода в долях сектора в секунду (0,00105 это 7,6° в минуту, справа налево).
    // cloudAir: дымка [ближе этого расстояния её нет, дальше этого она полная, сколько в полной цвета неба]
    cloudRepeat: 3,
    cloudLow: 0.02,
    cloudHigh: 0.44,
    cloudMap: [512, 128],
    cloudDrift: 0.00105,
    cloudAir: [420, 900, 0.5],
    // Настоящий берег. shoreFile: набор деревьев. shoreSector: на сколько радиан в каждую сторону от −Z он стоит (дальше
    // остаётся рисованный, камера туда не смотрит: в покое она видит на 26° в стороны, в борьбе у берега не дальше 35°, а рисованный
    // начинается с 41°). shoreFade: за сколько секунд он проявляется на месте рисованного.
    // air: как быстро даль уходит в голубой воздух, на метр
    shoreFile: '/static/assets/fishing/models/shore.glb',
    shoreSector: 0.85,
    shoreFade: 0.7,
    shoreSeed: 7411,
    air: 0.0027,
    // Отражение берега: один раз снимается в текстуру из точки под глазами, зеркальной относительно воды. side: тангенс половины
    // угла снимка по ширине (0,8 это ±38,7°: камера в борьбе у берега видит не дальше 35°, ещё градус уходит на качание отражения).
    // low: тангенс нижнего края (отражённый луч ниже горизонта не уходит), high: выше какого тангенса верхний край не поднимается;
    // сам он ставится по макушке самого высокого на вид дерева. points: сколько в снимке точек, стороны подбираются под окно так, чтобы
    // точка была квадратной (около 2760×430); вместе с уменьшенными копиями это 6,3 МБ памяти видеочипа. См. _bakeSetup
    // в fishing-water3d-surface.js
    bake: { points: 1180000, side: 0.8, low: 0, high: 0.46 },
    // Запас эффектов: пятен на воде и капель
    decals: 96,
    drops: 80,
    gravity: 7,
    // Длинная волна: два набора (kx, kz, высота в метрах, скорость фазы). По ней же считает heightAt
    swell: [[0.9, 0.5, 0.012, 0.9], [-0.4, 1.1, 0.010, -1.1]],
};

class FishingWater3DShapes {
    /** Собирает одну геометрию из плоских граней: у каждой вершины цвет и покачивание (изгиб, подъём, фаза). */
    constructor() {
        this.pos = [];
        this.col = [];
        this.sway = [];
    }

    tri(a, b, c, color, sa = null, sb = null, sc = null) {
        this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        this.col.push(color[0], color[1], color[2], color[0], color[1], color[2], color[0], color[1], color[2]);
        for (const s of [sa, sb, sc]) this.sway.push(s ? s[0] : 0, s ? s[1] : 0, s ? s[2] : 0);
    }

    quad(a, b, c, d, color, sway = null) {
        this.tri(a, b, c, color, sway, sway, sway);
        this.tri(a, c, d, color, sway, sway, sway);
    }

    /** Брусок со сторонами вдоль осей, повёрнутый вокруг Y на turn. */
    box(cx, cy, cz, sx, sy, sz, top, side, turn = 0) {
        const cos = Math.cos(turn), sin = Math.sin(turn);
        const at = (x, y, z) => [cx + x * cos + z * sin, cy + y, cz - x * sin + z * cos];
        const hx = sx / 2, hy = sy / 2, hz = sz / 2;
        this.quad(at(-hx, hy, -hz), at(-hx, hy, hz), at(hx, hy, hz), at(hx, hy, -hz), top);
        this.quad(at(-hx, -hy, hz), at(hx, -hy, hz), at(hx, hy, hz), at(-hx, hy, hz), side);
        this.quad(at(hx, -hy, -hz), at(-hx, -hy, -hz), at(-hx, hy, -hz), at(hx, hy, -hz), side);
        this.quad(at(hx, -hy, hz), at(hx, -hy, -hz), at(hx, hy, -hz), at(hx, hy, hz), side);
        this.quad(at(-hx, -hy, -hz), at(-hx, -hy, hz), at(-hx, hy, hz), at(-hx, hy, -hz), side);
    }

    /** Гранёный столб от y0 до y1 с радиусами r0 и r1, сверху крышка. */
    prism(cx, cz, y0, y1, r0, r1, sides, side, top, phase = 0) {
        for (let i = 0; i < sides; i++) {
            const a = phase + (i / sides) * Math.PI * 2, b = phase + ((i + 1) / sides) * Math.PI * 2;
            const ax = Math.cos(a), az = Math.sin(a), bx = Math.cos(b), bz = Math.sin(b);
            this.quad([cx + ax * r0, y0, cz + az * r0], [cx + ax * r1, y1, cz + az * r1], [cx + bx * r1, y1, cz + bz * r1], [cx + bx * r0, y0, cz + bz * r0], side);
            if (top) this.tri([cx, y1, cz], [cx + bx * r1, y1, cz + bz * r1], [cx + ax * r1, y1, cz + az * r1], top);
        }
    }

    build(THREE) {
        const count = this.pos.length / 3;
        const normal = new Float32Array(count * 3);
        const p = this.pos;
        for (let i = 0; i < count; i += 3) {
            const o = i * 3;
            const ux = p[o + 3] - p[o], uy = p[o + 4] - p[o + 1], uz = p[o + 5] - p[o + 2];
            const vx = p[o + 6] - p[o], vy = p[o + 7] - p[o + 1], vz = p[o + 8] - p[o + 2];
            let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
            const len = Math.hypot(nx, ny, nz) || 1;
            nx /= len; ny /= len; nz /= len;
            for (let k = 0; k < 9; k += 3) {
                normal[o + k] = nx;
                normal[o + k + 1] = ny;
                normal[o + k + 2] = nz;
            }
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
        geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
        geometry.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(this.col), 3));
        geometry.setAttribute('aSway', new THREE.BufferAttribute(new Float32Array(this.sway), 3));
        geometry.computeBoundingSphere();
        return geometry;
    }
}

// Части воды, у каждой свой файл и своя зона волны шлифовки (devtools/FISHING-POLISH.md, «Карта файлов»): fishing-water3d-surface.js поверхность
// и отражение, fishing-water3d-shallows.js дно и передний план, fishing-water3d-shore.js дальний берег, fishing-water3d-sky.js небо и облака,
// fishing-water3d-fx.js круги, всплески и капли, fishing-water3d-wake.js бурун и тело под водой. Файлы приходят в любом порядке,
// поэтому класс части ищется по имени в момент сборки, см. FishingWater3D.assemble
const FISHING_WATER3D_PARTS = [
    () => (typeof FishingWater3DSurface === 'function' ? FishingWater3DSurface : null),
    () => (typeof FishingWater3DShallows === 'function' ? FishingWater3DShallows : null),
    () => (typeof FishingWater3DShore === 'function' ? FishingWater3DShore : null),
    () => (typeof FishingWater3DSky === 'function' ? FishingWater3DSky : null),
    () => (typeof FishingWater3DFx === 'function' ? FishingWater3DFx : null),
    () => (typeof FishingWater3DWake === 'function' ? FishingWater3DWake : null),
];

class FishingWater3D {
    static clamp(value, min, max) {
        return Math.min(max, Math.max(min, value));
    }

    static rgb(hex) {
        const n = parseInt(hex.slice(1), 16);
        return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
    }

    static shade(color, k) {
        return [color[0] * k, color[1] * k, color[2] * k];
    }

    /** Повторяемые случайные числа: озеро одно и то же при каждом входе. */
    static rng(seed) {
        let s = seed >>> 0;
        const next = () => {
            s = (s + 0x6D2B79F5) >>> 0;
            let t = s;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        // Пропустить count чисел разом
        next.skip = (count) => {
            s = (s + Math.imul(count, 0x6D2B79F5)) >>> 0;
        };
        return next;
    }

    /** Плотность холста, с которой цена воды остаётся разумной. */
    static pixelRatioFor(quality) {
        const device = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
        return Math.min(device, quality === 'full' ? 2 : 1.5);
    }

    /**
     * Вода разнесена по файлам: методы частей (FISHING_WATER3D_PARTS) один раз переносятся в прототип этого класса, после этого
     * класс такой же, каким был одним файлом. Ответ false: какая-то часть не пришла или не разобралась, воды тогда нет.
     */
    static assemble() {
        if (FishingWater3D.whole) return true;
        const parts = FISHING_WATER3D_PARTS.map(find => find());
        if (parts.includes(null)) return false;
        for (const part of parts) {
            for (const name of Object.getOwnPropertyNames(part.prototype)) {
                if (name === 'constructor') continue;
                // Одно имя в двух файлах: второй метод молча заменил бы первый
                if (Object.prototype.hasOwnProperty.call(FishingWater3D.prototype, name)) console.error(`[FishingWater3D] метод ${name} из ${part.name} уже есть у воды: имена методов в частях не должны повторяться`);
                Object.defineProperty(FishingWater3D.prototype, name, Object.getOwnPropertyDescriptor(part.prototype, name));
            }
        }
        FishingWater3D.whole = true;
        return true;
    }

    constructor(THREE, options = {}) {
        if (!FishingWater3D.assemble()) throw new Error('части воды не загружены');
        this.THREE = THREE;
        // Числа ядра приходят опциями; свои только запасные. От них ставятся торец мостков, всё, что стоит в воде, и вид дальнего берега
        const base = FISHING_WATER3D_LOOK.world;
        const number = (value, fallback) => (value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) ? Number(value) : fallback);
        const world = {
            eye: number(options.eyeY, base.eye),
            shore: number(options.shoreZ, base.shore),
            veer: number(options.veer, base.veer),
            far: number(options.farZ, base.far),
            spots: (Array.isArray(options.spots) ? options.spots : base.spots).map(spot => number(spot?.z ?? spot, NaN)).filter(Number.isFinite),
        };
        const pier = { ...FISHING_WATER3D_LOOK.pier, end: world.shore + FISHING_WATER3D_LOOK.pierGap, ...(options.pier || {}) };
        this.look = { ...FISHING_WATER3D_LOOK, world, pier };
        this.tones = {};
        for (const [name, hex] of Object.entries(FISHING_WATER3D_TONES)) this.tones[name] = FishingWater3D.rgb(hex);
        this.decor = options.decor !== false;
        this.seed = options.seed ?? 20261112;
        this.random = FishingWater3D.rng(this.seed);

        this.group = new THREE.Group();
        this.group.name = 'FishingWater3D';
        this.time = 0;                // часы волн: на still стоят
        this.fx = 0;                  // часы эффектов: идут всегда
        this.busyUntil = 0;
        this.quality = '';
        this.still = Boolean(options.still);
        this.idleFrameMs = 33;
        this.pixelRatio = 1;
        this.decalNext = 0;
        this.dropNext = 0;
        this.rippleNext = 0;
        this.rippleUntil = 0;         // до какого мига по часам эффектов хоть один круг ещё гнёт отражение
        this.wakeAt = -1;
        this.wakeCount = 0;
        this.textures = [];
        this.materials = [];
        this.geometries = [];
        this.dead = false;
        // Берег: idle ещё не нужен, off не нужен вовсе, loading набор в пути, none не пришёл (остаётся рисованный), built собран,
        // warming собираются шейдеры, warm ждёт кадра для снимка отражения, shown стоит на месте
        this.shoreState = 'idle';
        this.shoreOption = options.shore;
        this.shore = null;
        this.shoreMeshes = [];
        this.shoreCount = 0;
        // Сколько миллисекунд заняли сборка берега из набора и снимок отражения: для замеров
        this.shoreMs = { build: 0, bake: 0 };
        this.bakeTarget = null;
        this.redraw = typeof options.redraw === 'function' ? options.redraw : null;

        const look = this.look;
        // Солнце слева: берег ставится зеркально, мыс уходит направо
        this.flip = look.sunAzimuth < 0 ? -1 : 1;
        const az = look.sunAzimuth * Math.PI / 180, el = look.sunElevation * Math.PI / 180;
        this.sunDir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
        this.keyDir = new THREE.Vector3(...look.keyDir).normalize();
        this.sun = this.keyDir.clone();
        const sunRight = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
        const sunUp = new THREE.Vector3().crossVectors(sunRight, this.sunDir).normalize();

        // Что стоит в воде: по этому списку строятся и предметы, и пена вокруг них
        this.objects = [];
        // Кто ведёт долгую работу воды кусками после сборки (набор берега): options.chore(шаги, куда отдать ошибку). Без него такая работа идёт сразу
        this.chore = typeof options.chore === 'function' ? options.chore : null;
        // options.proof(предмет): сцена один раз рисует предмет воды в точку в углу холста, чтобы видеочип получил его буферы до кадра, где он нужен
        this.proof = typeof options.proof === 'function' ? options.proof : null;
        // Сборка на телефоне стоит сотни миллисекунд и записана шагами, см. _raise. Обычный вызов проходит их тут же, как прежде. С options.staged
        // шаги ведёт тот, кто создал воду (поле raising, пока шаги не кончатся): кусками между кадрами, и до конца сборки воду нельзя
        // ни звать, ни показывать
        this.raising = this._raise(options, sunRight, sunUp);
        if (!options.staged) {
            while (!this.raising.next().done);
            this.raising = null;
        }
    }

    /**
     * Сборка озера по шагам: текстуры (рябь, облака, карта у мостков), затем предметы по одному. Порядок шагов и расход случайных чисел
     * те же, что были у сборки одним куском: озеро выходит точка в точку прежним. yield стоит между шагами и внутри долгих циклов:
     * ведущий сам решает, когда прерваться, см. _chore в fishing-scene3d.js.
     */
    *_raise(options, sunRight, sunUp) {
        const { THREE } = this;
        const look = this.look;
        // Строка в yield это имя шага для замеров (.agents/кадры/entry.mjs), ведущему она ничего не говорит
        this._placeDecor();
        yield 'decor';
        const noise = yield* this._noiseSteps();
        // Силуэт берега и облака раньше брали отсюда 1983 числа, теперь у них свой ряд. Пропуск держит дно, камни,
        // мостки и зелень точь-в-точь прежними
        this.random.skip(1983);
        const sil = this._silhouetteTexture();
        yield 'noise';
        const cloud = yield* this._cloudSteps();
        yield 'cloudMap';
        const shore = yield* this._shoreMapSteps();
        yield 'shoreMap';

        this.uniforms = {
            uTime: { value: 0 },
            uFx: { value: 0 },
            uCloudShift: { value: 0 },
            uSunDir: { value: this.sunDir },
            uSunFlat: { value: new THREE.Vector2(this.sunDir.x, this.sunDir.z).normalize() },
            uKeyDir: { value: this.keyDir },
            uNoise: { value: noise },
            uSil: { value: sil },
            uCloud: { value: cloud },
            uShore: { value: shore },
            uRipples: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, -1000, 0)) },
            uRippleOn: { value: 0 },
            uDropScale: { value: 600 },
            uSunRight: { value: sunRight },
            uSunUp: { value: sunUp },
            uSunSpin: { value: 0 },
            uShoreLight: { value: new THREE.Vector3(...look.shoreLight).normalize() },
            uCloudLight: { value: new THREE.Vector3(...look.cloudLight).normalize() },
            uShoreIn: { value: 0 },
            uBake: { value: 0 },
            uBakeMap: { value: this._blankTexture() },
        };
        this.under = this._underKit();
        yield 'under';

        this._buildLights();
        this._buildSky();
        yield 'sky';
        this._buildClouds();
        yield 'clouds';
        this._buildWater();
        yield 'water';
        yield* this._terrainSteps();
        yield 'terrain';
        yield* this._propSteps();
        yield 'props';
        this._buildDecals();
        yield 'decals';
        this._buildDrops();
        yield 'drops';
        this.setQuality(options.quality ?? (options.lite ? 'simple' : 'full'), Boolean(options.lite));
        yield 'quality';
    }

    // ===================================
    //  Что зовёт сцена
    // ===================================

    update(dt, state) {
        if (state && typeof state.still === 'boolean' && state.still !== this.still) this.setStill(state.still);
        const step = FishingWater3D.clamp(Number(dt) || 0, 0, 0.1);
        this.fx += step;
        if (!this.still) this.time += step;
        this.uniforms.uTime.value = this.time;
        this.uniforms.uFx.value = this.fx;
        this.uniforms.uCloudShift.value = this.time * this.look.cloudDrift;
        this.uniforms.uSunSpin.value = this.time * 0.045;
        // Кругов, которые гнут отражение, большую часть времени нет: шейдер воды тогда не считает их на каждую точку
        this.uniforms.uRippleOn.value = this.fx < this.rippleUntil ? 1 : 0;
        // Берег проявляется на месте рисованного; без движения встаёт сразу
        const shown = this.uniforms.uShoreIn;
        const stage = this.shoreState;
        // Набор уже пришёл, но берег ещё не встал: кадры нужны, иначе его шаги некому вести
        let fading = this.quality === 'full' && (stage === 'built' || stage === 'warming' || stage === 'warm');
        if (stage === 'shown' && this.quality === 'full' && shown.value < 1) {
            shown.value = this.still ? 1 : Math.min(1, shown.value + step / this.look.shoreFade);
            fading = shown.value < 1;
        }
        return fading || this.fx < this.busyUntil;
    }

    /**
     * Работа, которая иначе пришлась бы на первый кадр озера, по шагам: картина рисованного берега (десятки миллисекунд
     * на телефоне) и заливка текстур видеочипу, по одной на шаг. Шаги ведёт сцена перед первым кадром, см. _warmUp в fishing-scene3d.js.
     * Без этого вызова всё случится само в первом кадре, как прежде.
     */
    *settle(renderer) {
        if (this.dead) return;
        if (this.shorePainted !== this.quality) yield* this._hangShoreSteps();
        yield 'painted shore';
        if (typeof renderer?.initTexture !== 'function') return;
        for (const texture of [...this.textures]) {
            if (this.dead) return;
            // Пустышки в одну точку заливать заранее незачем
            if ((texture.image?.width ?? 0) <= 1) continue;
            renderer.initTexture(texture);
            yield 'texture';
        }
    }

    heightAt(x, z) {
        // Зовут несколько раз за кадр. Волна: kx, kz, высота, скорость фазы
        const swell = this.look.swell;
        let y = 0;
        for (let i = 0; i < swell.length; i++) {
            const wave = swell[i];
            y += wave[2] * Math.sin(wave[0] * x + wave[1] * z + wave[3] * this.time);
        }
        return y;
    }

    setQuality(level, lite = false) {
        if (level === 'still') {
            this.setStill(true);
            level = lite ? 'simple' : 'full';
        }
        const quality = level === 'full' || Number(level) >= 2 ? 'full' : 'simple';
        if (quality !== this.quality) {
            const { THREE } = this;
            const full = quality === 'full';
            this.quality = quality;
            this.pixelRatio = FishingWater3D.pixelRatioFor(quality);
            this.water.material.defines = full ? { FW_FULL: 1 } : {};
            this.water.material.needsUpdate = true;
            // Прозрачность у мостков нужна только там, где под водой нарисовано дно
            this.water.material.blending = full ? THREE.CustomBlending : THREE.NoBlending;
            this.terrain.visible = full;
            // Настоящий берег только на полном качестве: на упрощённом рисованный, при возврате проявляется заново
            this.uniforms.uShoreIn.value = 0;
            if (this.shore) this.shore.visible = full && this.shoreState === 'shown';
            if (full) this._wantShore();
        }
        this.idleFrameMs = this.still ? Infinity : this.quality === 'full' ? 33 : 50;
    }

    setStill(still) {
        this.still = Boolean(still);
        this.idleFrameMs = this.still ? Infinity : this.quality === 'full' ? 33 : 50;
        if (!this.still) return;
        // Следы прошлого движения на стоячей воде не нужны
        for (const ripple of this.uniforms.uRipples.value) ripple.z = -1000;
        this.rippleUntil = 0;
    }

    dispose() {
        this.dead = true;
        this.redraw = null;
        for (const mesh of this.shoreMeshes) mesh.dispose();
        this.shoreMeshes = [];
        this.bakeTarget?.dispose();
        this.bakeTarget = null;
        for (const item of [...this.geometries, ...this.materials, ...this.textures]) item.dispose();
        this.geometries = [];
        this.materials = [];
        this.textures = [];
        this.group.clear();
    }

    // ===================================
    //  Эффекты: запись в заранее созданные ячейки, движение считает шейдер
    // ===================================

    _busy(until) {
        if (until > this.busyUntil) this.busyUntil = until;
    }

    // ===================================
    //  Текстуры: собираются один раз при старте
    // ===================================

    _keep(texture) {
        texture.needsUpdate = true;
        this.textures.push(texture);
        return texture;
    }

    // ===================================
    //  Шейдеры
    // ===================================

    _glslTones() {
        return Object.entries(this.tones).map(([name, c]) => `const vec3 T_${name} = vec3(${c[0].toFixed(4)}, ${c[1].toFixed(4)}, ${c[2].toFixed(4)});`).join('\n');
    }

    _glslNumbers() {
        const look = this.look;
        const f = value => Number(value).toFixed(5);
        const cos = degrees => f(Math.cos(degrees * Math.PI / 180));
        // Тень настила: прямоугольник настила, сдвинутый от света на высоту настила. Центр и полуразмеры в плоскости воды
        const shadeX = -look.keyDir[0] / look.keyDir[1] * look.pier.top, shadeZ = -look.keyDir[2] / look.keyDir[1] * look.pier.top;
        return `
const float FW_FAR = ${f(look.far)};
const float FW_SIL_MAX = ${f(look.silMax)};
const float FW_CLOUD_K = ${f(look.cloudRepeat / (Math.PI * 2))};
const float FW_CLOUD_LOW = ${f(look.cloudLow)};
const float FW_CLOUD_SPAN = ${f(1 / (look.cloudHigh - look.cloudLow))};
const float FW_SUN_DISC = ${cos(look.sunSize)};
const float FW_SUN_SIZE = ${f(Math.tan(look.sunSize * Math.PI / 180))};
const float FW_CLOUD_TURN = ${f(Math.PI * 2 / look.cloudRepeat)};
const vec2 FW_CLOUD_BAND = vec2(${f(this.cloudBand[0])}, ${f(this.cloudBand[1])});
const vec3 FW_CLOUD_AIR = vec3(${look.cloudAir.map(f).join(', ')});
const float FW_SECTOR = ${f(look.shoreSector)};
const float FW_AIR = ${f(look.air)};
const vec2 FW_BAKE_LOW = vec2(${f(-look.bake.side)}, ${f(look.bake.low)});
const vec2 FW_BAKE_SCALE = vec2(${f(0.5 / look.bake.side)}, ${f(1 / (look.bake.high - look.bake.low))});
const vec2 FW_MAP_AT = vec2(${f(look.map.x)}, ${f(look.map.z)});
const float FW_MAP_SCALE = ${f(1 / look.map.size)};
const float FW_DEPTH_MAX = ${f(look.depthMax)};
const float FW_SHORE_Z = ${f(look.shoreZ)};
const float FW_SHORE_CURVE = ${f(look.shoreCurve)};
const float FW_BED_SLOPE = ${f(look.bedSlope)};
const float FW_BED_BEND = ${f(look.bedBend)};
const float FW_GRAVITY = ${f(look.gravity)};
const vec4 FW_PIER_SHADE = vec4(${f(shadeX)}, ${f((look.pier.end + shadeZ + look.pier.back) / 2)}, ${f(look.pier.width / 2)}, ${f((look.pier.back - look.pier.end - shadeZ) / 2)});
`;
    }

    /**
     * Ровные края рисунка воды, только для фрагментных шейдеров. Штрихи на воде, пена у предметов, свет на дне и полоски в отражениях предметов это пороги по текстуре ряби. Сглаживание
     * холста ровняет только края геометрии, а у порога шириной меньше точки экрана край идёт лесенкой и мерцает: fwEdge держит переход
     * не уже точки. Между точками текстуры видеочип ведёт прямую, и контур порога вблизи ломается на каждой из них: fwNoise ведёт
     * между ними гладкую кривую. Рисунок (где пятна и какого они цвета) от этого не меняется.
     */
    _glslEdges() {
        return `
// Порог от low до high, как smoothstep, но не уже точки экрана и не шире четырёх своих ширин (вдали мелкий рисунок иначе сливался бы
// в ровную заливку). wide: на сколько величина меняется за точку экрана, fwidth от неё или от её непрерывной основы
float fwEdge(float low, float high, float value, float wide) {
    float mid = 0.5 * (low + high);
    float span = clamp(0.75 * wide, 0.5 * (high - low), 4.0 * (high - low));
    return smoothstep(mid - span, mid + span, value);
}

// Рябь (текстура 256×256) с гладким переходом между её точками
vec4 fwNoise(sampler2D map, vec2 uv) {
    vec2 at = uv * 256.0 + 0.5;
    vec2 cell = floor(at);
    vec2 part = at - cell;
    part = part * part * (3.0 - 2.0 * part);
    return texture2D(map, (cell + part - 0.5) / 256.0);
}
`;
    }

    /** Небо, солнце, облака и дальний берег: одна функция для купола неба и для отражения в воде. */
    _glslBackdrop() {
        return `
uniform sampler2D uSil;
uniform sampler2D uCloud;
uniform vec3 uSunDir;
uniform float uCloudShift;
${this._glslHeaven()}${this._glslFarShore()}`;
    }

    _material(params) {
        const material = new this.THREE.ShaderMaterial({ toneMapped: false, ...params });
        this.materials.push(material);
        return material;
    }

    _geometry(geometry) {
        this.geometries.push(geometry);
        return geometry;
    }

    _buildLights() {
        const { THREE } = this;
        const look = this.look;
        const sky = new THREE.HemisphereLight(FISHING_WATER3D_TONES.lightSky, FISHING_WATER3D_TONES.lightGround, 2.1);
        const key = new THREE.DirectionalLight(FISHING_WATER3D_TONES.lightKey, 2.4);
        key.position.copy(this.keyDir).multiplyScalar(30);
        const fill = new THREE.DirectionalLight(FISHING_WATER3D_TONES.lightFill, 0.9);
        fill.position.set(...look.fillDir).normalize().multiplyScalar(30);
        this.lights = { sky, key, fill };
        this.group.add(sky, key, fill);
        this.fog = new THREE.Fog(FISHING_WATER3D_TONES.haze, 40, 260);
    }

    // ===================================
    //  Настоящий дальний берег: расстановка, земля, набор деревьев, снимок отражения
    // ===================================

    _blankTexture() {
        return this._keep(new this.THREE.DataTexture(new Uint8Array(4), 1, 1, this.THREE.RGBAFormat));
    }
}

// Готовая рябь: { key, data, drawn }, считается один раз на страницу, см. _noiseSteps
FishingWater3D.noiseKept = null;
// Части собраны в прототип, см. assemble
FishingWater3D.whole = false;
// Готовый рисунок облаков для отражения: { key, data, band }, тоже один раз на страницу, см. _cloudSteps
FishingWater3D.cloudKept = null;
