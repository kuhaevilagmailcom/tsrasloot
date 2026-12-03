// =============================================
//  «Рыбалка» в 3D, часть FishingWater3D: небо, солнце с лучами и облака: купол неба, тела облаков, их расклад и рисунок для отражения.
//  Зона «небо» волны шлифовки, см. «Карта файлов» в devtools/FISHING-POLISH.md.
//  Методы этого класса один раз переносятся в прототип FishingWater3D (FishingWater3D.assemble в fishing-water3d.js) и работают так, будто
//  написаны в нём самом: this это FishingWater3D, имена и поля общие. Устройство целого описано в шапке fishing-water3d.js.
//
//  ── Облака ──
//  Тела в мире, на обоих качествах одни и те же. Двенадцать облаков в секторе 120° перед игроком, расклад и формы лежат
//  в FISHING_WATER3D_SKY ниже: три больших в 380–430 м, два средних, четыре малых высоко (видны на наезде у верха кадра) и три дальних
//  у самого горизонта, в дымке. Облако собрано из шаров на общем плоском дне: большие купола дают очертание, из-за них выглядывают
//  макушки, перед ними вдоль всего дна идёт цепочка малых комьев. Всего 152 кома; форм двенадцать, у каждого облака своя, двух
//  одинаковых силуэтов нет.
//  Ком считается точно в каждой точке экрана: луч из глаз пересекается с шаром. Поэтому контур круглый при любом наезде, а край
//  сглажен сам, переходом шириной в одну точку экрана, и от сглаживания холста не зависит: на упрощённом качестве лесенки тоже нет.
//  Сетка только даёт кому место на экране: прямоугольник лицом к игроку, 2 треугольника на ком. Всё одной сеткой с одним материалом:
//  1 вызов отрисовки, 304 треугольника, без текстур (одна выборка силуэта там, где берег рисованный).
//  Порядок вместо глубины: комья рисуются от дальних к ближним поверх неба, со смешиванием, и глубину не пишут. Ближний ком целиком
//  ложится на дальний, как круг на круг в рисунке; в своём ряду левый ком лежит поверх правого. Камера стоит в центре круга, по которому
//  идут облака, поэтому порядок один на всё время и зашит в сетку. Лес и снасть закрывают облака обычной проверкой глубины.
//  Свет в манере берега и улова: жёсткая ступень, белая шапка сверху и слева, голубая тень снизу и справа. Свет задан относительно
//  взгляда на ком (look.cloudLight: вправо, вверх, к игроку), поэтому облако выглядит одинаково на любом азимуте и высоте и не
//  меняется, пока плывёт. Объём читается по перекрытиям: белый верх ближнего кома лежит на тени дальнего, серп тени на правом
//  боку кома виден на белом соседе.
//  Дно: облако обрезано ровной линией, это дальний край его плоского низа. Над линией тонкая тёмная линза: сам низ, видный
//  снизу. Чем выше облако над горизонтом, тем линза толще; у облаков над самым горизонтом её нет.
//  Дымка: чем дальше облако и чем оно ближе к горизонту, тем больше в нём цвета неба за ним (до половины), у солнца оно теплеет.
//  Солнце и облако: облако закрывает диск, резкого диска на нём нет, само облако светится мягким тёплым пятном; кольцо и лучи выходят
//  из-за него. Большие и средние облака идут выше диска и его не закрывают; перед диском проходят только три дальних малых, вместе
//  около трёх минут из шестнадцати.
//  Место в кадре: большие и средние облака стоят между 7,7° и 12,8° над горизонтом. В покое (верх поля на 13,5°) они в кадре
//  целиком, в борьбе остаются ниже шкалы натяжения (она занимает полосу выше 13° в правой половине кадра). На старте большое облако
//  стоит над солнцем, слева от середины кадра; правый верхний угол, где шкала, пуст.
//  Ход: облака идут по кругу вокруг игрока справа налево, 7,6° в минуту (считает вершинный шейдер по uCloudShift). Ушедшее
//  за левый край сектора (60°, камера дальше 34° не видит) возвращается справа; круг занимает около 16 минут. При «меньше
//  движения» облака стоят.
//  Отражение (полное качество): те же комья один раз в конструкторе снимаются лучами из точки глаз в рисунок 512×128 на весь
//  сектор (_cloudSteps: тело, светлая сторона, дымка; без линзы низа), в том же порядке и с тем же светом, что в шейдере. Вода читает его
//  по отражённому лучу одной выборкой и сдвигает тем же uCloudShift: отражение повторяет очертания и свет облаков и плывёт вместе
//  с ними, пересъёмки и второго прохода нет.
//  Рисованный берег лежит на небе, то есть за облаками, а должен их закрывать: шейдер облаков рисует его поверх себя той же
//  функцией, что и небо (fwShore), пока на этом месте не встал настоящий.
//
//  ── Солнце и небо ──
//  Солнце остаётся рисунком на небе на обоих качествах, и рисунок этот с чёткими краями, как на наклейке: светлый диск с тонким
//  золотым ободком (sunRim), ровное кольцо свечения вокруг и двенадцать лучей-клиньев, через один длинный и короткий. Бока луча чёткие,
//  к концу он светлеет и гаснет; лучи медленно поворачиваются (оборот за 4,7 минуты) и чуть дышат длиной, при «меньше движения» стоят. Радиус диска
//  look.sunSize, тот же, что у диска в отражении.
//  Небо: три тона по высоте (skyLow у горизонта, skyMid, skyTop) и тёплая область вокруг солнца (fwSky, её же видит отражение в воде).
//  Широко небо чуть светлеет, в шести градусах от диска уходит в тёплый белый (sunAir), жёлтым (sunHalo) становится лишь у самого диска:
//  жёлтый, смешанный с синим напрямую, даёт грязно-зелёный переход, а широкий белый гасит синеву. У пологого перехода неба
//  половина ступени цвета размешана шумом по точкам экрана: полос нет.
// =============================================

// Облака: формы, расклад и числа рисунка. Свет и дымка лежат в ядре: look.cloudLight, look.cloudAir, look.cloudDrift
const FISHING_WATER3D_SKY = {
    // Формы облаков. Единица длины: высота облака. wide: ширина. puffs: комья [место по ширине, высота макушки над дном, радиус, ряд].
    // Ряд 0 главный: большие купола, они дают очертание. Ряд 1 стоит за ним: макушки, которые выглядывают из-за куполов. Ряд −1 перед ним:
    // сплошная цепочка малых комьев вдоль всего дна, от края до края. Цепочка без разрывов нужна для чистого рисунка: большой купол
    // показывает над ней белый верх и серп тени справа, а низ купола с обрывками серпов за ней не виден. Купол главного ряда сидит на дне
    // низко (центр не выше половины радиуса над дном), иначе под ним щель
    shapes: {
        big: {
            wide: 2.9,
            puffs: [
                [0.34, 0.44, 0.32, 0], [0.82, 0.70, 0.48, 0], [1.36, 0.86, 0.58, 0], [1.96, 0.72, 0.50, 0], [2.42, 0.50, 0.36, 0],
                [1.04, 1.00, 0.40, 1], [1.64, 0.93, 0.36, 1],
                [0.22, 0.26, 0.22, -1], [0.58, 0.36, 0.28, -1], [1.04, 0.44, 0.34, -1], [1.56, 0.36, 0.28, -1], [1.96, 0.46, 0.34, -1], [2.40, 0.32, 0.26, -1], [2.70, 0.22, 0.19, -1],
            ],
        },
        tower: {
            wide: 2.0,
            puffs: [
                [0.36, 0.50, 0.36, 0], [0.84, 0.74, 0.50, 0], [1.38, 0.72, 0.50, 0], [1.74, 0.42, 0.30, 0],
                [1.02, 1.00, 0.42, 1], [1.46, 0.84, 0.30, 1],
                [0.22, 0.28, 0.22, -1], [0.58, 0.40, 0.30, -1], [1.04, 0.36, 0.28, -1], [1.44, 0.44, 0.32, -1], [1.80, 0.26, 0.20, -1],
            ],
        },
        long: {
            wide: 3.6,
            puffs: [
                [0.36, 0.46, 0.34, 0], [0.84, 0.70, 0.48, 0], [1.40, 0.84, 0.56, 0], [1.98, 0.66, 0.46, 0], [2.50, 0.80, 0.54, 0], [3.02, 0.56, 0.40, 0], [3.30, 0.36, 0.26, 0],
                [1.10, 0.98, 0.36, 1], [2.22, 1.00, 0.36, 1],
                [0.20, 0.24, 0.20, -1], [0.54, 0.34, 0.27, -1], [0.98, 0.42, 0.32, -1], [1.46, 0.34, 0.27, -1], [1.86, 0.44, 0.33, -1], [2.36, 0.36, 0.28, -1], [2.78, 0.42, 0.32, -1], [3.18, 0.30, 0.24, -1],
                [3.42, 0.20, 0.17, -1],
            ],
        },
        puff: {
            wide: 1.9,
            puffs: [
                [0.40, 0.56, 0.40, 0], [0.92, 0.84, 0.58, 0], [1.42, 0.60, 0.42, 0],
                [0.80, 1.00, 0.40, 1],
                [0.22, 0.28, 0.22, -1], [0.60, 0.40, 0.30, -1], [1.04, 0.34, 0.27, -1], [1.44, 0.40, 0.30, -1], [1.72, 0.22, 0.18, -1],
            ],
        },
        lean: {
            wide: 2.3,
            puffs: [
                [0.34, 0.42, 0.30, 0], [0.76, 0.62, 0.42, 0], [1.22, 0.74, 0.50, 0], [1.70, 0.86, 0.58, 0], [2.02, 0.48, 0.34, 0],
                [1.48, 1.00, 0.38, 1],
                [0.20, 0.24, 0.20, -1], [0.54, 0.36, 0.28, -1], [0.98, 0.32, 0.26, -1], [1.38, 0.44, 0.33, -1], [1.84, 0.38, 0.29, -1], [2.12, 0.22, 0.18, -1],
            ],
        },
        flat: {
            wide: 2.6,
            puffs: [
                [0.34, 0.44, 0.32, 0], [0.80, 0.70, 0.48, 0], [1.34, 0.86, 0.60, 0], [1.86, 0.64, 0.46, 0], [2.26, 0.42, 0.30, 0],
                [1.08, 1.00, 0.34, 1],
                [0.20, 0.24, 0.20, -1], [0.56, 0.38, 0.29, -1], [1.00, 0.34, 0.27, -1], [1.42, 0.44, 0.33, -1], [1.88, 0.34, 0.27, -1], [2.22, 0.28, 0.22, -1], [2.44, 0.18, 0.16, -1],
            ],
        },
        twin: {
            wide: 2.6,
            puffs: [
                [0.38, 0.50, 0.36, 0], [0.84, 0.80, 0.54, 0], [1.36, 0.58, 0.42, 0], [1.82, 0.76, 0.52, 0], [2.26, 0.44, 0.32, 0],
                [1.02, 1.00, 0.36, 1], [1.68, 0.90, 0.30, 1],
                [0.22, 0.28, 0.22, -1], [0.60, 0.40, 0.30, -1], [1.06, 0.32, 0.26, -1], [1.44, 0.42, 0.32, -1], [1.90, 0.34, 0.27, -1], [2.24, 0.30, 0.23, -1], [2.44, 0.18, 0.16, -1],
            ],
        },
        heap: {
            wide: 1.7,
            puffs: [
                [0.36, 0.52, 0.36, 0], [0.84, 0.82, 0.56, 0], [1.30, 0.56, 0.40, 0],
                [0.70, 1.00, 0.40, 1], [1.10, 0.86, 0.30, 1],
                [0.20, 0.26, 0.20, -1], [0.54, 0.38, 0.29, -1], [0.94, 0.32, 0.26, -1], [1.28, 0.38, 0.29, -1], [1.54, 0.20, 0.17, -1],
            ],
        },
        bun: {
            wide: 1.6,
            puffs: [
                [0.38, 0.62, 0.42, 0], [0.90, 0.88, 0.60, 0], [1.26, 0.50, 0.36, 0],
                [0.62, 1.00, 0.36, 1],
                [0.20, 0.26, 0.20, -1], [0.56, 0.38, 0.29, -1], [0.98, 0.34, 0.27, -1], [1.34, 0.28, 0.22, -1],
            ],
        },
        wisp: {
            wide: 3.0,
            puffs: [
                [0.34, 0.50, 0.34, 0], [0.80, 0.76, 0.52, 0], [1.34, 0.64, 0.46, 0], [1.86, 0.84, 0.58, 0], [2.40, 0.58, 0.42, 0], [2.70, 0.36, 0.26, 0],
                [1.62, 1.00, 0.34, 1],
                [0.20, 0.26, 0.20, -1], [0.56, 0.40, 0.30, -1], [1.02, 0.34, 0.27, -1], [1.44, 0.44, 0.33, -1], [1.94, 0.36, 0.28, -1], [2.34, 0.42, 0.31, -1], [2.70, 0.26, 0.21, -1],
                [2.86, 0.16, 0.14, -1],
            ],
        },
        slope: {
            wide: 2.5,
            puffs: [
                [0.40, 0.60, 0.42, 0], [0.92, 0.86, 0.60, 0], [1.46, 0.62, 0.44, 0], [1.92, 0.46, 0.34, 0], [2.24, 0.32, 0.24, 0],
                [0.70, 1.00, 0.38, 1],
                [0.22, 0.28, 0.22, -1], [0.60, 0.42, 0.32, -1], [1.08, 0.36, 0.28, -1], [1.50, 0.40, 0.30, -1], [1.92, 0.30, 0.24, -1], [2.28, 0.24, 0.19, -1], [2.40, 0.14, 0.12, -1],
            ],
        },
        ridge: {
            wide: 2.8,
            puffs: [
                [0.36, 0.50, 0.36, 0], [0.86, 0.72, 0.50, 0], [1.42, 0.80, 0.56, 0], [1.98, 0.66, 0.46, 0], [2.42, 0.46, 0.33, 0],
                [0.66, 0.88, 0.32, 1], [1.20, 1.00, 0.36, 1], [1.78, 0.94, 0.32, 1],
                [0.20, 0.26, 0.20, -1], [0.56, 0.36, 0.28, -1], [0.98, 0.44, 0.33, -1], [1.46, 0.34, 0.27, -1], [1.88, 0.42, 0.32, -1], [2.32, 0.32, 0.25, -1], [2.62, 0.20, 0.17, -1],
            ],
        },
    },
    // Расклад на старте: [азимут середины, высота дна над горизонтом, высота облака (градусы, как видно от глаз), метры от игрока, форма,
    // зеркально]. Ширина облака в градусах это его высота на wide формы. Солнце стоит на азимуте −10°, диск от 4,55° до 7,05°: первые пять
    // облаков идут над ним, макушкой не выше 12,8° (выше в борьбе стоит шкала натяжения); следующие четыре малые и высокие, их видно
    // только на наезде; последние три дальние, у горизонта, и проходят перед диском
    clouds: [
        [-5, 7.7, 5.0, 380, 'big', 0],
        [42, 8.3, 4.2, 430, 'long', 0],
        [-44, 7.8, 4.9, 400, 'tower', 1],
        [21, 9.2, 3.4, 520, 'twin', 0],
        [-27, 9.6, 3.0, 560, 'lean', 0],
        [-14, 14.6, 2.6, 480, 'puff', 1],
        [30, 15.5, 2.4, 540, 'flat', 1],
        [-52, 15, 2.8, 500, 'heap', 0],
        [55, 13.8, 2.6, 520, 'bun', 0],
        [9, 3.6, 2.2, 720, 'wisp', 0],
        [-36, 4.2, 2.4, 700, 'slope', 1],
        [34, 4.5, 2.6, 730, 'ridge', 0],
    ],
    // На сколько высот облака ряд отстоит от главного по дальности: только чтобы ближний ком лёг поверх дальнего
    row: 0.06,
    // Свет на коме: тень там, где dot(нормаль, свет) меньше этого числа. Ноль делит шар пополам, больше нуля: светлая шапка меньше
    shade: 0.38,
    // Плоский низ облака, видный снизу: на сколько высот облака он уходит к игроку от линии дна под серединой облака; к краям сходит на нет
    under: 0.45,
};

class FishingWater3DSky {
    /**
     * Облака: список комьев по формам и раскладу из FISHING_WATER3D_SKY. Ком это шар на общем плоском дне своего облака. По списку
     * собирается сетка (_buildClouds) и снимается рисунок для отражения (_cloudSteps), поэтому они совпадают. Ком: центр x, y, z
     * и радиус r в метрах, номер своего облака cloud, его азимут az и дальность dist, своя дальность far. У облака: floor тангенс высоты
     * линии дна над горизонтом, half половина ширины в радианах, under глубина плоского низа в долях дальности. Список идёт
     * от дальних комьев к ближним: в этом порядке они и рисуются, ближний поверх дальнего
     */
    _cloudPlan() {
        if (this.cloudPlan) return this.cloudPlan;
        const look = this.look, sky = FISHING_WATER3D_SKY;
        const rad = Math.PI / 180, eye = look.world.eye;
        const puffs = [];
        sky.clouds.forEach(([az, low, tall, dist, shape, mirror], cloud) => {
            const form = sky.shapes[shape];
            const base = eye + dist * Math.tan(low * rad);
            const high = dist * (Math.tan((low + tall) * rad) - Math.tan(low * rad));
            for (const [place, top, radius, row] of form.puffs) {
                const along = ((mirror ? form.wide - place : place) - form.wide / 2) * high;
                // В своём ряду левый ком чуть ближе правого и ложится поверх него: свет слева, и теневой бок каждого кома виден на белом соседе
                const turn = az * rad + along / dist, far = dist + row * sky.row * high + along * 0.001;
                puffs.push({
                    cloud, az: az * rad, r: radius * high, far, dist, x: Math.sin(turn) * far, y: base + (top - radius) * high, z: -Math.cos(turn) * far,
                    floor: (base - eye) / dist, half: form.wide * high / dist / 2, under: sky.under * high / dist,
                });
            }
        });
        puffs.sort((a, b) => b.dist - a.dist || a.cloud - b.cloud || b.far - a.far);
        this.cloudPlan = puffs;
        return puffs;
    }

    /**
     * Рисунок облаков для отражения в воде: те же комья (_cloudPlan), как они видны от глаз, на развёртке сектора: по ширине азимут,
     * по высоте тангенс высоты. R тело облака, G его светлая сторона, A дымка, B не занят. Слои слегка размыты, резкий край
     * и ступень света возвращает порог в шейдере (fwCloud). Видимость и свет считаются так же, как в шейдере облаков. Тёмной линзы низа
     * в рисунке нет: она тоньше его строки и в воде выходила широкой зубчатой полосой, облако в отражении из двух тонов.
     * Шаги сборки воды, см. _raise: ком за шаг, размытие и упаковка полосами; ответ генератора готовая текстура
     */
    *_cloudSteps() {
        const look = this.look, sky = FISHING_WATER3D_SKY;
        const [w, h] = look.cloudMap;
        const eye = look.world.eye;
        // Рисунок зависит только от чисел облаков и высоты глаз: при повторном входе в игру берётся готовый
        const key = JSON.stringify([look.cloudMap, look.cloudLow, look.cloudHigh, look.cloudRepeat, look.cloudAir, look.cloudLight, sky, eye]);
        const kept = FishingWater3D.cloudKept;
        if (kept && kept.key === key) {
            this.cloudBand = kept.band;
            return this._cloudOf(kept.data, w, h);
        }
        const sector = Math.PI * 2 / look.cloudRepeat, tall = look.cloudHigh - look.cloudLow;
        const size = Math.hypot(...look.cloudLight);
        const [lightX, lightY, lightZ] = look.cloudLight.map(value => value / size);
        // Дымка на облаке: дальнее уходит в цвет неба, низкое у самого горизонта тоже. Та же формула в шейдере, fwCloudHaze
        const [near, full, most] = look.cloudAir;
        const ease = (value) => {
            const t = value < 0 ? 0 : value > 1 ? 1 : value;
            return t * t * (3 - 2 * t);
        };
        // Слои: тело, светлая сторона, дымка
        const layers = [0, 1, 2].map(() => new Float32Array(w * h));
        const row = rise => (rise - look.cloudLow) / tall * h;
        // Строки рисунка, в которых есть облака: размытие идёт только по ним
        let first = h, last = 0;
        // Комья идут от дальних к ближним: ближний ложится поверх дальнего, как на небе
        for (const puff of this._cloudPlan()) {
            yield;
            const flat = Math.hypot(puff.x, puff.z), az = Math.atan2(puff.x, -puff.z);
            const half = Math.asin(Math.min(1, puff.r / flat)) * 1.04;
            const j0 = Math.max(2, Math.floor(row(puff.floor))), j1 = Math.min(h - 3, Math.ceil(row((puff.y + puff.r - eye) / (flat - puff.r))));
            const i0 = Math.floor((az - half) / sector * w), i1 = Math.ceil((az + half) / sector * w);
            const ox = puff.x, oy = puff.y - eye, oz = puff.z, gap = ox * ox + oy * oy + oz * oz - puff.r * puff.r;
            // Свет задан относительно взгляда на ком: вправо, вверх и к игроку
            const span = Math.hypot(ox, oy, oz), vx = ox / span, vy = oy / span, vz = oz / span;
            const sx = -vz / Math.hypot(vx, vz), sz = vx / Math.hypot(vx, vz);
            const lx = sx * lightX - sz * vy * lightY - vx * lightZ, ly = (sz * vx - sx * vz) * lightY - vy * lightZ, lz = sz * lightX + sx * vy * lightY - vz * lightZ;
            first = Math.min(first, j0);
            last = Math.max(last, j1);
            // Синус и косинус азимута столбца одни на все строки кома: считаются один раз на столбец
            const sines = new Float64Array(i1 - i0 + 1), cosines = new Float64Array(i1 - i0 + 1);
            for (let i = i0; i <= i1; i++) {
                const turn = (i + 0.5) / w * sector;
                sines[i - i0] = Math.sin(turn);
                cosines[i - i0] = Math.cos(turn);
            }
            for (let j = j0; j <= j1; j++) {
                const rise = look.cloudLow + (j + 0.5) / h * tall;
                // Ниже этой черты облака нет: его дно обрезано ровной линией
                if (rise < puff.floor) continue;
                const len = Math.sqrt(1 + rise * rise);
                const hazeLow = 0.6 * (1 - ease((rise - 0.03) / 0.13));
                for (let i = i0; i <= i1; i++) {
                    // Луч из глаз в эту точку рисунка: попал ли он в шар и на светлую ли его сторону
                    const dx = sines[i - i0] / len, dy = rise / len, dz = -cosines[i - i0] / len;
                    const along = ox * dx + oy * dy + oz * dz, root = along * along - gap;
                    if (root < 0) continue;
                    const reach = along - Math.sqrt(root);
                    const lit = ((reach * dx - ox) * lx + (reach * dy - oy) * ly + (reach * dz - oz) * lz) / puff.r > sky.shade ? 1 : 0;
                    const k = j * w + (i % w + w) % w;
                    layers[0][k] = 1;
                    layers[1][k] = lit;
                    layers[2][k] = Math.max(most * ease((reach - near) / (full - near)), hazeLow);
                }
            }
        }
        // Размытие на пару точек: по кругу рисунок замкнут, по высоте нет. Облака не подходят к верхней и нижней строке ближе чем на две
        const spare = new Float32Array(w * h);
        const from = Math.max(0, first - 2), to = Math.min(h - 1, last + 2);
        for (const layer of layers) {
            for (let j = first; j <= last; j++) {
                if ((j & 15) === 0) yield;
                const o = j * w;
                for (let i = 0; i < w; i++) {
                    const a = o + (i < 2 ? i + w - 2 : i - 2), b = o + (i < 1 ? w - 1 : i - 1), c = o + (i + 1 < w ? i + 1 : 0), d = o + (i + 2 < w ? i + 2 : i + 2 - w);
                    spare[o + i] = (layer[a] + layer[d] + 4 * (layer[b] + layer[c]) + 6 * layer[o + i]) * 0.0625;
                }
            }
            for (let j = from; j <= to; j++) {
                if ((j & 15) === 0) yield;
                const a = Math.max(0, j - 2) * w, b = Math.max(0, j - 1) * w, c = Math.min(h - 1, j + 1) * w, d = Math.min(h - 1, j + 2) * w, o = j * w;
                for (let i = 0; i < w; i++) layer[o + i] = (spare[a + i] + spare[d + i] + 4 * (spare[b + i] + spare[c + i]) + 6 * spare[o + i]) * 0.0625;
            }
        }
        const data = new Uint8Array(w * h * 4);
        // Строки рисунка, в которых хоть что-то есть: выше и ниже их шейдер воды рисунок не читает, см. FW_CLOUD_BAND
        let inked = h, inkedLast = -1;
        // Тело и светлая сторона идут в R и G, дымка в A
        const channels = [0, 1, 3];
        for (let i = 0; i < w * h; i++) {
            if ((i & 8191) === 0) yield;
            let any = 0;
            for (let c = 0; c < 3; c++) {
                const value = Math.round(255 * layers[c][i]);
                data[i * 4 + channels[c]] = value;
                any |= value;
            }
            if (any) {
                const j = Math.floor(i / w);
                if (j < inked) inked = j;
                inkedLast = j;
            }
        }
        // Доля высоты рисунка, ниже и выше которой выборка со сглаживанием даёт ровно ноль, с запасом в строку. Рисунок дошёл до края:
        // крайняя строка тянется за край, и границы с этой стороны нет. Пустой рисунок: полоса пустая
        const band = inkedLast < 0 ? [1, 0] : [inked > 0 ? (inked - 1.5) / h : -1000, inkedLast < h - 1 ? (inkedLast + 2.5) / h : 1000];
        this.cloudBand = band;
        FishingWater3D.cloudKept = { key, data, band };
        return this._cloudOf(data, w, h);
    }

    /** Текстура рисунка облаков из готовых точек: у каждой воды своя, точки общие. */
    _cloudOf(data, w, h) {
        const { THREE } = this;
        const texture = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.ClampToEdgeWrapping;
        texture.magFilter = texture.minFilter = THREE.LinearFilter;
        return this._keep(texture);
    }

    _buildSky() {
        const { THREE } = this;
        const u = this.uniforms;
        const material = this._material({
            uniforms: { uSil: u.uSil, uSunDir: u.uSunDir, uSunRight: u.uSunRight, uSunUp: u.uSunUp, uSunSpin: u.uSunSpin, uShoreIn: u.uShoreIn },
            vertexShader: `
varying vec3 vDir;
void main() {
    vDir = position;
    // Купол всегда вокруг камеры и на самой дальней глубине: от camera.far не зависит и рисуется только там, где нет воды и предметов
    vec4 at = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
    gl_Position = at.xyww;
}`,
            fragmentShader: `
#define FW_SKY
${this._glslTones()}
${this._glslNumbers()}
${this._glslBackdrop()}
uniform float uShoreIn;
varying vec3 vDir;
void main() {
    vec3 d = normalize(vDir);
    vec3 c = fwSky(d);
    c = fwSun(c, d);
    float az = atan(d.x, -d.z);
    float y = cameraPosition.y + FW_FAR * d.y / max(length(d.xz), 0.0001);
    // Рисованный берег гаснет там, где встал настоящий: в секторе перед игроком. По сторонам и за спиной он остаётся
    float real = uShoreIn * (1.0 - smoothstep(FW_SECTOR - 0.14, FW_SECTOR - 0.04, abs(az)));
    float aa = clamp(fwidth(y) * 0.75, 0.01, 4.0);
    // Там, где настоящий берег встал целиком, рисованный в итог не входит и не считается
    if (real < 1.0) c = mix(fwShore(c, az, y, aa), c, real);
    // Половина ступени цвета шумом по точкам экрана: пологий переход неба не ложится полосами, сам шум глазу не виден
    c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
    gl_FragColor = vec4(c, 1.0);
}`,
            side: THREE.BackSide,
            depthWrite: false,
        });
        this.sky = new THREE.Mesh(this._geometry(new THREE.BoxGeometry(2, 2, 2)), material);
        this.sky.frustumCulled = false;
        this.sky.renderOrder = 6;
        this.group.add(this.sky);
    }

    /**
     * Облака: комья из _cloudPlan одной сеткой с одним материалом, один вызов отрисовки. Ком стоит в мире (от 330 до 780 м) и считается
     * в каждой точке экрана точно: луч из глаз пересекается с шаром, поэтому контур круглый при любом наезде, а край сглажен и там,
     * где сглаживания холста нет. Сетка только даёт кому место на экране: прямоугольник, повёрнутый к игроку и обрезанный по линии дна.
     * Комья рисуются от дальних к ближним поверх неба и глубину не пишут; лес и снасть закрывают их проверкой глубины
     */
    _buildClouds() {
        const { THREE } = this;
        const u = this.uniforms;
        const plan = this._cloudPlan();
        const eye = this.look.world.eye;
        const position = new Float32Array(plan.length * 12), corner = new Float32Array(plan.length * 16), puffs = new Float32Array(plan.length * 16), lens = new Float32Array(plan.length * 4);
        const index = [];
        plan.forEach((puff, order) => {
            const flat = Math.hypot(puff.x, puff.z), dist = Math.hypot(flat, puff.y - eye);
            // Ниже ровной линии дна у облака ничего нет: прямоугольник обрезан по ней
            const floor = Math.max(-1.02, (eye + flat * puff.floor - puff.y) * flat / dist / puff.r - 0.04);
            const corners = [[-1.02, floor, -1, -1], [1.02, floor, 1, -1], [1.02, 1.02, 1, 1], [-1.02, 1.02, -1, 1]];
            for (let k = 0; k < 4; k++) {
                const at = order * 4 + k;
                position.set([puff.x, puff.y, puff.z], at * 3);
                corner.set(corners[k], at * 4);
                puffs.set([puff.r, puff.floor, puff.az, puff.half], at * 4);
                lens[at] = puff.under;
            }
            index.push(order * 4, order * 4 + 1, order * 4 + 2, order * 4, order * 4 + 2, order * 4 + 3);
        });
        const geometry = this._geometry(new THREE.BufferGeometry());
        // position: центр кома. aCorner: угол прямоугольника в радиусах кома и знаки запаса на сглаженный край.
        // aPuff: радиус, тангенс высоты линии дна над горизонтом, азимут облака и половина его ширины в радианах. aLens: глубина плоского низа
        geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
        geometry.setAttribute('aCorner', new THREE.BufferAttribute(corner, 4));
        geometry.setAttribute('aPuff', new THREE.BufferAttribute(puffs, 4));
        geometry.setAttribute('aLens', new THREE.BufferAttribute(lens, 1));
        geometry.setIndex(index);
        const material = this._material({
            uniforms: { uSil: u.uSil, uSunDir: u.uSunDir, uCloudShift: u.uCloudShift, uCloudLight: u.uCloudLight, uShoreIn: u.uShoreIn },
            vertexShader: `
${this._glslNumbers()}
attribute vec4 aCorner;
attribute vec4 aPuff;
attribute float aLens;
uniform float uCloudShift;
uniform vec3 uCloudLight;
varying vec3 vWorld;
varying vec3 vCentre;
varying vec4 vPuff;
varying vec4 vLight;
void main() {
    // Облако плывёт по кругу вокруг игрока целиком; ушло за левый край сектора, куда камера не смотрит, и вернулось справа
    float az = mod(aPuff.z - uCloudShift * FW_CLOUD_TURN + FW_CLOUD_TURN * 0.5, FW_CLOUD_TURN) - FW_CLOUD_TURN * 0.5;
    float turn = az - aPuff.z;
    float c = cos(turn), s = sin(turn);
    vec3 centre = (modelMatrix * vec4(position.x * c - position.z * s, position.y, position.z * c + position.x * s, 1.0)).xyz;
    // Прямоугольник стоит в центре кома лицом к игроку. Запас: шар в перспективе чуть шире своего радиуса, и край сглажен на точку экрана
    vec3 to = centre - cameraPosition;
    float dist = length(to);
    vec3 view = to / dist;
    vec3 side = normalize(vec3(-view.z, 0.0, view.x));
    vec3 rise = cross(side, view);
    float spare = dist * 0.004;
    vec3 world = centre + side * (aCorner.x * aPuff.x + aCorner.z * spare) + rise * (aCorner.y * aPuff.x + aCorner.w * spare);
    vWorld = world;
    vCentre = centre;
    // Азимут точки считается в вершинах: по прямоугольнику в пару градусов он меняется ровно, и точке экрана арктангенс не нужен
    float azAt = atan(world.x - cameraPosition.x, cameraPosition.z - world.z);
    vPuff = vec4(aPuff.xy, aLens, azAt);
    // Свет задан относительно взгляда на ком (вправо, вверх, к игроку): облако плывёт и стоит на любой высоте, а свет на нём один и тот же.
    // В w место точки поперёк облака: −1 левый край, 1 правый
    vLight = vec4(side * uCloudLight.x + rise * uCloudLight.y - view * uCloudLight.z, (azAt - az) / aPuff.w);
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`,
            fragmentShader: `
${this._glslTones()}
${this._glslNumbers()}
${this._glslBackdrop()}
uniform float uShoreIn;
varying vec3 vWorld;
varying vec3 vCentre;
varying vec4 vPuff;
varying vec4 vLight;

// На сколько величина меняется за точку экрана: по ней край держится шириной в одну точку
float fwSpan(float value) {
    return max(length(vec2(dFdx(value), dFdy(value))), 0.000001);
}

void main() {
    vec3 d = normalize(vWorld - cameraPosition);
    float rise = d.y / max(length(d.xz), 0.0001);
    // Шар: насколько луч прошёл мимо центра и где он вошёл в шар
    vec3 oc = vCentre - cameraPosition;
    float along = dot(oc, d);
    float miss = length(oc - d * along);
    float r = vPuff.x;
    float body = clamp(0.5 + (r - miss) / fwSpan(miss), 0.0, 1.0);
    float reach = along - sqrt(max(r * r - miss * miss, 0.0));
    vec3 at = cameraPosition + d * reach;
    // Две ступени света с жёсткой границей, как у берега и улова
    float k = dot(at - vCentre, vLight.xyz) / r - ${FISHING_WATER3D_SKY.shade.toFixed(3)};
    float lit = clamp(0.5 + k / fwSpan(k), 0.0, 1.0);
    // Дно облака плоское и видно снизу: его дальний край режет облако ровной линией, а само оно тонкой тёмной линзой лежит
    // над этой линией, толще всего под серединой облака. У облака низко над горизонтом линза тоньше точки экрана и не рисуется
    float under = vPuff.y / (1.0 - vPuff.z * max(1.0 - vLight.w * vLight.w, 0.0)) - rise;
    float low = clamp(0.5 + under / fwSpan(under), 0.0, 1.0) * smoothstep(0.06, 0.12, vPuff.y);
    float alpha = body * clamp(0.5 + (rise - vPuff.y) / fwSpan(rise), 0.0, 1.0);
    if (alpha <= 0.0) discard;
    vec3 col = mix(mix(T_cloudShade, T_cloud, lit), T_cloudDeep, low);
    // Ближнему высокому облаку дымка не положена: цвет неба за ним тогда и не считается
    float haze = fwCloudHaze(reach, rise);
    if (haze > 0.002) col = mix(col, fwSky(d), haze);
    // Солнце за облаком: резкого диска нет, облако светится изнутри мягким пятном и теплеет вокруг. Дальше 24° от солнца тепла нет
    float sd = dot(d, uSunDir);
    if (sd > 0.914) {
        float off = sqrt(max(1.0 - sd * sd, 0.0)) / sd;
        col = mix(col, T_sun, 0.45 * exp(-off * 9.0) * smoothstep(0.914, 0.95, sd));
        col = mix(col, T_sunHalo, 0.3 * exp(-off * 26.0));
        col = mix(col, T_sun, (1.0 - smoothstep(FW_SUN_SIZE * 0.2, FW_SUN_SIZE * 1.9, off)) * 0.9);
    }
    // Рисованный берег лежит на небе за облаками, а должен их закрывать: облако рисует его поверх себя так же, как небо.
    // Там, где встал настоящий, это не нужно: его деревья ближе и закрывают облако сами. Выше самого высокого силуэта берега нет
    float y = cameraPosition.y + FW_FAR * rise;
    float aa = clamp(fwidth(y) * 0.75, 0.01, 4.0);
    float real = uShoreIn * (1.0 - smoothstep(FW_SECTOR - 0.14, FW_SECTOR - 0.04, abs(vPuff.w)));
    if (real < 0.999 && y < FW_SIL_MAX + aa) col = mix(fwShore(col, vPuff.w, y, aa), col, real);
    gl_FragColor = vec4(col, alpha);
}`,
            depthWrite: false,
            blending: THREE.CustomBlending,
            blendSrc: THREE.SrcAlphaFactor,
            blendDst: THREE.OneMinusSrcAlphaFactor,
            blendSrcAlpha: THREE.ZeroFactor,
            blendDstAlpha: THREE.OneFactor,
        });
        this.clouds = new THREE.Mesh(geometry, material);
        this.clouds.name = 'clouds';
        // Вершины двигает шейдер, границы сетки рендереру не верны. Порядок: после неба, край кома смешивается с тем, что уже нарисовано
        this.clouds.frustumCulled = false;
        this.clouds.renderOrder = 6.5;
        this.group.add(this.clouds);
    }

    /** Небо, солнце и облака в отражении: кусок общего текста шейдера для купола неба и для воды, см. _glslBackdrop. */
    _glslHeaven() {
        return `
vec3 fwSky(vec3 d) {
    float e = max(d.y, 0.0);
    vec3 c = mix(T_skyLow, T_skyMid, smoothstep(0.0, 0.2, e));
    c = mix(c, T_skyTop, smoothstep(0.14, 0.62, e));
    // Тёплая область вокруг солнца в три шага: широко небо чуть светлеет (степень 8), в шести градусах от диска синий уходит в тёплый
    // белый (128), и только у самого диска, где синего уже почти нет, ложится жёлтый (512). Жёлтый прямо по синему дал бы грязно-зелёное
    // кольцо, а широкий белый гасит синеву неба
    float glow = max(dot(d, uSunDir), 0.0);
    glow *= glow;
    glow *= glow;
    float wide = glow * glow;
    float mid = wide * wide;
    mid *= mid;
    mid *= mid;
    mid *= mid;
    float tight = mid * mid;
    tight *= tight;
    c = mix(c, T_sunAir, 0.28 * wide + 0.5 * mid);
    return mix(c, T_sunHalo, 0.6 * tight);
}

#ifdef FW_SKY
uniform vec3 uSunRight;
uniform vec3 uSunUp;
uniform float uSunSpin;

// Солнце на небе: диск с чётким краем и золотым ободком, ровное кольцо свечения и лучи-клинья разной длины, которые медленно поворачиваются
vec3 fwSun(vec3 c, vec3 d) {
    float sd = dot(d, uSunDir);
    float front = step(0.0, sd);
    vec2 q = vec2(dot(d, uSunRight), dot(d, uSunUp)) / max(sd, 0.05);
    float off = length(q);
    float px = max(fwidth(off), 0.000001);
    float s = FW_SUN_SIZE;
    // Лучи: двенадцать клиньев, через один длинный и короткий, каждый дышит в своём ритме
    float turn = atan(q.y, q.x) + uSunSpin * 0.5;
    float cell = turn * 1.9098593;
    float id = floor(cell + 0.5);
    float da = (cell - id) * 0.5235988;
    id = mod(id, 12.0);
    float odd = mod(id, 2.0);
    float tip = s * mix(5.2, 8.0, odd) * (1.0 + 0.08 * sin(uSunSpin * 7.0 + id * 2.4));
    float root = s * 1.85;
    float wide = mix(0.105, 0.07, odd);
    float fade = clamp((tip - off) / (tip - root), 0.0, 1.0);
    float ray = clamp(0.5 + (wide - abs(da)) * off / px, 0.0, 1.0) * fade * clamp(0.5 + (off - root) / px, 0.0, 1.0);
    // У корня луч жёлтый, к концу светлеет: там под ним уже синее небо, и жёлтый на нём зеленит
    c = mix(c, mix(T_sun, T_sunHalo, fade * fade), 0.5 * ray * front);
    // Кольцо свечения ровной заливкой с чётким краем
    c = mix(c, T_sunHalo, 0.38 * clamp(0.5 + (s * 1.55 - off) / px, 0.0, 1.0) * front);
    // Диск: светлое ядро и тонкий золотой ободок по краю, как контур на наклейке
    vec3 disc = mix(T_sun, T_sunRim, clamp(0.5 + (off - s * 0.86) / px, 0.0, 1.0));
    return mix(c, disc, clamp(0.5 + (s - off) / px, 0.0, 1.0) * front);
}
#endif

// Дымка на облаке: дальнее уходит в цвет неба, низкое у самого горизонта тоже. Та же формула в _cloudTexture
float fwCloudHaze(float far, float rise) {
    return max(FW_CLOUD_AIR.z * smoothstep(FW_CLOUD_AIR.x, FW_CLOUD_AIR.y, far), 0.6 * (1.0 - smoothstep(0.03, 0.16, rise)));
}

// Облака в отражении: рисунок тех же комьев, что стоят на небе, и плывёт он вместе с ними. sky: цвет неба за облаком, в него уходит дымка
vec4 fwCloud(vec3 d, vec3 sky, float aa) {
    float rise = d.y / max(length(d.xz), 0.0001);
    vec2 uv = vec2(atan(d.x, -d.z) * FW_CLOUD_K + uCloudShift, (rise - FW_CLOUD_LOW) * FW_CLOUD_SPAN);
    vec4 f = texture2D(uCloud, uv);
    float part = 1.0 / max(f.r, 0.02);
    vec3 col = mix(T_cloudShade, T_cloud, smoothstep(0.38, 0.62, f.g * part));
    col = mix(col, sky, min(f.a * part, 1.0));
    return vec4(col, smoothstep(0.5 - aa, 0.5 + aa, f.r));
}

`;
    }
}
