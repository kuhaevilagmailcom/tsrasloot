/**
 * Вся Башня на одном холсте WebGL. На экране один слой вместо полусотни, поэтому кадры на телефоне не ждут растр и компоновку.
 * Спрайты из готовых листов идут одним буфером, новый вызов рисования только при смене листа или наложения, в покое кадров нет.
 * Кадры и времена те же, что в element.animate(): куски сцены переносят значения из tower.js и tower.css как есть. Договор кусков: devtools/TOWER-CANVAS.md.
 */

const TOWER_SCENE_FLOATS = 8;
const TOWER_SCENE_FIRST_QUADS = 256;
// Ожидание задержки дольше этого идёт таймером, а не пустыми кадрами, и таймер будит чуть раньше её конца
const TOWER_SCENE_SLEEP_MS = 32;
const TOWER_SCENE_EARLY_MS = 20;
// Номера полей в наборе значений спрайта на кадр
const TOWER_SCENE_FIELDS = { alpha: 0, opacity: 0, x: 1, y: 2, w: 3, h: 4, shiftX: 5, shiftY: 6, scaleX: 7, scaleY: 8, rotate: 9, skewX: 10, cutX: 11, cutY: 12, cutW: 13, cutH: 14 };
const TOWER_SCENE_FIELD_COUNT = 15;
const TOWER_SCENE_EASES = {
    ease: [0.25, 0.1, 0.25, 1],
    'ease-in': [0.42, 0, 1, 1],
    'ease-out': [0, 0, 0.58, 1],
    'ease-in-out': [0.42, 0, 0.58, 1],
};
const TOWER_SCENE_CURVES = new Map();
const TOWER_SCENE_VERTEX = `
    attribute vec2 place;
    attribute vec2 spot;
    attribute vec4 shade;
    uniform vec2 scale;
    varying vec2 uv;
    varying vec4 tint;
    void main() {
        uv = spot;
        tint = shade;
        gl_Position = vec4(place.x * scale.x - 1.0, 1.0 - place.y * scale.y, 0.0, 1.0);
    }`;
const TOWER_SCENE_FRAGMENT = `
    precision highp float;
    uniform sampler2D art;
    varying vec2 uv;
    varying vec4 tint;
    void main() {
        gl_FragColor = texture2D(art, uv) * tint;
    }`;

function towerSceneCubic(x1, y1, x2, y2) {
    const axis = (a, b, t) => ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t;
    const slope = (a, b, t) => 3 * (1 - 3 * b + 3 * a) * t * t + 2 * (3 * b - 6 * a) * t + 3 * a;
    return (x) => {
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
    };
}

function towerSceneSteps(count) {
    return x => Math.min(1, Math.max(0, Math.floor(x * count) / count));
}

function towerSceneParseCurve(text) {
    if (TOWER_SCENE_EASES[text]) return towerSceneCubic(...TOWER_SCENE_EASES[text]);
    if (text === 'step-end') return towerSceneSteps(1);
    const steps = /^steps\(\s*(\d+)\s*(?:,\s*(?:end|jump-end)\s*)?\)$/.exec(text);
    if (steps) return towerSceneSteps(Number(steps[1]));
    const points = /^cubic-bezier\(/.test(text) ? text.match(/-?[\d.]+/g) : null;
    if (points?.length === 4) return towerSceneCubic(...points.map(Number));
    console.warn('[Tower] холст: нет такой кривой:', text);
    return null;
}

/** null значит линейно: на каждом кадре это на вызов функции меньше. */
function towerSceneCurve(text) {
    if (!text || text === 'linear') return null;
    if (!TOWER_SCENE_CURVES.has(text)) TOWER_SCENE_CURVES.set(text, towerSceneParseCurve(String(text).trim()));
    return TOWER_SCENE_CURVES.get(text);
}

function towerSceneLength(text, size) {
    if (!text) return 0;
    return text.endsWith('%') ? parseFloat(text) * size / 100 : parseFloat(text);
}

/** Строка transform в поля спрайта. Значение ровно одно на каждое поле: чего нет в строке, то в покое, как none у CSS. */
function towerSceneReadTransform(text, sprite, put) {
    let shiftX = 0;
    let shiftY = 0;
    let rotate = 0;
    let scaleX = 1;
    let scaleY = 1;
    let skewX = 0;
    // Спрайт хранит порядок translate rotate scale skewX, а перенос после поворота или масштаба идёт по уже изменённым осям
    const move = (dx, dy) => {
        const turn = rotate * Math.PI / 180;
        shiftX += Math.cos(turn) * dx * scaleX - Math.sin(turn) * dy * scaleY;
        shiftY += Math.sin(turn) * dx * scaleX + Math.cos(turn) * dy * scaleY;
    };
    for (const [, name, inside] of String(text).matchAll(/([a-zA-Z0-9]+)\(([^)]*)\)/g)) {
        const [first, second] = inside.trim().split(/[\s,]+/);
        if (name === 'translate') move(towerSceneLength(first, sprite.w), towerSceneLength(second, sprite.h));
        else if (name === 'translateX') move(towerSceneLength(first, sprite.w), 0);
        else if (name === 'translateY') move(0, towerSceneLength(first, sprite.h));
        else if (name === 'rotate') rotate += parseFloat(first);
        else if (name === 'scale') {
            scaleX *= parseFloat(first);
            scaleY *= parseFloat(second ?? first);
        } else if (name === 'scaleX') scaleX *= parseFloat(first);
        else if (name === 'scaleY') scaleY *= parseFloat(first);
        else if (name === 'skewX') skewX += parseFloat(first);
        else console.warn('[Tower] холст: нет такой функции в transform:', name);
    }
    put(TOWER_SCENE_FIELDS.shiftX, shiftX);
    put(TOWER_SCENE_FIELDS.shiftY, shiftY);
    put(TOWER_SCENE_FIELDS.rotate, rotate);
    put(TOWER_SCENE_FIELDS.scaleX, scaleX);
    put(TOWER_SCENE_FIELDS.scaleY, scaleY);
    put(TOWER_SCENE_FIELDS.skewX, skewX);
}

function towerSceneReadFrame(frame, sprite, put) {
    Object.keys(frame).forEach((key) => {
        const value = frame[key];
        if (key === 'offset' || key === 'easing' || value === undefined || value === null) return;
        if (key === 'transform') towerSceneReadTransform(value, sprite, put);
        else if (key in TOWER_SCENE_FIELDS) put(TOWER_SCENE_FIELDS[key], Number(value));
        else console.warn('[Tower] холст: нет такого поля в кадре:', key);
    });
}

/** Кадры столбцами, как { opacity: [0, 0, 1], offset: [0, 0.72, 1] } в tower.js, в обычный список. */
function towerSceneZip(table) {
    const columns = Object.entries(table);
    const count = Math.max(0, ...columns.map(([, column]) => (Array.isArray(column) ? column.length : 1)));
    const frames = [];
    for (let i = 0; i < count; i++) {
        const frame = {};
        columns.forEach(([key, column]) => {
            if (Array.isArray(column)) frame[key] = column[i];
            else if (key === 'easing' || i === count - 1) frame[key] = column;
        });
        frames.push(frame);
    }
    return frames;
}

/** Кадры без offset делят промежуток поровну, как в element.animate(). Единственный кадр без offset стоит на 1. */
function towerSceneOffsets(frames) {
    const at = frames.map(frame => frame.offset ?? undefined);
    if (!at.length) return at;
    at[at.length - 1] ??= 1;
    at[0] ??= 0;
    let from = 0;
    for (let i = 1; i < at.length; i++) {
        if (at[i] === undefined) continue;
        for (let j = from + 1; j < i; j++) at[j] = at[from] + (at[i] - at[from]) * (j - from) / (i - from);
        from = i;
    }
    return at;
}

/** У каждого поля свой ряд кадров: как в element.animate(), поле идёт только через те кадры, где оно есть, и кривая берётся с его же кадра. */
function towerSceneTracks(sprite, frames) {
    const list = Array.isArray(frames) ? frames : towerSceneZip(frames || {});
    const offsets = towerSceneOffsets(list);
    const tracks = new Map();
    list.forEach((frame, index) => {
        const ease = towerSceneCurve(frame.easing);
        towerSceneReadFrame(frame, sprite, (field, value) => {
            if (!tracks.has(field)) tracks.set(field, { field, at: [], value: [], ease: [] });
            const track = tracks.get(field);
            track.at.push(offsets[index]);
            track.value.push(value);
            track.ease.push(ease);
        });
    });
    // Поле без кадра на 0 или 1 берёт значение снизу, это неявный кадр element.animate(). NaN значит именно это
    tracks.forEach((track) => {
        if (track.at[0] > 0) {
            track.at.unshift(0);
            track.value.unshift(NaN);
            track.ease.unshift(null);
        }
        if (track.at[track.at.length - 1] < 1) {
            track.at.push(1);
            track.value.push(NaN);
            track.ease.push(null);
        }
    });
    return [...tracks.values()];
}

/** Почти отсортированный список проходит за один проход и без выделения памяти, а z можно менять прямо в поле. */
function towerSceneSort(list) {
    for (let i = 1; i < list.length; i++) {
        const item = list[i];
        let at = i - 1;
        while (at >= 0 && (list[at].z > item.z || (list[at].z === item.z && list[at].order > item.order))) {
            list[at + 1] = list[at];
            at--;
        }
        list[at + 1] = item;
    }
}

function towerSceneDrop(list, item) {
    const at = list.indexOf(item);
    if (at >= 0) list.splice(at, 1);
}

function towerSceneShader(gl, type, source) {
    const unit = gl.createShader(type);
    gl.shaderSource(unit, source);
    gl.compileShader(unit);
    if (!gl.getShaderParameter(unit, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(unit));
    return unit;
}

function towerSceneVertex(list, at, x, y, u, v, red, green, blue, alpha) {
    list[at] = x;
    list[at + 1] = y;
    list[at + 2] = u;
    list[at + 3] = v;
    list[at + 4] = red;
    list[at + 5] = green;
    list[at + 6] = blue;
    list[at + 7] = alpha;
}

/** Обещания finished и их обёртки (Promise.all, async) доходят до подписчика за несколько шагов очереди. Всё это ещё в том же кадре. */
async function towerSceneDrain() {
    for (let i = 0; i < 4; i++) await null;
}

class TowerSceneSprite {
    constructor(scene, name, order) {
        Object.assign(this, {
            scene, name: name ?? null, order, motions: [], live: scene.ok,
            x: 0, y: 0, w: 0, h: 0, z: 0, baseAlpha: 1, visible: true,
            rotate: 0, scaleX: 1, scaleY: 1, skewX: 0, shiftX: 0, shiftY: 0, originX: 0.5, originY: 0.5,
            cut: null, color: null, add: false,
        });
    }

    /** Запись задаёт базовое значение, как стиль элемента, а чтение даёт видимое сейчас: с него финал начинает угасание после cancel(). */
    get alpha() {
        return this.scene.current(this, 'alpha');
    }

    set alpha(value) {
        this.baseAlpha = value;
    }
}

class TowerSceneMotion {
    constructor(scene, sprite, frames, options) {
        const timing = typeof options === 'number' ? { duration: options } : options || {};
        const duration = Number(timing.duration) || 0;
        const iterations = timing.iterations ?? 1;
        this.scene = scene;
        this.sprite = sprite;
        this.tracks = towerSceneTracks(sprite, frames);
        this.mask = this.tracks.reduce((mask, track) => mask | (1 << track.field), 0);
        this.delay = timing.delay || 0;
        this.duration = duration;
        this.endAt = this.delay + (duration ? duration * iterations : 0);
        this.rate = timing.playbackRate > 0 ? timing.playbackRate : 1;
        this.ease = towerSceneCurve(timing.easing);
        this.back = timing.fill === 'backwards' || timing.fill === 'both';
        this.forward = timing.fill === 'forwards' || timing.fill === 'both';
        this.start = -1;
        this.endsAt = 0;
        this.progress = NaN;
        this.playState = 'running';
        this.onfinish = null;
        this.oncancel = null;
        this.finished = new Promise((resolve, reject) => {
            this._resolve = resolve;
            this._reject = reject;
        });
        // Как в браузере: отмена, которую никто не ждёт, не шумит в консоли
        this.finished.catch(() => {});
    }

    /** Доля анимации после общей кривой или NaN, если сейчас анимация на спрайт не влияет. */
    sample(local) {
        let share = 1;
        if (local < this.delay) {
            if (!this.back) return NaN;
            share = 0;
        } else if (local >= this.endAt) {
            if (!this.forward) return NaN;
        } else {
            share = ((local - this.delay) / this.duration) % 1;
        }
        return this.ease ? this.ease(share) : share;
    }

    apply(fields) {
        const { tracks, progress } = this;
        for (let t = 0; t < tracks.length; t++) {
            const { field, at, value, ease } = tracks[t];
            const last = at.length - 2;
            let index = 0;
            while (index < last && progress >= at[index + 1]) index++;
            const span = at[index + 1] - at[index];
            let q = span > 0 ? (progress - at[index]) / span : 1;
            if (ease[index]) q = ease[index](q);
            const from = Number.isNaN(value[index]) ? fields[field] : value[index];
            const to = Number.isNaN(value[index + 1]) ? fields[field] : value[index + 1];
            fields[field] = from + (to - from) * q;
        }
    }

    cancel() {
        if (this.playState === 'idle') return;
        const running = this.playState === 'running';
        this.playState = 'idle';
        this.progress = NaN;
        this.scene._forget(this);
        if (running) this._reject(new DOMException('Анимация отменена', 'AbortError'));
        queueMicrotask(() => this.oncancel?.({ target: this }));
    }
}

class TowerScene {
    /**
     * @param {HTMLCanvasElement} canvas - после destroy холст нужен новый: контекст на этом потерян насовсем
     * @param {{ width: number, height: number, density: number, onLost?: Function }} options - размеры в CSS px, onLost: контекст потерян, мост откатывается на DOM
     */
    constructor(canvas, { width, height, density, onLost }) {
        this.canvas = canvas;
        this.onLost = onLost;
        this.width = width;
        this.height = height;
        this.density = density;
        this.pixelX = density;
        this.pixelY = density;
        this.ok = false;
        this.destroyed = false;
        this.gl = null;
        this.sheets = new Map();
        this.regions = new Map();
        this.missing = new Set();
        this.solid = null;
        this.sprites = [];
        this.made = 0;
        this.motions = [];
        this.finishing = [];
        this.fields = new Float64Array(TOWER_SCENE_FIELD_COUNT);
        this.frameId = 0;
        this.timer = 0;
        this.wakeAt = 0;
        this.dirty = false;
        this.paused = false;
        this.bound = null;
        this.additive = false;
        this.capacity = 0;
        this.vertices = null;
        this.view = null;
        this.viewQuads = 0;
        this.batchStart = [];
        this.batchSheet = [];
        this.batchAdd = [];
        this._tick = this._tick.bind(this);
        this._wake = this._wake.bind(this);
        this._contextLost = this._contextLost.bind(this);
        try {
            this._setup();
            this.ok = true;
        } catch (error) {
            console.warn('[Tower] холст:', error.message);
        }
    }

    get running() {
        return this.motions.length > 0;
    }

    _setup() {
        const { canvas } = this;
        const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
        if (!gl) throw new Error('нет WebGL');
        this.gl = gl;
        canvas.addEventListener('webglcontextlost', this._contextLost);

        this.program = gl.createProgram();
        gl.attachShader(this.program, towerSceneShader(gl, gl.VERTEX_SHADER, TOWER_SCENE_VERTEX));
        gl.attachShader(this.program, towerSceneShader(gl, gl.FRAGMENT_SHADER, TOWER_SCENE_FRAGMENT));
        gl.linkProgram(this.program);
        if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(this.program));
        gl.useProgram(this.program);
        this.scaleUniform = gl.getUniformLocation(this.program, 'scale');
        this.maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE);

        this.vertexBuffer = gl.createBuffer();
        this.indexBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.vertexBuffer);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);
        const stride = TOWER_SCENE_FLOATS * 4;
        [['place', 2, 0], ['spot', 2, 8], ['shade', 4, 16]].forEach(([name, size, offset]) => {
            const location = gl.getAttribLocation(this.program, name);
            gl.enableVertexAttribArray(location);
            gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset);
        });
        this._grow(TOWER_SCENE_FIRST_QUADS);

        // Холст и картинка умножаются на альфу при загрузке. У ImageBitmap эти настройки не действуют, он должен быть создан с premultiplyAlpha: 'premultiply'
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        const white = { texture: this._texture(), width: 1, height: 1 };
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
        this.solid = { sheet: white, x: 0, y: 0, w: 1, h: 1 };

        // Как у CSS: лист уже с умноженной альфой, поэтому на краях нет ореолов
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.clearColor(0, 0, 0, 0);
        this._fit();
        if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) throw new Error('ошибка WebGL');
    }

    _texture() {
        const { gl } = this;
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        this.bound = null;
        return texture;
    }

    _grow(need) {
        const { gl } = this;
        this.capacity = Math.max(need, this.capacity * 2);
        this.vertices = new Float32Array(this.capacity * 4 * TOWER_SCENE_FLOATS);
        const indices = new Uint16Array(this.capacity * 6);
        for (let i = 0; i < this.capacity; i++) {
            const corner = i * 4;
            indices.set([corner, corner + 1, corner + 2, corner, corner + 2, corner + 3], i * 6);
        }
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
        gl.bufferData(gl.ARRAY_BUFFER, this.vertices.byteLength, gl.DYNAMIC_DRAW);
        this.viewQuads = 0;
    }

    /** Возвращает true, если буфер рисования сменил размер и теперь пуст. */
    _fit() {
        const { canvas, gl, width, height, density } = this;
        const pixelWidth = Math.max(1, Math.round(width * density));
        const pixelHeight = Math.max(1, Math.round(height * density));
        this.pixelX = width > 0 ? pixelWidth / width : density;
        this.pixelY = height > 0 ? pixelHeight / height : density;
        // Поле меняет высоту в каждой партии, а новый буфер это рывок на видеочипе. Поэтому по высоте буфер только растёт: кадр лежит в его верхней части, низ обрезает object-fit в tower.css
        const bufferHeight = canvas.width === pixelWidth ? Math.max(canvas.height, pixelHeight) : pixelHeight;
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        const changed = canvas.width !== pixelWidth || canvas.height !== bufferHeight;
        if (changed) {
            canvas.width = pixelWidth;
            canvas.height = bufferHeight;
        }
        gl.viewport(0, bufferHeight - pixelHeight, pixelWidth, pixelHeight);
        gl.uniform2f(this.scaleUniform, 2 / pixelWidth, 2 / pixelHeight);
        return changed;
    }

    /** source: ImageBitmap, HTMLCanvasElement или HTMLImageElement. Повторное имя заменяет лист. Закрыть исходник дело вызывающего. */
    addTexture(name, source) {
        if (!this.ok) return false;
        const { gl } = this;
        const width = source.naturalWidth || source.width;
        const height = source.naturalHeight || source.height;
        if (width > this.maxTexture || height > this.maxTexture) {
            console.warn('[Tower] холст: лист больше текстуры:', name, width, height);
            return false;
        }
        let sheet = this.sheets.get(name);
        if (sheet) {
            gl.bindTexture(gl.TEXTURE_2D, sheet.texture);
        } else {
            sheet = { texture: this._texture(), width, height };
            this.sheets.set(name, sheet);
        }
        this.bound = sheet;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        sheet.width = width;
        sheet.height = height;
        this._putRegion(name, { sheet, x: 0, y: 0, w: width, h: height });
        return true;
    }

    addRegion(name, sheetName, { x, y, w, h }) {
        const sheet = this.sheets.get(sheetName);
        if (!sheet) {
            console.warn('[Tower] холст: нет листа:', sheetName);
            return;
        }
        this._putRegion(name, { sheet, x, y, w, h });
    }

    _putRegion(name, region) {
        this.regions.set(name, region);
        if (this.missing.delete(name)) this.invalidate();
    }

    hasTexture(name) {
        return this.regions.has(name);
    }

    /** options может быть null: у карты вывеска и маяк бывают null, такой спрайт просто не виден. */
    sprite(name, options) {
        const sprite = new TowerSceneSprite(this, name, this.made++);
        Object.entries(options || {}).forEach(([key, value]) => {
            if (value !== undefined) sprite[key] = value;
        });
        if (this.ok) {
            this.sprites.push(sprite);
            this.invalidate();
        }
        return sprite;
    }

    /** Видимое сейчас значение поля с учётом анимаций, имена как в кадрах: shiftY, cutW. Нужно, чтобы продолжить движение с того же места после cancel(). */
    current(sprite, name) {
        this._read(sprite);
        return this.fields[TOWER_SCENE_FIELDS[name]];
    }

    /** Анимации спрайта отменяются, как motion.cancel(): finished отклоняется, onfinish не будет. */
    remove(sprite) {
        if (!sprite?.live) return;
        sprite.live = false;
        sprite.motions.slice().forEach(motion => motion.cancel());
        towerSceneDrop(this.sprites, sprite);
        this.invalidate();
    }

    /** Отсчёт идёт с первого кадра после вызова, как у браузера: всё начатое в одной задаче стартует вместе, а долгая задача не съедает начало. */
    animate(sprite, frames, options) {
        const motion = new TowerSceneMotion(this, sprite, frames, options);
        if (!this.ok || !sprite.live) {
            motion.cancel();
            return motion;
        }
        sprite.motions.push(motion);
        this.motions.push(motion);
        this._schedule();
        return motion;
    }

    _forget(motion) {
        towerSceneDrop(motion.sprite.motions, motion);
        towerSceneDrop(this.motions, motion);
        this.invalidate();
    }

    invalidate() {
        if (!this.ok) return;
        this.dirty = true;
        this._schedule();
    }

    resize(width, height, density) {
        this.width = width;
        this.height = height;
        this.density = density;
        if (!this.ok) return;
        this._fit();
        // Вызов идёт из кадра: без рисунка прямо сейчас он показал бы пустой буфер или прежний кадр в новом размере
        this._render();
        this.invalidate();
    }

    /** Как у браузера на скрытой странице: кадров нет, время анимаций идёт. На возврате дошедшие до конца закончатся разом, в обычном порядке. */
    pause() {
        this.paused = true;
        this._stop();
    }

    resume() {
        this.paused = false;
        this.invalidate();
    }

    destroy() {
        if (this.destroyed) return;
        this.destroyed = true;
        this.canvas.removeEventListener('webglcontextlost', this._contextLost);
        this._retire();
        this.sprites.length = 0;
        const { gl } = this;
        if (gl) {
            this.sheets.forEach(sheet => gl.deleteTexture(sheet.texture));
            if (this.solid) gl.deleteTexture(this.solid.sheet.texture);
            gl.deleteBuffer(this.vertexBuffer);
            gl.deleteBuffer(this.indexBuffer);
            gl.deleteProgram(this.program);
        }
        this.sheets.clear();
        this.regions.clear();
        this.canvas.width = 1;
        this.canvas.height = 1;
        gl?.getExtension('WEBGL_lose_context')?.loseContext();
    }

    _contextLost(event) {
        event.preventDefault();
        if (!this.ok) return;
        this._retire();
        this.onLost?.();
    }

    /** Рисовать больше нечем и незачем: цепочки на finished обрываются, откат на DOM ведёт мост. */
    _retire() {
        this.ok = false;
        this._stop();
        this.sprites.forEach((sprite) => {
            sprite.live = false;
            sprite.motions.slice().forEach(motion => motion.cancel());
        });
    }

    _stop() {
        cancelAnimationFrame(this.frameId);
        clearTimeout(this.timer);
        this.frameId = 0;
        this.timer = 0;
    }

    _schedule() {
        if (!this.ok || this.paused || this.frameId) return;
        clearTimeout(this.timer);
        this.timer = 0;
        this.frameId = requestAnimationFrame(this._tick);
    }

    _wake() {
        this.timer = 0;
        this._schedule();
    }

    _tick(now) {
        this.frameId = 0;
        this._advance(now);
        if (this.finishing.length) this._settle(now);
        else this._paint(now);
    }

    /** Время всех идущих анимаций на этот кадр. Рисунок нужен, только если у какой-то из них изменилась доля. */
    _advance(now) {
        const { motions } = this;
        let keep = 0;
        let wake = Infinity;
        for (let i = 0; i < motions.length; i++) {
            const motion = motions[i];
            if (motion.start < 0) motion.start = now;
            const local = (now - motion.start) * motion.rate;
            const progress = motion.sample(local);
            if (!Object.is(progress, motion.progress)) {
                motion.progress = progress;
                this.dirty = true;
            }
            if (local >= motion.endAt) {
                this._finishMotion(motion);
                continue;
            }
            motions[keep++] = motion;
            const moves = local < motion.delay ? motion.start + motion.delay / motion.rate : now;
            if (moves < wake) wake = moves;
        }
        motions.length = keep;
        this.wakeAt = wake;
    }

    /** Без fill анимация сходит со спрайта. С fill остаётся, а целиком перекрытые ею снимаются, как в браузере: иначе у кабины лифта их копились бы десятки. */
    _finishMotion(motion) {
        motion.playState = 'finished';
        motion.endsAt = motion.start + motion.endAt / motion.rate;
        this.finishing.push(motion);
        this.dirty = true;
        const stack = motion.sprite.motions;
        if (!motion.forward) {
            towerSceneDrop(stack, motion);
            return;
        }
        for (let i = stack.indexOf(motion) - 1; i >= 0; i--) {
            if (stack[i].playState === 'finished' && !(stack[i].mask & ~motion.mask)) stack.splice(i, 1);
        }
    }

    /** Как в браузере: сначала обещания finished, затем onfinish от раннего конца к позднему и только потом рисунок, иначе снятый в onfinish спрайт мелькнёт на кадр. */
    async _settle(now) {
        const list = this.finishing;
        this.finishing = [];
        list.sort((a, b) => a.endsAt - b.endsAt);
        list.forEach(motion => motion._resolve(motion));
        await towerSceneDrain();
        list.forEach((motion) => {
            try {
                motion.onfinish?.({ target: motion });
            } catch (error) {
                console.error(error);
            }
        });
        await towerSceneDrain();
        if (!this.ok) return;
        // Начатое в onfinish уже в этом кадре стоит в своём начале, а не показывает спрайт без анимации
        this._advance(now);
        this._paint(now);
    }

    _paint(now) {
        if (this.dirty) {
            this.dirty = false;
            this._render();
        }
        if (!this.ok || this.paused) return;
        const waiting = this.motions.length > 0;
        if (this.finishing.length || (waiting && this.wakeAt - now <= TOWER_SCENE_SLEEP_MS)) {
            this._schedule();
        } else if (waiting && !this.frameId && !this.timer) {
            this.timer = setTimeout(this._wake, this.wakeAt - now - TOWER_SCENE_EARLY_MS);
        }
    }

    _render() {
        const { gl, sprites } = this;
        if (sprites.length > this.capacity) this._grow(sprites.length);
        towerSceneSort(sprites);
        let quads = 0;
        let batches = 0;
        let sheet = null;
        let additive = false;
        for (let i = 0; i < sprites.length; i++) {
            const sprite = sprites[i];
            if (!sprite.visible) continue;
            const region = sprite.name === null ? this.solid : this.regions.get(sprite.name);
            if (!region) {
                this._miss(sprite.name);
                continue;
            }
            this._read(sprite);
            if (!this._quad(sprite, region, quads)) continue;
            const add = Boolean(sprite.add);
            if (!batches || region.sheet !== sheet || add !== additive) {
                sheet = region.sheet;
                additive = add;
                this.batchStart[batches] = quads;
                this.batchSheet[batches] = sheet;
                this.batchAdd[batches] = add;
                batches++;
            }
            quads++;
        }

        gl.clear(gl.COLOR_BUFFER_BIT);
        if (!quads) return;
        // bufferSubData в WebGL 1 берёт массив целиком. Вид пересоздаётся только при смене числа спрайтов, а не на каждый кадр
        if (quads !== this.viewQuads) {
            this.viewQuads = quads;
            this.view = this.vertices.subarray(0, quads * 4 * TOWER_SCENE_FLOATS);
        }
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.view);
        for (let i = 0; i < batches; i++) {
            const first = this.batchStart[i];
            const end = i + 1 < batches ? this.batchStart[i + 1] : quads;
            this._use(this.batchSheet[i], this.batchAdd[i]);
            gl.drawElements(gl.TRIANGLES, (end - first) * 6, gl.UNSIGNED_SHORT, first * 12);
        }
    }

    _miss(name) {
        if (this.missing.has(name)) return;
        this.missing.add(name);
        console.warn('[Tower] холст: нет рисунка:', name);
    }

    _use(sheet, add) {
        const { gl } = this;
        if (this.bound !== sheet) {
            this.bound = sheet;
            gl.bindTexture(gl.TEXTURE_2D, sheet.texture);
        }
        if (this.additive !== add) {
            this.additive = add;
            // Альфа холста не растёт: цвет прибавляется и к тому, что лежит под холстом на странице
            if (add) gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
            else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        }
    }

    /** Значения спрайта на этот кадр: поля и поверх них анимации в порядке создания, поздняя перекрывает раннюю. Поля спрайта не меняются. */
    _read(sprite) {
        const { fields } = this;
        const { cut, motions } = sprite;
        fields[0] = sprite.baseAlpha;
        fields[1] = sprite.x;
        fields[2] = sprite.y;
        fields[3] = sprite.w;
        fields[4] = sprite.h;
        fields[5] = sprite.shiftX;
        fields[6] = sprite.shiftY;
        fields[7] = sprite.scaleX;
        fields[8] = sprite.scaleY;
        fields[9] = sprite.rotate;
        fields[10] = sprite.skewX;
        fields[11] = cut ? cut.x : 0;
        fields[12] = cut ? cut.y : 0;
        fields[13] = cut ? cut.w : 1;
        fields[14] = cut ? cut.h : 1;
        for (let i = 0; i < motions.length; i++) {
            if (!Number.isNaN(motions[i].progress)) motions[i].apply(fields);
        }
    }

    /** Четыре вершины спрайта в пикселях буфера. false: на этом кадре его не видно. */
    _quad(sprite, region, slot) {
        const { fields, pixelX, pixelY, vertices } = this;
        const alpha = Math.min(fields[0], 1);
        const cutLeft = Math.max(fields[11], 0);
        const cutTop = Math.max(fields[12], 0);
        const cutRight = Math.min(fields[11] + fields[13], 1);
        const cutBottom = Math.min(fields[12] + fields[14], 1);
        if (!(alpha > 0 && cutRight > cutLeft && cutBottom > cutTop)) return false;

        // Прямоугольник стоит на целых пикселях экрана, как у раскладки браузера: иначе лист пиксель в пиксель мылится. Сдвиг, поворот и масштаб идут поверх без округления
        const left = Math.round(fields[1] * pixelX);
        const top = Math.round(fields[2] * pixelY);
        const wide = Math.round((fields[1] + fields[3]) * pixelX) - left;
        const tall = Math.round((fields[2] + fields[4]) * pixelY) - top;
        if (!wide || !tall) return false;

        const { originX, originY, color } = sprite;
        const spanLeft = wide * (cutLeft - originX);
        const spanRight = wide * (cutRight - originX);
        const spanTop = tall * (cutTop - originY);
        const spanBottom = tall * (cutBottom - originY);
        const lean = fields[10] ? Math.tan(fields[10] * Math.PI / 180) : 0;
        const scaleX = fields[7];
        const scaleY = fields[8];
        const x0 = (spanLeft + lean * spanTop) * scaleX;
        const x1 = (spanRight + lean * spanTop) * scaleX;
        const x2 = (spanRight + lean * spanBottom) * scaleX;
        const x3 = (spanLeft + lean * spanBottom) * scaleX;
        const upper = spanTop * scaleY;
        const lower = spanBottom * scaleY;
        const turn = fields[9] * Math.PI / 180;
        const cos = turn ? Math.cos(turn) : 1;
        const sin = turn ? Math.sin(turn) : 0;
        const pivotX = left + wide * originX + fields[5] * pixelX;
        const pivotY = top + tall * originY + fields[6] * pixelY;

        const { sheet } = region;
        const u0 = (region.x + region.w * cutLeft) / sheet.width;
        const u1 = (region.x + region.w * cutRight) / sheet.width;
        const v0 = (region.y + region.h * cutTop) / sheet.height;
        const v1 = (region.y + region.h * cutBottom) / sheet.height;

        // Цвет на выходе шейдера с умноженной альфой, как и лист
        const solid = sprite.name === null && color;
        const opacity = solid ? alpha * (color[3] ?? 1) : alpha;
        const red = solid ? color[0] * opacity : opacity;
        const green = solid ? color[1] * opacity : opacity;
        const blue = solid ? color[2] * opacity : opacity;

        const step = TOWER_SCENE_FLOATS;
        const at = slot * 4 * step;
        towerSceneVertex(vertices, at, pivotX + cos * x0 - sin * upper, pivotY + sin * x0 + cos * upper, u0, v0, red, green, blue, opacity);
        towerSceneVertex(vertices, at + step, pivotX + cos * x1 - sin * upper, pivotY + sin * x1 + cos * upper, u1, v0, red, green, blue, opacity);
        towerSceneVertex(vertices, at + step * 2, pivotX + cos * x2 - sin * lower, pivotY + sin * x2 + cos * lower, u1, v1, red, green, blue, opacity);
        towerSceneVertex(vertices, at + step * 3, pivotX + cos * x3 - sin * lower, pivotY + sin * x3 + cos * lower, u0, v1, red, green, blue, opacity);
        return true;
    }
}
