// =============================================
//  Сцена «Шайбы»: квадратное поле, дом, шайба, бросок рогаткой и скольжение до точки сервера.
//  Только рисунок и движение: ставки, запросы и итог на панели ведёт puck.js.
//  Здесь механика, шайба и рогатка. Лёд рисует PuckIce из puck-ice.js, дом PuckHouse из puck-house.js: что сцена у них зовёт
//  и что им передаёт, описано в шапках этих файлов. Порядок слоёв снизу вверх. Нижний холст, перерисовывается только
//  при смене дома и исхода: PuckIce.paint, PuckHouse.paint, PuckIce.paintOver. Верхний холст, каждый кадр, пока
//  что-то движется: PuckHouse.paintLive, PuckIce.paintLive, рогатка с прицелом, шайба, искры.
//
//  const scene = new PuckScene();
//  scene.mount(container)                    холсты и подписки. Размер задаёт container, поле вписывается в него квадратом
//  scene.configure(config)                   правила сервера из /api/puck/active: puck_radius, start, throw_distance
//  scene.setZone(zone | null, { preview, multiplier })
//                                            дом {cx, cy, r}. preview: вид сложности по радиусу, место ещё условное, cx и cy можно не давать.
//                                            multiplier: множитель этого дома числом, для надписи в центре; без него надписи нет
//  scene.reset()                             шайба на старте, след и итог убраны
//  scene.enableThrow(onThrow)                рогатка включена. onThrow({ angle, power }) зовётся один раз, дальше бросок закрыт
//  scene.disableThrow()
//  scene.play({ rest, result, aim, onRest }) ответ на бросок: rest {x, y} где шайба встанет, result 'win' или 'lose', aim {x, y} куда её довёл бы
//                                            сам бросок. Путь до aim сцена считает сама, aim нужен, только если броска на экране не было.
//                                            Promise: true после остановки и акцента, false, если показ прервали. onRest зовётся в момент остановки
//                                            шайбы, до акцента: в этот же момент исход виден на поле
//  scene.cancel()                            ответа не будет: шайба возвращается на старт. Бросок включает заново enableThrow
//  scene.running                             идут кадры
//  scene.destroy()
//
//  Координаты как у сервера: поле это квадрат от 0 до 1, начало слева сверху, y вниз. angle в радианах в тех же осях:
//  шайба летит по вектору (cos, sin), прямо вверх это -π/2. power от 0 до 1.
//
//  Бросок это рогатка: шайбу берут пальцем, оттягивают назад и отпускают. Летит она против оттяжки, сила равна ходу пальца.
//
//  Шайба уходит с резинки сразу и едет честно: по прямой с отражениями от бортов, путь power * throw_distance, это точка aim.
//  Сервер добавляет к ней снос льда и присылает rest, где шайба встанет на самом деле; исход считается по rest. Ответ приходит,
//  пока шайба в пути. Разницу в дальности забирает трение: с этого момента лёд чуть более скользкий или более цепкий, и шайба
//  докатывается дальше или встаёт раньше. Вбок её уводит плавно, на последней трети пути. Шайба всегда встаёт ровно в rest.
//  Ответ задержался: шайба придерживает ход, чтобы не проехать место, где сервер мог её остановить, и ползёт, пока ждёт.
// =============================================

const PUCK_SCENE_RULES = {
    // Геометрия сервера на случай, если правила ещё не пришли: PUCK_RADIUS, START_X, START_Y и THROW_DISTANCE в game_engine.py
    radius: 0.055,
    start: { x: 0.5, y: 0.84 },
    throwDistance: 1,
    // Лёд. Шайбу тормозят две силы: drag тем сильнее, чем она быстрее (1/с), grip постоянная (стороны поля на с²). Поэтому бросок
    // начинается резко, быстро теряет скорость и долго докатывается, а встаёт за конечное время, а не ползёт вечно.
    // Борт стоит шайбе столько же скорости, сколько wallLoss лишнего пути
    drag: 1.8,
    grip: 0.5,
    wallLoss: 0.04,
    // Рогатка. Под пальцем шайба оттянута назад, на полной силе на pull радиусов, если борт не ближе. Отпустили: резинка разгоняет её
    // до точки старта, это от windLeast до windMost секунд, тем быстрее, чем сильнее бросок
    pull: 2,
    windLeast: 0.03,
    windMost: 0.12,
    // Ожидание ответа. Первые lateAfter секунд пути шайба едет ровно так, как ехала бы сама: обычно ответ приходит раньше. Дальше без ответа
    // она придерживает ход: сервер может остановить её раньше её точки, а ехать назад она не умеет. На сколько раньше самое большее,
    // приходит в config.difficulties[].drift.along, driftBack запасное число.
    // К этому месту она тормозит в holdBrake раз сильнее обычного и дальше не встаёт, а ползёт со скоростью crawl до своей точки
    lateAfter: 0.25,
    driftBack: 0.32,
    holdBrake: 2,
    crawl: 0.05,
    // С ответом трение меняется так, чтобы шайба встала в точке сервера, но слабее softest от обычного не бывает: если хода на это
    // не хватает (шайба долго ждала ответа), она плавно добирает его за boost секунд
    softest: 0.3,
    boost: 0.25,
    // Увод вбок начинается на доле veerShare пути и не ближе к концу, чем veerSlope боковых сносов: тогда шайба заворачивает полого.
    // veerStep: шаг точек пути в сторонах поля
    veerShare: 2 / 3,
    veerSlope: 2.5,
    veerStep: 0.01,
};

const PUCK_SCENE_THROW = {
    // Рогатка: шайбу берут пальцем и тянут назад, от цели, она летит в обратную сторону. Взять её можно в круге grab точек экрана
    // вокруг неё или grabRadii её радиусов, что больше: выше по полю касание бросок не начинает.
    // Ход пальца: до dead (доля стороны льда) направление ещё не выбрано, на full сила 1. full в точках экрана держится между fullMin
    // и fullMax: на узком телефоне не тянуть через пол-экрана, на широком не дёргать на сантиметр. Слабее min это отмена, шайба возвращается
    grab: 30,
    grabRadii: 2.4,
    dead: 0.025,
    full: 0.4,
    fullMin: 84,
    fullMax: 150,
    min: 0.12,
    // Резинка: чем дальше оттянута шайба, тем меньше она сдвигается на тот же ход пальца
    stiff: 2.2,
    // Отмена: за столько мс шайба возвращается на старт
    backMs: 180,
    // С клавиатуры: шаг угла и силы на нажатие, сила в начале
    keyTurn: Math.PI / 36,
    keyPower: 0.08,
    keyPowerFrom: 0.5,
    // Точки прицела показывают направление и первый борт, но не место остановки: доля пути броска и запас к ней
    previewShare: 0.5,
    previewBase: 0.08,
    // Подсказка показывает сам жест: шайба оттягивается и возвращается, столько раз по столько мс. Сила в показе
    hintMs: 1700,
    hintRuns: 2,
    hintPower: 0.66,
};

const PUCK_SCENE_LOOK = {
    // Где стоит дом в виде сложности, если место не передали: середина полосы, в которой сервер размещает дом
    preview: { cx: 0.5, cy: 0.375 },
    // Плотность холста: обычная, на слабом устройстве и предел стороны холста в точках экрана
    density: 3,
    densityLite: 1.5,
    pixels: 1200,
    minSide: 48,
    // Длительности совпадают с --dur-fast, --dur и --dur-slow в styles.css
    fast: 120,
    normal: 200,
    slow: 320,
    winMs: 760,
    loseMs: 560,
    impactMs: 260,
    trailMs: 260,
    // Кадр дольше этого считается паузой: шайба не прыгает через полполя
    longFrame: 100,
    // Скругление поля в панели с отступом 12 и радиусом 24
    corner: 12,
    ice: '#d1dee8',
    // Запасные цвета, настоящие берутся из --win, --loss и --text
    win: [76, 195, 138],
    loss: [229, 72, 77],
    text: [238, 238, 238],
    // Чем рисуются резинка, прицел и подсказка на светлом льду. На тёмном они цвета --text: какой лёд, сцена смотрит сама, см. _readTone
    ink: [16, 30, 52],
    // Шайба: верх приподнят над пятном на льду, бок виден снизу, доли радиуса
    faceLift: 0.07,
    sideDrop: 0.15,
    // Рогатка: столбики стоят по сторонам от точки старта на fork радиусов шайбы, post их радиус и band толщина резинки в точках экрана.
    // Отпущенная резинка дрожит twang секунд
    fork: 2.3,
    post: 3,
    band: 2.6,
    twang: 0.3,
    // Оборотов радиуса в секунду на единицу закрутки: шайба вертится тем быстрее, чем быстрее едет
    spin: 0.3,
    spinEase: 0.12,
};

/** Главное приложение, если сцену создали без него: отклик под пальцем и признак слабого устройства. */
function puckSceneHost() {
    return typeof app !== 'undefined' ? app : null;
}

class PuckScene {
    // ===================================
    //  Геометрия пути
    // ===================================

    static clamp(value, low = 0, high = 1) {
        return Math.min(high, Math.max(low, value));
    }

    static ease(share) {
        return 1 - (1 - share) ** 3;
    }

    /** Координата центра шайбы после всех отражений от пары бортов, как _fold в game_engine.py. */
    static fold(value, radius) {
        const span = 1 - 2 * radius;
        const offset = ((((value - radius) % (2 * span)) + 2 * span) % (2 * span));
        return radius + (offset <= span ? offset : 2 * span - offset);
    }

    /** Путь в развёртке бортов: ломаная, расстояния от начала до каждой точки и места, где она пересекает борт. */
    static trace(xs, ys, radius) {
        const span = 1 - 2 * radius;
        const cum = new Float64Array(xs.length);
        const walls = [];
        for (let i = 1; i < xs.length; i++) {
            const length = Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]);
            cum[i] = cum[i - 1] + length;
            for (let axis = 0; axis < 2; axis++) {
                const from = axis ? ys[i - 1] : xs[i - 1];
                const to = axis ? ys[i] : xs[i];
                const a = Math.floor((from - radius) / span);
                const b = Math.floor((to - radius) / span);
                for (let cell = Math.min(a, b) + 1; cell <= Math.max(a, b); cell++) {
                    walls.push({ s: cum[i - 1] + (length * (radius + cell * span - from)) / (to - from), vertical: axis === 0 });
                }
            }
        }
        walls.sort((a, b) => a.s - b.s);
        return { xs, ys, cum, walls, length: cum[cum.length - 1], cursor: 1, turn: 0 };
    }

    /** Прямая из точки по направлению. */
    static ray(x, y, dx, dy, length, radius) {
        return PuckScene.trace([x, x + dx * length], [y, y + dy * length], radius);
    }

    /**
     * Путь со сносом, в развёртке бортов. Бросок из origin по (dx, dy) довёл бы шайбу до точки aim (расстояние от origin), сервер поставил её
     * в rest. Шайба сейчас на расстоянии at от origin. Снос раскладывается на две части: вдоль броска путь просто длиннее или короче,
     * вбок шайбу уводит под конец, всё круче, как камень в кёрлинге. Сервер прижимает rest к борту без отражения, поэтому rest лежит
     * в той же клетке развёртки, что и aim. along и aside: снос вдоль и вбок, вбок положительный по часовой стрелке на экране.
     */
    static veer(origin, dx, dy, aim, at, rest, rules) {
        const { radius, veerShare, veerSlope, veerStep } = rules;
        const span = 1 - 2 * radius;
        const aimX = origin.x + dx * aim;
        const aimY = origin.y + dy * aim;
        // Клетка развёртки с нечётным номером отражена, и снос отражается вместе с ней. Клетка берётся чуть раньше aim: шайба пришла оттуда
        const flip = value => (Math.floor((value - radius) / span) & 1 ? -1 : 1);
        const driftX = (rest.x - PuckScene.fold(aimX, radius)) * flip(aimX - dx * 1e-6);
        const driftY = (rest.y - PuckScene.fold(aimY, radius)) * flip(aimY - dy * 1e-6);
        const along = driftX * dx + driftY * dy;
        const aside = driftY * dx - driftX * dy;
        const end = aim + along;
        const endX = aimX + driftX;
        const endY = aimY + driftY;
        const fromX = origin.x + dx * at;
        const fromY = origin.y + dy * at;
        const ahead = end - at;
        const xs = [fromX];
        const ys = [fromY];
        if (ahead > Math.max(0.01, Math.abs(aside) * 0.5)) {
            const bend = Math.max(at, Math.min(end * veerShare, end - Math.abs(aside) * veerSlope));
            const count = Math.max(1, Math.ceil(ahead / veerStep));
            for (let i = 1; i <= count; i++) {
                const run = at + (ahead * i) / count;
                const share = run > bend ? (run - bend) / (end - bend) : 0;
                const off = aside * share * share;
                xs.push(origin.x + dx * run - dy * off);
                ys.push(origin.y + dy * run + dx * off);
            }
        } else {
            // Точка сервера сбоку или уже позади: ответ пришёл слишком поздно. Шайба заворачивает к ней крюком, не останавливаясь
            const lead = Math.max(0.02, Math.hypot(endX - fromX, endY - fromY) * 0.6);
            const count = 16;
            for (let i = 1; i <= count; i++) {
                const share = i / count;
                const hold = 2 * share * (1 - share);
                xs.push(fromX + dx * lead * hold + (endX - fromX) * share * share);
                ys.push(fromY + dy * lead * hold + (endY - fromY) * share * share);
            }
        }
        xs[xs.length - 1] = endX;
        ys[ys.length - 1] = endY;
        return { path: PuckScene.trace(xs, ys, radius), along, aside };
    }

    /** Точка пути на расстоянии at от начала, в развёртке. Поиск идёт от прошлого места: шайба едет только вперёд. */
    static pointAt(path, at, out) {
        const { xs, ys, cum } = path;
        let i = path.cursor;
        if (cum[i - 1] > at) i = 1;
        while (i < cum.length - 1 && cum[i] < at) i++;
        path.cursor = i;
        const run = cum[i] - cum[i - 1];
        const share = run > 0 ? PuckScene.clamp((at - cum[i - 1]) / run) : 1;
        out.x = xs[i - 1] + (xs[i] - xs[i - 1]) * share;
        out.y = ys[i - 1] + (ys[i] - ys[i - 1]) * share;
        return out;
    }

    /** Путь, который шайба со скоростью speed проедет до остановки при обычном трении. */
    static glide(speed, { drag, grip }) {
        return speed / drag - (grip / (drag * drag)) * Math.log1p((drag * speed) / grip);
    }

    /** Время до остановки при обычном трении. */
    static glideTime(speed, { drag, grip }) {
        return Math.log1p((drag * speed) / grip) / drag;
    }

    /** Скорость через time секунд обычного трения. */
    static slowed(speed, time, rules) {
        const left = PuckScene.glideTime(speed, rules) - time;
        return left > 0 ? (rules.grip / rules.drag) * Math.expm1(rules.drag * left) : 0;
    }

    /** Скорость, с которой шайба проедет до остановки ровно такой путь: обратная к glide. */
    static speedFor(distance, rules) {
        if (distance <= 0) return 0;
        const { drag, grip } = rules;
        // Начало не меньше ответа, а glide выпукла: шаги идут к ответу сверху и не перескакивают его
        let speed = drag * distance + Math.sqrt(drag * drag * distance * distance + 2 * grip * distance);
        for (let i = 0; i < 24; i++) {
            const step = ((PuckScene.glide(speed, rules) - distance) * (drag * speed + grip)) / speed;
            speed -= step;
            if (Math.abs(step) < 1e-11) break;
        }
        return Math.max(0, speed);
    }

    /** Четырёхлучевая искра знака продукта, тот же рисунок, что #brand-mark в index.html. */
    static spark(ctx, size) {
        const knee = size * 0.16;
        ctx.beginPath();
        ctx.moveTo(0, -size);
        ctx.quadraticCurveTo(knee, -knee, size, 0);
        ctx.quadraticCurveTo(knee, knee, 0, size);
        ctx.quadraticCurveTo(-knee, knee, -size, 0);
        ctx.quadraticCurveTo(-knee, -knee, 0, -size);
        ctx.closePath();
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

    // ===================================
    //  Жизнь сцены
    // ===================================

    /** @param {{app?: object}} options - app нужен для отклика под пальцем и признака слабого устройства, без него берётся общий */
    constructor({ app: host = null } = {}) {
        this.app = host;
        this.rules = { ...PUCK_SCENE_RULES, start: { ...PUCK_SCENE_RULES.start } };
        this.mounted = false;
        this.root = null;
        this.base = null;             // лёд, дом и след: рисуется, только когда что-то из этого меняется
        this.live = null;             // шайба, прицел и вспышки: рисуется, пока идут кадры
        this.baseCtx = null;
        this.liveCtx = null;
        this.geo = null;
        this.sprites = null;
        this.tokens = null;
        this.ice = null;              // лёд, puck-ice.js
        this.house = null;            // дом, puck-house.js
        this.view = null;             // размеры и режимы для них, см. шапки тех файлов
        this.partsBusy = false;       // у льда или дома ещё идёт своя анимация
        this.frameDt = 0;
        this.lite = false;            // слабое устройство: без хвоста, искр и повторов подсказки, холст реже
        this.still = false;           // без движения: шайба сразу на месте

        this.drifts = null;           // наибольший снос вдоль хода шайбы по сложностям: [{ r, along }], из правил сервера
        this.zone = null;             // дом, как он нарисован: { cx, cy, r, solid, alpha }. solid 0 это вид сложности до ставки, 1 дом раунда
        this.zoneMove = null;
        this.state = 'idle';          // idle | ready | aiming | flying | gliding | settling | rested
        this.puck = { x: this.rules.start.x, y: this.rules.start.y, turn: 0, spin: 0 };
        this.onThrow = null;
        this.throwing = false;
        this.pointer = null;
        this.grab = null;
        this.aim = null;              // { dx, dy, power, shown, step }
        this.motion = null;
        this.landing = null;          // { rest, win, onRest, promise, resolve }
        this.outcome = null;          // 'win' или 'lose', пока шайба лежит после броска
        this.track = [];              // пройденный путь точками поля
        this.over = 0;                // насколько шайба сейчас над зоной, от 0 до 1
        this.fx = [];
        this.spot = { x: 0, y: 0 };

        this.raf = 0;
        this.clock = 0;
        this.baseDirty = true;
        this.toneStale = true;        // светлый лёд или тёмный, ещё не смотрели
        this.selfSized = false;
        this.listeners = null;
        this.resizer = null;
        this._tick = now => this._frame(now);
    }

    mount(container) {
        if (this.mounted) return;
        this.mounted = true;
        this.app = this.app ?? puckSceneHost();
        this.lite = Boolean(this.app?.perfLow);
        this.still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
        this._readTokens();
        this.ice = typeof PuckIce === 'function' ? new PuckIce() : null;
        this.house = typeof PuckHouse === 'function' ? new PuckHouse() : null;

        // Размер от контейнера. Нет у него высоты: квадрат по ширине, см. _fit
        const root = document.createElement('div');
        Object.assign(root.style, { position: 'relative', width: '100%', height: '100%', minWidth: '0', minHeight: '0', overflow: 'hidden' });
        const canvas = (label) => {
            const element = document.createElement('canvas');
            Object.assign(element.style, { position: 'absolute', display: 'block', userSelect: 'none', webkitUserSelect: 'none', webkitTapHighlightColor: 'transparent', outlineOffset: '2px' });
            if (label) element.setAttribute('aria-label', label);
            else element.setAttribute('aria-hidden', 'true');
            return root.appendChild(element);
        };
        this.base = canvas('');
        this.live = canvas('Поле: шайба и мишень');
        this.live.setAttribute('role', 'img');
        this.live.style.webkitTouchCallout = 'none';
        this.baseCtx = this.base.getContext('2d');
        this.liveCtx = this.live.getContext('2d');
        this.root = root;
        container.appendChild(root);

        this.listeners = new AbortController();
        const { signal } = this.listeners;
        const { live } = this;
        live.addEventListener('pointerdown', event => this._onDown(event), { signal });
        live.addEventListener('pointermove', event => this._onMove(event), { signal });
        live.addEventListener('pointerup', event => this._onUp(event), { signal });
        live.addEventListener('pointercancel', event => this._onLost(event), { signal });
        // Рогатку тянут вниз, а свайп вниз в Telegram сворачивает приложение, и страница умеет прокручиваться. Пока бросок открыт,
        // касание поля не отдаётся ни тому, ни другому с самого начала: touch-action стоит заранее, см. _syncInput, а здесь то же
        // для клиентов, где его мало. Новым клиентам свайп отключает сам app.js через disableVerticalSwipes
        const hold = (event) => {
            const open = this.throwing && (this.state === 'ready' || this.state === 'aiming');
            if ((open || this.pointer !== null) && event.cancelable) event.preventDefault();
        };
        live.addEventListener('touchstart', hold, { passive: false, signal });
        live.addEventListener('touchmove', hold, { passive: false, signal });
        live.addEventListener('contextmenu', event => event.preventDefault(), { signal });
        live.addEventListener('keydown', event => this._onKey(event), { signal });
        live.addEventListener('blur', () => {
            if (this.pointer === null && this.state === 'aiming') this._dropAim();
        }, { signal });
        document.addEventListener('visibilitychange', () => this._onVisibility(), { signal });

        if (typeof ResizeObserver === 'function') {
            this.resizer = new ResizeObserver(() => this._fit());
            this.resizer.observe(root);
        } else {
            window.addEventListener('resize', () => this._fit(), { signal });
        }
        this._fit();
        this._syncInput();
    }

    destroy() {
        if (!this.mounted) return;
        this.mounted = false;
        this._drop(false);
        cancelAnimationFrame(this.raf);
        this.raf = 0;
        this.listeners.abort();
        this.resizer?.disconnect();
        this._part('ice', 'destroy');
        this._part('house', 'destroy');
        this.ice = null;
        this.house = null;
        this.root.remove();
        // Память холстов уходит сразу, а не со сборкой мусора
        [this.base, this.live, ...Object.values(this.sprites?.images ?? {})].forEach((canvas) => {
            canvas.width = 0;
            canvas.height = 0;
        });
        this.root = null;
        this.base = null;
        this.live = null;
        this.baseCtx = null;
        this.liveCtx = null;
        this.sprites = null;
        this.geo = null;
        this.motion = null;
        this.fx = [];
        this.onThrow = null;
    }

    /**
     * Вызов льда или дома. Их рисуют отдельные файлы, и сбой в рисунке не должен остановить бросок: модуль отключается,
     * вместо него сцена рисует простую замену.
     */
    _part(name, method, ...args) {
        const part = this[name];
        if (!part || typeof part[method] !== 'function') return undefined;
        try {
            return part[method](...args);
        } catch (error) {
            console.error(`[Puck] ${name}.${method}:`, error);
            this[name] = null;
            this.baseDirty = true;
            this._wake();
            return undefined;
        }
    }

    /** Размеры и режимы для льда и дома: они собирают под них свои готовые картинки. */
    _fitParts() {
        const { side, rim, ice, dpr } = this.geo;
        // redraw: лёд или дом сменили свою готовую картинку не в resize, например догрузили рисунок, и просят перерисовать нижний холст
        const redraw = () => {
            this.baseDirty = true;
            this.toneStale = true;
            this._wake();
        };
        this.view = { side, rim, ice, dpr, corner: PUCK_SCENE_LOOK.corner, puck: this.sprites.r, lite: this.lite, still: this.still, colors: this.tokens, redraw };
        this.toneStale = true;
        this._part('ice', 'resize', this.view);
        this._part('house', 'resize', this.view);
    }

    /** Дом для PuckHouse: круг в координатах поля и в точках холста. */
    _zoneView() {
        const { zone } = this;
        if (!zone || zone.alpha <= 0) return null;
        return { ...zone, x: this._px(zone.cx), y: this._px(zone.cy), radius: zone.r * this.geo.ice };
    }

    /** Идут кадры: шайба едет, дом встаёт на место или гаснет вспышка. */
    get running() {
        return Boolean(this.raf);
    }

    /** Правила сервера: размер шайбы, точка старта, путь полного броска и наибольший снос каждой сложности. */
    configure(config = {}) {
        const radius = Number(config.puck_radius ?? config.puckRadius);
        const distance = Number(config.throw_distance ?? config.throwDistance);
        const start = config.start;
        if (radius > 0 && radius < 0.2) this.rules.radius = radius;
        if (distance > 0) this.rules.throwDistance = distance;
        // Снос вдоль хода шайбы у сложностей разный, см. _driftBack. Сложность раунда сцена узнаёт по радиусу дома
        if (Array.isArray(config.difficulties)) {
            this.drifts = config.difficulties
                .map(level => ({ r: Number(level?.zone_radius), along: Number(level?.drift?.along) }))
                .filter(level => level.along > 0 && level.along < 1);
        }
        if (Number.isFinite(start?.x) && Number.isFinite(start?.y)) this.rules.start = { x: start.x, y: start.y };
        if (this.state === 'idle' || this.state === 'ready') this._home();
        if (!this.geo) return;
        this._buildSprites();
        this._fitParts();
        this.baseDirty = true;
        this._wake();
    }

    // ===================================
    //  Дом
    // ===================================

    setZone(zone, { preview = false, multiplier = zone?.multiplier ?? null } = {}) {
        const { preview: place, slow } = PUCK_SCENE_LOOK;
        // Надпись множителя короткая, как на кнопках выбора: «2×», «1,5×». Число пишет приложение, лишние нули убираются здесь
        const value = multiplier !== null && Number.isFinite(Number(multiplier)) ? Number(multiplier) : null;
        const host = this.app ?? puckSceneHost();
        const label = value === null ? null : String(host?.formatMultiplier?.(value) ?? `${value}×`).replace(/,?0+×$/, '×');
        const next = zone && zone.r > 0
            ? { cx: zone.cx ?? place.cx, cy: zone.cy ?? place.cy, r: zone.r, solid: preview ? 0 : 1, alpha: 1, multiplier: value, label }
            : null;
        const aimed = this.zoneMove ? this.zoneMove.to : this.zone;
        const shown = aimed && aimed.alpha > 0 ? aimed : null;
        const same = (a, b) => a.cx === b.cx && a.cy === b.cy && a.r === b.r && a.solid === b.solid && a.label === b.label;
        if ((!next && !shown) || (next && shown && same(next, shown))) return;

        // Новый дом после броска: шайба на прошлом месте уже ничего не значит
        if (this.state === 'rested') this.reset();

        const from = this.zone;
        this.zoneMove = null;
        if (!this._moves()) {
            this.zone = next;
        } else if (next) {
            // Дома не было: он проявляется на месте, чуть вырастая
            this.zone = from ?? { ...next, r: next.r * 0.86, alpha: 0 };
            this.zoneMove = { from: { ...this.zone }, to: next, at: performance.now(), ms: slow };
        } else {
            this.zoneMove = { from: { ...from }, to: { ...from, alpha: 0 }, at: performance.now(), ms: PUCK_SCENE_LOOK.normal };
        }
        if (next && !preview) this._part('house', 'event', 'appear', { zone: { ...next }, now: performance.now() });
        this.baseDirty = true;
        this._wake();
    }

    _stepZone(now) {
        const move = this.zoneMove;
        if (!move) return false;
        const share = PuckScene.clamp((now - move.at) / move.ms);
        const eased = PuckScene.ease(share);
        const { from, to } = move;
        const mix = key => from[key] + (to[key] - from[key]) * eased;
        this.zone = { cx: mix('cx'), cy: mix('cy'), r: mix('r'), solid: mix('solid'), alpha: mix('alpha'), multiplier: to.multiplier, label: to.label };
        this.baseDirty = true;
        if (share < 1) return true;
        this.zone = to.alpha > 0 ? to : null;
        this.zoneMove = null;
        return false;
    }

    // ===================================
    //  Бросок
    // ===================================

    enableThrow(onThrow) {
        this.onThrow = typeof onThrow === 'function' ? onThrow : null;
        this.throwing = true;
        // Шайба ещё едет или лежит после прошлого броска: новый начинается со старта
        if (!['idle', 'ready', 'aiming'].includes(this.state)) this.reset();
        if (this.state === 'idle') {
            this.state = 'ready';
            this._showHint(PUCK_SCENE_THROW.hintRuns);
        }
        this._syncInput();
        this._wake();
    }

    disableThrow() {
        this.throwing = false;
        if (this.state === 'aiming') this._dropAim();
        if (this.state === 'ready') this.state = 'idle';
        this.fx = this.fx.filter(fx => fx.kind !== 'hint');
        this._syncInput();
        this._wake();
    }

    /** Шайба на старт. Незаконченный показ броска при этом прерывается. */
    reset() {
        const { puck, rules } = this;
        const from = { x: puck.x, y: puck.y, turn: puck.turn };
        const away = Math.hypot(puck.x - rules.start.x, puck.y - rules.start.y) > 1e-3;
        this._drop(false);
        this._releasePointer();
        this.motion = null;
        this.aim = null;
        this.outcome = null;
        this.over = 0;
        this.track.length = 0;
        this.fx = [];
        this._home();
        this.state = this.throwing ? 'ready' : 'idle';
        this._part('ice', 'event', 'reset', { now: performance.now() });
        this._part('house', 'event', 'reset', { now: performance.now() });
        // Шайба не едет обратно: прежняя гаснет на месте, новая проявляется на старте
        if (away && this._moves()) this._addFx({ kind: 'swap', ms: PUCK_SCENE_LOOK.slow, ...from });
        this.baseDirty = true;
        this._syncInput();
        this._wake();
    }

    /** Ответа сервера не будет: шайба возвращается на старт. Promise завершается, когда она на месте. */
    cancel() {
        if (!['aiming', 'flying', 'gliding', 'settling'].includes(this.state)) return Promise.resolve();
        const moves = this._moves();
        this.reset();
        return new Promise(done => setTimeout(done, moves ? PUCK_SCENE_LOOK.slow : 0));
    }

    /**
     * Ответ на бросок: шайба доезжает до точки сервера, затем акцент исхода. Без броска перед этим, например сцену собрали заново
     * посреди раунда, шайба едет со старта к aim, а без aim прямо к rest.
     */
    play({ rest, result, aim = null, onRest = null } = {}) {
        if (this.landing) return this.landing.promise;
        if (!this.mounted || !rest) return Promise.resolve(false);
        const { radius } = this.rules;
        const inside = point => ({ x: PuckScene.clamp(Number(point.x), radius, 1 - radius), y: PuckScene.clamp(Number(point.y), radius, 1 - radius) });
        const landing = {
            rest: inside(rest),
            win: result === 'win' || result === true || result?.win === true,
            onRest,
            resolve: null,
        };
        landing.promise = new Promise((done) => {
            landing.resolve = done;
        });
        this.landing = landing;
        this._releasePointer();
        this.aim = null;
        this.throwing = false;
        this.fx = this.fx.filter(fx => fx.kind !== 'hint');
        this._syncInput();

        if (!this._moves()) {
            this._landNow();
            return landing.promise;
        }
        if (this.state !== 'flying' || !this.motion) {
            this._startMotion(this._shotTo(Number.isFinite(aim?.x) && Number.isFinite(aim?.y) ? inside(aim) : landing.rest));
        }
        this._steer(landing.rest);
        this._wake();
        return landing.promise;
    }

    // ===================================
    //  Жест
    // ===================================

    _syncInput() {
        const { live } = this;
        if (!live) return;
        const open = this.throwing && (this.state === 'ready' || this.state === 'aiming');
        // Пока бросок закрыт, палец на поле прокручивает экран как обычно
        live.style.touchAction = open ? 'none' : '';
        live.style.cursor = open ? 'grab' : '';
        if (open) {
            live.tabIndex = 0;
            live.setAttribute('role', 'application');
            live.setAttribute('aria-label', 'Бросок шайбы: оттяните шайбу назад, от цели, и отпустите. С клавиатуры стрелки влево и вправо меняют направление, вверх и вниз силу, пробел бросает');
        } else {
            live.removeAttribute('tabindex');
            live.setAttribute('role', 'img');
            live.setAttribute('aria-label', 'Поле: шайба и мишень');
        }
    }

    /** Ход пальца до полной силы в сторонах льда. */
    _fullPull() {
        const { full, fullMin, fullMax } = PUCK_SCENE_THROW;
        const { ice } = this.geo;
        return PuckScene.clamp(full * ice, fullMin, fullMax) / ice;
    }

    /** Подсказка жеста: шайба сама оттягивается и возвращается. На слабом устройстве и без движения остаётся неподвижный знак под шайбой. */
    _showHint(runs) {
        this.fx = this.fx.filter(fx => fx.kind !== 'hint');
        if (this._moves() && !this.lite) this._addFx({ kind: 'hint', ms: PUCK_SCENE_THROW.hintMs * runs });
    }

    _onDown(event) {
        if (!this.throwing || this.state !== 'ready' || this.pointer !== null || !this.geo) return;
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        // Рогатку берут за шайбу. Касание в стороне показывает жест ещё раз
        const box = this.live.getBoundingClientRect();
        const { start } = this.rules;
        const reach = Math.max(PUCK_SCENE_THROW.grab, this.sprites.r * PUCK_SCENE_THROW.grabRadii);
        if (Math.hypot(event.clientX - box.left - this._px(start.x), event.clientY - box.top - this._px(start.y)) > reach) {
            this._showHint(1);
            this._wake();
            return;
        }
        this.pointer = event.pointerId;
        this.grab = { x: event.clientX, y: event.clientY };
        try {
            this.live.setPointerCapture(event.pointerId);
        } catch (error) {
            // Указатель уже отпущен: жест просто не начнётся
        }
        this.state = 'aiming';
        this.aim = { dx: 0, dy: -1, power: 0, shown: false, step: 0, keyed: false };
        this.fx = this.fx.filter(fx => fx.kind !== 'hint');
        this.live.style.cursor = 'grabbing';
        if (event.cancelable) event.preventDefault();
        this._feel('tap');
        this._wake();
    }

    _onMove(event) {
        if (event.pointerId !== this.pointer || !this.aim) return;
        this._pullTo(event);
        this._tickPower();
        this._wake();
    }

    /** Прицел по месту пальца: оттяжка считается от точки, где шайбу взяли, а не от её центра. */
    _pullTo(event) {
        const { dead } = PUCK_SCENE_THROW;
        const { aim } = this;
        const moveX = (event.clientX - this.grab.x) / this.geo.ice;
        const moveY = (event.clientY - this.grab.y) / this.geo.ice;
        const pull = Math.hypot(moveX, moveY);
        // Шайба летит против оттяжки
        if (pull >= dead) {
            aim.dx = -moveX / pull;
            aim.dy = -moveY / pull;
            aim.shown = true;
        }
        aim.power = PuckScene.clamp((pull - dead) / (this._fullPull() - dead));
    }

    _onUp(event) {
        if (event.pointerId !== this.pointer) return;
        const { aim } = this;
        // Быстрый щелчок: последнее движение могло не прийти отдельным событием, бросок считается по месту, где палец отпустил
        if (aim && Number.isFinite(event.clientX)) this._pullTo(event);
        this._releasePointer();
        if (aim?.shown && aim.power >= PUCK_SCENE_THROW.min) this._launch(aim);
        else this._dropAim();
    }

    _onLost(event) {
        if (event.pointerId !== this.pointer) return;
        this._releasePointer();
        this._dropAim();
    }

    _releasePointer() {
        if (this.pointer === null) return;
        try {
            this.live.releasePointerCapture(this.pointer);
        } catch (error) {
            // Захвата уже нет
        }
        this.pointer = null;
        this.grab = null;
    }

    /** Рогатку отпустили без броска: шайба возвращается на старт. */
    _dropAim() {
        const { aim, rules } = this;
        if (aim?.shown && this._moves()) {
            const back = this._cock(aim.dx, aim.dy, aim.power);
            this._addFx({ kind: 'recoil', ms: PUCK_SCENE_THROW.backMs, x: rules.start.x - aim.dx * back, y: rules.start.y - aim.dy * back, dx: aim.dx, dy: aim.dy, power: aim.power });
        }
        this.aim = null;
        if (this.state === 'aiming') this.state = this.throwing ? 'ready' : 'idle';
        this._syncInput();
        this._wake();
    }

    _onKey(event) {
        if (!this.throwing || this.pointer !== null || (this.state !== 'ready' && this.state !== 'aiming')) return;
        const { keyTurn, keyPower, keyPowerFrom, min } = PUCK_SCENE_THROW;
        const turns = { ArrowLeft: -keyTurn, ArrowRight: keyTurn };
        const powers = { ArrowUp: keyPower, ArrowDown: -keyPower };
        const { key } = event;
        if (key === 'Escape' && this.state === 'aiming') {
            this._dropAim();
        } else if (key in turns || key in powers) {
            if (!this.aim) this.aim = { dx: 0, dy: -1, power: keyPowerFrom, shown: true, step: 0, keyed: true };
            const { aim } = this;
            const angle = Math.atan2(aim.dy, aim.dx) + (turns[key] ?? 0);
            aim.dx = Math.cos(angle);
            aim.dy = Math.sin(angle);
            aim.power = PuckScene.clamp(aim.power + (powers[key] ?? 0), min, 1);
            this.state = 'aiming';
            this.fx = this.fx.filter(fx => fx.kind !== 'hint');
            this._tickPower();
            this._wake();
        } else if ((key === ' ' || key === 'Enter') && !event.repeat) {
            this._launch(this.aim ?? { dx: 0, dy: -1, power: keyPowerFrom });
        } else {
            return;
        }
        event.preventDefault();
    }

    /** Сила перешла на новую четверть: щелчок под пальцем. Резинка натянута до предела: удар. */
    _tickPower() {
        const step = Math.floor(this.aim.power * 4 + 1e-6);
        if (step !== this.aim.step) this._feel(step === 4 ? 'limit' : 'tick');
        this.aim.step = step;
    }

    _launch({ dx, dy, power }) {
        const shot = { angle: Math.atan2(dy, dx), power };
        this.aim = null;
        this.throwing = false;
        this._syncInput();
        this._feel('throw');
        if (this._moves()) {
            this._startMotion(shot);
        } else {
            // Без движения шайба ждёт ответа на старте и сразу встаёт в точку сервера
            this.state = 'flying';
        }
        this._wake();
        this.onThrow?.(shot);
    }

    /** Бросок со старта, который сам привёл бы шайбу в эту точку: нужен, когда показывать путь приходится без жеста. */
    _shotTo(rest) {
        const { start, throwDistance } = this.rules;
        const distance = Math.hypot(rest.x - start.x, rest.y - start.y);
        const angle = distance > 1e-3 ? Math.atan2(rest.y - start.y, rest.x - start.x) : -Math.PI / 2;
        return { angle, power: PuckScene.clamp(distance / throwDistance, PUCK_SCENE_THROW.min, 1) };
    }

    // ===================================
    //  Движение
    // ===================================

    /**
     * На сколько шайба оттянута назад при таком прицеле, в сторонах поля. Палец уходит далеко, за край поля тоже, а шайба остаётся
     * внутри бортов: её ход сжат и тем туже, чем сильнее оттяжка, как у резинки.
     */
    _cock(dx, dy, power) {
        const { radius, start, pull } = this.rules;
        const { stiff } = PUCK_SCENE_THROW;
        // Снизу у борта остаётся место на бок шайбы и резинку за ней: на борт они не заходят
        const lip = radius * PUCK_SCENE_LOOK.sideDrop + (PUCK_SCENE_LOOK.band + 1) / (this.geo?.ice ?? 300);
        const room = (from, way, low) => (way > 1e-6 ? Math.max(0, 1 - radius - low - from) / way : way < -1e-6 ? (from - radius) / -way : Infinity);
        const reach = Math.min(radius * pull, room(start.x, -dx, 0) * 0.96, room(start.y, -dy, lip));
        return Math.max(0, (reach * Math.expm1(-stiff * power)) / Math.expm1(-stiff));
    }

    /**
     * Шайба уходит с резинки сразу: короткий разгон из оттянутого положения, дальше честный путь по прямой с отражениями от бортов
     * до точки, где она встала бы сама. Ответ сервера приходит в пути и добавляет снос, см. _steer.
     */
    _startMotion({ angle, power }) {
        const { rules } = this;
        const { start, radius, throwDistance } = rules;
        const dx = Math.cos(angle);
        const dy = Math.sin(angle);
        const aim = Math.max(0.02, power * throwDistance);
        const path = PuckScene.ray(start.x, start.y, dx, dy, aim, radius);
        const back = this._cock(dx, dy, power);
        this._home();
        this.track.length = 0;
        this.track.push({ x: start.x, y: start.y, t: performance.now() });
        const motion = {
            path,
            s: 0,
            wall: 0,
            speed: 0,
            scale: null,           // во сколько раз трение сильнее обычного. null: ответа ещё нет, скорость задана местом на пути
            ramp: null,            // шайба добирает ход: { to, left }
            origin: { x: start.x, y: start.y },
            aim,                   // путь до точки, где шайба встала бы сама
            hold: Math.max(0, aim - this._driftBack()),
            charged: PuckScene.speedFor(aim + path.walls.length * rules.wallLoss, rules),
            pending: null,         // ответ пришёл, пока шайба ещё на резинке
            waiting: false,        // шайба доехала до своей точки, а ответа всё нет
            wind: null,
            power,
            clock: 0,               // секунд с отпускания пальца и на какой из них шайба прошла точку старта
            launched: Infinity,
            dx,
            dy,
            parity: 1,             // сколько раз путь отражён: от этого зависит, куда на экране уводит шайбу
            curl: dx < 0 ? -0.3 : 0.3,
            done: false,
        };
        // Резинка разгоняет шайбу ровно: чем сильнее бросок, тем короче разгон
        const speed = this._waitSpeed(motion, 0);
        const time = PuckScene.clamp(speed > 0 ? (2 * back) / speed : 0, rules.windLeast, rules.windMost);
        motion.wind = { t: 0, time, back, offset: -back };
        this.motion = motion;
        this.state = 'flying';
    }

    /**
     * Ответ сервера: шайба встанет в rest, а не там, куда её довёл бы бросок. Разницу в дальности забирает трение: с этого момента
     * оно чуть сильнее или слабее обычного. Вбок шайбу уводит плавно под конец пути, см. PuckScene.veer. Скорость и направление
     * в этот момент не меняются.
     */
    _steer(rest) {
        const { motion, rules } = this;
        this.state = 'gliding';
        if (motion.wind) {
            motion.pending = rest;
            return;
        }
        motion.pending = null;
        const { path, aside } = PuckScene.veer(motion.origin, motion.dx, motion.dy, motion.aim, motion.s, rest, rules);
        const reach = path.length + path.walls.length * rules.wallLoss;
        motion.path = path;
        motion.s = 0;
        motion.wall = 0;
        motion.waiting = false;
        motion.ramp = null;
        if (path.length < 1e-4) {
            motion.done = true;
            return;
        }
        // Закрутка видна и объясняет увод: чем сильнее уводит, тем быстрее шайба вертится
        if (Math.abs(aside) > 0.004) motion.curl = Math.sign(aside) * motion.parity * PuckScene.clamp(0.3 + Math.abs(aside) * 5, 0.3, 1);
        const least = PuckScene.speedFor(reach * rules.softest, rules);
        if (motion.speed >= least) {
            motion.scale = PuckScene.glide(motion.speed, rules) / reach;
            return;
        }
        // Шайба долго ждала ответа и потеряла ход. Пока она его добирает, часть пути уже пройдёт: нужна скорость на остаток
        let to = least;
        for (let i = 0; i < 3; i++) to = PuckScene.speedFor(Math.max(0.005, reach - ((motion.speed + to) / 2) * rules.boost) * rules.softest, rules);
        motion.ramp = { to, left: rules.boost };
        motion.scale = 0;
    }

    /** На сколько сервер самое большее может не докатить шайбу в этом раунде: drift.along сложности с таким домом, без неё наибольший из всех. */
    _driftBack() {
        const { drifts, rules } = this;
        if (!drifts?.length) return rules.driftBack;
        const zone = this.zoneMove ? this.zoneMove.to : this.zone;
        const own = zone ? drifts.find(level => Math.abs(level.r - zone.r) < 1e-6) : null;
        return own ? own.along : Math.max(...drifts.map(level => level.along));
    }

    /** Скорость до ответа сервера, на расстоянии at от старта: та, с которой шайба при обычном трении встанет ровно в своей точке. */
    _waitSpeed(motion, at) {
        const { rules } = this;
        const left = motion.aim - at;
        if (left <= 1e-6) return 0;
        let ahead = 0;
        for (const wall of motion.path.walls) if (wall.s > at) ahead += 1;
        return PuckScene.speedFor(left + ahead * rules.wallLoss, rules);
    }

    /** Разгон резинкой из оттянутого положения до точки старта, ускорение ровное. Вернёт время, оставшееся после разгона. */
    _unwind(dt, now) {
        const { motion, rules } = this;
        const { wind } = motion;
        const step = Math.min(dt, wind.time - wind.t);
        wind.t += step;
        const share = wind.time > 0 ? Math.min(1, wind.t / wind.time) : 1;
        wind.offset = -wind.back * (1 - share * share);
        if (share < 1 - 1e-9) return 0;
        motion.wind = null;
        motion.launched = motion.clock - (dt - step);
        // Ответ уже есть: придерживать ход незачем, шайба уходит со скоростью своего броска
        motion.speed = motion.pending ? motion.charged : this._waitSpeed(motion, 0);
        this._part('ice', 'event', 'launch', { x: rules.start.x, y: rules.start.y, dx: motion.dx, dy: motion.dy, speed: motion.speed, now });
        if (motion.pending) this._steer(motion.pending);
        return dt - step;
    }

    /** Шаг по пути на dt секунд. После ответа сервера закон трения решается точно, поэтому шайба встаёт в конце пути при любой частоте кадров. */
    _advance(dt, now) {
        const { motion, rules } = this;
        let left = dt;
        motion.clock += dt;
        if (motion.wind) left = this._unwind(left, now);
        for (let guard = 0; left > 1e-7 && !motion.done && !motion.waiting && guard < 64; guard++) {
            const { path, ramp } = motion;
            const wall = path.walls[motion.wall];
            const stop = wall ? wall.s : path.length;
            const gap = Math.max(0, stop - motion.s);
            const { speed } = motion;
            let arrive = speed;
            if (ramp) {
                // Скорость ровно идёт к нужной, трения в это время нет
                const span = Math.min(left, ramp.left);
                const after = speed + ((ramp.to - speed) * span) / ramp.left;
                const moved = ((speed + after) / 2) * span;
                const share = moved > gap ? gap / moved : 1;
                arrive = speed + (after - speed) * share;
                ramp.left -= span * share;
                left -= span * share;
                motion.speed = arrive;
                if (ramp.left <= 1e-6) {
                    motion.ramp = null;
                    motion.speed = ramp.to;
                    arrive = ramp.to;
                    const ahead = path.length - motion.s - moved * share + (path.walls.length - motion.wall) * rules.wallLoss;
                    motion.scale = PuckScene.glide(ramp.to, rules) / Math.max(1e-6, ahead);
                }
                if (share >= 1) {
                    motion.s += moved;
                    continue;
                }
            } else if (motion.scale === null) {
                // Ответа ещё нет: скорость задана местом на пути. Шаг короткий и считается по своей середине: ход не зависит от частоты кадров
                const span = Math.min(left, 0.008);
                const first = this._waitSpeed(motion, motion.s);
                let pace = this._waitSpeed(motion, Math.min(motion.aim, motion.s + (first * span) / 2));
                // Ответ задержался: шайба придерживает ход к месту, раньше которого сервер её вряд ли остановит, а дальше ползёт
                const late = motion.clock - left - motion.launched > rules.lateAfter;
                if (late) {
                    const floor = Math.max(PuckScene.speedFor(rules.holdBrake * (motion.hold - motion.s), rules), rules.crawl);
                    pace = Math.min(pace, Math.max(floor, PuckScene.slowed(Math.min(speed, first), span * rules.holdBrake, rules)));
                }
                arrive = pace;
                if (pace * span < gap) {
                    motion.s += pace * span;
                    motion.speed = late ? pace : this._waitSpeed(motion, motion.s);
                    left -= span;
                    continue;
                }
                left -= pace > 0 ? gap / pace : left;
            } else {
                const { scale } = motion;
                const own = PuckScene.glide(speed, rules);
                const halt = PuckScene.glideTime(speed, rules) / scale;
                const span = Math.min(left, halt);
                const slowed = PuckScene.slowed(speed, span * scale, rules);
                const moved = (own - PuckScene.glide(slowed, rules)) / scale;
                if (moved < gap) {
                    motion.s += moved;
                    motion.speed = slowed;
                    if (span >= halt) motion.done = true;
                    break;
                }
                arrive = PuckScene.speedFor(own - scale * gap, rules);
                left -= (PuckScene.glideTime(speed, rules) - PuckScene.glideTime(arrive, rules)) / scale;
            }
            motion.s = stop;
            if (!wall) {
                // Путь кончился. С ответом шайба встала в его точке, без ответа стоит в своей и ждёт его
                motion.speed = 0;
                motion.done = motion.scale !== null;
                motion.waiting = !motion.done;
                break;
            }
            motion.wall += 1;
            // Удар случился посреди кадра: точка пути у борта получает своё время, а не время конца кадра
            this._hitWall(wall, arrive, now - left * 1000);
        }
        if (motion.done) motion.s = motion.path.length;
    }

    _hitWall(wall, speed, now) {
        const { motion, rules } = this;
        const { radius } = rules;
        // Борт отнимает скорость как кусок пути. До ответа сервера и на наборе скорость задана иначе, там это уже учтено
        if (motion.scale !== null && !motion.ramp) {
            motion.speed = PuckScene.speedFor(PuckScene.glide(speed, rules) - motion.scale * rules.wallLoss, rules);
        }
        motion.parity = -motion.parity;
        motion.curl = -motion.curl;
        // Борт в самом конце пути: шайба встаёт у него, удара нет
        if (wall.s > motion.path.length - 1e-4) return;
        const point = PuckScene.pointAt(motion.path, wall.s, this.spot);
        const x = PuckScene.fold(point.x, radius);
        const y = PuckScene.fold(point.y, radius);
        this.track.push({ x, y, t: now });
        this._feel('wall');
        this._part('ice', 'event', 'wall', { x, y, vertical: wall.vertical, speed, now });
        if (this.lite) return;
        this._addFx({ kind: 'impact', ms: PUCK_SCENE_LOOK.impactMs, x, y, vertical: wall.vertical, force: PuckScene.clamp(speed / 2, 0.35, 1) });
    }

    _stepMotion(dt, now) {
        const { motion, puck, rules } = this;
        if (!motion || (this.state !== 'flying' && this.state !== 'gliding')) return false;
        if (!motion.done) this._advance(dt, now);
        if (motion.done) {
            this._land(now);
            return false;
        }
        if (motion.wind) {
            // Разгон: шайба ещё позади точки старта, на линии броска
            puck.x = rules.start.x + motion.dx * motion.wind.offset;
            puck.y = rules.start.y + motion.dy * motion.wind.offset;
            return true;
        }
        const point = PuckScene.pointAt(motion.path, motion.s, this.spot);
        puck.x = PuckScene.fold(point.x, rules.radius);
        puck.y = PuckScene.fold(point.y, rules.radius);
        puck.spin += (motion.curl - puck.spin) * Math.min(1, dt / PUCK_SCENE_LOOK.spinEase);
        puck.turn += puck.spin * (motion.speed / rules.radius) * PUCK_SCENE_LOOK.spin * dt;
        if (this.track.length < 900) this.track.push({ x: puck.x, y: puck.y, t: now });

        // Дом отзывается, пока шайба над ним: видно, что она в доме, ещё до остановки
        const { zone } = this;
        const inside = zone && Math.hypot(puck.x - zone.cx, puck.y - zone.cy) < zone.r ? 1 : 0;
        this.over += (inside - this.over) * Math.min(1, dt / 0.12);
        // Шайба стоит в своей точке и ждёт ответа: кадры ей не нужны, их разбудит play
        return !motion.waiting;
    }

    /** Шайба встала в точке сервера. */
    _land(now) {
        const { landing, puck } = this;
        this.motion = null;
        this.over = 0;
        puck.spin = 0;
        if (!landing) {
            this.state = 'rested';
            return;
        }
        puck.x = landing.rest.x;
        puck.y = landing.rest.y;
        this.track.push({ x: puck.x, y: puck.y, t: now });
        this.outcome = landing.win ? 'win' : 'lose';
        this.state = 'settling';
        this.baseDirty = true;
        this._part('ice', 'event', 'stop', { x: puck.x, y: puck.y, win: landing.win, now });
        this._part('house', 'event', landing.win ? 'hit' : 'miss', { x: puck.x, y: puck.y, now });
        try {
            landing.onRest?.();
        } catch (error) {
            console.error('[Puck] onRest:', error);
        }
        this._feel(this.outcome);
        if (!this._moves()) {
            this._settle();
            return;
        }
        const sparks = [];
        if (landing.win && !this.lite) {
            for (let i = 0; i < 8; i++) {
                sparks.push({ angle: ((i + Math.random() * 0.7) / 8) * Math.PI * 2, reach: 2.4 + Math.random() * 2.2, size: 0.3 + Math.random() * 0.24, delay: Math.random() * 0.16, turn: Math.random() * Math.PI });
            }
        }
        this._addFx({ kind: this.outcome, ms: landing.win ? PUCK_SCENE_LOOK.winMs : PUCK_SCENE_LOOK.loseMs, at: now, x: puck.x, y: puck.y, sparks, then: () => this._settle() });
    }

    /** Без движения или со скрытой вкладки: шайба сразу в точке сервера, итог сразу в конечном виде. */
    _landNow() {
        const { start } = this.rules;
        const now = performance.now();
        this.motion = null;
        this.fx = [];
        this.track.length = 0;
        this.track.push({ x: start.x, y: start.y, t: now });
        this._land(now);
        this._wake();
    }

    _settle() {
        const { landing } = this;
        this.state = 'rested';
        this.landing = null;
        landing?.resolve(true);
    }

    /** Показ броска прерван: тот, кто его ждёт, узнаёт об этом. */
    _drop(value) {
        const { landing } = this;
        this.landing = null;
        landing?.resolve(value);
    }

    _home() {
        const { puck, rules } = this;
        puck.x = rules.start.x;
        puck.y = rules.start.y;
        puck.turn = 0;
        puck.spin = 0;
    }

    /** Есть ли смысл в движении: сцена на экране и его не просили убрать. */
    _moves() {
        return this.mounted && Boolean(this.geo) && !this.still && !document.hidden;
    }

    /** Отклик под пальцем. Нет Telegram: остаётся вибрация браузера, и только на события броска. */
    _feel(kind) {
        const host = this.app;
        if (!host) return;
        const haptics = host._supportsHaptics?.() ? host.tg?.HapticFeedback : null;
        if (kind === 'tap' || kind === 'tick') haptics?.selectionChanged();
        else if (kind === 'limit') host.vibrate?.('rigid');
        else if (kind === 'throw') host.vibrate?.('medium');
        else if (kind === 'wall') host.vibrate?.('light');
        else if (kind === 'win' && haptics) haptics.notificationOccurred('success');
        else if (kind === 'lose' && haptics) haptics.notificationOccurred('error');
        else host.vibrate?.(kind === 'win' ? 'medium' : 'heavy');
    }

    // ===================================
    //  Кадры: только пока что-то движется
    // ===================================

    _addFx(fx) {
        this.fx.push({ at: performance.now(), ...fx });
    }

    _stepFx(now) {
        if (!this.fx.length) return false;
        const done = this.fx.filter(fx => now - fx.at >= fx.ms);
        if (done.length) {
            this.fx = this.fx.filter(fx => now - fx.at < fx.ms);
            done.forEach(fx => fx.then?.());
        }
        return this.fx.length > 0;
    }

    _wake() {
        if (this.raf || !this.mounted || !this.geo || document.hidden) return;
        this.raf = requestAnimationFrame(this._tick);
    }

    _frame(now) {
        this.raf = 0;
        if (!this.mounted || !this.geo) return;
        const dt = this.clock ? PuckScene.clamp(now - this.clock, 0, PUCK_SCENE_LOOK.longFrame) / 1000 : 0;
        this.clock = now;
        let active = this._stepZone(now);
        active = this._stepMotion(dt, now) || active;
        active = this._stepFx(now) || active;
        this.frameDt = dt;
        this._paint(now);
        if (active || this.partsBusy) this._wake();
        else this.clock = 0;
    }

    /** Вкладку скрыли: кадров нет, а тот, кто ждёт остановки шайбы, дождётся её сразу. */
    _onVisibility() {
        if (!document.hidden) {
            this._wake();
            return;
        }
        cancelAnimationFrame(this.raf);
        this.raf = 0;
        this.clock = 0;
        if (this.state === 'gliding') {
            this.fx = [];
            this._land(performance.now());
        } else if (this.state === 'settling') {
            this.fx = [];
            this._settle();
        }
        const move = this.zoneMove;
        if (move) {
            this.zone = move.to.alpha > 0 ? move.to : null;
            this.zoneMove = null;
            this.baseDirty = true;
        }
    }

    // ===================================
    //  Размеры и краски
    // ===================================

    _readTokens() {
        const css = getComputedStyle(document.documentElement);
        const rgb = (name, fallback) => {
            const hex = css.getPropertyValue(name).trim();
            return /^#[0-9a-f]{6}$/i.test(hex) ? [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16)) : fallback;
        };
        this.tokens = {
            win: rgb('--win', PUCK_SCENE_LOOK.win),
            loss: rgb('--loss', PUCK_SCENE_LOOK.loss),
            text: rgb('--text', PUCK_SCENE_LOOK.text),
        };
        this.tokens.ink = this.tokens.text;
        this.tokens.halo = PUCK_SCENE_LOOK.ink;
        this.tokens.spark = this.tokens.text;
    }

    /**
     * Светлый лёд или тёмный: от этого зависит, чем рисовать резинку, прицел и подсказку. Лёд рисует другой файл, поэтому сцена
     * не знает его цвет заранее, а смотрит на готовый нижний холст в нескольких местах.
     */
    _readTone(ctx) {
        this.toneStale = false;
        let light = 0;
        try {
            const { dpr } = this.geo;
            const spots = [[0.5, 0.86], [0.5, 0.55], [0.22, 0.3], [0.78, 0.3]];
            for (const [x, y] of spots) {
                const [r, g, b] = ctx.getImageData(Math.round(this._px(x) * dpr), Math.round(this._px(y) * dpr), 1, 1).data;
                light += (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 / spots.length;
            }
        } catch (error) {
            // Холст не читается: остаёмся на светлых линиях
        }
        // На светлом льду краски самого льда, если он их назвал: тёмная для линий и снежная для каймы вокруг них
        const tones = typeof PUCK_ICE_TONES !== 'undefined' ? PUCK_ICE_TONES : null;
        const triple = value => (Array.isArray(value) && value.length === 3 ? value : null);
        this.tokens.ink = light > 0.5 ? triple(tones?.ink) ?? PUCK_SCENE_LOOK.ink : this.tokens.text;
        this.tokens.halo = light > 0.5 ? triple(tones?.snow) ?? [255, 255, 255] : PUCK_SCENE_LOOK.ink;
        // Вторая краска искр выигрыша: на тёмном льду белая, на светлом густая зелёная, белая там не видна
        this.tokens.spark = light > 0.5 ? this.tokens.win.map(part => Math.round(part * 0.55)) : this.tokens.text;
    }

    _ink(name, alpha = 1) {
        const [r, g, b] = this.tokens[name];
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }

    /** Поле вписывается квадратом в контейнер. Меняется только с размером или плотностью: клавиатура и смена фазы его не трогают. */
    _fit() {
        const { root } = this;
        if (!this.mounted) return;
        const width = root.clientWidth;
        // Контейнер без своей высоты схлопнул бы сцену: тогда она сама держит квадрат по ширине
        if (this.selfSized || !root.clientHeight) {
            this.selfSized = true;
            root.style.height = `${width}px`;
        }
        const height = root.clientHeight;
        const side = Math.floor(Math.min(width, height));
        if (side < PUCK_SCENE_LOOK.minSide) return;
        const { density, densityLite, pixels } = PUCK_SCENE_LOOK;
        const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, this.lite ? densityLite : density, pixels / side));
        const left = Math.floor((width - side) / 2);
        const top = Math.floor((height - side) / 2);
        const resized = !this.geo || this.geo.side !== side || this.geo.dpr !== dpr;
        if (!resized && this.geo.left === left && this.geo.top === top) return;

        const rim = Math.round(PuckScene.clamp(side * 0.022, 5, 10));
        this.geo = { side, dpr, left, top, rim, ice: side - 2 * rim };
        [this.base, this.live].forEach((canvas) => {
            canvas.style.left = `${left}px`;
            canvas.style.top = `${top}px`;
            canvas.style.width = `${side}px`;
            canvas.style.height = `${side}px`;
            if (!resized) return;
            canvas.width = Math.round(side * dpr);
            canvas.height = Math.round(side * dpr);
        });
        if (!resized) return;
        this._buildSprites();
        this._fitParts();
        this.baseDirty = true;
        // Смена размера стирает холст: рисунок встаёт в тот же кадр, без пустого
        this.frameDt = 0;
        this._paint(performance.now());
        if (this.partsBusy) this._wake();
    }

    /** Точка поля в точках холста. */
    _px(value) {
        return this.geo.rim + value * this.geo.ice;
    }

    /**
     * Шайба готовыми картинками: тень с корпусом, знак на верхней грани и блик. Знак вертится, свет стоит на месте,
     * поэтому это три картинки, а не одна.
     */
    _buildSprites() {
        const { geo, rules } = this;
        const { faceLift, sideDrop } = PUCK_SCENE_LOOK;
        const r = rules.radius * geo.ice;
        const half = Math.ceil(r * 2);
        const image = (draw) => {
            const canvas = document.createElement('canvas');
            canvas.width = Math.ceil(half * 2 * geo.dpr);
            canvas.height = canvas.width;
            const ctx = canvas.getContext('2d');
            ctx.setTransform(geo.dpr, 0, 0, geo.dpr, half * geo.dpr, half * geo.dpr);
            draw(ctx);
            return canvas;
        };
        const disc = (ctx, y, radius) => {
            ctx.beginPath();
            ctx.arc(0, y, radius, 0, Math.PI * 2);
        };
        Object.values(this.sprites?.images ?? {}).forEach((canvas) => {
            canvas.width = 0;
            canvas.height = 0;
        });

        const under = image((ctx) => {
            // Тень на льду мягкая и смещена вниз: свет сверху. Синеватая: на светлом льду чёрная тень выглядит грязью
            const shade = ctx.createRadialGradient(0, r * 0.42, r * 0.3, 0, r * 0.42, r * 1.7);
            shade.addColorStop(0, 'rgba(6, 18, 40, 0.5)');
            shade.addColorStop(0.55, 'rgba(6, 18, 40, 0.22)');
            shade.addColorStop(1, 'rgba(6, 18, 40, 0)');
            ctx.fillStyle = shade;
            ctx.fillRect(-half, -half, half * 2, half * 2);

            // Бок чёрной резины: чуть светлее посередине, как у цилиндра
            const side = ctx.createLinearGradient(-r, 0, r, 0);
            side.addColorStop(0, '#050608');
            side.addColorStop(0.5, '#2a2d34');
            side.addColorStop(1, '#050608');
            disc(ctx, r * sideDrop, r);
            ctx.fillStyle = side;
            ctx.fill();

            // Верхняя грань: матовая резина, свет сверху слева
            const face = ctx.createRadialGradient(-r * 0.3, -r * 0.5, r * 0.1, -r * 0.1, -r * 0.2, r * 1.5);
            face.addColorStop(0, '#50545e');
            face.addColorStop(0.45, '#292b31');
            face.addColorStop(1, '#111216');
            disc(ctx, -r * faceLift, r * 0.97);
            ctx.fillStyle = face;
            ctx.fill();
            // Кромка ловит свет: по ней шайба читается и на тёмном фоне
            ctx.lineWidth = Math.max(1, r * 0.06);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
            ctx.stroke();

            // Кольцо на грани: тёмная канавка и светлая кромка под ней
            ctx.lineWidth = Math.max(0.75, r * 0.05);
            disc(ctx, -r * faceLift + r * 0.035, r * 0.7);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
            ctx.stroke();
            disc(ctx, -r * faceLift, r * 0.7);
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
            ctx.stroke();
        });

        const mark = image((ctx) => {
            PuckScene.spark(ctx, r * 0.46);
            ctx.fillStyle = '#f3f6fb';
            ctx.fill();
        });

        const gloss = image((ctx) => {
            ctx.save();
            disc(ctx, -r * faceLift, r * 0.93);
            ctx.clip();
            // Мягкий свет на верхней половине грани
            ctx.beginPath();
            ctx.ellipse(-r * 0.22, -r * 0.62, r * 0.82, r * 0.5, -0.35, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
            ctx.fill();
            ctx.restore();
            // Острый блик у кромки
            ctx.beginPath();
            ctx.arc(0, -r * faceLift, r * 0.83, Math.PI * 1.12, Math.PI * 1.42);
            ctx.lineWidth = Math.max(1, r * 0.1);
            ctx.lineCap = 'round';
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
            ctx.stroke();
        });

        this.sprites = { r, half, images: { under, mark, gloss } };
    }

    // ===================================
    //  Рисунок
    // ===================================

    _paint(now) {
        if (!this.geo) return;
        if (this.baseDirty) this._paintBase();
        this._paintLive(now);
    }

    /** Нижний холст: лёд, дом и то, что лежит на льду. Лёд и дом рисуют PuckIce и PuckHouse. */
    _paintBase() {
        const ctx = this.baseCtx;
        const { geo, rules, view } = this;
        const { side, dpr } = geo;
        const state = { outcome: this.outcome, track: this.track, start: rules.start };
        const zone = this._zoneView();
        this.baseDirty = false;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, side, side);

        ctx.save();
        this._part('ice', 'paint', ctx, view, state);
        ctx.restore();
        if (!this.ice) {
            // Льда нет: ровное светлое поле
            PuckScene.roundRect(ctx, 0, 0, side, side, PUCK_SCENE_LOOK.corner);
            ctx.fillStyle = PUCK_SCENE_LOOK.ice;
            ctx.fill();
        }
        if (this.toneStale) this._readTone(ctx);

        if (zone) {
            ctx.save();
            this._part('house', 'paint', ctx, view, zone, state);
            ctx.restore();
            if (!this.house) {
                // Рисунка дома нет: простой круг его размера
                ctx.beginPath();
                ctx.arc(zone.x, zone.y, zone.radius - 1, 0, Math.PI * 2);
                ctx.lineWidth = 2;
                ctx.strokeStyle = this._ink('win', zone.alpha * (0.6 + 0.4 * zone.solid));
                ctx.stroke();
            }
        }

        ctx.save();
        this._part('ice', 'paintOver', ctx, view, state);
        ctx.restore();
    }

    _paintLive(now) {
        const ctx = this.liveCtx;
        const { geo, puck, sprites, motion, view } = this;
        const { side, dpr } = geo;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, side, side);

        // Живое у дома и льда, под шайбой. Их своя анимация держит кадры, пока не кончится
        const zone = this._zoneView();
        const moving = Boolean(motion) && !motion.wind;
        let busy = false;
        if (zone) {
            ctx.save();
            busy = this._part('house', 'paintLive', ctx, view, zone, { now, dt: this.frameDt, over: this.over, outcome: this.outcome }) === true;
            ctx.restore();
        }
        ctx.save();
        busy = this._part('ice', 'paintLive', ctx, view, { now, dt: this.frameDt, moving, x: puck.x, y: puck.y, speed: moving ? motion.speed : 0, track: this.track }) === true || busy;
        ctx.restore();
        this.partsBusy = busy && !this.still;

        // Шайба: место, размер и прозрачность на этот кадр
        let x = puck.x;
        let y = puck.y;
        let scale = 1;
        let alpha = 1;
        let accent = null;
        let recoil = null;
        for (const fx of this.fx) {
            const share = PuckScene.clamp((now - fx.at) / fx.ms);
            if (fx.kind === 'impact') this._drawImpact(ctx, fx, share);
            else if (fx.kind === 'recoil') {
                recoil = { dx: fx.dx, dy: fx.dy, power: fx.power * (1 - PuckScene.ease(share)) };
                x = fx.x + (puck.x - fx.x) * PuckScene.ease(share);
                y = fx.y + (puck.y - fx.y) * PuckScene.ease(share);
            } else if (fx.kind === 'swap') {
                this._drawPuck(ctx, fx.x, fx.y, fx.turn, 1 - 0.14 * share, 1 - PuckScene.clamp(share * 2));
                alpha = PuckScene.ease(share);
                scale = 0.82 + 0.18 * PuckScene.ease(share);
            } else if (fx.kind === 'win' || fx.kind === 'lose') {
                accent = fx;
                const beat = Math.sin(Math.PI * PuckScene.clamp(share / 0.36));
                scale = fx.kind === 'win' ? 1 + 0.13 * beat : 1 - 0.07 * beat;
            }
        }

        // Рогатка. Шайба в резинке, пока стоит на старте, оттянута или разгоняется; улетела, и резинка пустая
        const open = this.state === 'ready' || this.state === 'aiming';
        const wind = motion?.wind;
        // Под пальцем прицел игрока, а пока шайбу не взяли, подсказка: тот же рисунок показывает жест сам
        const aim = open ? (this.aim?.shown ? this.aim : this._hintAim(now)) : null;
        if (aim) {
            const back = this._cock(aim.dx, aim.dy, aim.power);
            x -= aim.dx * back;
            y -= aim.dy * back;
        }
        const held = aim ?? recoil ?? (wind ? { dx: motion.dx, dy: motion.dy, power: wind.back > 0 ? (motion.power * -wind.offset) / wind.back : 0 } : null);
        if (held || !motion) {
            const cradled = held || this.state === 'idle' || open || this.state === 'flying';
            this._drawBand(ctx, cradled ? { x: this._px(x), y: this._px(y) } : null, held?.dx ?? 0, held?.dy ?? -1, held?.power ?? 0);
        } else {
            // Шайба ушла: резинка дрожит и успокаивается
            const since = motion.clock - motion.launched;
            const { twang } = PUCK_SCENE_LOOK;
            const bend = since < twang ? sprites.r * 0.5 * Math.exp(-since / (twang / 4)) * Math.cos((since / twang) * Math.PI * 7) : 0;
            this._drawBand(ctx, null, motion.dx, motion.dy, 0, bend);
        }
        if (aim) this._drawSling(ctx, aim, x, y);
        else if (open && !this.aim && !recoil) this._drawCue(ctx);

        this._drawPuck(ctx, x, y, puck.turn, scale, alpha);
        if (this.outcome) this._drawVerdict(ctx, x, y, scale, zone, accent ? PuckScene.clamp((now - accent.at) / 180) : 1);
        if (accent?.sparks.length) this._drawSparks(ctx, accent, PuckScene.clamp((now - accent.at) / accent.ms));
    }

    _drawPuck(ctx, x, y, turn, scale, alpha) {
        if (alpha <= 0) return;
        const { sprites, geo, motion } = this;
        const { dpr } = geo;
        const { under, mark, gloss } = sprites.images;
        const { half, r } = sprites;
        let px = this._px(x);
        let py = this._px(y);
        // В покое шайба стоит на сетке экрана, иначе её кромка мылится
        if (!motion) {
            px = Math.round(px * dpr) / dpr;
            py = Math.round(py * dpr) / dpr;
        }
        const size = half * 2 * scale;
        ctx.globalAlpha = alpha;
        ctx.drawImage(under, px - size / 2, py - size / 2, size, size);
        const cos = Math.cos(turn) * dpr * scale;
        const sin = Math.sin(turn) * dpr * scale;
        ctx.setTransform(cos, sin, -sin, cos, px * dpr, (py - r * PUCK_SCENE_LOOK.faceLift * scale) * dpr);
        ctx.drawImage(mark, -half, -half, half * 2, half * 2);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.drawImage(gloss, px - size / 2, py - size / 2, size, size);
        ctx.globalAlpha = 1;
    }

    _drawRing(ctx, x, y, radius, ink, alpha, width) {
        if (alpha <= 0) return;
        ctx.beginPath();
        ctx.arc(this._px(x), this._px(y), radius, 0, Math.PI * 2);
        ctx.lineWidth = width;
        ctx.strokeStyle = this._ink(ink, alpha);
        ctx.stroke();
    }

    /**
     * Итог на самой шайбе: её кромка в цвете исхода и точка в центре, по которой судят. Кромка дома, если она проходит под шайбой,
     * прочерчена поверх неё: видно, по какую сторону от кромки центр. За шайбу рисунок не выходит и дом не закрывает.
     */
    _drawVerdict(ctx, x, y, scale, zone, alpha) {
        if (alpha <= 0) return;
        const { r } = this.sprites;
        const lift = r * PUCK_SCENE_LOOK.faceLift * scale;
        const px = this._px(x);
        const py = this._px(y) - lift;
        const face = r * 0.97 * scale;
        const tone = this.outcome === 'win' ? 'win' : 'loss';
        const full = Math.PI * 2;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(px, py, face - 1, 0, full);
        ctx.lineWidth = 2;
        ctx.strokeStyle = this._ink(tone, 0.95);
        ctx.stroke();

        // Кромка дома на верхней грани шайбы: сдвинута вместе с гранью, чтобы точка центра лежала от неё ровно там, где центр шайбы лежит от дома
        if (zone && Math.abs(Math.hypot(zone.x - px, zone.y - lift - py) - zone.radius) < face) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(px, py, face - 2.5, 0, full);
            ctx.clip();
            ctx.beginPath();
            ctx.arc(zone.x, zone.y - lift, zone.radius, 0, full);
            ctx.lineWidth = 3.5;
            ctx.strokeStyle = 'rgba(8, 12, 20, 0.7)';
            ctx.stroke();
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
            ctx.stroke();
            ctx.restore();
        }

        const dot = Math.max(2.2, r * 0.17) * scale;
        ctx.beginPath();
        ctx.arc(px, py, dot + 1.2, 0, full);
        ctx.fillStyle = 'rgba(8, 12, 20, 0.85)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px, py, dot, 0, full);
        ctx.fillStyle = this._ink(tone, 1);
        ctx.fill();
        ctx.globalAlpha = 1;
    }

    /** Удар о борт: короткая светлая черта вдоль него. */
    _drawImpact(ctx, fx, share) {
        const { geo, sprites } = this;
        const reach = sprites.r * (1.4 + 1.6 * PuckScene.ease(share));
        const edge = value => (value < 0.5 ? geo.rim + 1 : geo.rim + geo.ice - 1);
        ctx.beginPath();
        if (fx.vertical) {
            ctx.moveTo(edge(fx.x), this._px(fx.y) - reach);
            ctx.lineTo(edge(fx.x), this._px(fx.y) + reach);
        } else {
            ctx.moveTo(this._px(fx.x) - reach, edge(fx.y));
            ctx.lineTo(this._px(fx.x) + reach, edge(fx.y));
        }
        ctx.lineCap = 'round';
        ctx.lineWidth = 3;
        ctx.strokeStyle = this._ink('ink', 0.85 * fx.force * (1 - share));
        ctx.stroke();
    }

    /**
     * Рогатка: два столбика по сторонам от точки старта и резинка между ними. at: центр шайбы в точках холста, пока она лежит
     * в резинке. Резинка идёт к шайбе по касательным и огибает её с той стороны, что дальше от цели, (dx, dy) направление броска.
     * Чем сильнее натянута, тем тоньше. Без at резинка пустая: прямая или с прогибом bend точек вдоль (dx, dy), когда дрожит.
     */
    _drawBand(ctx, at, dx, dy, stretch, bend = 0) {
        const { start } = this.rules;
        const { r } = this.sprites;
        const { fork, post, band, sideDrop } = PUCK_SCENE_LOOK;
        const x = this._px(start.x);
        const y = this._px(start.y);
        const reach = r * fork;
        const full = Math.PI * 2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = band * (1 - 0.45 * stretch);
        ctx.strokeStyle = this._ink('ink', 0.85);
        ctx.beginPath();
        ctx.moveTo(x - reach, y);
        if (at) {
            // Корпус шайбы виден ниже её верхней грани: резинка лежит на корпусе
            const wrap = r * (1 + sideDrop / 2) + band * 0.5;
            const centre = at.y + (r * sideDrop) / 2;
            const touch = (postX) => {
                const far = Math.hypot(postX - at.x, y - centre);
                if (far <= wrap * 1.02) return Math.atan2(-dy, -dx);
                const base = Math.atan2(y - centre, postX - at.x);
                const open = Math.acos(wrap / far);
                const behind = angle => Math.cos(angle) * dx + Math.sin(angle) * dy;
                return behind(base + open) <= behind(base - open) ? base + open : base - open;
            };
            const from = touch(x - reach);
            const to = touch(x + reach);
            const middle = from + ((((to - from) % full) + full) % full) / 2;
            const clockwise = Math.cos(middle) * dx + Math.sin(middle) * dy <= 0;
            ctx.lineTo(at.x + Math.cos(from) * wrap, centre + Math.sin(from) * wrap);
            ctx.arc(at.x, centre, wrap, from, to, !clockwise);
            ctx.lineTo(x + reach, y);
        } else {
            ctx.quadraticCurveTo(x + dx * bend * 2, y + dy * bend * 2, x + reach, y);
        }
        ctx.stroke();
        ctx.fillStyle = this._ink('ink', 1);
        for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.arc(x + side * reach, y, post, 0, full);
            ctx.fill();
        }
    }

    /**
     * Прицел натянутой рогатки: указатель направления перед точкой старта и точки по ходу броска, шайба в точке поля (x, y).
     * Точки гаснут раньше, чем шайба остановится: где она встанет, решает сервер, и обещать это место нельзя. Чем сильнее оттяжка,
     * тем они длиннее. У подсказки aim.demo: тот же рисунок тише и с кольцом пальца на шайбе.
     */
    _drawSling(ctx, aim, x, y) {
        const { rules, sprites, geo } = this;
        const { start, radius } = rules;
        const { r } = sprites;
        const weak = aim.power < PUCK_SCENE_THROW.min;
        const tone = aim.demo ? 0.6 * aim.ghost : 1;
        const lit = tone * (weak && !aim.demo ? 0.4 : 1);
        const startX = this._px(start.x);
        const startY = this._px(start.y);
        const { fork, post } = PUCK_SCENE_LOOK;
        // Бросок вдоль линии столбиков: указатель встаёт за столбиком, а не на нём
        const beside = PuckScene.clamp((post + 8 - r * fork * Math.abs(aim.dy)) / 6);
        const ring = r + 7 + (r * (fork - 1) + post - 3) * beside;

        // Указатель перед точкой старта: куда полетит шайба. Светлая кайма держит его и точки видимыми на цветном доме
        const nose = 4 + 3 * aim.power;
        const tipX = startX + aim.dx * (ring + nose);
        const tipY = startY + aim.dy * (ring + nose);
        const baseX = startX + aim.dx * ring;
        const baseY = startY + aim.dy * ring;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(baseX - aim.dy * nose * 0.8, baseY + aim.dx * nose * 0.8);
        ctx.lineTo(baseX + aim.dy * nose * 0.8, baseY - aim.dx * nose * 0.8);
        ctx.closePath();
        ctx.lineJoin = 'round';
        ctx.lineWidth = 2;
        ctx.strokeStyle = this._ink('halo', 0.5 * lit);
        ctx.stroke();
        ctx.fillStyle = this._ink('ink', 0.9 * lit);
        ctx.fill();

        // Точки по ходу шайбы с отражением от бортов: длиннее на сильном броске
        const { previewShare, previewBase } = PUCK_SCENE_THROW;
        const from = (ring + nose + 2) / geo.ice;
        const travel = aim.power * rules.throwDistance * previewShare + previewBase;
        const gap = Math.max(9, r * 0.7) / geo.ice;
        const size = Math.max(1.7, r * 0.14);
        const halo = this._ink('halo', 0.55);
        const ink = this._ink('ink', 1);
        for (let s = from + gap; s <= travel + from; s += gap) {
            const share = (s - from) / travel;
            const dotX = this._px(PuckScene.fold(start.x + aim.dx * s, radius));
            const dotY = this._px(PuckScene.fold(start.y + aim.dy * s, radius));
            const dot = size * (1 - 0.45 * share);
            ctx.globalAlpha = 0.9 * lit * (1 - share) ** 0.7;
            ctx.beginPath();
            ctx.arc(dotX, dotY, dot + 1, 0, Math.PI * 2);
            ctx.fillStyle = halo;
            ctx.fill();
            ctx.beginPath();
            ctx.arc(dotX, dotY, dot, 0, Math.PI * 2);
            ctx.fillStyle = ink;
            ctx.fill();
        }
        ctx.globalAlpha = 1;

        // Подсказка: кольцо пальца на шайбе
        if (aim.demo) this._drawRing(ctx, x, y, r * 1.55, 'ink', 0.55 * aim.ghost, 2);
    }

    /** Прицел подсказки на этот кадр: шайба оттягивается вниз, держится и возвращается. null: показ кончился или между повторами пауза. */
    _hintAim(now) {
        const hint = this.fx.find(fx => fx.kind === 'hint');
        if (!hint) return null;
        const { hintMs, hintPower } = PUCK_SCENE_THROW;
        const share = (Math.max(0, now - hint.at) / hintMs) % 1;
        const smooth = value => value * value * (3 - 2 * value);
        if (share < 0.1) return { dx: 0, dy: -1, power: 0, ghost: share / 0.1, demo: true };
        if (share < 0.5) return { dx: 0, dy: -1, power: hintPower * smooth((share - 0.1) / 0.4), ghost: 1, demo: true };
        if (share < 0.68) return { dx: 0, dy: -1, power: hintPower, ghost: 1, demo: true };
        if (share < 0.78) return { dx: 0, dy: -1, power: hintPower * (1 - PuckScene.ease((share - 0.68) / 0.1)), ghost: 1 - (share - 0.68) / 0.1, demo: true };
        return null;
    }

    /** Знак в покое: галочка под шайбой показывает, куда её тянуть. */
    _drawCue(ctx) {
        const { start } = this.rules;
        const { r } = this.sprites;
        const { sideDrop, band } = PUCK_SCENE_LOOK;
        const x = this._px(start.x);
        const y = this._px(start.y) + r * (1 + sideDrop) + band + 3.5;
        const wide = Math.max(5, r * 0.42);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x - wide, y);
        ctx.lineTo(x, y + wide * 0.55);
        ctx.lineTo(x + wide, y);
        ctx.strokeStyle = this._ink('ink', 0.6);
        ctx.stroke();
    }

    /** Искры выигрыша разлетаются от шайбы и гаснут. Промах отмечен тише: шайба чуть проседает, на ней красная кромка и точка, дом бледнеет сам. */
    _drawSparks(ctx, fx, share) {
        const { sprites, geo } = this;
        const { dpr } = geo;
        const { r } = sprites;
        fx.sparks.forEach((spark, i) => {
            const run = PuckScene.clamp((share - spark.delay) / (0.82 - spark.delay));
            if (run <= 0 || run >= 1) return;
            const reach = r * (1.2 + spark.reach * PuckScene.ease(run));
            const x = this._px(fx.x) + Math.cos(spark.angle) * reach;
            const y = this._px(fx.y) + Math.sin(spark.angle) * reach;
            const turn = spark.turn + run * 1.6;
            const grow = dpr * (0.5 + 0.5 * Math.sin(Math.PI * Math.min(1, run * 1.6)));
            ctx.setTransform(Math.cos(turn) * grow, Math.sin(turn) * grow, -Math.sin(turn) * grow, Math.cos(turn) * grow, x * dpr, y * dpr);
            PuckScene.spark(ctx, r * spark.size);
            ctx.fillStyle = this._ink(i % 2 ? 'win' : 'spark', 1 - run * run);
            ctx.fill();
        });
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
}
