/**
 * Рисунки Башни для холста. Каждый файл из assets/tower/ один раз рисуется в лист текстур при плотности экрана, дальше видеокарта только копирует его пиксели.
 * Покоящееся здание собирается в один лист по тем же слоям, что и tower.css: в покое это один спрайт вместо десятков слоёв.
 * Договор с остальными кусками в devtools/TOWER-CANVAS.md.
 */

const TOWER_SHEET_MAX = 4096;
const TOWER_SHEET_PAD = 2;
// Проба пустого рисунка: столько точек на сторону, этого хватает на самый редкий рисунок
const TOWER_SHEET_PROBE = 32;
// Столько работы подряд, затем пауза: длинная задача держала бы кадры
const TOWER_SHEET_SLICE_MS = 10;
// Сколько рисунок ждёт сеть. Дольше он считается отказавшим, иначе зависший файл держал бы весь лист
const TOWER_SHEET_FETCH_MS = 15000;
const TOWER_SHEET_ASSETS = '/static/assets/tower/';

// Настройка, партия и итог дают три высоты секции и сменяются каждый раунд. При двух листах третья высота вытесняла бы следующую и каждый раз рисовалась заново
const TOWER_FACADE_KEEP = 3;
// Здание ждут сразу: пауза не длиннее этого, даже если браузер всё время занят
const TOWER_FACADE_WAIT_MS = 150;
const TOWER_FACADE_STALE = Symbol('facade-stale');

// Высоты рисунков крыши и низа до zoom, как flex-basis .tower-roof и .tower-ground
const TOWER_ROOF_H = 46;
const TOWER_GROUND_H = 35;

const TOWER_GRADIENT_STEPS = 6;

const TOWER_BRONZE_SHEEN = [['rgba(255, 240, 205, 0.14)', 0], ['rgba(255, 240, 205, 0)', 0.38], ['rgba(0, 0, 0, 0)', 0.62], ['rgba(0, 0, 0, 0.32)', 1]];
const TOWER_BRONZE = {
    base: [['#211b10', 0], ['#483c27', 0.14], ['#594d33', 0.22], ['#41361f', 0.32], ['#2b2417', 0.62], ['#3b3220', 0.84], ['#1c160c', 1]],
    sheen: TOWER_BRONZE_SHEEN,
};
const TOWER_PLATE_MID = {
    base: [['#2a2112', 0], ['#4e3f24', 0.14], ['#5c4b2e', 0.22], ['#4e3f22', 0.32], ['#362b18', 0.62], ['#473a20', 0.84], ['#241b0d', 1]],
    sheen: TOWER_BRONZE_SHEEN,
};
const TOWER_PLATE_TOP = {
    base: [['#322612', 0], ['#594422', 0.14], ['#614d2b', 0.22], ['#5c4720', 0.32], ['#443416', 0.62], ['#55431e', 0.84], ['#2c200c', 1]],
    sheen: [['rgba(255, 240, 205, 0.12)', 0], ['rgba(255, 240, 205, 0)', 0.38], ['rgba(0, 0, 0, 0)', 0.62], ['rgba(0, 0, 0, 0.32)', 1]],
};

function towerArtCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, height);
    return canvas;
}

/** На процессоре, как в _bakeOne: кривые считаются предсказуемо, видеопамять занимает только готовая текстура. */
function towerArtContext(canvas) {
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('[Tower] Canvas 2D is unavailable');
    return context;
}

/** Холст или готовая картинка: память отдаётся сразу. */
function towerArtFree(...canvases) {
    canvases.forEach((canvas) => {
        if (canvas.close) {
            canvas.close();
            return;
        }
        canvas.width = 0;
        canvas.height = 0;
    });
}

/**
 * Холст копит команды и рисует их разом, когда его прочитают. Без этого вся работа листа легла бы одной задачей на сотни миллисекунд в конце.
 * Чтение одной точки рисует накопленное здесь, в этой порции: так задача равна порции.
 */
function towerArtFlush(context) {
    context.getImageData(0, 0, 1, 1);
}

/**
 * Корень SVG получает точный размер в пикселях, а раскладка остаётся в CSS px: резиновый рисунок считает проценты от viewBox и держит те же px, что и на экране.
 * Без своего размера браузер разложил бы его по размеру холста, и все фигуры стали бы мельче в плотность раз, а часть WebView не нарисовала бы вовсе.
 */
function towerArtSized(text, layoutW, layoutH, pixelW, pixelH) {
    const root = text.match(/<svg\b[^>]*>/);
    if (!root) return null;
    const plain = root[0].replace(/\s(?:width|height|preserveAspectRatio)="[^"]*"/g, '');
    const view = /\sviewBox=/.test(plain) ? '' : ` viewBox="0 0 ${+layoutW.toFixed(3)} ${+layoutH.toFixed(3)}"`;
    const head = plain.replace(/>$/, ` width="${pixelW}" height="${pixelH}"${view} preserveAspectRatio="none">`);
    return text.replace(root[0], () => head);
}

function towerArtColor(text) {
    if (text === 'transparent') return [0, 0, 0, 0];
    if (text[0] === '#') {
        const value = parseInt(text.slice(1), 16);
        return [value >> 16, (value >> 8) & 255, value & 255, 1];
    }
    const parts = text.match(/[\d.]+/g).map(Number);
    return [parts[0], parts[1], parts[2], parts[3] ?? 1];
}

/** CSS ведёт цвет градиента вместе с прозрачностью, холст отдельно от неё: там, где прозрачность меняется, промежуток дробится на точки, посчитанные как в CSS. */
function towerArtStops(stops) {
    const out = [];
    let last = null;
    for (const [color, at] of stops) {
        const rgba = towerArtColor(color);
        if (last && at > last.at && rgba[3] !== last.rgba[3]) {
            const before = last;
            for (let step = 1; step < TOWER_GRADIENT_STEPS; step++) {
                const part = step / TOWER_GRADIENT_STEPS;
                const alpha = before.rgba[3] + (rgba[3] - before.rgba[3]) * part;
                const mix = index => Math.round((before.rgba[index] * before.rgba[3] * (1 - part) + rgba[index] * rgba[3] * part) / alpha);
                out.push([`rgba(${mix(0)}, ${mix(1)}, ${mix(2)}, ${alpha})`, before.at + (at - before.at) * part]);
            }
        }
        out.push([color, at]);
        last = { rgba, at };
    }
    return out;
}

/** linear-gradient(angle, stops) на коробке box. area: где он виден, если меньше коробки. Позиции точек это доли линии градиента. */
function towerArtFill(context, angle, box, stops, area = box) {
    const turn = angle * Math.PI / 180;
    const sin = Math.sin(turn);
    const cos = Math.cos(turn);
    const half = (Math.abs(box.w * sin) + Math.abs(box.h * cos)) / 2;
    const middleX = box.x + box.w / 2;
    const middleY = box.y + box.h / 2;
    const gradient = context.createLinearGradient(middleX - sin * half, middleY + cos * half, middleX + sin * half, middleY - cos * half);
    let floor = 0;
    for (const [color, at] of towerArtStops(stops)) {
        floor = Math.min(1, Math.max(floor, at));
        gradient.addColorStop(floor, color);
    }
    context.fillStyle = gradient;
    context.fillRect(area.x, area.y, area.w, area.h);
}

/** Контур скруглённого прямоугольника в текущий путь. Путь начинает и закрашивает вызывающий: так его можно сложить с другим контуром для evenodd. */
function towerArtRound(context, { x, y, w, h }, radius) {
    const r = Math.min(radius, w / 2, h / 2);
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
}

/** Размеры здания читаются с настоящих стилей: зависят от высоты экрана, а числа живут в tower.css. Без экрана игры значения как там. */
function towerFacadeMetrics(root = document) {
    const host = root.querySelector('.tower-game-wrapper .tower-window') || root.querySelector('.tower-game-wrapper');
    const style = host && getComputedStyle(host);
    const read = (name, fallback) => {
        const value = parseFloat(style?.getPropertyValue(name));
        return Number.isFinite(value) ? value : fallback;
    };
    const section = root.querySelector('.tower-game-wrapper .tower-grid-section');
    const panel = section ? parseFloat(getComputedStyle(section, '::before').borderTopLeftRadius) : NaN;
    return {
        k: read('--tower-art-k', 1),
        shaft: read('--tower-shaft', 20),
        ruler: read('--tower-ruler', 52),
        eave: read('--tower-eave', 3),
        gapL: read('--tower-gap-l', 8),
        gapR: read('--tower-gap-r', 12),
        padX: read('--tower-window-pad-x', 4),
        rim: read('--tower-rim', 3.5),
        rimLow: read('--tower-rim-low', 5),
        radius: read('--tower-window-radius', 3),
        fieldRadius: (Number.isFinite(panel) ? panel : 24) - 1,
    };
}

function towerFacadeKey(map) {
    const box = ({ x, y, w, h }) => `${x},${y},${w},${h}`;
    return [
        map.metrics ? Object.values(map.metrics).join(',') : '',
        map.width,
        map.height,
        box(map.building),
        ...[...map.rows.values()].map(box),
        ...[...map.windows.values()].map(box),
    ].join('|');
}

class TowerSceneArt {
    /**
     * @param {TowerScene} scene
     * @param {number} density - плотность экрана
     */
    constructor(scene, density) {
        this.scene = scene;
        this.density = density;
        this.idle = null;
        this.names = new Set();       // куски, которые уже лежат в текстурах
        this.texts = new Map();       // адрес => обещание текста SVG
        this.sheetCount = 0;
        this.facades = [];            // раскладки здания в текстурах, последняя показана последней
        this.facadeRun = 0;           // новый вызов bakeFacade отменяет идущий
        this.lampsKey = '';           // с каким размером готовы вывеска и маяк
        this.probeContext = null;
        this.dead = false;
    }

    has(name) {
        return this.names.has(name);
    }

    /**
     * Готовит рисунки в листы. Отказ одного рисунка не мешает остальным: has(name) вернёт false.
     * @param {Array<{name: string, url: string, w: number, h: number, zoom?: number}>} manifests - w и h наибольший показ в CSS px, zoom для рисунка под CSS zoom
     * @param {{idle?: function(function): void, slice?: number}} options - idle(fn) зовёт fn, когда браузер свободен, slice: сколько мс работать подряд
     */
    async load(manifests, { idle, slice } = {}) {
        if (this.dead || this.scene.ok === false) return;
        this.idle = idle || this.idle;
        const pieces = this._pieces(manifests);
        const breathe = this._breather(idle, { slice });
        // Сеть параллельно, но семьдесят запросов одним шагом это уже задача
        for (const piece of pieces) {
            this._text(piece.url);
            await breathe();
        }
        for (const sheet of this._pack(pieces)) {
            if (this.dead) return;
            try {
                await this._paintSheet(sheet, breathe);
            } catch (error) {
                console.warn('[Tower] Art sheet:', error);
            }
        }
        pieces.forEach(piece => this.texts.delete(piece.url));
    }

    /**
     * Один лист покоящегося здания. Та же раскладка, что недавно, не рисуется заново и готова в этом же шаге.
     * Здание с дырой хуже DOM-версии, поэтому отказ любого рисунка здесь это исключение: мост откатится на DOM.
     * @param {object} map - карта размеров, см. devtools/TOWER-CANVAS.md
     * @param {{idle?: function(function): void, wait?: number, slice?: number}} options - wait: пауза не длиннее этого, 0 без предела
     * @returns {Promise<string|null>} имя куска для scene.sprite, null: вызов устарел, пришёл новый
     */
    async bakeFacade(map, { idle, wait = TOWER_FACADE_WAIT_MS, slice } = {}) {
        const run = ++this.facadeRun;
        const key = towerFacadeKey(map);
        const known = this.facades.findIndex(item => item.key === key);
        if (known !== -1) {
            const [item] = this.facades.splice(known, 1);
            this.facades.push(item);
            return item.name;
        }

        const breathe = this._breather(idle || this.idle, { wait, slice });
        const alive = async () => {
            await breathe();
            if (run !== this.facadeRun || this.dead) throw TOWER_FACADE_STALE;
        };
        const painter = new TowerFacadePainter(this, map, alive);
        try {
            const sheet = await painter.paint();
            const lamps = await painter.lamps(this.lampsKey);
            if (painter.missing.size) throw new Error(`[Tower] Facade art is missing: ${[...painter.missing].join(', ')}`);
            await alive();
            const name = this._storeFacade(key, sheet, painter);
            if (lamps) this._storeLamps(lamps);
            this.scene.invalidate();
            return name;
        } catch (error) {
            if (error === TOWER_FACADE_STALE) return null;
            throw error;
        } finally {
            painter.free();
        }
    }

    destroy() {
        this.dead = true;
        this.clear();
        this.texts.clear();
    }

    /** Всё нарисованное забыто: следующие load и bakeFacade рисуют заново. Идущий фасад отменяется. */
    clear() {
        this.facadeRun++;
        this.facades = [];
        this.names.clear();
        this.sheetCount = 0;
        this.lampsKey = '';
    }

    /** Что нужно знать о готовом, чтобы не рисовать его заново: сами листы лежат в хранилище, см. tower-scene-shelf.js. */
    state() {
        return { names: [...this.names], sheetCount: this.sheetCount, facades: this.facades, lampsKey: this.lampsKey };
    }

    /** Состояние прошлого сеанса. Запись могла оборваться: верим только тому, что нашлось среди кусков. */
    adopt({ names = [], sheetCount = 0, facades = [], lampsKey = '' }) {
        const has = name => this.scene.hasTexture(name);
        this.names = new Set(names.filter(has));
        this.sheetCount = sheetCount;
        this.facades = facades.filter(item => has(item.name));
        this.lampsKey = has('facade-sign') && has('facade-beacon') ? lampsKey : '';
    }

    /** Эти куски не прочитались: они нарисуются заново. */
    forget(regions) {
        regions.forEach(name => this.names.delete(name));
        this.facades = this.facades.filter(item => !regions.includes(item.name));
        if (regions.includes('facade-sign') || regions.includes('facade-beacon')) this.lampsKey = '';
    }

    // ===================================
    //  Листы рисунков
    // ===================================

    /** Снимает повторы. Одно имя: наибольший размер. Разные имена с одним рисунком и размером: один кусок на листе. */
    _pieces(manifests) {
        const wanted = new Map();
        for (const item of manifests || []) {
            if (!item?.name || !item.url || !(item.w > 0 && item.h > 0) || this.names.has(item.name)) continue;
            const same = wanted.get(item.name);
            if (same && same.url !== item.url) {
                console.warn('[Tower] Art name is taken:', item.name, item.url);
                continue;
            }
            wanted.set(item.name, same ? { ...same, w: Math.max(same.w, item.w), h: Math.max(same.h, item.h) } : item);
        }

        const limit = TOWER_SHEET_MAX - 2 * TOWER_SHEET_PAD;
        const pieces = new Map();
        for (const { name, url, w, h, zoom = 1 } of wanted.values()) {
            const shrink = Math.min(1, limit / (Math.max(w, h) * this.density));
            const pixels = value => Math.max(1, Math.ceil(value * this.density * shrink - 0.001));
            const pw = pixels(w);
            const ph = pixels(h);
            const key = `${url}|${pw}|${ph}|${zoom}`;
            if (!pieces.has(key)) pieces.set(key, { url, w, h, zoom, pw, ph, names: [] });
            pieces.get(key).names.push(name);
        }
        return [...pieces.values()];
    }

    /** Раскладка полками от высоких к низким. Лист не больше, чем нужно: его размер это память. */
    _pack(pieces) {
        const outer = value => value + 2 * TOWER_SHEET_PAD;
        let rest = [...pieces].sort((a, b) => b.ph - a.ph || b.pw - a.pw);
        const sheets = [];
        while (rest.length) {
            const area = rest.reduce((sum, piece) => sum + outer(piece.pw) * outer(piece.ph), 0);
            const widest = rest.reduce((most, piece) => Math.max(most, outer(piece.pw)), 0);
            const width = Math.min(TOWER_SHEET_MAX, Math.max(widest, Math.ceil(Math.sqrt(area * 1.2))));
            const shelves = [];
            const places = [];
            const left = [];
            let height = 0;
            for (const piece of rest) {
                let shelf = shelves.find(item => item.x + outer(piece.pw) <= width);
                if (!shelf && height + outer(piece.ph) <= TOWER_SHEET_MAX) {
                    shelf = { x: 0, y: height };
                    shelves.push(shelf);
                    height += outer(piece.ph);
                }
                if (!shelf) {
                    left.push(piece);
                    continue;
                }
                places.push({ piece, x: shelf.x + TOWER_SHEET_PAD, y: shelf.y + TOWER_SHEET_PAD });
                shelf.x += outer(piece.pw);
            }
            sheets.push({ width: shelves.reduce((most, shelf) => Math.max(most, shelf.x), 0), height, places });
            rest = left;
        }
        return sheets;
    }

    async _paintSheet({ width, height, places }, breathe) {
        const canvas = towerArtCanvas(width, height);
        try {
            const context = towerArtContext(canvas);
            const ready = [];
            for (const place of places) {
                if (this.dead) return;
                const { piece, x, y } = place;
                const image = await this._picture(piece.url, piece.w / piece.zoom, piece.h / piece.zoom, piece.pw, piece.ph);
                await breathe();
                if (this.dead) return;
                // Сначала отдельная картинка: проба прямо на листе копировала бы весь лист на каждый кусок
                const raster = image && await this._raster(image, piece.pw, piece.ph);
                if (this.dead) return;
                if (raster) {
                    context.drawImage(raster, x, y);
                    towerArtFlush(context);
                    towerArtFree(raster);
                    ready.push(place);
                } else {
                    console.warn('[Tower] Art is not ready:', piece.url);
                }
            }
            if (!ready.length) return;
            await breathe();
            if (this.dead) return;
            const sheet = `tower-art-${this.sheetCount++}`;
            if (this.scene.addTexture(sheet, canvas) === false) return;
            ready.forEach(({ piece, x, y }) => piece.names.forEach((name) => {
                this.scene.addRegion(name, sheet, { x, y, w: piece.pw, h: piece.ph });
                this.names.add(name);
            }));
        } finally {
            towerArtFree(canvas);
        }
    }

    /**
     * Растр рисунка точного размера или null, если рисунок вышел пустым. Кривые считает рабочий поток браузера, сюда приходит готовая картинка, пиксели те же, что у drawImage.
     * Браузер так не умеет или отдал пустое: рисуем здесь же.
     */
    async _raster(image, pixelW, pixelH) {
        if (typeof createImageBitmap === 'function') {
            try {
                const bitmap = await createImageBitmap(image, { resizeWidth: pixelW, resizeHeight: pixelH, premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' });
                if (!this._isBlank(bitmap)) return bitmap;
                bitmap.close();
            } catch (error) {
                // Ниже обычным путём
            }
        }
        const canvas = towerArtCanvas(pixelW, pixelH);
        towerArtContext(canvas).drawImage(image, 0, 0, pixelW, pixelH);
        if (!this._isBlank(canvas)) return canvas;
        towerArtFree(canvas);
        return null;
    }

    /** WebView, который не смог нарисовать SVG, даст пустую картинку, а не ошибку: такую не считаем готовой, как в _bakeOne. */
    _isBlank(source) {
        const side = TOWER_SHEET_PROBE;
        this.probeContext ??= towerArtContext(towerArtCanvas(side, side));
        const context = this.probeContext;
        context.clearRect(0, 0, side, side);
        context.drawImage(source, 0, 0, side, side);
        const { data } = context.getImageData(0, 0, side, side);
        for (let index = 3; index < data.length; index += 4) {
            if (data[index]) return false;
        }
        return true;
    }

    /** Текст файла. Обещание никогда не отказывает: при отказе null, следующий вызов спросит сеть снова. */
    _text(url) {
        if (!this.texts.has(url)) {
            const request = fetch(url).then(response => (response.ok ? response.text() : null)).catch(() => null);
            const timeout = new Promise(done => setTimeout(done, TOWER_SHEET_FETCH_MS, null));
            this.texts.set(url, Promise.race([request, timeout]).then((text) => {
                if (!text) this.texts.delete(url);
                return text;
            }));
        }
        return this.texts.get(url);
    }

    /** Рисунок точного размера, готовый к drawImage, или null. Адрес освобождается сразу: загруженной картинке он больше не нужен. */
    async _picture(url, layoutW, layoutH, pixelW, pixelH) {
        const text = await this._text(url);
        const sized = text && towerArtSized(text, layoutW, layoutH, pixelW, pixelH);
        if (!sized) return null;
        const link = URL.createObjectURL(new Blob([sized], { type: 'image/svg+xml' }));
        const image = new Image();
        try {
            await new Promise((done, fail) => {
                image.onload = done;
                image.onerror = fail;
                image.src = link;
            });
            await image.decode?.().catch(() => {});
            return image;
        } catch (error) {
            return null;
        } finally {
            URL.revokeObjectURL(link);
        }
    }

    /** Пока в срезе есть время, работа идёт дальше; потом пауза до свободного браузера. wait: дольше этого пауза не тянется. */
    _breather(idle, { wait = 0, slice = TOWER_SHEET_SLICE_MS } = {}) {
        let sliceStart = performance.now();
        const pause = () => new Promise((done) => {
            if (idle) idle(done);
            else setTimeout(done);
            if (wait) setTimeout(done, wait);
        });
        return async () => {
            if (performance.now() - sliceStart < slice) return;
            await pause();
            sliceStart = performance.now();
        };
    }

    // ===================================
    //  Лист здания
    // ===================================

    /** Занятые имена переиспользуются: addTexture с тем же именем освобождает прежний лист, больше TOWER_FACADE_KEEP текстур здания не бывает. */
    _storeFacade(key, canvas, painter) {
        const taken = new Set(this.facades.map(item => item.slot));
        let slot = 0;
        while (taken.has(slot)) slot++;
        if (slot >= TOWER_FACADE_KEEP) slot = this.facades.shift().slot;
        const sheet = `facade-sheet-${slot}`;
        const name = `facade-${slot}`;
        if (this.scene.addTexture(sheet, canvas) === false) throw new Error('[Tower] Facade sheet is not accepted');
        towerArtFree(canvas);
        this.scene.addRegion(name, sheet, { x: TOWER_SHEET_PAD, y: TOWER_SHEET_PAD, w: painter.width, h: painter.height });
        this.facades.push({ key, slot, name });
        return name;
    }

    _storeLamps({ key, canvas, sign, beacon }) {
        if (this.scene.addTexture('facade-lamps', canvas) === false) throw new Error('[Tower] Facade lamps are not accepted');
        towerArtFree(canvas);
        this.scene.addRegion('facade-sign', 'facade-lamps', sign);
        this.scene.addRegion('facade-beacon', 'facade-lamps', beacon);
        this.names.add('facade-sign');
        this.names.add('facade-beacon');
        this.lampsKey = key;
    }
}

/**
 * Рисует один лист здания снизу вверх в порядке слоёв tower.css. Координаты карты в CSS px, рисование в целых пикселях:
 * браузер ставит каждый элемент по пикселям экрана, поэтому обе кромки привязываются отдельно, как в _bakeSize.
 */
class TowerFacadePainter {
    constructor(art, map, alive) {
        this.art = art;
        this.map = map;
        this.alive = alive;
        this.m = map.metrics || towerFacadeMetrics();
        this.density = Math.min(art.density, (TOWER_SHEET_MAX - 2 * TOWER_SHEET_PAD) / Math.max(map.width, map.height));
        this.width = this.snap(map.width);
        this.height = this.snap(map.height);
        this.missing = new Set();
        this.rasters = new Map();     // готовые куски размером с элемент, повторяются на этажах и окнах
        this.tiles = new Map();       // готовые окна по виду
        this.sheet = null;
        this.lampsSheet = null;
        this.rows = [...map.rows.entries()].map(([row, box]) => ({ row: Number(row), box })).sort((a, b) => b.row - a.row);
        this.cols = Math.round(map.windows.size / map.rows.size);
        this.plan = this._plan();
    }

    snap(value) {
        return Math.round(value * this.density - 0.01);
    }

    px({ x, y, w, h }) {
        const left = this.snap(x);
        const top = this.snap(y);
        return { x: left, y: top, w: this.snap(x + w) - left, h: this.snap(y + h) - top };
    }

    /** Коробки элементов, которых нет в карте. Внутри zoom отступы и размеры делятся на k, поэтому снаружи это настоящие px. */
    _plan() {
        const { building } = this.map;
        const { k, ruler, eave, gapL, gapR } = this.m;
        const roofH = TOWER_ROOF_H * k;
        const groundH = TOWER_GROUND_H * k;
        const gridY = building.y + roofH;
        const gridH = building.h - roofH - groundH;
        return {
            roof: { x: building.x - eave, y: building.y, w: building.w - ruler + 2 * eave, h: roofH },
            ground: { x: building.x - gapL, y: building.y + building.h - groundH, w: building.w + gapL + gapR, h: groundH },
            wall: { x: building.x, y: gridY, w: building.w - ruler, h: gridH },
            shaft: { x: building.x + building.w - ruler, y: gridY, w: ruler, h: gridH },
        };
    }

    async paint() {
        this.sheet = towerArtCanvas(this.width + 2 * TOWER_SHEET_PAD, this.height + 2 * TOWER_SHEET_PAD);
        const context = towerArtContext(this.sheet);
        context.translate(TOWER_SHEET_PAD, TOWER_SHEET_PAD);
        await this._wall(context);
        await this._rest(context);
        await this._rowBacks(context);
        await this._rest(context);
        await this._buttons(context);
        await this._shaft(context);
        await this._rest(context);
        await this._plates(context);
        await this._windows(context);
        await this._rest(context);
        await this._ground(context);
        await this._rest(context);
        await this._roof(context);
        await this._rest(context);
        return this.sheet;
    }

    /** Конец порции: накопленное рисуется здесь, дальше пауза, если время вышло. */
    async _rest(context) {
        towerArtFlush(context);
        await this.alive();
    }

    /** Вывеска и маяк горят поверх крыши отдельными спрайтами. Их размер зависит от ширины и zoom, а не от высоты секции. known: уже готовый размер. */
    async lamps(known) {
        const { roof } = this.plan;
        const { k, shaft } = this.m;
        const box = { w: roof.w - shaft, h: roof.h };
        const signW = this.snap(box.w);
        const signH = this.snap(box.h);
        const side = Math.max(1, this.snap(6 * k));
        const key = `${signW}|${signH}|${side}|${box.w / k}`;
        if (key === known) return null;

        const pad = TOWER_SHEET_PAD;
        const canvas = towerArtCanvas(signW + side + 4 * pad, Math.max(signH, side) + 2 * pad);
        this.lampsSheet = canvas;
        const context = towerArtContext(canvas);
        const sign = { x: pad, y: pad, w: signW, h: signH };
        const beacon = { x: signW + 3 * pad, y: pad, w: side, h: side };
        await this._place(context, 'facade-sign.svg', sign, box.w / k, TOWER_ROOF_H);
        await this._place(context, 'facade-beacon.svg', beacon, 6, 6);
        towerArtFlush(context);
        return { key, canvas, sign, beacon };
    }

    free() {
        this.rasters.forEach(canvas => canvas && towerArtFree(canvas));
        this.tiles.forEach(({ canvas }) => towerArtFree(canvas));
        this.rasters.clear();
        this.tiles.clear();
        if (this.sheet) towerArtFree(this.sheet);
        if (this.lampsSheet) towerArtFree(this.lampsSheet);
    }

    /** Большой рисунок один раз: сразу на лист. */
    async _place(context, file, box, layoutW, layoutH) {
        if (!(box.w > 0 && box.h > 0)) return;
        await this._rest(context);
        const image = await this.art._picture(TOWER_SHEET_ASSETS + file, layoutW, layoutH, box.w, box.h);
        const raster = image && await this.art._raster(image, box.w, box.h);
        if (raster) {
            context.drawImage(raster, box.x, box.y);
            towerArtFree(raster);
        } else {
            this.missing.add(file);
        }
    }

    /** Рисунок, который повторяется: один раз в свой холст, дальше только копии. null: рисунка нет. */
    async _raster(file, pixelW, pixelH, layoutW, layoutH) {
        const key = `${file}|${pixelW}|${pixelH}|${layoutW}|${layoutH}`;
        if (this.rasters.has(key)) return this.rasters.get(key);
        let canvas = null;
        if (pixelW > 0 && pixelH > 0) {
            await this.alive();
            const image = await this.art._picture(TOWER_SHEET_ASSETS + file, layoutW, layoutH, pixelW, pixelH);
            canvas = image && await this.art._raster(image, pixelW, pixelH);
            if (!canvas) {
                canvas = null;
                this.missing.add(file);
            }
        }
        this.rasters.set(key, canvas);
        return canvas;
    }

    async _stamp(context, file, box, layoutW, layoutH) {
        const raster = await this._raster(file, box.w, box.h, layoutW, layoutH);
        if (raster) context.drawImage(raster, box.x, box.y);
    }

    /** .tower-grid::before */
    async _wall(context) {
        const { wall } = this.plan;
        const { shaft } = this.m;
        const box = this.px(wall);
        await this._place(context, 'facade-wall.svg', box, wall.w, wall.h);
        towerArtFill(context, 90, this.px({ x: wall.x, y: wall.y, w: shaft, h: wall.h }), [['rgba(0, 0, 0, 0.3)', 0], ['rgba(0, 0, 0, 0.8)', 1]]);
        await this._place(context, 'facade-frieze.svg', this.px({ x: wall.x + shaft, y: wall.y, w: wall.w - shaft, h: 16 }), wall.w - shaft, 16);
        const line = this.snap(1);
        context.fillStyle = '#050403';
        context.fillRect(box.x, box.y, line, box.h);
        context.fillRect(box.x + box.w - line, box.y, line, box.h);
    }

    /** Фоны .tower-row. Номер ребёнка сетки как в :nth-child: первый ребёнок это шахта, за ней этажи сверху вниз. */
    async _rowBacks(context) {
        const { shaft, ruler, padX } = this.m;
        for (const [place, { row, box }] of this.rows.entries()) {
            const child = place + 2;
            const glint = row === this.rows[0].row ? 'facade-glint-d.svg' : ['facade-glint-c.svg', 'facade-glint-a.svg', 'facade-glint-b.svg'][child % 3];
            const first = this.map.windows.get(`${row}-0`);
            const last = this.map.windows.get(`${row}-${this.cols - 1}`);
            const tilesX = first.x - padX;
            const tilesW = last.x + last.w + padX - tilesX;
            const tiles = this.px({ x: tilesX, y: box.y, w: tilesW, h: box.h });
            const beltW = box.w - ruler - shaft;
            await this._stamp(context, 'facade-row-shaft.svg', this.px({ x: box.x, y: box.y, w: shaft, h: box.h }), shaft, box.h);
            await this._stamp(context, 'facade-row-belt.svg', this.px({ x: box.x + shaft, y: box.y, w: beltW, h: box.h }), beltW, box.h);
            await this._stamp(context, 'facade-row.svg', tiles, tilesW, box.h);
            await this._stamp(context, glint, tiles, tilesW, box.h);
            await this._rest(context);
        }
    }

    /** Бронза кнопок и табличек: контур, две заливки и две внутренние линии. Цифры остаются в DOM. */
    _badge(context, box, radius, look) {
        const line = this.density;
        const round = radius * line;
        context.fillStyle = '#0b0703';
        context.beginPath();
        towerArtRound(context, { x: box.x - line, y: box.y - line, w: box.w + 2 * line, h: box.h + 2 * line }, round + line);
        context.fill();
        context.save();
        context.beginPath();
        towerArtRound(context, box, round);
        context.clip();
        towerArtFill(context, 104, box, look.base);
        towerArtFill(context, 180, box, look.sheen);
        this._insetLine(context, box, round, line, 'rgba(255, 228, 170, 0.2)');
        this._insetLine(context, box, round, -line, 'rgba(0, 0, 0, 0.35)');
        context.restore();
    }

    /** inset 0 Y 0 color: всё внутри коробки, что не накрыто этой же коробкой со сдвигом. Обрезку по коробке ставит вызывающий. */
    _insetLine(context, box, round, shift, color) {
        const spare = Math.abs(shift) + 2;
        context.beginPath();
        context.rect(box.x - spare, box.y - spare, box.w + 2 * spare, box.h + 2 * spare);
        towerArtRound(context, { ...box, y: box.y + shift }, round);
        context.fillStyle = color;
        context.fill('evenodd');
    }

    async _buttons(context) {
        const { shaft } = this.m;
        for (const { box } of this.rows) {
            const height = Math.min(18, box.h - 3);
            this._badge(context, this.px({ x: box.x + (shaft - 18) / 2, y: box.y + (box.h - height) / 2, w: 18, h: height }), 9, TOWER_BRONZE);
            await this._rest(context);
        }
    }

    /** .tower-lift-shaft и указатель над ней. Стрелка, трос и свет пути движутся и в лист не входят. */
    async _shaft(context) {
        const { shaft } = this.plan;
        const box = this.px(shaft);
        towerArtFill(context, 180, box, [['#11181b', 0], ['#151513', 0.58], ['#1c1610', 1]]);
        towerArtFill(context, 118, box, [
            ['transparent', 0], ['transparent', 0.22],
            ['rgba(196, 228, 238, 0.07)', 0.22], ['rgba(196, 228, 238, 0.07)', 0.3],
            ['transparent', 0.3], ['transparent', 0.46],
            ['rgba(196, 228, 238, 0.04)', 0.46], ['rgba(196, 228, 238, 0.04)', 0.49],
            ['transparent', 0.49], ['transparent', 1],
        ]);
        const rail = [['#2d2519', 0], ['#6c5a3a', 0.45], ['#2a2216', 1]];
        towerArtFill(context, 270, this.px({ x: shaft.x + shaft.w - 3, y: shaft.y, w: 2, h: shaft.h }), rail);
        towerArtFill(context, 90, this.px({ x: shaft.x + 1, y: shaft.y, w: 2, h: shaft.h }), rail);

        const line = this.snap(1);
        context.fillStyle = '#0b0703';
        context.fillRect(box.x, box.y, box.w, line);
        context.fillRect(box.x, box.y + box.h - line, box.w, line);
        context.fillRect(box.x, box.y + line, line, box.h - 2 * line);
        context.fillRect(box.x + box.w - line, box.y + line, line, box.h - 2 * line);

        const dialH = Math.min(30, TOWER_ROOF_H * this.m.k);
        const dialW = dialH * 96 / 56;
        await this._place(context, 'shkala-dial.svg', this.px({ x: shaft.x + shaft.w / 2 - dialW / 2, y: shaft.y - dialH, w: dialW, h: dialH }), dialW, dialH);
    }

    /** .tower-row-mult и .tower-plate. Чем выше этаж, тем теплее бронза: :nth-child(-n + 7) и :nth-child(-n + 4). */
    async _plates(context) {
        const { ruler } = this.m;
        for (const [place, { box }] of this.rows.entries()) {
            const child = place + 2;
            const x = box.x + box.w - ruler;
            const above = this.px({ x, y: box.y - 1, w: ruler, h: 1 });
            const lit = this.px({ x, y: box.y, w: ruler, h: 1 });
            context.fillStyle = 'rgba(0, 0, 0, 0.45)';
            context.fillRect(above.x, above.y, above.w, above.h);
            context.fillStyle = 'rgba(242, 239, 233, 0.025)';
            context.fillRect(lit.x, lit.y, lit.w, lit.h);
            const height = Math.min(18, box.h - 3);
            const look = child <= 4 ? TOWER_PLATE_TOP : child <= 7 ? TOWER_PLATE_MID : TOWER_BRONZE;
            this._badge(context, this.px({ x: x + 3, y: box.y + (box.h - height) / 2, w: ruler - 6, h: height }), 4, look);
            await this._rest(context);
        }
    }

    async _windows(context) {
        for (const [key, win] of this.map.windows) {
            const [row, col] = key.split('-').map(Number);
            const floor = this.px(this.map.rows.get(row));
            const box = this.px(win);
            const { canvas, margin } = await this._windowTile(row, col, win, box, box.y - floor.y, floor.y + floor.h - box.y - box.h);
            context.drawImage(canvas, box.x - margin, box.y - margin);
            await this._rest(context);
        }
    }

    /** Закрытое ночное окно с тенью. Вид зависит от _windowMood, размера и места в этаже, поэтому на 30 окон рисуется несколько раз. */
    async _windowTile(row, col, win, box, padTop, padBottom) {
        const alt = (row + col) % 2 === 1;
        const light = (row * 7 + col * 5) % 6;
        const asleep = light === 3;
        const slit = light === 0 ? 0.55 : asleep ? 0.06 : 0.26;
        const key = `${alt}|${light === 0}|${asleep}|${box.w}|${box.h}|${padTop}|${padBottom}`;
        if (this.tiles.has(key)) return this.tiles.get(key);

        const margin = Math.ceil(8 * this.density);
        const canvas = towerArtCanvas(box.w + 2 * margin, box.h + 2 * margin);
        const tile = { canvas, margin };
        this.tiles.set(key, tile);
        const context = towerArtContext(canvas);
        context.translate(margin, margin);
        const frame = { x: 0, y: 0, w: box.w, h: box.h };
        const round = this.m.radius * this.density;

        this._windowShadow(context, frame, round, padTop, padBottom);
        this._windowLamp(context, frame, asleep);
        await this._curtains(context, win, alt);
        await this._frameLayers(context, win, frame, round);
        await this._slit(context, win, slit);

        context.fillStyle = 'rgba(5, 4, 11, 0.5)';
        context.beginPath();
        towerArtRound(context, frame, round);
        context.fill();
        return tile;
    }

    /** box-shadow окна: внутри окна его нет, снаружи тень обрезана кнопкой, у неё overflow: clip. */
    _windowShadow(context, frame, round, padTop, padBottom) {
        const padX = this.snap(this.m.padX);
        context.save();
        context.beginPath();
        context.rect(-padX, -padTop, frame.w + 2 * padX, frame.h + padTop + padBottom);
        towerArtRound(context, frame, round);
        context.clip('evenodd');
        context.fillStyle = '#000';
        for (const [shift, blur, color] of [[3, 4, 'rgba(0, 0, 0, 0.45)'], [1, 1, '#000']]) {
            context.shadowColor = color;
            context.shadowOffsetY = shift * this.density;
            context.shadowBlur = blur * this.density;
            context.beginPath();
            towerArtRound(context, frame, round);
            context.fill();
        }
        context.restore();
    }

    /** Свет за шторой, виден только в щели. Коробка градиента вся рамка, а виден он в content-box. */
    _windowLamp(context, frame, asleep) {
        const inset = this.snap(this.m.radius);
        const area = { x: inset, y: inset, w: frame.w - 2 * inset, h: frame.h - 2 * inset };
        if (asleep) {
            context.fillStyle = '#4a240c';
            context.fillRect(area.x, area.y, area.w, area.h);
            return;
        }
        towerArtFill(context, 180, frame, [['#a34c0e', 0], ['#ff9a38', 0.52], ['#c8601a', 1]], area);
    }

    /** В файле четыре половины, в окне две: is-alt берёт второй комплект. Правая ложится поверх левой внахлёст, как в разметке. */
    async _curtains(context, win, alt) {
        const { rim, rimLow } = this.m;
        const width = win.w / 2 - rim + 1;
        const height = win.h - rim - rimLow;
        const pieceW = this.snap(width);
        const top = this.snap(rim);
        const pieceH = this.snap(win.h - rimLow) - top;
        const cloth = await this._raster('window-curtains.svg', 4 * pieceW, pieceH, 4 * width, height);
        if (!cloth) return;
        const first = alt ? 2 : 0;
        context.drawImage(cloth, first * pieceW, 0, pieceW, pieceH, this.snap(rim), top, pieceW, pieceH);
        context.drawImage(cloth, (first + 1) * pieceW, 0, pieceW, pieceH, this.snap(win.w - rim) - pieceW, top, pieceW, pieceH);
    }

    /** Фон .tower-frame снизу вверх. Рисунок выше окна: рама стоит двумя слоями, у верха и у низа. */
    async _frameLayers(context, win, frame, round) {
        const share = value => value / win.w;
        const tall = this.snap(120);
        context.save();
        context.beginPath();
        towerArtRound(context, frame, round);
        context.clip();

        towerArtFill(context, 180, frame, [['rgba(47, 143, 168, 0)', 0.58], ['rgba(47, 143, 168, 0.12)', 1]]);
        towerArtFill(context, 90, frame, [
            ['rgba(4, 1, 2, 0.6)', share(3.5)], ['rgba(4, 1, 2, 0)', share(9)],
            ['rgba(4, 1, 2, 0)', 1 - share(9)], ['rgba(4, 1, 2, 0.6)', 1 - share(3.5)],
        ]);
        const glass = await this._raster('window-glass.svg', frame.w, tall, win.w, 120);
        if (glass) context.drawImage(glass, 0, 0);
        towerArtFill(context, 90, frame, [
            ['#050403', share(0.75)], ['#5c4b2f', share(0.75)], ['#231b10', share(2.5)], ['#8f7b53', share(2.5)], ['#8f7b53', share(3)], ['#050403', share(3)], ['#050403', share(3.5)],
            ['transparent', share(3.5)], ['transparent', 1 - share(3.5)],
            ['#050403', 1 - share(3.5)], ['#050403', 1 - share(3)], ['#8f7b53', 1 - share(3)], ['#8f7b53', 1 - share(2.5)], ['#231b10', 1 - share(2.5)], ['#5c4b2f', 1 - share(0.75)], ['#050403', 1 - share(0.75)],
        ]);
        const side = this.snap(3.5);
        towerArtFill(context, 180, { x: frame.w - side, y: 0, w: side, h: frame.h }, [
            ['rgba(0, 0, 0, 0.55)', 0], ['rgba(255, 233, 184, 0.06)', 0.3], ['rgba(255, 233, 184, 0.28)', 0.58], ['rgba(0, 0, 0, 0.45)', 0.8], ['rgba(255, 233, 184, 0.06)', 1],
        ]);
        towerArtFill(context, 180, { x: 0, y: 0, w: side, h: frame.h }, [
            ['rgba(255, 233, 184, 0.08)', 0], ['rgba(255, 233, 184, 0.3)', 0.18], ['rgba(0, 0, 0, 0.5)', 0.44], ['rgba(255, 233, 184, 0.18)', 0.72], ['rgba(0, 0, 0, 0.5)', 1],
        ]);
        const metal = await this._raster('window-frame.svg', frame.w, tall, win.w, 120);
        if (metal) {
            context.drawImage(metal, 0, 0);
            context.drawImage(metal, 0, frame.h - tall);
        }
        context.restore();
    }

    /** .tower-frame::before: рисунок 50 px прижат к низу элемента, на низком окне верх обрезан. */
    async _slit(context, win, alpha) {
        const left = this.snap(0.34 * win.w);
        const width = this.snap(0.66 * win.w) - left;
        const top = this.snap(6);
        const bottom = this.snap(win.h - 5);
        const tall = this.snap(50);
        const picture = await this._raster('window-slit.svg', width, tall, 0.32 * win.w, 50);
        if (!picture) return;
        context.save();
        context.beginPath();
        context.rect(left, top, width, bottom - top);
        context.clip();
        context.globalAlpha = alpha;
        context.drawImage(picture, left, bottom - tall);
        context.restore();
    }

    /** .tower-ground: шире стены до краёв секции, нижние углы скруглены по полю. */
    async _ground(context) {
        const { ground } = this.plan;
        const { k, gapL, gapR, shaft, ruler, fieldRadius } = this.m;
        const box = this.px(ground);
        const round = fieldRadius * this.density;
        const layer = (file, offset, width) => this._place(context, file, this.px({ x: ground.x + offset, y: ground.y, w: width, h: ground.h }), width / k, TOWER_GROUND_H);
        context.save();
        context.beginPath();
        context.moveTo(box.x, box.y);
        context.lineTo(box.x + box.w, box.y);
        context.arcTo(box.x + box.w, box.y + box.h, box.x, box.y + box.h, round);
        context.arcTo(box.x, box.y + box.h, box.x, box.y, round);
        context.closePath();
        context.clip();
        await layer('facade-street.svg', 0, ground.w);
        await layer('facade-annex.svg', ground.w - ruler - gapR, ruler);
        await layer('facade-ground-shaft.svg', gapL, shaft);
        await layer('facade-ground.svg', gapL + shaft, ground.w - gapL - gapR - ruler - shaft);
        context.restore();
    }

    /** .tower-roof: крыша масштабируется целиком, над шахтой лифта она пуста. */
    async _roof(context) {
        const { roof } = this.plan;
        const { k, shaft } = this.m;
        const box = this.px(roof);
        const width = roof.w - shaft;
        context.save();
        context.beginPath();
        context.rect(box.x, box.y, box.w, box.h);
        context.clip();
        await this._place(context, 'facade-roof.svg', this.px({ x: roof.x + shaft, y: roof.y, w: width, h: roof.h }), width / k, TOWER_ROOF_H);
        context.restore();
    }
}
