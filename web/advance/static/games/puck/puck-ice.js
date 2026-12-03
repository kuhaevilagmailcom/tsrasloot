// =============================================
//  Лёд «Шайбы»: поверхность поля с бортом и всё, что шайба на ней оставляет.
//  Светлый каток под лампами: гладкий бело-голубой лёд, дуги от коньков, прожилки мути в прозрачной толще, отражения ламп, снег у борта.
//  Красного на льду нет: проигрыш это просто чистый лёд. Механику, шайбу и рогатку ведёт puck-scene.js, дом puck-house.js.
//  Порядок слоёв нижнего холста: PuckIce.paint, дом, PuckIce.paintOver. Круглое на этом поле одно, дом, и лёд с ним не спорит:
//  его муть слабая и вытянута прожилками наискось, белое на нём только тонкими линиями, полосами ламп и снегом у борта.
//
//  ── Тона, на них опираются дом и сцена: PUCK_ICE_TONES ниже, тройки [r, g, b]. Яркость здесь относительная, как в формуле контраста ──
//  light   #e4edf3   лёд под лампой посреди верхней половины поля, яркость 0,84
//  ice     #d1dee8   основной тон, среднее по полю без кромки, яркость 0,72
//  deep    #b8cad9   прозрачные места, углы и лёд у борта, яркость 0,58
//  snow    #f7fafc   царапины, крошка, снег у борта, отражения ламп. Чистого белого на поле нет
//  ink     #102030   тёмная краска на льду: тени, след шайбы. Контраст со льдом 12 к 1, ей стоит рисовать прицел и подписи на голом льду
//  board   #222830   борт
//  Светлое на льду не читается: белая линия даёт контраст 1,3 к 1. Цвет на льду читается, когда его яркость ниже 0,3.
//  По замеру готового поля: под лампой #dde7ee, среднее по всему льду #cbd8e3, у бортов и в углах #c4d3df, середина отражения лампы #ebf1f5.
//  Этими же тонами залита подложка поля в styles.css, правило .puck-game-wrapper .game-field::before: меняешь тона здесь, поправь и там.
//  Читать тона из чужого файла через typeof PUCK_ICE_TONES !== 'undefined': файл льда мог не загрузиться.
//
//  ── Что лежит поверх дома (paintOver), этим создаётся «краска подо льдом» ──
//  Молочная вуаль: белый от 0 до 9%, прожилками, и мелкое зерно. Царапины тоньше 2 точек: белые до 68% с тёмной кромкой до 22%.
//  Отражения ламп двумя рядами по три, полосы 25% поля в длину и 6% в ширину: верхний ряд от (0,16; 0,21) до (0,76; 0,14),
//  нижний от (0,21; 0,64) до (0,81; 0,56). На голом льду это белый до 64%, но поверх дома от них ложится не больше 14%, остальное под ним.
//  У самого борта тень до 20% на 8 точек внутрь и снег. Цвет дома под этим светлеет на 3–20%, тонкие линии дома лучше держать от 1,5 точек.
//  Надпись в доме царапины пересекают как и всё остальное: дом встаёт куда угодно, и рисунок льда о нём не знает.
//  После остановки по дому может пройти и полоса шайбы: тёмная, до 6%, с белой бороздой в точку толщиной.
//
//  Сцена создаёт один new PuckIce() на экран игры и зовёт его сама. Нет класса или метод бросил ошибку:
//  сцена рисует ровное поле и больше этот модуль не зовёт.
//
//  ── Что зовёт сцена ──
//  resize(view)                    при входе, смене размера поля и плотности. Здесь собирается всё тяжёлое: готовые картинки льда.
//                                  Повторный вызов с теми же размерами ничего не пересобирает
//  paint(ctx, view, state)         лёд и борт на нижний холст, под дом. Зовётся при каждой перерисовке нижнего холста, а пока дом
//                                  встаёт на место, это каждый кадр: только drawImage готовой картинки, без градиентов и циклов
//  paintOver(ctx, view, state)     то, что лежит на льду поверх дома: царапины, блик, а с остановки шайбы след броска и зарубки у бортов.
//                                  Тот же холст, те же правила: след это несколько линий по ломаной из десятка точек
//  event(name, detail)             событие броска, см. ниже. Рисовать здесь нельзя, только запомнить
//  paintLive(ctx, view, frame)     живые следы на верхний холст, под шайбу: полоса и хвост за шайбой, крошка, отклик борта на удар. Зовётся в каждом кадре,
//                                  пока идут кадры. Вернуть true, если своя анимация ещё не кончилась: сцена продолжит кадры.
//                                  В покое вернуть false, иначе кадры не остановятся никогда
//  destroy()                       экран закрыт: отдать память холстов
//
//  ── view, один на оба холста, только читать ──
//  side      сторона холста в точках CSS, вместе с бортом
//  rim       ширина борта в точках CSS
//  ice       сторона льда: side - 2 * rim
//  dpr       плотность холста, уже ограничена сценой
//  corner    скругление внешнего угла поля в точках CSS
//  puck      радиус шайбы в точках CSS
//  lite      слабое устройство (html.perf-low): без хвоста и частиц, paintLive ничего не рисует
//  still     «меньше движения»: движения нет, шайба сразу в точке. Кадр один, вернуть false и нарисовать конечный вид
//  colors    { win, loss, text, ink, halo, spark }: токены приложения и краски сцены тройками [r, g, b]. Лёд их не берёт: его краски в PUCK_ICE_TONES
//  redraw()  позвать, если готовая картинка сменилась не в resize. Льду не нужно: он собирает всё в resize и ничего не догружает
//
//  ── Координаты ──
//  Контекст приходит с масштабом dpr: рисовать в точках CSS, начало в левом верхнем углу холста.
//  Поле сервера это квадрат от 0 до 1, y вниз. Точка поля (x, y) на холсте: view.rim + x * view.ice, view.rim + y * view.ice.
//  Центр шайбы ходит от радиуса шайбы до 1 минус радиус, то есть шайба касается кромки льда, но не заходит на борт.
//
//  ── state в paint и paintOver ──
//  outcome   null, 'win' или 'lose': шайба лежит после броска, держится до новой партии. Лёд от исхода не зависит
//  track     путь последнего броска точками поля [{ x, y, t }], t это время кадра в мс. Пуст до броска и после сброса
//  start     { x, y } точка старта в координатах поля, приходит из правил сервера. Столбики рогатки и резинку у неё рисует сцена
//
//  ── frame в paintLive ──
//  now       время кадра, мс, те же часы, что performance.now()
//  dt        секунд с прошлого кадра, 0 у первого
//  moving    шайба в пути
//  x, y      центр шайбы в координатах поля
//  speed     скорость в сторонах поля в секунду: от 0 до примерно 3,5
//  track     тот же путь, что в state, растёт на точку за кадр и на точку у каждого борта
//
//  ── События event(name, detail), координаты поля, detail.now время в мс ──
//  'launch'  { x, y, dx, dy, speed, now }      шайба пошла со старта, (dx, dy) единичный вектор
//  'wall'    { x, y, vertical, speed, now }    удар о борт, (x, y) центр шайбы в этот момент. vertical: борт левый или правый. Черту вдоль борта рисует сцена,
//                                              лёд отвечает полукругом по льду, снегом с борта и зарубками в сторону отскока
//  'stop'    { x, y, win, now }                шайба встала. win лёд не читает: крошка и след одни и те же при выигрыше и проигрыше,
//                                              исход показывают дом и сцена
//  'reset'   { now }                           новая партия: следы прошлого броска убрать
//
//  ── Что нельзя ──
//  Менять размер холста, хранить ctx между вызовами, заводить свой requestAnimationFrame и таймеры: такт один, у сцены.
//  Оставлять после себя изменённое состояние контекста сцена не запрещает (она оборачивает вызов в save и restore), но clip,
//  transform и globalCompositeOperation внутри вызова возвращай сам, если рисуешь после них ещё что-то.
//  Тени и размытия контекста (shadowBlur, filter) в paintLive не использовать: на телефоне это главный расход кадра.
//  Имена верхнего уровня только с приставкой PUCK_ICE или PuckIce: файлы игры делят одну область имён.
// =============================================

const PUCK_ICE_TONES = {
    light: [228, 237, 243],
    ice: [209, 222, 232],
    deep: [184, 202, 217],
    snow: [247, 250, 252],
    ink: [16, 32, 48],
    board: [34, 40, 48],
};

const PUCK_ICE_LOOK = {
    // Рисунок льда один и тот же при любом размере поля: случайность с постоянным зерном, места в долях поля
    seed: 20261314,
    // Сторона картинки разводов в точках: на поле она растянута
    mist: 48,
    boardTop: '#2c333c',
    boardBottom: '#191d23',
    // На сколько точек на лёд ложится тень борта
    shadow: 8,
    // Прозрачный лёд темнеет вглубь этим синим
    water: [86, 128, 170],
    // Отражения ламп, два ряда светильников: место и полуоси в долях поля, сила. Весь рисунок повёрнут вокруг середины поля на lampTurn радиан
    lamps: [
        { x: 0.2, y: 0.17, rx: 0.115, ry: 0.03, glow: 0.56 },
        { x: 0.5, y: 0.17, rx: 0.125, ry: 0.03, glow: 0.64 },
        { x: 0.8, y: 0.17, rx: 0.115, ry: 0.03, glow: 0.54 },
        { x: 0.2, y: 0.6, rx: 0.125, ry: 0.036, glow: 0.28 },
        { x: 0.5, y: 0.6, rx: 0.135, ry: 0.036, glow: 0.34 },
        { x: 0.8, y: 0.6, rx: 0.125, ry: 0.036, glow: 0.26 },
    ],
    lampTurn: -0.12,
    // Самое большее, что от отражения лампы ложится поверх зоны, см. _lamps
    lampOver: 0.14,
    // Хвост за шайбой: сколько мс живёт и с какой скорости виден в полную силу
    trailMs: 260,
    trailSpeed: 1.6,
    // Полоса, которую шайба натирает на льду, в радиусах шайбы
    lane: 1.5,
    // Ломаная пути: дуга ложится хордами не дальше slack от неё, отрезок короче steady ещё ищет своё направление, доли стороны поля.
    // Быстрее jump сторон в секунду шайба не ездит: такой отрезок значит, что её переставили, и пути на льду нет
    slack: 0.0015,
    steady: 0.02,
    jump: 8,
    // Удар о борт: сколько мс расходится полукруг и сколько ударов одного броска оставляют зарубки
    rippleMs: 300,
    hits: 12,
    // Крошка: сколько мс летит, сколько осколков лежит на льду самое большее, ближе edge к борту она не ложится
    crumbMs: 560,
    crumbs: 96,
    edge: 0.008,
};

class PuckIce {
    constructor() {
        this.base = null;             // борт и толща льда: под зоной
        this.over = null;             // поверхность льда: над зоной
        this.key = '';
        this.view = null;
        this.path = [];               // путь броска ломаной, точки поля
        this.seen = 0;                // сколько точек пути сцены уже в ломаной
        this.axis = null;             // направление последнего отрезка, когда он его набрал
        this.torn = false;            // шайбу переставили, пути на льду нет
        this.heading = null;          // куда шайба ехала в прошлом кадре
        this.bits = [];               // крошка на льду
        this.hits = [];               // удары о борт этого броска
        this.tail = { xs: [], ys: [], ages: [] };   // хвост этого кадра: массивы одни на все кадры
        this.rested = false;          // шайба встала
        this.laid = false;            // полоса и зарубки уже на нижнем холсте
    }

    static roundRect(ctx, x, y, width, height, radius) {
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.arcTo(x + width, y, x + width, y + height, radius);
        ctx.arcTo(x + width, y + height, x, y + height, radius);
        ctx.arcTo(x, y + height, x, y, radius);
        ctx.arcTo(x, y, x + width, y, radius);
        ctx.closePath();
    }

    static ink([r, g, b], alpha) {
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }

    /** Случайные числа от 0 до 1 с постоянным зерном. */
    static random(seed) {
        let state = seed >>> 0;
        return () => {
            state = (state + 0x6D2B79F5) | 0;
            let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
            mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
            return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
        };
    }

    /** Плавные пятна: сетка случайных значений в несколько слоёв, каждый вдвое мельче и вдвое слабее. Значения от 0 до 1, size на size. */
    static cloud(random, size, cells, layers) {
        const field = new Float32Array(size * size);
        let weight = 1;
        let total = 0;
        for (let layer = 0; layer < layers; layer++) {
            const count = cells << layer;
            const row = count + 1;
            const grid = new Float32Array(row * row);
            for (let i = 0; i < grid.length; i++) grid[i] = random();
            for (let y = 0; y < size; y++) {
                const gy = (y / size) * count;
                const y0 = Math.floor(gy);
                const ty = gy - y0;
                const sy = ty * ty * (3 - 2 * ty);
                for (let x = 0; x < size; x++) {
                    const gx = (x / size) * count;
                    const x0 = Math.floor(gx);
                    const tx = gx - x0;
                    const sx = tx * tx * (3 - 2 * tx);
                    const a = grid[y0 * row + x0];
                    const b = grid[y0 * row + x0 + 1];
                    const c = grid[(y0 + 1) * row + x0];
                    const d = grid[(y0 + 1) * row + x0 + 1];
                    field[y * size + x] += weight * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy);
                }
            }
            total += weight;
            weight *= 0.5;
        }
        for (let i = 0; i < field.length; i++) field[i] /= total;
        return field;
    }

    /**
     * Разводы: муть в замёрзшей воде. Пятна уведены в сторону другими пятнами и вытянуты вдоль одного направления: читаются прожилками
     * в толще, а не круглыми матовыми пятнами: круглое пятно на этом поле читалось бы как ещё одна зона рядом с домом.
     * twist: на какую долю стороны уводит самое большее, lean: куда смотрят прожилки, радианы.
     */
    static marble(random, size, cells, twist, lean) {
        // Одни пятна уводят и по x, и по y: для y они читаются повёрнутыми
        const pull = PuckIce.cloud(random, size, 2, 1);
        const source = PuckIce.cloud(random, size, cells, 2);
        const field = new Float32Array(size * size);
        const top = size - 1.001;
        const half = (size - 1) / 2;
        const cos = Math.cos(lean);
        const sin = Math.sin(lean);
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const i = y * size + x;
                const dx = x - half + (pull[i] - 0.5) * 2 * twist * size;
                const dy = y - half + (pull[x * size + y] - 0.5) * 2 * twist * size;
                // Вдоль прожилок пятна читаются вдвое медленнее, чем поперёк: оттого они вытянуты
                const fromX = Math.min(top, Math.max(0, half + (dx * cos + dy * sin) * 0.26));
                const fromY = Math.min(top, Math.max(0, half + (dy * cos - dx * sin) * 0.58));
                const x0 = Math.floor(fromX);
                const y0 = Math.floor(fromY);
                const tx = fromX - x0;
                const ty = fromY - y0;
                const at = y0 * size + x0;
                const upper = source[at] + (source[at + 1] - source[at]) * tx;
                const lower = source[at + size] + (source[at + size + 1] - source[at + size]) * tx;
                field[i] = upper + (lower - upper) * ty;
            }
        }
        return field;
    }

    /** Мягкое пятно света: эллипс с полуосями long и wide, гаснущий к краю. */
    static glow(ctx, x, y, long, wide, turn, strength) {
        const { snow } = PUCK_ICE_TONES;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(turn);
        ctx.scale(long, wide);
        const spot = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        spot.addColorStop(0, PuckIce.ink(snow, strength));
        spot.addColorStop(0.35, PuckIce.ink(snow, strength * 0.62));
        spot.addColorStop(0.7, PuckIce.ink(snow, strength * 0.18));
        spot.addColorStop(1, PuckIce.ink(snow, 0));
        ctx.fillStyle = spot;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
    }

    /**
     * Пятна картинкой: выше середины ложится цвет light, ниже dark, сила растёт от середины до своих пределов.
     * turned: те же пятна, перевёрнутые на полоборота, чтобы два слоя из одного поля не совпадали.
     */
    static stain(field, size, light, lightAlpha, dark, darkAlpha, turned = false) {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const image = ctx.createImageData(size, size);
        const { data } = image;
        for (let i = 0; i < field.length; i++) {
            const lean = Math.max(-1, Math.min(1, (field[turned ? field.length - 1 - i : i] - 0.5) * 3.2));
            const tone = lean >= 0 ? light : dark;
            data[i * 4] = tone[0];
            data[i * 4 + 1] = tone[1];
            data[i * 4 + 2] = tone[2];
            data[i * 4 + 3] = 255 * Math.abs(lean) ** 1.3 * (lean >= 0 ? lightAlpha : darkAlpha);
        }
        ctx.putImageData(image, 0, 0);
        return canvas;
    }

    // ===================================
    //  Готовые картинки
    // ===================================

    resize(view) {
        const { side, dpr, rim, corner } = view;
        this.view = view;
        const key = `${side}|${dpr}|${rim}|${corner}`;
        if (key === this.key && this.base && this.over) return;
        this.key = '';
        const size = Math.round(side * dpr);
        const sheet = (old) => {
            const canvas = old ?? document.createElement('canvas');
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext('2d');
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            return [canvas, ctx];
        };
        // У каждой части рисунка свой ряд случайных чисел: правка одной не перекладывает остальные
        const stream = part => PuckIce.random(PUCK_ICE_LOOK.seed + part * 7919);
        const [base, baseCtx] = sheet(this.base);
        // Разводы считаются один раз и мелко: на них уходит большая часть счёта, а на поле они всё равно растянуты
        const mist = PuckIce.marble(stream(0), PUCK_ICE_LOOK.mist, 14, 0.12, -0.5);
        this._buildBody(baseCtx, view, mist);
        const [over, overCtx] = sheet(this.over);
        this._buildSurface(overCtx, view, stream, mist);
        this.base = base;
        this.over = over;
        this.key = key;
    }

    /** Нижняя картинка: борт и толща льда. Зона ложится на неё как краска на дно катка. */
    _buildBody(ctx, view, mist) {
        const { side, rim, ice, corner } = view;
        const { light, ice: tone, deep, snow } = PUCK_ICE_TONES;
        const inner = Math.max(3, corner - rim);

        // Борт: тёмная планка, свет сверху ловит её наружный край и кромку у льда
        const board = ctx.createLinearGradient(0, 0, 0, side);
        board.addColorStop(0, PUCK_ICE_LOOK.boardTop);
        board.addColorStop(1, PUCK_ICE_LOOK.boardBottom);
        PuckIce.roundRect(ctx, 0, 0, side, side, corner);
        ctx.fillStyle = board;
        ctx.fill();
        PuckIce.roundRect(ctx, 0.5, 0.5, side - 1, side - 1, corner - 0.5);
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
        ctx.stroke();
        const lip = ctx.createLinearGradient(0, rim, 0, side - rim);
        lip.addColorStop(0, PuckIce.ink(light, 0.55));
        lip.addColorStop(1, PuckIce.ink(light, 0.2));
        PuckIce.roundRect(ctx, rim - 0.75, rim - 0.75, ice + 1.5, ice + 1.5, inner + 0.75);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = lip;
        ctx.stroke();

        ctx.save();
        PuckIce.roundRect(ctx, rim, rim, ice, ice, inner);
        ctx.clip();
        // Лампа над верхней третью поля: к бортам лёд темнее
        const body = ctx.createRadialGradient(side / 2, rim + ice * 0.36, ice * 0.04, side / 2, rim + ice * 0.36, ice * 0.8);
        body.addColorStop(0, PuckIce.ink(light, 1));
        body.addColorStop(0.36, PuckIce.ink(tone, 1));
        body.addColorStop(1, PuckIce.ink(deep, 1));
        ctx.fillStyle = body;
        ctx.fillRect(rim, rim, ice, ice);
        // Толща: мутный лёд светлее, прозрачный глубже и синее
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(PuckIce.stain(mist, PUCK_ICE_LOOK.mist, snow, 0.16, PUCK_ICE_LOOK.water, 0.12), rim, rim, ice, ice);
        this._lamps(ctx, view, false);
        ctx.restore();
    }

    /**
     * Отражения ламп: ряды вытянутых светильников, у каждого ровная яркая полоса с мягким краем и широкий матовый ореол.
     * Свет лампы прибавляет ко всему одинаково, а белила поверх цветной краски видны втрое сильнее, чем на светлом льду. Поэтому отражение делится:
     * малая доля лежит над зоной (above), остальное под ней. На голом льду обе доли складываются в полную силу, а надпись в зоне остаётся читаемой.
     */
    _lamps(ctx, view, above) {
        const { rim, ice } = view;
        const { snow } = PUCK_ICE_TONES;
        const { lamps, lampTurn, lampOver } = PUCK_ICE_LOOK;
        const at = value => rim + value * ice;
        for (const lamp of lamps) {
            const over = Math.min(lampOver, lamp.glow * 0.3);
            const strength = above ? over : (lamp.glow - over) / (1 - over);
            const fromX = lamp.x - 0.5;
            const fromY = lamp.y - 0.5;
            const x = at(0.5 + fromX * Math.cos(lampTurn) - fromY * Math.sin(lampTurn));
            const y = at(0.5 + fromX * Math.sin(lampTurn) + fromY * Math.cos(lampTurn));
            const half = lamp.rx * ice;
            const wide = lamp.ry * ice;
            PuckIce.glow(ctx, x, y, half * 1.9, wide * 5, lampTurn, strength * 0.3);
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(lampTurn);
            const stops = (shade) => {
                shade.addColorStop(0, PuckIce.ink(snow, strength));
                shade.addColorStop(0.24, PuckIce.ink(snow, strength * 0.9));
                shade.addColorStop(0.6, PuckIce.ink(snow, strength * 0.34));
                shade.addColorStop(1, PuckIce.ink(snow, 0));
                return shade;
            };
            // Середина полосы и два круглых конца
            const straight = half - wide;
            for (const way of [-1, 1]) {
                ctx.fillStyle = stops(ctx.createLinearGradient(0, 0, 0, way * wide));
                ctx.fillRect(-straight, way < 0 ? -wide : 0, straight * 2, wide);
                ctx.fillStyle = stops(ctx.createRadialGradient(way * straight, 0, 0, way * straight, 0, wide));
                ctx.fillRect(way < 0 ? -half : straight, -wide, wide, wide * 2);
            }
            ctx.restore();
        }
    }

    /** Верхняя картинка: всё, что в толще и на поверхности льда лежит над краской зоны. */
    _buildSurface(ctx, view, stream, mist) {
        const { rim, ice, corner, dpr } = view;
        const { snow, ink } = PUCK_ICE_TONES;
        const inner = Math.max(3, corner - rim);
        const at = value => rim + value * ice;
        let random = stream(1);
        const between = (low, high) => low + (high - low) * random();
        const either = () => (random() < 0.5 ? -1 : 1);
        // Толщина царапины от размера поля, но не тоньше, чем видно
        const hair = Math.min(1.2, Math.max(0.65, ice / 440));
        const dot = (x, y, size) => {
            ctx.moveTo(x + size, y);
            ctx.arc(x, y, size, 0, Math.PI * 2);
        };

        ctx.save();
        PuckIce.roundRect(ctx, rim, rim, ice, ice, inner);
        ctx.clip();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // Трещины в толще: тёмная щель, светлая грань и плоскость скола, которая уходит вглубь и ловит свет
        for (let i = 0; i < 4; i++) {
            let x = at(between(0.1, 0.9));
            let y = at(between(0.1, 0.9));
            let heading = between(0, Math.PI * 2);
            const spine = [x, y];
            const crack = new Path2D();
            crack.moveTo(x, y);
            const steps = 5 + Math.floor(random() * 4);
            for (let step = 0; step < steps; step++) {
                heading += between(-0.4, 0.4);
                const reach = ice * between(0.015, 0.04);
                x += Math.cos(heading) * reach;
                y += Math.sin(heading) * reach;
                crack.lineTo(x, y);
                spine.push(x, y);
                if (random() < 0.3) {
                    const fork = heading + between(0.5, 1.1) * either();
                    const length = ice * between(0.012, 0.03);
                    crack.lineTo(x + Math.cos(fork) * length, y + Math.sin(fork) * length);
                    crack.moveTo(x, y);
                }
            }
            const lean = heading + either() * between(0.9, 1.4);
            const sink = ice * between(0.025, 0.05);
            const sinkX = Math.cos(lean) * sink;
            const sinkY = Math.sin(lean) * sink;
            const plane = ctx.createLinearGradient(spine[0], spine[1], spine[0] + sinkX, spine[1] + sinkY);
            plane.addColorStop(0, PuckIce.ink(snow, 0.15));
            plane.addColorStop(1, PuckIce.ink(snow, 0));
            ctx.beginPath();
            ctx.moveTo(spine[0], spine[1]);
            for (let j = 2; j < spine.length; j += 2) ctx.lineTo(spine[j], spine[j + 1]);
            for (let j = spine.length - 2; j >= 0; j -= 2) {
                const swell = Math.sin((Math.PI * j) / (spine.length - 2));
                ctx.lineTo(spine[j] + sinkX * swell, spine[j + 1] + sinkY * swell);
            }
            ctx.fillStyle = plane;
            ctx.fill();
            ctx.lineWidth = hair * 1.5;
            ctx.strokeStyle = PuckIce.ink(ink, 0.08);
            ctx.stroke(crack);
            ctx.translate(-0.4, -0.5);
            ctx.lineWidth = hair * 0.7;
            ctx.strokeStyle = PuckIce.ink(snow, 0.4);
            ctx.stroke(crack);
            ctx.translate(0.4, 0.5);
        }

        // Пузырьки воздуха, вмёрзшие гроздьями
        random = stream(2);
        ctx.fillStyle = PuckIce.ink(snow, 0.36);
        ctx.beginPath();
        for (let i = 0; i < 9; i++) {
            const x = at(between(0.05, 0.95));
            const y = at(between(0.05, 0.95));
            const spread = ice * between(0.012, 0.03);
            const count = 4 + Math.floor(random() * 8);
            for (let bubble = 0; bubble < count; bubble++) {
                const angle = between(0, Math.PI * 2);
                const away = spread * Math.sqrt(random());
                dot(x + Math.cos(angle) * away, y + Math.sin(angle) * away, hair * between(0.4, 1.1));
            }
        }
        ctx.fill();

        // Молочная вуаль: мутные прожилки у самой поверхности. Слабая: она лежит и поверх дома и не должна его белить
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(PuckIce.stain(mist, PUCK_ICE_LOOK.mist, snow, 0.09, ink, 0.03, true), rim, rim, ice, ice);

        // Матовость: мелкое зерно, одна плитка на всё поле
        const grain = this._grain(stream(3));
        const cell = dpr > 2.4 ? 2 : 1;
        ctx.save();
        ctx.setTransform(cell, 0, 0, cell, 0, 0);
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = ctx.createPattern(grain, 'repeat');
        ctx.fillRect((rim * dpr) / cell, (rim * dpr) / cell, (ice * dpr) / cell, (ice * dpr) / cell);
        ctx.restore();

        // Слабая доля отражений ламп, та, что видна и над зоной. Под царапинами, поэтому царапины их рвут
        this._lamps(ctx, view, true);

        // Царапина это борозда: светлая стружка и тёмная кромка со стороны от лампы, к концам она слабеет.
        // У каждого следа свой контур и свой градиент. Пробовал дешевле: общие контуры по силе видеокарта рисует дольше (первый рисунок 42–67 мс против 34–38),
        // ровная краска вместо градиента ничего не даёт: время уходит на сами линии
        const fading = (x0, y0, x1, y1, tone, strength) => {
            if (Math.hypot(x1 - x0, y1 - y0) < 6) return PuckIce.ink(tone, strength);
            const ends = ctx.createLinearGradient(x0, y0, x1, y1);
            ends.addColorStop(0, PuckIce.ink(tone, 0));
            ends.addColorStop(0.16, PuckIce.ink(tone, strength));
            ends.addColorStop(0.84, PuckIce.ink(tone, strength));
            ends.addColorStop(1, PuckIce.ink(tone, 0));
            return ends;
        };
        const cut = (points, width, alpha) => {
            const line = new Path2D();
            line.moveTo(points[0], points[1]);
            for (let i = 2; i < points.length; i += 2) line.lineTo(points[i], points[i + 1]);
            const last = points.length - 2;
            ctx.lineWidth = width;
            ctx.translate(width * 0.5, width * 0.7);
            ctx.strokeStyle = fading(points[0], points[1], points[last], points[last + 1], ink, alpha * 0.32);
            ctx.stroke(line);
            ctx.translate(-width * 0.5, -width * 0.7);
            ctx.strokeStyle = fading(points[0], points[1], points[last], points[last + 1], snow, alpha);
            ctx.stroke(line);
        };
        // След конька из точки (x, y): curl это поворот в радианах на сторону поля, wobble насколько он гуляет по пути
        const glide = (x, y, heading, length, curl, wobble) => {
            const step = Math.max(3, ice * 0.022);
            const count = Math.max(2, Math.round(length / step));
            const phase = between(0, Math.PI * 2);
            const waves = between(0.4, 1.3) * Math.PI * 2;
            const points = [x, y];
            for (let i = 1; i <= count; i++) {
                heading += ((curl + wobble * Math.sin(phase + (i / count) * waves)) * step) / ice;
                x += Math.cos(heading) * step;
                y += Math.sin(heading) * step;
                points.push(x, y);
            }
            return points;
        };
        // Вторая кромка лезвия: та же линия на shift в сторону
        const beside = (points, shift) => {
            const out = [];
            const last = points.length - 2;
            for (let i = 0; i <= last; i += 2) {
                const from = Math.max(0, i - 2);
                const to = Math.min(last, i + 2);
                const dx = points[to] - points[from];
                const dy = points[to + 1] - points[from + 1];
                const size = Math.hypot(dx, dy) || 1;
                out.push(points[i] - (dy / size) * shift, points[i + 1] + (dx / size) * shift);
            }
            return out;
        };
        // Короткая дуга длиной length через точку (x, y). radius со знаком: в какую сторону она гнётся.
        // Насечек больше сотни, поэтому они копятся в контуры по силе и рисуются разом, см. etch. Последний контур тонкий: штрихи соскобленного льда
        const nicks = [[0.24, 0.78], [0.34, 0.78], [0.45, 0.78], [0.21, 0.6]].map(([alpha, width]) => ({ alpha, width: hair * width, light: new Path2D(), shade: new Path2D() }));
        const fine = nicks[3];
        const nick = (x, y, heading, radius, length, kind = nicks[Math.floor(random() * 3)]) => {
            const cx = x - Math.sin(heading) * radius;
            const cy = y + Math.cos(heading) * radius;
            const middle = Math.atan2(y - cy, x - cx);
            const half = length / radius / 2;
            const reach = Math.abs(radius);
            const fromX = Math.cos(middle - half) * reach;
            const fromY = Math.sin(middle - half) * reach;
            const { light, shade, width } = kind;
            light.moveTo(cx + fromX, cy + fromY);
            light.arc(cx, cy, reach, middle - half, middle + half, half < 0);
            shade.moveTo(cx + fromX + width * 0.5, cy + fromY + width * 0.7);
            shade.arc(cx + width * 0.5, cy + width * 0.7, reach, middle - half, middle + half, half < 0);
        };
        const etch = () => {
            for (const { alpha, width, light, shade } of nicks) {
                ctx.lineWidth = width;
                ctx.strokeStyle = PuckIce.ink(ink, alpha * 0.3);
                ctx.stroke(shade);
                ctx.strokeStyle = PuckIce.ink(snow, alpha);
                ctx.stroke(light);
            }
        };

        // Старые следы: почти затянулись
        random = stream(4);
        for (let i = 0; i < 22; i++) {
            cut(glide(at(between(-0.05, 1.05)), at(between(-0.05, 1.05)), between(0, Math.PI * 2), ice * between(0.3, 0.9), between(0.2, 2.2) * either(), between(0, 1.6)), hair * between(0.8, 1.1), between(0.15, 0.27));
        }
        // Обычные дуги: конёк на ходу. У части видны обе кромки лезвия
        random = stream(5);
        for (let i = 0; i < 18; i++) {
            const points = glide(at(between(-0.05, 1.05)), at(between(-0.05, 1.05)), between(0, Math.PI * 2), ice * between(0.35, 1.05), between(0.2, 2.6) * either(), between(0, 2.2));
            const width = hair * between(0.95, 1.35);
            const alpha = between(0.36, 0.6);
            cut(points, width, alpha);
            if (random() < 0.3) cut(beside(points, hair * 2.6), width * 0.8, alpha * 0.6);
        }
        // Крутые повороты и перебежки
        random = stream(6);
        for (let i = 0; i < 8; i++) {
            const curl = between(4.5, 12) * either();
            cut(glide(at(between(0.05, 0.95)), at(between(0.05, 0.95)), between(0, Math.PI * 2), (ice / Math.abs(curl)) * between(0.9, 2.8), curl, between(0, 2.5)), hair * between(0.85, 1.2), between(0.28, 0.5));
        }
        // Свежие следы: глубокие, с двумя кромками
        random = stream(7);
        for (let i = 0; i < 5; i++) {
            const points = glide(at(between(0, 1)), at(between(0, 1)), between(0, Math.PI * 2), ice * between(0.5, 1.1), between(0.5, 2.4) * either(), between(0.4, 2));
            cut(points, hair * 1.55, between(0.54, 0.68));
            cut(beside(points, hair * 2.7), hair * 0.9, 0.32);
        }
        // Насечки: короткие следы толчков и зубцов
        random = stream(8);
        for (let i = 0; i < 64; i++) {
            nick(at(random()), at(random()), between(0, Math.PI * 2), ice * between(0.05, 0.6) * either(), ice * between(0.012, 0.055));
        }
        // Торможения: лёд соскоблён в одну сторону множеством тонких штрихов, поверх лежит снежная пыль
        random = stream(9);
        for (let i = 0; i < 4; i++) {
            const x = at(between(0.12, 0.88));
            const y = at(between(0.12, 0.88));
            const heading = between(0, Math.PI * 2);
            const across = heading + Math.PI / 2;
            const long = ice * between(0.04, 0.07);
            const wide = ice * between(0.016, 0.028);
            PuckIce.glow(ctx, x + Math.cos(heading) * wide, y + Math.sin(heading) * wide, long * 1.5, wide * 2.4, across, 0.13);
            for (let scrape = 0; scrape < 28; scrape++) {
                const aside = (random() + random() - 1) * long * 1.1;
                const along = (random() + random() - 1) * wide;
                nick(
                    x + Math.cos(across) * aside + Math.cos(heading) * along,
                    y + Math.sin(across) * aside + Math.sin(heading) * along,
                    heading + between(-0.09, 0.09), ice * between(0.3, 1.2) * either(), ice * between(0.015, 0.06) * (1 - Math.abs(aside) / (long * 1.6)), fine,
                );
            }
            ctx.fillStyle = PuckIce.ink(snow, 0.55);
            ctx.beginPath();
            for (let speck = 0; speck < 18; speck++) {
                const aside = (random() + random() - 1) * long * 1.2;
                const along = wide + ice * between(0, 0.045);
                dot(x + Math.cos(across) * aside + Math.cos(heading) * along, y + Math.sin(across) * aside + Math.sin(heading) * along, hair * between(0.4, 0.95));
            }
            ctx.fill();
        }

        etch();

        // Снежная пыль по всему полю
        random = stream(10);
        ctx.fillStyle = PuckIce.ink(snow, 0.5);
        ctx.beginPath();
        for (let i = 0; i < 170; i++) dot(at(random()), at(random()), hair * between(0.35, 0.9));
        ctx.fill();

        // Тень борта на льду: борт выше льда. По полосе от каждой стороны, в углах они складываются
        const { shadow } = PUCK_ICE_LOOK;
        for (let wall = 0; wall < 4; wall++) {
            const flat = wall < 2;
            const edge = wall % 2 ? rim + ice : rim;
            const inward = wall % 2 ? -shadow : shadow;
            const shade = flat ? ctx.createLinearGradient(0, edge, 0, edge + inward) : ctx.createLinearGradient(edge, 0, edge + inward, 0);
            shade.addColorStop(0, PuckIce.ink(ink, 0.2));
            shade.addColorStop(0.35, PuckIce.ink(ink, 0.09));
            shade.addColorStop(1, PuckIce.ink(ink, 0));
            ctx.fillStyle = shade;
            const from = Math.min(edge, edge + inward);
            if (flat) ctx.fillRect(rim, from, ice, shadow);
            else ctx.fillRect(from, rim, shadow, ice);
        }

        // Снег, сметённый к борту: вдоль каждой стороны неровный валик, местами его нет, рядом отдельные комки
        random = stream(11);
        ctx.fillStyle = PuckIce.ink(snow, 0.74);
        for (let wall = 0; wall < 4; wall++) {
            const flat = wall < 2;
            const edge = wall % 2 ? rim + ice : rim;
            const inward = wall % 2 ? -1 : 1;
            const spot = (along, off) => (flat ? [along, edge + inward * off] : [edge + inward * off, along]);
            const waves = [[between(1.5, 3), 1.3], [between(5, 9), 1], [between(13, 21), 0.7]].map(([turns, gain]) => [turns * Math.PI * 2, between(0, Math.PI * 2), gain]);
            const count = Math.ceil(ice / 2.5);
            ctx.beginPath();
            ctx.moveTo(...spot(rim, 0));
            ctx.lineTo(...spot(rim + ice, 0));
            for (let i = count; i >= 0; i--) {
                const share = i / count;
                let thick = 0.2;
                for (const [turns, phase, gain] of waves) thick += gain * Math.sin(phase + share * turns);
                ctx.lineTo(...spot(rim + share * ice, Math.max(0, thick) * hair * 1.15));
            }
            ctx.closePath();
            for (let i = Math.round(ice / 11); i > 0; i--) {
                const [x, y] = spot(rim + random() * ice, hair * between(2.5, 9) * random());
                dot(x, y, hair * between(0.4, 1));
            }
            ctx.fill();
        }
        ctx.restore();
    }

    /** Плитка зерна в точках холста: светлые и тёмные крапины, почти прозрачные. */
    _grain(random) {
        const size = 96;
        const { snow, ink } = PUCK_ICE_TONES;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const image = ctx.createImageData(size, size);
        const { data } = image;
        for (let i = 0; i < size * size; i++) {
            const bright = random() < 0.55;
            const tone = bright ? snow : ink;
            data[i * 4] = tone[0];
            data[i * 4 + 1] = tone[1];
            data[i * 4 + 2] = tone[2];
            data[i * 4 + 3] = random() ** 2 * (bright ? 26 : 11);
        }
        ctx.putImageData(image, 0, 0);
        return canvas;
    }

    // ===================================
    //  Нижний холст
    // ===================================

    paint(ctx, view) {
        if (this.base) ctx.drawImage(this.base, 0, 0, view.side, view.side);
    }

    /**
     * Поверхность льда над домом, а после остановки и след броска: он лежит до новой партии, видно, как шайба пришла в свою точку.
     * След ложится по событию остановки и исхода не ждёт: когда бы сцена ни показала исход, след от него не зависит и не пропадает.
     */
    paintOver(ctx, view, state) {
        this.view = view;
        if (this.over) ctx.drawImage(this.over, 0, 0, view.side, view.side);
        if (view.still || !(this.rested || state.outcome)) return;
        this._follow(state.track);
        this._lane(ctx, view);
        this._scuffs(ctx, view);
        this.laid = true;
        // На слабом устройстве кадров после остановки нет: крошка сразу лежит на месте
        if (view.lite) this._crumbs(ctx, view, Infinity);
    }

    // ===================================
    //  Следы броска
    // ===================================

    event(name, detail) {
        const view = this.view;
        if (name === 'reset' || name === 'launch') {
            this._forget();
            this.bits.length = 0;
            this.hits.length = 0;
            this.rested = false;
            this.laid = false;
            this.heading = null;
        }
        if (!view || view.still) return;
        const radius = view.puck / view.ice;
        if (name === 'launch') {
            this.heading = { dx: detail.dx, dy: detail.dy };
            // Стружка из-под шайбы летит назад, тем гуще, чем сильнее бросок
            const force = Math.min(1, detail.speed / 2.4);
            if (view.lite || force < 0.2) return;
            this._spray(detail.x - detail.dx * radius, detail.y - detail.dy * radius, -detail.dx, -detail.dy, {
                count: Math.round(4 + 7 * force), spread: 0.95, reach: 0.11 * force, width: radius * 1.4, now: detail.now,
            });
        } else if (name === 'wall') {
            // Удар о борт это приём игры, и лёд отвечает на него трижды: от места удара по льду расходится полукруг (см. _ripples), борт стряхивает
            // свой снег, а у кромки остаются зарубки в сторону отскока (см. _scuffs): по ним после броска видно, откуда шайба ушла
            const force = Math.min(1, Math.max(0.3, detail.speed / 2));
            const inward = detail.vertical ? { dx: detail.x < 0.5 ? 1 : -1, dy: 0 } : { dx: 0, dy: detail.y < 0.5 ? 1 : -1 };
            const way = this.heading ?? { dx: 0, dy: 0 };
            const x = detail.vertical ? (detail.x < 0.5 ? 0 : 1) : detail.x;
            const y = detail.vertical ? detail.y : (detail.y < 0.5 ? 0 : 1);
            // Куда шайба ушла от борта: её ход, отражённый в борте
            let outX = detail.vertical ? -way.dx : way.dx;
            let outY = detail.vertical ? way.dy : -way.dy;
            if (outX * inward.dx + outY * inward.dy <= 0.05) {
                outX = inward.dx;
                outY = inward.dy;
            }
            if (this.hits.length < PUCK_ICE_LOOK.hits) {
                const course = Math.atan2(outY, outX);
                this.hits.push({
                    x,
                    y,
                    face: Math.atan2(inward.dy, inward.dx),
                    force,
                    at: detail.now,
                    // Зарубки: куда смотрит, длина и отступ вдоль борта в радиусах шайбы, отступ от кромки в точках
                    nicks: Array.from({ length: 5 }, () => ({
                        turn: course + (Math.random() + Math.random() - 1) * 0.55,
                        reach: (0.3 + 0.65 * Math.random()) * (0.5 + 0.5 * force),
                        aside: (Math.random() - 0.5) * 0.9,
                        off: 1 + Math.random() * 2.5,
                    })),
                });
            }
            if (view.lite) return;
            const drift = detail.vertical ? { dx: 0, dy: Math.sign(way.dy) } : { dx: Math.sign(way.dx), dy: 0 };
            const lean = 0.6 * Math.abs(detail.vertical ? way.dy : way.dx);
            const dx = inward.dx + drift.dx * lean;
            const dy = inward.dy + drift.dy * lean;
            const size = Math.hypot(dx, dy);
            this._spray(x, y, dx / size, dy / size, {
                count: Math.round(6 + 12 * force), spread: 0.8, reach: 0.16 * force, width: radius * 2.2, now: detail.now,
            });
        } else if (name === 'stop') {
            // detail.win здесь не читается: крошка и след одни и те же при любом исходе, исход показывают дом и сцена
            this.rested = true;
            const way = this.heading;
            if (!way) return;
            // Шайба толкала перед собой крошку: та проезжает чуть дальше и ложится
            this._spray(detail.x + way.dx * radius, detail.y + way.dy * radius, way.dx, way.dy, {
                count: 12, spread: 0.85, reach: 0.075, width: radius * 1.5, now: view.lite ? -Infinity : detail.now,
            });
        }
    }

    /**
     * Крошка из точки (x, y) веером вокруг направления (dx, dy): spread половина веера в радианах, reach дальность,
     * width ширина места, откуда она летит, поперёк направления. Всё в долях стороны поля.
     */
    _spray(x, y, dx, dy, { count, spread, reach, width, now }) {
        const { bits } = this;
        const { edge, crumbs } = PUCK_ICE_LOOK;
        const keep = value => Math.min(1 - edge, Math.max(edge, value));
        const course = Math.atan2(dy, dx);
        for (let i = 0; i < count && bits.length < crumbs; i++) {
            const aside = (Math.random() - 0.5) * width;
            const angle = course + (Math.random() + Math.random() - 1) * spread;
            const far = reach * (0.2 + 0.8 * Math.random() ** 1.5);
            const fromX = keep(x - dy * aside);
            const fromY = keep(y + dx * aside);
            bits.push({
                x: fromX,
                y: fromY,
                dx: keep(fromX + Math.cos(angle) * far) - fromX,
                dy: keep(fromY + Math.sin(angle) * far) - fromY,
                at: now + Math.random() * 50,
                // Осколок это ромб: размер в радиусах шайбы (мелочи больше, чем крупных), вытянутость, поворот и на сколько он довернётся в полёте
                size: 0.04 + 0.085 * Math.random() ** 2,
                long: 0.75 + 0.7 * Math.random(),
                turn: Math.random() * Math.PI,
                spin: (Math.random() - 0.5) * 5,
            });
        }
    }

    _forget() {
        this.path.length = 0;
        this.seen = 0;
        this.axis = null;
        this.torn = false;
    }

    /**
     * Новые точки пути сцены в свою ломаную. Прямой участок остаётся одним отрезком, сколько бы кадров он ни шёл,
     * дуга ложится хордами: полоса на льду рисуется каждый кадр, и точек в ней должно быть мало.
     */
    _follow(track) {
        const { path } = this;
        const { slack, steady, jump } = PUCK_ICE_LOOK;
        if (track.length < this.seen) this._forget();
        for (let i = this.seen; i < track.length; i++) {
            const point = track[i];
            const last = path[path.length - 1];
            if (!last) {
                path.push({ x: point.x, y: point.y, t: point.t });
                continue;
            }
            const stepX = point.x - last.x;
            const stepY = point.y - last.y;
            const step = Math.hypot(stepX, stepY);
            if (step < 1e-5) continue;
            if (step > 0.12 && step * 1000 > jump * (point.t - last.t)) this.torn = true;
            const anchor = path[path.length - 2];
            let merge = false;
            if (anchor) {
                const runX = last.x - anchor.x;
                const runY = last.y - anchor.y;
                const run = Math.hypot(runX, runY);
                if (run < steady) {
                    // Отрезок ещё короткий: продолжается, пока не свернул
                    merge = runX * stepX + runY * stepY > 0 && Math.abs(runX * stepY - runY * stepX) < 0.14 * run * step;
                } else {
                    this.axis = this.axis ?? { dx: runX / run, dy: runY / run };
                    const { dx, dy } = this.axis;
                    merge = dx * stepX + dy * stepY > 0 && Math.abs((point.x - anchor.x) * dy - (point.y - anchor.y) * dx) < slack;
                }
            }
            if (merge) {
                last.x = point.x;
                last.y = point.y;
                last.t = point.t;
            } else {
                path.push({ x: point.x, y: point.y, t: point.t });
                this.axis = null;
            }
        }
        this.seen = track.length;
        if (this.torn) path.length = 0;
        // Куда шайба едет сейчас: к следующему событию это направление, с которым она пришла
        const end = path[path.length - 1];
        const before = path[path.length - 2];
        if (before && Math.hypot(end.x - before.x, end.y - before.y) > 0.004) {
            const run = Math.hypot(end.x - before.x, end.y - before.y);
            this.heading = { dx: (end.x - before.x) / run, dy: (end.y - before.y) / run };
        }
    }

    /** Полоса на льду, где прошла шайба: натёртый до блеска лёд темнее матового, посреди тонкая борозда. */
    _lane(ctx, view) {
        const { path } = this;
        if (path.length < 2) return;
        const { snow, ink } = PUCK_ICE_TONES;
        const at = value => view.rim + value * view.ice;
        const line = new Path2D();
        line.moveTo(at(path[0].x), at(path[0].y));
        for (let i = 1; i < path.length; i++) line.lineTo(at(path[i].x), at(path[i].y));
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        // Две полосы разной ширины: край натёртого места мягкий
        ctx.strokeStyle = PuckIce.ink(ink, 0.032);
        ctx.lineWidth = view.puck * PUCK_ICE_LOOK.lane;
        ctx.stroke(line);
        ctx.lineWidth = view.puck * PUCK_ICE_LOOK.lane * 0.72;
        ctx.stroke(line);
        ctx.lineWidth = 1;
        ctx.translate(0.5, 0.7);
        ctx.strokeStyle = PuckIce.ink(ink, 0.12);
        ctx.stroke(line);
        ctx.translate(-0.5, -0.7);
        ctx.strokeStyle = PuckIce.ink(snow, 0.6);
        ctx.stroke(line);
    }

    /**
     * Хвост за шайбой: тёмный смаз сужается и гаснет, на медленном ходу его нет. Это лента вдоль пути за последние trailMs,
     * у борта она рвётся на две: каждая гаснет вдоль своего отрезка.
     */
    _tail(ctx, view, frame) {
        const { track } = frame;
        const { trailMs, trailSpeed } = PUCK_ICE_LOOK;
        const strength = Math.min(1, frame.speed / trailSpeed);
        if (strength < 0.05 || track.length < 2) return;
        const at = value => view.rim + value * view.ice;
        const { xs, ys, ages } = this.tail;
        xs.length = 0;
        ys.length = 0;
        ages.length = 0;
        xs.push(at(frame.x));
        ys.push(at(frame.y));
        ages.push(0);
        for (let i = track.length - 1; i >= 0; i--) {
            const point = track[i];
            const last = xs.length - 1;
            let x = at(point.x);
            let y = at(point.y);
            let age = (frame.now - point.t) / trailMs;
            if (Math.hypot(x - xs[last], y - ys[last]) < 0.75) continue;
            if (age > 1) {
                // Последний отрезок обрезан там, где хвост гаснет совсем
                const share = (1 - ages[last]) / (age - ages[last]);
                x = xs[last] + (x - xs[last]) * share;
                y = ys[last] + (y - ys[last]) * share;
                age = 1;
            }
            xs.push(x);
            ys.push(y);
            ages.push(age);
            if (age >= 1) break;
        }
        const end = xs.length - 1;
        if (end < 1) return;
        const half = age => view.puck * 0.8 * (1 - age * 0.75);
        const dark = age => PuckIce.ink(PUCK_ICE_TONES.ink, 0.2 * strength * (1 - age) ** 1.5);
        let from = 0;
        for (let i = 1; i <= end; i++) {
            if (i < end) {
                const inX = xs[i] - xs[i - 1];
                const inY = ys[i] - ys[i - 1];
                const outX = xs[i + 1] - xs[i];
                const outY = ys[i + 1] - ys[i];
                // Путь идёт дальше тем же курсом: лента продолжается
                if (inX * outX + inY * outY > 0.5 * Math.hypot(inX, inY) * Math.hypot(outX, outY)) continue;
            }
            const fade = ctx.createLinearGradient(xs[from], ys[from], xs[i], ys[i]);
            fade.addColorStop(0, dark(ages[from]));
            fade.addColorStop(0.5, dark((ages[from] + ages[i]) / 2));
            fade.addColorStop(1, dark(ages[i]));
            ctx.beginPath();
            for (let edge = 1; edge >= -1; edge -= 2) {
                for (let step = 0; step <= i - from; step++) {
                    const spot = edge > 0 ? from + step : i - step;
                    const before = Math.max(from, spot - 1);
                    const after = Math.min(i, spot + 1);
                    const dx = xs[after] - xs[before];
                    const dy = ys[after] - ys[before];
                    const wide = (half(ages[spot]) * edge) / (Math.hypot(dx, dy) || 1);
                    ctx.lineTo(xs[spot] - dy * wide, ys[spot] + dx * wide);
                }
            }
            ctx.closePath();
            ctx.fillStyle = fade;
            ctx.fill();
            from = i;
        }
    }

    /** Зарубки у борта там, где в него ударила шайба: короткие борозды веером в сторону отскока. Лежат до новой партии, как и полоса. */
    _scuffs(ctx, view) {
        const { hits } = this;
        if (!hits.length) return;
        const { snow, ink } = PUCK_ICE_TONES;
        const at = value => view.rim + value * view.ice;
        for (let pass = 0; pass < 2; pass++) {
            ctx.beginPath();
            for (const hit of hits) {
                const inX = Math.cos(hit.face);
                const inY = Math.sin(hit.face);
                for (const nick of hit.nicks) {
                    const x = at(hit.x) + inX * nick.off - inY * nick.aside * view.puck + (pass ? 0 : 0.5);
                    const y = at(hit.y) + inY * nick.off + inX * nick.aside * view.puck + (pass ? 0 : 0.7);
                    ctx.moveTo(x, y);
                    ctx.lineTo(x + Math.cos(nick.turn) * nick.reach * view.puck, y + Math.sin(nick.turn) * nick.reach * view.puck);
                }
            }
            ctx.lineCap = 'round';
            ctx.lineWidth = 1.1;
            ctx.strokeStyle = pass ? PuckIce.ink(snow, 0.7) : PuckIce.ink(ink, 0.2);
            ctx.stroke();
        }
    }

    /**
     * Удар о борт в момент now: от места удара по льду расходятся два полукруга, второй слабее и позже. Светлая линия с тёмной кромкой:
     * одну светлую на этом льду не видно. Вернёт true, пока хоть один ещё идёт.
     */
    _ripples(ctx, view, now) {
        const { hits } = this;
        const { rippleMs } = PUCK_ICE_LOOK;
        const { snow, ink } = PUCK_ICE_TONES;
        const at = value => view.rim + value * view.ice;
        let busy = false;
        for (const hit of hits) {
            const age = (now - hit.at) / rippleMs;
            if (age >= 1) continue;
            if (!busy) {
                // У угла полукруг дотянулся бы до соседнего борта: он идёт только по льду
                ctx.save();
                ctx.beginPath();
                ctx.rect(view.rim, view.rim, view.ice, view.ice);
                ctx.clip();
            }
            busy = true;
            for (const [delay, gain] of [[0, 1], [0.28, 0.55]]) {
                const run = (age - delay) / (1 - delay);
                if (run <= 0) continue;
                const radius = view.puck * (0.5 + 1.9 * (1 - (1 - run) ** 3) * (0.6 + 0.4 * hit.force));
                const fade = (1 - run) * gain * hit.force;
                ctx.lineWidth = 1.8;
                ctx.strokeStyle = PuckIce.ink(ink, 0.28 * fade);
                ctx.beginPath();
                ctx.arc(at(hit.x), at(hit.y), radius + 1.3, hit.face - 1.35, hit.face + 1.35);
                ctx.stroke();
                ctx.strokeStyle = PuckIce.ink(snow, 0.95 * fade);
                ctx.beginPath();
                ctx.arc(at(hit.x), at(hit.y), radius, hit.face - 1.35, hit.face + 1.35);
                ctx.stroke();
            }
        }
        if (busy) ctx.restore();
        return busy;
    }

    /** Крошка в момент now: летит, замедляясь, и остаётся лежать. Вернёт true, пока хоть один осколок в пути. */
    _crumbs(ctx, view, now) {
        const { bits } = this;
        if (!bits.length) return false;
        const { snow, ink } = PUCK_ICE_TONES;
        const { crumbMs } = PUCK_ICE_LOOK;
        const at = value => view.rim + value * view.ice;
        let busy = false;
        // Тень под осколком, потом сам осколок: на светлом льду его видно по тени
        for (let pass = 0; pass < 2; pass++) {
            ctx.beginPath();
            for (const bit of bits) {
                const age = (now - bit.at) / crumbMs;
                if (age < 0) {
                    busy = true;
                    continue;
                }
                const run = age >= 1 ? 1 : 1 - (1 - age) ** 3;
                if (age < 1) busy = true;
                const size = Math.max(0.6, bit.size * view.puck);
                const x = at(bit.x + bit.dx * run) + (pass ? 0 : size * 0.4);
                const y = at(bit.y + bit.dy * run) + (pass ? 0 : size * 0.6);
                const turn = bit.turn + bit.spin * run;
                const alongX = Math.cos(turn) * size * bit.long;
                const alongY = Math.sin(turn) * size * bit.long;
                const acrossX = (-Math.sin(turn) * size) / bit.long;
                const acrossY = (Math.cos(turn) * size) / bit.long;
                ctx.moveTo(x + alongX, y + alongY);
                ctx.lineTo(x + acrossX, y + acrossY);
                ctx.lineTo(x - alongX, y - alongY);
                ctx.lineTo(x - acrossX, y - acrossY);
                ctx.closePath();
            }
            ctx.fillStyle = pass ? PuckIce.ink(snow, 0.96) : PuckIce.ink(ink, 0.34);
            ctx.fill();
        }
        return busy;
    }

    // ===================================
    //  Верхний холст
    // ===================================

    paintLive(ctx, view, frame) {
        this.view = view;
        if (view.still) return false;
        this._follow(frame.track);
        if (view.lite) return false;
        // Полоса и зарубки рисуются здесь, пока не легли на нижний холст, см. paintOver: дважды они не ложатся и ни на кадр не пропадают
        if (!this.laid) {
            this._lane(ctx, view);
            this._scuffs(ctx, view);
        }
        if (frame.moving) this._tail(ctx, view, frame);
        const ringing = this._ripples(ctx, view, frame.now);
        return this._crumbs(ctx, view, frame.now) || ringing;
    }

    destroy() {
        for (const canvas of [this.base, this.over]) {
            if (!canvas) continue;
            canvas.width = 0;
            canvas.height = 0;
        }
        this.base = null;
        this.over = null;
        this.key = '';
        this.view = null;
        this._forget();
        this.bits.length = 0;
        this.hits.length = 0;
    }
}
