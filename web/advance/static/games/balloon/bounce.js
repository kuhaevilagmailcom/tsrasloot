// =============================================
//  Упругость шара: вдох под пальцем, толчок по ответу сервера, затухание.
//  Только движение. Что и когда показывать, решает balloon.js.
// =============================================

/*
 * Пары значений: на малых и на больших ступенях. Внизу лёгкая резина, быстро и бодро. Наверху тяжёлый шар:
 * медленно, долго затухает и дрожит. hz и ratio это частота и затухание пружины, size размах в долях размера:
 * наверху доля меньше, а в пикселях больше.
 */
const BALLOON_BOUNCE = {
    // settle: в серии вдох сразу после толчка съел бы его, поэтому первые мс его нет, а полную глубину он набирает к концу этого окна
    breath: { hz: [10, 7], ratio: [0.8, 0.85], size: [0.032, 0.017], settle: [60, 360] },
    exhale: { hz: [5, 4], ratio: [0.7, 0.7] },
    puff: { hz: [4.6, 2.6], ratio: [0.34, 0.25], size: [0.058, 0.03] },
    jelly: { hz: [7.5, 4.4], ratio: [0.3, 0.24] },
    // Толчок числа вместе с ростом шара: наверху сильнее, чем у самого шара
    figure: { hz: [6.5, 3.8], ratio: [0.42, 0.34], size: [0.03, 0.055], hop: 0.7 },
    // Резина на миг светлеет от напора: сила и длительность вспышки
    flash: { size: [0.1, 0.34], ms: [220, 420] },
    // Дрожь резины в градусах: начинается с этой ступени и к пределу дорастает до size. Пока шар держит вдох, дрожь слабее, но не гаснет
    tremor: { from: 0.4, size: 0.5, hold: 0.6, hz: 19, fade: 110 },
    // Наверху толчок такой тяжёлый, что отдаёт в поле: сдвиг в px и длительность
    thud: { from: 0.5, size: 2.5, ms: 280 },
    // Блик отстаёт от резины: сколько процентов размера шара на единицу раздутия и сплющивания
    gloss: { swell: 30, jelly: 24 },
    // На этой доле размера движение уже не видно
    still: 0.0005,
    // Точность пути после balloonThin, меньше десятой пикселя: градусы и доли размера шара, проценты блика, px и доли размера числа
    exact: { body: [0.01, 0.0003, 0.0003], gloss: [0.04, 0.04], figure: [0.06, 0.0003] },
    longest: 1800,
};

const BALLOON_FRAME_MS = 1000 / 60;
const BALLOON_FREE_SLICE = 4;
const BALLOON_BREATH_TAIL = 5000;

const BALLOON_CURVES = {
    linear: null,
    ease: [0.25, 0.1, 0.25, 1],
    'ease-in': [0.42, 0, 1, 1],
    'ease-out': [0, 0, 0.58, 1],
    'ease-in-out': [0.42, 0, 0.58, 1],
};
const balloonCurveCache = new Map();

/** Кривая анимации функцией от доли времени к доле пути, то же, что считает браузер. */
function balloonCurve(easing = 'linear') {
    if (!balloonCurveCache.has(easing)) {
        const points = easing in BALLOON_CURVES ? BALLOON_CURVES[easing] : easing.match(/-?[\d.]+/g)?.map(Number);
        balloonCurveCache.set(easing, points?.length === 4 ? balloonBezier(points) : null);
    }
    return balloonCurveCache.get(easing);
}

function balloonBezier([x1, y1, x2, y2]) {
    const along = (a, b, t) => ((1 + 3 * a - 3 * b) * t + 3 * b - 6 * a) * t * t + 3 * a * t;
    const slope = (a, b, t) => 3 * (1 + 3 * a - 3 * b) * t * t + 2 * (3 * b - 6 * a) * t + 3 * a;
    return (x) => {
        let t = x;
        for (let i = 0; i < 6; i++) {
            const tilt = slope(x1, x2, t);
            if (Math.abs(tilt) < 1e-5) break;
            t -= (along(x1, x2, t) - x) / tilt;
        }
        return along(y1, y2, t);
    };
}

/** Движение из ключевых кадров [доля, ...значения]: значения на этот момент, null до начала и после конца. tail: после конца последний кадр. */
function balloonSample({ frames, start, duration, curve, parts, hold }, time, tail = hold) {
    const elapsed = (time - start) / duration;
    if (elapsed < 0 || (elapsed >= 1 && !tail)) return null;
    if (elapsed >= 1) return frames[frames.length - 1].slice(1);
    const done = curve ? curve(elapsed) : elapsed;
    let i = 0;
    while (i < frames.length - 2 && done >= frames[i + 1][0]) i++;
    const from = frames[i];
    const to = frames[i + 1];
    const local = (done - from[0]) / (to[0] - from[0]);
    const mixed = parts?.[i] ? parts[i](local) : local;
    return from.slice(1).map((value, k) => value + (to[k + 1] - value) * mixed);
}

function balloonVoice(frames, { duration, delay = 0, easing = 'linear', steps = null, hold = false, until = 0 }, now) {
    return { frames, duration, delay, easing, steps, hold, until, start: now + delay, born: now, curve: balloonCurve(easing), parts: steps?.map(balloonCurve) };
}

/**
 * Работа, которая подождёт: понемногу, пока главный поток свободен, и ответ сервера ждёт не дольше одного куска. step возвращает true, когда всё сделано.
 * Результат: отмена. В WebKit нет requestIdleCallback, там куски через паузы.
 */
function balloonWhenFree(step) {
    const idle = typeof requestIdleCallback === 'function';
    let handle = 0;
    const next = () => {
        handle = idle ? requestIdleCallback(run) : setTimeout(run, 50);
    };
    const run = () => {
        const until = performance.now() + BALLOON_FREE_SLICE;
        do {
            if (step()) return;
        } while (performance.now() < until);
        next();
    };
    next();
    return () => (idle ? cancelIdleCallback(handle) : clearTimeout(handle));
}

/** Законченная анимация остаётся на элементе, и следующая того же свойства, переход тоже, из-за неё идёт на главном потоке. Только для анимаций без fill. */
function balloonOnce(animation) {
    animation.addEventListener('finish', () => animation.cancel());
    return animation;
}

/**
 * Какие точки пути оставить: между оставленными движение прямое с точностью tolerance. Разбор кадров в animate() самая дорогая часть
 * скрипта на нажатие, а затухающая пружина почти всю свою жизнь идёт без заметных изгибов.
 */
function balloonThin(times, points, tolerance) {
    const kept = [0];
    let from = 0;
    for (let to = 2; to < times.length; to++) {
        for (let i = from + 1; i < to; i++) {
            const share = (times[i] - times[from]) / (times[to] - times[from]);
            const off = points[i].some((value, c) => Math.abs(value - (points[from][c] + (points[to][c] - points[from][c]) * share)) > tolerance[c]);
            if (off) {
                from = to - 1;
                kept.push(from);
                break;
            }
        }
    }
    kept.push(times.length - 1);
    return kept;
}

/**
 * Те же кадры, но анимация длится total, а последний кадр просто стоит. За 40 мс до конца любой анимации браузер будит главный поток в каждом кадре и считает стиль
 * всех идущих, поэтому много анимаций с разными концами держат его занятым всё время, а с общим концом только на один всплеск. Кривая у кадров своя.
 */
function balloonStretch(frames, duration, total) {
    if (total <= duration) return frames;
    const last = frames.length - 1;
    const offsets = frames.map(frame => frame.offset);
    if (offsets[0] === undefined) offsets[0] = 0;
    if (offsets[last] === undefined) offsets[last] = 1;
    for (let i = 1; i < last; i++) {
        if (offsets[i] !== undefined) continue;
        let next = i + 1;
        while (offsets[next] === undefined) next++;
        offsets[i] = offsets[i - 1] + (offsets[next] - offsets[i - 1]) / (next - i + 1);
    }
    return [...frames.map((frame, i) => ({ ...frame, offset: (offsets[i] * duration) / total })), { ...frames[last], offset: 1 }];
}

/**
 * Движения одного свойства, идущие внахлёст. На композиторе браузер ведёт только анимации с заменой, а composite: 'add' считает
 * на главном потоке в каждом кадре, вместе со стилем и слоями. Поэтому сумма считается заранее и идёт одной анимацией; новое
 * движение заменяет её с того же положения, как и упругость шара ниже. Разные свойства, rotate, translate и scale, не мешают друг другу и transform.
 *
 * until: анимация кончается не раньше этого момента, см. balloonStretch: всё нажатие кончается одним всплеском, а не восьмью.
 */
class BalloonTrack {
    /** @param {(...values: number[]) => object} write - значения в ключевой кадр, @param {number[]} tolerance - точность пути, см. balloonThin */
    constructor(element, write, tolerance) {
        this.element = element;
        this.write = write;
        this.tolerance = tolerance;
        this.voices = [];
        this.animation = null;
    }

    /** frames: [доля, ...значения]. steps: кривые участков. hold: после конца остаётся на последнем кадре. */
    add(frames, timing) {
        const now = performance.now();
        const voice = balloonVoice(frames, timing, now);
        this.voices = this.voices.filter(other => other.hold || now < other.start + other.duration);
        this.voices.push(voice);
        this._play(now);
        return voice;
    }

    /** Снять одно движение, остальные идут дальше. */
    remove(voice) {
        if (!this.voices.includes(voice)) return;
        this.voices = this.voices.filter(other => other !== voice);
        this._play(performance.now());
    }

    stop() {
        this.voices = [];
        this.animation?.cancel();
        this.animation = null;
    }

    _play(now) {
        const { voices, element, write } = this;
        this.animation?.cancel();
        this.animation = null;
        if (!voices.length) return;

        const fill = voices.some(voice => voice.hold) ? 'forwards' : 'none';
        const last = Math.max(...voices.map(voice => voice.start + voice.duration));
        const until = Math.max(last, ...voices.map(voice => voice.until));
        // Одно свежее движение без хвоста идёт своими кадрами и кривой: считать нечего
        if (voices.length === 1 && voices[0].born === now && until === last) {
            const [{ frames, steps, duration, delay, easing }] = voices;
            const keyframes = frames.map(([offset, ...values], i) => ({ offset, easing: steps?.[i] ?? 'linear', ...write(...values) }));
            this.animation = element.animate(keyframes, { duration, delay, easing, fill });
            return;
        }

        const moving = Math.max(BALLOON_FRAME_MS, last - now);
        const span = Math.max(moving, until - now);
        const count = Math.ceil(moving / BALLOON_FRAME_MS);
        const times = [];
        const points = [];
        for (let i = 0; i <= count; i++) {
            const at = (moving * i) / count;
            times.push(Math.min(1, at / span));
            points.push(this._sum(now + at));
        }
        const keyframes = balloonThin(times, points, this.tolerance).map(i => ({ offset: times[i], ...write(...points[i]) }));
        if (span > moving) keyframes.push({ offset: 1, ...write(...points[count]) });
        this.animation = element.animate(keyframes, { duration: span, fill });
    }

    _sum(time) {
        const total = this.voices[0].frames[0].slice(1).fill(0);
        for (const voice of this.voices) {
            balloonSample(voice, time, true)?.forEach((value, i) => { total[i] += value; });
        }
        return total;
    }

    static turn(element) {
        return new BalloonTrack(element, angle => ({ rotate: `${angle.toFixed(3)}deg` }), [0.01]);
    }

    static move(element) {
        return new BalloonTrack(element, (x, y) => ({ translate: `${x.toFixed(2)}px ${y.toFixed(2)}px` }), [0.03, 0.03]);
    }

    static fade(element) {
        return new BalloonTrack(element, value => ({ opacity: value.toFixed(3) }), [0.003]);
    }
}

/*
 * Нить от узла до ставки. Изгиб жмётся по ширине, а толщина остаётся: на композиторе так нельзя, transform с vector-effect в SVG это
 * layout и перерисовка в каждом кадре. Поэтому своя маленькая битовая карта, которая рисуется, только пока нить движется.
 * Точки рисунка: x в px, размах 8 в обе стороны, y в сотых длины нити.
 */
const BALLOON_CORD_POINTS = [[0, 12, -8, 20, -8, 36], [-8, 54, 7, 58, 7, 76], [7, 88, 0, 92, 0, 100]];
const BALLOON_CORD_WIDTH = 32;
const BALLOON_CORD_PAD = 3;

/** Состояние и рисунок нити. Без холста только считает: так главный поток знает, где нить, пока её рисует другой поток. */
class BalloonCordArt {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas ? canvas.getContext('2d') : null;
        this.length = 0;
        this.scaleX = 1;
        this.scaleY = 1;
        this.tone = null;
        this.shown = null;
        this.rest = 1;
        this.slide = null;
        this.strike = null;
        this.frame = 0;
        this._tick = this._tick.bind(this);
    }

    fit(length, ratio) {
        this.length = length;
        const { canvas, ctx } = this;
        if (!ctx) return;
        const width = Math.round(BALLOON_CORD_WIDTH * ratio);
        const height = Math.round((length + BALLOON_CORD_PAD * 2) * ratio);
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
        this.scaleX = width / BALLOON_CORD_WIDTH;
        this.scaleY = height / (length + BALLOON_CORD_PAD * 2);
        this.tone = ctx.createLinearGradient(0, 0, 0, length);
        this.tone.addColorStop(0, 'rgba(255, 255, 255, 0.8)');
        this.tone.addColorStop(1, 'rgba(255, 255, 255, 0.52)');
        this.shown = null;
        this._draw(this.value());
    }

    glide(to, ms, easing) {
        const now = performance.now();
        const from = this.slide ? this._restAt(now) : this.rest;
        this.rest = to;
        this.slide = ms > 0 && from !== to ? balloonVoice([[0, from], [1, to]], { duration: ms, easing }, now) : null;
        if (this.slide) this._wake();
        else if (!this.frame) this._draw(this.value(now));
    }

    play(id, frames, timing) {
        this.strike = { ...balloonVoice(frames, timing, performance.now()), id };
        this._wake();
    }

    cancel(id) {
        if (this.strike?.id !== id) return;
        this.strike = null;
        this._wake();
    }

    get struck() {
        return Boolean(this.strike) && (this.strike.hold || performance.now() < this.strike.start + this.strike.duration);
    }

    value(now = performance.now()) {
        const struck = this.strike && balloonSample(this.strike, now);
        return struck ? struck[0] : this._restAt(now);
    }

    stop() {
        if (this.frame) cancelAnimationFrame(this.frame);
        this.frame = 0;
        this.slide = null;
        this.strike = null;
    }

    _restAt(now) {
        return (this.slide && balloonSample(this.slide, now)?.[0]) ?? this.rest;
    }

    _wake() {
        if (!this.ctx || this.frame) return;
        // В потоке старого WebKit может не быть requestAnimationFrame, холст там уже отдан потоку
        this.frame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(this._tick) : setTimeout(this._tick, BALLOON_FRAME_MS);
    }

    _tick() {
        const now = performance.now();
        this.frame = 0;
        if (this.slide && now >= this.slide.start + this.slide.duration) this.slide = null;
        if (this.strike && !this.strike.hold && now >= this.strike.start + this.strike.duration) this.strike = null;
        this._draw(this.value(now));
        const moving = this.slide || (this.strike && now < this.strike.start + this.strike.duration);
        if (moving) this._wake();
    }

    _draw(bend) {
        // Меньше сотой доли пикселя на экране никто не увидит
        if (!this.ctx || !this.length || (this.shown !== null && Math.abs(bend - this.shown) < 0.002)) return;
        this.shown = bend;
        const { ctx, canvas, scaleX, scaleY, length } = this;
        const y = length / 100;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.setTransform(scaleX, 0, 0, scaleY, (BALLOON_CORD_WIDTH / 2) * scaleX, BALLOON_CORD_PAD * scaleY);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        for (const [x1, y1, x2, y2, x, yEnd] of BALLOON_CORD_POINTS) {
            ctx.bezierCurveTo(x1 * bend, y1 * y, x2 * bend, y2 * y, x * bend, yEnd * y);
        }
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.strokeStyle = this.tone;
        ctx.lineWidth = 1.5;
        ctx.stroke();
    }
}

let balloonCordScript = null;

function balloonCordWorker() {
    if (!balloonCordScript) {
        balloonCordScript = URL.createObjectURL(new Blob([`
            const BALLOON_CURVES = ${JSON.stringify(BALLOON_CURVES)};
            const balloonCurveCache = new Map();
            const BALLOON_CORD_POINTS = ${JSON.stringify(BALLOON_CORD_POINTS)};
            const BALLOON_CORD_WIDTH = ${BALLOON_CORD_WIDTH};
            const BALLOON_CORD_PAD = ${BALLOON_CORD_PAD};
            const BALLOON_FRAME_MS = ${BALLOON_FRAME_MS};
            ${balloonCurve}
            ${balloonBezier}
            ${balloonSample}
            ${balloonVoice}
            ${BalloonCordArt}
            let art = null;
            onmessage = ({ data: [method, ...args] }) => {
                if (method === 'canvas') art = new BalloonCordArt(args[0]);
                else art[method](...args);
            };
        `], { type: 'text/javascript' }));
    }
    return new Worker(balloonCordScript);
}

/**
 * Нить для игры. Нить движется почти после каждого нажатия, а любой кадр главного потока заново считает стиль всех идущих анимаций,
 * хотя их ведёт композитор. Поэтому рисует отдельный поток: упругость и качание идут, главный поток спит. Нет такой возможности,
 * рисует главный поток.
 */
class BalloonCord {
    constructor(canvas, separate) {
        this.worker = null;
        if (separate && typeof canvas.transferControlToOffscreen === 'function' && typeof Worker === 'function') {
            try {
                const worker = balloonCordWorker();
                const offscreen = canvas.transferControlToOffscreen();
                worker.postMessage(['canvas', offscreen], [offscreen]);
                this.worker = worker;
            } catch (error) {
                console.warn('[Balloon] Cord worker:', error);
            }
        }
        this.art = new BalloonCordArt(this.worker ? null : canvas);
        this.nextId = 1;
    }

    _both(method, ...args) {
        this.art[method](...args);
        this.worker?.postMessage([method, ...args]);
    }

    /** Длина нити в px: холст под неё и плотность экрана. */
    fit(length) {
        this._both('fit', length, window.devicePixelRatio || 1);
    }

    /** Покой: как CSS-переход, ms 0 сразу. Идущий удар закрывает его, как анимация закрывает переход. */
    glide(to, ms, easing) {
        this._both('glide', to, ms, easing);
    }

    /** Удар: кадры [доля, значение] поверх покоя. Новый заменяет старый. Возвращает то, что умеет отменить новая партия. */
    play(frames, timing) {
        const id = this.nextId++;
        this._both('play', id, frames, timing);
        return { cancel: () => this._both('cancel', id) };
    }

    /** Сейчас идёт удар, а не покой. */
    get struck() {
        return this.art.struck;
    }

    value() {
        return this.art.value();
    }

    stop() {
        this.art.stop();
        this.worker?.terminate();
        this.worker = null;
    }
}

class BalloonBounce {
    constructor({ frameMove, body, gloss, figure }) {
        this.frameMove = frameMove;
        this.body = body;
        this.gloss = gloss;
        this.figure = figure;
        this.flash = document.createElement('i');
        this.flash.className = 'balloon-flash';
        body.appendChild(this.flash);
        this.flashFade = BalloonTrack.fade(this.flash);
        this.stop();
    }

    /** Вдох: шар сплющивается от горла, становится ниже, а не больше, и держит так до ответа. Наверху всё это время дрожит. */
    breathe(tension) {
        const { mix } = BalloonBounce;
        const { breath, tremor } = BALLOON_BOUNCE;
        const sincePuff = performance.now() - this.puffAt;
        const depth = Math.min(1, Math.max(0, (sincePuff - breath.settle[0]) / (breath.settle[1] - breath.settle[0])));
        if (!depth) return;
        // Шар уже идёт к этому вдоху: нажатие и его отпускание зовут сюда по разу
        const target = mix(breath.size, tension) * depth;
        if (this.jelly.target === target && this.animations.length) return;
        this._move({ jelly: { target, hz: mix(breath.hz, tension), ratio: mix(breath.ratio, tension) } });

        // Дрожь складывается с упругостью только поверх неё, поэтому запускается последней
        this._stopShiver();
        const shiver = this._tremorAt(tension) * tremor.hold;
        if (shiver) {
            this.shiver = this.body.animate(
                { rotate: [`${-shiver}deg`, `${shiver}deg`] },
                { duration: 500 / tremor.hz, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' },
            );
        }
    }

    /** Выдох без роста: нажатие отменилось или ответа не будет. */
    exhale(tension) {
        this._stopShiver();
        if (!this.jelly.target) return;
        const { mix } = BalloonBounce;
        const { hz, ratio } = BALLOON_BOUNCE.exhale;
        this._move({ jelly: { target: 0, hz: mix(hz, tension), ratio: mix(ratio, tension) } });
    }

    /**
     * Ответ сервера: вдох отпущен, шар раздувается с перелётом и затухает, число и резина отвечают вместе с ним. height: высота шара в px.
     * lasting: сколько идёт самое долгое движение нажатия вне шара. Все анимации нажатия кончаются в endsAt.
     */
    puff(tension, height, lasting = 0) {
        const { mix, nudge, springAt, lifeOf } = BalloonBounce;
        const { puff, jelly, figure, flash, thud } = BALLOON_BOUNCE;
        this._stopShiver();
        const now = performance.now();
        this.puffAt = now;
        const size = mix(puff.size, tension);
        const puffHz = mix(puff.hz, tension);
        const jellyHz = mix(jelly.hz, tension);
        this._nudge({
            // Пик толчка у такой пружины это две трети скорости, делённой на частоту: отсюда 1,5
            puff: { hz: puffHz, ratio: mix(puff.ratio, tension), kick: size * puffHz * 2 * Math.PI * 1.5 },
            jelly: { target: 0, hz: jellyHz, ratio: mix(jelly.ratio, tension), kick: -size * jellyHz * 2 * Math.PI * 0.6 },
            tremor: this._tremorAt(tension),
        }, now);

        const figureHz = mix(figure.hz, tension);
        this.bump = nudge(this.bump, now, {
            hz: figureHz,
            ratio: mix(figure.ratio, tension),
            kick: mix(figure.size, tension) * figureHz * 2 * Math.PI * 1.5,
        });
        const bumpLife = Math.min(BALLOON_BOUNCE.longest, Math.max(lifeOf(this.bump), lifeOf(this.swell)));
        const total = this._play(now, Math.max(lasting, bumpLife + BALLOON_FRAME_MS));
        this.endsAt = now + total;

        // Макушка подпирает число: оно подпрыгивает вместе с шаром и возвращается на свою линию, вниз за неё не уходит
        const hop = height * figure.hop;
        this.bumpAnimation?.cancel();
        const times = [];
        const points = [];
        for (let ms = 0; ms < bumpLife + BALLOON_FRAME_MS; ms += BALLOON_FRAME_MS) {
            times.push(Math.min(1, ms / total));
            points.push([Math.max(0, springAt(this.swell, ms).x) * hop, 1 + springAt(this.bump, ms).x]);
        }
        const bumpFrames = balloonThin(times, points, BALLOON_BOUNCE.exact.figure).map(i => ({
            offset: times[i],
            transform: `translateY(${(-points[i][0]).toFixed(2)}px) scale(${points[i][1].toFixed(4)})`,
        }));
        if (bumpFrames[bumpFrames.length - 1].offset < 1) bumpFrames.push({ ...bumpFrames[bumpFrames.length - 1], offset: 1 });
        this.bumpAnimation = this.figure.animate(bumpFrames, { duration: total });

        this.flashFade.stop();
        this.flashFade.add(
            [[0, 0], [0.16, mix(flash.size, tension)], [1, 0]],
            { duration: mix(flash.ms, tension), easing: 'ease-out', until: this.endsAt },
        );

        if (tension > thud.from) {
            const drop = thud.size * ((tension - thud.from) / (1 - thud.from));
            if (this.thudVoice) this.frameMove.remove(this.thudVoice);
            this.thudVoice = this.frameMove.add(
                [[0, 0, 0], [0.2, 0, drop], [0.55, 0, -drop * 0.35], [1, 0, 0]],
                { duration: thud.ms, easing: 'ease-out', until: this.endsAt },
            );
        }
    }

    stop() {
        this._stopShiver();
        this.animations?.forEach(animation => animation.cancel());
        this.animations = [];
        this.bumpAnimation?.cancel();
        this.bumpAnimation = null;
        this.flashFade.stop();
        if (this.thudVoice) this.frameMove.remove(this.thudVoice);
        this.thudVoice = null;
        this.endsAt = 0;
        const rest = { x: 0, v: 0, target: 0, w: 30, z: 0.7, at: 0 };
        this.swell = rest;
        this.jelly = rest;
        this.bump = rest;
        this.tremor = 0;
        this.tremorAt = 0;
        this.puffAt = -Infinity;
    }

    _stopShiver() {
        this.shiver?.cancel();
        this.shiver = null;
    }

    _tremorAt(tension) {
        const { from, size } = BALLOON_BOUNCE.tremor;
        return tension > from ? size * ((tension - from) / (1 - from)) : 0;
    }

    /**
     * Две пружины: swell раздувает весь шар, jelly сплющивает и вытягивает. Кадры считаются заранее и идут одной
     * анимацией transform. Новый толчок заменяет её с того же положения и той же скорости, поэтому в серии нет рывков.
     */
    _move(push) {
        const now = performance.now();
        this._nudge(push, now);
        this._play(now);
    }

    _nudge({ puff, jelly, tremor = 0 }, now) {
        const { nudge } = BalloonBounce;
        this.swell = nudge(this.swell, now, puff);
        this.jelly = nudge(this.jelly, now, jelly);
        if (tremor) {
            this.tremor = tremor;
            this.tremorAt = now;
        }
    }

    /** Запускает обе пружины и возвращает длину анимации в мс: она не короче lasting, покой просто стоит в последнем кадре. */
    _play(now, lasting = 0) {
        const { springAt, lifeOf } = BalloonBounce;
        const { hz, fade } = BALLOON_BOUNCE.tremor;
        const { swell: glossSwell, jelly: glossJelly } = BALLOON_BOUNCE.gloss;
        // Картинка блика меньше холста, а проценты transform считаются от неё
        const glossX = BALLOON_RUBBER.width / BALLOON_RUBBER.glossBox.width;
        const glossY = BALLOON_RUBBER.height / BALLOON_RUBBER.glossBox.height;
        const tremorAge = now - this.tremorAt;
        const tremorLife = this.tremor ? fade * 4 - tremorAge : 0;
        const life = Math.min(BALLOON_BOUNCE.longest, Math.max(lifeOf(this.swell), lifeOf(this.jelly), tremorLife, BALLOON_FRAME_MS * 2));
        const count = Math.ceil(life / BALLOON_FRAME_MS);
        const moving = count * BALLOON_FRAME_MS;
        const holding = Boolean(this.jelly.target);
        // Вдох держится до ответа сервера: пусть ответ придёт раньше, чем анимация кончится
        const total = holding ? moving + BALLOON_BREATH_TAIL : Math.max(moving, lasting);

        const times = [];
        const bodyPoints = [];
        const glossPoints = [];
        for (let i = 0; i <= count; i++) {
            const ms = i * BALLOON_FRAME_MS;
            const u = springAt(this.swell, ms).x;
            const j = springAt(this.jelly, ms).x;
            const age = tremorAge + ms;
            const turn = this.tremor * Math.exp(-age / fade) * Math.sin((age / 1000) * hz * 2 * Math.PI);
            times.push(ms / total);
            bodyPoints.push([turn, 1 + u + j * 0.6, 1 + u - j]);
            glossPoints.push([u * glossSwell * glossX, (u * glossSwell + j * glossJelly) * glossY]);
        }
        const bodyFrames = balloonThin(times, bodyPoints, BALLOON_BOUNCE.exact.body).map(i => ({
            offset: times[i],
            transform: `rotate(${bodyPoints[i][0].toFixed(3)}deg) scale(${bodyPoints[i][1].toFixed(4)}, ${bodyPoints[i][2].toFixed(4)})`,
        }));
        const glossFrames = balloonThin(times, glossPoints, BALLOON_BOUNCE.exact.gloss).map(i => ({
            offset: times[i],
            transform: `translate(${glossPoints[i][0].toFixed(2)}%, ${glossPoints[i][1].toFixed(2)}%)`,
        }));
        if (total > moving) {
            bodyFrames.push({ ...bodyFrames[bodyFrames.length - 1], offset: 1 });
            glossFrames.push({ ...glossFrames[glossFrames.length - 1], offset: 1 });
        }

        const timing = { duration: total, fill: holding ? 'forwards' : 'none' };
        this.animations.forEach(animation => animation.cancel());
        this.animations = [this.body.animate(bodyFrames, timing)];
        if (this.gloss) this.animations.push(this.gloss.animate(glossFrames, timing));
        return total;
    }

    static mix([low, high], t) {
        return low + (high - low) * t;
    }

    /** Затухающая пружина в замкнутой форме: положение и скорость известны в любой момент. */
    static springAt({ x, v, target, w, z }, ms) {
        const decay = z * w;
        const freq = w * Math.sqrt(1 - z * z);
        const offset = x - target;
        const swing = (v + decay * offset) / freq;
        const t = ms / 1000;
        const fade = Math.exp(-decay * t);
        const cos = Math.cos(freq * t);
        const sin = Math.sin(freq * t);
        return {
            x: target + fade * (offset * cos + swing * sin),
            v: fade * (v * cos - (decay * swing + freq * offset) * sin),
        };
    }

    /** Сколько мс пружина ещё заметна. */
    static lifeOf({ x, v, target, w, z }) {
        const decay = z * w;
        const offset = x - target;
        const swing = (v + decay * offset) / (w * Math.sqrt(1 - z * z));
        const size = Math.hypot(offset, swing);
        return size > BALLOON_BOUNCE.still ? (Math.log(size / BALLOON_BOUNCE.still) / decay) * 1000 : 0;
    }

    /** Та же пружина с этого момента: положение и скорость сохраняются, меняется цель, настройка и скорость на толчок. */
    static nudge(spring, now, { target = spring.target, hz, ratio = spring.z, kick = 0 } = {}) {
        const { x, v } = BalloonBounce.springAt(spring, now - spring.at);
        return { x, v: v + kick, target, w: hz ? hz * 2 * Math.PI : spring.w, z: ratio, at: now };
    }
}
