/**
 * Лифт Башни на холсте: кабина и трос, свет шахты, стрелка прибора, свет этажей, карнизы, латунь и эмаль на кнопках и табличках, искры и блики.
 * Размеры, времена и кривые из tower.css и tower.js. Стекло шахты, рельсы, прибор и огоньки на поясах лежат в готовом фасаде, вывеска и маяк это куски facade-sign и facade-beacon из TowerSceneArt.
 * Бронза кнопок и табличек лежит и в фасаде, и здесь: в DOM она над светом этажа и над тросом, а фасад под ними.
 */

const TOWER_SCENE_LIFT = {
    // _moveLift, _dropLift
    openMs: 420,
    cabinH: 28,
    ease: [0.45, 0.05, 0.15, 1],
    fallEase: [0.5, 0, 0.9, 0.5],
    // --dur, --dur-slow, --tower-t-next, --tower-t-hit, --ease
    dur: 200,
    durSlow: 320,
    next: 200,
    hit: 320,
    ui: [0.22, 1, 0.36, 1],
    sheenMs: 520,
    sheenWave: 44,
    // Запас листа вокруг тела кабины: тень 0 6px 10px
    cabinPad: { side: 12, top: 12, bottom: 18 },
    // До 99 то, что в DOM лежит под темнотой фасада. Кабина и карнизы в партии идут поверх окон 200–299, в финале кабина уходит под окна и темноту
    z: {
        sign: 2,
        beacon: 3,
        light: 10,
        pill: 12,
        pillTop: 14,
        rail: 21,
        cable: 22,
        needle: 24,
        plate: 26,
        plateTop: 28,
        sheen: 29,
        caps: 30,
        summit: 31,
        cabinFinale: 90,
        cornice: 320,
        cabinPlay: 330,
    },
};

// Слои снизу вверх: [угол, стопы]. ring: контур 0 0 0 1px, insets: inset 0 y blur
const TOWER_SCENE_LIFT_METAL = {
    bronze: {
        ring: '#0b0703',
        layers: [
            [104, [[0, '#211b10'], [0.14, '#483c27'], [0.22, '#594d33'], [0.32, '#41361f'], [0.62, '#2b2417'], [0.84, '#3b3220'], [1, '#1c160c']]],
            [180, [[0, 'rgba(255, 240, 205, 0.14)'], [0.38, 'rgba(255, 240, 205, 0)'], [0.62, 'rgba(0, 0, 0, 0)'], [1, 'rgba(0, 0, 0, 0.32)']]],
        ],
        insets: [{ y: 1, color: 'rgba(255, 228, 170, 0.2)' }, { y: -1, color: 'rgba(0, 0, 0, 0.35)' }],
    },
    bronzeMid: {
        ring: '#0b0703',
        layers: [
            [104, [[0, '#2a2112'], [0.14, '#4e3f24'], [0.22, '#5c4b2e'], [0.32, '#4e3f22'], [0.62, '#362b18'], [0.84, '#473a20'], [1, '#241b0d']]],
            [180, [[0, 'rgba(255, 240, 205, 0.14)'], [0.38, 'rgba(255, 240, 205, 0)'], [0.62, 'rgba(0, 0, 0, 0)'], [1, 'rgba(0, 0, 0, 0.32)']]],
        ],
        insets: [{ y: 1, color: 'rgba(255, 228, 170, 0.2)' }, { y: -1, color: 'rgba(0, 0, 0, 0.35)' }],
    },
    bronzeHigh: {
        ring: '#0b0703',
        layers: [
            [104, [[0, '#322612'], [0.14, '#594422'], [0.22, '#614d2b'], [0.32, '#5c4720'], [0.62, '#443416'], [0.84, '#55431e'], [1, '#2c200c']]],
            [180, [[0, 'rgba(255, 240, 205, 0.12)'], [0.38, 'rgba(255, 240, 205, 0)'], [0.62, 'rgba(0, 0, 0, 0)'], [1, 'rgba(0, 0, 0, 0.32)']]],
        ],
        insets: [{ y: 1, color: 'rgba(255, 228, 170, 0.2)' }, { y: -1, color: 'rgba(0, 0, 0, 0.35)' }],
    },
    red: {
        ring: '#0b0703',
        layers: [
            [104, [[0, '#4a0f12'], [0.14, '#9a282c'], [0.22, '#b53c42'], [0.34, '#8e2226'], [0.62, '#6b1619'], [0.84, '#8a2226'], [1, '#3e0c0e']]],
        ],
        insets: [{ y: 1, color: 'rgba(255, 190, 180, 0.4)' }, { y: -1, color: 'rgba(0, 0, 0, 0.4)' }],
    },
    // Контур у латуни свой: путь шахты горит над контуром из фасада, а в DOM контур таблички лежит над ним
    brass: {
        ring: '#0b0703',
        layers: [
            [104, [[0, '#7d5518'], [0.12, '#d8a650'], [0.23, '#f7dc9a'], [0.4, '#cf9e49'], [0.6, '#b88a3a'], [0.8, '#dcb262'], [1, '#8a6120']]],
            [180, [[0, 'rgba(255, 255, 255, 0.34)'], [0.42, 'rgba(255, 255, 255, 0)'], [0.6, 'rgba(70, 40, 0, 0)'], [1, 'rgba(70, 40, 0, 0.16)']]],
        ],
        insets: [{ y: 1, color: 'rgba(255, 248, 222, 0.75)' }, { y: -1, color: 'rgba(84, 52, 8, 0.55)' }],
    },
    hot: {
        ring: '#0b0703',
        layers: [
            [104, [[0, '#94691f'], [0.1, '#f0c672'], [0.24, '#fff6d6'], [0.44, '#f0c876'], [0.62, '#dca94e'], [0.82, '#fbe3a2'], [1, '#a87a2b']]],
            [180, [[0, 'rgba(255, 255, 255, 0.5)'], [0.44, 'rgba(255, 255, 255, 0)'], [0.62, 'rgba(90, 50, 0, 0)'], [1, 'rgba(90, 50, 0, 0.26)']]],
        ],
        insets: [{ y: 1, color: 'rgba(255, 248, 222, 0.75)' }, { y: -1, color: 'rgba(84, 52, 8, 0.55)' }],
    },
    cabin: {
        ring: '#0b0703',
        layers: [
            [94, [[0, '#5f3f12'], [0.07, '#d9a850'], [0.15, '#fff1c4'], [0.32, '#cf9c46'], [0.52, '#8a5f20'], [0.72, '#dcb262'], [0.86, '#fff0c2'], [1, '#6e4a16']]],
            [180, [[0, 'rgba(255, 250, 225, 0.8)'], [0.16, 'rgba(255, 250, 225, 0)'], [0.78, 'rgba(60, 30, 0, 0)'], [1, 'rgba(60, 30, 0, 0.5)']]],
        ],
        insets: [],
    },
    glassDark: {
        ring: '#3d2607',
        layers: [[180, [[0, '#2d2315'], [1, '#1b150c']]]],
        insets: [{ y: 1, blur: 1, color: 'rgba(0, 0, 0, 0.6)' }],
    },
    glassGreen: {
        ring: '#3d2607',
        layers: [[180, [[0, '#9ff4c6'], [0.58, '#4cc38a'], [1, '#2c9a68']]]],
        insets: [{ y: 1, blur: 1, color: 'rgba(0, 0, 0, 0.6)' }],
    },
    glassLit: {
        ring: null,
        layers: [
            [180, [[0, '#fff8dc'], [0.46, '#ffe59c'], [1, '#f7c25f']]],
            [112, [[0, 'rgba(255, 255, 255, 0.62)'], [0.13, 'rgba(255, 255, 255, 0.62)'], [0.135, 'rgba(255, 255, 255, 0)'], [1, 'rgba(255, 255, 255, 0)']]],
        ],
        insets: [{ y: 1, blur: 1, color: 'rgba(92, 52, 4, 0.5)' }, { y: -1, color: 'rgba(255, 250, 220, 0.65)' }],
    },
};

/** Значение кривой cubic-bezier в момент time от 0 до 1. Считается как _curve в tower.js. */
function towerLiftCurve([x1, y1, x2, y2], time) {
    const point = (a, b, t) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * b + t ** 3;
    const rate = (a, b, t) => 3 * (1 - t) ** 2 * a + 6 * (1 - t) * t * (b - a) + 3 * t ** 2 * (1 - b);
    let t = time;
    for (let step = 0; step < 5; step++) {
        t = Math.max(0, Math.min(1, t - (point(x1, x2, t) - time) / Math.max(rate(x1, x2, t), 0.05)));
    }
    return point(y1, y2, t);
}

/** Округление: число вроде 4e-17 в тексте кривой разбирается как два числа. */
function towerLiftBezier(points) {
    return `cubic-bezier(${points.map(value => +value.toFixed(4)).join(', ')})`;
}

/** linear-gradient с углом CSS на прямоугольнике box. */
function towerLiftLinear(ctx, box, deg, stops) {
    const turn = deg * Math.PI / 180;
    const dx = Math.sin(turn);
    const dy = -Math.cos(turn);
    const half = (Math.abs(box.w * dx) + Math.abs(box.h * dy)) / 2;
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    const gradient = ctx.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half);
    stops.forEach(([at, color]) => gradient.addColorStop(at, color));
    return gradient;
}

/** grow: spread из box-shadow, радиус растёт вместе с ним. */
function towerLiftRound(ctx, box, radius, grow = 0) {
    ctx.beginPath();
    ctx.roundRect(box.x - grow, box.y - grow, box.w + grow * 2, box.h + grow * 2, Math.max(0, radius + grow));
}

function towerLiftInset(ctx, box, radius, { y = 0, blur = 0, color }, scale) {
    ctx.save();
    towerLiftRound(ctx, box, radius);
    ctx.clip();
    // С размытием нужна только тень рамки, поэтому сама рамка вынесена за лист
    const far = blur ? 4000 : 0;
    if (blur) {
        ctx.shadowColor = color;
        ctx.shadowBlur = blur * scale;
        ctx.shadowOffsetX = far * scale;
    }
    ctx.beginPath();
    ctx.rect(box.x - 8 - far, box.y - 8, box.w + 16, box.h + 16);
    ctx.roundRect(box.x - far, box.y + y, box.w, box.h, radius);
    ctx.fillStyle = blur ? '#000' : color;
    ctx.fill('evenodd');
    ctx.restore();
}

function towerLiftMetal(ctx, box, radius, { ring, layers, insets }, scale) {
    if (ring) {
        towerLiftRound(ctx, box, radius, 1);
        ctx.fillStyle = ring;
        ctx.fill();
    }
    towerLiftRound(ctx, box, radius);
    layers.forEach(([deg, stops]) => {
        ctx.fillStyle = towerLiftLinear(ctx, box, deg, stops);
        ctx.fill();
    });
    insets.forEach(inset => towerLiftInset(ctx, box, radius, inset, scale));
}

/** Тело кабины с тенями, заклёпками и тёмным стеклом. Свет кабины отдельно: он меняется с этажом. */
function towerLiftCabin(ctx, box, inset, scale) {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 10 * scale;
    ctx.shadowOffsetY = 6 * scale;
    towerLiftRound(ctx, box, 6);
    ctx.fillStyle = '#000';
    ctx.fill();
    ctx.restore();

    towerLiftRound(ctx, { ...box, y: box.y + 3 }, 6, -1);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.fill();

    towerLiftMetal(ctx, box, 6, TOWER_SCENE_LIFT_METAL.cabin, scale);

    [[1, 1], [box.w - 4, 1], [1, box.h - 4], [box.w - 4, box.h - 4]].forEach(([x, y]) => {
        const cx = box.x + x + 1.5;
        const cy = box.y + y + 1.5;
        const rivet = ctx.createRadialGradient(cx, cy, 0, cx, cy, 1.3);
        rivet.addColorStop(0, '#fff6d6');
        rivet.addColorStop(0.7 / 1.3, '#fff6d6');
        rivet.addColorStop(1.1 / 1.3, '#4a300a');
        rivet.addColorStop(1, 'rgba(74, 48, 10, 0)');
        ctx.fillStyle = rivet;
        ctx.beginPath();
        ctx.arc(cx, cy, 1.3, 0, Math.PI * 2);
        ctx.fill();
    });

    towerLiftMetal(ctx, {
        x: box.x + inset,
        y: box.y + inset,
        w: box.w - inset * 2,
        h: box.h - inset * 2,
    }, 3, TOWER_SCENE_LIFT_METAL.glassDark, scale);
}

/**
 * .tower-lift-light с горящими направляющими на всю высоту шахты, виден снизу до кабины. Линии этажей в DOM лежат над светом, а в фасаде под ним:
 * source-atop оставляет прозрачность света и темнит его цвет так, что над линией из фасада выходит то же, что в DOM.
 */
function towerLiftRail(ctx, w, h, lines) {
    const lit = [[0, '#8a5f1e'], [0.45, '#ffeab3'], [1, '#b4802f']];
    ctx.fillStyle = towerLiftLinear(ctx, { x: 0, y: 0, w, h }, 90, [[0, 'rgba(255, 186, 84, 0.26)'], [0.5, 'rgba(255, 214, 140, 0.1)'], [1, 'rgba(255, 186, 84, 0.26)']]);
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = towerLiftLinear(ctx, { x: 1, y: 0, w: 2, h }, 90, lit);
    ctx.fillRect(1, 0, 2, h);
    ctx.fillStyle = towerLiftLinear(ctx, { x: w - 3, y: 0, w: 2, h }, 270, lit);
    ctx.fillRect(w - 3, 0, 2, h);
    ctx.globalCompositeOperation = 'source-atop';
    lines.forEach((y) => {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.fillRect(0, y, w, 1);
        ctx.fillStyle = 'rgba(242, 239, 233, 0.025)';
        ctx.fillRect(0, y + 1, w, 1);
    });
}

function towerLiftNeedle(ctx, h) {
    ctx.beginPath();
    ctx.roundRect(0.5, 0.25, 3, h + 1, [1.5, 1.5, 0.5, 0.5]);
    ctx.fillStyle = '#0b0703';
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(1, 0.75, 2, h, [1, 1, 0, 0]);
    ctx.fillStyle = towerLiftLinear(ctx, { x: 1, y: 0.75, w: 2, h }, 180, [[0, '#fff6d6'], [1, '#eab65a']]);
    ctx.fill();
}

/** Куски рядами, от высоких к низким. Пишет в cell место px, py и возвращает размер листа. */
function towerLiftPack(cells, pad) {
    const sizeOf = cell => [Math.ceil(cell.w * cell.scale), Math.ceil(cell.h * cell.scale)];
    const limit = Math.max(2048, ...cells.map(cell => sizeOf(cell)[0] + pad * 2));
    const tallFirst = [...cells].sort((a, b) => sizeOf(b)[1] - sizeOf(a)[1]);
    let x = pad;
    let y = pad;
    let row = 0;
    let width = 0;
    tallFirst.forEach((cell) => {
        const [w, h] = sizeOf(cell);
        if (x + w + pad > limit) {
            x = pad;
            y += row + pad * 2;
            row = 0;
        }
        cell.px = x;
        cell.py = y;
        x += w + pad * 2;
        row = Math.max(row, h);
        width = Math.max(width, x - pad);
    });
    return { width, height: y + row + pad };
}

class TowerSceneLift {
    static ART = [
        { name: 'shkala-crown', url: '/static/assets/tower/shkala-crown.svg', w: 30, h: 8.5 },
        // Большая искра доходит до 18 px и вспыхивает в 1,4 раза, мелкая из такой клетки шла бы лесенкой
        { name: 'shkala-spark', url: '/static/assets/tower/shkala-spark.svg', w: 26, h: 26 },
        { name: 'shkala-spark-small', url: '/static/assets/tower/shkala-spark.svg', w: 12, h: 12 },
    ];

    /** opts: { calm, density, onPlateCover(row, covered) }. Текст таблички лежит над холстом и сам под кабину не уйдёт, onPlateCover говорит, когда его прятать. */
    constructor(scene, map, opts = {}) {
        this.scene = scene;
        this.map = map;
        this.opts = opts;
        this.density = opts.density || window.devicePixelRatio || 1;
        this.mode = 'idle';     // idle, play, won, lost: классы .is-idle, .is-won, .is-lost на сетке
        this.top = 0;           // --tower-top: сколько этажей пройдено
        this.row = 0;           // этаж, на котором стоит кабина
        this.y = 0;             // куда кабина поставлена, CSS px от угла секции
        this.angle = -72;       // куда смотрит стрелка прибора
        this.motion = null;     // как кабина туда едет
        this.run = [];          // идущие движения кабины, троса, света и стрелки
        this.twinkles = [];
        this.jump = false;      // всё встаёт сразу: сборка спрайтов
        this.cabinZ = null;
        this.partsKey = null;
        this.sheets = new Set();
        this.sprites = new Set();
        this.layers = new Set();
        this.floors = [];
        this.cabin = null;
        this.covered = new Set();
        this.coverTimers = [];
        // Прозрачность этих двух ведёт финал
        this.sign = null;
        this.beacon = null;
    }

    build() {
        this._createAll();
    }

    /** Новая партия. closing лифту не важен: свет гаснет теми же переходами. */
    reset() {
        this._cancel(this.twinkles);
        this.mode = 'idle';
        this.top = 0;
        this.floors.forEach((floor) => {
            floor.active = false;
            floor.completed = false;
            floor.reached = false;
            floor.struck = false;
        });
        this._paintAll();
        this._settle(0);
    }

    destroy() {
        this._teardown();
        this._applyCovers([]);
    }

    /** Листы под другую раскладку заранее: при смене настройки и партии они уже готовы. Спрайты не трогает. */
    prepare(map) {
        const { map: current, lightSheet, railSheet } = this;
        this.map = map;
        this._layoutSheets();
        this.map = current;
        this.lightSheet = lightSheet;
        this.railSheet = railSheet;
    }

    /** Карта новая целиком: всё переставляется, идущие движения продолжаются. Куски под новую высоту этажа рисуются один раз и остаются готовыми. */
    relayout(map) {
        const sameRows = map.rows.size === this.floors.length;
        this.map = map;
        if (!sameRows) {
            this._teardown();
            this._createAll();
            return;
        }
        this._useSheets();
        const y = this._cabinY(this.row);
        if (this.motion) {
            const shift = y - this.motion.to;
            this.motion.from += shift;
            this.motion.to += shift;
        }
        this.y = y;
        this._placeAll();
        this.scene.invalidate();
    }

    /**
     * Кабина едет на этаж floor. plan как в _placeLift: still и motion от _planLift, его from и to от верха сетки: цифры едут в DOM тем же планом, здесь те же время, задержка и кривая.
     * Вернёт { duration, easing, ease, delay, from, to, covers }: from и to верх кабины от угла секции, covers [{ row, from, to }] когда кабина закрывает табличку, мс от вызова, to бывает Infinity.
     */
    moveTo(floor, plan = {}) {
        if (!this.map.rows.has(floor)) return null;
        const { openMs, ease } = TOWER_SCENE_LIFT;
        const y = this._cabinY(floor);
        const source = plan.motion;
        if (plan.still || !source || this._calm()) {
            // Как .is-lift-still в DOM: обычный ход встаёт сразу вместе с цифрой, а падение в финале доигрывает, у него нет motion
            if (floor !== this.row || y !== this.y || this.motion) this._settle(floor);
            return this._report(y, y, ease, 0, 0);
        }

        const now = performance.now();
        if (this.motion?.source === source) {
            const running = now < this.motion.start + openMs;
            return running ? this._report(this.motion.from, y, source.ease, Math.max(0, this.motion.start - now), openMs) : this._report(y, y, source.ease, 0, 0);
        }

        const motion = {
            source,
            start: source.start,
            from: this.map.lift.top + source.from,
            to: y,
            ease: source.ease,
            angleFrom: this._needleNow(now),
            angleTo: this._angleOf(floor),
        };
        this._cancel(this.run);
        this.motion = motion;
        this.row = floor;
        this.y = y;
        this.angle = motion.angleTo;
        this._placeCabin();
        this._placeRun();
        this._runCabin(motion, now);
        this.scene.invalidate();
        const report = this._report(motion.from, y, motion.ease, Math.max(0, motion.start - now), openMs);
        this._applyCovers(report.covers);
        return report;
    }

    /**
     * Неверное окно: трос рвётся, кабина падает с ускорением вместе с темнотой на пути и подпрыгивает на дне шахты.
     * plan как у lift.animate в _dropLift: { from, delay, duration }, from от верха сетки. Вернёт то же, что moveTo, duration там само падение.
     */
    drop(plan) {
        const { fallEase } = TOWER_SCENE_LIFT;
        const from = this.map.lift.top + plan.from;
        this._enterLost(from);
        const to = this.y;
        // Первый отрезок ключей это само падение: число летит вниз вместе с кабиной
        const report = this._report(from, to, fallEase, plan.delay, plan.duration * 0.72);
        this._applyCovers(report.covers);
        if (this._calm()) return report;
        this._cabinGroup().forEach((sprite) => {
            this.run.push(this.scene.animate(sprite, [
                { shiftY: from - to, easing: towerLiftBezier(fallEase) },
                { shiftY: 0, offset: 0.72, easing: 'ease-out' },
                { shiftY: -7, offset: 0.86, easing: 'ease-in' },
                { shiftY: 0 },
            ], { duration: plan.duration, delay: plan.delay, fill: 'backwards' }));
        });
        return report;
    }

    /** Кабина приехала: искры на кромках загораются по одной и остаются. */
    twinkle() {
        if (this._calm() || this.mode === 'lost') return;
        const { next } = TOWER_SCENE_LIFT;
        this._cancel(this.twinkles);
        [this.cabin.big, this.cabin.small].forEach((spark, index) => {
            this.twinkles.push(this.scene.animate(spark, [
                { alpha: 0, scaleX: 0.2, scaleY: 0.2, rotate: -40 },
                { alpha: 1, scaleX: 1.4, scaleY: 1.4, rotate: 0, offset: 0.45 },
                { alpha: 1, scaleX: 1, scaleY: 1, rotate: 0 },
            ], { duration: 560, delay: next + 240 + index * 90, easing: 'ease-out', fill: 'backwards' }));
        });
    }

    /**
     * Классы этажа, всегда полное состояние: { active, completed, reached, struck }. Третий аргумент моста still здесь не нужен: в DOM эти переходы идут и при still,
     * кабину ставит moveTo. Текущий этаж заодно заканчивает .is-idle, отдельной команды на старт партии нет.
     */
    setFloor(row, state) {
        const floor = this.floors[row];
        if (!floor) return;
        floor.active = Boolean(state.active);
        floor.completed = Boolean(state.completed);
        floor.reached = Boolean(state.reached);
        floor.struck = Boolean(state.struck);
        if (floor.active && this.mode === 'idle') this.mode = 'play';
        this._paintAll();
    }

    /** Классы .is-won и .is-lost на сетке, outcome: 'won', 'full', 'lost'. При обрыве на первом этаже drop не зовут, и трос рвётся отсюда. */
    setOutcome(outcome) {
        if (outcome !== 'lost') this._setMode('won');
        else if (this.mode !== 'lost') this._enterLost(this._yNow(performance.now()));
    }

    // ===================================
    //  Движение кабины
    // ===================================

    /** Покоящееся значение уже конечное, движение ведёт только сдвиг от него: новая карта в пути его не ломает. */
    _runCabin(motion, now) {
        const { from, to, angleFrom, angleTo } = motion;
        const timing = {
            delay: Math.max(0, motion.start - now),
            duration: TOWER_SCENE_LIFT.openMs,
            easing: towerLiftBezier(motion.ease),
            fill: 'backwards',
        };
        if (from !== to) {
            const fillFrom = this._fill(from);
            const fillTo = this._fill(to);
            this._cabinGroup().forEach((sprite) => {
                this.run.push(this.scene.animate(sprite, [{ shiftY: from - to }, { shiftY: 0 }], timing));
            });
            this.run.push(this.scene.animate(this.rail, [{ cutY: 1 - fillFrom, cutH: fillFrom }, { cutY: 1 - fillTo, cutH: fillTo }], timing));
            this.run.push(this.scene.animate(this.cable, [{ scaleY: 1 - fillFrom }, { scaleY: 1 - fillTo }], timing));
        }
        if (angleFrom !== angleTo) {
            this.run.push(this.scene.animate(this.needle, [{ rotate: angleFrom }, { rotate: angleTo }], timing));
        }
    }

    /** Кабина встаёт на этаж без движения. */
    _settle(floor) {
        this._cancel(this.run);
        this.motion = null;
        this.row = floor;
        this.y = this._cabinY(floor);
        this.angle = this._angleOf(floor);
        this._placeCabin();
        this._placeRun();
        this.scene.invalidate();
        this._applyCovers(this._covers(this.y, this.y, TOWER_SCENE_LIFT.ease, 0, 0));
    }

    /** Трос рвётся и взлетает к верху шахты, стрелка падает вместе с темнотой на пути, свет шахты гаснет сразу. Кабина встаёт на первый этаж, падение добавляет drop. */
    _enterLost(from) {
        const { fallEase, hit, dur, ui } = TOWER_SCENE_LIFT;
        const needleFrom = this._needleNow(performance.now());
        const cableFrom = 1 - this._fill(from);
        this._cancel(this.run);
        this._cancel(this.twinkles);
        this.motion = null;
        this.row = 0;
        this.y = this._cabinY(0);
        this.angle = this._angleOf(0);
        this._setMode('lost');
        if (this._calm()) return;
        this.run.push(this.scene.animate(this.cable, [{ scaleY: cableFrom }, { scaleY: 0.05 }], {
            delay: hit,
            duration: dur,
            easing: towerLiftBezier(ui),
            fill: 'backwards',
        }));
        this.run.push(this.scene.animate(this.needle, [{ rotate: needleFrom }, { rotate: -88 }], {
            delay: hit,
            duration: this.top * 60 + 120,
            easing: towerLiftBezier(fallEase),
            fill: 'backwards',
        }));
    }

    _yNow(now) {
        const { openMs } = TOWER_SCENE_LIFT;
        const { motion } = this;
        if (!motion || now >= motion.start + openMs) return this.y;
        if (now <= motion.start) return motion.from;
        return motion.from + (motion.to - motion.from) * towerLiftCurve(motion.ease, (now - motion.start) / openMs);
    }

    _needleNow(now) {
        const { openMs } = TOWER_SCENE_LIFT;
        const { motion } = this;
        if (!motion || now >= motion.start + openMs) return this.angle;
        if (now <= motion.start) return motion.angleFrom;
        return motion.angleFrom + (motion.angleTo - motion.angleFrom) * towerLiftCurve(motion.ease, (now - motion.start) / openMs);
    }

    _report(from, to, ease, delay, duration) {
        return { duration, easing: towerLiftBezier(ease), ease, delay, from, to, covers: this._covers(from, to, ease, delay, duration) };
    }

    _covers(from, to, ease, delay, duration) {
        const steps = duration && from !== to ? 32 : 0;
        const height = this._cabinHeight();
        const track = [];
        for (let step = 0; step <= steps; step++) {
            track.push(from + (to - from) * towerLiftCurve(ease, steps ? step / steps : 1));
        }
        const spans = [];
        this.floors.forEach(({ row }) => {
            const plate = this._plateBox(row);
            const hits = track.flatMap((y, step) => (y < plate.y + plate.h && y + height > plate.y ? [step] : []));
            if (!hits.length) return;
            const first = hits[0];
            const last = hits[hits.length - 1];
            spans.push({
                row,
                from: first ? delay + duration * first / steps : 0,
                to: last === steps ? Infinity : delay + duration * last / steps,
            });
        });
        return spans;
    }

    _applyCovers(spans) {
        const { onPlateCover } = this.opts;
        if (!onPlateCover) return;
        this.coverTimers.forEach(timer => clearTimeout(timer));
        this.coverTimers = [];
        const mark = (row, covered) => {
            if (this.covered.has(row) === covered) return;
            if (covered) this.covered.add(row);
            else this.covered.delete(row);
            onPlateCover(row, covered);
        };
        this.floors.forEach(({ row }) => {
            const span = spans.find(item => item.row === row);
            if (!span) {
                mark(row, false);
                return;
            }
            if (span.from > 0) this.coverTimers.push(setTimeout(() => mark(row, true), span.from));
            else mark(row, true);
            if (span.to !== Infinity) this.coverTimers.push(setTimeout(() => mark(row, false), span.to));
        });
    }

    // ===================================
    //  Состояние этажей: те же правила, что в tower.css
    // ===================================

    _setMode(mode) {
        this.mode = mode;
        this.top = this.floors.filter(floor => floor.completed).length;
        this._placeCabin();
        this._placeRun();
        this._paintAll();
    }

    _paintAll() {
        const { dur, hit, z } = TOWER_SCENE_LIFT;
        const { cabin, mode } = this;
        this._setCabinZ(mode === 'won' || mode === 'lost' ? z.cabinFinale : z.cabinPlay);
        cabin.green.visible = mode === 'won';
        const lit = { idle: 0.74, play: 1, won: 0, lost: 0 }[mode];
        this._fade(cabin.lit, 'on', lit, { duration: dur, delay: mode === 'lost' ? hit : 0 });
        this.summit.visible = mode !== 'lost';
        this.floors.forEach(floor => this._paintRow(floor));
        this.scene.invalidate();
    }

    _paintRow(floor) {
        const { dur, durSlow, next, hit } = TOWER_SCENE_LIFT;
        const { row, active, completed, reached, struck } = floor;
        const first = this.mode === 'idle' && row === 0;
        const lost = this.mode === 'lost';
        const hot = completed && Boolean(this.floors[row + 1]?.active);
        const ember = lost && completed ? (this.top - 1 - row) * 60 + hit : 0;

        if (active) this._fade(floor.light, 'active', 1, { duration: durSlow, delay: next });
        else this._fade(floor.light, 'done', completed ? 1 : (first ? 0.7 : 0), { duration: durSlow });

        const cornice = { duration: dur, delay: active ? next : 0 };
        this._fade(floor.corniceTop, 'on', active ? 1 : 0, cornice);
        this._fade(floor.corniceLow, 'on', active ? 1 : 0, cornice);

        floor.pillBronze.visible = !struck && !active;
        floor.pillBronzeBig.visible = !struck && active;
        floor.pillRed.visible = struck;
        const pillLook = active ? 'hotBig' : (reached ? 'hot' : 'brass');
        const pillLit = active || completed || first;
        this._fade(floor.pillTop, pillLook, pillLit ? (lost && completed ? 0.26 : 1) : 0, { duration: dur, delay: ember });

        floor.plateBase.visible = !struck;
        floor.plateRed.visible = struck;
        this._fade(floor.plateTop, hot ? 'hot' : 'brass', completed ? (lost ? 0.26 : 1) : 0, { duration: dur, delay: ember });

        this._syncSheen(floor, hot ? 'step' : (this.mode === 'won' && completed ? 'won' : null));
    }

    /** Блик по табличке: как анимация псевдоэлемента, запускается входом в состояние и обрывается выходом из него. */
    _syncSheen(floor, kind) {
        if (floor.sheenKind === kind) return;
        floor.sheenKind = kind;
        this._endSheen(floor);
        if (!kind || this._calm()) return;

        const { next, sheenMs, sheenWave, ui, z } = TOWER_SCENE_LIFT;
        const plate = this._plateBox(floor.row);
        const wide = plate.w * 0.45;
        // translateX от -100 % до 240 % своей ширины. Кадры стоят на пути, кривая на всю анимацию: так кусок, видимый внутри таблички, идёт той же кривой
        const span = wide * 3.4;
        const at = shift => (shift + wide) / span;
        const bar = this._add('lift-parts/sheen', { x: plate.x, y: plate.y, w: wide, h: plate.h, z: z.sheen });
        const caps = this._add('lift-parts/caps', { x: plate.x, y: plate.y, w: plate.w, h: plate.h, z: z.caps });
        const motion = this.scene.animate(bar, [
            { shiftX: -wide, cutX: 1, cutW: 0, offset: 0 },
            { shiftX: 0, cutX: 0, cutW: 1, offset: at(0) },
            { shiftX: plate.w - wide, cutX: 0, cutW: 1, offset: at(plate.w - wide) },
            { shiftX: plate.w, cutX: 0, cutW: 0, offset: at(plate.w) },
            { shiftX: plate.w, cutX: 0, cutW: 0, offset: 1 },
        ], {
            delay: kind === 'step' ? next + 180 : floor.row * sheenWave,
            duration: sheenMs,
            easing: towerLiftBezier(ui),
            fill: 'backwards',
        });
        const sheen = { bar, caps };
        floor.sheen = sheen;
        motion.onfinish = () => {
            if (floor.sheen === sheen) this._endSheen(floor);
        };
    }

    _endSheen(floor) {
        const { sheen } = floor;
        if (!sheen) return;
        floor.sheen = null;
        this._drop(sheen.bar);
        this._drop(sheen.caps);
    }

    // ===================================
    //  Прозрачность как CSS-переход: новое значение едет от текущего, а вид можно сменить на лету
    // ===================================

    _layer(looks, look) {
        const layer = { looks, look, target: 0, fade: null };
        this.layers.add(layer);
        return layer;
    }

    /** Своим счётом, а не sprite.alpha: два вызова в одной задаче идут до первого кадра движения, и значение на экране ещё не сменилось. */
    _layerValue(layer, now) {
        const { fade } = layer;
        if (!fade) return layer.target;
        const time = (now - fade.start) / fade.duration;
        if (time <= 0) return fade.from;
        if (time >= 1) return fade.to;
        return fade.from + (fade.to - fade.from) * towerLiftCurve(fade.ease, time);
    }

    _fade(layer, look, target, { duration = 0, delay = 0 } = {}) {
        if (layer.look === look && layer.target === target) return;
        const now = performance.now();
        const from = this._layerValue(layer, now);
        let rest = { delay, duration, ease: TOWER_SCENE_LIFT.ui };
        // Сменился только вид: фон в CSS меняется сразу, а прозрачность доезжает своё
        if (layer.target === target) {
            const { fade } = layer;
            rest = fade
                ? { delay: Math.max(0, fade.start - now), duration: Math.max(0, fade.start + fade.duration - Math.max(now, fade.start)), ease: fade.ease }
                : { delay: 0, duration: 0, ease: rest.ease };
        }
        layer.fade?.motion.cancel();
        layer.fade = null;
        layer.looks[layer.look].alpha = 0;
        layer.look = look;
        layer.target = target;

        const sprite = layer.looks[look];
        sprite.alpha = target;
        if (this._calm() || !rest.duration || from === target) {
            this.scene.invalidate();
            return;
        }
        const motion = this.scene.animate(sprite, [{ alpha: from }, { alpha: target }], {
            delay: rest.delay,
            duration: rest.duration,
            easing: towerLiftBezier(rest.ease),
            fill: 'backwards',
        });
        const fade = { from, to: target, start: now + rest.delay, duration: rest.duration, ease: rest.ease, motion };
        layer.fade = fade;
        motion.onfinish = () => {
            if (layer.fade === fade) layer.fade = null;
        };
    }

    // ===================================
    //  Размеры
    // ===================================

    _calm() {
        const { calm } = this.opts;
        return this.jump || (typeof calm === 'function' ? calm() : Boolean(calm));
    }

    _box(row) {
        return this.map.rows.get(row);
    }

    _gridH() {
        return this.map.lift.h;
    }

    _cabinHeight() {
        return Math.min(TOWER_SCENE_LIFT.cabinH, this._box(this.row).h);
    }

    /** На сжатом этаже кабина ниже, чтобы не лезть на табличку соседнего. */
    _cabinY(row) {
        const box = this._box(row);
        return box.y + Math.round((box.h - Math.min(TOWER_SCENE_LIFT.cabinH, box.h)) / 2);
    }

    _fill(y) {
        return Math.max(0, 1 - (y - this.map.lift.top + this._cabinHeight() / 2) / this._gridH());
    }

    _angleOf(row) {
        return -72 + row * 16;
    }

    _dialH() {
        return this.map.dial.h;
    }

    _plateH() {
        return Math.min(18, this._box(0).h - 3);
    }

    _plateBox(row) {
        const { lift } = this.map;
        const box = this._box(row);
        const h = this._plateH();
        return { x: lift.x + 3, y: box.y + (box.h - h) / 2, w: lift.w - 6, h };
    }

    _setBox(sprite, x, y, w, h) {
        sprite.x = x;
        sprite.y = y;
        sprite.w = w;
        sprite.h = h;
    }

    /** Куски с полем 2 px вокруг коробки элемента: контур и сглаживание. */
    _setPiece(sprite, x, y, w, h) {
        this._setBox(sprite, x - 2, y - 2, w + 4, h + 4);
    }

    _glowBlur(row) {
        return 12 + row * 1.8;
    }

    _glowPad(row) {
        return Math.ceil(this._glowBlur(row)) + 2;
    }

    /** Чем выше этаж, тем теплее бронза. nth-child в tower.css считает детей сетки: первым идёт шахта, этажи сверху вниз. */
    _plateTier(row) {
        const nth = this.map.rows.size - row + 1;
        if (nth <= 4) return 'lift-parts/plate-bronze-high';
        return nth <= 7 ? 'lift-parts/plate-bronze-mid' : 'lift-parts/plate-bronze';
    }

    // ===================================
    //  Листы
    // ===================================

    _paintSheet(name, cells) {
        const pad = 2;
        const { width, height } = towerLiftPack(cells, pad);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        cells.forEach((cell) => {
            const bleed = cell.stretch ? pad / cell.scale : 0;
            ctx.save();
            ctx.translate(cell.px, cell.py);
            ctx.scale(cell.scale, cell.scale);
            ctx.beginPath();
            ctx.rect(-bleed, -bleed, cell.w + bleed * 2, cell.h + bleed * 2);
            ctx.clip();
            cell.paint(ctx, bleed);
            ctx.restore();
        });
        if (this.scene.addTexture(name, canvas) === false) throw new Error(`[Tower] Lift sheet is not accepted: ${name}`);
        canvas.width = 0;
        canvas.height = 0;
        cells.forEach((cell) => {
            this.scene.addRegion(`${name}/${cell.id}`, name, { x: cell.px, y: cell.py, w: cell.w * cell.scale, h: cell.h * cell.scale });
        });
    }

    /** Всё, чему не важна высота этажа: при смене настройка и партия этот лист остаётся. Новая ширина заменяет его под тем же именем, спрайты те же. */
    _partsCells() {
        const { lift, rows } = this.map;
        const { cabinPad } = TOWER_SCENE_LIFT;
        const M = TOWER_SCENE_LIFT_METAL;
        const box = this._box(0);
        const scale = this.density;
        const floorW = lift.x - box.x;
        const plate = { w: lift.w - 6, h: this._plateH() };
        const cabin = { w: lift.w + 4, h: Math.min(TOWER_SCENE_LIFT.cabinH, box.h) };
        const inset = box.h < 32 ? 2 : 3;
        const glass = { w: cabin.w - inset * 2, h: cabin.h - inset * 2 };
        const needleH = this._dialH() * 0.58;
        const pillH = this._plateH();

        const cell = (id, w, h, paint, extra = {}) => ({ id, w, h, scale, paint, ...extra });
        const metal = (id, w, h, radius, look) => cell(id, w + 4, h + 4, ctx => towerLiftMetal(ctx, { x: 2, y: 2, w, h }, radius, look, scale));

        const cells = [
            // Трос тянется по высоте шахты: рисунок заходит на поле вокруг куска, иначе края таяли бы на всю длину
            cell('cable', 2, 4, (ctx, bleed) => {
                ctx.fillStyle = towerLiftLinear(ctx, { x: 0, y: 0, w: 2, h: 4 }, 90, [[0, '#0b0703'], [0.5, '#6a6256'], [1, '#0b0703']]);
                ctx.fillRect(-bleed, -bleed, 2 + bleed * 2, 4 + bleed * 2);
            }, { stretch: true }),
            cell('needle', 4, needleH + 1.5, ctx => towerLiftNeedle(ctx, needleH)),
            cell('cornice', floorW, 2, (ctx) => {
                ctx.fillStyle = towerLiftLinear(ctx, { x: 0, y: 0, w: floorW, h: 2 }, 94, [[0, '#6b4815'], [0.08, '#e2b45f'], [0.18, '#fff4cf'], [0.38, '#c6913d'], [0.58, '#8f6222'], [0.8, '#e6be6d'], [0.94, '#fff0c2'], [1, '#e2b45f']]);
                ctx.fillRect(0, 0, floorW, 2);
            }),
            cell('sheen', plate.w * 0.45, plate.h, (ctx) => {
                const w = plate.w * 0.45;
                ctx.fillStyle = towerLiftLinear(ctx, { x: 0, y: 0, w, h: plate.h }, 102, [[0, 'rgba(255, 255, 255, 0)'], [0.5, 'rgba(255, 255, 255, 0.9)'], [1, 'rgba(255, 255, 255, 0)']]);
                ctx.fillRect(0, 0, w, plate.h);
            }),
            // Блик обрезан прямоугольником, а табличка скруглена: на время блика углы закрыты цветом контура, который там и лежит
            cell('caps', plate.w, plate.h, (ctx) => {
                ctx.beginPath();
                ctx.rect(0, 0, plate.w, plate.h);
                ctx.roundRect(0, 0, plate.w, plate.h, 4);
                ctx.fillStyle = '#0b0703';
                ctx.fill('evenodd');
            }),
            metal('plate-bronze', plate.w, plate.h, 4, M.bronze),
            metal('plate-bronze-mid', plate.w, plate.h, 4, M.bronzeMid),
            metal('plate-bronze-high', plate.w, plate.h, 4, M.bronzeHigh),
            metal('plate-red', plate.w, plate.h, 4, M.red),
            metal('plate-brass', plate.w, plate.h, 4, M.brass),
            metal('plate-hot', plate.w, plate.h, 4, M.hot),
            metal('pill-bronze', 18, pillH, 9, M.bronze),
            metal('pill-bronze-big', 20, 20, 10, M.bronze),
            metal('pill-red', 18, pillH, 9, M.red),
            metal('pill-brass', 18, pillH, 9, M.brass),
            metal('pill-hot', 18, pillH, 9, M.hot),
            metal('pill-hot-big', 20, 20, 10, M.hot),
            cell('cabin', cabin.w + cabinPad.side * 2, cabin.h + cabinPad.top + cabinPad.bottom, ctx => towerLiftCabin(ctx, { x: cabinPad.side, y: cabinPad.top, w: cabin.w, h: cabin.h }, inset, scale)),
            metal('glass-green', glass.w, glass.h, 3, M.glassGreen),
            metal('glass-lit', glass.w, glass.h, 3, M.glassLit),
        ];

        // Свет кабины: чем выше кабина, тем он шире. Размытие крупное, плотность экрана ему не нужна
        for (let row = 0; row < rows.size; row++) {
            const pad = this._glowPad(row);
            cells.push({
                id: `glow-${row}`,
                w: cabin.w + pad * 2,
                h: cabin.h + pad * 2,
                scale: 1,
                paint: (ctx) => {
                    ctx.shadowColor = `rgba(255, 190, 90, ${0.3 + row * 0.04})`;
                    ctx.shadowBlur = this._glowBlur(row);
                    towerLiftRound(ctx, { x: pad, y: pad, w: cabin.w, h: cabin.h }, 6);
                    ctx.fillStyle = 'rgb(255, 190, 90)';
                    ctx.fill();
                },
            });
        }
        return cells;
    }

    /** Места окон на этаже, от его угла. */
    _holes() {
        const { windows } = this.map;
        const box = this._box(0);
        const holes = [];
        for (let col = 0; windows.has(`0-${col}`); col++) {
            const place = windows.get(`0-${col}`);
            holes.push({ x: place.x - box.x, y: place.y - box.y, w: place.w, h: place.h });
        }
        return holes;
    }

    /** Свет этажа лежит под окнами, а закрытые окна уже в фасаде: в свете вырезаны их места, а тень окна падает на сам свет. */
    _lightCells(holes) {
        const box = this._box(0);
        const scale = this.density;
        const w = this.map.lift.x - box.x;
        const { h } = box;
        const paint = (ctx, light) => {
            ctx.fillStyle = light;
            ctx.fillRect(0, 0, w, h);
            ctx.globalCompositeOperation = 'destination-out';
            ctx.fillStyle = '#000';
            holes.forEach((hole) => {
                towerLiftRound(ctx, hole, 3);
                ctx.fill();
            });
            ctx.globalCompositeOperation = 'source-atop';
            [[1, 1, '#000'], [3, 4, 'rgba(0, 0, 0, 0.45)']].forEach(([y, blur, color]) => {
                ctx.shadowColor = color;
                ctx.shadowOffsetY = y * scale;
                ctx.shadowBlur = blur * scale;
                holes.forEach((hole) => {
                    towerLiftRound(ctx, hole, 3);
                    ctx.fill();
                });
            });
        };
        return [
            { id: 'done', w, h, scale, paint: ctx => paint(ctx, 'rgba(246, 195, 119, 0.1)') },
            {
                id: 'active',
                w,
                h,
                scale,
                paint: ctx => paint(ctx, towerLiftLinear(ctx, { x: 0, y: 0, w, h }, 180, [[0, 'rgba(255, 205, 120, 0.42)'], [0.28, 'rgba(255, 205, 120, 0.2)'], [0.72, 'rgba(255, 205, 120, 0.2)'], [1, 'rgba(255, 205, 120, 0.36)']])),
            },
        ];
    }

    /** Секция меняет высоту при каждой смене настройка и партия, поэтому листы, которым важна высота этажа и шахты, держатся по раскладкам. */
    _useSheets() {
        const { lift, rows } = this.map;
        const box = this._box(0);
        const partsKey = [rows.size, lift.x - box.x, lift.w, Math.min(TOWER_SCENE_LIFT.cabinH, box.h), this._plateH(), box.h < 32, this._dialH(), this.density].join('/');
        if (partsKey !== this.partsKey) {
            this.partsKey = partsKey;
            this._paintSheet('lift-parts', this._partsCells());
        }
        this._layoutSheets();
    }

    _layoutSheets() {
        const { lift, rows } = this.map;
        const box = this._box(0);
        const holes = this._holes();
        const gridH = this._gridH();
        const layout = [lift.x - box.x, box.h, lift.w, gridH, holes.map(({ x, y, w, h }) => `${x}:${y}:${w}:${h}`).join(','), this.density].join('/');
        this.lightSheet = `lift-lights/${layout}`;
        this.railSheet = `lift-rail/${layout}`;
        if (this.sheets.has(layout)) return;
        this.sheets.add(layout);
        this._paintSheet(this.lightSheet, this._lightCells(holes));
        const lines = [...rows.values()].map(({ y }) => y - 1 - lift.top);
        this._paintSheet(this.railSheet, [{ id: 'light', w: lift.w, h: gridH, scale: this.density, paint: ctx => towerLiftRail(ctx, lift.w, gridH, lines) }]);
    }

    // ===================================
    //  Спрайты
    // ===================================

    _add(name, fields = {}) {
        const sprite = this.scene.sprite(name, { x: 0, y: 0, w: 1, h: 1, ...fields });
        this.sprites.add(sprite);
        return sprite;
    }

    _drop(sprite) {
        this.sprites.delete(sprite);
        this.scene.remove(sprite);
    }

    _cancel(motions) {
        motions.forEach(motion => motion.cancel());
        motions.length = 0;
    }

    _createFloor(row, was) {
        const { z } = TOWER_SCENE_LIFT;
        const part = (id, level) => this._add(`lift-parts/${id}`, { z: level, alpha: 0 });
        return {
            row,
            active: was?.active || false,
            completed: was?.completed || false,
            reached: was?.reached || false,
            struck: was?.struck || false,
            sheen: null,
            sheenKind: null,
            light: this._layer({
                done: this._add(`${this.lightSheet}/done`, { z: z.light, alpha: 0 }),
                active: this._add(`${this.lightSheet}/active`, { z: z.light, alpha: 0 }),
            }, 'done'),
            corniceTop: this._layer({ on: part('cornice', z.cornice) }, 'on'),
            corniceLow: this._layer({ on: part('cornice', z.cornice) }, 'on'),
            pillBronze: this._add('lift-parts/pill-bronze', { z: z.pill }),
            pillBronzeBig: this._add('lift-parts/pill-bronze-big', { z: z.pill, visible: false }),
            pillRed: this._add('lift-parts/pill-red', { z: z.pill, visible: false }),
            pillTop: this._layer({
                brass: part('pill-brass', z.pillTop),
                hot: part('pill-hot', z.pillTop),
                hotBig: part('pill-hot-big', z.pillTop),
            }, 'brass'),
            plateBase: this._add(this._plateTier(row), { z: z.plate }),
            plateRed: this._add('lift-parts/plate-red', { z: z.plate, visible: false }),
            plateTop: this._layer({
                brass: part('plate-brass', z.plateTop),
                hot: part('plate-hot', z.plateTop),
            }, 'brass'),
        };
    }

    _createCabin() {
        const { cabinPlay } = TOWER_SCENE_LIFT.z;
        this.cabinZ = null;
        this.cabin = {
            glows: this.floors.map(({ row }) => this._add(`lift-parts/glow-${row}`, { z: cabinPlay, visible: false })),
            body: this._add('lift-parts/cabin', { z: cabinPlay }),
            crown: this._add('shkala-crown', { z: cabinPlay }),
            green: this._add('lift-parts/glass-green', { z: cabinPlay, visible: false }),
            lit: this._layer({ on: this._add('lift-parts/glass-lit', { z: cabinPlay, alpha: 0 }) }, 'on'),
            big: this._add('shkala-spark', { z: cabinPlay }),
            small: this._add('shkala-spark-small', { z: cabinPlay }),
        };
    }

    /** В партии свет кабины лежит поверх окон, в финале окна стоят над кабиной и её накрывает темнота фасада. */
    _setCabinZ(base) {
        if (this.cabinZ === base) return;
        this.cabinZ = base;
        const { glows, body, crown, green, lit, big, small } = this.cabin;
        glows.forEach((glow) => {
            glow.z = base;
        });
        [body, crown, green, lit.looks.on, big, small].forEach((sprite, index) => {
            sprite.z = base + 1 + index;
        });
    }

    /** То, что едет вместе с кабиной. Свет только текущего этажа, остальные скрыты. */
    _cabinGroup() {
        const { glows, body, crown, green, lit, big, small } = this.cabin;
        return [glows[this.row], body, crown, green, lit.looks.on, big, small];
    }

    _createAll() {
        const { z, ease } = TOWER_SCENE_LIFT;
        const old = this.floors;
        this._useSheets();

        this.rail = this._add(`${this.railSheet}/light`, { z: z.rail });
        this.cable = this._add('lift-parts/cable', { z: z.cable, originY: 0 });
        const needleH = this._dialH() * 0.58;
        this.needle = this._add('lift-parts/needle', { z: z.needle, originY: (needleH + 0.75) / (needleH + 1.5) });
        this.summit = this._add('shkala-spark-small', { z: z.summit });

        this.floors = [];
        for (let row = 0; row < this.map.rows.size; row++) this.floors.push(this._createFloor(row, old[row]));
        this._createCabin();

        this.jump = true;
        this.y = this._cabinY(this.row);
        this.angle = this._angleOf(this.row);
        this._placeAll();
        this._paintAll();
        this.jump = false;
        this._applyCovers(this._covers(this.y, this.y, ease, 0, 0));
    }

    /** Убирает спрайты. Состояние этажей и партии остаётся: _createAll соберёт по нему то же самое. scene.remove отменяет их движения. */
    _teardown() {
        this.coverTimers.forEach(timer => clearTimeout(timer));
        this.coverTimers = [];
        this.run.length = 0;
        this.twinkles.length = 0;
        this.motion = null;
        this.layers.clear();
        this.sprites.forEach(sprite => this.scene.remove(sprite));
        this.sprites.clear();
        this.sign = null;
        this.beacon = null;
    }

    // ===================================
    //  Расстановка
    // ===================================

    _placeAll() {
        const { lift, rows } = this.map;
        this._placeRoof();
        this._placeRun();
        this.floors.forEach(floor => this._placeFloor(floor));
        this._placeCabin();
        const top = this._box(rows.size - 1);
        this._setBox(this.summit, lift.x - 2, top.y + top.h / 2 - 15, 10, 10);
    }

    /** Вывеска и маяк: куски TowerSceneArt под этот экран. Спрайты те же на всё время, их прозрачность у финала. */
    _placeRoof() {
        const { z } = TOWER_SCENE_LIFT;
        const { sign, beacon } = this.map;
        if (sign && !this.sign) this.sign = this._add('facade-sign', { z: z.sign });
        if (beacon && !this.beacon) this.beacon = this._add('facade-beacon', { z: z.beacon });
        [[this.sign, sign], [this.beacon, beacon]].forEach(([sprite, box]) => {
            if (!sprite) return;
            sprite.visible = Boolean(box);
            if (box) this._setBox(sprite, box.x, box.y, box.w, box.h);
        });
    }

    /** Горящий путь снизу до кабины, трос от верха шахты до неё и стрелка прибора. */
    _placeRun() {
        const { lift } = this.map;
        const gridH = this._gridH();
        const lost = this.mode === 'lost';
        const fill = this._fill(this.y);
        const center = lift.x + lift.w / 2;

        this.rail.name = `${this.railSheet}/light`;
        this._setBox(this.rail, lift.x, lift.top, lift.w, gridH);
        this.rail.cut = { x: 0, y: 1 - fill, w: 1, h: fill };
        this.rail.alpha = lost ? 0 : 1;
        this._setBox(this.cable, center - 1, lift.top, 2, gridH);
        this.cable.scaleY = lost ? 0.05 : 1 - fill;

        const dialH = this._dialH();
        const needleH = dialH * 0.58;
        this._setBox(this.needle, center - 2, lift.top - dialH * 0.11 - needleH - 0.75, 4, needleH + 1.5);
        this.needle.rotate = lost ? -88 : this.angle;
    }

    _placeFloor(floor) {
        const { row } = floor;
        const { lift } = this.map;
        const box = this._box(row);
        const floorW = lift.x - box.x;

        floor.light.looks.done.name = `${this.lightSheet}/done`;
        floor.light.looks.active.name = `${this.lightSheet}/active`;
        Object.values(floor.light.looks).forEach(sprite => this._setBox(sprite, box.x, box.y, floorW, box.h));
        this._setBox(floor.corniceTop.looks.on, box.x, box.y, floorW, 2);
        this._setBox(floor.corniceLow.looks.on, box.x, box.y + box.h - 2, floorW, 2);

        const middle = box.y + box.h / 2;
        const pillH = this._plateH();
        [floor.pillBronze, floor.pillRed, floor.pillTop.looks.brass, floor.pillTop.looks.hot].forEach(sprite => this._setPiece(sprite, box.x + 1, middle - pillH / 2, 18, pillH));
        [floor.pillBronzeBig, floor.pillTop.looks.hotBig].forEach(sprite => this._setPiece(sprite, box.x, middle - 10, 20, 20));

        const plate = this._plateBox(row);
        [floor.plateBase, floor.plateRed, floor.plateTop.looks.brass, floor.plateTop.looks.hot].forEach(sprite => this._setPiece(sprite, plate.x, plate.y, plate.w, plate.h));
        if (floor.sheen) {
            floor.sheen.bar.x = plate.x;
            floor.sheen.bar.y = plate.y;
            floor.sheen.caps.x = plate.x;
            floor.sheen.caps.y = plate.y;
        }
    }

    _placeCabin() {
        const { lift } = this.map;
        const { cabinPad } = TOWER_SCENE_LIFT;
        const { glows, body, crown, green, lit, big, small } = this.cabin;
        const lost = this.mode === 'lost';
        const x = lift.x - 2;
        const { y, row } = this;
        const w = lift.w + 4;
        const h = this._cabinHeight();
        // Верх кабины влезает на этаж от 32 px, ниже он лёг бы на табличку соседнего
        const low = this._box(row).h < 32;
        const inset = low ? 2 : 3;

        glows.forEach((glow, index) => {
            const pad = this._glowPad(index);
            this._setBox(glow, x - pad, y - pad, w + pad * 2, h + pad * 2);
            glow.visible = index === row;
        });
        this._setBox(body, x - cabinPad.side, y - cabinPad.top, w + cabinPad.side * 2, h + cabinPad.top + cabinPad.bottom);
        this._setBox(crown, x + w / 2 - 15, y + 1 - 8.5, 30, 8.5);
        crown.visible = !low;
        this._setPiece(green, x + inset, y + inset, w - inset * 2, h - inset * 2);
        this._setPiece(lit.looks.on, x + inset, y + inset, w - inset * 2, h - inset * 2);

        // Искра растёт с этажом: на вершине она крупнее в полтора раза
        const bigSize = 12 + row * 0.7;
        this._setBox(big, x - 5, y - 6, bigSize, bigSize);
        this._setBox(small, x + w + 2 - 8, y + h + 3 - 8, 8, 8);
        big.alpha = lost ? 0 : 1;
        small.alpha = lost ? 0 : 1;
    }
}
