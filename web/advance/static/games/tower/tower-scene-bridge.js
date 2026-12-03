/**
 * Мост между партией и холстом. tower.js знает только его, куски холста знает только он.
 * Разметка партии живёт как жила: классы, aria-label, disabled, цифры идут своим чередом и только скрыты стилями по data-render. Поэтому откат на DOM это снять атрибут,
 * а партия и деньги от холста не зависят: всё, что зовёт куски, идёт через _safe, и любое исключение молча оставляет игрока на DOM до конца экрана.
 * Холст включается только на настройке, между партиями. Слабым устройствам и reduced motion мост не создаётся вовсе.
 * Рисунки и фасад готовит TowerScenePrep заранее и хранит на телефоне, см. tower-scene-shelf.js: мост получает готовые листы и сверяет их с настоящей картой.
 */

// Этаж ниже этого уже мал под палец и в DOM растёт на ходу. До 44 px холст держит все этажи одной высоты, см. .tower-row.active-row в tower.css
const TOWER_CANVAS_MIN_FLOOR = 40;
// Над небом финала, под всеми кусками, порядок z на доске devtools/TOWER-CANVAS.md
const TOWER_CANVAS_FACADE_Z = -50;

/** Сотые доли пикселя: дробный хвост от снятого масштаба иначе давал бы другой ключ готового фасада на каждом замере. */
function towerCanvasFix(value) {
    return Math.round(value * 100) / 100;
}

class TowerSceneBridge {
    /** Кому положен холст. Слабым устройствам и reduced motion нет: у них нет анимаций, и DOM обходится дешевле текстур. */
    static allowed(game) {
        if (game._isCalm() || typeof ResizeObserver === 'undefined') return false;
        // Файл куска не разобрался: класса нет, партия идёт на DOM
        return typeof TowerScene !== 'undefined' && typeof TowerSceneArt !== 'undefined' && typeof TowerSceneWindows !== 'undefined'
            && typeof TowerSceneLift !== 'undefined' && typeof TowerSceneFinale !== 'undefined';
    }

    /** Этаж не меняет высоту на ходу. Иначе карта менялась бы на каждом ходу, а с ней и готовый фасад. */
    static _steady(map) {
        const spread = list => Math.max(...list) - Math.min(...list);
        return spread([...map.rows.values()].map(box => box.h)) <= 1 && spread([...map.windows.values()].map(box => box.h)) <= 1;
    }

    constructor(game) {
        this.game = game;
        this.section = game.elements.gridSection;
        this.grid = game.elements.grid;
        this.density = window.devicePixelRatio || 1;
        this.dead = false;            // холст на этом экране больше не включится
        this.preparing = false;
        this.loaded = false;          // рисунки готовы, можно собирать
        this.showQueued = false;
        this.scene = null;
        this.prep = null;
        this.art = null;
        this.canvas = null;
        this.windows = null;
        this.lift = null;
        this.finale = null;
        this.ahead = null;            // карта партии, снятая на настройке
        this.width = 0;               // размер секции, под который сейчас стоит холст
        this.height = 0;
        this.facade = null;
        this.facadeName = '';
        this.fitRun = 0;              // новая смена размера отменяет ответ по прежней
        this.facadeBusy = false;      // ждём новый фасад: новый вызов bakeFacade отменил бы его
        this.floors = new Map();      // этаж => что горит на шкале
        this.held = null;             // окно под пальцем
        this.pending = null;          // окно, ждущее ответа сервера
        this.listeners = null;
        this.resizer = null;
        // Игрок ждёт холст под каркасом: скрытому зданию незачем считать стили окон с номерами и утками
        this.section.dataset.render = game.sceneWait ? 'canvas' : 'dom';
    }

    // ===================================
    //  Включение
    // ===================================

    /** Настройка: включаем холст. Партия уже идёт: рисунки готовятся к следующей. */
    plan() {
        if (this.dead) return;
        this._prepare();
        this._swap();
    }

    /** Партия началась. Холст не успел подготовиться: она идёт на DOM, а следующая снова попробует холст. */
    begin() {
        this.section.dataset.render = this.game.scene ? 'canvas' : 'dom';
    }

    _atRest() {
        const { game } = this;
        return game.phase === 'setup' && !game.isProcessing && !game.closingTimer;
    }

    _swap() {
        const { game } = this;
        if (this.dead || !this._atRest() || game.scene || !this.loaded || this.showQueued) return;
        this.showQueued = true;
        const show = () => {
            this._show().catch(error => this.fail(error)).finally(() => {
                this.showQueued = false;
                this._swap();
            });
        };
        if (game.sceneWait) this._whenSettled(show);
        else game.app._whenIdle(show);
    }

    /** Игрок ждёт. Но экран ещё въезжает, а карта снимается с его положения на экране: край холста стоял бы мимо пикселя и мылился. */
    _whenSettled(action) {
        const { app } = this.game;
        const check = () => {
            if (app._viewMotion) requestAnimationFrame(check);
            else action();
        };
        check();
    }

    async _show() {
        const { game } = this;
        if (this.dead || game.scene || !this._atRest()) return;
        const map = this._readMap();
        if (!TowerSceneBridge._steady(map)) throw new Error('этаж меняет высоту');
        const name = await this.art.bakeFacade(map);

        // Пока рисовался фасад, игрок мог начать партию или экран мог сменить размер: тогда решаем заново
        if (this.dead || !name || !this._atRest()) return;
        const { width, height } = this._readSize();
        if (width !== map.width || height !== map.height) return;

        this._applyMap(map, name);
        if (!this.windows) {
            this._assemble(map);
            // Листы кусков под раскладку партии рисуются здесь, а не в шаге старта партии
            [this.windows, this.lift, this.finale].forEach(piece => piece.prepare(this.ahead));
        }
        this._resetPieces(false);
        this.section.dataset.render = 'canvas';
        game.scene = this;
        game._placeLift(true);
        this.scene?.invalidate();
        game._sceneShown();
        game.app._whenIdle(() => this._bakeAhead());
    }

    // ===================================
    //  Сборка
    // ===================================

    _prepare() {
        if (this.preparing) return;
        this.preparing = true;
        this._load().catch(error => this.fail(error));
    }

    async _load() {
        const { game } = this;
        const prep = TowerScenePrep.of(game.app);
        if (game.sceneWait) {
            prep.hurry();
            prep.warm();
            // Разбор листов уже идёт в стороне, а замер и заливка на главном потоке не мешают первому кадру экрана
            await new Promise(done => requestAnimationFrame(() => setTimeout(done)));
        }
        // Вернулись в идущую партию или перестали ждать: готовить дальше только в покое
        if (!game.sceneWait) await prep.turn();
        if (this.dead) return;

        const ahead = this._readPlayMap();
        this.ahead = ahead;
        // Низкий экран: в партии текущий этаж выше остальных. Равные этажи тут не сверяются: могли вернуться в идущую партию, она доиграет на DOM, а следующая пойдёт на холсте
        if (window.matchMedia('(max-height: 667px)').matches || ahead.lift.floorH < TOWER_CANVAS_MIN_FLOOR) throw new Error('этаж мал под палец');

        const canvas = document.createElement('canvas');
        canvas.className = 'tower-scene-canvas';
        canvas.setAttribute('aria-hidden', 'true');
        this.canvas = canvas;
        this.section.prepend(canvas);
        this.scene = new TowerScene(canvas, { width: ahead.view.width, height: ahead.view.height, density: this.density, onLost: () => this.fail(new Error('контекст потерян')) });
        if (!this.scene.ok) throw new Error('нет WebGL');

        this.prep = prep;
        this.art = prep.art;
        await prep.enter(this.scene, ahead);
        if (this.dead) return;

        this._watch();
        this.loaded = true;
        this._swap();
    }

    _assemble(map) {
        const { scene, art, density, game } = this;
        this.windows = new TowerSceneWindows(scene, map, { calm: false, art, density });
        this.lift = new TowerSceneLift(scene, map, {
            calm: false,
            art,
            density,
            config: game.config,
            onPlateCover: (row, covered) => this.grid.querySelector(`.tower-row[data-row="${row}"] .tower-plate`)?.classList.toggle('is-under-cabin', covered),
        });
        this.finale = new TowerSceneFinale(scene, map, { calm: false, windows: this.windows, lift: this.lift, haptic: kind => game._haptic(kind), density });
        this.windows.build();
        this.lift.build();
        this.finale.build();
    }

    _watch() {
        this.listeners = new AbortController();
        const { signal } = this.listeners;
        this.resizer = new ResizeObserver(() => this._onResize());
        this.resizer.observe(this.section);
        this.grid.addEventListener('pointerdown', event => this._onPress(event), { passive: true, signal });
        // Палец могли увести с окна: отпускание ловится где угодно
        window.addEventListener('pointerup', () => this._onRelease(), { passive: true, signal });
        window.addEventListener('pointercancel', () => this._onRelease(), { passive: true, signal });
        document.addEventListener('visibilitychange', () => this._onVisibility(), { signal });
    }

    // ===================================
    //  Размеры
    // ===================================

    /** Настоящий размер секции: getBoundingClientRect дал бы его вместе с движением _playFlip. */
    _readSize() {
        const style = getComputedStyle(this.section);
        return { width: towerCanvasFix(parseFloat(style.width)), height: towerCanvasFix(parseFloat(style.height)) };
    }

    /** Карта снимается с DOM: раскладка та же, что в DOM-версии, скрытие её не трогает. Масштаб снимается: поле могло ехать, пока она читается. */
    _readMap() {
        const { section, grid, density } = this;
        const { building } = this.game.elements;
        const { width, height } = this._readSize();
        const frame = section.getBoundingClientRect();
        const scaleX = frame.width / width || 1;
        const scaleY = frame.height / height || 1;
        const box = (element) => {
            const rect = element.getBoundingClientRect();
            return {
                x: towerCanvasFix((rect.left - frame.left) / scaleX),
                y: towerCanvasFix((rect.top - frame.top) / scaleY),
                w: towerCanvasFix(rect.width / scaleX),
                h: towerCanvasFix(rect.height / scaleY),
            };
        };

        const windows = new Map();
        grid.querySelectorAll('.tower-tile').forEach((tile) => {
            windows.set(`${tile.dataset.row}-${tile.dataset.col}`, box(tile.querySelector('.tower-window')));
        });
        const rows = new Map();
        grid.querySelectorAll('.tower-row').forEach(row => rows.set(parseInt(row.dataset.row), box(row)));

        const beacon = building.querySelector('.tower-beacon');
        const sign = building.querySelector('.tower-sign-lit');
        const shaft = box(grid.querySelector('.tower-lift-shaft'));
        return {
            width,
            height,
            // Браузер ставит края блока на целые пиксели экрана. Холст того же размера не пересчитывается при компоновке и не мылится
            view: {
                width: (Math.round((frame.left + width) * density) - Math.round(frame.left * density)) / density,
                height: (Math.round((frame.top + height) * density) - Math.round(frame.top * density)) / density,
            },
            windows,
            rows,
            building: box(building),
            beacon: beacon?.offsetWidth ? box(beacon) : null,
            sign: sign ? box(sign) : null,
            lift: { x: shaft.x, w: shaft.w, top: shaft.y, h: shaft.h, floorH: rows.get(0).h },
            grid: box(grid),
            roof: box(building.querySelector('.tower-roof')),
            ground: box(building.querySelector('.tower-ground')),
            dial: box(grid.querySelector('.tower-lift-dial')),
            metrics: towerFacadeMetrics(building.closest('.tower-game-wrapper')),
        };
    }

    /**
     * Карта партии, пока идёт настройка. В партии секция выше на разницу формы и показателей. На один шаг ей задаётся эта высота: кадра в это время нет,
     * а стили меняет только высота, поэтому переходы не запускаются. Ошиблись на пиксель: фасад просто дорисуется на старте, по настоящей карте.
     */
    _readPlayMap() {
        const { section } = this;
        const { setupSection } = this.game.elements;
        if (setupSection.classList.contains('hidden')) return this._readMap();
        const metrics = parseFloat(getComputedStyle(section).getPropertyValue('--metrics-h')) || 56;
        section.style.flex = `0 0 ${this._readSize().height + setupSection.getBoundingClientRect().height - metrics}px`;
        try {
            return this._readMap();
        } finally {
            section.style.removeProperty('flex');
        }
    }

    /** Куски переезжают до смены размера холста: она сразу рисует кадр, и он должен быть уже новым. name: нового фасада ещё нет, старый растянут на новое место. */
    _applyMap(map, name) {
        if (name) {
            this._placeFacade(name, map);
        } else if (this.facade) {
            this.facade.w = map.width;
            this.facade.h = map.height;
        }
        this.windows?.relayout(map);
        this.lift?.relayout(map);
        this.finale?.relayout(map);
        this.scene.resize(map.view.width, map.view.height, this.density);
        this.width = map.width;
        this.height = map.height;
    }

    _placeFacade(name, map) {
        if (this.facade && this.facadeName === name) {
            this.facade.w = map.width;
            this.facade.h = map.height;
            return;
        }
        if (this.facade) this.scene.remove(this.facade);
        this.facade = this.scene.sprite(name, { x: 0, y: 0, w: map.width, h: map.height, z: TOWER_CANVAS_FACADE_Z });
        this.facadeName = name;
    }

    /**
     * Смена размера посреди партии. Наблюдатель работает после кадров этого шага, поэтому всё нужно успеть до показа.
     * Та же раскладка уже лежит в текстурах: bakeFacade отвечает сразу, и гонка отдаёт имя этой же микрозадачей. Новая рисуется кусками: до её конца стоит старый лист.
     */
    async _refit(map) {
        const run = ++this.fitRun;
        this.facadeBusy = false;
        // Старый лист уже растянут: новый догоняет в паузах браузера, не дожидаясь конца партии
        const baking = this.art.bakeFacade(map, { idle: done => this.game.app._whenIdle(done) });
        const ready = await Promise.race([baking, Promise.resolve(null)]);
        if (this.dead || run !== this.fitRun) return;
        this._applyMap(map, ready);
        if (ready) return;

        this.facadeBusy = true;
        const late = await baking;
        if (run !== this.fitRun) return;
        this.facadeBusy = false;
        if (this.dead || !late) return;
        this._placeFacade(late, map);
        this.scene.invalidate();
    }

    /** Первый старт не рисует фасад партии на глазах: он рисуется заранее, пока игрок выбирает ставку. */
    _bakeAhead() {
        if (this.dead || this.game.scene !== this || !this._atRest() || this.facadeBusy) return;
        this._safe(() => {
            const map = this._readPlayMap();
            if (!TowerSceneBridge._steady(map)) return;
            this.art.bakeFacade(map, { idle: done => this.game.app._whenIdle(done) }).then((name) => {
                if (name) this.prep.finish();
            }).catch(error => this.fail(error));
        });
    }

    _onResize() {
        if (this.game.scene !== this) return;
        this._safe(() => {
            const { width, height } = this._readSize();
            if (!width || !height || (width === this.width && height === this.height)) return;
            const map = this._readMap();
            if (!TowerSceneBridge._steady(map)) throw new Error('этаж меняет высоту');
            this._refit(map).catch(error => this.fail(error));
        });
    }

    _onVisibility() {
        this._safe(() => {
            if (document.hidden) this.scene.pause();
            else this.scene.resume();
        });
    }

    // ===================================
    //  Нажатие
    // ===================================

    _onPress(event) {
        if (this.game.scene !== this) return;
        const tile = event.target.closest('.tower-tile');
        if (!tile || tile.disabled) return;
        const held = { row: parseInt(tile.dataset.row), col: parseInt(tile.dataset.col) };
        this._safe(() => {
            this.windows.press(held.row, held.col, true);
            this.held = held;
        });
    }

    _onRelease() {
        const { held, pending } = this;
        if (!held) return;
        this.held = null;
        if (this.game.scene !== this || (pending?.row === held.row && pending.col === held.col)) return;
        this._safe(() => this.windows.press(held.row, held.col, false));
    }

    // ===================================
    //  Вызовы из tower.js, только пока здание на холсте
    // ===================================

    get running() {
        return Boolean(this.scene?.running);
    }

    enableRow(row) {
        this._safe(() => this.windows.enableRow(row));
    }

    lightRow(row, still) {
        this._safe(() => {
            this.windows.lightRow(row, { still });
            this.floors.forEach((state, floor) => {
                if (state.active && floor !== row) this._floor(floor, { active: false }, still);
            });
            this._floor(row, { active: true }, still);
        });
    }

    /** col: нажатое окно; null снимает отметку с этажа. */
    setPending(row, col) {
        this._safe(() => {
            if (col !== null) {
                this.pending = { row, col };
                this.windows.press(row, col, true);
                this.windows.setPending(row, true, col);
                return;
            }
            const last = this.pending;
            this.pending = null;
            this.windows.setPending(row, false, last?.col);
            if (last) this.windows.press(last.row, last.col, false);
        });
    }

    openSafe(row, col, instant) {
        this._safe(() => {
            this.windows.openSafe(row, col, { instant, mood: this.game._windowMood(row, col).trim() });
            this._floor(row, { completed: true }, instant);
        });
    }

    openEmpty(row, col) {
        this._safe(() => this.windows.openEmpty(row, col, { instant: false }));
    }

    moveDuck(row, col) {
        this._safe(() => this.windows.moveDuck?.(row, col));
    }

    placeLift(row, plan) {
        this._safe(() => this.lift.moveTo(row, plan));
    }

    dropLift(plan) {
        this._safe(() => this.lift.drop(plan));
    }

    twinkle() {
        this._safe(() => this.lift.twinkle());
    }

    /** Партия кончилась: текущего этажа больше нет, этаж ошибки или вывода отмечен. */
    endRows(hit, passed) {
        this._safe(() => {
            this.windows.lightRow(-1, { still: false });
            this.floors.forEach((state, floor) => {
                if (state.active) this._floor(floor, { active: false });
            });
            if (hit) this._floor(hit.row, { struck: true });
            else if (passed > 0) this._floor(passed - 1, { reached: true });
        });
    }

    playFinale(outcome, hit, passed) {
        this._safe(() => {
            const { game } = this;
            const moments = TowerSceneFinale.moments(outcome, { hit, passed, picked: game.revealedTiles, grid: game.gridData });
            this.lift.setOutcome?.(outcome);
            this.finale.play(outcome, { hit, passed, moments, currency: game.currency });
        });
    }

    reset(closing) {
        this._safe(() => this._resetPieces(closing));
    }

    _resetPieces(closing) {
        this.finale.stop(closing);
        this.windows.reset(closing);
        this.lift.reset(closing);
        this.floors.clear();
        this.held = null;
        this.pending = null;
    }

    _floor(row, change, still = false) {
        const state = { active: false, completed: false, reached: false, struck: false, ...this.floors.get(row), ...change };
        this.floors.set(row, state);
        this.lift.setFloor(row, { ...state }, { still });
    }

    // ===================================
    //  Откат и уборка
    // ===================================

    _safe(action) {
        if (this.dead) return undefined;
        try {
            return action();
        } catch (error) {
            this.fail(error);
            return undefined;
        }
    }

    /** Нет WebGL, потерян контекст, ошибка в куске: партия тихо продолжается на DOM, разметка всё это время была в нужном состоянии. */
    fail(error) {
        if (this.dead) return;
        console.warn('[Tower] Canvas:', error);
        this.dead = true;
        this._release();
        this.section.dataset.render = 'dom';
        this.game._sceneFailed();
    }

    destroy() {
        this.dead = true;
        this._release();
        delete this.section.dataset.render;
    }

    _release() {
        if (this.game.scene === this) this.game.scene = null;
        this.listeners?.abort();
        this.listeners = null;
        this.resizer?.disconnect();
        this.resizer = null;
        this.prep?.leave(this.scene);
        // Рисунки живут дольше экрана: их держит TowerScenePrep, с этой сценой уходят только текстуры
        [this.finale, this.lift, this.windows, this.scene].forEach((part) => {
            try {
                part?.destroy?.();
            } catch (error) {
                console.warn('[Tower] Canvas:', error);
            }
        });
        this.finale = null;
        this.lift = null;
        this.windows = null;
        this.art = null;
        this.scene = null;
        this.facade = null;
        this.floors.clear();
        this.loaded = false;
        this.canvas?.remove();
        this.canvas = null;
    }
}
