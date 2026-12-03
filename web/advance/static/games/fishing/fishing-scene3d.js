// =============================================
//  «Рыбалка» в 3D: вид от первого лица на WebGL. Рендерер для ядра из fishing-scene.js, интерфейс описан в его шапке:
//  mount(host), resize(view), event(name, detail), paint(frame), destroy(), свойства times, pad и stats. Механики, ввода и своих
//  кадров здесь нет: такт у ядра, шкалу натяжения и кольцо жеста оно рисует само поверх. Ответ paint: true, пока идёт
//  короткое своё (брызги, хлестнувшая леска, вылет улова до конца показа у ядра); в покое и после показа улова число, редкие
//  кадры покоя в темпе воды (её idleFrameMs), на них живут вода, покачивание поплавка и висящего улова; при still false.
//  Что рисуется: удилище с катушкой, леска, поплавок, отметка места заброса, знак «клюёт», силуэт улова под водой, показ улова
//  и подписи к нему. Всё это лежит в файлах частей, см. «Файлы» ниже. Воду, небо, берег, круги, брызги и бурун рисует FishingWater3D
//  из fishing-water3d.js и его частей; пока его нет или он упал, стоит простой пруд FishingRender3DPond из этого файла.
//
//  ── Файлы ──
//  Рендерер разнесён по файлам. Здесь ядро, общее для всех: числа и краски FISHING_3D, общий мультяшный материал и сборщик форм,
//  запасной пруд, монтирование, холст и плотность, камера, кадр (paint), разбор событий игры (event), загрузка моделей, прогрев, счётчик.
//  Части, у каждой своя зона картинки: fishing-scene3d-rod.js снасть, fishing-scene3d-cast.js заброс и ожидание, fishing-scene3d-fight.js улов
//  под водой, fishing-scene3d-show.js показ улова. Часть это класс с методами (и своими шейдерами в поле glsl); FishingRender3D.assemble один раз
//  переносит их в прототип рендерера и в FISHING_3D_GLSL, дальше класс работает как написанный одним файлом. Файлы приходят в любом порядке.
//  Не пришла любая часть рендерера или воды: supported() отвечает false, игра идёт в 2D. Кто что правит: devtools/FISHING-POLISH.md.
//
//  ── Библиотека ──
//  three.js 0.187 одним ES-модулем: /static/assets/three/three.fishing.min.js, собирается devtools/bake-three.mjs (ядро, WebGLRenderer,
//  GLTFLoader). Классической сборки у three больше нет, поэтому модуль берётся через import() из обычного скрипта: политика страницы
//  script-src 'self' это разрешает, eval и воркеры библиотеке не нужны. Файл запрашивается не при загрузке скриптов игры, а когда
//  3D действительно будет показан: при mount или заранее, если static ready = true, WebGL2 есть и устройство не слабое.
//  Нужен WebGL2 (three с r163 без него не работает). Программный WebGL берётся только на localhost, для стендов.
//  Пока библиотека в пути и собираются шейдеры (compileAsync, не в кадре), на слое стоит заливка неба и воды с тем же горизонтом.
//
//  ── Координаты, общие с водой ──
//  Правая система, Y вверх, метры, вода в y = 0, глаза в (0, 1.5, 0), взгляд вдоль −Z с наклоном вниз. Дальность и боковой увод
//  переводит FishingScene.world(dist, side, out), высота глаз берётся из FISHING_WORLD: своих копий этих чисел здесь нет,
//  без ядра сцена не собирается. Воде те же числа уходят в опциях конструктора: world (вся таблица), eyeY, shoreZ (берег,
//  куда доводят улов), farZ, veer и spots: [{ id, dist, x, y, z }] по глубинам.
//  Улов, его тень и всплески не показываются ближе 0,45 м от торца мостков воды (look.pier.end), см. this.shore.
//  Картинка привязана к верху поля: угол обзора считается от ширины, а от высоты зависит только то, сколько открыто снизу
//  (camera.setViewOffset). Панель под полем сворачивается и возвращается, а горизонт, снасть и улов стоят на месте.
//  Так стоит кадр в покое и на показе улова. От заброса до конца борьбы камера идёт за поплавком и уловом (FISHING_3D.chase):
//  наезжает на дальнее (до 1,85), наклоняет взгляд так, чтобы улов держался чуть ниже середины поля, и сдвигает ось
//  взгляда к середине поля. У берега взгляд опущен на воду и мостки, небо уходит из кадра.
//
//  ── Мультяшный материал, один на снасть и на все модели улова ──
//  Свой шейдер, свет сцены (lights у воды) он не читает: с ним жёлтый уточки выгорает в лимонный. Свет поставлен нарочно:
//  1) основной по полю sun у воды, слева сверху и чуть из-за спины: делит форму жёсткой границей на заливку и тень, тень ложится
//  справа снизу и рисует объём; 2) жёсткий белый блик; 3) тонкая светлая контровая кромка по краю силуэта со стороны солнца
//  (look.rimDir у воды, запасной FISHING_3D.rim), отделяет предмет от воды; 4) голубоватый отсвет воды на том, что смотрит
//  вниз. Настоящих теней нет. Сторону света выбирает вода: солнце на её небе стоит слева, шкала натяжения ядра справа.
//  У улова кромка и отсвет в полную силу, у снасти вполсилы. Контур: вывернутая оболочка постоянной толщины в точках экрана.
//  Заливка, цвет тени и цвет контура лежат в вершинах. У моделей они берутся из extras материала (fill, shade, outline в sRGB,
//  outline: 'none' оставляет блики, зрачки, рисунок на теле и усы без обводки): цветная тень и цветная обводка, как оранжевый
//  контур жёлтой уточки, это и есть её стиль. Нет подсказок: тень и контур выводятся из заливки, темнее и теплее. У снасти контур
//  тёмный, как на значке игры. Текстур нет. Все сетки модели сливаются в одну: два вызова отрисовки на улов.
//
//  ── Модели улова: /static/assets/fishing/models/<id>.glb ──
//  Договорённость в devtools/blender/fishing/README.md: Y вверх, длина вдоль X, голова к +X, начало координат в точке крючка,
//  метры, без текстур, без Draco и meshopt. В extras корневого узла hang: 'mouth' у рыб (крючок во рту, рыба висит головой
//  вверх и бьёт хвостом: тело гнётся в шейдере вдоль X), 'top' у уточки и башмака (стоят как в жизни и висят под началом
//  координат, их не поворачивают и не гнут). Как улов подаётся и какого он размера на показе: шапка fishing-scene3d-show.js.
//  Файла нет или он не разобрался: стоит фигура из простых тел, показ не падает; модель, догрузившаяся уже на показе, встаёт на место фигуры.
//
//  ── Что берётся у воды (FishingWater3D, см. шапку fishing-water3d.js) ──
//  new FishingWater3D(THREE, { quality: 'full' | 'simple', lite }), поле group, update(dt, state) с ответом true, пока идёт её
//  эффект, ripple(position, strength), splash(position, size), wake(position, direction, strength) каждый кадр, пока улов
//  тянут или он рвётся, heightAt(x, z) для поплавка, тени и отметки, setQuality('full' | 'simple' | 'still', lite), dispose(),
//  look.pier.end. Позиции и направления это Vector3 в мире, вода их не хранит. Любой её метод бросил ошибку: вместо неё
//  встаёт простой пруд, кадр не падает. Вода рисуется с renderOrder 5 и пишет глубину: непрозрачная снасть идёт до неё,
//  прозрачная отметка после и лежит чуть выше волны. Ещё берутся: опция redraw (вода просит кадр, когда её берег
//  догрузился), четвёртый аргумент wake (насколько тело вышло из воды: пенный воротник) и поле under: штатный способ
//  показать тело под водой. Как им рисуется силуэт улова: шапка fishing-scene3d-fight.js.
//
//  Слабое устройство (view.lite): плотность холста 1, сглаживания нет, вода 'simple', без капель, покачиваний и толчков
//  камеры. «Меньше движения» (view.still, в кадре ещё и скрытая вкладка): вода 'still', наезда, дрожи и толчков нет, показ
//  улова встаёт сразу в конечный вид. Долгие кадры в борьбе (дольше 26 мс полторы секунды подряд): плотность холста снижается
//  ступенями по 20% сразу, а вода уходит на 'simple' только перед следующим забросом: смена её качества пересобирает шейдер,
//  посреди борьбы это заметная пауза. Потерян контекст WebGL или не собрался шейдер: host.fail, ядро ставит 2D.
//  Имена верхнего уровня только с приставкой FISHING_3D и FishingRender3D.
// =============================================

const FISHING_3D = {
    lib: '/static/assets/three/three.fishing.min.js',
    models: '/static/assets/fishing/models/',
    // Камера: угол обзора по ширине поля и наклон вниз в градусах. centre: на какой доле ширины от верха поля лежит ось взгляда;
    // горизонт выше неё на focal * tan(pitch). Высота глаз, берег и места заброса здесь не хранятся: они в FISHING_WORLD у ядра
    fov: 52,
    pitch: 12.5,
    centre: 0.5,
    near: 0.1,
    // Не меньше 800: облака воды стоят до 780 м
    far: 900,
    // Работа кусками (сборка сцены, прогрев перед первым кадром, сборка берега): кусок не длиннее стольких миллисекунд, см. _chore.
    // Половины кадра при 120 Гц и трети при 60 хватает, чтобы кадр, пришедший посреди куска, не опоздал
    slice: 5,
    // Плотность холста по классу устройства. density: обычный предел, densityLite: на слабом (app.perfLow). На сильном (класс HIGH у Telegram
    // для Android, app.perfClass) предела нет: холст идёт точка в точку с экраном, на растянутом холсте вода выглядит собранной из квадратиков.
    // pixels и pixelsHigh: сколько точек в буфере холста самое большее. pixelsHigh хватает полю 342×506 при плотности 3,25 (1,83 млн)
    // и полю 412×600 при 3,25, а планшету с полем 800×1000 оставляет плотность 1,8
    density: 2,
    densityLite: 1,
    pixels: 1500000,
    pixelsHigh: 2600000,
    // Как камера идёт за поплавком и уловом от заброса до конца борьбы (решение пользователя: усиленный наезд). При «меньше
    // движения» камера стоит.
    // zoom, zoomFrom, zoomTo  наезд по метрам до улова: ближе zoomFrom его нет, к zoomTo он полный (1 + zoom), поэтому улов и бурун
    //                         одинаково крупны на всех трёх местах заброса
    // drop      на какую долю ось взгляда съезжает со своего места у верха поля к его середине
    // at        где на поле держать улов по высоте, доля от верха: под неё считается наклон взгляда. tilt: доля этого наклона (0 взгляд
    //           стоит как в покое). pitchMax: ниже взгляд не опускается, градусы: у самого берега улов съезжает к нижней трети,
    //           а мостки и рукоять не занимают кадр
    // follow    на какую долю взгляд поворачивается за уловом вбок
    // turn, dip, rate, back  скорости, 1/с: поворот вбок; наклон (идёт в два шага: цель наклона меняется скачком на забросе,
    //           подсечке и выходе к показу, а взгляд трогается и останавливается мягко); наезд и сдвиг оси (медленнее, чтобы
    //           кадр не «дышал» на рывках); возврат к показу улова
    // tip       кончик удилища не поднимается выше стольких точек от верха поля, пока он под шкалой натяжения или ближе 30 точек
    //           к её левому краю: низ шкалы на 31 точке
    // hand      на сколько метров рука уходит вправо и вниз, когда улов у берега: катушка не закрывает его и бурун
    // strafe    боковое качание вслед за уловом, метров в каждую сторону. Выключено: ближний столб въезжает в кадр и закрывает воду
    chase: { zoom: 0.85, zoomFrom: 2.5, zoomTo: 9.7, drop: 0.7, at: 0.54, tilt: 1, pitchMax: 36, follow: 0.55, turn: 3.5, dip: 4.5, rate: 1.2, back: 5, tip: 46, hand: [0.2, -0.14], strafe: 0 },
    // Основной свет на снасть и улов, если вода не назвала свой (поле sun): слева сверху и чуть из-за спины игрока
    sun: [-0.5, 0.8, 0.3],
    // Откуда контровой свет, если вода не назвала свой (look.rimDir): слева сверху и из-за предмета, там же, где солнце
    // нарисовано на её небе
    rim: [-0.55, 0.6, -0.58],
    // Показ улова: к доле revealSeen улов уже над водой и узнаваем, панель показывает сумму
    times: { revealMs: 1500, revealSeen: 0.38 },
    // Удилище: длина, место руки, подъём и поворот в покое в градусах, пружина позы
    rod: { length: 3, grip: [0.22, 0.95, -0.3], lift: 13, yaw: -2.2, spring: 90, damping: 14, flex: 1.15 },
    // Улов на показе: где его центр в координатах камеры и на сколько метров он может быть в длину
    // grip: где рука на показе, считая вбок от точки крючка: справа и выше верхнего края кадра. Удилище взмывает вместе
    // с уловом и уходит за кадр целиком при любом улове, в кадре остаётся отвесная леска
    // roof, room: сколько точек поля оставить над уловом (виден кусок лески) и под ним (подпись с плашкой множителя)
    show: { at: [0, 0.14, -1.35], least: 0.36, most: 0.78, grip: [1.6, 2.1, -0.4], roof: 22, room: 86 },
    tones: {
        gear: '#16242e',
        cork: '#f4c98b',
        seat: '#27404f',
        blank: '#ff5d1f',
        band: '#fff6e0',
        bead: '#ffd527',
        reel: '#ffd527',
        knob: '#ee4b3e',
        floatTop: '#ee4b3e',
        floatLow: '#fffaf0',
        floatStem: '#f2c14e',
        floatKeel: '#8d97a1',
        line: '#fffdf2',
        lineEdge: '#16323f',
        mark: '#ffd527',
        markEdge: '#fa9016',
        // Показ улова. Капля с улова как у всплеска воды: обводка, тело и тень справа снизу; с башмака течёт мутная
        drop: '#0e95de',
        dropIn: '#f6fffb',
        dropLow: '#97e0f6',
        mud: '#6e5a30',
        mudIn: '#e2d8ab',
        mudLow: '#b9a871',
        // Звезда: тело, светлая середина и обводка; spark: блик на мокром боку и искры вокруг дорогого улова
        star: '#ffd527',
        starIn: '#fff3a0',
        starEdge: '#fa9016',
        spark: '#fffdf0',
        glowIn: '#fffbe0',
        glowOut: '#ffd527',
        // Контровая кромка со стороны солнца и отсвет воды снизу
        rim: '#fff7d6',
        bounce: '#8fdcff',
        // Силуэт улова под водой: спина под солнцем, бок, брюхо, цвет воды, в который он уходит с глубиной (только у запасного
        // шейдера), и пенная кромка там, где спина режет воду
        bodyBack: '#3a8f96',
        bodySide: '#0f4a52',
        bodyBelly: '#0a3540',
        bodyMurk: '#0b6fa8',
        bodyFoam: '#f6fffb',
    },
    // Силуэт в борьбе. see: насколько он виден у самой поверхности (у запасного шейдера),
    // murk: как быстро вода прячет его с глубиной, на метр. wobble: на сколько метров рябь ломает контур на глубине в метр.
    // Длина рыбы по классу: least у силы 0, most у силы 1, метры; lump: во сколько раз увеличен ком хлама; far: прибавка к размеру
    // на дальнем пределе, чтобы тело читалось. back: на какой доле своей длины ниже воды идёт ось тела, когда оно у поверхности:
    // спина модели выше оси на 0,12 длины, плавник на 0,235, так что при 0,05 из воды выходят и плавник, и полоска спины.
    // lumpBack: то же для кома хлама, он из воды не выходит
    // sink: глубина на показ: столько метров у самой поверхности и такая доля от глубины ядра. От неё зависит только вид тела
    // (цвет, плотность, рябь по контуру), а не место на экране: тело стоит на луче взгляда сквозь своё место на воде, см. _stepFish
    // kit: чем рисуется подводная часть. 'water': штатным куском шейдера воды (water.under), если он у неё есть; 'own': своим
    // шейдером из этого файла, он же запасной для простого пруда. see, murk и wobble нужны только своему
    // dim: во сколько раз подводная часть прозрачнее, чем даёт вода (слой тела один, ближний к глазу)
    // tilt: на сколько радиан тело повёрнуто спиной к зрителю в глубине и у поверхности, когда идёт к нему боком
    body: { kit: 'water', dim: 0.95, tilt: [0.5, 0.3], see: 0.85, murk: 0.9, wobble: 0.022, least: 0.55, most: 1.3, lump: 1.4, far: 0.8, back: 0.05, lumpBack: 0.34, sink: [0.24, 0.32] },
    // Фигуры из простых тел, пока нет моделей: длина в метрах и краски. Незнакомый id получает other
    stand: {
        gudgeon: { length: 0.14, tall: 0.22, body: '#e3b55c', belly: '#fff0c4', fin: '#f08a3c' },
        perch: { length: 0.26, tall: 0.34, body: '#7ccf4e', belly: '#fff6c9', fin: '#ff5a3c' },
        crucian: { length: 0.3, tall: 0.46, body: '#f6a93b', belly: '#ffe9a8', fin: '#ef6f2e' },
        bream: { length: 0.42, tall: 0.5, body: '#9ccbee', belly: '#f2fbff', fin: '#5b8fd0' },
        pike: { length: 0.9, tall: 0.2, body: '#4fb65e', belly: '#f4f7c0', fin: '#e8643a' },
        catfish: { length: 1.3, tall: 0.24, body: '#6a78a8', belly: '#dfe6f7', fin: '#4a5688' },
        other: { length: 0.35, tall: 0.36, body: '#58b8e8', belly: '#eefaff', fin: '#2f86c8' },
    },
};

const FISHING_3D_GLSL = {
    // Общее начало вершинных шейдеров: краска вершины и изгиб тела рыбы вдоль X. uBend: размах, фаза, 1 / длина
    bend: `
        attribute vec4 aTint;
        uniform vec3 uBend;
        vec3 fishingBend(vec3 p) {
            float w = clamp(-p.x * uBend.z, 0.0, 1.0);
            p.z += uBend.x * w * w * sin(uBend.y - w * 3.6);
            return p;
        }`,
    fillVertex: `
        attribute vec3 aShade;
        varying vec3 vNormal;
        varying vec3 vView;
        varying vec4 vTint;
        varying vec3 vShade;
        void main() {
            vec4 local = vec4(fishingBend(position), 1.0);
            vec3 n = normal;
            #ifdef USE_INSTANCING
                local = instanceMatrix * local;
                n = mat3(instanceMatrix) * n;
            #endif
            vec4 mv = modelViewMatrix * local;
            vNormal = normalMatrix * n;
            vView = -mv.xyz;
            vTint = aTint;
            vShade = aShade;
            gl_Position = projectionMatrix * mv;
        }`,
    // Свет поставлен нарочно, света сцены здесь нет. Основной uSun сбоку и сверху делит форму на заливку и тень своих цветов:
    // тень рисует объём. uBounce: голубоватый отсвет воды на том, что смотрит вниз. uRim: тонкая светлая кромка по краю силуэта
    // со стороны uRimDir, отделяет предмет от воды. У цвета в uBounce и uRim четвёртое число это сила
    fillFragment: `
        uniform vec3 uSun;
        uniform vec3 uRimDir;
        uniform vec4 uRim;
        uniform vec4 uBounce;
        varying vec3 vNormal;
        varying vec3 vView;
        varying vec4 vTint;
        varying vec3 vShade;
        float fishingStep(float value) {
            return smoothstep(-0.5, 0.5, value / max(fwidth(value), 0.0001));
        }
        void main() {
            vec3 n = normalize(vNormal);
            vec3 v = normalize(vView);
            vec3 l = normalize((viewMatrix * vec4(uSun, 0.0)).xyz);
            vec3 tone = mix(vShade, vTint.rgb, fishingStep(dot(n, l) + 0.12));
            vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
            tone = mix(tone, uBounce.rgb, uBounce.a * fishingStep(-dot(n, up) - 0.68));
            float glint = fishingStep(dot(n, normalize(l + v)) - mix(0.992, 0.9, vTint.a)) * step(0.05, vTint.a);
            tone = mix(tone, vec3(1.0), glint * 0.9);
            vec3 back = normalize((viewMatrix * vec4(uRimDir, 0.0)).xyz);
            float rim = fishingStep(min(0.42 - max(dot(n, v), 0.0), dot(n, back) - 0.1));
            gl_FragColor = vec4(mix(tone, uRim.rgb, uRim.a * rim), 1.0);
            #include <colorspace_fragment>
        }`,
    // Контур: оболочка, раздвинутая по сглаженным нормалям на заданное число точек экрана. uWidth: наименьшая и наибольшая
    // толщина и толщина на расстоянии в метр, всё в точках CSS. aInk: цвет контура вершины и 1, если контур нужен; с 0 оболочка
    // не раздвигается и остаётся под заливкой: так без обводки остаются блики, зрачки, рисунок на теле и усы
    edgeVertex: `
        attribute vec3 aSmooth;
        attribute vec4 aInk;
        uniform vec2 uPixel;
        uniform vec3 uWidth;
        varying vec3 vInk;
        void main() {
            vec4 local = vec4(fishingBend(position), 1.0);
            vec3 n = aSmooth;
            #ifdef USE_INSTANCING
                local = instanceMatrix * local;
                n = mat3(instanceMatrix) * n;
            #endif
            vec4 clip = projectionMatrix * modelViewMatrix * local;
            vec3 seen = normalMatrix * n;
            vec2 way = seen.xy * vec2(projectionMatrix[0][0], projectionMatrix[1][1]) / uPixel;
            float size = length(way);
            float wide = clamp(uWidth.z / max(clip.w, 0.05), uWidth.x, uWidth.y) * aInk.a;
            if (size > 0.0001) clip.xy += (way / size) * wide * uPixel * clip.w;
            vInk = aInk.rgb;
            gl_Position = clip;
        }`,
    edgeFragment: `
        varying vec3 vInk;
        void main() {
            gl_FragColor = vec4(vInk, 1.0);
            #include <colorspace_fragment>
        }`,
    skyVertex: `
        varying float vUp;
        void main() {
            vUp = normalize(position).y;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
    skyFragment: `
        uniform vec3 uTop;
        uniform vec3 uLow;
        varying float vUp;
        void main() {
            gl_FragColor = vec4(mix(uLow, uTop, smoothstep(0.0, 0.45, vUp)), 1.0);
            #include <colorspace_fragment>
        }`,
    pondVertex: `
        varying vec3 vWorld;
        void main() {
            vec4 world = modelMatrix * vec4(position, 1.0);
            vWorld = world.xyz;
            gl_Position = projectionMatrix * viewMatrix * world;
        }`,
    pondFragment: `
        uniform vec3 uNear;
        uniform vec3 uFar;
        uniform vec3 uGlint;
        uniform float uTime;
        varying vec3 vWorld;
        void main() {
            float far = smoothstep(1.0, 70.0, length(vWorld.xz));
            vec3 tone = mix(uNear, uFar, pow(far, 0.55));
            float wave = sin(vWorld.z * 2.6 + sin(vWorld.x * 0.8 + uTime * 0.5) * 1.5 + uTime * 0.8);
            float glint = smoothstep(0.9, 0.96, wave) * (1.0 - far);
            gl_FragColor = vec4(mix(tone, uGlint, glint * 0.45), 1.0);
            #include <colorspace_fragment>
        }`,
};

// Части рендерера, у каждой свой файл и своя зона волны шлифовки (devtools/FISHING-POLISH.md, «Карта файлов»): fishing-scene3d-rod.js снасть,
// fishing-scene3d-cast.js заброс и ожидание, fishing-scene3d-fight.js улов под водой, fishing-scene3d-show.js показ улова. Файлы приходят
// в любом порядке, поэтому класс части ищется по имени в момент сборки, см. FishingRender3D.assemble
const FISHING_3D_PARTS = [
    () => (typeof FishingRender3DRod === 'function' ? FishingRender3DRod : null),
    () => (typeof FishingRender3DCast === 'function' ? FishingRender3DCast : null),
    () => (typeof FishingRender3DFight === 'function' ? FishingRender3DFight : null),
    () => (typeof FishingRender3DShow === 'function' ? FishingRender3DShow : null),
];

/**
 * Простой пруд на случай, когда FishingWater3D ещё не написан или упал: небо, дальний берег, ровная вода с бликами, круги,
 * брызги и пена. Тот же интерфейс, что у настоящей воды, см. шапку файла.
 */
class FishingRender3DPond {
    constructor(T) {
        this.T = T;
        this.group = new T.Group();
        this.trash = [];
        this.time = 0;
        this.busy = false;
        const keep = (item) => {
            this.trash.push(item);
            return item;
        };
        const shader = (vertexShader, fragmentShader, uniforms, extra = {}) => keep(new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms, ...extra }));
        const glsl = FISHING_3D_GLSL;

        const sky = new T.Mesh(keep(new T.SphereGeometry(700, 16, 8)), shader(glsl.skyVertex, glsl.skyFragment,
            { uTop: { value: new T.Color('#2f9df2') }, uLow: { value: new T.Color('#c8f1ff') } }, { side: T.BackSide, depthWrite: false }));
        this.uniforms = { uNear: { value: new T.Color('#0c8fb3') }, uFar: { value: new T.Color('#7fe0ea') }, uGlint: { value: new T.Color('#ffffff') }, uTime: { value: 0 } };
        const pond = new T.Mesh(keep(new T.PlaneGeometry(1400, 1400)), shader(glsl.pondVertex, glsl.pondFragment, this.uniforms));
        pond.rotation.x = -Math.PI / 2;
        this.group.add(sky, pond);

        // Дальний берег: ряд пологих холмов двух зелёных тонов
        const hill = keep(new T.SphereGeometry(1, 12, 6));
        [['#3fae5c', 150, 0], ['#63cc6c', 135, 0.5]].forEach(([tone, far, shift]) => {
            const paint = keep(new T.MeshBasicMaterial({ color: tone }));
            for (let i = -6; i <= 6; i++) {
                const mound = new T.Mesh(hill, paint);
                const bump = 0.6 + 0.4 * Math.sin(i * 2.3 + far);
                mound.position.set((i + shift) * 46, 0, -far);
                mound.scale.set(34 + 10 * bump, 9 + 9 * bump, 12);
                this.group.add(mound);
            }
        });

        // Круги: кольца лежат на воде, расходятся и гаснут. Брызги и пена: шарики и кружки, которые уменьшаются до нуля
        const ring = keep(new T.RingGeometry(0.9, 1, 40));
        this.rings = Array.from({ length: 8 }, () => {
            const mesh = new T.Mesh(ring, keep(new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false })));
            mesh.rotation.x = -Math.PI / 2;
            mesh.visible = false;
            mesh.renderOrder = 1;
            this.group.add(mesh);
            return { mesh, age: 0, life: 0, reach: 1 };
        });
        const white = keep(new T.MeshBasicMaterial({ color: '#ffffff' }));
        this.drops = { mesh: new T.InstancedMesh(keep(new T.SphereGeometry(1, 6, 4)), white, 20), items: [], next: 0 };
        const disc = keep(new T.CircleGeometry(1, 12));
        disc.rotateX(-Math.PI / 2);
        this.foam = { mesh: new T.InstancedMesh(disc, white, 24), items: [], next: 0 };
        for (const pool of [this.drops, this.foam]) {
            pool.mesh.frustumCulled = false;
            pool.mesh.count = 0;
            pool.items = Array.from({ length: pool.mesh.instanceMatrix.count }, () => ({ age: 1, life: 0, size: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }));
            this.group.add(pool.mesh);
        }
        this.matrix = new T.Matrix4();
    }

    setQuality() {}

    /** В покое пруду хватает двадцати кадров в секунду. */
    get idleFrameMs() {
        return 50;
    }

    ripple(position, strength = 1) {
        const ring = this.rings.find(item => item.age >= item.life) ?? this.rings[0];
        ring.age = 0;
        ring.life = 0.7 + 0.3 * strength;
        ring.reach = 0.35 + 0.9 * strength;
        ring.mesh.position.set(position.x, 0.012, position.z);
        this.busy = true;
    }

    splash(position, size = 1) {
        this.ripple(position, Math.min(1.4, size));
        const { drops } = this;
        for (let i = 0; i < 4 + Math.round(6 * Math.min(1.5, size)); i++) {
            const drop = drops.items[drops.next++ % drops.items.length];
            const turn = Math.random() * Math.PI * 2;
            const speed = (0.5 + Math.random()) * size;
            Object.assign(drop, { age: 0, life: 0.5 + 0.3 * Math.random(), size: 0.035 + 0.03 * size * Math.random(), x: position.x, y: 0.02, z: position.z, vx: Math.cos(turn) * speed, vy: 2.2 + 1.8 * size * Math.random(), vz: Math.sin(turn) * speed });
        }
        this.busy = true;
    }

    wake(position, direction, strength = 1) {
        const { foam } = this;
        // Зовут каждый кадр: частоту пены держит сам пруд
        if (this.time - (this.wakeAt ?? -1) < 0.2 - 0.1 * Math.min(1, strength)) return;
        this.wakeAt = this.time;
        const puff = foam.items[foam.next++ % foam.items.length];
        Object.assign(puff, { age: 0, life: 0.6 + 0.3 * strength, size: 0.07 + 0.12 * strength, x: position.x + (Math.random() - 0.5) * 0.2, y: 0.014, z: position.z + (Math.random() - 0.5) * 0.2, vx: -direction.x * 0.3, vy: 0, vz: -direction.z * 0.3 });
        this.busy = true;
    }

    update(dt, state = {}) {
        if (!state.still) this.time += dt;
        this.uniforms.uTime.value = this.time;
        let busy = false;
        for (const ring of this.rings) {
            if (ring.age >= ring.life) {
                ring.mesh.visible = false;
                continue;
            }
            ring.age += dt;
            const share = Math.min(1, ring.age / ring.life);
            ring.mesh.visible = share < 1;
            ring.mesh.scale.setScalar(ring.reach * (0.25 + 0.75 * (1 - (1 - share) ** 3)));
            ring.mesh.material.opacity = 0.8 * (1 - share);
            busy = busy || share < 1;
        }
        for (const pool of [this.drops, this.foam]) {
            let count = 0;
            for (const item of pool.items) {
                if (item.age >= item.life) continue;
                item.age += dt;
                item.x += item.vx * dt;
                item.y = Math.max(0.01, item.y + item.vy * dt);
                item.z += item.vz * dt;
                if (pool === this.drops) item.vy -= 9 * dt;
                const share = Math.min(1, item.age / item.life);
                const size = item.size * (pool === this.foam ? Math.sin(Math.PI * Math.min(1, 0.15 + share)) : 1 - share * share);
                pool.mesh.setMatrixAt(count++, this.matrix.makeScale(size, size, size).setPosition(item.x, item.y, item.z));
            }
            pool.mesh.count = count;
            pool.mesh.instanceMatrix.needsUpdate = true;
            busy = busy || count > 0;
        }
        this.busy = busy;
        return busy;
    }

    dispose() {
        this.trash.forEach(item => item.dispose());
        this.drops.mesh.dispose();
        this.foam.mesh.dispose();
        this.trash = [];
    }
}

class FishingRender3D {
    static clamp(value, low = 0, high = 1) {
        return Math.min(high, Math.max(low, value));
    }

    static ease(share) {
        return 1 - (1 - share) ** 3;
    }

    static mix(from, to, share) {
        return from + (to - from) * share;
    }

    /**
     * Рендерер разнесён по файлам: методы частей (FISHING_3D_PARTS) один раз переносятся в прототип этого класса, их шейдеры
     * в FISHING_3D_GLSL. После этого класс такой же, каким был одним файлом: в кадре лишних обращений нет. Ответ false:
     * какая-то часть не пришла или не разобралась, 3D тогда не стартует, см. supported.
     */
    static assemble() {
        if (FishingRender3D.whole) return true;
        const parts = FISHING_3D_PARTS.map(find => find());
        if (parts.includes(null)) return false;
        for (const part of parts) {
            for (const name of Object.getOwnPropertyNames(part.prototype)) {
                if (name === 'constructor') continue;
                // Одно имя в двух файлах: второй метод молча заменил бы первый
                if (Object.prototype.hasOwnProperty.call(FishingRender3D.prototype, name)) console.error(`[Fishing3D] метод ${name} из ${part.name} уже есть у рендерера: имена методов в частях не должны повторяться`);
                Object.defineProperty(FishingRender3D.prototype, name, Object.getOwnPropertyDescriptor(part.prototype, name));
            }
            if (part.glsl) Object.assign(FISHING_3D_GLSL, part.glsl);
        }
        FishingRender3D.whole = true;
        return true;
    }

    /**
     * Есть ли WebGL2 с настоящим ускорением. Программный рендер годится только стендам на машине разработчика.
     * Пробный контекст не выбрасывается: создание контекста на телефоне стоит десятки миллисекунд, поэтому он сразу создаётся с теми
     * свойствами, которые попросит рендерер, и первый рендерер забирает его вместе с холстом, см. _ensure.
     */
    static supported() {
        // Не пришла часть рендерера или часть воды: 3D нет, ядро ставит 2D, как при неприходе самого файла
        if (!FishingRender3D.assemble()) return false;
        if (typeof FishingWater3D === 'function' && typeof FishingWater3D.assemble === 'function' && !FishingWater3D.assemble()) return false;
        if (FishingRender3D.able !== null) return FishingRender3D.able;
        const smooth = !document.documentElement.classList.contains('perf-low');
        const probe = (strict) => {
            try {
                const canvas = document.createElement('canvas');
                const gl = canvas.getContext('webgl2', { ...FishingRender3D.surface(smooth), failIfMajorPerformanceCaveat: strict });
                if (gl) FishingRender3D.spare = { canvas, gl, smooth };
                return Boolean(gl);
            } catch (error) {
                return false;
            }
        };
        const local = ['localhost', '127.0.0.1'].includes(window.location.hostname);
        FishingRender3D.able = probe(true) || (local && probe(false));
        return FishingRender3D.able;
    }

    /**
     * Родная плотность холста на этом устройстве не удержала кадры: помнится три дня, потом сцена пробует родную снова (разовая
     * заминка телефона не должна навсегда оставить его без неё). mark: запомнить сейчас. Хранилища нет: памяти тоже нет.
     */
    static eased(mark = false) {
        const key = 'fishing-3d-eased';
        try {
            if (mark) localStorage.setItem(key, String(Date.now()));
            const at = Number(localStorage.getItem(key)) || 0;
            return at > 0 && Date.now() - at < 3 * 24 * 3600 * 1000;
        } catch (error) {
            return false;
        }
    }

    /**
     * Свойства контекста WebGL, с которыми его создаёт three для рендерера из _ensure (alpha у него всегда true, непрозрачность
     * даёт очистка). Пробный контекст создаётся с ними же: холст отдаёт на тот же запрос уже готовый контекст.
     */
    static surface(smooth) {
        return { alpha: true, depth: true, stencil: false, antialias: smooth, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' };
    }

    /** Пробный контекст, который рендереру не подошёл или не понадобился, отдаётся сразу. */
    static release() {
        const spare = FishingRender3D.spare;
        FishingRender3D.spare = null;
        if (!spare) return;
        try {
            spare.gl.getExtension('WEBGL_lose_context')?.loseContext();
            spare.canvas.width = 0;
            spare.canvas.height = 0;
        } catch (error) {
            // Контекста уже нет
        }
    }

    /** Библиотека: один запрос на страницу, повтор после сбоя начинает заново. */
    static load() {
        if (!FishingRender3D.loading) {
            const url = typeof versioned === 'function' ? versioned(FISHING_3D.lib) : FISHING_3D.lib;
            FishingRender3D.loading = import(url).then((lib) => {
                FishingRender3D.lib = lib;
                return lib;
            }).catch((error) => {
                FishingRender3D.loading = null;
                throw error;
            });
        }
        return FishingRender3D.loading;
    }

    /**
     * Сборщик геометрии из частей: каждая часть ставится своей матрицей и красится своим цветом, на выходе одна сетка с красками
     * вершин (aTint: заливка и гладкость для блика, aShade: цвет в тени, aInk: цвет контура и нужен ли он) и сглаженными
     * нормалями для контура (aSmooth). Тень и контур, если их не назвали, выводятся из заливки: темнее и теплее, как у уточки.
     * ink у самого сборщика: один цвет контура на все части, так собрана снасть.
     */
    static shape(T, { ink: common = null } = {}) {
        const places = [];
        const normals = [];
        const tints = [];
        const shades = [];
        const inks = [];
        const order = [];
        const point = new T.Vector3();
        const tone = new T.Color();
        const dark = new T.Color();
        const line = new T.Color();
        const turn = new T.Matrix3();
        const matrix = new T.Matrix4();
        // Краска, названная строкой, разбирается один раз, а не на каждую вершину: у модели тысячи вершин и десяток красок
        const parsed = new Map();
        const toneOf = (value) => {
            if (typeof value !== 'string') return value;
            let color = parsed.get(value);
            if (!color) {
                color = new T.Color(value);
                parsed.set(value, color);
            }
            return color;
        };
        const builder = {
            /** paint(point) красит вершину по её месту в самой части, до постановки. tints: готовые цвета вершин из модели. */
            add(geometry, { matrix: placed = null, at = [0, 0, 0], turn: angles = [0, 0, 0], scale = [1, 1, 1], color = '#ffffff', shade = null, ink = common, gloss = 0.35, paint = null, keep = false } = {}) {
                if (placed) matrix.copy(placed);
                else matrix.compose(new T.Vector3(...at), new T.Quaternion().setFromEuler(new T.Euler(...angles)), new T.Vector3(...scale));
                turn.getNormalMatrix(matrix);
                const from = places.length / 3;
                const position = geometry.attributes.position;
                const normal = geometry.attributes.normal;
                const own = geometry.attributes.color;
                for (let i = 0; i < position.count; i++) {
                    point.fromBufferAttribute(position, i);
                    tone.set(toneOf(paint ? paint(point) : color));
                    if (own) tone.setRGB(tone.r * own.getX(i), tone.g * own.getY(i), tone.b * own.getZ(i));
                    if (shade) dark.set(toneOf(shade));
                    else dark.setRGB(tone.r * 0.62, tone.g * 0.42, tone.b * 0.4);
                    if (ink && ink !== 'none') line.set(toneOf(ink));
                    else line.setRGB(tone.r * 0.62, tone.g * 0.3, tone.b * 0.16);
                    shades.push(dark.r, dark.g, dark.b);
                    inks.push(line.r, line.g, line.b, ink === 'none' ? 0 : 1);
                    point.applyMatrix4(matrix);
                    places.push(point.x, point.y, point.z);
                    if (normal) point.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize();
                    else point.set(0, 1, 0);
                    normals.push(point.x, point.y, point.z);
                    tints.push(tone.r, tone.g, tone.b, gloss);
                }
                const index = geometry.index;
                const count = index ? index.count : position.count;
                for (let i = 0; i < count; i++) order.push(from + (index ? index.getX(i) : i));
                if (!keep) geometry.dispose();
                return builder;
            },
            build() {
                // Нормали для контура: вершины в одной точке получают общую, иначе на жёстких рёбрах оболочка расходится щелями
                const sums = new Map();
                const keys = [];
                for (let i = 0; i < places.length; i += 3) {
                    // Ключ точки: три целых одним числом, пока они в него помещаются (до 16 метров от начала координат), иначе строкой
                    const x = Math.round(places[i] * 2000);
                    const y = Math.round(places[i + 1] * 2000);
                    const z = Math.round(places[i + 2] * 2000);
                    const small = x > -32768 && x < 32768 && y > -32768 && y < 32768 && z > -32768 && z < 32768;
                    const key = small ? ((x + 32768) * 65536 + (y + 32768)) * 65536 + (z + 32768) : `${x},${y},${z}`;
                    let sum = sums.get(key);
                    if (!sum) {
                        sum = [0, 0, 0];
                        sums.set(key, sum);
                    }
                    sum[0] += normals[i];
                    sum[1] += normals[i + 1];
                    sum[2] += normals[i + 2];
                    keys.push(key);
                }
                const smooth = new Float32Array(places.length);
                for (let i = 0; i < keys.length; i++) {
                    const sum = sums.get(keys[i]);
                    const size = Math.hypot(sum[0], sum[1], sum[2]) || 1;
                    smooth[i * 3] = sum[0] / size;
                    smooth[i * 3 + 1] = sum[1] / size;
                    smooth[i * 3 + 2] = sum[2] / size;
                }
                const geometry = new T.BufferGeometry();
                geometry.setAttribute('position', new T.Float32BufferAttribute(places, 3));
                geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
                geometry.setAttribute('aTint', new T.Float32BufferAttribute(tints, 4));
                geometry.setAttribute('aShade', new T.Float32BufferAttribute(shades, 3));
                geometry.setAttribute('aInk', new T.Float32BufferAttribute(inks, 4));
                geometry.setAttribute('aSmooth', new T.BufferAttribute(smooth, 3));
                geometry.setIndex(order);
                geometry.computeBoundingBox();
                return geometry;
            },
        };
        return builder;
    }

    constructor() {
        this.host = null;
        this.view = null;
        this.T = null;
        this.dead = false;
        this.broken = null;
        this.painting = false;
        this.veil = null;
        this.canvas = null;
        this.label = null;
        this.renderer = null;
        this.draft = null;            // холст и рендерер, пока сцена собирается, см. _assemble: в this.renderer он встаёт собранным
        this.raising = false;         // сборка сцены идёт
        this.chores = [];             // работа кусками в очереди, см. _chore
        this.choreLine = null;
        this.choreAsked = false;
        this.choreTimer = 0;
        this.lake = null;             // вода без обёртки _guard, для шагов прогрева
        this.compiled = null;         // предметы, чьи программы уже ушли на сборку, см. _compile
        this.scene = null;
        this.camera = null;
        this.water = null;
        this.trash = [];
        this.times = { ...FISHING_3D.times };
        this.focal = 1;
        this.ratio = 1;
        this.thrift = 0;              // сколько раз плотность холста уже снижали из-за долгих кадров
        this.high = false;            // сильное устройство: холст с родной плотностью экрана, см. mount и _fit
        this.frugal = false;          // воду пора упростить, но не посреди борьбы
        this.slow = 0;
        this.wide = 0;                // ширина и высота буфера холста, точки CSS: не меньше поля и без нужды не меняются, см. _fit
        this.tall = 0;
        this.tallRatio = 0;           // плотность, с которой буфер создан
        this.refitAt = 0;             // когда пересоздать буфер под новую плотность или ширину, если они держатся; 0: не нужно
        this.fitLog = null;           // смены размера для счётчика настоящего телефона, см. meter
        this.primes = null;           // что ещё не прошло пробный рисунок, см. _prime
        this.rested = false;          // прошлый кадр попросил редкий темп покоя
        this.moving = false;          // в этом кадре снасть, взгляд или улов ещё не встали на место, см. _next
        this.metered = null;          // замер для счётчика настоящего телефона, см. meter: пока null, замера нет
        this.time = 0;                // свои часы анимации, секунды: идут только вместе с кадрами
        this.phase = null;
        this.models = new Map();
        this.show = null;             // показ улова
        this.shownFor = null;         // для какого объекта reveal.catch показ уже начат
        // work, slices, slice: сколько миллисекунд заняла работа кусками, сколько было кусков и самый долгий из них, см. _chore
        this.info = { frames: 0, calls: 0, triangles: 0, first: 0, lib: 0, since: performance.now(), work: 0, slices: 0, slice: 0, sliceFrom: 0 };
    }

    /**
     * Кольцо жеста ядра стоит внизу слева: по центру внизу в виде от первого лица место, куда приходит улов, справа рукоять удилища.
     */
    get pad() {
        const { view } = this;
        if (!view) return undefined;
        // Объект один на все кадры: ядро читает его каждый кадр и между кадрами не хранит
        const pad = this.padAt ?? (this.padAt = { x: 0, y: 0 });
        pad.x = Math.max(44, view.width * 0.2);
        pad.y = view.height - Math.max(30, (view.corner || 0) + 8);
        return pad;
    }

    /**
     * Сцена ещё собирается или греется перед первым кадром, либо достраивается берег: работа идёт кусками между кадрами, см. _chore.
     * По этому признаку панель просит оболочку не занимать поток своими тяжёлыми фоновыми задачами, см. scene.settling у ядра.
     */
    get settling() {
        return !this.dead && (this.raising || this.chores.length > 0 || (Boolean(this.renderer) && !this.info.first));
    }

    /** Замеры для стенда: вызовы отрисовки и треугольники последнего кадра, плотность холста, время до первого кадра. */
    get stats() {
        return { ...this.info, ratio: this.ratio, ready: Boolean(this.renderer), water: this.water ? this.water.constructor.name : null };
    }

    /**
     * Числа для счётчика настоящего телефона, см. FishingScene.meter: один и тот же объект, зовётся раз в несколько секунд. Первый вызов
     * включает выборочный замер времени видеочипа (запрос таймера вокруг каждого тридцатого кадра), без вызова его нет.
     * water   качество воды сейчас: 'full', 'simple' или 'pond' (запасной пруд)
     * drops   сколько раз плотность холста снижалась сама из-за долгих кадров (от 0 до 3); frugal: вода уйдёт на 'simple' со следующего заброса
     * ratio   плотность холста; canvas: его размер в точках; smooth: включено ли сглаживание
     * calls, tris  вызовы отрисовки и треугольники последнего кадра
     * gpu     [среднее, худшее, сколько замеров] время видеочипа на кадр, мс, или 'нет', если браузер запросов таймера не даёт
     * fits    поле на первом чтении и его смены с прошлого чтения, не больше восьми: 'ширинаxвысота@плотность' всего поля (вместе с низом,
     *         который между забросами закрыт формой ставки) и что стало с буфером: '+' создан заново, '=' остался, '~' остался и ждёт,
     *         удержится ли новая плотность или ширина. Заброс и итог поле не меняют и записей не дают
     * start   вход в игру, мс от создания рендерера: [библиотека пришла, сцена собрана, первый кадр, сколько заняла сама сборка сцены (сумма её кусков,
     *         без пауз между ними), самый долгий кусок работы сцены за её жизнь (сборка, прогрев, берег), сколько кусков было], см. _chore
     */
    meter() {
        if (!this.renderer) return null;
        let meter = this.metered;
        if (!meter) {
            const gl = this.renderer.getContext();
            meter = {
                gl, ext: gl.getExtension('EXT_disjoint_timer_query_webgl2'), every: 30, query: null, open: false, sum: 0, count: 0, worst: 0,
                out: { water: null, drops: 0, frugal: false, ratio: 0, canvas: [0, 0], smooth: Boolean(gl.getContextAttributes()?.antialias), calls: 0, tris: 0, gpu: 'нет', fits: null, start: null },
            };
            this.metered = meter;
            // Первой записью идёт поле, каким оно стоит сейчас: дальше в журнал попадают только его смены
            this.fitLog = this.fitMark ? [this.fitMark] : [];
        }
        const { out } = meter;
        out.water = this.water.quality ?? 'pond';
        out.drops = this.thrift;
        out.frugal = this.frugal;
        out.ratio = Math.round(this.ratio * 100) / 100;
        out.canvas[0] = this.canvas.width;
        out.canvas[1] = this.canvas.height;
        out.calls = this.info.calls;
        out.tris = this.info.triangles;
        out.fits = this.fitLog.length ? this.fitLog.splice(0) : null;
        out.start = [Math.round(this.info.lib), Math.round(this.info.built || 0), Math.round(this.info.first), Math.round(this.info.build || 0), Math.round(10 * this.info.slice) / 10, this.info.slices];
        if (meter.ext) out.gpu = [meter.count ? Math.round(100 * meter.sum / meter.count) / 100 : 0, Math.round(100 * meter.worst) / 100, meter.count];
        meter.sum = 0;
        meter.count = 0;
        meter.worst = 0;
        return out;
    }

    /** Замер времени видеочипа до отрисовки кадра: забрать готовый ответ прошлого запроса или, раз в every кадров, начать новый. Запрос в работе один. */
    _gpuBefore(meter) {
        const { gl, ext } = meter;
        if (meter.query) {
            if (!gl.getQueryParameter(meter.query, gl.QUERY_RESULT_AVAILABLE)) return;
            if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) {
                const ms = gl.getQueryParameter(meter.query, gl.QUERY_RESULT) / 1e6;
                meter.sum += ms;
                meter.count += 1;
                if (ms > meter.worst) meter.worst = ms;
            }
            gl.deleteQuery(meter.query);
            meter.query = null;
        } else if (this.info.frames % meter.every === 0) {
            const query = gl.createQuery();
            if (!query) return;
            gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
            meter.query = query;
            meter.open = true;
        }
    }

    // ===================================
    //  Жизнь рендерера
    // ===================================

    mount(host) {
        if (!FishingRender3D.supported()) throw new Error('WebGL2 недоступен');
        this.host = host;
        this.high = host.app?.perfClass === 'HIGH' && !host.app.perfLow;
        // Родная плотность на этом устройстве недавно не удержала кадры: сцена сразу начинает с обычной, см. _thrift
        if (this.high && FishingRender3D.eased()) this.thrift = 1;
        // Пока библиотека в пути, на слое стоит заливка неба и воды с тем же горизонтом: первый кадр встаёт на неё без вспышки
        this.veil = document.createElement('div');
        Object.assign(this.veil.style, { position: 'absolute', inset: '0' });
        host.layer.appendChild(this.veil);
        if (FishingRender3D.lib) {
            this.T = FishingRender3D.lib;
            return;
        }
        FishingRender3D.load().then((lib) => {
            if (this.dead) return;
            this.T = lib;
            this.info.lib = performance.now() - this.info.since;
            try {
                if (this._ensure()) host.redraw();
            } catch (error) {
                this._fail(error);
            }
        }, error => this._fail(error));
    }

    resize(view) {
        this.view = view;
        const look = FISHING_3D;
        const focal = (view.width / 2) / Math.tan((look.fov * Math.PI) / 360);
        const horizon = Math.round(look.centre * view.width - focal * Math.tan((look.pitch * Math.PI) / 180));
        if (this.veil) this.veil.style.background = `linear-gradient(#58b5f5 0, #c8f1ff ${horizon}px, #7fe0ea ${horizon}px, #0c8fb3 ${Math.round(view.width * 1.2)}px)`;
        // Буфер холста тот же (поле сменило только высоту в пределах буфера) и кадр на нём уже есть: рисунок цел, ядро не рисует второй раз
        // в том же кадре, см. resize в шапке fishing-scene.js
        if (this.renderer) return !this._fit() && this.info.first > 0 && !this.broken;
        this._ensure();
        return false;
    }

    event(name, detail = {}) {
        if (!this.renderer) return;
        const at = this.spare;
        const power = detail.power ?? 0.5;
        // Поплавок встал: до подсечки секунды покоя, за них модели улова загружаются по одной, см. _preload
        if (name === 'float') this._preload();
        // «Меньше движения»: после этих событий кадров нет, круг застыл бы на воде до следующего заброса
        if (this.view?.still && ['float', 'nibble', 'landed', 'snap', 'escape'].includes(name)) return;
        if (name === 'cast') {
            this.rod.lift = 48;
            this.rod.liftSpeed = 0;
        } else if (name === 'float') {
            this.water.splash(this._surface(detail.dist ?? this.spot, 0, at), 0.45);
        } else if (name === 'nibble') {
            this.nibbled = this.time;
            this.water.ripple(this._surface(this.spot, 0, at), 0.35);
        } else if (name === 'early') {
            this.rod.liftSpeed += 90;
        } else if (name === 'bite') {
            this.water.splash(this._surface(this.spot, 0, at), 0.6);
            this.bitten = this.time;
        } else if (name === 'hooked') {
            this.rod.liftSpeed += 140;
            this.water.splash(this._surface(detail.dist ?? this.spot, 0, at), 0.8);
            this._preload();
        } else if (name === 'fight') {
            this._preload();
        } else if (name === 'warn') {
            // Знак перед рывком, обрыв и сход ставятся там, где леска входит в воду (entry): над тем местом, где глаз видит улов сквозь
            // воду. Отвесно над его настоящим местом круг вставал бы в стороне от тела: глубокое с высоты глаз видно ближе, чем оно есть.
            // В миг обрыва и схода entry ещё из последнего кадра борьбы: в фазе lost его уже никто не двигает
            this.water.ripple(this.entry, 0.9);
        } else if (name === 'run' || name === 'jerk') {
            const force = power * (detail.force ?? 1);
            // Рывок читается по удилищу и воде; камера только чуть кренится в его сторону, без кивка. Всплеск на рывок ставит борьба
            // от самого тела: удар хвостом там, где хвост, см. _stepFish в fishing-scene3d-fight.js
            this._kick(0, (detail.veer ?? 1) * 0.25 * force, 0);
        } else if (name === 'landed') {
            this.water.ripple(this._surface(0, detail.side ?? 0, at), 1);
        } else if (name === 'snap') {
            this.water.splash(this.entry, 0.7);
            this._kick(-1, 0, 0);
        } else if (name === 'escape') {
            this.water.ripple(this.entry, 0.8);
        } else if (name === 'reset') {
            if (this.frugal) {
                this.frugal = false;
                this.water.setQuality('simple', true);
            }
            this._clearShow();
            this.shownFor = null;
            this.kick.set(0, 0, 0);
            this.kickSpeed.set(0, 0, 0);
        }
    }

    paint(frame) {
        if (!this.renderer) return false;
        // Шейдеры ещё собираются: кадра нет, на слое заливка. Ответа нет три секунды: рисуем как есть
        if (!this.warm && performance.now() - this.warmSince < 3000) return false;
        this.warm = true;
        this.painting = true;
        this.moving = false;
        const started = performance.now();
        // Новая плотность или ширина поля удержалась: буфер холста пересоздаётся под них здесь, перед кадром, см. _fit
        if (this.refitAt && started >= this.refitAt) this._fit(true);
        const still = Boolean(frame.still);
        const dt = still ? 0 : Math.min(0.1, Math.max(0, frame.dt || 0));
        this.time += dt;
        if (frame.phase !== this.phase) this._enter(frame);
        this.spot = frame.spot ?? this.spot;

        this._stepFish(frame, dt);
        this._stepShow(frame, dt, still);
        this._stepRod(frame, dt, still);
        this._stepEnd(frame, dt, still);
        this._stepLine(frame, still);
        this._stepMarks(frame, still);
        this._stepCamera(frame, dt, still);
        let busy = this._stepBits(dt);
        const state = this.waterState;
        state.now = frame.now;
        state.phase = frame.phase;
        state.tension = frame.tension ?? 0;
        state.lite = Boolean(frame.lite);
        state.still = still;
        busy = this.water.update(dt, state) === true || this.water.busy === true || busy;

        // Пробный рисунок скрытого, по одному предмету на кадр: в покое на редких кадрах, их запаса времени на это хватает, и в ожидании
        // поклёвки, если забросили раньше, чем они кончились. Без движения кадров почти нет: всё сразу
        if (!this.primed && this.info.first && (still ? frame.phase === 'idle' : (frame.phase === 'idle' && this.rested) || frame.phase === 'waiting')) this._prime(still);
        // Счётчик настоящего телефона включён (см. meter): время видеочипа меряется вокруг каждого тридцатого кадра. Без счётчика здесь одна проверка поля
        const meter = this.metered;
        if (meter && meter.ext) this._gpuBefore(meter);
        this._crop();
        this.renderer.render(this.scene, this.camera);
        if (meter && meter.open) {
            meter.open = false;
            meter.gl.endQuery(meter.ext.TIME_ELAPSED_EXT);
        }
        const { render } = this.renderer.info;
        this.info.frames += 1;
        this.info.calls = render.calls;
        this.info.triangles = render.triangles;
        this.info.cost = performance.now() - started;
        if (!this.info.first) {
            this.info.first = performance.now() - this.info.since;
            this.veil?.remove();
            this.veil = null;
        }
        this._thrift(frame, dt);
        this.painting = false;
        if (this.broken) {
            const error = this.broken;
            this.broken = null;
            this.host?.fail(error);
            return false;
        }
        return this._next(frame, still, busy);
    }

    /**
     * Нужен ли следующий кадр, когда ядру он уже не нужен. true только пока идёт короткое своё: круги и брызги воды, капли,
     * хлестнувшая леска, вылет улова. Когда показ улова у ядра закончен (share дошла до 1), и в покое между забросами ответ это
     * число: редкие кадры покоя в темпе воды (idleFrameMs: 33, 50 или Infinity), на них же улов покачивается на леске.
     * Редкий темп годится медленной воде, а движение предметов на нём дёргается (на телефоне это 20 кадров в секунду): пока
     * удилище и рука идут к новой позе, взгляд возвращается на место, улов бьётся и с него летят капли, кадры идут подряд.
     */
    _next(frame, still, busy) {
        this.rested = false;
        if (still) return false;
        const shown = frame.phase === 'shown';
        if (shown ? (frame.reveal?.share ?? 1) < 1 : busy || this.whip > 0) return true;
        if (this.moving || busy) return true;
        const idle = this.water.idleFrameMs;
        this.rested = typeof idle === 'number' && idle > 0;
        return this.rested ? Math.max(20, idle) : false;
    }

    destroy() {
        this.dead = true;
        this.veil?.remove();
        this.label?.remove();
        // Очередь работы кусками снимается: шаги больше не идут
        clearTimeout(this.choreTimer);
        this.chores = [];
        if (this.choreLine) {
            this.choreLine.port1.onmessage = null;
            this.choreLine.port1.close();
            this.choreLine.port2.close();
            this.choreLine = null;
        }
        // Сцену могли снять посреди сборки: тогда рендерер и холст ещё в запасе (draft) или их ещё нет вовсе (собиралась вода), а части
        // сцены ещё нет. Пробный контекст, до которого сборка не дошла, остаётся у класса и достанется следующей сцене
        const renderer = this.renderer ?? this.draft?.renderer;
        const canvas = this.canvas ?? this.draft?.canvas;
        try {
            (this.water ?? this.lake)?.dispose?.();
        } catch (error) {
            console.error('[Fishing3D] water.dispose:', error);
        }
        this.models.forEach((record) => {
            record.ready?.geometry.dispose();
            record.stand?.geometry.dispose();
        });
        this.body?.fish.geometry.dispose();
        this.body?.lump.geometry.dispose();
        this.trash.forEach(item => item.dispose());
        if (renderer) {
            renderer.dispose();
            renderer.forceContextLoss();
            canvas.remove();
            canvas.width = 0;
            canvas.height = 0;
        }
        this.draft = null;
        this.lake = null;
        this.compiled = null;
        this.trash = [];
        this.models.clear();
        this.renderer = null;
        this.scene = null;
        this.camera = null;
        this.water = null;
        this.canvas = null;
        this.label = null;
        this.veil = null;
        this.host = null;
        this.view = null;
        this.show = null;
        this.metered = null;
    }

    /** Рисовать больше нельзя: ядро поставит 2D. Из кадра ядро зовётся после него, а не изнутри. */
    _fail(error) {
        if (this.dead) return;
        console.warn('[Fishing3D]', error);
        FishingRender3D.release();
        if (this.painting) this.broken = error;
        else this.host?.fail(error);
    }

    _keep(item) {
        this.trash.push(item);
        return item;
    }

    // ===================================
    //  Сборка сцены
    // ===================================

    /**
     * Работа кусками. Сборка сцены, прогрев перед первым кадром и сборка берега стоят телефону сотни миллисекунд: одной задачей они
     * останавливали кадры как раз на входе в игру, когда гаснет заставка и встаёт панель (на телефоне пользователя 284 и 134 мс подряд).
     * Такая работа записана генератором, yield стоит между шагами, и идёт кусками не длиннее FISHING_3D.slice мс: между кусками
     * браузер показывает кадр и принимает палец. Куски идут один за другим через MessageChannel, не дожидаясь кадра (своих кадров и таймеров
     * такта у рендерера по-прежнему нет), поэтому общее время почти то же, что одной задачей. yield с числом: шагу нечего делать столько
     * миллисекунд (ждём сборку шейдеров), следующий кусок придёт после паузы. fail: куда уходит ошибка шага; работа на этом снимается.
     */
    _chore(steps, fail = null) {
        if (this.dead) return;
        this.chores.push({ steps, fail });
        if (!this.choreLine) {
            this.choreLine = new MessageChannel();
            this.choreLine.port1.onmessage = () => this._choreRun();
        }
        this._choreNext();
    }

    _choreNext(pause = 0) {
        if (this.choreAsked || this.dead || !this.chores.length) return;
        this.choreAsked = true;
        if (pause > 0) this.choreTimer = setTimeout(() => this.choreLine?.port2.postMessage(0), pause);
        else this.choreLine.port2.postMessage(0);
    }

    _choreRun() {
        this.choreAsked = false;
        const chore = this.chores[0];
        if (this.dead || !chore) return;
        const from = performance.now();
        this.info.sliceFrom = from;
        let pause = 0;
        try {
            for (;;) {
                const step = chore.steps.next();
                if (step.done) {
                    this.chores.shift();
                    break;
                }
                if (typeof step.value === 'number' && step.value > 0) {
                    pause = step.value;
                    break;
                }
                if (performance.now() - from >= FISHING_3D.slice) break;
            }
        } catch (error) {
            this.chores.shift();
            if (chore.fail) chore.fail(error);
            else console.warn('[Fishing3D] шаг работы:', error);
        }
        // Для замеров: сколько всего заняли куски, сколько их было и самый долгий
        const cost = performance.now() - from;
        const { info } = this;
        info.work += cost;
        info.slices += 1;
        if (cost > info.slice) info.slice = cost;
        this._choreNext(pause);
    }

    /**
     * Собрать сцену, когда есть и библиотека, и размеры. Сборка идёт кусками (_chore) и кончается сама: ответ true здесь только у уже
     * собранной сцены. Ошибка шага уходит ядру через host.fail: оно ставит 2D.
     */
    _ensure() {
        if (this.renderer) return true;
        if (!this.T || !this.view || this.dead || this.raising) return false;
        this.raising = true;
        this._chore(this._assemble(), error => this._fail(error));
        return false;
    }

    /**
     * Сборка сцены по шагам: вода (её шаги свои, см. _raise в fishing-water3d.js), рендерер, снасть, знаки, показ улова. Пока она идёт,
     * this.renderer пуст: кадры, события и счётчик сцену ещё не видят, на слое стоит заливка неба и воды. Шейдеры уходят на сборку видеочипу
     * по мере готовности предметов (_compile), не дожидаясь конца: к прогреву большая часть уже собрана.
     */
    *_assemble() {
        const { T, host } = this;
        const look = FISHING_3D;
        // Числа мира (высота глаз, берег, места заброса) живут только у ядра: своих копий здесь нет, без ядра сцена не собирается
        if (typeof FISHING_WORLD === 'undefined' || typeof FishingScene !== 'function' || typeof FishingScene.world !== 'function') throw new Error('нет FISHING_WORLD и FishingScene.world: ядро не загружено');
        this.world = FISHING_WORLD;

        this.scene = new T.Scene();
        this.camera = new T.PerspectiveCamera(look.fov, 1, look.near, look.far);
        this.camera.rotation.order = 'YXZ';
        this.spare = new T.Vector3();
        this.spare2 = new T.Vector3();
        this.spare3 = new T.Vector3();
        this.matrix = new T.Matrix4();
        this.quat = new T.Quaternion();
        this.kick = new T.Vector3();          // толчок камеры: наклон, крен, наезд
        this.kickSpeed = new T.Vector3();
        this.look = 0;                        // поворот взгляда за уловом, радианы
        this.strafe = 0;                      // боковой сдвиг камеры и руки вслед за уловом, метры
        this.zoom = 1;                        // наезд на место заброса и на улов
        this.pitch = look.pitch;              // наклон взгляда вниз, градусы
        this.aim = look.pitch;                // куда наклон идёт: сглаженная цель
        this.drop = 0;                        // насколько ось взгляда съехала к середине поля
        this.spot = 0.65;
        this.nibbled = -10;
        this.bitten = -10;
        this.whip = 0;                        // сколько секунд ещё хлещет оборванная леска
        this.fish = { dist: 0.65, side: 0, at: new T.Vector3(), turn: 0, fade: 0, seen: false };
        this.entry = new T.Vector3(0, 0, -6); // где леска входит в воду
        this.end = new T.Vector3(0, 1, -2);   // конец лески
        this.lastEnd = new T.Vector3(0, 0, -6);
        this.waterState = { now: 0, phase: 'idle', tension: 0, lite: false, still: false, camera: this.camera };
        this.compiled = new Set();

        // Вода первой: её сборке рендерер не нужен, а это больше половины всей работы
        yield* this._raiseWater();

        // Рендерер после воды, а не до неё. Контекст WebGL запрошен пробой ещё при монтировании (supported), но видеочип заводит его у себя
        // не сразу, и первый же вопрос рендерера к контексту ждёт конца этой работы главным потоком: на стенде это были 100 мс одним куском,
        // самый долгий шаг сборки. Пока собиралась вода, видеочип успел, и рендерер встаёт без ожидания.
        // Холст с готовым контекстом достаётся от пробы, если его сглаживание то, что нужно сейчас: второй контекст не создаётся
        const lite = Boolean(this.view.lite);
        const spare = FishingRender3D.spare;
        const adopted = Boolean(spare) && spare.smooth === !lite && !spare.gl.isContextLost();
        if (adopted) FishingRender3D.spare = null;
        else FishingRender3D.release();
        const canvas = adopted ? spare.canvas : document.createElement('canvas');
        Object.assign(canvas.style, { position: 'absolute', left: '0', top: '0', display: 'block' });
        canvas.setAttribute('aria-hidden', 'true');
        // Рендерер запоминает размер холста и при первой смене плотности пересоздаёт буфер в нём: с холстом в одну точку это ничего не стоит
        canvas.width = 1;
        canvas.height = 1;
        const renderer = new T.WebGLRenderer({ canvas, antialias: !lite, alpha: false, stencil: false, powerPreference: 'high-performance' });
        renderer.debug.onShaderError = (gl, program) => this._fail(new Error(`шейдер не собрался: ${gl.getProgramInfoLog(program)}`));
        canvas.addEventListener('webglcontextlost', (event) => {
            event.preventDefault();
            this._fail(new Error('контекст WebGL потерян'));
        });
        // Холст и рендерер пока в запасе: готовыми они считаются, когда сцена собрана целиком, см. конец сборки. Ушли с экрана посреди неё:
        // destroy отдаёт их отсюда
        this.draft = { canvas, renderer };
        yield 'renderer';
        // Буфер холста заводится сразу, пока видеочип свободен: дальше ему уходят на сборку шейдеры, и новый буфер ждал бы своей очереди за ними
        // (на стенде до 200 мс главного потока). Проекцию под него ставит _fit в конце сборки, буфер он уже не трогает
        this._fit(false, this.draft);
        // Холст встаёт на слой тоже сразу: он прозрачен до первого кадра, под ним заливка неба и воды
        host.layer.appendChild(canvas);
        yield 'buffer';

        yield* this._compile();
        // Основной свет задаёт вода (поле sun): слева сверху и чуть из-за спины. Нет воды: то же направление из FISHING_3D
        this.sun = (this.water.sun?.isVector3 ? this.water.sun.clone() : new T.Vector3(...look.sun)).normalize();
        // Улов, его силуэт и всплески не показываются ближе 0,45 м от торца мостков воды: под настилом их не видно
        this.shore = Math.min(-1.2, (this.water.look?.pier?.end ?? -1.2) - 0.45);
        // Контровой свет идёт со стороны солнца, нарисованного на небе воды: она называет его в look.rimDir
        const rim = this.water.look?.rimDir;
        this.shared = { uPixel: { value: new T.Vector2(1, 1) }, uSun: { value: this.sun }, uRimDir: { value: new T.Vector3(...(Array.isArray(rim) && rim.length === 3 ? rim : look.rim)).normalize() } };
        this.gear = this._toon('gear');
        yield 'gear';
        for (const build of ['_buildRod', '_buildLine', '_buildFloat', '_buildMarks', '_buildBody', '_buildShow', '_buildLabel']) {
            this[build]();
            yield build;
        }
        yield* this._compile();

        // Сцена собрана: рендерер встаёт на место одним шагом вместе с холстом и проекцией, и с этого мига его видят кадры и события ядра.
        // Кадра ещё нет: его держит прогрев (warm), см. paint
        this.canvas = canvas;
        this.renderer = renderer;
        this.draft = null;
        this.raising = false;
        this.warm = false;
        this.warmSince = performance.now();
        this._fit();
        yield 'install';
        this.info.built = performance.now() - this.info.since;
        // Сама сборка: время её кусков без пауз между ними
        this.info.build = this.info.work + performance.now() - this.info.sliceFrom;
        yield* this._warmUp();
    }

    /**
     * Программы предметов, которые уже стоят в сцене и ещё не уходили на сборку: по предмету на шаг. Сам вызов только отдаёт тексты шейдеров
     * видеочипу и не ждёт его: собирает он их у себя, пока сцена строится дальше. Скрытое на время вызова видимо, чтобы его программы
     * собрались тоже (знак, отметка, силуэт, лучи).
     */
    *_compile() {
        const renderer = this.renderer ?? this.draft?.renderer;
        const { scene, camera, compiled } = this;
        if (!renderer || typeof renderer.compile !== 'function') return;
        for (const unit of this._units()) {
            if (compiled.has(unit)) continue;
            compiled.add(unit);
            if (unit.isLight) continue;
            const shown = unit.visible;
            unit.visible = true;
            try {
                renderer.compile(unit, camera, scene);
            } catch (error) {
                // Не вышло заранее: программу соберёт общий проход прогрева или первый кадр
                console.warn('[Fishing3D] сборка шейдера заранее:', error);
            }
            unit.visible = shown;
            yield `compile ${unit.name || unit.type}`;
        }
    }

    /** Предметы сцены по одному, как они лежат в ней: всё своё и дети группы воды (небо, облака, поверхность, дно, мостки, берег, свет). */
    _units() {
        const units = [];
        const group = this.water?.group;
        for (const child of this.scene.children) {
            if (child === group) units.push(...child.children);
            else units.push(child);
        }
        return units;
    }

    /**
     * Прогрев перед первым кадром, тоже по шагам. Раньше первый кадр делал всё сразу: писал картину берега, заливал текстуры и буферы видеочипу,
     * впервые ставил каждую программу (134 мс на телефоне пользователя, 585 мс на первом входе после обновления, когда шейдеры
     * собираются без кеша). Шаги: 1) вода доделывает своё (settle: картина берега и текстуры по одной); 2) ждём, пока видеочип
     * соберёт программы (compileAsync, главный поток свободен); 3) каждый видимый предмет один раз рисуется один в точку в углу холста:
     * на этом встают его буферы и программа. На экран пробные рисунки не попадают: угол холста срезан скруглением поля, остальной холст
     * прозрачен, под ним заливка. Первому кадру остаётся только рисовать. Скрытое (знак, силуэт, лучи) здесь не рисуется, его черёд
     * в покое, см. _prime. Прошло три секунды, а прогрев не кончен: кадр рисуется как есть (см. paint), остаток шагов бросается.
     */
    *_warmUp() {
        const { renderer, scene, camera } = this;
        const lake = this.lake;
        if (lake && typeof lake.settle === 'function') {
            try {
                for (const pause of lake.settle(renderer)) {
                    if (this.warm) return;
                    yield pause;
                }
            } catch (error) {
                console.warn('[Fishing3D] water.settle:', error);
            }
        }
        // Общий проход: программы предметов уже ушли на сборку по одной, здесь рендерер сверяет список и сообщает, когда все готовы
        const hidden = [this.mark, this.body.group, this.bite, this.rays].filter(item => !item.visible);
        let linked = false;
        hidden.forEach((item) => {
            item.visible = true;
        });
        try {
            renderer.compileAsync(scene, camera).then(() => {
                linked = true;
            }, () => {
                linked = true;
            });
        } catch (error) {
            linked = true;
        }
        hidden.forEach((item) => {
            item.visible = false;
        });
        yield 'compileAsync';
        while (!linked) {
            if (this.warm) return;
            yield 8;
        }
        const units = this._units().filter(unit => unit.visible && !unit.isLight);
        for (const unit of units) {
            if (this.warm || this.broken) return;
            this._proof(units, unit);
            yield `proof ${unit.name || unit.type}`;
        }
        if (this.warm) return;
        this.warm = true;
        this.host?.redraw();
    }

    /**
     * Пробный рисунок одного предмета в точку в углу холста: остальные на время рисунка скрыты, отсечение по кадру с предмета снято (камера ещё
     * не вставала на место). Всё возвращается до выхода: между шагами прогрева сцена цела. part: рисовать не весь предмет, а одну его
     * часть (соседи части на время рисунка скрыты), сам предмет при этом может быть скрытым.
     */
    _proof(units, unit, part = null) {
        const { renderer, scene, camera } = this;
        const culled = [];
        (part ?? unit).traverse((node) => {
            if (node.frustumCulled) culled.push(node);
        });
        // Что было видно до рисунка: вернётся как было
        const seen = new Map();
        const set = (object, on) => {
            if (!seen.has(object)) seen.set(object, object.visible);
            object.visible = on;
        };
        try {
            for (const other of units) set(other, other === unit);
            for (let node = part; node && node !== unit; node = node.parent) {
                for (const sibling of node.parent?.children ?? []) set(sibling, sibling === node);
            }
            for (const node of culled) node.frustumCulled = false;
            renderer.setScissor(0, 0, 1, 1);
            renderer.setScissorTest(true);
            renderer.render(scene, camera);
        } catch (error) {
            console.warn('[Fishing3D] пробный рисунок:', error);
        }
        renderer.setScissorTest(false);
        for (const node of culled) node.frustumCulled = true;
        seen.forEach((shown, object) => {
            object.visible = shown;
        });
    }

    /** Пробный рисунок части предмета по просьбе воды: берег перед показом, по дереву за раз. В кадре и без готовой сцены не рисуется. */
    _proofPart(part) {
        if (!this.renderer || this.painting || this.dead) return;
        const units = this._units().filter(unit => !unit.isLight);
        let unit = part;
        while (unit && !units.includes(unit)) unit = unit.parent;
        if (unit) this._proof(units, unit, part);
    }

    /**
     * Первое рисование предмета стоит видеочипу дороже остальных: под него дособирается программа, заводятся буферы и текстуры.
     * Чтобы эта заминка не пришлась на поклёвку, подсечку и показ улова, всё, что в покое скрыто (знак «клюёт», силуэт, лучи,
     * капли, звёзды, материал улова), один раз рисуется заранее, в одну точку в углу холста. Следом тот же кадр рисуется как обычно
     * и закрывает её, на экран пробный рисунок не попадает. Всё сразу на телефоне стоит полторы сотни миллисекунд и останавливает
     * только что показанную воду, поэтому за один вызов рисуется один предмет: редкому кадру покоя такой шаг не заметен. all: всё сразу.
     */
    _prime(all = false) {
        const { renderer, scene, camera } = this;
        this.primes = this.primes ?? [this.mark, this.body.group, this.bite, this.rays, this.drops.mesh, this.stars.mesh, 'catch'];
        const batch = this.primes.splice(0, all ? this.primes.length : 1);
        this.primed = this.primes.length === 0;
        const hidden = batch.filter(item => item !== 'catch' && !item.isInstancedMesh && !item.visible);
        const pools = batch.filter(item => item !== 'catch' && item.isInstancedMesh && item.count === 0);
        // Скрытое стоит где придётся, часто вне кадра: на пробный рисунок отсечение по кадру с него снимается
        const culled = [];
        hidden.forEach(item => item.traverse((node) => {
            if (node.frustumCulled) culled.push(node);
        }));
        // Улова ещё нет: его материал рисуется на геометрии поплавка, атрибуты вершин у них одни и те же
        const sample = batch.includes('catch') && !this.show ? this._pair(this.float.children[0].geometry, this.prizeToon, scene) : null;
        if (!hidden.length && !pools.length && !sample) return;
        const show = (on) => {
            hidden.forEach((item) => {
                item.visible = on;
            });
            culled.forEach((node) => {
                node.frustumCulled = !on;
            });
            pools.forEach((mesh) => {
                mesh.count = on ? 1 : 0;
            });
        };
        try {
            show(true);
            renderer.setScissor(0, 0, 1, 1);
            renderer.setScissorTest(true);
            renderer.render(scene, camera);
        } catch (error) {
            console.warn('[Fishing3D] пробный рисунок:', error);
        }
        renderer.setScissorTest(false);
        show(false);
        if (sample) scene.remove(sample.fill, sample.edge);
    }

    /** Вода по шагам: её сборку ведёт она сама (поле raising), здесь её шаги встают в шаги сборки сцены. Не собралась: простой пруд. */
    *_raiseWater() {
        // Строка в yield у шагов сборки это имя шага для замеров (.agents/кадры/entry.mjs), ведущему она ничего не говорит
        const { T, view } = this;
        // Воде уходят числа ядра, чтобы она не держала свои: вся таблица world и готовые высота глаз, берег (куда доводят улов) и места
        // заброса по глубинам, всё в метрах сцены
        const place = dist => FishingScene.world(dist, 0, {});
        const options = {
            quality: view.lite ? 'simple' : 'full', lite: Boolean(view.lite), still: Boolean(view.still),
            world: { ...this.world }, eyeY: this.world.eye, shoreZ: place(0).z, farZ: place(1).z, veer: this.world.veer,
            spots: (view.depths ?? []).map(depth => ({ id: depth.id, dist: depth.dist, ...place(depth.dist) })),
            // Берег воды догружается сам: когда он готов, ей нужен кадр и в покое
            redraw: () => this.host?.redraw(),
            // Сборка по шагам, и долгая работа воды после сборки (набор берега) тоже кусками, тем же ведущим
            staged: true,
            chore: (steps, fail) => this._chore(steps, fail),
            // Предмет воды, который вот-вот будет показан (настоящий берег), один раз рисуется в точку: его буферы у видеочипа до нужного кадра
            proof: part => this._proofPart(part),
        };
        let water = null;
        if (typeof FishingWater3D === 'function') {
            try {
                water = new FishingWater3D(T, options);
                if (water.raising) {
                    for (const pause of water.raising) yield pause;
                    water.raising = null;
                }
                if (!water.group?.isObject3D) throw new Error('у воды нет group');
            } catch (error) {
                console.error('[Fishing3D] FishingWater3D:', error);
                water = null;
            }
        }
        // lake: сама вода без обёртки, для шагов прогрева; у простого пруда её нет
        this.lake = water;
        this.water = this._guard(water ?? new FishingRender3DPond(T));
        this.scene.add(this.water.group);
        if (this.view.still) this.water.setQuality('still', Boolean(this.view.lite));
    }

    /** Вода пишется отдельно: сбой в её методе не должен ронять кадр. Упавшая вода заменяется простым прудом. */
    _guard(water) {
        if (water instanceof FishingRender3DPond) return water;
        const safe = { group: water.group, look: water.look, sun: water.sun, under: water.under, busy: false, constructor: water.constructor };
        Object.defineProperty(safe, 'idleFrameMs', { get: () => water.idleFrameMs });
        Object.defineProperty(safe, 'quality', { get: () => water.quality });
        for (const name of ['update', 'ripple', 'splash', 'wake', 'heightAt', 'setQuality', 'dispose']) {
            // Четыре аргумента (столько у wake, у остальных меньше), а не список: update и heightAt зовутся каждый кадр
            safe[name] = (a, b, c, d) => {
                if (typeof water[name] !== 'function') return undefined;
                try {
                    const answer = water[name](a, b, c, d);
                    safe.busy = water.busy === true;
                    return answer;
                } catch (error) {
                    console.error(`[Fishing3D] water.${name}:`, error);
                    if (name !== 'dispose' && this.scene && this.water === safe) {
                        this.scene.remove(water.group);
                        try {
                            water.dispose?.();
                        } catch (failure) {
                            console.error('[Fishing3D] water.dispose:', failure);
                        }
                        this.water = new FishingRender3DPond(this.T);
                        this.scene.add(this.water.group);
                    }
                    return undefined;
                }
            };
        }
        return safe;
    }

    /** Пара материалов: заливка и контур. gear: снасть с тёмным контуром; catch: улов с цветным контуром и изгибом тела. */
    _toon(kind) {
        const { T } = this;
        const glsl = FISHING_3D_GLSL;
        const gear = kind === 'gear';
        const tones = FISHING_3D.tones;
        const tone = (hex, power) => {
            const color = new T.Color(hex);
            return { value: new T.Vector4(color.r, color.g, color.b, power) };
        };
        const uBend = { value: new T.Vector3(0, 0, 1) };
        // Улов на показе освещён полнее снасти: кромка и отсвет воды в полную силу, у удилища и поплавка вполсилы
        const fill = this._keep(new T.ShaderMaterial({
            uniforms: { uSun: this.shared.uSun, uRimDir: this.shared.uRimDir, uBend, uRim: tone(tones.rim, gear ? 0.5 : 0.9), uBounce: tone(tones.bounce, gear ? 0.18 : 0.3) },
            vertexShader: glsl.bend + glsl.fillVertex,
            fragmentShader: glsl.fillFragment,
        }));
        const edge = this._keep(new T.ShaderMaterial({
            uniforms: {
                uPixel: this.shared.uPixel,
                uBend,
                uWidth: { value: gear ? new T.Vector3(1.1, 2.6, 2.4) : new T.Vector3(1.6, 3, 3.6) },
            },
            vertexShader: glsl.bend + glsl.edgeVertex,
            fragmentShader: glsl.edgeFragment,
            side: T.BackSide,
        }));
        return { fill, edge, uBend };
    }

    /** Сетка с контуром: две сетки на одной геометрии. */
    _pair(geometry, toon, parent) {
        const { T } = this;
        const fill = new T.Mesh(geometry, toon.fill);
        const edge = new T.Mesh(geometry, toon.edge);
        fill.frustumCulled = false;
        edge.frustumCulled = false;
        parent.add(edge, fill);
        return { fill, edge };
    }

    // ===================================
    //  Размеры и камера
    // ===================================

    /**
     * Холст и проекция под размер поля. Ответ true: буфер холста создан заново и пуст. Фокус считается от ширины, ось взгляда стоит на centre ширин от верха: смена высоты
     * открывает и закрывает картинку снизу, а не масштабирует её.
     */
    _fit(force = false, draft = null) {
        const { view } = this;
        // draft: сцена ещё собирается, буфер заводится заранее на рендерере из запаса, см. _assemble
        const renderer = draft?.renderer ?? this.renderer;
        const canvas = draft?.canvas ?? this.canvas;
        const look = FISHING_3D;
        const { width } = view;
        // Буфер заводится на всё поле, а не на его видимую часть: низ поля между забросами закрыт формой ставки (view.full больше view.height),
        // и к её уходу на забросе буфер уже нужной высоты
        const height = Math.max(view.height, view.full || 0);
        // Предел плотности по классу устройства, см. density в FISHING_3D. Ступени снижения из-за долгих кадров: с родной плотности первая
        // сразу на обычный предел (каждая ступень это новый буфер, а между 3,25 и 2 выигрыш в кадрах большой), дальше по 0,8
        const base = view.lite ? look.densityLite : look.density;
        const native = this.high ? Math.max(base, window.devicePixelRatio || view.dpr || 1) : base;
        const eased = native > base ? 1 : 0;
        const cap = this.thrift === 0 ? native : base * 0.8 ** (this.thrift - eased);
        // Число точек считается по буферу, а он бывает выше поля: иначе там, где предел точек действует, плотность менялась бы на каждом забросе
        const kept = this.tall > 0 && width <= this.wide * 1.1 && width >= this.wide * 0.9;
        const area = Math.max(width, kept ? this.wide : 0) * Math.max(height, kept ? this.tall : 0);
        const budget = this.high && this.thrift === 0 ? look.pixelsHigh : look.pixels;
        const ratio = Math.max(0.75, Math.min(this.high ? window.devicePixelRatio || view.dpr || 1 : view.dpr || 1, cap, Math.sqrt(budget / area)));
        // Буфер холста без нужды не меняется: новый буфер со сглаживанием на телефоне стоит 20–30 мс главного потока и кадр-два следом.
        // Форма ставки на каждом забросе и итоге только открывает и закрывает низ поля, буфер при этом тот же. Меняется само поле
        // (клавиатура, поворот экрана): пока оно помещается в буфер, он остаётся: лишний низ и правый край холста режет контейнер поля,
        // картинка в поле та же, см. _project. Не помещается: буфер растёт сразу. Помещается, но плотность уже другая или поле
        // заметно уже (поворот экрана): буфер пересоздаётся, только если это держится полсекунды, см. refitAt в paint.
        // force: плотность меняет сам рендерер или полсекунды прошли, буфер встаёт по полю сразу
        const fits = this.tall > 0 && width <= this.wide && height <= this.tall;
        const exact = ratio === this.tallRatio && width >= this.wide * 0.9;
        const fresh = !fits || (force && !exact);
        if (fresh) {
            const grown = fits || (exact && width <= this.wide * 1.1);
            this.wide = grown && !force ? Math.max(this.wide, width) : width;
            this.tall = grown && !force ? Math.max(this.tall, height) : height;
            this.tallRatio = ratio;
            this.refitAt = 0;
            // Смена плотности у three сама пересоздаёт буфер в прежнем размере: при той же плотности лишний буфер не заводится
            if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
            renderer.setSize(this.wide, this.tall, false);
            canvas.style.width = `${this.wide}px`;
            canvas.style.height = `${this.tall}px`;
        } else if (exact) {
            this.refitAt = 0;
        } else if (!this.refitAt) {
            this.refitAt = performance.now() + 500;
        }
        // Плотность, с которой холст рисуется сейчас
        this.ratio = this.tallRatio;
        const { wide, tall } = this;
        // Для счётчика настоящего телефона: запись появляется, когда сменилось само поле или буфер; форма ставки, которая открыла или закрыла
        // низ поля, записи не даёт
        const size = `${width}x${height}@${Math.round(ratio * 100) / 100}`;
        const mark = `${size}${fresh ? '+' : exact ? '=' : '~'}`;
        if (this.fitLog && this.fitLog.length < 8 && (fresh || mark !== this.fitMark)) this.fitLog.push(mark);
        this.fitMark = fresh ? `${size}=` : mark;
        if (draft) return fresh;
        this.focal = (width / 2) / Math.tan((look.fov * Math.PI) / 360);
        this._project();
        this.shared.uPixel.value.set(2 / wide, 2 / tall);
        this.shownFit = '';
        // Поле сменило высоту посреди показа: улов садится заново, чтобы подпись под ним не ушла под край и не наехала на него
        const { show } = this;
        if (show) {
            Object.assign(show, this._dress(show.model, show.prize));
            if (show.time >= show.life) show.at.copy(show.home);
        }
        return fresh;
    }

    /**
     * Проекция. Ось взгляда стоит на centre ширин от верха поля; ручка drop на время ожидания и борьбы сдвигает её
     * к середине поля: на высоком поле вниз, на низком вверх. Окно взгляда идёт от левого верхнего угла на размер буфера холста
     * (wide на tall), он не меньше поля: то, что ниже и правее поля, рисуется, но не видно, см. _fit.
     */
    _project() {
        const { view, camera } = this;
        const { width, height } = view;
        const base = FISHING_3D.centre * width;
        this.axis = base + (height / 2 - base) * this.drop;
        const full = 2 * this.axis;
        camera.fov = (Math.atan(full / 2 / this.focal) * 360) / Math.PI;
        camera.aspect = width / full;
        camera.setViewOffset(width, full, 0, 0, this.wide || width, this.tall || height);
    }

    /**
     * Низ холста ниже видимой части поля закрыт панелью (между забросами это треть холста) или срезан контейнером: его точки видеочип
     * не красит. Запас в две точки CSS: кромка видимой части при дробной плотности не ложится на строку буфера. Зовётся перед каждым кадром:
     * пробный рисунок (_prime) ставит своё окно и снимает его.
     */
    _crop() {
        const { renderer, view } = this;
        const open = Math.min(this.tall, Math.ceil(view.height) + 2);
        if (open < this.tall) renderer.setScissor(0, this.tall - open, this.wide, open);
        renderer.setScissorTest(open < this.tall);
    }

    /**
     * Долгие кадры в борьбе и в ожидании поклёвки (там кадры тоже идут подряд): плотность холста снижается ступенями, вода получает
     * качество ниже. На сильном устройстве первая ступень только возвращает обычную плотность вместо родной: вода при этом остаётся полной,
     * а снижение запоминается на три дня, чтобы каждый вход в игру не начинался с долгих кадров, см. eased.
     */
    _thrift(frame, dt) {
        const watched = frame.phase === 'fighting' || (frame.phase === 'waiting' && !frame.lite);
        if (!watched || !dt) return;
        this.slow = dt > 0.026 ? this.slow + dt : Math.max(0, this.slow - dt * 2);
        if (this.slow < 1.5 || this.thrift >= 3) return;
        this.slow = 0;
        this.thrift += 1;
        const easing = this.high && this.thrift === 1 && this.tallRatio > FISHING_3D.density;
        if (easing) FishingRender3D.eased(true);
        // Смена качества воды пересобирает её шейдер, в борьбе это заметная пауза: вода упрощается перед следующим забросом, см. 'reset'
        if (!easing) this.frugal = true;
        // Буфер с новой плотностью встанет перед следующим кадром, см. refitAt в paint: этот кадр уже нарисован и не должен пропасть
        this.refitAt = 1;
    }

    _kick(pitch, roll, zoom) {
        this.kickSpeed.x += pitch * 14;
        this.kickSpeed.y += roll * 14;
        this.kickSpeed.z += zoom * 14;
    }

    _stepCamera(frame, dt, still) {
        const { camera, kick, kickSpeed } = this;
        const look = FISHING_3D;
        const rad = Math.PI / 180;
        const moves = !still && !frame.lite;
        // Толчки от событий: пружина возвращает взгляд на место
        for (let left = moves ? dt : 0; left > 0; left -= 1 / 120) {
            const step = Math.min(left, 1 / 120);
            for (const axis of ['x', 'y', 'z']) {
                kickSpeed[axis] += (-170 * kick[axis] - 15 * kickSpeed[axis]) * step;
                kick[axis] += kickSpeed[axis] * step;
            }
        }
        if (!moves) {
            kick.set(0, 0, 0);
            kickSpeed.set(0, 0, 0);
        }
        // Взгляд идёт за уловом вбок, в красной зоне камеру мелко трясёт. На наезде дрожь и покачивание делятся на него,
        // иначе вдали они вдвое заметнее
        const fighting = frame.phase === 'fighting' || frame.phase === 'hooked';
        const chase = look.chase;
        const goal = fighting && moves ? Math.atan2(-this.entry.x, -this.entry.z) * chase.follow : 0;
        this.look = moves ? this.look + (goal - this.look) * Math.min(1, dt * chase.turn) : 0;
        const calm = 1 / Math.max(1, this.zoom);
        const over = frame.red && moves ? calm * FishingRender3D.clamp(((frame.tension ?? 0) - 0.8) / 0.2) : 0;
        const sway = moves && frame.phase !== 'idle' ? calm : 0;
        // Камера идёт за поплавком и уловом, ручки в FISHING_3D.chase. Наезд делает далёкое крупнее, а чем ближе улов к берегу, тем шире
        // взгляд. Наклон держит улов на доле chase.at высоты поля, сдвиг оси оставляет над ним берег и небо. Без движения камера стоит
        const { phase } = frame;
        const eye = this.world.eye;
        const far = still ? -1 : phase === 'waiting' || phase === 'bite' || phase === 'casting' ? this.spot : fighting || phase === 'landed' ? this.fish.dist : -1;
        // Сколько метров до поплавка или улова по воде: по ним считаются наезд и наклон
        const metres = far < 0 ? 0 : -this._surface(far, 0, this.spare).z;
        const near = far < 0 ? 1 : this._zoomAt(metres);
        const aim = far < 0 ? look.pitch : Math.min(chase.pitchMax, FishingRender3D.mix(look.pitch, this._sight(metres), chase.tilt));
        const drop = far < 0 ? 0 : chase.drop;
        // К показу улова камера возвращается быстро: улов вылетает к месту, которое посчитано для взгляда прямо. Скорость
        // набирается за первую шестую показа, чтобы кадр не дёргался в миг вылета
        const quick = phase === 'shown' ? chase.back * FishingRender3D.clamp((frame.reveal?.share ?? 1) * 6) : 0;
        // Шаг не длиннее 1/15 с: после заминки (загрузка модели улова, прогрев шейдера) взгляд продолжает путь, а не прыгает
        const span = Math.min(dt, 1 / 15);
        const pace = rate => (still ? 1 : 1 - Math.exp(-span * Math.max(rate, quick)));
        this.zoom += (near - this.zoom) * pace(chase.rate);
        // Наклон в два шага: сначала сглаживается цель, за ней идёт взгляд. Цель меняется скачком (заброс, подсечка, выход к показу),
        // а взгляд трогается и останавливается мягко
        this.aim += (aim - this.aim) * pace(chase.dip * 2);
        this.pitch += (this.aim - this.pitch) * pace(chase.dip);
        if (Math.abs(drop - this.drop) > 0.0005) {
            this.drop += (drop - this.drop) * pace(chase.rate);
            this._project();
        }
        // Боковой сдвиг за уловом: половина его увода вбок, но не дальше strafe метров. Вместе с камерой сдвигается рука, см. _stepRod
        const aside = fighting && !still && chase.strafe > 0 ? FishingRender3D.clamp(this.fish.at.x * 0.5, -chase.strafe, chase.strafe) : 0;
        this.strafe += (aside - this.strafe) * (still || !dt ? (still ? 1 : 0) : Math.min(1, dt * 1.6));
        // Взгляд ещё в пути (возврат после показа или борьбы, толчок): кадры нужны подряд, см. _next
        if (!still && (Math.abs(near - this.zoom) > 0.001 || Math.abs(aim - this.aim) > 0.02 || Math.abs(this.aim - this.pitch) > 0.02 || Math.abs(drop - this.drop) > 0.0005
            || Math.abs(aside - this.strafe) > 0.002 || Math.abs(goal - this.look) > 0.0005 || kick.lengthSq() > 1e-4 || kickSpeed.lengthSq() > 1e-2)) this.moving = true;
        camera.position.set(this.strafe, eye + sway * 0.006 * Math.sin(this.time * 1.3), 0);
        camera.rotation.set(
            (-this.pitch + kick.x + sway * 0.15 * Math.sin(this.time * 0.9) + over * 0.25 * Math.sin(this.time * 71)) * rad,
            this.look + over * 0.2 * rad * Math.sin(this.time * 57),
            (kick.y + sway * 0.12 * Math.sin(this.time * 0.7)) * rad,
        );
        const zoom = this.zoom * (1 + kick.z * 0.01);
        if (camera.zoom !== zoom) {
            camera.zoom = zoom;
            camera.updateProjectionMatrix();
        }
        camera.updateMatrixWorld();
    }

    /** Наезд для улова в стольких метрах. */
    _zoomAt(metres) {
        const chase = FISHING_3D.chase;
        return 1 + chase.zoom * FishingRender3D.clamp((metres - chase.zoomFrom) / (chase.zoomTo - chase.zoomFrom));
    }

    /**
     * На сколько градусов наклонить взгляд вниз, чтобы улов в metres метрах встал на долю chase.at высоты поля. Считается
     * для установившихся наезда и сдвига оси, а не текущих: иначе наклон плыл бы вслед за ними.
     */
    _sight(metres) {
        const { view } = this;
        const chase = FISHING_3D.chase;
        const base = FISHING_3D.centre * view.width;
        const axis = base + (view.height / 2 - base) * chase.drop;
        const below = Math.atan2(chase.at * view.height - axis, this.focal * this._zoomAt(metres));
        return (Math.atan2(this.world.eye, metres) - below) * 180 / Math.PI;
    }

    // ===================================
    //  Кадр: снасть
    // ===================================

    /** Дальность и боковой увод в метры мира: перевод один, у ядра. */
    _world(dist, side, out) {
        const place = FishingScene.world(dist, side, out);
        return place === out ? out : out.set(place.x, place.y, place.z);
    }

    /** Точка на воде над местом dist, side. Под мостки не заходит. */
    _surface(dist, side, out) {
        this._world(dist, side, out);
        out.y = 0;
        out.z = Math.min(out.z, this.shore);
        return out;
    }

    /** Высота волны в точке, если вода её знает: по ней качается поплавок и лежат тень и отметка. */
    _swell(point) {
        const high = this.water.heightAt?.(point.x, point.z);
        return Number.isFinite(high) ? high : 0;
    }

    _enter(frame) {
        const before = this.phase;
        this.phase = frame.phase;
        if (frame.phase === 'lost' && before && frame.reason === 'snap' && !frame.still) this.whip = 0.55;
        if (frame.phase !== 'lost') this.whip = 0;
        if (frame.phase === 'lost') this.lastEnd.copy(this.entry);
        if (frame.phase === 'hooked' || frame.phase === 'fighting') this._preload();
    }

    // ===================================
    //  Показ улова
    // ===================================

    /**
     * Модели улова запрашиваются с первого заброса, когда поплавок встал (и на подсечке, если сцену собрали позже), и по одной:
     * разбор файла занимает кадр-другой, и восемь разборов подряд на подсечке дёргали начало борьбы. К показу они на месте;
     * та, что понадобилась раньше своей очереди, запрашивается сразу, см. _startShow.
     */
    _preload() {
        if (this.preloaded) return;
        this.preloaded = true;
        let queue = Promise.resolve();
        for (const id of ['boot', 'gudgeon', 'perch', 'crucian', 'bream', 'pike', 'catfish', 'duck']) {
            queue = queue.then(() => (this.dead || !this.renderer ? null : this._model(id).loaded));
        }
    }

    _model(id) {
        let record = this.models.get(id);
        if (record) return record;
        record = { id, ready: null, stand: null, loaded: null };
        this.models.set(id, record);
        if (!/^[a-z0-9_-]+$/i.test(id)) return record;
        const path = `${FISHING_3D.models}${id}.glb`;
        record.loaded = new this.T.GLTFLoader().loadAsync(typeof versioned === 'function' ? versioned(path) : path).then((gltf) => {
            if (this.dead || !this.renderer) return;
            gltf.scene.updateMatrixWorld(true);
            const builder = FishingRender3D.shape(this.T);
            const hex = value => (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : null);
            let parts = 0;
            let hang = null;
            gltf.scene.traverse((node) => {
                hang = hang ?? node.userData?.hang ?? null;
                if (!node.isMesh || !node.geometry?.attributes.position) return;
                const material = Array.isArray(node.material) ? node.material[0] : node.material;
                // Краски модельера из extras материала, sRGB: заливка, цвет в тени и обводка или 'none'. Нет их: базовый цвет и производные
                const hints = material?.userData ?? {};
                builder.add(node.geometry, {
                    matrix: node.matrixWorld,
                    color: hex(hints.fill) ?? material?.color ?? '#ffffff',
                    shade: hex(hints.shade),
                    ink: hints.outline === 'none' ? 'none' : hex(hints.outline),
                    gloss: FishingRender3D.clamp(0.9 - (material?.roughness ?? 0.6)),
                    keep: true,
                });
                parts += 1;
            });
            gltf.scene.traverse((node) => {
                node.geometry?.dispose();
            });
            if (!parts) return;
            record.ready = this._measure(builder.build(), id, hang);
            // Показ уже идёт с фигурой из простых тел (сцену собрали сразу на показе): модель встаёт на её место
            if (this.show && this.show.id === id) {
                Object.assign(this.show, this._dress(record.ready, this.show.prize));
                if (this.show.time >= this.show.life) this.show.at.copy(this.show.home);
                this.labelParts.shown = -1;
                this.host?.redraw();
            }
        }).catch((error) => {
            // Модели ещё нет или она не разобралась: остаётся фигура из простых тел
            record.missing = error;
        });
        return record;
    }

    /**
     * Размеры улова и то, как он висит на крючке. how из extras корня модели: 'mouth' рыба, крючок во рту, висит головой вверх
     * и гнётся; 'top' предмет стоит как в жизни и висит под началом координат, его не поворачивают. Без подсказки решает id.
     * Длина рыбы берётся вдоль тела: усы сома шире его самого, по ним он вышел бы мельче остальных.
     */
    _measure(geometry, id, how = null) {
        const { T } = this;
        const box = geometry.boundingBox;
        const size = box.getSize(new T.Vector3());
        const centre = box.getCenter(new T.Vector3());
        const kind = id === 'duck' ? 'duck' : id === 'boot' ? 'boot' : 'fish';
        const mouth = how ? how === 'mouth' : kind === 'fish';
        const hang = new T.Quaternion();
        if (mouth) hang.setFromAxisAngle(new T.Vector3(0, 0, 1), Math.PI / 2);
        return { geometry, kind, hang, centre, bends: mouth, slim: size.y / Math.max(size.x, 0.001), length: mouth ? size.x : Math.max(size.x, size.y, size.z), reach: -box.min.x };
    }

    /** Фигура из простых тел: рыба своих красок, башмак или уточка. */
    _stand(id) {
        const record = this._model(id);
        if (record.stand) return record.stand;
        const { T } = this;
        const builder = FishingRender3D.shape(T);
        const ball = () => new T.SphereGeometry(1, 20, 12);
        if (id === 'boot') {
            builder.add(new T.CylinderGeometry(0.062, 0.055, 0.2, 14), { at: [-0.02, -0.1, 0], color: '#a8703c' })
                .add(ball(), { at: [0.07, -0.215, 0], scale: [0.14, 0.062, 0.062], color: '#a8703c' })
                .add(new T.BoxGeometry(0.31, 0.03, 0.13), { at: [0.06, -0.275, 0], color: '#4d3320', gloss: 0 })
                .add(new T.TorusGeometry(0.06, 0.012, 6, 14), { at: [-0.02, 0, 0], turn: [Math.PI / 2, 0, 0], color: '#6b4526', gloss: 0 });
        } else if (id === 'duck') {
            builder.add(ball(), { at: [-0.25, -0.2, 0], scale: [0.2, 0.15, 0.16], color: '#ffd527', gloss: 0.5 })
                .add(ball(), { at: [-0.43, -0.12, 0], scale: [0.07, 0.06, 0.07], turn: [0, 0, -0.6], color: '#ffd527' })
                .add(ball(), { at: [-0.13, 0, 0], scale: [0.13, 0.125, 0.125], color: '#ffd527', gloss: 0.5 })
                .add(ball(), { at: [-0.02, -0.015, 0], scale: [0.07, 0.03, 0.065], color: '#ff5d1f', gloss: 0.5 })
                .add(ball(), { at: [-0.25, -0.18, 0.15], scale: [0.11, 0.07, 0.03], color: '#ffc21a' })
                .add(ball(), { at: [-0.25, -0.18, -0.15], scale: [0.11, 0.07, 0.03], color: '#ffc21a' });
            for (const side of [1, -1]) builder.add(ball(), { at: [-0.075, 0.045, 0.095 * side], scale: [0.026, 0.03, 0.02], color: '#161616', gloss: 0.9 });
        } else {
            const look = FISHING_3D.stand[id] ?? FISHING_3D.stand.other;
            const long = look.length;
            const tall = long * look.tall;
            const wide = tall * 0.42;
            builder.add(ball(), { at: [-long * 0.46, 0, 0], scale: [long * 0.46, tall / 2, wide / 2], gloss: 0.45, paint: point => (point.y < -0.38 ? look.belly : look.body) })
                .add(ball(), { at: [-long * 0.98, tall * 0.22, 0], scale: [long * 0.13, tall * 0.26, wide * 0.12], turn: [0, 0, 0.5], color: look.fin })
                .add(ball(), { at: [-long * 0.98, -tall * 0.22, 0], scale: [long * 0.13, tall * 0.26, wide * 0.12], turn: [0, 0, -0.5], color: look.fin })
                .add(ball(), { at: [-long * 0.48, tall * 0.46, 0], scale: [long * 0.2, tall * 0.2, wide * 0.1], color: look.fin });
            for (const side of [1, -1]) {
                builder.add(ball(), { at: [-long * 0.14, tall * 0.1, wide * 0.36 * side], scale: [tall * 0.11, tall * 0.11, tall * 0.06], color: '#ffffff', gloss: 0 })
                    .add(ball(), { at: [-long * 0.13, tall * 0.1, wide * 0.42 * side], scale: [tall * 0.06, tall * 0.06, tall * 0.04], color: '#161616', gloss: 0.9 })
                    .add(ball(), { at: [-long * 0.42, -tall * 0.12, wide * 0.5 * side], scale: [long * 0.1, tall * 0.13, wide * 0.08], turn: [0, 0, 0.6], color: look.fin });
            }
        }
        record.stand = this._measure(builder.build(), id);
        return record.stand;
    }
}

FishingRender3D.able = null;
FishingRender3D.whole = false;
FishingRender3D.lib = null;
FishingRender3D.loading = null;
// true: 3D показывается в настоящей игре. Включено по слову владельца: рыбалка ещё не выложена, и на настоящем телефоне 3D
// не проверялся. false возвращает игру в 2D, 3D тогда остаётся только в примерочной
FishingRender3D.ready = true;
// Библиотеку заранее качает оболочка (modulepreload в app.js, вместе со скриптами игры), а берёт её mount. Здесь, при выполнении файла, ничего
// не запускается: файлы игры грузятся уже по касанию карточки на главной, и пробный контекст WebGL (десятки миллисекунд на телефоне)
// создавался бы под пальцем того, кто просто листает список игр
