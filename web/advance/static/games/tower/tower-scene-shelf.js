/**
 * Готовые листы Башни на телефоне. Рисунки и фасад один раз рисуются в листы, листы лежат в Cache Storage, и следующий вход только разбирает их вне главного потока и заливает в текстуры.
 * Подготовка идёт на фоне сразу после запуска: без контекста WebGL, рисованием в 2D, маленькими порциями в простое и никогда во время партии или движения на экране.
 * Хранилище это только ускорение: нет его, переполнено или вернуло порченое, листы рисуются как раньше. Партия и деньги отсюда ничего не видят. Договор в devtools/TOWER-CANVAS.md.
 */

// Имя кэша с версией статики: новая версия не видит старые листы и вычищает их
const TOWER_SHELF_PREFIX = 'tower-canvas-';
const TOWER_SHELF_FORMAT = 1;
const TOWER_SHELF_MANIFEST = '/tower-canvas/manifest';
const TOWER_SHELF_SHEET = '/tower-canvas/sheet/';
// PNG, а не WebP: на стенде чтение обратно даёт те же пиксели до единицы, у WebP с quality 1 расхождение до 63 на канал. Цена: 8,9 МБ вместо 6 МБ у большого листа
const TOWER_SHELF_TYPE = 'image/png';
const TOWER_SHELF_BITMAP = { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' };
// Палец на карточке, а игрок не вошёл: столько разобранные листы ждут его в памяти
const TOWER_SHELF_WARM_MS = 2000;
// Кодирование большого листа занимает секунды, поэтому в worker: на главном потоке оно шло бы рывками или ждало простоя, которого в партии нет
const TOWER_SHELF_WORKER = `self.onmessage = async ({ data: { bitmap, type } }) => {
    try {
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        canvas.getContext('2d').drawImage(bitmap, 0, 0);
        bitmap.close();
        self.postMessage({ blob: await canvas.convertToBlob({ type }) });
    } catch (error) {
        self.postMessage({ error: String(error) });
    }
};`;

// Сколько всё должно быть спокойно, прежде чем начнётся подготовка: первый экран показан, главная ожила, запросы пришли
const TOWER_PREP_SETTLE_MS = 1500;
// Как часто пауза переспрашивает, можно ли продолжать
const TOWER_PREP_RETRY_MS = 250;
// Пауза после касания и прокрутки: за ней часто идёт следующее
const TOWER_PREP_TOUCH_MS = 600;
// Порция на главном потоке, пока игрок ничего не ждёт
const TOWER_PREP_SLICE_MS = 4;
// requestIdleCallback в покое отвечает не чаще 20 раз в секунду: на каждую порцию это десятки секунд. Он спрашивается раз в это время, а между ними порции идут обычными задачами
const TOWER_PREP_IDLE_MS = 150;

function towerShelfSheetUrl(name) {
    return TOWER_SHELF_SHEET + encodeURIComponent(name);
}

class TowerSceneShelf {
    static get usable() {
        return typeof createImageBitmap === 'function';
    }

    /** @param {string} version - версия статики, ?v= */
    constructor(version) {
        this.cacheName = TOWER_SHELF_PREFIX + version;
        this.ok = true;
        this.live = null;             // сцена WebGL, пока Башня на экране: новые листы сразу идут в неё
        this.sheets = new Map();      // имя листа => { name, w, h, size, blob, bitmap, snapshot, done, stored, taking }
        this.regions = new Map();     // имя куска => { sheet, x, y, w, h }
        this.meta = {};               // screen: под какой экран, artKey: под какой размер окна
        this.describe = null;         // состояние рисунков для описи
        this.onSpoiled = null;        // (куски) => лист не прочитался, их надо нарисовать заново
        this.cache = null;
        this.writable = false;
        this.opening = null;
        this.chain = Promise.resolve();
        this.encodes = Promise.resolve();
        this.encoding = 0;
        this.worker = null;
        this.noWorker = typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined';
        this.warmTimer = 0;
    }

    // ===================================
    //  То, что TowerSceneArt ждёт от сцены
    // ===================================

    /** source: холст. Вызывающий обнуляет его сразу после вызова: снимок снимается здесь же, синхронно, и память у них общая, пока холст не изменится. */
    addTexture(name, source) {
        if (this.live && this.live.addTexture(name, source) === false) return false;
        if (!TowerSceneShelf.usable) return Boolean(this.live);
        const old = this.sheets.get(name);
        if (old) this._free(old);
        const record = { name, w: source.width, h: source.height, size: 0, blob: null, bitmap: null, stored: false, taking: null };
        // Два снимка одного холста: один остаётся здесь, второй уходит на кодирование. Память у них общая, и без настроек, иначе большой лист копировался бы целиком на главном потоке
        record.snapshot = createImageBitmap(source);
        const copy = createImageBitmap(source);
        record.done = this._keep(record, copy).catch(error => console.warn('[Tower] Shelf:', error));
        this.sheets.set(name, record);
        return true;
    }

    addRegion(name, sheet, { x, y, w, h }) {
        this.regions.set(name, { sheet, x, y, w, h });
        this.live?.addRegion(name, sheet, { x, y, w, h });
    }

    hasTexture(name) {
        return this.regions.has(name);
    }

    invalidate() {
        this.live?.invalidate();
    }

    // ===================================
    //  Хранилище
    // ===================================

    /** Открывает хранилище, вычищает другие версии. Ответ: опись прошлого сеанса или null. Хранилища нет: null, листы живут в памяти до конца сеанса. */
    open() {
        this.opening ??= this._open().catch((error) => {
            console.warn('[Tower] Shelf:', error);
            this.cache = null;
            return null;
        });
        return this.opening;
    }

    async _open() {
        if (typeof caches === 'undefined' || !TowerSceneShelf.usable) return null;
        const names = await caches.keys();
        await Promise.all(names.filter(name => name.startsWith(TOWER_SHELF_PREFIX) && name !== this.cacheName).map(name => caches.delete(name)));
        this.cache = await caches.open(this.cacheName);
        this.writable = true;

        const answer = await this.cache.match(TOWER_SHELF_MANIFEST);
        const saved = answer ? await answer.json().catch(() => null) : null;
        if (!saved || saved.format !== TOWER_SHELF_FORMAT) {
            if (answer) await this._reset();
            return null;
        }
        const kept = new Set((await this.cache.keys()).map(request => new URL(request.url).pathname));
        let whole = true;
        Object.entries(saved.sheets).forEach(([name, { w, h, size }]) => {
            if (kept.has(towerShelfSheetUrl(name))) this.sheets.set(name, { name, w, h, size, blob: null, bitmap: null, snapshot: null, done: null, stored: true, taking: null });
            else whole = false;
        });
        Object.entries(saved.regions).forEach(([name, [sheet, x, y, w, h]]) => {
            if (this.sheets.has(sheet)) this.regions.set(name, { sheet, x, y, w, h });
        });
        this.meta = saved.meta || {};
        // Браузер вычистил часть файлов: недостающее дорисуется на фоне, а не при входе
        if (!whole) this.meta.complete = false;
        return saved;
    }

    async _reset() {
        await caches.delete(this.cacheName);
        this.cache = await caches.open(this.cacheName);
    }

    /** Всё, что готовилось под другой размер окна, больше не нужно. */
    wipe() {
        this.sheets.forEach(record => this._free(record));
        this.sheets.clear();
        this.regions.clear();
        this.meta = {};
        if (this.cache) this._later(() => this._reset());
    }

    /** Все снятые листы закодированы и лежат на месте. */
    async settled() {
        await Promise.all([...this.sheets.values()].map(record => record.done));
        await this.chain;
    }

    _later(step) {
        this.chain = this.chain.then(step).catch((error) => {
            // Переполнено или закрыто: что уже записано, то годится, остальное остаётся в памяти
            console.warn('[Tower] Shelf:', error);
            this.writable = false;
        });
        return this.chain;
    }

    async _keep(record, copy) {
        const [bitmap, spare] = await Promise.all([record.snapshot, copy]);
        record.snapshot = null;
        if (this.sheets.get(record.name) !== record) {
            bitmap.close();
            spare.close();
            return;
        }
        // Пока лист кодируется, вход в Башню заберёт его отсюда и не ждёт конца
        record.bitmap = bitmap;
        let blob = await this._encode(spare);
        // Worker отказал на этом листе, и снимок ушёл вместе с ним: кодируем оставшийся здесь
        if (!blob && this.noWorker) blob = await this._encode(await createImageBitmap(bitmap));
        if (this.sheets.get(record.name) !== record) {
            bitmap.close();
            return;
        }
        // Не вышло закодировать: другого источника нет, лист остаётся в памяти как есть
        if (!blob) return;
        bitmap.close();
        record.bitmap = null;
        record.blob = blob;
        record.size = blob.size;
        if (!this.cache || !this.writable) return;
        await this._later(() => this._store(record));
    }

    async _store(record) {
        if (!this.writable || this.sheets.get(record.name) !== record) return;
        await this.cache.put(towerShelfSheetUrl(record.name), new Response(record.blob, { headers: { 'Content-Type': TOWER_SHELF_TYPE } }));
        record.stored = true;
        await this._writeManifest();
        // Лежит на диске: в памяти больше не нужен
        record.blob = null;
    }

    async _writeManifest() {
        if (!this.writable) return;
        const sheets = {};
        const regions = {};
        this.sheets.forEach(({ name, w, h, size, stored }) => {
            if (stored) sheets[name] = { w, h, size };
        });
        this.regions.forEach(({ sheet, x, y, w, h }, name) => {
            if (sheets[sheet]) regions[name] = [sheet, x, y, w, h];
        });
        const body = JSON.stringify({ format: TOWER_SHELF_FORMAT, meta: this.meta, art: this.describe?.() ?? null, sheets, regions });
        await this.cache.put(TOWER_SHELF_MANIFEST, new Response(body, { headers: { 'Content-Type': 'application/json' } }));
    }

    /** Новые куски или экран: опись догоняет то, что уже записано. */
    saveManifest() {
        if (this.cache && this.writable) this._later(() => this._writeManifest());
    }

    // ===================================
    //  Кодирование
    // ===================================

    /** По одному листу: это фоновый поток телефона, а не гонка. bitmap уходит сюда насовсем. */
    _encode(bitmap) {
        this.encoding++;
        const turn = this.encodes.then(() => this._encodeNow(bitmap)).catch((error) => {
            console.warn('[Tower] Shelf:', error);
            return null;
        }).finally(() => {
            this.encoding--;
            if (!this.encoding) this._closeWorker();
        });
        this.encodes = turn;
        return turn;
    }

    async _encodeNow(bitmap) {
        if (!this.noWorker) {
            try {
                return await this._encodeInWorker(bitmap);
            } catch (error) {
                // Worker не запустился или не умеет: кодируем здесь. Старый WebKit
                console.warn('[Tower] Shelf worker:', error);
                this.noWorker = true;
                this._closeWorker();
            }
        }
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        canvas.getContext('2d').drawImage(bitmap, 0, 0);
        bitmap.close();
        const blob = await new Promise(done => canvas.toBlob(done, TOWER_SHELF_TYPE));
        canvas.width = 0;
        canvas.height = 0;
        return blob;
    }

    _encodeInWorker(bitmap) {
        if (!this.worker) {
            const link = URL.createObjectURL(new Blob([TOWER_SHELF_WORKER], { type: 'text/javascript' }));
            this.worker = new Worker(link);
            URL.revokeObjectURL(link);
        }
        return new Promise((done, fail) => {
            this.worker.onmessage = ({ data }) => (data.blob ? done(data.blob) : fail(new Error(data.error)));
            this.worker.onerror = () => fail(new Error('worker'));
            this.worker.postMessage({ bitmap, type: TOWER_SHELF_TYPE }, [bitmap]);
        });
    }

    _closeWorker() {
        this.worker?.terminate();
        this.worker = null;
    }

    // ===================================
    //  Вход в Башню
    // ===================================

    /** Палец на карточке или экран уже открывается: листы разбираются вне главного потока, пока игрок видит переход. */
    warm() {
        if (!TowerSceneShelf.usable || this.live) return;
        this.sheets.forEach(record => this._take(record));
        clearTimeout(this.warmTimer);
        this.warmTimer = setTimeout(() => {
            if (!this.live) this._dropTaken();
        }, TOWER_SHELF_WARM_MS);
    }

    /** Всё готовое уходит в текстуры сцены, новые листы дальше идут в неё сразу. pause(): между листами главный поток свободен. */
    async attach(scene, pause) {
        clearTimeout(this.warmTimer);
        this.live = scene;
        for (const record of [...this.sheets.values()]) {
            let taking;
            let bitmap;
            // Пока ждали, игрок перестал ждать и разобранное освобождено: берём заново
            do {
                taking = this._take(record);
                bitmap = await taking;
            } while (record.taking !== taking);
            record.taking = null;
            if (this.live !== scene || this.sheets.get(record.name) !== record) {
                bitmap?.close();
                continue;
            }
            if (!bitmap) {
                this._spoil(record);
                continue;
            }
            const accepted = scene.addTexture(record.name, bitmap);
            bitmap.close();
            if (accepted === false) throw new Error(`[Tower] Sheet is not accepted: ${record.name}`);
            this.regions.forEach((region, name) => {
                if (region.sheet === record.name) scene.addRegion(name, record.name, region);
            });
            await pause();
        }
    }

    leave(scene) {
        if (this.live === scene) this.live = null;
    }

    _take(record) {
        record.taking ??= this._takeNow(record).catch((error) => {
            console.warn('[Tower] Shelf:', record.name, error);
            return null;
        });
        return record.taking;
    }

    /** Готовая картинка листа или null, если прочитать его не вышло. */
    async _takeNow(record) {
        if (record.snapshot) await record.snapshot;
        if (record.bitmap) return createImageBitmap(record.bitmap);
        let { blob } = record;
        if (!blob) {
            const answer = await this.cache?.match(towerShelfSheetUrl(record.name));
            if (!answer) return null;
            blob = await answer.blob();
            if (blob.size !== record.size) return null;
        }
        const bitmap = await createImageBitmap(blob, TOWER_SHELF_BITMAP);
        if (bitmap.width === record.w && bitmap.height === record.h) return bitmap;
        bitmap.close();
        return null;
    }

    /** Разобранные листы занимают память, пока их никто не заливает: например, игрок вернулся в идущую партию. */
    _dropTaken() {
        this.sheets.forEach((record) => {
            record.taking?.then(bitmap => bitmap?.close());
            record.taking = null;
        });
    }

    /** Лист не читается: о нём забываем, его куски нарисуются заново. */
    _spoil(record) {
        const gone = [];
        this.regions.forEach((region, name) => {
            if (region.sheet === record.name) gone.push(name);
        });
        gone.forEach(name => this.regions.delete(name));
        this._free(record);
        this.sheets.delete(record.name);
        if (this.cache) this._later(() => this.cache.delete(towerShelfSheetUrl(record.name)));
        this.onSpoiled?.(gone);
        this.saveManifest();
    }

    _free(record) {
        record.taking?.then(bitmap => bitmap?.close());
        record.taking = null;
        record.bitmap?.close();
        record.bitmap = null;
        record.blob = null;
    }
}

/**
 * Кто и когда готовит. Один на сеанс: живёт и без Башни на экране, а мост берёт у него готовое.
 * На главной сначала замер скрытой копии экрана, затем рисунки, затем фасады настройки и партии. Открытая Башня может проверить по настоящей карте: не совпало, дорисовывается.
 */
class TowerScenePrep {
    static current = null;

    static of(app) {
        TowerScenePrep.current ??= new TowerScenePrep(app);
        return TowerScenePrep.current;
    }

    constructor(app) {
        this.app = app;
        this.density = window.devicePixelRatio || 1;
        this.shelf = new TowerSceneShelf(ASSET_VERSION);
        this.art = new TowerSceneArt(this.shelf, this.density);
        this.shelf.describe = () => this.art.state();
        this.shelf.onSpoiled = gone => this.art.forget(gone);
        this.stage = 'idle';          // idle, waiting, stored, painting, done, skip, failed
        this.startedAt = 0;
        this.readyAt = 0;
        this.savedAt = 0;
        this.hurrying = false;        // игрок ждёт: порции без простоя и без оглядки на покой
        this.aim = null;              // карта открытой Башни, она главнее расчёта на главной
        this.job = null;
        this.painting = null;
        this.opened = null;
        this.touchedAt = 0;
        this.idleAt = 0;
        this.pressed = false;
        this.listeners = null;
        this.wake = null;
        this._idle = done => this._gate(done);
    }

    // ===================================
    //  Покой
    // ===================================

    /** Можно ли сейчас занять главный поток: ни партии, ни движения на экране, ни пальца. */
    _quiet() {
        const { app } = this;
        if (document.hidden || this.pressed || performance.now() - this.touchedAt < TOWER_PREP_TOUCH_MS) return false;
        if (app._viewMotion) return false;
        const hero = app._crashHero;
        if (hero && !hero.asleep && hero.raf) return false;
        const game = app.currentGame;
        if (!game) return true;
        if (game.phase !== undefined && game.phase !== 'setup') return false;
        if (game.isProcessing || game.closingTimer) return false;
        return !game.framesRunning?.();
    }

    _listen() {
        if (this.listeners) return;
        this.listeners = new AbortController();
        const { signal } = this.listeners;
        const touched = () => {
            this.touchedAt = performance.now();
        };
        document.addEventListener('pointerdown', () => {
            touched();
            this.pressed = true;
        }, { passive: true, capture: true, signal });
        const released = () => {
            touched();
            this.pressed = false;
        };
        document.addEventListener('pointerup', released, { passive: true, capture: true, signal });
        document.addEventListener('pointercancel', released, { passive: true, capture: true, signal });
        document.addEventListener('scroll', touched, { passive: true, capture: true, signal });
    }

    _unlisten() {
        this.listeners?.abort();
        this.listeners = null;
        this.pressed = false;
    }

    /** Пауза порции. Браузер свободен и нет причин ждать: дальше. Игрок ждёт холст: только отдать кадр. */
    _gate(done) {
        if (this.hurrying || (performance.now() - this.idleAt < TOWER_PREP_IDLE_MS && this._quiet())) {
            setTimeout(done);
            return;
        }
        const check = (deadline) => {
            if (this.hurrying) {
                done();
            } else if (!deadline?.didTimeout && this._quiet()) {
                this.idleAt = performance.now();
                done();
            } else {
                setTimeout(() => this.app._whenIdle(check), TOWER_PREP_RETRY_MS);
            }
        };
        this.app._whenIdle(check);
    }

    turn() {
        return new Promise(this._idle);
    }

    /** Экран показан, запросы пришли, всё успокоилось. Если игрок вошёл в Башню раньше, ждать больше нечего. */
    async _settled() {
        let calmSince = performance.now();
        while (!this.hurrying) {
            await new Promise((done) => {
                this.wake = done;
                setTimeout(done, TOWER_PREP_RETRY_MS);
            });
            const now = performance.now();
            if (!this._quiet()) calmSince = now;
            else if (now - calmSince >= TOWER_PREP_SETTLE_MS) return;
        }
    }

    hurry() {
        this.hurrying = true;
        this.wake?.();
    }

    relax() {
        this.hurrying = false;
        this.shelf._dropTaken();
    }

    // ===================================
    //  Подготовка
    // ===================================

    /** На любом экране, после первого показа. Второй вызов отдаёт ту же работу. */
    start() {
        if (!TowerSceneShelf.usable) return Promise.resolve();
        this.job ??= this._background().catch((error) => {
            this.stage = 'failed';
            console.warn('[Tower] Prep:', error);
        });
        return this.job;
    }

    /** Опись прошлого сеанса: что лежит на диске, то нарисовано. */
    _open() {
        this.opened ??= this.shelf.open().then((saved) => {
            if (saved?.art) this.art.adopt(saved.art);
            return saved;
        });
        return this.opened;
    }

    async _background() {
        this._listen();
        this.stage = 'waiting';
        await this._settled();
        this.startedAt = performance.now();
        const saved = await this._open();
        if (this.aim) return;

        const screen = this._screen();
        if (saved && this.shelf.meta.screen === screen && this.shelf.meta.complete) {
            this.stage = 'stored';
            this.readyAt = performance.now();
            if (!this.aim) this._unlisten();
            return;
        }

        const maps = await TowerGame.readSceneMaps(this.app, () => this.turn());
        if (this.aim) return;
        if (!maps) {
            this.stage = 'skip';
            this._unlisten();
            return;
        }
        this.stage = 'painting';
        this._aimAt(maps.play);
        this.shelf.meta.screen = screen;
        this.shelf.meta.complete = false;
        await this._paintArt(maps.play, { slice: TOWER_PREP_SLICE_MS });
        for (const map of [maps.setup, maps.play]) {
            if (this.aim) break;
            await this.art.bakeFacade(map, { idle: this._idle, wait: 0, slice: TOWER_PREP_SLICE_MS });
        }
        // Тексты рисунков больше не нужны и лежат в кэше браузера
        this.art.texts.clear();
        this.stage = 'done';
        this.readyAt = performance.now();
        if (!this.aim) this._unlisten();
        this.finish();
    }

    /** Всё нарисовано. Кодирование догоняет на фоне и никого не держит: опись скажет «всё на месте», только когда всё записано. Тогда следующий запуск ничего не делает. */
    finish() {
        this.shelf.settled().then(() => {
            this.savedAt = performance.now();
            this.shelf.meta.complete = true;
            this.shelf.saveManifest();
        });
    }

    /** Два входа подряд или фон и вход не рисуют один и тот же рисунок дважды. */
    _paintArt(map, { slice } = {}) {
        const paint = () => this.art.load(this._list(map), { idle: this._idle, slice });
        this.painting = (this.painting ?? Promise.resolve()).then(paint, paint);
        return this.painting;
    }

    _screen() {
        return `${window.innerWidth}x${window.innerHeight}|${this.density}`;
    }

    _list(map) {
        return [...(TowerSceneWindows.artFor ? TowerSceneWindows.artFor(map) : TowerSceneWindows.ART), ...TowerSceneLift.ART, ...TowerSceneFinale.ART];
    }

    /** Лист рисунков точен под окно партии и ширину экрана. Они другие: всё готовое не подходит, размер рисунка важен до пикселя. */
    _aimAt(map) {
        let w = 0;
        let h = 0;
        map.windows.forEach((box) => {
            w = Math.max(w, box.w);
            h = Math.max(h, box.h);
        });
        const key = `${this.density}|${w}|${h}|${TowerSceneFinale.sizes().spark[0]}`;
        if (this.shelf.meta.artKey && this.shelf.meta.artKey !== key) {
            this.art.clear();
            this.shelf.wipe();
        }
        this.shelf.meta.artKey = key;
    }

    // ===================================
    //  Башня на экране
    // ===================================

    /** Палец на карточке или вход на экран: разбор листов идёт сразу, он не на главном потоке. */
    warm() {
        if (TowerSceneShelf.usable) this._open().then(() => this.shelf.warm());
    }

    /** Текстуры сцены получают всё готовое, недостающее дорисовывается. Вернулось: рисунки в текстурах. Фасад мост спрашивает сам, по настоящей карте. */
    async enter(scene, ahead) {
        this._listen();
        this.aim = ahead;
        const job = this.start();
        await this._open();
        await Promise.all([job, this.shelf.attach(scene, () => this.turn())]);
        this._aimAt(ahead);
        await this._paintArt(ahead);
        this.stage = 'done';
        this.readyAt ||= performance.now();
        if (this.shelf.meta.screen !== this._screen()) {
            this.shelf.meta.screen = this._screen();
            this.shelf.saveManifest();
        }
    }

    /** Сцена уничтожается, текстуры с ней. Листы остаются там, откуда их можно взять снова. */
    leave(scene) {
        this.aim = null;
        this.relax();
        this.shelf.leave(scene);
        if (!TowerSceneShelf.usable) this.art.clear();
        if (this.stage !== 'painting') this._unlisten();
    }
}
