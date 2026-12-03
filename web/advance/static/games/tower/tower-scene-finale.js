/**
 * Финал партии на холсте: темнота от пустого номера, волна открытия окон, салют, искры на кромках.
 * Вся сцена один проход: каждому предмету спрайт и одно движение с delay, таймеров на окно и этаж нет. Движения кончились, кадров нет.
 * Времена, кривые и случайности те же, что в tower.js (_finaleMoment, _fxPop, _fxFlight, _fxBurst, _fxRain) и в блоке «Финал партии» tower.css.
 */

const TOWER_FINALE_Z = { sky: -100, warm: 100, dark: 110, glow: 120, shade: 300, alarm: 310, flood: 900, fx: 1000 };

// --ease из styles.css. В CSS-анимации кривая действует на каждый отрезок между кадрами, а не на всё движение, поэтому она стоит на кадрах
const TOWER_FINALE_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
// --tower-t-hit, --dur-slow, --dur и --tower-t-close
const TOWER_FINALE_HIT_MS = 320;
const TOWER_FINALE_SLOW_MS = 320;
const TOWER_FINALE_DUR_MS = 200;
const TOWER_FINALE_CLOSE_MS = 320;
// .tower-final-fx и .tower-final-sky стоят с inset: 1px, координаты салюта считаются от этого края
const TOWER_FINALE_INSET = 1;
// --tower-eave и --tower-window-radius
const TOWER_FINALE_EAVE = 3;
const TOWER_FINALE_RADIUS = 3;
// Докуда достаёт box-shadow света окна: разлив 4 и размытие 12, плюс пиксель запаса
const TOWER_FINALE_GLOW_REACH = 17;
// --content-max и две --page-x: шире поле не бывает
const TOWER_FINALE_MAX_SCREEN = 560;
const TOWER_FINALE_PAGE_GAPS = 32;

// Кадры @keyframes из tower.css: доля и прозрачность. Конец у CSS это собственный вид элемента, у исходов он разный и приходит отдельно
const TOWER_FINALE_KEYS = {
    fuse: [[0, 0], [0.22, 0.82], [0.36, 0.12], [0.52, 0.9], [0.68, 0.32]],
    flash: [[0, 0], [0.22, 0.95]],
    flood: [[0, 0], [0.14, 0.92]],
    signOff: [[0, 1], [0.12, 0.25], [0.2, 1], [0.34, 0.12], [0.44, 0.85], [0.6, 0.05], [0.7, 0.4]],
    signParty: [[0, 1], [0.25, 0.22], [0.5, 1], [0.75, 0.22]],
    hushWall: [[0, 0], [0.22, 0], [0.44, 0.58], [0.99, 0.58]],
    hushSign: [[0, 1], [0.22, 1], [0.44, 0.1], [0.99, 0.1]],
};

function towerFinaleFrames(keys, end, easing = null) {
    const frames = keys.map(([offset, opacity]) => (easing ? { offset, opacity, easing } : { offset, opacity }));
    frames.push({ offset: 1, opacity: end });
    return frames;
}

/**
 * Размеры предметов на экране от большого к мелкому, CSS px. Слой анимации браузер растрирует под её наибольший масштаб,
 * лист делает то же один раз: у рисунка несколько клеток, иначе мелкая искра из большой клетки шла бы с лесенкой.
 */
function towerFinaleSizes(width) {
    const burst = [Math.max(width * 0.8, 150), Math.max(width * 0.5, 130)];
    return {
        spark: [width * 0.95, Math.max(width * 0.34, 120), 72, 40],
        glint: [44, 28],
        star: [22, 13],
        'star-white': [22, 13],
        coin: [24],
        'burst-gold': burst,
        'burst-rose': burst,
        'burst-cream': burst,
    };
}

// Дождь во всей башне: предмет выигранной валюты, assets/tower/final-<предмет>.svg. У звёзд это звезда Telegram из assets/currency/star.webp
const TOWER_FINALE_RAIN = { stars: 'coin' };

/** CSS смешивает цвета градиента с умноженной альфой, холст без неё. Промежуточные точки дают на холсте переход CSS. */
function towerFinaleGradient(gradient, stops) {
    stops.forEach(([from, a], index) => {
        const next = stops[index + 1];
        if (!next) {
            gradient.addColorStop(from, `rgba(${a[0]}, ${a[1]}, ${a[2]}, ${a[3]})`);
            return;
        }
        const [to, b] = next;
        for (let step = 0; step < 16; step++) {
            const t = step / 16;
            const alpha = a[3] + (b[3] - a[3]) * t;
            const mix = key => Math.round((a[key] * a[3] * (1 - t) + b[key] * b[3] * t) / alpha);
            gradient.addColorStop(from + (to - from) * t, `rgba(${mix(0)}, ${mix(1)}, ${mix(2)}, ${alpha})`);
        }
    });
    return gradient;
}

/** Скруглённый прямоугольник в текущий путь. roundRect есть не во всех WebView. */
function towerFinaleRound(paint, x, y, w, h, r) {
    paint.moveTo(x + r, y);
    paint.arcTo(x + w, y, x + w, y + h, r);
    paint.arcTo(x + w, y + h, x, y + h, r);
    paint.arcTo(x, y + h, x, y, r);
    paint.arcTo(x, y, x + w, y, r);
    paint.closePath();
}

class TowerSceneFinale {
    static artWidth = 0;

    /** Лист готовится один раз и на ширину этого экрана: одни и те же клетки и у ART, и у выбора клетки в салюте. */
    static sizes() {
        if (!TowerSceneFinale.artWidth) {
            TowerSceneFinale.artWidth = Math.min(window.innerWidth || TOWER_FINALE_MAX_SCREEN, TOWER_FINALE_MAX_SCREEN) - TOWER_FINALE_PAGE_GAPS;
        }
        return towerFinaleSizes(TowerSceneFinale.artWidth);
    }

    static get ART() {
        return Object.entries(TowerSceneFinale.sizes()).flatMap(([kind, list]) => list.map((side, index) => ({
            name: `final-${kind}-${index}`,
            url: `/static/assets/tower/final-${kind}.svg`,
            w: Math.ceil(side),
            h: Math.ceil(side),
        })));
    }

    /**
     * Когда окно вступает в общий порядок, как _finaleMoment в tower.js, но без чтения DOM. Проигрыш: путь гаснет сверху вниз, поле раскрывается кругами от пустого номера.
     * Вывод: путь вспыхивает снизу вверх, потом раскрытие от верхнего окна. Вся башня: путь снизу вверх, затем с крыши вниз открывается весь отель.
     * Сначала нажатые окна в порядке партии, потом остальные.
     */
    static moments(outcome, { hit = null, passed = 0, picked = [], grid = null }) {
        const plan = TOWER_FINALE[outcome];
        const top = hit || picked[passed - 1] || { row: 0, col: 1 };
        const list = picked.map(({ row, col }) => {
            const empty = Boolean(hit) && row === hit.row && col === hit.col;
            let at = 0;
            if (outcome === 'lost') at = empty ? 0 : plan.dark + (hit.row - 1 - row) * plan.darkFloor;
            else if (outcome === 'won') at = row * plan.wave;
            else at = plan.climb + row * plan.wave;
            return { row, col, kind: empty ? 'empty' : 'safe', at };
        });
        const taken = new Set(picked.map(({ row, col }) => `${row}-${col}`));
        (grid || []).forEach((cells, row) => cells.forEach((cell, col) => {
            if (taken.has(`${row}-${col}`)) return;
            let at = 0;
            if (outcome === 'lost') at = plan.reveal + Math.abs(row - hit.row) * plan.floor + Math.abs(col - hit.col) * plan.col;
            else if (outcome === 'won') at = top.row * plan.wave + plan.reveal + Math.abs(row - top.row) * plan.floor + Math.abs(col - top.col) * plan.col;
            else at = plan.roof + (top.row - row) * plan.floor + col * plan.col;
            list.push({ row, col, kind: cell === 0 ? 'was-safe' : 'game-over-trap', at });
        }));
        return list;
    }

    /**
     * @param {TowerScene} scene
     * @param {object} map - карта здания от моста
     * @param {object} opts - calm: булево или функция; windows и lift: куски; haptic(kind): тактильный отклик; density: плотность экрана
     */
    constructor(scene, map, { calm = false, windows = null, lift = null, haptic = null, density = 0 } = {}) {
        this.scene = scene;
        this.map = map;
        this.calmOption = calm;
        this.windows = windows;
        this.lift = lift;
        this.haptic = haptic;
        this.density = density || window.devicePixelRatio || 1;
        this.calm = false;
        this.dead = false;
        this.washed = false;
        this.tileSheets = new Map();
        this.lights = new Set();      // свет и тени: при новой партии гаснут вместе со шторами
        this.instant = new Set();     // салют и красный свет: снимаются сразу
        this.anchors = new Map();     // спрайт => где он стоит по текущей карте
        this.motions = [];
        this.signals = [];            // чужие спрайты вывески и маячка, которым финал менял прозрачность
        this.cues = [];
        this.cueTimer = 0;
        this.shudderMotion = null;
        this.fxPlan = null;
        this.fxAhead = 0;
    }

    build() {
        this._paintWash();
        const rect = this._firstWindow();
        if (rect) this._tileArt(rect);
    }

    reset(closing = false) {
        this.stop(closing);
    }

    /** Новая карта целиком: всё стоящее переезжает, идущие движения продолжаются. Лист окон другого размера рисуется в паузе, а не в этом шаге. */
    relayout(map) {
        this.map = map;
        this.anchors.forEach((place, sprite) => Object.assign(sprite, place()));
        this.scene.invalidate();

        const rect = this._firstWindow();
        if (!rect || this.tileSheets.has(this._tileKey(rect))) return;
        const paint = () => {
            const current = this._firstWindow();
            if (!this.dead && current) this._tileArt(current);
        };
        if (window.requestIdleCallback) window.requestIdleCallback(paint, { timeout: 1000 });
        else setTimeout(paint, 200);
    }

    /** Лист окна под другую раскладку заранее: в партии он уже готов. */
    prepare(map) {
        const rect = map.windows.values().next().value;
        if (rect) this._tileArt(rect);
    }

    destroy() {
        this.stop();
        this.dead = true;
    }

    /**
     * @param {string} outcome - lost, won или full
     * @param {object} game - hit: нажатое окно без утки; passed: как в _endGame; moments: TowerSceneFinale.moments(); currency: валюта партии
     * @returns {{ lastMoment: number }} когда начинает меняться последнее окно
     */
    play(outcome, { hit = null, passed = 0, moments = [], currency = null } = {}) {
        this.stop();
        this.calm = this._isCalm();
        const picked = moments.filter(({ kind }) => kind === 'safe' || kind === 'empty');
        const top = hit || picked[passed - 1] || { row: 0, col: 1 };

        this._playWash(outcome);
        this._playTiles(outcome, hit, moments);
        moments.forEach(({ row, col, kind, at }) => {
            if (kind !== 'was-safe' && kind !== 'game-over-trap') return;
            this.windows?.reveal?.(row, col, kind, { delay: this.calm ? 0 : at, instant: this.calm, lit: outcome === 'full' });
        });

        if (!this.calm) {
            this.fxPlan = [];
            if (outcome === 'lost') this._fxLampPop(hit);
            else if (outcome === 'won') this._fxCelebrate(top, passed, picked);
            else this._fxGrandFinale(picked, currency);
            this._fxCommit();
            this._walkCues();
        }

        this.scene.invalidate();
        return { lastMoment: this.calm ? 0 : Math.max(0, ...moments.map(({ at }) => at)) };
    }

    /** closing: новая партия, шторы закрываются на глазах, свет финала уходит вместе с ними, а не скачком. Без него снимается всё сразу. */
    stop(closing = false) {
        clearTimeout(this.cueTimer);
        this.cues = [];
        this.shudderMotion?.cancel();
        this.shudderMotion = null;

        const fade = closing && !this._isCalm();
        const lights = fade ? [...this.lights].map(sprite => [sprite, sprite.alpha]) : [];
        const signals = this.signals.map(sprite => [sprite, sprite.alpha]);
        this.motions.forEach(motion => motion.cancel());
        this.motions = [];

        [...this.instant, ...(fade ? [] : this.lights)].forEach(sprite => this._drop(sprite));

        if (fade) {
            this.calm = false;
            const timing = { duration: TOWER_FINALE_CLOSE_MS, easing: TOWER_FINALE_EASE };
            lights.forEach(([sprite, alpha]) => {
                if (alpha <= 0) {
                    this._drop(sprite);
                    return;
                }
                sprite.alpha = alpha;
                this._run(sprite, [{ opacity: alpha }, { opacity: 0 }], timing, true);
            });
            signals.forEach(([sprite, alpha]) => {
                sprite.alpha = alpha;
                this._run(sprite, [{ opacity: alpha }, { opacity: 1 }], timing);
            });
        } else {
            signals.forEach(([sprite]) => { sprite.alpha = 1; });
            this.signals = [];
        }
        this.scene.invalidate();
    }

    _isCalm() {
        return Boolean(typeof this.calmOption === 'function' ? this.calmOption() : this.calmOption);
    }

    _firstWindow() {
        return this.map.windows.values().next().value;
    }

    // ===================================
    //  Спрайты
    // ===================================

    /** Спрайт света, который стоит на месте. place отвечает, где он по текущей карте. */
    _lay(name, place, z, alpha = 0, group = this.lights) {
        const sprite = this.scene.sprite(name, { ...place(), z, alpha });
        this.anchors.set(sprite, place);
        group.add(sprite);
        return sprite;
    }

    _drop(sprite) {
        this.scene.remove(sprite);
        this.lights.delete(sprite);
        this.instant.delete(sprite);
        this.anchors.delete(sprite);
    }

    /** Движение прозрачности. Без движения сразу конечный вид. gone: в конце он прозрачный, рисовать больше нечего. */
    _run(sprite, frames, timing, gone = false) {
        if (this.calm) {
            if (gone) this._drop(sprite);
            else sprite.alpha = frames[frames.length - 1].opacity;
            return;
        }
        const motion = this.scene.animate(sprite, frames, { fill: 'both', ...timing });
        this.motions.push(motion);
        if (gone) motion.onfinish = () => this._drop(sprite);
    }

    _signal(sprites, frames, timing) {
        sprites.filter(Boolean).forEach((sprite) => {
            this.signals.push(sprite);
            this._run(sprite, frames, timing);
        });
    }

    _layTile(part, row, col, z, group = this.lights) {
        const key = `${row}-${col}`;
        const place = () => {
            const { x, y, w, h } = this.map.windows.get(key);
            return { x, y, w, h };
        };
        return this._lay(this._tileArt(this.map.windows.get(key))[part], place, z, 0, group);
    }

    /** Свет окна на стене. Нажатое окно уже светит спрайтом от куска окон, остальным финал ставит свой. */
    _glow(row, col, from, to, timing) {
        const owned = from > 0 ? this.windows?.glow?.(row, col) : null;
        const reach = TOWER_FINALE_GLOW_REACH;
        const key = `${row}-${col}`;
        const place = () => {
            const { x, y, w, h } = this.map.windows.get(key);
            return { x: x - reach, y: y - reach, w: w + reach * 2, h: h + reach * 2 };
        };
        const sprite = owned || this._lay(this._tileArt(this.map.windows.get(key)).glow, place, TOWER_FINALE_Z.glow, from);
        this._run(sprite, [{ opacity: from }, { opacity: to }], timing);
    }

    // ===================================
    //  Заготовки: градиенты и тени tower.css один раз рисуются в листы
    // ===================================

    /** Заливки, которые растягиваются на своё место: сверху вниз или в долях блока они от размера не зависят. Поле вокруг куска повторяет его край, растяжение не подхватывает пустоту. */
    _paintWash() {
        if (this.washed) return;
        this.washed = true;

        const canvas = document.createElement('canvas');
        canvas.width = 308;
        canvas.height = 260;
        const paint = canvas.getContext('2d');

        paint.save();
        paint.beginPath();
        paint.rect(0, 0, 260, 260);
        paint.clip();
        const sky = (rx, ry, stops) => {
            paint.save();
            paint.translate(2 + 256 * 0.44, 2);
            paint.scale(256 * rx, 256 * ry);
            paint.fillStyle = towerFinaleGradient(paint.createRadialGradient(0, 0, 0, 0, 0, 1), stops);
            paint.fillRect(-4, -4, 8, 8);
            paint.restore();
        };
        sky(1.3, 0.62, [[0, [255, 170, 70, 0.9]], [0.52, [226, 96, 62, 0.55]], [1, [120, 50, 60, 0]]]);
        sky(1.1, 0.3, [[0, [255, 244, 196, 1]], [0.46, [255, 214, 110, 0.85]], [1, [255, 170, 70, 0]]]);
        paint.restore();

        const strip = (x, stops) => {
            paint.fillStyle = towerFinaleGradient(paint.createLinearGradient(0, 2, 0, 130), stops);
            paint.fillRect(x - 2, 0, 12, 132);
        };
        strip(262, [[0, [3, 5, 11, 1]], [0.7, [6, 9, 18, 1]], [1, [8, 10, 16, 1]]]);
        strip(274, [[0, [255, 196, 96, 0.3]], [1, [255, 150, 60, 0.2]]]);
        strip(286, [[0, [255, 248, 220, 1]], [0.6, [255, 212, 138, 1]], [1, [255, 178, 90, 1]]]);
        paint.fillStyle = '#05070d';
        paint.fillRect(296, 0, 12, 12);

        this.scene.addTexture('finale-wash', canvas);
        this.scene.addRegion('finale-sky', 'finale-wash', { x: 2, y: 2, w: 256, h: 256 });
        this.scene.addRegion('finale-wall', 'finale-wash', { x: 262, y: 2, w: 8, h: 128 });
        this.scene.addRegion('finale-warm', 'finale-wash', { x: 274, y: 2, w: 8, h: 128 });
        this.scene.addRegion('finale-flood', 'finale-wash', { x: 286, y: 2, w: 8, h: 128 });
        this.scene.addRegion('finale-ground', 'finale-wash', { x: 298, y: 2, w: 8, h: 8 });
    }

    _tileKey(rect) {
        return `${Math.round(rect.w)}x${Math.round(rect.h)}`;
    }

    /** Экспозиция окна, красный свет и свет на стене: скругления и тени зависят от размера окна, поэтому лист свой на размер. */
    _tileArt(rect) {
        const key = this._tileKey(rect);
        const ready = this.tileSheets.get(key);
        if (ready) return ready;

        const w = Math.round(rect.w);
        const h = Math.round(rect.h);
        const reach = TOWER_FINALE_GLOW_REACH;
        const radius = TOWER_FINALE_RADIUS;
        const gap = 2;
        const cellW = Math.ceil(w * this.density);
        const cellH = Math.ceil(h * this.density);
        const glowW = Math.ceil((w + reach * 2) * this.density);
        const glowH = Math.ceil((h + reach * 2) * this.density);
        const scaleX = cellW / w;
        const scaleY = cellH / h;

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(cellW * 3 + gap * 4, glowW + gap * 2);
        canvas.height = cellH + glowH + gap * 3;
        const paint = canvas.getContext('2d');
        const shadeX = gap;
        const litX = gap * 2 + cellW;
        const alarmX = gap * 3 + cellW * 2;
        const glowY = gap * 2 + cellH;

        paint.setTransform(scaleX, 0, 0, scaleY, shadeX, gap);
        paint.beginPath();
        towerFinaleRound(paint, 0, 0, w, h, radius);
        paint.fillStyle = '#060913';
        paint.fill();

        paint.setTransform(scaleX, 0, 0, scaleY, litX, gap);
        paint.beginPath();
        towerFinaleRound(paint, 0, 0, w, h, radius);
        paint.fillStyle = towerFinaleGradient(paint.createLinearGradient(0, 0, 0, h), [[0, [255, 253, 240, 1]], [1, [255, 230, 173, 1]]]);
        paint.fill();

        // Пустой номер: градиент, размытая тень внутрь и кольцо цветом --loss. Первая тень в списке CSS лежит сверху
        paint.setTransform(scaleX, 0, 0, scaleY, alarmX, gap);
        paint.save();
        paint.beginPath();
        towerFinaleRound(paint, 0, 0, w, h, radius);
        paint.clip();
        paint.fillStyle = towerFinaleGradient(paint.createLinearGradient(0, 0, 0, h), [[0, [229, 72, 77, 0.3]], [0.58, [120, 18, 28, 0.08]], [1, [229, 72, 77, 0.22]]]);
        paint.fillRect(0, 0, w, h);
        paint.shadowColor = 'rgba(229, 72, 77, 0.55)';
        paint.shadowBlur = 12 * scaleX;
        paint.fillStyle = '#000';
        paint.beginPath();
        paint.rect(-40, -40, w + 80, h + 80);
        towerFinaleRound(paint, 0, 0, w, h, radius);
        paint.fill('evenodd');
        paint.shadowColor = 'transparent';
        paint.shadowBlur = 0;
        paint.fillStyle = '#e5484d';
        paint.beginPath();
        towerFinaleRound(paint, 0, 0, w, h, radius);
        towerFinaleRound(paint, 1.5, 1.5, w - 3, h - 3, radius - 1.5);
        paint.fill('evenodd');
        paint.restore();

        // Свет на стене: box-shadow только снаружи окна. От фигуры нужна одна тень, поэтому сама фигура лежит за краем листа
        const glowScaleX = glowW / (w + reach * 2);
        const glowScaleY = glowH / (h + reach * 2);
        const aside = w + reach * 4;
        paint.setTransform(glowScaleX, 0, 0, glowScaleY, gap + reach * glowScaleX, glowY + reach * glowScaleY);
        paint.save();
        paint.beginPath();
        paint.rect(-reach, -reach, w + reach * 2, h + reach * 2);
        towerFinaleRound(paint, 0, 0, w, h, radius);
        paint.clip('evenodd');
        paint.shadowColor = 'rgba(255, 186, 88, 0.85)';
        paint.shadowBlur = 12 * glowScaleX;
        paint.shadowOffsetX = aside * glowScaleX;
        paint.fillStyle = '#000';
        paint.beginPath();
        towerFinaleRound(paint, -4 - aside, -4, w + 8, h + 8, radius + 4);
        paint.fill();
        paint.shadowColor = 'transparent';
        paint.shadowBlur = 0;
        paint.shadowOffsetX = 0;
        paint.fillStyle = 'rgba(255, 226, 168, 0.9)';
        paint.beginPath();
        towerFinaleRound(paint, -1, -1, w + 2, h + 2, radius + 1);
        paint.fill();
        paint.restore();

        const sheet = `finale-tile-${key}`;
        this.scene.addTexture(sheet, canvas);
        const region = (part, x, y, regionW, regionH) => {
            const name = `${sheet}-${part}`;
            this.scene.addRegion(name, sheet, { x, y, w: regionW, h: regionH });
            return name;
        };
        const art = {
            shade: region('shade', shadeX, gap, cellW, cellH),
            lit: region('lit', litX, gap, cellW, cellH),
            alarm: region('alarm', alarmX, gap, cellW, cellH),
            glow: region('glow', gap, glowY, glowW, glowH),
        };
        this.tileSheets.set(key, art);
        return art;
    }

    // ===================================
    //  Фасад: темнота, небо, вывеска
    // ===================================

    _groundTop() {
        const { building, rows } = this.map;
        const base = rows.get(0);
        return base ? base.y + base.h : building.y + building.h;
    }

    _ruler() {
        return this.map.lift?.w || 52;
    }

    /** .tower-building::after: стена и крыша, на --tower-eave шире по обе стороны, колонка шкалы и земля в него не входят. */
    _wallBox() {
        const { building } = this.map;
        const eave = TOWER_FINALE_EAVE;
        return { x: building.x - eave, y: building.y, w: building.w - this._ruler() + eave * 2, h: this._groundTop() - building.y };
    }

    /** .tower-ground::after: низ шире стены, от края до края поля. */
    _groundBox() {
        const { building, width } = this.map;
        const inset = TOWER_FINALE_INSET;
        const top = this._groundTop();
        return { x: inset, y: top, w: width - inset * 2, h: building.y + building.h - top };
    }

    /** .tower-grid::after: стена без крыши и шкалы. */
    _warmBox() {
        const { building, lift, rows } = this.map;
        const top = lift?.top ?? rows.get(rows.size - 1)?.y ?? building.y;
        return { x: building.x, y: top, w: building.w - this._ruler(), h: this._groundTop() - top };
    }

    _fieldBox() {
        const inset = TOWER_FINALE_INSET;
        return { x: inset, y: inset, w: this.map.width - inset * 2, h: this.map.height - inset * 2 };
    }

    _playWash(outcome) {
        this._paintWash();
        const { sign = null, beacon = null } = this.lift || {};
        const wall = this._lay('finale-wall', () => this._wallBox(), TOWER_FINALE_Z.dark);
        const ground = this._lay('finale-ground', () => this._groundBox(), TOWER_FINALE_Z.dark);
        const facade = (frames, timing, gone = false) => [wall, ground].forEach(sprite => this._run(sprite, frames, timing, gone));

        if (outcome === 'lost') {
            facade([{ opacity: 0 }, { opacity: 0.62 }], { delay: TOWER_FINALE_HIT_MS, duration: 620, easing: 'ease-out' });
            this._signal([sign, beacon], towerFinaleFrames(TOWER_FINALE_KEYS.signOff, 0), { delay: TOWER_FINALE_HIT_MS, duration: 640 });
            this._shudder();
            return;
        }
        if (outcome === 'won') {
            facade([{ opacity: 0 }, { opacity: 0.26 }], { delay: 200, duration: 480, easing: 'ease-out' });
            this._signal([sign], towerFinaleFrames(TOWER_FINALE_KEYS.signParty, 1), { delay: 120, duration: 680 });
            return;
        }

        const { roof } = TOWER_FINALE.full;
        facade(towerFinaleFrames(TOWER_FINALE_KEYS.hushWall, 0), { duration: 900 }, true);
        this._signal([sign, beacon], towerFinaleFrames(TOWER_FINALE_KEYS.hushSign, 1), { duration: 900 });
        const skySprite = this._lay('finale-sky', () => this._fieldBox(), TOWER_FINALE_Z.sky);
        this._run(skySprite, [{ opacity: 0 }, { opacity: 1 }], { delay: roof, duration: 640, easing: TOWER_FINALE_EASE });
        const warm = this._lay('finale-warm', () => this._warmBox(), TOWER_FINALE_Z.warm);
        this._run(warm, [{ opacity: 0 }, { opacity: 1 }], { delay: roof, duration: 480, easing: TOWER_FINALE_EASE });
        const flood = this._lay('finale-flood', () => this._fieldBox(), TOWER_FINALE_Z.flood, 0, this.instant);
        this._run(flood, towerFinaleFrames(TOWER_FINALE_KEYS.flood, 0, TOWER_FINALE_EASE), { delay: roof, duration: 720 }, true);
    }

    /** Здание вздрагивает целиком. Спрайтов сотни, а движение на 2 px: холст двигает компоновщик, цифры в DOM вздрагивают своим .is-hit. */
    _shudder() {
        const { canvas } = this.scene;
        if (this.calm || !canvas?.animate) return;
        const easing = TOWER_FINALE_EASE;
        this.shudderMotion = canvas.animate([
            { transform: 'none', offset: 0, easing },
            { transform: 'translateX(-2px)', offset: 0.25, easing },
            { transform: 'translateX(2px)', offset: 0.5, easing },
            { transform: 'translateX(-1px)', offset: 0.75, easing },
            { transform: 'none', offset: 1 },
        ], { duration: TOWER_FINALE_DUR_MS, delay: TOWER_FINALE_HIT_MS });
    }

    // ===================================
    //  Окна: экспозиция, свет на стене, волна
    // ===================================

    _playTiles(outcome, hit, moments) {
        const known = new Map(moments.map(item => [`${item.row}-${item.col}`, item]));
        for (const key of this.map.windows.keys()) {
            const [row, col] = key.split('-').map(Number);
            const item = known.get(key);
            if (outcome === 'lost') this._tileLost(row, col, item, hit);
            else if (outcome === 'won') this._tileWon(row, col, item);
            else this._tileFull(row, col, item);
        }
    }

    _tileLost(row, col, item, hit) {
        const plan = TOWER_FINALE.lost;
        if (item?.kind === 'empty') {
            const alarm = this._layTile('alarm', row, col, TOWER_FINALE_Z.alarm, this.instant);
            this._run(alarm, [{ opacity: 0 }, { opacity: 1 }], { delay: TOWER_FINALE_HIT_MS, duration: TOWER_FINALE_SLOW_MS, easing: TOWER_FINALE_EASE });
            if (!this.calm) this.windows?.lamp?.(row, col);
            return;
        }

        const shade = this._layTile('shade', row, col, TOWER_FINALE_Z.shade);
        if (item?.kind === 'safe') {
            this._run(shade, towerFinaleFrames(TOWER_FINALE_KEYS.fuse, 0.3), { delay: item.at, duration: 460 });
            this._glow(row, col, 0.8, 0.55, { duration: TOWER_FINALE_DUR_MS, easing: TOWER_FINALE_EASE });
            return;
        }

        const dark = plan.dark + Math.abs(row - hit.row) * plan.darkSpread;
        if (row !== hit.row || item?.kind !== 'was-safe') {
            this._run(shade, [{ opacity: 0 }, { opacity: 0.56 }], { delay: dark, duration: 360 });
            return;
        }
        // На этаже ошибки вторая утка: окно гаснет со всеми, потом открывается со светом. Одно движение на оба шага, два легли бы друг на друга заливкой
        const duration = item.at + 360 - dark;
        this._run(shade, [
            { offset: 0, opacity: 0 },
            { offset: 360 / duration, opacity: 0.56 },
            { offset: (item.at - dark) / duration, opacity: 0.56, easing: TOWER_FINALE_EASE },
            { offset: 1, opacity: 0.06 },
        ], { delay: dark, duration });
    }

    _tileWon(row, col, item) {
        if (!item) return;
        if (item.kind !== 'safe') {
            const shade = this._layTile('shade', row, col, TOWER_FINALE_Z.shade);
            this._run(shade, [{ opacity: 0 }, { opacity: 0.4 }], { delay: item.at, duration: 360 });
            return;
        }
        const lit = this._layTile('lit', row, col, TOWER_FINALE_Z.shade);
        this._run(lit, towerFinaleFrames(TOWER_FINALE_KEYS.flash, 0.08, TOWER_FINALE_EASE), { delay: item.at, duration: 560 });
        this._glow(row, col, 0.8, 1, { delay: item.at, duration: TOWER_FINALE_SLOW_MS, easing: TOWER_FINALE_EASE });
        if (!this.calm) this.windows?.hop?.(row, col, { delay: item.at });
    }

    _tileFull(row, col, item) {
        if (!item) return;
        const safe = item.kind === 'safe';
        if (!safe) {
            // Закрытые окна лежат в готовом фасаде и прозрачными стать не могут: прозрачность 0,34 у .tower-window рисует тень той же силы поверх. Перед залпом она стоит, с открытием окна уходит
            const hush = this._layTile('shade', row, col, TOWER_FINALE_Z.shade);
            const duration = item.at + 200;
            this._run(hush, [
                { offset: 0, opacity: 0 },
                { offset: 200 / duration, opacity: 0 },
                { offset: 420 / duration, opacity: 0.66 },
                { offset: item.at / duration, opacity: 0.66 },
                { offset: 1, opacity: 0 },
            ], { duration }, true);
        }
        const lit = this._layTile('lit', row, col, TOWER_FINALE_Z.shade);
        this._run(lit, towerFinaleFrames(TOWER_FINALE_KEYS.flash, 0.05, TOWER_FINALE_EASE), { delay: item.at, duration: 620 });
        this._glow(row, col, safe ? 0.8 : 0, 1, { delay: item.at, duration: TOWER_FINALE_SLOW_MS, easing: TOWER_FINALE_EASE });
        if (safe && !this.calm) this.windows?.hop?.(row, col, { delay: item.at });
    }

    // ===================================
    //  Отложенные шаги: один таймер на весь финал
    // ===================================

    _cue(at, run) {
        this.cues.push({ at, run });
    }

    _walkCues() {
        const cues = this.cues;
        if (!cues.length) return;
        cues.sort((a, b) => a.at - b.at);
        const startedAt = performance.now();
        const step = () => {
            const now = performance.now() - startedAt;
            while (cues.length && cues[0].at <= now) cues.shift().run();
            if (cues.length) this.cueTimer = setTimeout(step, cues[0].at - now);
        };
        step();
    }

    // ===================================
    //  Салют: весь план сразу, один спрайт и одно движение на предмет
    // ===================================

    _fxWindow(row, col) {
        const { x, y, w, h } = this.map.windows.get(`${row}-${col}`);
        return { x: x + w / 2 - TOWER_FINALE_INSET, y: y + h / 2 - TOWER_FINALE_INSET, width: w, height: h };
    }

    /** Вершина: маячок, на низких экранах его нет, тогда верх вывески. */
    _fxPeak() {
        const { beacon, sign, building } = this.map;
        const inset = TOWER_FINALE_INSET;
        if (beacon) return { x: beacon.x + beacon.w / 2 - inset, y: beacon.y + beacon.h / 2 - inset };
        const box = sign || building;
        return { x: box.x + box.w / 2 - inset, y: box.y - inset };
    }

    /** Самая мелкая клетка, которая не растягивается; если такой нет, самая большая. */
    _fxCell(kind, need) {
        const list = TowerSceneFinale.sizes()[kind];
        let index = 0;
        for (let i = list.length - 1; i >= 0; i--) {
            if (list[i] >= need) {
                index = i;
                break;
            }
        }
        return `final-${kind}-${index}`;
    }

    /** Шаг салюта через ms от начала финала: предмет получает это время в delay. */
    _fxAt(ms, action) {
        this.fxAhead = ms;
        action();
        this.fxAhead = 0;
    }

    /** Один предмет салюта с центром в x, y. */
    _fx(kind, x, y, size, frames, timing) {
        this.fxPlan.push({ kind, x, y, size, frames, timing: { ...timing, delay: (timing.delay || 0) + this.fxAhead }, at: this.fxAhead, stay: null });
    }

    /** Весь салют на сцену. Предмет убирается сам по окончании, искры остаются своим конечным видом до новой партии. */
    _fxCommit() {
        const plan = this.fxPlan;
        this.fxPlan = null;
        const inset = TOWER_FINALE_INSET;
        // Порядок рисования как у узлов прежнего салюта: кто раньше создан, тот ниже
        plan.sort((a, b) => a.at - b.at);
        plan.forEach(({ kind, x, y, size, frames, timing, stay }) => {
            const half = size / 2;
            const peak = Math.max(...frames.map(frame => parseFloat(frame.transform.match(/scale\(([^)]*)\)/)?.[1]) || 1));
            const sprite = this.scene.sprite(this._fxCell(kind, size * peak), {
                x: x + inset - half,
                y: y + inset - half,
                w: size,
                h: size,
                z: TOWER_FINALE_Z.fx,
                alpha: frames[0].opacity ?? 1,
                add: kind.startsWith('burst-'),
            });
            this.instant.add(sprite);
            const motion = this.scene.animate(sprite, frames, { fill: 'both', ...timing });
            this.motions.push(motion);
            if (stay) {
                this.anchors.set(sprite, () => {
                    const spot = stay();
                    return { x: spot.x + inset - half, y: spot.y + inset - half };
                });
            } else {
                motion.onfinish = () => this._drop(sprite);
            }
        });
    }

    /** Вспышка на месте: появляется, растёт и гаснет. */
    _fxPop(kind, x, y, size, delay, duration, turn = 0) {
        this._fx(kind, x, y, size, [
            { transform: `rotate(${-turn}deg) scale(0.15)`, opacity: 0 },
            { transform: 'rotate(0deg) scale(1)', opacity: 1, offset: 0.3 },
            { transform: `rotate(${turn}deg) scale(0.3)`, opacity: 0 },
        ], { delay, duration });
    }

    /** Искра на кромке: вспыхивает и остаётся гореть до новой партии. Кадров после этого нет. spot: где она по текущей карте. */
    _fxTwinkle(x, y, size, delay, spot) {
        this._fx('glint', x, y, size, [
            { transform: 'rotate(-40deg) scale(0.1)', opacity: 0 },
            { transform: 'rotate(0deg) scale(1.25)', opacity: 1, offset: 0.4 },
            { transform: 'rotate(0deg) scale(0.8)', opacity: 0.9 },
        ], { delay, duration: 560 });
        this.fxPlan[this.fxPlan.length - 1].stay = spot;
    }

    /** Предмет летит по дуге: начальная скорость и тяжесть, пиксели в секунду. */
    _fxFlight(kind, x, y, size, { angle, speed, gravity = 760, spin = 0, delay = 0, duration }) {
        const vx = Math.cos(angle) * speed;
        const vy = Math.sin(angle) * speed;
        const frames = [];
        const steps = 8;
        for (let step = 0; step <= steps; step++) {
            const share = step / steps;
            const time = share * duration / 1000;
            const dx = vx * time;
            const dy = vy * time + gravity * time * time / 2;
            const scale = share < 0.14 ? 0.3 + 5 * share : 1 - Math.max(0, share - 0.6) * 0.8;
            const opacity = share > 0.7 ? (1 - share) / 0.3 : 1;
            // Округление: косинус прямого угла дал бы запись вида 1e-15, а её разбор кадров читать не обязан
            frames.push({ transform: `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px) rotate(${(spin * share).toFixed(2)}deg) scale(${scale.toFixed(4)})`, opacity: step === 0 ? 0 : opacity });
        }
        this._fx(kind, x, y, size, frames, { delay, duration });
    }

    /** Один залп: цветок раскрывается рывком, повисает и гаснет, оседая вниз, из него разлетаются звёзды. В рисунке хвосты уже прогнуты вниз, поэтому поворот небольшой. */
    _fxBurst(color, x, y, size, stars) {
        const turn = (Math.random() - 0.5) * 24;
        const angle = value => value.toFixed(2);
        const sink = share => (size * share).toFixed(2);
        this._fx(`burst-${color}`, x, y, size, [
            { transform: `translate(0px, 0px) rotate(${angle(turn)}deg) scale(0.12)`, opacity: 0, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
            { transform: `translate(0px, 0px) rotate(${angle(turn)}deg) scale(0.34)`, opacity: 1, offset: 0.035, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
            { transform: `translate(0px, ${sink(0.012)}px) rotate(${angle(turn + 1.5)}deg) scale(0.93)`, opacity: 1, offset: 0.4 },
            { transform: `translate(0px, ${sink(0.034)}px) rotate(${angle(turn + 2.5)}deg) scale(0.98)`, opacity: 0.8, offset: 0.66, easing: 'ease-in' },
            { transform: `translate(0px, ${sink(0.08)}px) rotate(${angle(turn + 3)}deg) scale(1)`, opacity: 0 },
        ], { duration: 860 });
        this._fxPop('spark', x, y, size * 0.42, 0, 360);
        for (let index = 0; index < stars; index++) {
            const flight = (index / stars) * Math.PI * 2 + Math.random() * 0.6;
            this._fxFlight(index % 3 === 2 ? 'star-white' : 'star', x, y, 10 + Math.random() * 8, {
                angle: flight,
                speed: size * (0.9 + Math.random() * 0.6),
                spin: 240 * (Math.random() - 0.5),
                delay: 40,
                duration: 760 + Math.random() * 300,
            });
        }
    }

    /** Лампа в пустом номере мигает и перегорает: маленькая искра под потолком. */
    _fxLampPop(hit) {
        const point = this._fxWindow(hit.row, hit.col);
        this._fxPop('spark', point.x, point.y - point.height * 0.22, 40, 300, 240);
    }

    /** Вывод: блики бегут по пути, на верхнем окне звёзды, маячок подмигивает. Чем выше добрался, тем больше праздник. */
    _fxCelebrate(top, passed, picked) {
        const plan = TOWER_FINALE.won;
        picked.forEach(({ row, col }) => {
            const point = this._fxWindow(row, col);
            this._fxPop('glint', point.x + point.width * 0.32, point.y - point.height * 0.26, 26, row * plan.wave + 60, 420, 20);
        });

        const point = this._fxWindow(top.row, top.col);
        const moment = top.row * plan.wave;
        const stars = Math.min(14, 5 + passed);
        this._fxPop('spark', point.x, point.y, Math.min(120, 56 + passed * 8), moment, 420);
        for (let index = 0; index < stars; index++) {
            const angle = -Math.PI / 2 + (index / (stars - 1) - 0.5) * Math.PI * 1.25;
            this._fxFlight(index % 4 === 3 ? 'star-white' : 'star', point.x, point.y, 12 + Math.random() * 10, {
                angle,
                speed: 200 + Math.random() * 220,
                spin: 300 * (Math.random() - 0.5),
                delay: moment + 30,
                duration: 700 + Math.random() * 320,
            });
        }

        const roof = this._fxPeak();
        this._fxPop('spark', roof.x, roof.y, 72, 120, 340);
        this._fxPop('spark', roof.x, roof.y, 72, 460, 340);

        if (passed >= 4) this._fxAt(moment + 120, () => this._fxBurst('gold', point.x, Math.max(40, point.y - 70), 150, 0));
        if (passed >= 7) this._fxAt(moment + 320, () => this._fxBurst('rose', point.x * 0.6, Math.max(60, point.y - 20), 130, 0));
    }

    /** Вся башня: свет бежит по пути, взрыв на маячке, залпы над фасадом и дождь из того, что выиграно. */
    _fxGrandFinale(picked, currency) {
        const plan = TOWER_FINALE.full;
        const width = this.map.width - TOWER_FINALE_INSET * 2;
        const height = this.map.height - TOWER_FINALE_INSET * 2;
        const roof = this._fxPeak();

        picked.forEach(({ row, col }) => {
            const point = this._fxWindow(row, col);
            this._fxPop('glint', point.x, point.y, 44, plan.climb + row * plan.wave, 380, 30);
            if (row % 2) this._cue(plan.climb + row * plan.wave, () => this.haptic?.('safe'));
        });

        this._fxPop('spark', roof.x, roof.y, width * 0.95, plan.roof, 640);
        this._cue(plan.roof, () => this.haptic?.('win'));

        const salvo = [
            ['gold', 0.42, 0.1, 0.8, 0],
            ['rose', 0.2, 0.2, 0.58, 240],
            ['cream', 0.72, 0.14, 0.62, 440],
            ['gold', 0.3, 0.36, 0.5, 760],
            ['rose', 0.66, 0.32, 0.56, 1020],
            ['cream', 0.44, 0.16, 0.74, 1360],
            ['gold', 0.18, 0.42, 0.46, 1640],
            ['rose', 0.74, 0.2, 0.5, 1860],
        ];
        salvo.forEach(([color, x, y, size, delay]) => {
            this._fxAt(plan.roof + delay, () => this._fxBurst(color, width * x, height * y, width * size, 5));
        });

        for (let batch = 0; batch < 10; batch++) {
            this._fxAt(plan.roof + 80 + batch * 220, () => this._fxRain(width, height, 3, currency));
        }

        // Когда салют стихнет, на кромках окон остаётся россыпь искр. Порядок окон как у разметки: этажи сверху вниз
        const rows = this.map.rows.size;
        const cols = rows ? this.map.windows.size / rows : 0;
        const spots = [];
        let tile = 0;
        for (let row = rows - 1; row >= 0; row--) {
            for (let col = 0; col < cols; col++) {
                if (tile % 3 === row % 3) spots.push({ row, col });
                tile++;
            }
        }
        spots.forEach(({ row, col }, index) => {
            const side = index % 2 ? 0.44 : -0.44;
            const spot = () => {
                const point = this._fxWindow(row, col);
                return { x: point.x + point.width * side, y: point.y - point.height * 0.42 };
            };
            const { x, y } = spot();
            this._fxTwinkle(x, y, 14 + (index % 3) * 4, plan.roof + 900 + index * 130, spot);
        });
    }

    /** Одна горсть дождя: предмет валюты, на которую играли, и звёзды утки из итога. */
    _fxRain(width, height, count, currency) {
        const fall = height + 60;
        const px = value => value.toFixed(2);
        for (let index = 0; index < count; index++) {
            const sway = (Math.random() - 0.5) * 40;
            const spin = (Math.random() - 0.5) * 540;
            const kind = index === 2 ? 'star' : (TOWER_FINALE_RAIN[currency] || 'coin');
            this._fx(kind, Math.random() * width, -24, 14 + Math.random() * 10, [
                { transform: 'translate(0, 0) rotate(0deg)' },
                { transform: `translate(${px(sway)}px, ${px(fall * 0.3)}px) rotate(${px(spin * 0.3)}deg)`, offset: 0.3 },
                { transform: `translate(${px(-sway * 0.5)}px, ${px(fall * 0.65)}px) rotate(${px(spin * 0.65)}deg)`, offset: 0.65 },
                { transform: `translate(${px(sway * 0.6)}px, ${px(fall)}px) rotate(${px(spin)}deg)` },
            ], { delay: Math.random() * 180, duration: 1500 + Math.random() * 900, easing: 'cubic-bezier(0.4, 0.1, 0.8, 0.9)' });
        }
    }
}
