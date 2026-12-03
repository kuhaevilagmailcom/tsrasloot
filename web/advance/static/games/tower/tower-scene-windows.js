/**
 * Окна Башни на холсте: текущий этаж, шторы складками, комнаты, утка, пустой номер, закрытие штор.
 * Покоящееся закрытое окно лежит в готовом фасаде, спрайты есть только у окон, где что-то происходит или что-то открыто.
 * Размеры, времена и кривые из tower.css и _drawCurtains в tower.js.
 */

const TOWER_WIN_RIM = 3.5;
const TOWER_WIN_RIM_LOW = 5;
const TOWER_WIN_RADIUS = 3;
const TOWER_WIN_GATHER = 0.24;
const TOWER_WIN_PRESS = 0.97;
const TOWER_WIN_TENSION = 0.91;
// Запас на размытие света окна на стене: 1 px кольца, 4 px разлива и 12 px размытия
const TOWER_WIN_GLOW_PAD = 18;
const TOWER_WIN_DUCK_RATIO = 705 / 333;
const TOWER_WIN_SHADE_WIDTH = 0.44;

const TOWER_WIN_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const TOWER_WIN_CURTAIN_EASE = 'cubic-bezier(0.45, 0.05, 0.15, 1)';
const TOWER_WIN_SLIT_EASE = 'cubic-bezier(0.6, 0, 0.9, 0.4)';
const TOWER_WIN_MS = { fast: 120, light: 200, tension: 200, next: 200, duck: 100, close: 320, open: 420 };

const TOWER_WIN_FOLDS = [[0, 20, 47, 70], [0, 26, 49, 72], [0, 26, 50, 73], [0, 18, 44, 67]];
const TOWER_WIN_FOLD_OVERLAP = 12;
const TOWER_WIN_FOLD_STEPS = 14;
const TOWER_WIN_FOLD_LEAN = 7;

const TOWER_WIN_Z = {
    ring: 200, base: 201, back: 202, body: 203, foam: 204, act: 205, front: 206, lamp: 207,
    drapeL: 208, clothL: 209, shadeL: 210, drapeR: 211, clothR: 212, shadeR: 213,
    shell: 214, slit: 215, night: 216, glint: 217, glintPop: 217, glow: 230,
};
// Эти части сжимаются вместе со шторой, как дети .tower-curtain
const TOWER_WIN_CURTAIN_ROLES = ['drapeL', 'clothL', 'shadeL', 'drapeR', 'clothR', 'shadeR'];

const TOWER_WIN_ROOMS = ['teal', 'coral', 'forest', 'plum', 'banya', 'navy'];
const TOWER_WIN_POSES = ['sponge', 'shampoo', 'shower', 'bubble', 'brush', 'soap', 'toy'];
// Что делает крыло в позе и начало его трансформа, остальные позы трут: scrub
const TOWER_WIN_ACTS = {
    shower: { keys: 'water', ox: 0.78, oy: 0.1 },
    bubble: { keys: 'blow', ox: 0.4, oy: 0.7 },
    soap: { keys: 'hop', ox: 0.36, oy: 1 },
    toy: { keys: 'float', ox: 0.72, oy: 0.92 },
};
const TOWER_WIN_SCRUB = { keys: 'scrub', ox: 0.64, oy: 1 };

const TOWER_WIN_DUCK = {
    body: { duration: 940 },
    foam: { delay: 40, duration: 1040, keys: 'foam', ox: 0.5, oy: 0.24 },
    act: { delay: 60, duration: 1240 },
};
const TOWER_WIN_DUCK_STEP_MS = 20;
const TOWER_WIN_HOP_MS = 560;

// @keyframes tower-duck-* и tower-final-hop: момент, сдвиг x и y в % рамки утки, поворот, масштаб x и y, прозрачность
const TOWER_WIN_KEYS = {
    bob: [[0, 0, 12, 0, 1.05, 0.88, 0], [0.34, 0, -1, -1.6, 0.97, 1.05, 1], [0.6, 0, 0, 1, 1.015, 0.985, 1], [0.82, 0, 0, -0.4, 0.995, 1.005, 1], [1, 0, 0, 0, 1, 1, 1]],
    foam: [[0, 0, 0, 0, 0.7, 0.58, 1], [0.38, 0, 0, 0, 1.07, 1.12, 1], [0.64, 0, 0, 0, 0.97, 0.95, 1], [0.84, 0, 0, 0, 1.01, 1.015, 1], [1, 0, 0, 0, 1, 1, 1]],
    scrub: [[0, 4, 22, 18, 1, 1, 0], [0.26, 0, 0, 0, 1, 1, 1], [0.4, -3.5, 3, -3, 1, 1, 1], [0.54, 1.5, -2, 2, 1, 1, 1], [0.68, -3, 2, -2.5, 1, 1, 1], [0.82, 1, -1, 1, 1, 1, 1], [1, 0, 0, 0, 1, 1, 1]],
    water: [[0, 10, -16, 0, 0.5, 0.5, 0], [0.34, -1, 3, 0, 1.03, 1.03, 1], [0.62, 0.5, -1, 0, 0.99, 0.99, 1], [1, 0, 0, 0, 1, 1, 1]],
    hop: [[0, -3, 26, -24, 1, 1, 0], [0.38, 0, -5, 4, 1, 1, 1], [0.62, 0, 2, -1.5, 1, 1, 1], [0.82, 0, -0.5, 0.5, 1, 1, 1], [1, 0, 0, 0, 1, 1, 1]],
    float: [[0, 0, 26, -10, 1, 1, 0], [0.3, 0, -5, 7, 1, 1, 1], [0.52, 0, 2.5, -5, 1, 1, 1], [0.74, 0, -1, 3, 1, 1, 1], [1, 0, 0, 0, 1, 1, 1]],
    blow: [[0, 0, 0, 0, 0.1, 0.1, 0], [0.46, 0, 0, 0, 1.09, 1.05, 1], [0.66, 0, 0, 0, 0.96, 1, 1], [0.84, 0, 0, 0, 1.015, 0.99, 1], [1, 0, 0, 0, 1, 1, 1]],
    finalHop: [[0, 0, 0, 0, 1, 1, 1], [0.34, 0, -14, 0, 1.06, 1.06, 1], [0.62, 0, 3, 0, 1.03, 0.97, 1], [1, 0, 0, 0, 1, 1, 1]],
};
const TOWER_WIN_KEY_REST = [1, 0, 0, 0, 1, 1, 1];

const TOWER_WIN_DRAPE_IN = [{ alpha: 0, offset: 0 }, { alpha: 0, offset: 0.72 }, { alpha: 1, offset: 1 }];
const TOWER_WIN_GLINT_IN = [
    { alpha: 0, scaleX: 0.2, scaleY: 0.2, rotate: -40, offset: 0, easing: TOWER_WIN_EASE },
    { alpha: 1, scaleX: 1.35, scaleY: 1.35, rotate: 0, offset: 0.45, easing: TOWER_WIN_EASE },
    { alpha: 1, scaleX: 1, scaleY: 1, rotate: 0, offset: 1 },
];
const TOWER_WIN_GLINT_POP = [
    { alpha: 0, scaleX: 0.2, scaleY: 0.2, rotate: -40, offset: 0, easing: TOWER_WIN_EASE },
    { alpha: 1, scaleX: 1.1, scaleY: 1.1, rotate: 0, offset: 0.4, easing: TOWER_WIN_EASE },
    { alpha: 0, scaleX: 0.4, scaleY: 0.4, rotate: 20, offset: 1 },
];
const TOWER_WIN_LAMP_FLICKER = [
    { alpha: 0, offset: 0 }, { alpha: 0.55, offset: 0.12 }, { alpha: 0.08, offset: 0.2 }, { alpha: 0.8, offset: 0.38 },
    { alpha: 0.3, offset: 0.46 }, { alpha: 0.7, offset: 0.6 }, { alpha: 0, offset: 0.72 }, { alpha: 0, offset: 1 },
];

const towerWinCurves = new Map();

function towerWinCurve(text = 'linear') {
    if (text === 'linear') return value => value;
    if (!towerWinCurves.has(text)) {
        const [x1, y1, x2, y2] = text.match(/-?[\d.]+/g).map(Number);
        const axis = (a, b, t) => ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t;
        const slope = (a, b, t) => 3 * (1 - 3 * b + 3 * a) * t * t + 2 * (3 * b - 6 * a) * t + 3 * a;
        towerWinCurves.set(text, (x) => {
            if (x <= 0) return 0;
            if (x >= 1) return 1;
            let t = x;
            for (let i = 0; i < 8; i++) {
                const miss = axis(x1, x2, t) - x;
                if (Math.abs(miss) < 1e-5) return axis(y1, y2, t);
                const lean = slope(x1, x2, t);
                if (Math.abs(lean) < 1e-6) break;
                t -= miss / lean;
            }
            let low = 0;
            let high = 1;
            t = x;
            for (let i = 0; i < 24; i++) {
                if (axis(x1, x2, t) < x) low = t;
                else high = t;
                t = (low + high) / 2;
            }
            return axis(y1, y2, t);
        });
    }
    return towerWinCurves.get(text);
}

function towerWinProgress(record) {
    if (!record.duration) return 1;
    const share = (performance.now() - record.at - record.delay) / record.duration;
    if (share <= 0) return 0;
    return share >= 1 ? 1 : record.curve(share);
}

function towerWinRunning(record) {
    return Boolean(record) && record.at + record.delay + record.duration > performance.now();
}

function towerWinStop(motion) {
    if (!motion) return;
    motion.onfinish = null;
    motion.cancel();
}

/** Поля спрайта, чтобы доля cut стояла на экране в rect, а начало трансформа в точке ox, oy этого rect. У ядра cut как clip-path: x, y, w, h описывают весь кусок. */
function towerWinFields(rect, cut, ox, oy) {
    if (!cut) return { x: rect.x, y: rect.y, w: rect.w, h: rect.h, originX: ox, originY: oy, cut: null };
    const w = rect.w / cut.w;
    const h = rect.h / cut.h;
    return { x: rect.x - cut.x * w, y: rect.y - cut.y * h, w, h, originX: cut.x + ox * cut.w, originY: cut.y + oy * cut.h, cut };
}

function towerWinGrow(box, by) {
    return { x: box.x - by, y: box.y - by, w: box.w + 2 * by, h: box.h + 2 * by };
}

/** 50% 100% / cover: номер ложится на стекло по высоте, бока уходят за раму. */
function towerWinRoomCut(glass) {
    const scale = Math.max(glass.w / 420, glass.h / 100);
    const w = glass.w / (420 * scale);
    const h = glass.h / (100 * scale);
    return { x: (1 - w) / 2, y: 1 - h, w, h };
}

function towerWinRound(context, x, y, w, h, radius) {
    context.beginPath();
    context.moveTo(x + radius, y);
    context.arcTo(x + w, y, x + w, y + h, radius);
    context.arcTo(x + w, y + h, x, y + h, radius);
    context.arcTo(x, y + h, x, y, radius);
    context.arcTo(x, y, x + w, y, radius);
    context.closePath();
}

/** stops: доля, r, g, b, a. CSS смешивает цвета с умноженной альфой, а холст без неё: промежуточные точки дают тот же переход. */
function towerWinGradient(context, x0, y0, x1, y1, stops) {
    const gradient = context.createLinearGradient(x0, y0, x1, y1);
    stops.forEach((stop, index) => {
        const before = stops[index - 1];
        if (before && before[0] !== stop[0] && before[4] !== stop[4]) {
            for (let part = 1; part < 8; part++) {
                const q = part / 8;
                const alpha = before[4] + (stop[4] - before[4]) * q;
                const mix = i => Math.round((before[i] * before[4] + (stop[i] * stop[4] - before[i] * before[4]) * q) / alpha);
                gradient.addColorStop(before[0] + (stop[0] - before[0]) * q, `rgba(${mix(1)}, ${mix(2)}, ${mix(3)}, ${alpha})`);
            }
        }
        gradient.addColorStop(stop[0], `rgba(${stop[1]}, ${stop[2]}, ${stop[3]}, ${stop[4]})`);
    });
    return gradient;
}

/** Точка под поворотом и масштабом: translate rotate scale, как в кадрах tower.css. */
function towerWinTurn(rotate, scaleX, scaleY, x, y) {
    const angle = rotate * Math.PI / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return [scaleX * x * cos - scaleY * y * sin, scaleX * x * sin + scaleY * y * cos];
}

/** Кадр @keyframes в доле share. Кривая --ease стоит на каждом промежутке, как у CSS-анимации. */
function towerWinKeyAt(keys, share) {
    if (share >= 1) return TOWER_WIN_KEY_REST;
    let index = 0;
    while (index < keys.length - 2 && share >= keys[index + 1][0]) index++;
    const a = keys[index];
    const b = keys[index + 1];
    const q = towerWinCurve(TOWER_WIN_EASE)(Math.max(0, share - a[0]) / (b[0] - a[0]));
    return a.map((value, field) => value + (b[field] - value) * q);
}

/**
 * Кадры одного спрайта утки. В DOM пена и крыло это дети утки и повторяют её движение, а у спрайтов вложенности нет,
 * поэтому движение родителя и своё считаются вместе и записываются готовыми кадрами вокруг центра рамки. box: рамка утки.
 */
function towerWinDuckFrames(box, mirror, parent, child) {
    const total = child ? child.delay + child.duration : parent.duration;
    const count = Math.max(2, Math.round(total / TOWER_WIN_DUCK_STEP_MS));
    const originY = box.h / 2;
    const frames = [];
    for (let step = 0; step <= count; step++) {
        const time = total * step / count;
        const outer = towerWinKeyAt(TOWER_WIN_KEYS[parent.keys], time / parent.duration);
        const inner = child ? towerWinKeyAt(TOWER_WIN_KEYS[child.keys], Math.max(0, time - child.delay) / child.duration) : TOWER_WIN_KEY_REST;
        let ax = 0;
        let ay = 0;
        if (child) {
            const cx = (child.ox - 0.5) * box.w;
            const cy = (child.oy - 0.5) * box.h;
            const [tx, ty] = towerWinTurn(inner[3], inner[4], inner[5], cx, cy);
            ax = cx + inner[1] / 100 * box.w - tx;
            ay = cy + inner[2] / 100 * box.h - ty;
        }
        const [mx, my] = towerWinTurn(outer[3], outer[4], outer[5], ax, ay - originY);
        const shiftX = outer[1] / 100 * box.w + mx;
        const shiftY = originY + outer[2] / 100 * box.h + my;
        const rotate = outer[3] + inner[3];
        const scaleX = outer[4] * inner[4];
        frames.push({
            shiftX: mirror ? -shiftX : shiftX,
            shiftY,
            rotate: mirror ? -rotate : rotate,
            scaleX: mirror ? -scaleX : scaleX,
            scaleY: outer[5] * inner[5],
            alpha: outer[6] * inner[6],
        });
    }
    return frames;
}

/** Те же значения, что _foldFrames в tower.js. Сдвиг сразу в CSS px: сами кадры ниже числовые, разбор строк transform на десятках полос дороже. */
function towerWinFoldSteps({ start, gather, from, wide, direction, delay, lean }) {
    const steps = [];
    const clamp = value => Math.min(1, Math.max(0, value));
    for (let step = 0; step <= TOWER_WIN_FOLD_STEPS; step++) {
        const time = step / TOWER_WIN_FOLD_STEPS;
        const local = clamp((time - delay) / (1 - delay));
        const warped = local ** 0.9;
        const travel = warped ** 3 * (warped * (warped * 6 - 15) + 10) + 0.05 * Math.sin(Math.PI * clamp((local - 0.6) / 0.4));
        const scale = start + (gather - start) * travel;
        const sway = Math.sin(Math.PI * Math.min(1, time / 0.55)) ** 1.4 - 0.38 * Math.sin(Math.PI * clamp((time - 0.55) / 0.45));
        steps.push({
            time,
            scale,
            shift: direction * from / 100 * wide * (scale - 1),
            skew: direction * lean * sway,
            alpha: clamp((1 - time) / 0.2),
        });
    }
    return steps;
}

/**
 * Рисунки окна при размере w × h. Размеры как в _bakeSize: рисунок ложится на экран пиксель в пиксель.
 * Штора с подхватом видна только собранной: она готовится сразу в этой ширине, иначе сжатие в четыре раза без mipmap дало бы лесенку.
 */
function towerWinArt(w, h) {
    const glass = h - TOWER_WIN_RIM - TOWER_WIN_RIM_LOW;
    const curtains = 4 * (w / 2 - TOWER_WIN_RIM + 1);
    const duck = 0.85 * glass;
    const art = (name, width, height) => ({ name, url: `/static/assets/tower/${name}.svg`, w: width, h: height });
    return [
        art('window-curtains', curtains, glass),
        art('window-drapes', curtains * TOWER_WIN_GATHER, glass),
        art('window-drapes-dark', curtains * TOWER_WIN_GATHER, glass),
        art('window-slit', 0.32 * w, 50),
        art('window-glint', 11, 11),
        ...TOWER_WIN_ROOMS.flatMap(room => ['', '-front', '-dark', '-empty'].map(kind => art(`room-${room}${kind}`, 4.2 * glass, glass))),
        ...TOWER_WIN_POSES.flatMap(pose => ['body', 'foam', 'act'].map(layer => art(`duck-wash-${pose}-${layer}`, duck * TOWER_WIN_DUCK_RATIO, duck))),
    ];
}

class TowerSceneWindows {
    static ART = towerWinArt(104, 56);

    /** Те же имена, что в ART, но точный размер под этот экран. */
    static artFor(map) {
        let w = 0;
        let h = 0;
        map.windows.forEach((box) => {
            w = Math.max(w, box.w);
            h = Math.max(h, box.h);
        });
        return w && h ? towerWinArt(w, h) : TowerSceneWindows.ART;
    }

    constructor(scene, map, opts = {}) {
        this.scene = scene;
        this.map = map;
        this.opts = opts;
        this.density = opts.density || window.devicePixelRatio || 1;
        this.wins = new Map();
        this.byRow = new Map();
        this.sheets = new Set();
        this.duckFrames = new Map();
        this.shellArt = null;
        this.ahead = [];              // размеры окон другой раскладки, см. prepare
        this.active = null;
        this.enabled = null;
        this.pendingRow = null;
        this.lastPress = null;
        this.idle = true;
        this.closingTimer = 0;
        this.sweepTimer = 0;
        this.sweepAt = 0;
        this.dead = false;

        let rows = map.rows?.size || 0;
        for (const key of map.windows.keys()) rows = Math.max(rows, parseInt(key) + 1);
        map.windows.forEach((box, key) => {
            const [row, col] = key.split('-').map(Number);
            const win = this._makeWin(key, row, col, rows);
            this._measure(win, box);
            this.wins.set(key, win);
            if (!this.byRow.has(row)) this.byRow.set(row, []);
            this.byRow.get(row).push(win);
        });
    }

    // ===================================
    //  Вызовы моста и финала
    // ===================================

    build() {
        this._loadShellArt();
        this.idle = true;
        this._rowWins(0).forEach(win => this._refresh(win, true));
        this.scene.invalidate();
    }

    /** Новая партия. closing: шторы закрываются на глазах, а комнаты за ними стоят до конца движения. Всё одной пачкой: один цикл и один таймер на всё здание. */
    reset(closing = false) {
        this._finishClosing();
        const onScreen = closing && !this._isCalm();
        this.active = null;
        this.enabled = null;
        this.pendingRow = null;
        this.lastPress = null;
        this.idle = true;
        this.wins.forEach((win) => {
            this._dropFolds(win);
            if (onScreen && win.open && this._openingBegan(win)) this._closeOnScreen(win);
            else if (onScreen && !win.open && win.parts.size) this._calmDown(win);
            else this._clear(win);
        });
        this._rowWins(0).forEach(win => this._refresh(win, !onScreen));
        if (onScreen) this.closingTimer = setTimeout(() => this._finishClosing(), TOWER_WIN_MS.close);
        this.scene.invalidate();
    }

    /** Переставляет всё живое по новой карте. Движения идут трансформом и прозрачностью, поэтому не прерываются. */
    relayout(map) {
        this.map = map;
        this.wins.forEach((win) => {
            const raw = map.windows.get(win.key);
            if (!raw) return;
            this._measure(win, raw);
            [...win.parts.values()].forEach(part => this._replace(win, part));
            win.folds.forEach((fold) => {
                const { rect, cut } = this._foldPlace(win, fold.spec);
                Object.assign(fold.sprite, towerWinFields(rect, cut, fold.spec.side, 0));
            });
        });
        this.scene.invalidate();
    }

    /** Листы под другую раскладку заранее: в партии они уже готовы, а не рисуются под пальцем. Рама ждёт свои файлы, см. _loadShellArt. */
    prepare(map) {
        const sizes = new Map();
        map.windows.forEach((raw) => {
            const box = this._snap(raw);
            sizes.set(this._sheet(box), box);
        });
        this.ahead = [...sizes.values()];
        this.ahead.forEach(box => this._cellName(box, 'shell'));
    }

    destroy() {
        this.dead = true;
        clearTimeout(this.closingTimer);
        clearTimeout(this.sweepTimer);
        this.closingTimer = 0;
        this.sweepTimer = 0;
        this.wins.forEach(win => this._clear(win));
        this.wins.clear();
        this.byRow.clear();
    }

    activateRow(row) {
        this.enableRow(row);
        this.lightRow(row);
    }

    /** Окна этажа можно жать, остальные заперты. На холсте от этого зависит только продавливание. */
    enableRow(row) {
        this.enabled = row;
    }

    /** Этаж загорается. null или -1: текущего этажа больше нет, конец партии. */
    lightRow(row) {
        this._finishClosing();
        const wasIdle = this.idle;
        const before = this.active;
        this.idle = false;
        this.active = row === null || row === undefined || row < 0 ? null : row;
        if (before !== null && before !== this.active) this._rowWins(before).forEach(win => this._refresh(win));
        if (wasIdle && before !== 0 && this.active !== 0) this._rowWins(0).forEach(win => this._refresh(win));
        if (this.active !== null) this._rowWins(this.active).forEach(win => this._refresh(win));
    }

    /** Палец на окне: окно продавлено. Отпустил: окно вернётся, если запрос его не удержит. */
    press(row, col, on) {
        if (on) this.lastPress = { row, col };
        const win = this._win(row, col);
        if (!win || win.open || win.pending) return;
        if (!on) this._pressTo(win, 1);
        else if (row === this.enabled && row === this.active && this.pendingRow === null) this._pressTo(win, TOWER_WIN_PRESS);
    }

    /** Ждём ответа. col: нажатое окно, без него берётся окно последнего press на этом этаже. */
    setPending(row, on, col) {
        const wins = this._rowWins(row);
        if (on) {
            const target = col ?? (this.lastPress?.row === row ? this.lastPress.col : null);
            this.enabled = null;
            this.pendingRow = row;
            wins.forEach((win) => {
                if (!win.open && win.col === target) this._beginPending(win);
            });
        } else {
            this.pendingRow = null;
            wins.forEach((win) => {
                if (win.pending) this._endPending(win);
            });
        }
        wins.forEach(win => this._refresh(win));
    }

    /** Верное окно: штора расходится складками, в номере утка. mood не нужен: настроение окна считается из этажа и колонки. */
    openSafe(row, col, { instant = false, delay = 0 } = {}) {
        const win = this._win(row, col);
        if (win && !win.open) this._open(win, 'safe', { instant, delay, draw: true });
    }

    /** Неверное окно: шторы расходятся, а в номере пусто. Партия кончилась, текущего этажа больше нет. */
    openEmpty(row, col, { instant = false, delay = 0 } = {}) {
        const win = this._win(row, col);
        if (win && !win.open) this._open(win, 'empty', { instant, delay, draw: true });
        this.lightRow(null);
    }

    /** Волна в финале. lit: вся башня, в пустых номерах горит свет и штора обычная. */
    reveal(row, col, kind, { delay = 0, instant = false, lit = false } = {}) {
        if (this.active !== null) this.lightRow(null);
        const win = this._win(row, col);
        if (win && !win.open) this._open(win, kind, { instant, delay, lit, draw: false });
    }

    /** tower-final-hop: утка на пути подпрыгивает, когда до неё добегает свет. Без fill: движение выхода утки, если оно ещё идёт, поверх него не теряется. */
    hop(row, col, { delay = 0 } = {}) {
        const win = this._win(row, col);
        if (!win || this._isCalm()) return;
        const frames = this._duckMotion(win, 'hop');
        ['body', 'foam', 'act'].forEach((role) => {
            const part = win.parts.get(role);
            if (part) part.extras.push(this.scene.animate(part.sprite, frames, { delay, duration: TOWER_WIN_HOP_MS }));
        });
    }

    /** tower-final-lamp: лампа в пустом номере пытается зажечься. */
    lamp(row, col) {
        const win = this._win(row, col);
        if (!win || this._isCalm()) return;
        const part = this._add(win, 'lamp', { texture: `room-${win.room}-empty`, alpha: 0, still: true });
        if (!part) return;
        const motion = this.scene.animate(part.sprite, TOWER_WIN_LAMP_FLICKER, { delay: 40, duration: 420, fill: 'backwards' });
        part.extras.push(motion);
        motion.onfinish = () => this._drop(win, 'lamp');
    }

    /** Свет окна на стене .tower-tile.safe::before. Его прозрачность в финале ведёт финал. */
    glow(row, col) {
        return this._win(row, col)?.parts.get('glow')?.sprite ?? null;
    }

    // ===================================
    //  Окно
    // ===================================

    _isCalm() {
        const { calm } = this.opts;
        return typeof calm === 'function' ? calm() : Boolean(calm);
    }

    _win(row, col) {
        return this.wins.get(`${row}-${col}`) || null;
    }

    _rowWins(row) {
        return this.byRow.get(row) || [];
    }

    _makeWin(key, row, col, rows) {
        // Этажи идут сверху вниз после шахты лифта: так их считают :nth-child в tower.css
        const place = rows - row + 1;
        const light = (row * 7 + col * 5) % 6;
        return {
            key,
            row,
            col,
            alt: (row + col) % 2 === 1,
            mood: light === 0 ? 'awake' : (light === 3 ? 'asleep' : ''),
            room: TOWER_WIN_ROOMS[(row + 2 * col) % 6],
            flip: (Math.floor(row / 6) + col) % 2 === 1,
            pose: TOWER_WIN_POSES[(place + 2 * col) % 7],
            mirror: (col === 0 && place % 2 === 1) || (col === 2 && place % 2 === 0),
            box: null,
            glass: null,
            wide: 0,
            open: null,
            lit: false,
            pending: false,
            closing: false,
            isLit: false,
            k: 1,
            kRec: null,
            c: 1,
            cRec: null,
            slitScale: 1,
            parts: new Map(),
            folds: [],
        };
    }

    _measure(win, raw) {
        win.box = this._snap(raw);
        win.glass = this._snap({
            x: win.box.x + TOWER_WIN_RIM,
            y: win.box.y + TOWER_WIN_RIM,
            w: win.box.w - 2 * TOWER_WIN_RIM,
            h: win.box.h - TOWER_WIN_RIM - TOWER_WIN_RIM_LOW,
        });
        win.wide = win.box.w / 2 - TOWER_WIN_RIM + 1;
    }

    /** Те же целые пиксели экрана, что у окна в фасаде: снятый спрайт не сдвигает рисунок. */
    _snap({ x, y, w, h }) {
        const d = this.density;
        const left = Math.round(x * d - 0.01) / d;
        const top = Math.round(y * d - 0.01) / d;
        return { x: left, y: top, w: Math.round((x + w) * d - 0.01) / d - left, h: Math.round((y + h) * d - 0.01) / d - top };
    }

    /**
     * Где часть окна лежит в покое: доля куска и начало трансформа. Штора описана развёрнутой, а сжимает её scaleX от стены:
     * x, y, w, h ядро ставит на целые пиксели, и движение через них шло бы шагами. Тень начинается от края шторы, поэтому и её начало трансформа у стены.
     */
    _place(win, role) {
        const { box, glass, wide } = win;
        const set = win.alt ? 2 : 0;
        const shade = wide * TOWER_WIN_SHADE_WIDTH;
        switch (role) {
            case 'ring': return { rect: towerWinGrow(box, 1) };
            case 'glow': return { rect: towerWinGrow(box, TOWER_WIN_GLOW_PAD) };
            case 'base': return { rect: towerWinGrow(box, -TOWER_WIN_RADIUS) };
            case 'night':
            case 'shell': return { rect: box };
            case 'back':
            case 'front':
            case 'lamp': return { rect: glass, cut: towerWinRoomCut(glass) };
            case 'body':
            case 'foam':
            case 'act': {
                const h = 0.85 * glass.h;
                const full = h * TOWER_WIN_DUCK_RATIO;
                const w = Math.min(full, glass.w);
                return { rect: { x: glass.x + (glass.w - w) / 2, y: glass.y, w, h }, cut: { x: (1 - w / full) / 2, y: 0, w: w / full, h: 1 } };
            }
            case 'clothL':
            case 'drapeL': return { rect: { x: glass.x, y: glass.y, w: wide, h: glass.h }, cut: { x: set / 4, y: 0, w: 0.25, h: 1 }, ox: 0, oy: 0 };
            case 'clothR':
            case 'drapeR': return { rect: { x: glass.x + glass.w - wide, y: glass.y, w: wide, h: glass.h }, cut: { x: (set + 1) / 4, y: 0, w: 0.25, h: 1 }, ox: 1, oy: 0 };
            case 'shadeL': return { rect: { x: glass.x + wide, y: glass.y, w: shade, h: glass.h }, ox: -wide / shade, oy: 0 };
            case 'shadeR': return { rect: { x: glass.x + glass.w - wide - shade, y: glass.y, w: shade, h: glass.h }, ox: 1 + wide / shade, oy: 0 };
            case 'slit': {
                const h = Math.min(box.h - 11, 50);
                const w = 0.32 * box.w;
                return { rect: { x: box.x + (box.w - w) / 2, y: box.y + box.h - 5 - h, w, h }, cut: { x: 0, y: 1 - h / 50, w: 1, h: h / 50 } };
            }
            case 'glint': {
                const left = win.col === 1 ? 0.28 : (win.col === 2 ? 0.74 : 0.62);
                return { rect: { x: box.x + left * box.w, y: box.y, w: 8, h: 8 } };
            }
            case 'glintPop': return { rect: { x: box.x + 5, y: box.y + TOWER_WIN_RIM + (box.h - TOWER_WIN_RIM - TOWER_WIN_RIM_LOW) * 0.633 - 4, w: 8, h: 8 } };
            default: throw new Error(`Нет части окна ${role}`);
        }
    }

    _fields(win, role) {
        const { rect, cut = null, ox = 0.5, oy = 0.5 } = this._place(win, role);
        const snapped = this._snap(rect);
        return {
            fields: towerWinFields(snapped, cut, ox, oy),
            worldX: snapped.x + ox * snapped.w,
            worldY: snapped.y + oy * snapped.h,
        };
    }

    /**
     * Трансформ части. k: scale(k) всего .tower-window вокруг его центра, группы у спрайтов нет, поэтому каждая часть считает его от своего начала трансформа.
     * Сверху своё сжатие: штора win.c, щель win.slitScale, зеркало part.flip.
     */
    _poseFields(win, part, k = win.k) {
        const press = part.still ? 1 : k;
        let own = 1;
        if (TOWER_WIN_CURTAIN_ROLES.includes(part.role)) own = win.c;
        else if (part.role === 'slit') own = win.slitScale;
        const centerX = win.box.x + win.box.w / 2;
        const centerY = win.box.y + win.box.h / 2;
        return {
            scaleX: part.flip * press * own,
            scaleY: press,
            shiftX: (press - 1) * (part.worldX - centerX),
            shiftY: (press - 1) * (part.worldY - centerY),
        };
    }

    /** texture: рисунок из ART; cell: рисунок с моего листа этого размера. still: часть не продавливается вместе с окном. */
    _add(win, role, { texture = null, cell = null, alpha = 1, flip = 1, still = false } = {}) {
        this._drop(win, role);
        const name = cell ? this._cellName(win.box, cell) : texture;
        if (!name || (texture && this.opts.art?.has && !this.opts.art.has(texture))) return null;
        const { fields, worldX, worldY } = this._fields(win, role);
        const sprite = this.scene.sprite(name, { ...fields, z: TOWER_WIN_Z[role], alpha });
        const part = { role, sprite, texture, cell, name, flip, still, worldX, worldY, tweens: {}, extras: [] };
        Object.assign(sprite, this._poseFields(win, part, this._kNow(win)));
        win.parts.set(role, part);
        // Часть появилась, пока окно ещё едет к своему продавливанию
        const record = win.kRec;
        if (!still && towerWinRunning(record)) {
            this._tween(part, 'pose', this._poseFields(win, part), { duration: record.at + record.duration - performance.now(), easing: TOWER_WIN_EASE });
        }
        return part;
    }

    _release(part) {
        Object.values(part.tweens).forEach(record => towerWinStop(record.motion));
        part.extras.forEach(towerWinStop);
        this.scene.remove(part.sprite);
    }

    _drop(win, role) {
        const part = win.parts.get(role);
        if (!part) return;
        this._release(part);
        win.parts.delete(role);
    }

    _dropMany(win, roles) {
        roles.forEach(role => this._drop(win, role));
    }

    _dropFolds(win) {
        win.folds.forEach(({ sprite, motion }) => {
            towerWinStop(motion);
            this.scene.remove(sprite);
        });
        win.folds = [];
    }

    /** Окно снова лежит только в фасаде. */
    _dropAll(win) {
        this._dropFolds(win);
        win.parts.forEach(part => this._release(part));
        win.parts.clear();
        win.k = 1;
        win.kRec = null;
        win.c = 1;
        win.cRec = null;
        win.slitScale = 1;
        win.isLit = false;
    }

    _clear(win) {
        this._dropAll(win);
        win.open = null;
        win.lit = false;
        win.pending = false;
        win.closing = false;
    }

    /**
     * Переход одного канала части: alpha или pose. Каналы не спорят за поля, поэтому у них разные времена и кривые.
     * Конечное значение пишется в поле сразу, как в CSS: движение только показывает путь к нему, а в конце держать нечего.
     * Новая цель подхватывает значение с текущего места, та же цель не начинает движение заново.
     */
    _tween(part, channel, to, { duration = 0, delay = 0, easing = 'linear', done = null } = {}) {
        if (!part) {
            done?.();
            return null;
        }
        const old = part.tweens[channel];
        const keys = Object.keys(to);
        if (old && keys.every(key => old.to[key] === to[key])) {
            done?.();
            return old.motion;
        }
        const from = {};
        const share = old ? towerWinProgress(old) : 1;
        keys.forEach((key) => {
            from[key] = old ? old.from[key] + (old.to[key] - old.from[key]) * share : part.sprite[key];
        });
        if (old) towerWinStop(old.motion);

        Object.assign(part.sprite, to);
        const live = (duration > 0 || delay > 0) && !this._isCalm() && keys.some(key => from[key] !== to[key]);
        let motion = null;
        if (live) {
            motion = this.scene.animate(part.sprite, [{ ...from }, { ...to }], { duration: Math.max(1, duration), delay, easing, fill: 'backwards' });
            if (done) motion.onfinish = done;
        }
        part.tweens[channel] = {
            from,
            to,
            at: performance.now(),
            delay: live ? delay : 0,
            duration: live ? Math.max(1, duration) : 0,
            curve: towerWinCurve(easing),
            easing,
            motion,
            done,
        };
        if (!live) {
            this.scene.invalidate();
            done?.();
        }
        return motion;
    }

    /** Часть появляется в свой срок: под закрытой шторой её не видно, а щель до срока светит как у закрытого окна. */
    _appear(part, delay) {
        if (!part || !delay) return;
        part.sprite.alpha = 0;
        this._tween(part, 'alpha', { alpha: 1 }, { duration: 1, delay });
    }

    _replace(win, part) {
        const name = part.cell ? this._cellName(win.box, part.cell) : part.name;
        if (name && name !== part.name) {
            this._retexture(win, part);
            return;
        }
        const { fields, worldX, worldY } = this._fields(win, part.role);
        Object.assign(part.sprite, fields);
        part.worldX = worldX;
        part.worldY = worldY;
        if (!towerWinRunning(part.tweens.pose)) Object.assign(part.sprite, this._poseFields(win, part));
    }

    /** Окно сменило размер, а рисунок с моего листа привязан к размеру: новый спрайт продолжает идущие движения с того же места. */
    _retexture(win, part) {
        const { tweens, role, texture, cell, flip, still } = part;
        const alpha = tweens.alpha ? tweens.alpha.to.alpha : part.sprite.alpha;
        const fresh = this._add(win, role, { texture, cell, alpha, flip, still });
        if (!fresh) return;
        Object.entries(tweens).forEach(([channel, record]) => {
            if (!towerWinRunning(record)) return;
            const now = performance.now();
            const wait = Math.max(0, record.at + record.delay - now);
            const left = record.at + record.delay + record.duration - now - wait;
            const share = towerWinProgress(record);
            Object.keys(record.to).forEach((key) => {
                fresh.sprite[key] = record.from[key] + (record.to[key] - record.from[key]) * share;
            });
            const to = channel === 'pose' ? this._poseFields(win, fresh) : record.to;
            this._tween(fresh, channel, to, { duration: left, delay: wait, easing: record.easing, done: record.done });
        });
    }

    // ===================================
    //  Продавливание
    // ===================================

    _kNow(win) {
        const record = win.kRec;
        return record ? record.from + (record.to - record.from) * towerWinProgress(record) : win.k;
    }

    _pressTo(win, k) {
        if (win.k === k) return;
        const from = this._kNow(win);
        const duration = this._isCalm() ? 0 : TOWER_WIN_MS.fast;
        win.k = k;
        win.kRec = duration ? { from, to: k, at: performance.now(), delay: 0, duration, curve: towerWinCurve(TOWER_WIN_EASE) } : null;
        win.parts.forEach((part) => {
            if (!part.still) this._tween(part, 'pose', this._poseFields(win, part), { duration, easing: TOWER_WIN_EASE });
        });
        this._sweepSoon(TOWER_WIN_MS.fast + 40);
    }

    // ===================================
    //  Шторы и свет закрытого окна
    // ===================================

    _curtainNow(win) {
        const record = win.cRec;
        return record ? record.from + (record.to - record.from) * towerWinProgress(record) : win.c;
    }

    _stretchCurtain(win, c, { duration = 0, delay = 0, easing = 'linear', done = null } = {}) {
        const from = this._curtainNow(win);
        win.c = c;
        win.cRec = duration ? { from, to: c, at: performance.now(), delay, duration, curve: towerWinCurve(easing) } : null;
        const parts = TOWER_WIN_CURTAIN_ROLES.map(role => win.parts.get(role)).filter(Boolean);
        if (!parts.length) done?.();
        parts.forEach((part, index) => {
            this._tween(part, 'pose', this._poseFields(win, part), { duration, delay, easing, done: index === parts.length - 1 ? done : null });
        });
    }

    _slitTo(win, scale, duration, delay = 0) {
        win.slitScale = scale;
        const part = win.parts.get('slit');
        if (part) this._tween(part, 'pose', this._poseFields(win, part), { duration, delay, easing: TOWER_WIN_EASE });
    }

    _slitRest(win) {
        if (win.mood === 'awake') return 0.55;
        return win.mood === 'asleep' ? 0.06 : 0.26;
    }

    /**
     * Окно поднимается из фасада: те же слои, что запечены там, только теперь они могут меняться. Свет за тканью и рама
     * вместе закрывают прямоугольник окна непрозрачно, поэтому запечённые шторы сквозь них не видны.
     */
    _raise(win, { slit = this._slitRest(win), night = 0.5 } = {}) {
        if (!win.parts.has('base')) this._add(win, 'base', { cell: win.mood === 'asleep' ? 'baseAsleep' : 'base' });
        if (!win.parts.has('clothL')) this._add(win, 'clothL', { texture: 'window-curtains' });
        if (!win.parts.has('clothR')) this._add(win, 'clothR', { texture: 'window-curtains' });
        if (!win.parts.has('shell')) this._add(win, 'shell', { cell: 'shell' });
        if (!win.parts.has('slit')) this._add(win, 'slit', { texture: 'window-slit', alpha: slit });
        if (!win.parts.has('night')) this._add(win, 'night', { cell: 'night', alpha: night });
    }

    /** Свет закрытого окна по его состоянию, значения и задержки из блока «Состояния окна» в tower.css. instant: сразу. */
    _refresh(win, instant = false) {
        const lit = win.row === this.active;
        const fresh = lit && !win.isLit;
        win.isLit = lit;
        if (!lit) this._drop(win, 'ring');
        else if (!win.parts.has('ring')) this._add(win, 'ring', { cell: 'ring' });
        if (win.open) return;

        const idleLit = this.idle && win.row === 0;
        if (!lit && !idleLit && !win.parts.size) return;
        this._raise(win);

        const dimmed = this.pendingRow === win.row && !win.pending;
        const night = dimmed ? 0.4 : (lit || win.pending ? 0 : (idleLit ? 0.1 : 0.5));
        const slit = lit || win.pending ? 1 : (idleLit ? 0.9 : this._slitRest(win));
        const timing = (duration, delay) => (instant ? {} : { duration, delay, easing: TOWER_WIN_EASE });
        this._tween(win.parts.get('night'), 'alpha', { alpha: night }, timing(TOWER_WIN_MS.light, lit && !dimmed ? TOWER_WIN_MS.next : 0));
        this._tween(win.parts.get('slit'), 'alpha', { alpha: slit }, timing(TOWER_WIN_MS.close, lit ? TOWER_WIN_MS.next : 0));

        if (fresh) this._playGlint(win);
        else if (!lit && !idleLit) this._drop(win, 'glint');
        else if (!lit && !win.parts.has('glint')) this._add(win, 'glint', { texture: 'window-glint' });
        if (!instant) this._sweepSoon(TOWER_WIN_MS.close + TOWER_WIN_MS.next + 40);
    }

    _playGlint(win) {
        const part = this._add(win, 'glint', { texture: 'window-glint' });
        if (!part || this._isCalm()) return;
        part.extras.push(this.scene.animate(part.sprite, TOWER_WIN_GLINT_IN, { delay: TOWER_WIN_MS.next, duration: 640, fill: 'backwards' }));
    }

    _beginPending(win) {
        win.pending = true;
        this._raise(win);
        this._showRoom(win);
        this._pressTo(win, TOWER_WIN_PRESS);
        this._stretchCurtain(win, TOWER_WIN_TENSION, { duration: TOWER_WIN_MS.tension, easing: TOWER_WIN_EASE });
        this._slitTo(win, 1.5, TOWER_WIN_MS.tension);
    }

    /** Если следом идёт открытие, оно подхватит штору с этого же места. Если нет, штора возвращается, а комнату снимет уборка. */
    _endPending(win) {
        win.pending = false;
        this._pressTo(win, 1);
        this._stretchCurtain(win, 1, { duration: TOWER_WIN_MS.close, easing: TOWER_WIN_CURTAIN_EASE });
        this._slitTo(win, 1, TOWER_WIN_MS.close);
        this._sweepSoon(TOWER_WIN_MS.close + 40);
    }

    // ===================================
    //  Открытие
    // ===================================

    _open(win, kind, { instant = false, delay = 0, lit = false, draw = false } = {}) {
        const start = this._curtainNow(win);
        const pressed = this._kNow(win);
        win.open = kind;
        win.lit = lit;
        win.pending = false;
        win.closing = false;
        this._dropFolds(win);
        this._dropMany(win, ['glint', 'glintPop']);

        if (instant || this._isCalm()) {
            this._restOpen(win);
            return;
        }

        this._raise(win);
        this._showRoom(win, delay);
        if (kind === 'safe' || kind === 'was-safe') this._addDuck(win, delay, false);
        this._pressTo(win, 1);
        win.c = start;
        win.cRec = null;
        if (draw) this._drawCurtains(win, start, pressed, delay);
        else this._partCurtains(win, delay);

        // Свет вырывается в расходящуюся щель и только потом гаснет, ночь уходит
        this._tween(win.parts.get('slit'), 'alpha', { alpha: 0 }, { duration: TOWER_WIN_MS.light, delay, easing: TOWER_WIN_SLIT_EASE });
        this._slitTo(win, 3, TOWER_WIN_MS.light, delay);
        this._tween(win.parts.get('night'), 'alpha', { alpha: 0 }, { duration: TOWER_WIN_MS.light, delay, easing: TOWER_WIN_EASE });

        if (kind === 'safe') {
            const glow = this._add(win, 'glow', { cell: 'glow', alpha: 0, still: true });
            this._tween(glow, 'alpha', { alpha: 0.8 }, { duration: TOWER_WIN_MS.light, delay, easing: TOWER_WIN_EASE });
        }
    }

    /** Окно сразу стоит открытым: восстановление партии и экраны без движения. */
    _restOpen(win) {
        const kind = win.open;
        this._dropAll(win);
        win.c = TOWER_WIN_GATHER;
        this._add(win, 'shell', { cell: 'shell' });
        this._showRoom(win);
        const drape = this._drapeArt(win);
        this._add(win, 'drapeL', { texture: drape });
        this._add(win, 'drapeR', { texture: drape });
        this._addShades(win);
        if (kind === 'safe' || kind === 'was-safe') this._addDuck(win, 0, true);
        if (kind === 'safe') this._add(win, 'glow', { cell: 'glow', alpha: 0.8, still: true });
        this._refresh(win, true);
        this.scene.invalidate();
    }

    /** Движение кончилось, части закрытого окна больше не нужны: комната непрозрачна и закрывает всё под собой. */
    _finishOpen(win) {
        this._dropMany(win, ['base', 'clothL', 'clothR', 'slit', 'night']);
    }

    /** В пустом тёмном номере ткань не ловит свет лампы. У всей башни горит весь отель, там штора обычная. */
    _drapeArt(win) {
        const dark = win.open === 'empty' || (win.open === 'game-over-trap' && !win.lit);
        return dark ? 'window-drapes-dark' : 'window-drapes';
    }

    _addShades(win) {
        this._add(win, 'shadeL', { cell: 'shadeL', alpha: 0.3, still: true });
        this._add(win, 'shadeR', { cell: 'shadeR', alpha: 0.3, still: true });
    }

    /** Горящий номер: фон за уткой, передняя стенка перед ней. Пустой: один рисунок и без зеркала, полосы лунного света идут в одну сторону с бликом рамы. */
    _showRoom(win, delay = 0) {
        const empty = win.open === 'empty' || win.open === 'game-over-trap';
        let back = `room-${win.room}`;
        if (empty) back += win.lit ? '-empty' : '-dark';
        const flip = !empty && win.flip ? -1 : 1;
        const part = win.parts.get('back');
        if (!part || part.texture !== back || part.flip !== flip) this._appear(this._add(win, 'back', { texture: back, flip }), delay);
        if (empty) this._drop(win, 'front');
        else if (!win.parts.has('front')) this._appear(this._add(win, 'front', { texture: `room-${win.room}-front`, flip }), delay);
    }

    _duckMotion(win, layer) {
        const h = 0.85 * win.glass.h;
        const key = `${layer}:${win.pose}:${win.mirror}:${win.glass.w}x${h}`;
        if (!this.duckFrames.has(key)) {
            const box = { w: win.glass.w, h };
            let frames;
            if (layer === 'hop') {
                frames = towerWinDuckFrames(box, win.mirror, { keys: 'finalHop', duration: TOWER_WIN_HOP_MS }, null);
            } else {
                const parent = { keys: 'bob', duration: TOWER_WIN_DUCK.body.duration };
                let child = null;
                if (layer === 'foam') child = TOWER_WIN_DUCK.foam;
                if (layer === 'act') child = { ...TOWER_WIN_DUCK.act, ...(TOWER_WIN_ACTS[win.pose] || TOWER_WIN_SCRUB) };
                frames = towerWinDuckFrames(box, win.mirror, parent, child);
            }
            this.duckFrames.set(key, frames);
        }
        return this.duckFrames.get(key);
    }

    /** Утка выходит после начала открытия, когда щель уже шире неё. Движение один раз, дальше ноль кадров. */
    _addDuck(win, delay, still) {
        const flip = win.mirror ? -1 : 1;
        ['body', 'foam', 'act'].forEach((layer) => {
            const part = this._add(win, layer, { texture: `duck-wash-${win.pose}-${layer}`, flip, still: true });
            if (!part || still) return;
            const { delay: lag = 0, duration } = TOWER_WIN_DUCK[layer];
            part.extras.push(this.scene.animate(part.sprite, this._duckMotion(win, layer), {
                delay: delay + TOWER_WIN_MS.duck,
                duration: lag + duration,
                fill: 'backwards',
            }));
        });
    }

    /** Открытие без складок: волна в финале. Ткань и подхват сжимаются вместе, прямая ткань уступает рисунку с подхватом, когда штора уже почти у края. */
    _partCurtains(win, delay) {
        const drape = this._drapeArt(win);
        this._appear(this._add(win, 'drapeL', { texture: drape }), delay);
        this._appear(this._add(win, 'drapeR', { texture: drape }), delay);
        const shades = [
            this._add(win, 'shadeL', { cell: 'shadeL', alpha: 0, still: true }),
            this._add(win, 'shadeR', { cell: 'shadeR', alpha: 0, still: true }),
        ];
        this._stretchCurtain(win, TOWER_WIN_GATHER, { duration: TOWER_WIN_MS.open, delay, easing: TOWER_WIN_CURTAIN_EASE, done: () => this._finishOpen(win) });
        shades.forEach(part => this._tween(part, 'alpha', { alpha: 0.3 }, { duration: TOWER_WIN_MS.open, delay, easing: TOWER_WIN_EASE }));
        const fade = { duration: TOWER_WIN_MS.fast, delay: delay + TOWER_WIN_MS.open * 0.62 };
        this._tween(win.parts.get('clothL'), 'alpha', { alpha: 0 }, fade);
        this._tween(win.parts.get('clothR'), 'alpha', { alpha: 0 }, fade);
    }

    /**
     * Главный момент хода: ткань собирается к краям. На время движения штора разрезана по долинам между складками: ведущая трогается
     * первой и тянет остальные, низ отстаёт от карниза и догоняет. Под полосами уже лежит штора с подхватом, в конце полосы растворяются в ней.
     */
    _drawCurtains(win, start, pressed, delay) {
        const duration = TOWER_WIN_MS.open * 1.25;
        const drape = this._drapeArt(win);
        this._dropMany(win, ['clothL', 'clothR']);
        win.c = TOWER_WIN_GATHER;
        win.cRec = null;

        let first = null;
        [0, 1].forEach((side) => {
            const part = this._add(win, side ? 'drapeR' : 'drapeL', { texture: drape, still: true });
            if (part) {
                const appear = this.scene.animate(part.sprite, TOWER_WIN_DRAPE_IN, { duration, delay, fill: 'backwards' });
                part.extras.push(appear);
                first = first || appear;
            }
            const stops = TOWER_WIN_FOLDS[(win.alt ? 2 : 0) + side];
            stops.forEach((from, index) => {
                const last = index === stops.length - 1;
                const width = (last ? 100 : stops[index + 1] + TOWER_WIN_FOLD_OVERLAP) - from;
                const steps = towerWinFoldSteps({
                    start,
                    gather: TOWER_WIN_GATHER,
                    from,
                    wide: win.wide,
                    direction: side ? -1 : 1,
                    delay: (stops.length - 1 - index) * 0.06,
                    lean: TOWER_WIN_FOLD_LEAN * (index + 1) / stops.length,
                });
                const left = side ? 100 - from - width : from;
                this._addFold(win, { side, width, left, shadow: false }, steps, pressed, duration, delay);
                // Тень едет вместе с ведущей складкой: она последняя в шторе
                if (last) this._addFold(win, { side, width, left, shadow: true }, steps, pressed, duration, delay);
            });
        });
        if (first) first.onfinish = () => this._afterDraw(win);
    }

    _foldPlace(win, { side, width, left, shadow }) {
        const { glass, wide } = win;
        const curtain = side ? glass.x + glass.w - wide : glass.x;
        const foldX = curtain + left / 100 * wide;
        const foldW = width / 100 * wide;
        if (shadow) {
            // Ширина такая, чтобы в конце совпасть с тенью собранной шторы
            const w = foldW * 1.46;
            return { rect: { x: side ? foldX - w : foldX + foldW, y: glass.y, w, h: glass.h }, cut: null, foldW };
        }
        const set = win.alt ? 2 : 0;
        return { rect: { x: foldX, y: glass.y, w: foldW, h: glass.h }, cut: { x: (set + side + left / 100) / 4, y: 0, w: width / 100 / 4, h: 1 }, foldW };
    }

    _addFold(win, spec, steps, pressed, duration, delay) {
        const { side, shadow } = spec;
        const direction = side ? -1 : 1;
        const centerX = win.box.x + win.box.w / 2;
        const centerY = win.box.y + win.box.h / 2;
        const ease = towerWinCurve(TOWER_WIN_EASE);
        const texture = shadow ? this._cellName(win.box, side ? 'shadeR' : 'shadeL') : 'window-curtains';
        const z = shadow ? TOWER_WIN_Z[side ? 'shadeR' : 'shadeL'] : TOWER_WIN_Z[side ? 'clothR' : 'clothL'];
        const { rect, cut, foldW } = this._foldPlace(win, spec);
        const originX = side ? rect.x + rect.w : rect.x;
        const frames = steps.map((step) => {
            // Окно ещё возвращается после нажатия: scale(k) всего окна поверх движения полосы
            const k = pressed === 1 ? 1 : 1 - (1 - pressed) * (1 - ease(step.time * duration / TOWER_WIN_MS.fast));
            // Тень сама не сжимается от начала складки: край складки, от которого она идёт, едет вместе с масштабом
            const drift = step.shift + (shadow ? direction * (step.scale - 1) * foldW : 0);
            return {
                scaleX: k * step.scale,
                scaleY: k,
                skewX: step.skew,
                shiftX: k * drift + (k - 1) * (originX - centerX),
                shiftY: (k - 1) * (rect.y - centerY),
                alpha: step.alpha * (shadow ? 0.42 : 1),
            };
        });
        const sprite = this.scene.sprite(texture, { ...towerWinFields(rect, cut, side, 0), z, alpha: frames[0].alpha });
        win.folds.push({ sprite, spec, motion: this.scene.animate(sprite, frames, { duration, delay, fill: 'both' }) });
    }

    _afterDraw(win) {
        if (!win.open) return;
        this._dropFolds(win);
        this._finishOpen(win);
        this._addShades(win);
        // Штора дошла до края: искра на шнуре подхвата
        if (win.open !== 'safe' || this._isCalm()) return;
        const part = this._add(win, 'glintPop', { texture: 'window-glint', alpha: 0, still: true });
        if (!part) return;
        const motion = this.scene.animate(part.sprite, TOWER_WIN_GLINT_POP, { duration: TOWER_WIN_MS.open, fill: 'backwards' });
        part.extras.push(motion);
        motion.onfinish = () => this._drop(win, 'glintPop');
    }

    // ===================================
    //  Закрытие
    // ===================================

    /** Волна финала уже дошла до окна. Иначе оно ещё закрыто, и закрывать нечего. */
    _openingBegan(win) {
        const record = win.cRec;
        return !record || performance.now() >= record.at + record.delay;
    }

    /** Новая партия на глазах: прямая ткань встаёт сразу и разворачивается от края, свет гаснет вместе с ней, а номер стоит за ней до конца движения. */
    _closeOnScreen(win) {
        const wasSafe = win.open === 'safe';
        win.open = null;
        win.lit = false;
        win.pending = false;
        win.closing = true;
        this._dropMany(win, ['drapeL', 'drapeR', 'shadeL', 'shadeR', 'lamp', 'glint', 'glintPop', 'slit', 'night']);
        win.c = TOWER_WIN_GATHER;
        win.cRec = null;
        win.slitScale = 3;
        this._raise(win, { slit: 0, night: 0 });
        // Открытие могло не дойти до конца: ткань иначе догасла бы по его расписанию, и на месте шторы остался бы голый свет
        this._tween(win.parts.get('clothL'), 'alpha', { alpha: 1 });
        this._tween(win.parts.get('clothR'), 'alpha', { alpha: 1 });
        this._stretchCurtain(win, 1, { duration: TOWER_WIN_MS.close, easing: TOWER_WIN_CURTAIN_EASE });
        this._slitTo(win, 1, TOWER_WIN_MS.close);
        this._refresh(win);
        this._tween(win.parts.get('glow'), 'alpha', { alpha: wasSafe ? 0.8 : 0 }, { duration: TOWER_WIN_MS.close, easing: TOWER_WIN_EASE });
    }

    /** Закрытое окно, которое было живо к концу партии: текущий этаж гаснет обычным переходом. */
    _calmDown(win) {
        win.pending = false;
        this._pressTo(win, 1);
        this._stretchCurtain(win, 1, { duration: TOWER_WIN_MS.close, easing: TOWER_WIN_CURTAIN_EASE });
        this._slitTo(win, 1, TOWER_WIN_MS.close);
        this._refresh(win);
    }

    /** Шторы закрылись: комнаты и утки за ними больше не нужны. */
    _finishClosing() {
        if (!this.closingTimer) return;
        clearTimeout(this.closingTimer);
        this.closingTimer = 0;
        this.wins.forEach((win) => {
            if (!win.closing) return;
            win.closing = false;
            this._dropMany(win, ['back', 'front', 'body', 'foam', 'act', 'glow']);
        });
        this.scene.invalidate();
        this._sweepSoon(0);
    }

    _busy(win) {
        if (towerWinRunning(win.cRec) || towerWinRunning(win.kRec)) return true;
        for (const part of win.parts.values()) {
            if (Object.values(part.tweens).some(towerWinRunning)) return true;
        }
        return false;
    }

    _sweepSoon(ms) {
        const at = performance.now() + ms;
        if (this.dead || (this.sweepTimer && this.sweepAt >= at)) return;
        clearTimeout(this.sweepTimer);
        this.sweepAt = at;
        this.sweepTimer = setTimeout(() => this._sweep(), ms);
    }

    /**
     * Уборка одним таймером на всё здание: закрытое окно, где всё доиграло, снова лежит только в фасаде, комната за вернувшейся шторой снимается.
     * Этаж 0 остаётся спрайтами: он то горит в настройке, то ночной в партии.
     */
    _sweep() {
        this.sweepTimer = 0;
        if (this.dead) return;
        let later = false;
        let changed = false;
        this.wins.forEach((win) => {
            if (!win.parts.size || win.open || win.pending || win.closing) return;
            if (this._busy(win)) {
                later = true;
                return;
            }
            if (win.parts.has('back')) {
                this._dropMany(win, ['back', 'front']);
                changed = true;
            }
            if (win.row === 0 || win.row === this.active || win.row === this.pendingRow || win.k !== 1) return;
            this._dropAll(win);
            changed = true;
        });
        if (changed) this.scene.invalidate();
        if (later) this._sweepSoon(60);
    }

    // ===================================
    //  Мои листы: рама, свет, тени
    // ===================================

    _cellName(box, cell) {
        const key = this._sheet(box);
        if (cell !== 'shell') return `${key}-${cell}`;
        if (!this.shellArt) return null;
        const name = `${key}-frame`;
        if (!this.sheets.has(name)) {
            this.sheets.add(name);
            const canvas = this._paintFrame(box.w, box.h);
            this.scene.addTexture(name, canvas);
            canvas.width = 0;
            canvas.height = 0;
        }
        return name;
    }

    _sheet(box) {
        const key = `windows-shell-${Math.round(box.w * this.density)}x${Math.round(box.h * this.density)}`;
        if (!this.sheets.has(key)) {
            this.sheets.add(key);
            this._paintShapes(key, box.w, box.h);
        }
        return key;
    }

    /** Рама собирается из двух файлов: скругление рамки из куска листа не получить. Пока их нет, у окна видна рама фасада. */
    _loadShellArt() {
        const box = this.wins.values().next().value?.box;
        if (!box) return;
        const { art } = this.opts;
        const d = this.density;
        const load = (name) => {
            const url = `/static/assets/tower/${name}.svg`;
            if (art?._picture) return art._picture(url, box.w, 120, Math.ceil(box.w * d), Math.ceil(120 * d));
            return new Promise((resolve) => {
                const image = new Image();
                image.onload = () => resolve(image);
                image.onerror = () => resolve(null);
                image.src = url;
            });
        };
        Promise.all([load('window-frame'), load('window-glass')]).then(([frame, glass]) => {
            if (this.dead) return;
            if (!frame || !glass) {
                console.warn('[Tower] Рама окна не загрузилась');
                return;
            }
            this.shellArt = { frame, glass };
            this.ahead.forEach(box => this._cellName(box, 'shell'));
            this.wins.forEach((win) => {
                if (win.parts.size && !win.parts.has('shell')) this._add(win, 'shell', { cell: 'shell' });
            });
            this.scene.invalidate();
        }).catch(error => console.warn('[Tower] Рама окна:', error));
    }

    /** .tower-frame в том же порядке слоёв. */
    _paintFrame(w, h) {
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(w * this.density);
        canvas.height = Math.round(h * this.density);
        const context = canvas.getContext('2d');
        context.scale(canvas.width / w, canvas.height / h);
        towerWinRound(context, 0, 0, w, h, TOWER_WIN_RADIUS);
        context.clip();

        const { frame, glass } = this.shellArt;
        const rail = TOWER_WIN_RIM;
        const fromLeft = px => px / w;
        const fromRight = px => 1 - px / w;

        context.fillStyle = towerWinGradient(context, 0, 0, 0, h, [[0.58, 47, 143, 168, 0], [1, 47, 143, 168, 0.12]]);
        context.fillRect(0, 0, w, h);
        context.fillStyle = towerWinGradient(context, 0, 0, w, 0, [
            [fromLeft(rail), 4, 1, 2, 0.6], [fromLeft(9), 4, 1, 2, 0], [fromRight(9), 4, 1, 2, 0], [fromRight(rail), 4, 1, 2, 0.6],
        ]);
        context.fillRect(0, 0, w, h);
        context.drawImage(glass, 0, 0, w, 120);

        context.fillStyle = towerWinGradient(context, 0, 0, w, 0, [
            [fromLeft(0.75), 5, 4, 3, 1], [fromLeft(0.75), 92, 75, 47, 1], [fromLeft(2.5), 35, 27, 16, 1], [fromLeft(2.5), 143, 123, 83, 1],
            [fromLeft(3), 143, 123, 83, 1], [fromLeft(3), 5, 4, 3, 1], [fromLeft(rail), 5, 4, 3, 1], [fromLeft(rail), 5, 4, 3, 0],
            [fromRight(rail), 5, 4, 3, 0], [fromRight(rail), 5, 4, 3, 1], [fromRight(3), 5, 4, 3, 1], [fromRight(3), 143, 123, 83, 1],
            [fromRight(2.5), 143, 123, 83, 1], [fromRight(2.5), 35, 27, 16, 1], [fromRight(0.75), 92, 75, 47, 1], [fromRight(0.75), 5, 4, 3, 1],
        ]);
        context.fillRect(0, 0, w, h);
        context.fillStyle = towerWinGradient(context, 0, 0, 0, h, [
            [0, 0, 0, 0, 0.55], [0.3, 255, 233, 184, 0.06], [0.58, 255, 233, 184, 0.28], [0.8, 0, 0, 0, 0.45], [1, 255, 233, 184, 0.06],
        ]);
        context.fillRect(w - rail, 0, rail, h);
        context.fillStyle = towerWinGradient(context, 0, 0, 0, h, [
            [0, 255, 233, 184, 0.08], [0.18, 255, 233, 184, 0.3], [0.44, 0, 0, 0, 0.5], [0.72, 255, 233, 184, 0.18], [1, 0, 0, 0, 0.5],
        ]);
        context.fillRect(0, 0, rail, h);
        context.drawImage(frame, 0, 0, w, 120);
        context.drawImage(frame, 0, h - 120, w, 120);
        return canvas;
    }

    /** Лист на один размер окна, по клетке на слой: пачка не разрывается сменой текстуры внутри слоя. */
    _paintShapes(key, w, h) {
        const d = this.density;
        const pad = 4;
        const grow = TOWER_WIN_GLOW_PAD;
        const cells = {
            glow: { w: Math.ceil((w + 2 * grow) * d), h: Math.ceil((h + 2 * grow) * d) },
            ring: { w: Math.ceil((w + 2) * d), h: Math.ceil((h + 2) * d) },
            night: { w: Math.ceil(w * d), h: Math.ceil(h * d) },
            base: { w: Math.ceil((w - 2 * TOWER_WIN_RADIUS) * d), h: Math.ceil((h - 2 * TOWER_WIN_RADIUS) * d) },
            baseAsleep: { w: 8, h: 8 },
            shadeL: { w: 64, h: 8 },
            shadeR: { w: 64, h: 8 },
        };
        let bottom = pad;
        Object.values(cells).forEach((cell) => {
            cell.x = pad;
            cell.y = bottom;
            bottom += cell.h + pad;
        });
        const canvas = document.createElement('canvas');
        canvas.width = cells.glow.w + 2 * pad;
        canvas.height = bottom;
        const context = canvas.getContext('2d');
        const radius = TOWER_WIN_RADIUS * d;
        const windowW = w * d;
        const windowH = h * d;
        const inCell = (cell, paint) => {
            context.save();
            context.beginPath();
            context.rect(cell.x, cell.y, cell.w, cell.h);
            context.clip();
            paint(cell.x, cell.y);
            context.restore();
        };

        // box-shadow .tower-tile::before: размытие снизу, кольцо поверх, внутри окна пусто, поэтому свет не ложится на своё окно. Фигура за пределами холста: на нём остаётся только её тень
        inCell(cells.glow, (x, y) => {
            const left = x + grow * d;
            const top = y + grow * d;
            const far = canvas.width + 400;
            context.shadowColor = 'rgba(255, 186, 88, 0.85)';
            context.shadowBlur = 12 * d;
            context.shadowOffsetX = far;
            context.fillStyle = '#000';
            towerWinRound(context, left - 4 * d - far, top - 4 * d, windowW + 8 * d, windowH + 8 * d, radius + 4 * d);
            context.fill();
            context.shadowColor = 'transparent';
            context.shadowBlur = 0;
            context.shadowOffsetX = 0;
            context.fillStyle = 'rgba(255, 226, 168, 0.9)';
            towerWinRound(context, left - d, top - d, windowW + 2 * d, windowH + 2 * d, radius + d);
            context.fill();
            context.globalCompositeOperation = 'destination-out';
            context.fillStyle = '#000';
            towerWinRound(context, left, top, windowW, windowH, radius);
            context.fill();
        });
        inCell(cells.ring, (x, y) => {
            context.fillStyle = 'rgba(214, 170, 92, 0.75)';
            towerWinRound(context, x, y, cells.ring.w, cells.ring.h, radius + d);
            context.fill();
            context.globalCompositeOperation = 'destination-out';
            context.fillStyle = '#000';
            towerWinRound(context, x + d, y + d, windowW, windowH, radius);
            context.fill();
        });
        inCell(cells.night, (x, y) => {
            context.fillStyle = '#05040b';
            towerWinRound(context, x, y, windowW, windowH, radius);
            context.fill();
        });
        // Свет за тканью: градиент от всей рамки окна, виден только внутри отступов
        inCell(cells.base, (x, y) => {
            const top = y - TOWER_WIN_RADIUS * d;
            context.fillStyle = towerWinGradient(context, 0, top, 0, top + windowH, [[0, 163, 76, 14, 1], [0.52, 255, 154, 56, 1], [1, 200, 96, 26, 1]]);
            context.fillRect(x, y, cells.base.w, cells.base.h);
        });
        // Узкие клетки растягиваются на экране, поэтому их край заходит в поле: фильтр не подмешает прозрачность соседнего пикселя
        const { baseAsleep, shadeL, shadeR } = cells;
        context.fillStyle = '#4a240c';
        context.fillRect(baseAsleep.x - pad / 2, baseAsleep.y - pad / 2, baseAsleep.w + pad, baseAsleep.h + pad);
        context.fillStyle = towerWinGradient(context, shadeL.x, 0, shadeL.x + shadeL.w, 0, [[0, 8, 2, 4, 1], [1, 8, 2, 4, 0]]);
        context.fillRect(shadeL.x - pad / 2, shadeL.y - pad / 2, shadeL.w + pad, shadeL.h + pad);
        context.fillStyle = towerWinGradient(context, shadeR.x, 0, shadeR.x + shadeR.w, 0, [[0, 8, 2, 4, 0], [1, 8, 2, 4, 1]]);
        context.fillRect(shadeR.x - pad / 2, shadeR.y - pad / 2, shadeR.w + pad, shadeR.h + pad);

        this.scene.addTexture(key, canvas);
        Object.entries(cells).forEach(([name, { x, y, w: cellW, h: cellH }]) => {
            this.scene.addRegion(`${key}-${name}`, key, { x, y, w: cellW, h: cellH });
        });
        canvas.width = 0;
        canvas.height = 0;
    }
}
