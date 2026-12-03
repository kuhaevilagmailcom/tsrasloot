// =============================================
//  CRASH: ракета посреди поля
// =============================================

// Общее с карточкой на главной лежит в CRASH_FLIGHT в app.js: место и размер кадра, спокойный участок стикера, дуга взлёта, пульс, линии воздуха, падение. Здесь только то, что есть только в игре
const ROCKET = {
    ...CRASH_FLIGHT,
    STILL: CRASH_HERO.ROCKET_STILL,
    STICKER: CRASH_HERO.ROCKET_STICKER,
    // Кадры стикера листом, без белых линий: их рисует холст, см. _drawStreaks. Собирает devtools/bake-rocket.mjs
    SHEETS: CRASH_HERO.ROCKET_SHEETS,
    // Слои огня в композиции стикера и сопло в её координатах: огонь растёт из сопла. Сам файл стикера не меняется
    FLAME_FIRST: 32,
    FLAME_LAST: 49,
    NOZZLE_X: 245,
    NOZZLE_Y: 500,
    // Наклон меньше этого на взлёте не пишется: нос сдвигается меньше чем на четверть точки, а каждая запись наклона стоит новой раскладки по слоям
    TURN_STEP: 0.002,
    // Наклон на волне идёт на компоновщике одной анимацией на столько секунд вперёд: раунд до 250× это 37 с. Раз в секунду сверяется с часами раунда и подводится, если разошлись сильнее этого
    TILT_SPAN_S: 40,
    TILT_SYNC_MS: 1000,
    TILT_SLIP_MS: 120,
    // Картинка вместо стикера: огонь в ней не уменьшить, он либо целиком есть, либо отрезан
    STILL_LIT_FROM: 0.7,
    // Стикер идёт от кадров поля, медленнее своих 60 в секунду
    STICKER_EVERY_MS: 33,
    // Кадр живого стикера это сотни узлов, на слабом телефоне он съедает полёт. В полёте играет лист готовых кадров. Тяжёлая подготовка ждёт, пока на поле ничего не движется и игрок не нажимает
    REEL_GAP_MS: 24,
    REEL_WAIT_MS: 400,
    REEL_TOUCH_MS: 400,
    // Кадров ещё нет, а полёт уже идёт и телефон не тянет: стикер замирает, а линия продолжает идти ровно
    LIVE_FRAME_LIMIT: 24,

    // После падения новая ракета подъезжает на старт снизу
    PARK_MS: 480,
    PARK_RISE: 64,
    SETTLE_MS: 320,
    // Перед концом отсчёта двигатель прогревается: дрожь и малый огонь. Сервер задержал старт: столько ждём и успокаиваемся
    WARM_MS: 1800,
    WARM_FLAME_FROM: 0.4,
    WARM_FLAME: 0.6,
    WARM_SHAKE: 1.4,
    WARM_HOLD_MS: 3000,

    // Взлёт по сигналу сервера: вспышка, огонь с запасом, отдача назад и дуга на середину поля
    IGNITE_MS: 90,
    IGNITE_PEAK: 1.25,
    IGNITE_SETTLE_MS: 220,
    KICK: 3.5,
    KICK_IN_MS: 50,
    KICK_OUT_MS: 170,
    LAUNCH_SHAKE: 1.4,
    LAUNCH_SHAKE_MS: 600,
    JOIN_MS: 200,

    // Пульс идёт на компоновщике и кадров поля не просит, см. PULSE. Двигатель встал: за это время ракета доходит до своего размера
    PULSE_END_MS: 220,

    // След и линии воздуха, только холст
    PIECES: 160,
    // Пятно крупнее своей картинки растягивается кубическим сэмплером, мелкие идут простым: одним вызовом отрисовки и без разницы на глаз
    PIECE_SOFT_RADIUS: 32,
    // Горючее горит у сопла, остывает в дым, тот остаётся в воздухе и уезжает вместе со шкалой, капли падают вниз. Огонь в каждой порции, дым и капли через раз
    EXHAUST_RATE: 0.042,
    EXHAUST_RATE_POWER: 0.028,
    EXHAUST_SMOKE_EVERY: 2,
    EXHAUST_DROP_EVERY: 3,
    // Дым идёт по пути, а не по времени: ракета разгоняется, а след остаётся сплошным
    FALL_SMOKE_STEP: 5,
    // Падение отдаёт в поле: один толчок вниз
    FALL_JOLT: 3,
    FALL_JOLT_MS: 300,

    // В точке падения вспышка
    FLASH_MS: 320,

    FUEL: [255, 204, 110],
    EMBER: [255, 168, 72],
    VAPOR: [150, 150, 156],
    SMOKE: [128, 128, 132],
    DUST: [176, 170, 162],
};

// Сдвиг, наклон и масштаб отдельными свойствами: каждому своё время записи. Старые WebView их не знают, там один transform
const ROCKET_SPLIT_MOVE = Boolean(window.CSS?.supports?.('translate', '1px'));
// Вдоль оси картинки, она смотрит вверх-вправо на 45°
const ROCKET_PULSE = ROCKET.PULSE.map(([along, across, offset]) => ({ transform: `rotate(-45deg) scale(${along}, ${across}) rotate(45deg)`, offset, easing: 'ease-in-out' }));

/**
 * Ракета: настоящий стикер поверх холста, как на карточке главной. Двигать его transform ничего не стоит, холст рисует только то, что вокруг.
 * Огонь стикера собран в свою группу: на старте огня нет, при падении он гаснет, сам рисунок тот же. Белые линии стикера скрыты: в игре их рисует холст, дрожь и пульс ракеты их не трогают.
 * В полёте держится посредине поля по ширине носом вправо и плавно ходит вверх и вниз по волне, без дрожи: движение дают шкала, волна, след и линии воздуха, сама ракета ещё редко вытягивается и сжимается.
 * Падает только по настоящему сигналу сервера, fall зовёт _enterCrash. В покое кадров нет.
 * Без движения и на слабых устройствах вместо стикера картинка и вокруг ничего нет, как на главной. Стикер не загрузился: летит та же картинка.
 */
class CrashRocket {
    constructor(game, flyer) {
        this.game = game;
        this.flyer = flyer;
        this.body = flyer.firstElementChild;
        this.pulseBox = this.body.firstElementChild;
        this.sticker = flyer.querySelector('.crash-sticker');
        this.alive = true;
        this.touchedAt = -Infinity;

        // off, pad, fly, fall
        this.state = 'off';
        this.box = 0;
        this.hidden = true;
        this.shownOpacity = -1;
        this.shownLeft = NaN;
        this.shownTop = NaN;
        this.shownTurn = NaN;
        this.shownSize = 1;
        this.moveHold = null;

        // Где сейчас точка кадра и куда смотрит нос
        this.x = 0;
        this.y = 0;
        this.shownY = 0;
        this.screenY = 0;
        this.angle = ROCKET.HEADING;
        this.power = 0;
        this.drift = 0;
        this.pulse = null;
        this.tilt = null;
        this.tiltSyncAt = 0;
        this.tiltFrom = 0;
        this.tiltMs = 0;
        // Взлёт: высота на экране, откуда он начался, идёт ли дуга, её точки для полосы за ракетой. stop: двигатель встал раньше, чем ракета вышла на прямую
        this.launchY = null;
        this.rising = false;
        this.climb = [];
        this.stop = null;

        // Стикер
        this.anim = null;
        this.flame = null;
        this.flameShown = 1;
        this.flameFrom = 0;
        this.stillLit = true;
        this.stickerAt = 0;
        this.stickerFrame = 0;
        this.stickerRun = ROCKET.CALM_START;
        this.reel = null;
        this.reelOn = false;
        this.reelIndex = -1;
        this.reelPen = null;

        // Часы
        this.parkAt = -Infinity;
        this.parking = false;
        this.shownOnce = false;
        this.warmAt = Infinity;
        this.warming = false;
        this.wakeTimer = null;
        this.launchAt = -Infinity;
        this.igniting = false;
        this.flip = null;
        this.heightBefore = 0;
        this.yBefore = 0;
        this.cooling = false;
        this.appearAt = -Infinity;
        this.fallAt = -Infinity;
        this.path = null;

        // Вокруг ракеты
        this.pieces = Array.from({ length: ROCKET.PIECES }, () => ({ life: 0 }));
        this.nextPiece = 0;
        this.livePieces = 0;
        this.emitDebt = 0;
        this.emitted = 0;
        this.smokeFromX = 0;
        this.smokeFromY = 0;
        this.drawnAt = 0;
        this.streaks = ROCKET.STREAK_LANES.map(([side, share]) => ({ side, share, length: 1, speed: 1 }));
        this.streaksShown = 0;
        this.softDots = new Map();
    }

    get calm() {
        return this.game._calm;
    }

    /** Без стикера и всего, что вокруг него. */
    get plain() {
        return this.game._calm || this.game._low;
    }

    destroy() {
        this.alive = false;
        clearTimeout(this.wakeTimer);
        this._holdMove(false);
        this._stopPulse();
        this._stopTilt();
        this.dropSticker();
    }

    // ===================================
    //  Стикер
    // ===================================

    /** Сеть и сборка сотен узлов стикера не должны попасть на взлёт и в полёт: заранее и когда браузер свободен. Вошли посреди полёта: до конца раунда летит картинка. */
    async loadSticker() {
        if (this.plain) return;
        const { app } = this.game;
        const touched = () => { this.touchedAt = performance.now(); };
        document.addEventListener('pointerdown', touched, { capture: true, passive: true });
        try {
            await new Promise(done => app._whenIdle(done));
            await this._quietTurn();
            if (!this.alive || this.plain) return;

            const anim = await app.playTgsAnimation(this.sticker, ROCKET.STICKER, { loop: true, autoplay: false });
            if (!anim) return;
            if (!anim.isLoaded) await new Promise(done => anim.addEventListener('DOMLoaded', done));
            if (!this.alive || this.plain) {
                app._destroyAnimation(anim);
                return;
            }

            this.anim = anim;
            this._rigSticker(anim);
            anim.goToAndStop(0, true);
            this.flameShown = -1;
            this._setFlame(this.state === 'fly' ? 1 : 0);
            this.flyer.classList.add('has-sticker');
            await this._loadReel();
        } finally {
            document.removeEventListener('pointerdown', touched, { capture: true });
        }
    }

    /**
     * Кадры стикера готовым листом, тем же, что у карточки на главной: файл разбирается вне главного потока. Не вышло: остаётся живой стикер.
     * Лист берётся не меньше кадра на экране: растянутая ракета мылится. Он один раз ложится на свой холст ровно в размер кадра, дальше кадры копируются точка в точку.
     */
    async _loadReel() {
        await this._quietTurn();
        if (!this.alive || !this.anim) return;

        const side = Math.round(this.box * (window.devicePixelRatio || 1));
        const sheets = ROCKET.SHEETS;
        const wanted = sheets.find(sheet => sheet.cell >= side) ?? sheets[sheets.length - 1];
        try {
            const { image, cell } = await loadRocketSheet(wanted.cell, sheets);
            await this._quietTurn();
            if (!this.alive || !this.anim) {
                image.close?.();
                return;
            }

            const { ROCKET_SHEET_FRAMES: frames, ROCKET_SHEET_COLS: columns, ROCKET_SHEET_GAP: gap } = CRASH_HERO;
            const size = Math.min(side, cell);
            const atlas = document.createElement('canvas');
            atlas.width = size * columns;
            atlas.height = size * Math.ceil(frames / columns);
            const pen = atlas.getContext('2d');
            pen.imageSmoothingQuality = 'high';
            for (let i = 0; i < frames; i++) {
                const column = i % columns;
                const row = Math.floor(i / columns);
                pen.drawImage(image, column * (cell + gap), row * (cell + gap), cell, cell, column * size, row * size, size, size);
            }
            image.close?.();
            this._attachReel({ atlas, size, columns, frames, total: this.anim.totalFrames });
        } catch (error) {
            console.warn('[Crash] Стикер остаётся живым:', error);
        }
    }

    /** Тяжёлая подготовка ждёт, пока что-то движется по кадрам или игрок только что нажал. */
    _quietBlocked() {
        return this.state === 'fly' || this.busy() || Boolean(this.game._fade) || performance.now() - this.touchedAt < ROCKET.REEL_TOUCH_MS;
    }

    _quietTurn() {
        return new Promise(done => {
            const check = () => {
                if (!this.alive || !this._quietBlocked()) done();
                else setTimeout(check, ROCKET.REEL_WAIT_MS);
            };
            setTimeout(check, ROCKET.REEL_GAP_MS);
        });
    }

    _attachReel(reel) {
        this.reel = reel;
        const canvas = document.createElement('canvas');
        canvas.className = 'crash-reel';
        canvas.width = reel.size;
        canvas.height = reel.size;
        this.pulseBox.appendChild(canvas);
        this.reelPen = canvas.getContext('2d');
        // Первый кадр сразу: лист доедет до видеокарты сейчас, а не на взлёте
        this.reelPen.drawImage(reel.atlas, 0, 0, reel.size, reel.size, 0, 0, reel.size, reel.size);
        this.reelIndex = 0;
    }

    _setReel(on) {
        if (on === this.reelOn) return;
        this.reelOn = on;
        if (on) this._drawReel();
        this.flyer.classList.toggle('has-reel', on);
    }

    _drawReel() {
        const { reel } = this;
        const index = Math.floor((this.stickerFrame / reel.total) * reel.frames) % reel.frames;
        if (index === this.reelIndex) return;
        this.reelIndex = index;
        const { size, columns } = reel;
        this.reelPen.clearRect(0, 0, size, size);
        this.reelPen.drawImage(reel.atlas, (index % columns) * size, Math.floor(index / columns) * size, size, size, 0, 0, size, size);
    }

    /** Телефон не тянет: дальше летит картинка. */
    dropSticker() {
        if (!this.anim) return;
        this.game.app._destroyAnimation(this.anim);
        this.anim = null;
        this.flame = null;
        this.sticker.replaceChildren();
        this._setReel(false);
        this.reel = null;
        this.flyer.classList.remove('has-sticker');
    }

    /**
     * Группа для огня, белые линии скрыты насовсем. Слои показывает и прячет сам lottie, а обёртку он не трогает.
     * Слои стоят в документе подряд, в обратном порядке: соседние попадают в одну группу.
     */
    _rigSticker(anim) {
        const layers = anim.renderer?.elements;
        const comp = layers?.find(layer => layer?.data?.ty === 0);
        if (!comp?.elements) return;

        const wrap = (list) => {
            const groups = [];
            let group = null;
            list.forEach(layer => {
                const node = layer.getBaseElement();
                if (!node) return;
                if (!group || node.previousSibling !== group) {
                    group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
                    node.parentNode.insertBefore(group, node);
                    groups.push(group);
                }
                group.appendChild(node);
            });
            return groups;
        };

        const isFlame = (layer) => layer?.data?.ty === 4 && layer.data.ind >= ROCKET.FLAME_FIRST && layer.data.ind <= ROCKET.FLAME_LAST;
        [this.flame = null] = wrap(comp.elements.filter(isFlame).reverse());
        wrap(layers.filter(layer => layer?.data?.ty === 4).reverse()).forEach(group => group.setAttribute('display', 'none'));
    }

    _setFlame(value) {
        if (value === this.flameShown) return;
        this.flameShown = value;

        const stillLit = value >= ROCKET.STILL_LIT_FROM;
        if (stillLit !== this.stillLit) {
            this.stillLit = stillLit;
            this.flyer.classList.toggle('is-unlit', !stillLit);
        }

        const { flame } = this;
        if (!flame) return;
        if (value <= 0) {
            flame.setAttribute('display', 'none');
            return;
        }
        flame.removeAttribute('display');
        const { NOZZLE_X: x, NOZZLE_Y: y } = ROCKET;
        flame.setAttribute('transform', `translate(${x} ${y}) scale(${(0.55 + 0.45 * value).toFixed(3)} ${value.toFixed(3)}) translate(${-x} ${-y})`);
    }

    /** Только на компоновщике, запускается один раз за полёт. */
    _setPulse() {
        if (this.plain) {
            this._stopPulse();
            return;
        }
        if (!this.pulse) this.pulse = this.pulseBox.animate(ROCKET_PULSE, { duration: ROCKET.PULSE_MS, iterations: Infinity });
    }

    /** soft: двигатель встал, ракета доходит до своего размера, а не прыгает к нему. */
    _stopPulse(soft = false) {
        if (!this.pulse) return;
        const from = soft ? getComputedStyle(this.pulseBox).transform : 'none';
        this.pulse.cancel();
        this.pulse = null;
        if (from !== 'none') this.pulseBox.animate({ transform: [from, 'none'] }, { duration: ROCKET.PULSE_END_MS, easing: 'ease-out' });
    }

    _stepSticker(now) {
        const { anim } = this;
        if (!anim) return;
        const passed = now - this.stickerAt;
        if (passed < ROCKET.STICKER_EVERY_MS) return;
        this.stickerAt = now;
        const { CALM_FROM, CALM_SPAN } = ROCKET;
        this.stickerRun = (this.stickerRun + Math.min(passed, 100) * ROCKET.STICKER_PER_MS) % (CALM_SPAN * 2);
        const run = this.stickerRun < CALM_SPAN ? this.stickerRun : CALM_SPAN * 2 - this.stickerRun;
        this.stickerFrame = (CALM_FROM + run) % anim.totalFrames;
        if (this.reelOn) this._drawReel();
        else if (this.game._frameAverage <= ROCKET.LIVE_FRAME_LIMIT) anim.goToAndStop(this.stickerFrame, true);
    }

    // ===================================
    //  Положение
    // ===================================

    resize() {
        const { width, height } = this.game._geo;
        const box = flightBox(width);
        if (box !== this.box) {
            this.box = box;
            this.flyer.style.width = `${box}px`;
            this.flyer.style.height = `${box}px`;
        }
        if (height !== this.heightBefore) {
            this.heightBefore = height;
            this.yBefore = this.shownY;
        }
        if (this.parking || this.flip) this.game._requestFrames();
    }

    /**
     * Поле поменяло высоту и доезжает масштабом: ракета не прыгает в первом кадре и держит форму, как шапка и лента.
     * На старте расстояние до нового места сходит на нет за то же время, на взлёте дуга идёт по экрану, а масштаб поля из неё вычитается.
     */
    fieldFlipped(before, after, keepShape, timing) {
        if (this.hidden) return;
        this.body.animate(keepShape, timing);
        if (this.state !== 'pad' && !this.rising) return;
        const gap = this.state === 'pad' ? this.yBefore * (after / before) - this._padPose().y : 0;
        this.flip = { at: performance.now(), ms: timing.duration, gap, squeeze: before / after };
        this.game._requestFrames();
    }

    _flipGap(now) {
        const { flip } = this;
        if (!flip) return 0;
        const share = heroClamp((now - flip.at) / flip.ms);
        if (share >= 1) {
            this.flip = null;
            return 0;
        }
        return flip.gap * (1 - heroEase(share));
    }

    /** Высота на экране в координатах поля: пока оно сжато масштабом, та же точка экрана лежит в нём ниже. */
    _unsqueezed(screenY, now) {
        const { flip } = this;
        if (!flip) return screenY;
        const share = heroClamp((now - flip.at) / flip.ms);
        if (share >= 1) {
            this.flip = null;
            return screenY;
        }
        return screenY / (flip.squeeze + (1 - flip.squeeze) * heroEase(share));
    }

    /** Пишет только то, что изменилось: без волны ракета стоит, и её слой кадр за кадром не трогается. */
    _place(x, y, angle, size = 1) {
        const left = x - ROCKET.ANCHOR_X * this.box;
        const top = y - ROCKET.ANCHOR_Y * this.box;
        const turn = ROCKET.HEADING - angle;
        const { style } = this.flyer;
        if (!ROCKET_SPLIT_MOVE) {
            if (left === this.shownLeft && top === this.shownTop && turn === this.shownTurn && size === this.shownSize) return;
            this.shownLeft = left;
            this.shownTop = top;
            this.shownTurn = turn;
            this.shownSize = size;
            const scale = size === 1 ? '' : ` scale(${size.toFixed(3)})`;
            style.transform = `translate3d(${left.toFixed(2)}px, ${top.toFixed(2)}px, 0) rotate(${turn.toFixed(4)}rad)${scale}`;
            return;
        }
        if (left !== this.shownLeft || top !== this.shownTop) {
            this.shownLeft = left;
            this.shownTop = top;
            style.translate = `${left.toFixed(2)}px ${top.toFixed(2)}px`;
        }
        if (turn !== this.shownTurn && (this.state !== 'fly' || !(Math.abs(turn - this.shownTurn) < ROCKET.TURN_STEP) || !this.rising)) {
            this.shownTurn = turn;
            style.rotate = `${turn.toFixed(4)}rad`;
        }
        if (size !== this.shownSize) {
            this.shownSize = size;
            style.scale = size === 1 ? '' : size.toFixed(3);
        }
    }

    /**
     * Пока на сдвиге есть анимация, хоть и пустая, Blink обновляет его прямо на слое: на взлёте и на волне каждый кадр обходится без новой раскладки по слоям.
     * Задержка держит её до начала: так она уже считается, но не пересчитывается в стиле на каждом кадре.
     */
    _holdMove(on) {
        if (on === Boolean(this.moveHold) || !ROCKET_SPLIT_MOVE) return;
        if (on) {
            this.moveHold = this.flyer.animate({ translate: ['0px 0px', '0px 0px'] }, { duration: 1e9, delay: 1e9, composite: 'add' });
        } else {
            this.moveHold.cancel();
            this.moveHold = null;
        }
    }

    /**
     * Наклон на волне: нос смотрит по ходу движения и на отдышке выравнивается. Неосевой поворот браузер не обновляет напрямую, запись на каждом кадре это новая раскладка по слоям,
     * поэтому он идёт на компоновщике свойством rotate у .crash-flyer-body, одной анимацией на весь раунд из таблицы волны. Вернёт наклон для того, что рисует холст: следа, линий воздуха и начала падения.
     */
    _leanOnWave(now, seconds) {
        const wave = this.game._wave;
        if (!this.game._geo.course.wave || !wave) {
            this._stopTilt();
            return 0;
        }
        if (seconds <= GRAPH.WAVE_FROM) return 0;
        if (ROCKET_SPLIT_MOVE) {
            const at = (seconds - this.tiltFrom) * 1000;
            if (!this.tilt || at >= this.tiltMs) {
                this._stopTilt();
                const { frames, from, ms } = wave.tiltFrames(seconds, ROCKET.TILT_SPAN_S);
                this.tilt = this.body.animate(frames, { duration: ms });
                this.tilt.currentTime = (seconds - from) * 1000;
                this.tiltFrom = from;
                this.tiltMs = ms;
                this.tiltSyncAt = now;
            } else if (now - this.tiltSyncAt > ROCKET.TILT_SYNC_MS) {
                this.tiltSyncAt = now;
                if (Math.abs(this.tilt.currentTime - at) > ROCKET.TILT_SLIP_MS) this.tilt.currentTime = at;
            }
        }
        return wave.angleAt(seconds);
    }

    _stopTilt() {
        if (!this.tilt) return;
        this.tilt.cancel();
        this.tilt = null;
    }

    _setOpacity(value) {
        if (this.hidden) {
            this.hidden = false;
            this.shownOnce = true;
        }
        if (Math.abs(value - this.shownOpacity) < 0.004) return;
        this.shownOpacity = value;
        this.flyer.style.opacity = value.toFixed(3);
    }

    /** Только прозрачность: после visibility на обёртке дети в Chromium иногда оставались скрытыми, и ракета пропадала на весь раунд. */
    _hide() {
        if (this.hidden) return;
        this.hidden = true;
        this.shownOpacity = 0;
        this.flyer.style.opacity = '0';
    }

    /** Старт: на базовой линии, в любой сцене одной и той же. */
    _padPose() {
        return flightPad(this.box, this.game._geo.plot.base);
    }

    _setCooling(on) {
        if (on === this.cooling) return;
        this.cooling = on;
        this.game.elements.field?.classList.toggle('is-cooling', on);
    }

    // ===================================
    //  Смена состояний
    // ===================================

    _stopWarm() {
        clearTimeout(this.wakeTimer);
        this.wakeTimer = null;
        this.warmAt = Infinity;
        this.warming = false;
    }

    /** Ракета на старте. animated: новая подъезжает снизу, после падения. */
    park(animated) {
        this._setCooling(false);
        this._holdMove(false);
        this._stopPulse();
        this._stopTilt();
        const now = performance.now();
        if (this.state === 'pad') {
            if (!this.game._geo) return;
            // Поле сменило высоту: ракета переезжает, а не прыгает
            const gap = this.y - this._padPose().y;
            if (!this.plain && !this.parking && Math.abs(gap) > 1) {
                this.flip = { at: now, ms: ROCKET.SETTLE_MS, gap, squeeze: 1 };
                this.game._requestFrames();
            }
            if (!this.parking) this._padFrame(now);
            return;
        }
        // Первое появление на экране тоже подача, а не вспышка
        const first = !this.shownOnce;
        this.state = 'pad';
        this.rising = false;
        this.climb.length = 0;
        this.stop = null;
        this.pieces.forEach(piece => { piece.life = 0; });
        this.livePieces = 0;
        this.streaksShown = 0;
        this.parking = (Boolean(animated) || first) && !this.plain;
        this.parkAt = now;
        this._setFlame(0);
        this._setReel(false);
        this.anim?.goToAndStop(0, true);
        this.stickerFrame = 0;
        this.stickerRun = ROCKET.CALM_START;
        if (this.parking) this.game._requestFrames();
        else if (this.game._geo) this._padFrame(this.parkAt);
    }

    /** Ожидание между раундами: сцена падения остывает, на старт подаётся новая ракета. */
    rearm() {
        this.park(true);
        if (this.game._scene === 'crash') this._setCooling(true);
    }

    /** Отсчёт идёт до launchAt: за WARM_MS до него двигатель прогревается. Только там, где начало приёма клиент видел сам. */
    armLaunch(launchAt) {
        this._stopWarm();
        if (this.plain) return;
        this.warmAt = launchAt - ROCKET.WARM_MS;
        this.wakeTimer = setTimeout(() => {
            this.wakeTimer = null;
            if (!this.alive || this.state !== 'pad') return;
            this.warming = true;
            this.game._requestFrames();
        }, Math.max(0, this.warmAt - performance.now()));
    }

    /** Настоящий взлёт: сервер сказал, что раунд начался, ракета стояла на старте. */
    launch(now) {
        this._stopWarm();
        this._setCooling(false);
        this.launchY = this.state === 'pad' && !this.hidden ? this.shownY : null;
        this.rising = !this.calm;
        this.climb.length = 0;
        this.stop = null;
        this.state = 'fly';
        if (this.rising) this._holdMove(true);
        this.parking = false;
        this.launchAt = now;
        this.appearAt = -Infinity;
        this.drawnAt = now;
        this.emitDebt = 0;
        this.power = 0;
        this.igniting = !this.plain;
        this.flameFrom = Math.max(0, this.flameShown);
    }

    /** Вход на экран посреди полёта: ракета уже посреди поля, взлёта не было. */
    join(now) {
        this._stopWarm();
        this._setCooling(false);
        this.rising = false;
        this.climb.length = 0;
        this.stop = null;
        this.state = 'fly';
        if (this.game._geo?.course.wave) this._holdMove(true);
        this.parking = false;
        this.igniting = false;
        this.launchAt = -Infinity;
        this.appearAt = now;
        this.drawnAt = now;
        this.emitDebt = 0;
        this._setFlame(1);
    }

    /** Сигнал сервера: тяги больше нет. Без движения ракета просто исчезает. */
    fall(now) {
        this._stopWarm();
        this._setCooling(false);
        this._holdMove(false);
        this._stopPulse(true);
        this._stopTilt();
        if (this.calm || this.hidden || !this.game._geo) {
            this.vanish();
            return;
        }
        const { x, angle, box } = this;
        const y = this.screenY;
        const { width, height } = this.game._geo;
        // Не успела выйти на прямую: полоса и точка падения кончаются там, где двигатель встал
        this.stop = this.state === 'fly' && !this.rising ? null : { x, y };
        this.rising = false;
        this.path = flightFallPath(x, y, angle, box, this.power, width, height);
        this.state = 'fall';
        this.parking = false;
        this.fallAt = now;
        this.emitDebt = 0;
        this.smokeFromX = x;
        this.smokeFromY = y;
        // Падает живой стикер в той же позе: только у него можно погасить огонь
        if (this.reelOn) {
            this.anim.goToAndStop(this.stickerFrame, true);
            this._setReel(false);
        }
        if (this.plain) return;
        this._engineOut(x, y, angle);
        this.game.elements.canvas.animate(
            [{ transform: 'none' }, { transform: `translateY(${ROCKET.FALL_JOLT}px)`, offset: 0.2 }, { transform: 'none' }],
            { duration: ROCKET.FALL_JOLT_MS, easing: 'ease-out' }
        );
    }

    /** Раунд уже закончен при входе на экран или падать незачем: ракеты на поле нет, точка падения посреди поля. */
    vanish() {
        this.stop = null;
        this.climb.length = 0;
        this._gone();
    }

    _gone() {
        this._stopWarm();
        this._setCooling(false);
        this._holdMove(false);
        this._stopPulse();
        this._stopTilt();
        this.state = 'off';
        this.parking = false;
        this.streaksShown = 0;
        this._setFlame(0);
        this._setReel(false);
        this._hide();
    }

    /** Нужны ли ещё кадры: поле может стоять, а ракета нет. */
    busy() {
        return this.livePieces > 0 || this.state === 'fall' || this.parking || this.warming || Boolean(this.flip);
    }

    // ===================================
    //  Кадр
    // ===================================

    /** Где кончается полоса за ракетой: у сопла, на волне по времени раунда. Упала на дуге взлёта: там, где двигатель встал. */
    lineEnd(multiplier) {
        if (this.stop) return this.stop;
        if (this.rising) return this;
        const { game } = this;
        const { x, y } = game._geo.course;
        return { x, y: y + game._waveAt(game._flightTime(multiplier) / 1000) };
    }

    /** Середина ракеты на поле. */
    center() {
        const reach = ROCKET.CENTER * this.box;
        return { x: this.x + Math.cos(this.angle) * reach, y: this.y - Math.sin(this.angle) * reach };
    }

    frame(now, multiplier = null) {
        if (!this.box) return;
        if (this.state === 'fly' && multiplier !== null) this._flyFrame(now, multiplier);
        else if (this.state === 'fall') this._fallFrame(now);
        else if (this.state === 'pad') this._padFrame(now);
        this._drawAround(now);
    }

    _shake(now, amount) {
        return {
            x: amount * (Math.sin(now * 0.083) + Math.sin(now * 0.131)) * 0.5,
            y: amount * (Math.sin(now * 0.097 + 1.7) + Math.sin(now * 0.149 + 0.6)) * 0.5,
        };
    }

    _padFrame(now) {
        const pose = this._padPose();
        let rise = 0;
        let opacity = 1;
        if (this.parking) {
            const share = heroEase(heroClamp((now - this.parkAt) / ROCKET.PARK_MS));
            rise = (1 - share) * ROCKET.PARK_RISE;
            opacity = share;
            if (share >= 1) this.parking = false;
        }

        let amount = 0;
        if (this.warming) {
            const since = now - this.warmAt;
            if (since > ROCKET.WARM_MS + ROCKET.WARM_HOLD_MS) {
                this.warming = false;
                this._setFlame(0);
            } else {
                const warm = heroClamp(since / ROCKET.WARM_MS);
                amount = warm * ROCKET.WARM_SHAKE;
                // Стикер стоит на первом кадре: дальше ракета в нём уже крутится и уходит вдаль, огонь дрожит масштабом
                const lit = warm > ROCKET.WARM_FLAME_FROM ? ROCKET.WARM_FLAME * (warm - ROCKET.WARM_FLAME_FROM) / (1 - ROCKET.WARM_FLAME_FROM) : 0;
                this._setFlame(lit * (0.8 + 0.2 * Math.sin(now * 0.07) * Math.sin(now * 0.031)));
            }
        }

        this.x = pose.x;
        this.y = pose.y;
        this.angle = pose.angle;
        this.shownY = pose.y + rise + this._flipGap(now);
        this.screenY = pose.y;
        const shake = this._shake(now, amount);
        this._place(pose.x + shake.x, this.shownY + shake.y, pose.angle);
        this._setOpacity(opacity);
    }

    /** Дуга со старта на прямую, см. flightRise. */
    _riseFrame(since, toX, toY) {
        const pad = this._padPose();
        flightRise(this, since, pad, this.launchY ?? pad.y, toX, toY);
    }

    /** Точки дуги для полосы, см. flightNoteClimb. */
    _noteClimb(seconds) {
        flightNoteClimb(this.climb, this.x, this.screenY, this.rising, this.game._geo.course.scroll * seconds, this.box);
    }

    _flyFrame(now, multiplier) {
        const { course } = this.game._geo;
        const since = now - this.launchAt;
        this.power = flightPower(multiplier);
        this.drift = this.game._courseSpeed(multiplier);
        this.streaksShown = this.plain ? 0 : heroClamp(since / ROCKET.STREAK_IN_MS);

        if (this.rising && since >= ROCKET.RISE_MS) {
            this.rising = false;
            if (!course.wave) this._holdMove(false);
        }
        const seconds = this.game._flightTime(multiplier) / 1000;
        if (this.rising) {
            this._riseFrame(since, course.x, course.y);
            this.y = this._unsqueezed(this.screenY, now);
        } else {
            this.x = course.x;
            this.screenY = course.y + this.game._waveAt(seconds);
            this.y = this.screenY;
            this.angle = this._leanOnWave(now, seconds);
        }
        this._noteClimb(seconds);
        let { x, y } = this;
        const { angle } = this;
        this.shownY = y;
        // Зажигание в первом кадре полёта: к нему поле уже новой высоты
        if (this.igniting) {
            this.igniting = false;
            this._ignite(x, this.screenY);
        }

        let amount = 0;
        if (!this.plain) {
            const kick = since < ROCKET.KICK_IN_MS
                ? ROCKET.KICK * (since / ROCKET.KICK_IN_MS)
                : ROCKET.KICK * (1 - heroClamp((since - ROCKET.KICK_IN_MS) / ROCKET.KICK_OUT_MS));
            x -= Math.cos(angle) * kick;
            y += Math.sin(angle) * kick;
            amount = ROCKET.LAUNCH_SHAKE * (1 - heroClamp(since / ROCKET.LAUNCH_SHAKE_MS));
        }
        const shake = this._shake(now, amount);
        // Наклон на волне уже на компоновщике, старые WebView получают его записью
        this._place(x + shake.x, y + shake.y, this.rising || !ROCKET_SPLIT_MOVE ? angle : 0);
        this._setOpacity(this.calm ? 1 : heroClamp((now - this.appearAt) / ROCKET.JOIN_MS));

        this._setFlame(since < ROCKET.IGNITE_MS
            ? this.flameFrom + (ROCKET.IGNITE_PEAK - this.flameFrom) * (since / ROCKET.IGNITE_MS)
            : 1 + (ROCKET.IGNITE_PEAK - 1) * (1 - heroClamp((since - ROCKET.IGNITE_MS) / ROCKET.IGNITE_SETTLE_MS)));
        // Огонь разгорается на первом кадре живого стикера, дальше идут готовые кадры
        if (since < ROCKET.IGNITE_MS + ROCKET.IGNITE_SETTLE_MS) return;
        if (this.reel && !this.plain) this._setReel(true);
        this._setPulse();
        this._stepSticker(now);
    }

    /** Двигатель кашлянул и встал: огонь падает, на миг вскидывается и гаснет. */
    _sputter(ms) {
        if (ms < 40) return 1 - 0.8 * (ms / 40);
        if (ms < 90) return 0.2 + 0.55 * ((ms - 40) / 50);
        if (ms < 170) return 0.75 * (1 - (ms - 90) / 80);
        return 0;
    }

    _fallFrame(now) {
        const { path, box } = this;
        const ms = Math.max(0, now - this.fallAt);
        const centerY = flightFall(this, path, ms, box);
        this.y = this._unsqueezed(this.screenY, now);
        this.streaksShown = this.plain ? 0 : Math.max(0, 1 - ms / ROCKET.STREAK_OUT_MS);
        this._place(this.x, this.y, this.angle, this.size);
        this._setFlame(this._sputter(ms));

        // Ушла за край поля
        if (centerY - box > this.game._geo.height || ms > ROCKET.FALL_END_MS) this._gone();
    }

    // ===================================
    //  На холсте вокруг ракеты
    // ===================================

    _softDot(color) {
        const key = (color[0] << 16) | (color[1] << 8) | color[2];
        let dot = this.softDots.get(key);
        if (dot) return dot;
        dot = document.createElement('canvas');
        dot.width = 64;
        dot.height = 64;
        const pen = dot.getContext('2d');
        const fill = pen.createRadialGradient(32, 32, 0, 32, 32, 32);
        fill.addColorStop(0, heroRgba(color, 1));
        fill.addColorStop(0.3, heroRgba(color, 0.5));
        fill.addColorStop(0.65, heroRgba(color, 0.12));
        fill.addColorStop(1, heroRgba(color, 0));
        pen.fillStyle = fill;
        pen.fillRect(0, 0, 64, 64);
        this.softDots.set(key, dot);
        // Готовая картинка: drawImage не снимает копию холста на каждое пятно, а пятен в кадре десятки
        if (typeof createImageBitmap === 'function') createImageBitmap(dot).then(image => this.softDots.set(key, image), () => {});
        return dot;
    }

    /** Пятна полёта на очередь сборки: след, пыль, дым и падение. */
    warmDots(work) {
        const colors = new Map();
        const add = (color) => colors.set((color[0] << 16) | (color[1] << 8) | color[2], color);
        [ROCKET.FUEL, ROCKET.EMBER, ROCKET.VAPOR, ROCKET.DUST, ROCKET.SMOKE, this.game._tokens.lossRgb].forEach(add);
        colors.forEach((color, key) => {
            if (!this.softDots.has(key)) work.push(() => this._softDot(color));
        });
    }

    /** lit: светится поверх, складываясь с тем, что под ним. Иначе обычный дым. */
    _spawn(lit, color, x, y, vx, vy, life, from, to, alpha, gravity = 0) {
        const piece = this.pieces[this.nextPiece];
        this.nextPiece = (this.nextPiece + 1) % ROCKET.PIECES;
        piece.lit = lit;
        piece.dot = this._softDot(color);
        piece.x = x;
        piece.y = y;
        piece.vx = vx;
        piece.vy = vy;
        piece.age = 0;
        piece.life = life;
        piece.from = from;
        piece.to = to;
        piece.alpha = alpha;
        piece.gravity = gravity;
        this.livePieces += 1;
    }

    /** Зажигание: вспышка в сопле и пыль вдоль базовой линии в обе стороны. */
    _ignite(x, y) {
        const { box } = this;
        this._spawn(true, ROCKET.EMBER, x, y, 0, 0, 220, 8, box * 0.9, 0.6);
        for (let i = 0; i < 14; i++) {
            const side = i % 2 ? 1 : -1;
            this._spawn(false, ROCKET.DUST, x + side * Math.random() * 8, y + Math.random() * 4,
                side * (40 + Math.random() * 200), -(4 + Math.random() * 32),
                380 + Math.random() * 340, 4, 14 + Math.random() * 12, 0.32);
        }
    }

    /** Двигатель встал: хлопок, искры назад по оси и клуб дыма. */
    _engineOut(x, y, angle) {
        this._spawn(true, ROCKET.EMBER, x, y, 0, 0, 180, 10, 44, 0.5);
        const back = angle + Math.PI;
        for (let i = 0; i < 12; i++) {
            const dir = back + (Math.random() - 0.5) * 2.4;
            const speed = 100 + Math.random() * 220;
            this._spawn(true, ROCKET.EMBER, x, y, Math.cos(dir) * speed, -Math.sin(dir) * speed,
                220 + Math.random() * 300, 3, 1, 1, 700);
        }
        for (let i = 0; i < 6; i++) {
            this._spawn(false, ROCKET.SMOKE, x + (Math.random() - 0.5) * 8, y + (Math.random() - 0.5) * 8,
                (Math.random() - 0.5) * 40, -10 - Math.random() * 20,
                500 + Math.random() * 300, 4, 18, 0.3);
        }
    }

    _emitExhaust(dt) {
        const { x, screenY: y, angle, power, drift } = this;
        this.emitDebt += dt * (ROCKET.EXHAUST_RATE + ROCKET.EXHAUST_RATE_POWER * power);
        const back = angle + Math.PI;
        while (this.emitDebt >= 1) {
            this.emitDebt -= 1;
            this.emitted += 1;

            const fireDir = back + (Math.random() - 0.5) * 0.35;
            const fireSpeed = drift + 100 + Math.random() * 60;
            this._spawn(true, this.emitted % 2 ? ROCKET.FUEL : ROCKET.EMBER, x, y, Math.cos(fireDir) * fireSpeed, -Math.sin(fireDir) * fireSpeed,
                300 + Math.random() * 200, 5, 10 + 6 * power, 0.6);

            if (this.emitted % ROCKET.EXHAUST_SMOKE_EVERY === 0) {
                const smokeDir = back + (Math.random() - 0.5) * 0.5;
                const smokeSpeed = drift * (0.85 + Math.random() * 0.3) + 30;
                this._spawn(false, ROCKET.VAPOR, x, y, Math.cos(smokeDir) * smokeSpeed, -Math.sin(smokeDir) * smokeSpeed,
                    700 + Math.random() * 400, 4, 14 + 8 * power, 0.28, -18);
            }

            if (this.emitted % ROCKET.EXHAUST_DROP_EVERY === 0) {
                const dropDir = back + (Math.random() - 0.5) * 1.3;
                const dropSpeed = drift * 0.8 + 30 + Math.random() * 60;
                this._spawn(true, ROCKET.EMBER, x, y, Math.cos(dropDir) * dropSpeed, -Math.sin(dropDir) * dropSpeed,
                    420 + Math.random() * 300, 4, 2, 1, 620);
            }
        }
    }

    /** Клубы через равный шаг по пути: след остаётся сплошным, как бы ракета ни разогналась. */
    _emitSmoke() {
        const { x, screenY: y } = this;
        const fromX = this.smokeFromX;
        const fromY = this.smokeFromY;
        const length = Math.hypot(x - fromX, y - fromY);
        const step = ROCKET.FALL_SMOKE_STEP;
        this.smokeFromX = x;
        this.smokeFromY = y;
        for (let at = step - this.emitDebt; at <= length; at += step) {
            const along = at / length;
            this._spawn(false, ROCKET.SMOKE, fromX + (x - fromX) * along + (Math.random() - 0.5) * 2, fromY + (y - fromY) * along + (Math.random() - 0.5) * 2,
                (Math.random() - 0.5) * 16, -6 - Math.random() * 10,
                420 + Math.random() * 260, 3.5, 8 + Math.random() * 4, 0.16);
        }
        this.emitDebt = (this.emitDebt + length) % step;
    }

    /** Свет огня на поле у сопла. */
    _drawNozzleLight(ctx, now) {
        const flicker = 0.85 + 0.15 * Math.sin(now * 0.037) * Math.sin(now * 0.023);
        const radius = this.box * (0.55 + 0.25 * this.power);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = (0.2 + 0.16 * this.power) * flicker * Math.min(1, this.flameShown);
        ctx.drawImage(this._softDot(ROCKET.EMBER), this.x - radius, this.y - radius, radius * 2, radius * 2);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
    }

    /** Линии идут за местом и наклоном ракеты, а её дрожь и пульс их не трогают. Появляются и гаснут плавно. Чем выше раунд, тем их чуть больше, они длиннее и быстрее. */
    _drawStreaks(ctx, dt) {
        const { streaksShown: shown, power, box, angle } = this;
        if (shown <= 0) return;
        const ux = Math.cos(angle);
        const uy = -Math.sin(angle);
        const centerX = this.x + ux * box * ROCKET.CENTER;
        const centerY = this.y + uy * box * ROCKET.CENTER;
        const reach = box * ROCKET.STREAK_REACH;
        const count = ROCKET.STREAKS_FROM + Math.round((this.streaks.length - ROCKET.STREAKS_FROM) * power);
        const travel = (ROCKET.STREAK_SPEED + ROCKET.STREAK_SPEED_POWER * power) * (dt / 1000) / (reach * 2);
        const stretch = ROCKET.STREAK_LENGTH + ROCKET.STREAK_LENGTH_POWER * power;
        const bright = ROCKET.STREAK_ALPHA + ROCKET.STREAK_ALPHA_POWER * power;

        ctx.lineWidth = ROCKET.STREAK_WIDTH;
        ctx.lineCap = 'round';
        ctx.strokeStyle = this.game._tokens.text;
        for (let i = 0; i < count; i++) {
            const streak = this.streaks[i];
            streak.share += travel * streak.speed;
            if (streak.share >= 1) {
                streak.share -= 1;
                streak.length = 0.75 + Math.random() * 0.25;
                streak.speed = 0.88 + Math.random() * 0.24;
            }
            const along = reach * (1 - streak.share * 2);
            const across = box * streak.side;
            const x = centerX + ux * along - uy * across;
            const y = centerY + uy * along + ux * across;
            const length = stretch * streak.length;
            ctx.globalAlpha = bright * shown * Math.sin(Math.PI * streak.share);
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x - ux * length, y - uy * length);
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
    }

    /** След живёт в точках экрана, как дуга взлёта: пока поле доезжает масштабом, высота пересчитывается в координаты поля, иначе клуб зажигания уезжает вниз вместе с полом. */
    _drawPieces(ctx, dt, stretch) {
        if (!this.livePieces) return;
        const seconds = dt / 1000;
        ctx.imageSmoothingQuality = 'low';
        const alive = this._drawPiecePass(ctx, false, dt, seconds, stretch) + this._drawPiecePass(ctx, true, dt, seconds, stretch);
        ctx.imageSmoothingQuality = 'high';
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        this.livePieces = alive;
    }

    _drawPiecePass(ctx, lit, dt, seconds, stretch) {
        const { pieces } = this;
        let alive = 0;
        ctx.globalCompositeOperation = lit ? 'lighter' : 'source-over';
        for (let i = 0; i < pieces.length; i++) {
            const piece = pieces[i];
            if (!piece.life || piece.lit !== lit) continue;
            piece.age += dt;
            if (piece.age >= piece.life) {
                piece.life = 0;
                continue;
            }
            alive += 1;
            piece.vy += piece.gravity * seconds;
            piece.x += piece.vx * seconds;
            piece.y += piece.vy * seconds;
            const share = piece.age / piece.life;
            const radius = piece.from + (piece.to - piece.from) * heroEase(share);
            ctx.globalAlpha = piece.alpha * (1 - share) * (1 - share);
            const y = piece.y * stretch;
            if (radius > ROCKET.PIECE_SOFT_RADIUS) {
                ctx.imageSmoothingQuality = 'high';
                ctx.drawImage(piece.dot, piece.x - radius, y - radius, radius * 2, radius * 2);
                ctx.imageSmoothingQuality = 'low';
            } else {
                ctx.drawImage(piece.dot, piece.x - radius, y - radius, radius * 2, radius * 2);
            }
        }
        return alive;
    }

    _drawAround(now) {
        const { ctx } = this.game;
        const dt = Math.min(50, Math.max(0, now - this.drawnAt));
        this.drawnAt = now;

        if (!this.plain) {
            if (this.state === 'fly' && this.flameShown > 0) {
                this._emitExhaust(dt);
                this._drawNozzleLight(ctx, now);
            } else if (this.state === 'fall') {
                this._emitSmoke();
            }
        }
        this._drawStreaks(ctx, dt);
        this._drawPieces(ctx, dt, this._unsqueezed(1, now));
    }

    // ===================================
    //  Что остаётся на поле
    // ===================================

    /** Какая доля полосы уже красная: от точки падения назад. */
    redShare(now, startedAt) {
        return this.calm ? 1 : flightRedShare(now - startedAt);
    }

    /** Точка падения: один раз вспыхивает, кольцо расходится и гаснет, сама точка остаётся в конце полосы. */
    drawCrashPoint(now, startedAt, x, y) {
        const { ctx } = this.game;
        const tokens = this.game._tokens;
        const since = now - startedAt;

        if (!this.plain && since < ROCKET.FLASH_MS) {
            const share = heroClamp(since / ROCKET.FLASH_MS);
            const radius = 14 + 64 * heroEase(share);
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = 0.55 * (1 - share);
            ctx.drawImage(this._softDot(tokens.lossRgb), x - radius, y - radius, radius * 2, radius * 2);
            ctx.globalCompositeOperation = 'source-over';
        }
        flightDrawCrashPoint(ctx, x, y, this.plain ? Infinity : since, tokens.loss, tokens.surface);
    }
}
