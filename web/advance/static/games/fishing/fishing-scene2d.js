// =============================================
//  Рендерер «Рыбалки» в 2D: летнее озеро сбоку, мостки слева, удилище, леска, поплавок и то, что на крючке.
//  Рендерер по умолчанию и запасной: без WebGL, на слабом устройстве и если 3D упал посреди игры.
//  Механику, фазы, ввод, шкалу натяжения и кольцо жеста ведёт ядро, FishingScene из fishing-scene.js. Что ядро зовёт у рендерера
//  и что ему передаёт (view, frame, события), описано в шапке того файла: этот класс его рабочий образец.
//  Здесь снасть и простые круги на воде. Озеро рисует FishingWater из fishing-water.js, улов FishingCatch из fishing-catch.js:
//  что рендерер у них зовёт и что им передаёт, описано в шапках этих файлов.
//  Порядок слоёв снизу вверх. Нижний холст, перерисовывается только при смене размера: FishingWater.paint. Верхний холст,
//  каждый кадр, пока что-то движется: FishingWater.paintLive, отметка заброса, FishingCatch.paintHooked, леска, удилище, поплавок,
//  круги на воде, FishingWater.paintFront, FishingCatch.paintReveal. Шкала натяжения и знак нажатия лежат выше, в общем слое ядра.
//
//  Величины модели переводятся в точки холста здесь. Дальность dist это доля пути от места у мостков (geo.land) к правому краю,
//  боковой увод side в виде сбоку читается как «вглубь или вверх»: полный увод это swim толщи воды.
// =============================================

const FISHING_RENDER2D_LOOK = {
    // Длительность совпадает с --dur-fast в styles.css: за столько поплавок уходит под воду на поклёвке
    fast: 120,
    sinkMs: 320,
    ringMs: 700,
    snapMs: 520,
    tellMs: 340,
    // Чем рисуется снасть над водой и под водой, если озеро не назвало свои тона
    air: [28, 38, 46],
    wet: [236, 246, 246],
    rod: [34, 38, 44],
    // На сколько длин удилища уходит кончик на полном натяжении
    bend: 0.36,
    // Полный боковой увод улова в долях толщи воды
    swim: 0.08,
};

class FishingRender2D {
    constructor() {
        this.host = null;
        this.base = null;             // озеро: рисуется, только когда меняется размер
        this.live = null;             // снасть, улов и всё живое: рисуется в каждом кадре
        this.baseCtx = null;
        this.liveCtx = null;
        this.geo = null;
        this.tokens = null;
        this.water = null;            // озеро, fishing-water.js
        this.prize = null;            // улов, fishing-catch.js
        this.view = null;             // размеры и режимы для них, см. шапки тех файлов
        this.lite = false;
        this.metered = null;          // числа для счётчика настоящего телефона, см. meter
        this.still = false;
        this.moves = false;           // в этом кадре есть смысл в украшающем движении
        this.depths = [];             // места заброса от ядра: [{ id, dist }]
        this.spot = 0;                // дальность места заброса, как в последнем кадре
        this.baseDirty = true;
        this.fx = [];
        this.nibbled = 0;             // когда поплавок пусто дёрнулся
        this.twitched = 0;            // когда удилище дёрнули впустую
        this.kept = { away: 0, wiggle: 0 };
        this.lake = { now: 0, dt: 0, phase: 'idle', tension: 0 };
        this.end = { x: 0, y: 0 };
        this.tip = { x: 0, y: 0 };
    }

    mount(host) {
        this.host = host;
        this.water = typeof FishingWater === 'function' ? new FishingWater() : null;
        this.prize = typeof FishingCatch === 'function' ? new FishingCatch() : null;
        const canvas = () => {
            const element = document.createElement('canvas');
            Object.assign(element.style, { position: 'absolute', left: '0', top: '0', display: 'block' });
            return host.layer.appendChild(element);
        };
        this.base = canvas();
        this.live = canvas();
        this.baseCtx = this.base.getContext('2d');
        this.liveCtx = this.live.getContext('2d');
    }

    destroy() {
        this._part('water', 'destroy');
        this._part('prize', 'destroy');
        this.water = null;
        this.prize = null;
        // Память холстов уходит сразу, а не со сборкой мусора
        [this.base, this.live].forEach((canvas) => {
            if (!canvas) return;
            canvas.width = 0;
            canvas.height = 0;
            canvas.remove();
        });
        this.base = null;
        this.live = null;
        this.baseCtx = null;
        this.liveCtx = null;
        this.geo = null;
        this.view = null;
        this.host = null;
        this.fx = [];
    }

    /**
     * Вызов озера или улова. Их рисуют отдельные файлы, и сбой в рисунке не должен остановить борьбу: модуль отключается,
     * вместо него рендерер рисует простую замену.
     */
    _part(name, method, ...args) {
        const part = this[name];
        if (!part || typeof part[method] !== 'function') return undefined;
        try {
            return part[method](...args);
        } catch (error) {
            console.error(`[Fishing] ${name}.${method}:`, error);
            this[name] = null;
            this.baseDirty = true;
            this.host?.redraw();
            return undefined;
        }
    }

    /** Числа для счётчика настоящего телефона, см. FishingScene.meter: плотность и размер холста в точках, слабое ли устройство. */
    meter() {
        if (!this.geo || !this.live) return null;
        const out = this.metered ?? (this.metered = { ratio: 0, canvas: [0, 0], lite: false });
        out.ratio = this.geo.dpr;
        out.canvas[0] = this.live.width;
        out.canvas[1] = this.live.height;
        out.lite = this.lite;
        return out;
    }

    _ink(name, alpha = 1) {
        // Кадр за кадром просят одни и те же краски: готовые строки хранятся. У гаснущих кругов прозрачность плавная, поэтому запас ограничен
        if (this.inksOf !== this.tokens) {
            this.inksOf = this.tokens;
            this.inks = {};
        }
        const kept = this.inks[name] ?? (this.inks[name] = new Map());
        let ink = kept.get(alpha);
        if (ink === undefined) {
            const [r, g, b] = this.tokens[name];
            ink = `rgba(${r}, ${g}, ${b}, ${alpha})`;
            if (kept.size >= 48) kept.clear();
            kept.set(alpha, ink);
        }
        return ink;
    }

    // ===================================
    //  Размеры
    // ===================================

    /**
     * Геометрию озера получают и озеро с уловом, см. view в шапках их файлов.
     * Высота поля меняется посреди игры: панель под ним сворачивается на время заброса и возвращается с итогом. Поэтому всё, на что
     * игрок смотрит, привязано к верху поля и считается только от ширины: кромка воды, мостки, удилище, место у мостков, карточка улова.
     * От высоты зависит одно дно: толща открывается и закрывается снизу.
     */
    resize(core) {
        const { clamp } = FishingScene;
        const look = FISHING_RENDER2D_LOOK;
        const { width, height, dpr } = core;
        const tones = typeof FISHING_WATER_TONES !== 'undefined' ? FISHING_WATER_TONES : null;
        const triple = value => (Array.isArray(value) && value.length === 3 ? value : null);
        this.tokens = { ...core.colors, air: triple(tones?.air) ?? look.air, wet: triple(tones?.wet) ?? look.wet, rod: look.rod };
        this.lite = core.lite;
        this.still = core.still;
        this.depths = core.depths;

        const sized = this.geo && this.geo.width === width && this.geo.height === height && this.geo.dpr === dpr;
        const surface = Math.round(clamp(width * 0.2, 52, 84));
        const bed = Math.max(surface + 40, height - Math.round(clamp(width * 0.06, 14, 28)));
        const pier = { x: Math.round(width * 0.2), y: surface - Math.round(clamp(width * 0.022, 6, 9)), thick: 6 };
        const land = { x: pier.x + width * 0.07, y: surface + Math.round(clamp(width * 0.1, 24, 40)) };
        const hand = { x: -width * 0.05, y: surface * 0.72 };
        const tip = { x: width * 0.33, y: Math.max(9, surface * 0.2) };
        this.geo = {
            width, height, dpr, surface, bed, pier, land, hand, tip,
            depth: bed - surface,
            span: width * 0.9 - land.x,
            rod: Math.hypot(tip.x - hand.x, tip.y - hand.y),
        };
        if (!sized) {
            [this.base, this.live].forEach((canvas) => {
                canvas.style.width = `${width}px`;
                canvas.style.height = `${height}px`;
                canvas.width = Math.round(width * dpr);
                canvas.height = Math.round(height * dpr);
            });
        }
        this._fitParts(core);
        // Смена размера стирает холст: ядро зовёт paint сразу за resize, рисунок встаёт в тот же кадр, без пустого
        this.baseDirty = true;
    }

    /** Размеры и режимы для озера и улова: они собирают под них свои готовые картинки. */
    _fitParts(core) {
        const { geo } = this;
        // redraw: озеро или улов сменили свою готовую картинку не в resize, например догрузили рисунок, и просят перерисовать холсты
        const redraw = () => {
            this.baseDirty = true;
            this.host?.redraw();
        };
        const spots = this.depths.map(depth => ({ id: depth.id, ...this._place(depth.dist, 0, {}) }));
        this.view = {
            width: geo.width, height: geo.height, dpr: geo.dpr, corner: core.corner,
            surface: geo.surface, bed: geo.bed, pier: { ...geo.pier }, land: { ...geo.land }, hand: { ...geo.hand }, tip: { ...geo.tip }, spots,
            lite: this.lite, still: this.still, colors: this.tokens, redraw,
        };
        this._part('water', 'resize', this.view);
        this._part('prize', 'resize', this.view);
    }

    /**
     * Точка в воде: dist лески от берега и сдвиг swim вглубь в долях толщи. Чем дальше, тем глубже: дно уходит от мостков.
     * Ближний конец пути это место у мостков, оно стоит на месте при любой высоте поля, дальний лежит на 81% толщи.
     */
    _place(dist, swim, out) {
        const { geo } = this;
        const share = FishingScene.clamp(dist, 0, 1);
        const deep = Math.max(geo.land.y + 8, geo.surface + geo.depth * 0.81);
        out.x = geo.land.x + geo.span * share;
        out.y = FishingScene.clamp(geo.land.y + (deep - geo.land.y) * share ** 0.8 + geo.depth * swim, geo.surface + 12, geo.surface + geo.depth * 0.9);
        return out;
    }

    /** Где улов: по тому, что на крючке в кадре, а до ответа сервера в месте заброса. */
    _fishPlace(frame, out) {
        const { fish } = frame;
        return this._place(fish ? fish.dist : frame.spot, fish ? fish.side * FISHING_RENDER2D_LOOK.swim : 0, out);
    }

    /** Где стоит поплавок: на воде над местом заброса. depth: глубина приманки под ним. */
    _floatPlace(dist = this.spot) {
        const place = this._place(dist, 0, {});
        return { x: place.x, y: this.geo.surface, depth: place.y, id: this.depths.find(depth => depth.dist === dist)?.id };
    }

    // ===================================
    //  События
    // ===================================

    /** Круг на воде в месте x. */
    _ring(x, force) {
        if (this.lite || !this._lively()) return;
        this.fx.push({ kind: 'ring', at: performance.now(), ms: FISHING_RENDER2D_LOOK.ringMs, x, force });
    }

    /** Есть ли смысл начинать украшение: сцена на экране и движение не просили убрать. */
    _lively() {
        return Boolean(this.geo) && !this.still && !document.hidden;
    }

    event(name, detail) {
        if (!this.geo) return;
        const look = FISHING_RENDER2D_LOOK;
        let passed = detail;
        if (name === 'reset') {
            this.fx = [];
            this.nibbled = 0;
            this.twitched = 0;
        } else if (name === 'cast') {
            this.spot = detail.dist;
        } else if (name === 'nibble') {
            this.nibbled = detail.now;
        } else if (name === 'early') {
            this.twitched = detail.now;
        } else if (name === 'float' || name === 'hooked') {
            // Озеро и улов получают место в точках холста, как и раньше: (x, y) поплавка и depth, глубина приманки под ним
            this.spot = detail.dist;
            const place = this._floatPlace(detail.dist);
            this._ring(place.x, name === 'float' ? 0.7 : 1);
            passed = { ...detail, index: detail.depth, x: place.x, y: place.y, depth: place.depth, id: detail.id };
        } else if (name === 'bite') {
            this._ring(this._floatPlace().x, 1);
        } else if (name === 'warn') {
            // Знак перед рывком: от улова расходится круг
            if (this._lively()) this.fx.push({ kind: 'tell', at: performance.now(), ms: look.tellMs });
        } else if (name === 'landed' || name === 'snap' || name === 'escape') {
            const place = this._place(detail.dist, detail.side * look.swim, {});
            if (name === 'landed') this._ring(this.geo.land.x, 1);
            else if (this._lively()) this.fx.push({ kind: name, at: detail.now, ms: look.snapMs, x: place.x, y: place.y });
            passed = { ...detail, x: place.x, y: place.y };
        }
        // Заброс и пустое подёргивание озеру и улову не нужны: их список событий прежний
        if (name === 'cast' || name === 'nibble') return;
        this._part('water', 'event', name, passed);
        this._part('prize', 'event', name, passed);
    }

    // ===================================
    //  Рисунок
    // ===================================

    paint(frame) {
        if (!this.geo) return false;
        const { now } = frame;
        this.moves = !frame.still;
        this.spot = frame.spot;
        if (frame.fish) {
            this.kept.away = frame.fish.away;
            this.kept.wiggle = frame.fish.wiggle;
        }
        if (this.fx.length) this.fx = this.fx.filter(fx => now - fx.at < fx.ms);
        if (this.baseDirty) this._paintBase();
        const busy = this._paintLive(frame);
        // Свои кадры: пока живы круги и уходит сорвавшийся улов, пока поплавок встаёт после падения, пока занято озеро или улов
        const settling = frame.phase === 'waiting' && this.moves && frame.age < FISHING_RENDER2D_LOOK.sinkMs;
        return this.fx.length > 0 || settling || busy;
    }

    /** Нижний холст: озеро целиком. Рисует FishingWater. */
    _paintBase() {
        const ctx = this.baseCtx;
        const { geo, view } = this;
        this.baseDirty = false;
        ctx.setTransform(geo.dpr, 0, 0, geo.dpr, 0, 0);
        ctx.clearRect(0, 0, geo.width, geo.height);
        ctx.save();
        this._part('water', 'paint', ctx, view);
        ctx.restore();
        if (this.water) return;
        // Озера нет: небо, вода и доска мостков ровными заливками
        ctx.fillStyle = '#cfe6ee';
        ctx.fillRect(0, 0, geo.width, geo.surface);
        ctx.fillStyle = '#1f6f80';
        ctx.fillRect(0, geo.surface, geo.width, geo.height - geo.surface);
        ctx.fillStyle = '#6b4a32';
        ctx.fillRect(0, geo.pier.y, geo.pier.x, geo.pier.thick);
    }

    _paintLive(frame) {
        const ctx = this.liveCtx;
        const { geo, view, lake } = this;
        const { now, phase } = frame;
        ctx.setTransform(geo.dpr, 0, 0, geo.dpr, 0, 0);
        ctx.clearRect(0, 0, geo.width, geo.height);

        lake.now = now;
        lake.dt = frame.dt;
        lake.phase = phase;
        lake.tension = phase === 'fighting' ? frame.tension : 0;
        ctx.save();
        let busy = this._part('water', 'paintLive', ctx, view, lake) === true;
        ctx.restore();

        if (phase === 'idle' && frame.marked) this._drawMark(ctx);

        // Конец лески на этот кадр и то, что на нём висит
        const end = this._lineEnd(frame);
        const tip = this._tipPlace(end, frame);
        const hooked = phase === 'hooked' || phase === 'fighting' || phase === 'landed';
        const fled = this.fx.find(fx => fx.kind === 'snap' || fx.kind === 'escape');
        if (hooked || fled) {
            const state = this._hookedState(frame, end, tip, fled);
            ctx.save();
            const drawn = this._part('prize', 'paintHooked', ctx, view, state);
            ctx.restore();
            if (!this.prize) this._drawShadow(ctx, state);
            busy = drawn === true || busy;
        }

        this._drawLine(ctx, tip, end, frame);
        this._drawRod(ctx, tip);
        if (end.float) this._drawFloat(ctx, end);
        for (const fx of this.fx) {
            const share = FishingScene.clamp((now - fx.at) / fx.ms);
            if (fx.kind === 'ring') this._drawRing(ctx, fx, share);
            else if (fx.kind === 'tell') this._drawTell(ctx, end, share);
        }
        if (phase === 'bite') this._drawBite(ctx, end, now);

        ctx.save();
        busy = this._part('water', 'paintFront', ctx, view, lake) === true || busy;
        ctx.restore();

        if (frame.reveal) {
            const { reveal: shown } = frame;
            const reveal = { catch: shown.catch, result: shown.result, share: shown.share, now, dt: frame.dt, x: geo.land.x, y: geo.surface, box: this._cardBox() };
            ctx.save();
            const drawn = this._part('prize', 'paintReveal', ctx, view, reveal);
            ctx.restore();
            if (!this.prize) this._drawCard(ctx, reveal);
            busy = drawn === true || busy;
        }
        return busy;
    }

    /**
     * Место под карточку улова: под кромкой воды, правее мостков. Размер и место считаются от ширины поля и привязаны к его верху:
     * посреди показа панель возвращает форму ставки, поле становится ниже, и карточка при этом не должна ни сдвинуться, ни сжаться.
     */
    _cardBox() {
        const { geo } = this;
        const gap = Math.round(geo.width * 0.08);
        const width = Math.min(geo.width * 0.62, 240);
        const height = Math.min(width * 0.64, Math.max(60, geo.depth - gap - 8));
        return { x: geo.width * 0.6 - width / 2, y: geo.surface + gap, width, height };
    }

    /**
     * Где кончается леска на этот кадр: приманка в полёте, поплавок на воде, улов в толще или короткий конец у кончика удилища.
     * float: на конце поплавок. sag: насколько леска провисла, от 0 до 1, его считает ядро.
     */
    _lineEnd(frame) {
        const { geo, end } = this;
        const { now, phase } = frame;
        const look = FISHING_RENDER2D_LOOK;
        end.float = false;
        end.sag = frame.sag;
        end.under = 0;
        if (phase === 'casting') {
            const place = this._floatPlace(frame.spot);
            const share = frame.flight;
            const flight = share * (2 - share);
            end.x = FishingScene.mix(geo.tip.x, place.x, flight);
            end.y = FishingScene.mix(geo.tip.y, place.y, share * share) - geo.surface * 0.16 * Math.sin(Math.PI * share);
            end.float = true;
        } else if (phase === 'waiting' || phase === 'bite') {
            const place = this._floatPlace(frame.spot);
            const moves = this.moves && (!frame.lite || phase === 'bite');
            const settle = this.moves ? FishingScene.clamp(frame.age / look.sinkMs) : 1;
            const nibble = moves ? Math.max(0, 1 - (now - this.nibbled) / 260) : 0;
            end.x = place.x;
            end.y = place.y + (moves ? Math.sin(now / 420) * 1.2 : 0) + 3 * Math.sin(Math.PI * nibble);
            end.float = true;
            if (phase === 'bite') {
                // Поплавок ушёл под воду и дрожит там
                end.under = moves ? FishingScene.ease(FishingScene.clamp(frame.age / look.fast)) : 1;
                end.y += 12 * end.under + (moves ? Math.sin(now / 38) * 1.2 : 0);
            } else if (settle < 1) {
                end.y += 5 * Math.sin(Math.PI * settle) * (1 - settle);
            }
        } else if (phase === 'hooked' || phase === 'fighting' || phase === 'landed') {
            this._fishPlace(frame, end);
            if (phase === 'landed') {
                end.x = geo.land.x;
                end.y = geo.land.y;
            }
        } else {
            // Леска смотана или оборвана: короткий конец висит у кончика удилища
            const cut = phase === 'lost' && frame.reason === 'snap';
            end.x = geo.tip.x + (cut ? 3 : 7);
            end.y = geo.tip.y + geo.surface * (cut ? 0.26 : 0.5);
            end.float = !cut && phase !== 'lost' && !(phase === 'shown' && frame.reveal?.result === 'lost');
        }
        return end;
    }

    /** Кончик удилища: под натяжением уходит в сторону улова и вниз. Пустое нажатие коротко вскидывает его вверх. */
    _tipPlace(end, frame) {
        const { geo, tip } = this;
        const reach = Math.hypot(end.x - geo.tip.x, end.y - geo.tip.y) || 1;
        const pull = geo.rod * FISHING_RENDER2D_LOOK.bend * frame.bend;
        const twitch = this.moves ? Math.max(0, 1 - (performance.now() - this.twitched) / 220) : 0;
        tip.x = geo.tip.x + ((end.x - geo.tip.x) / reach) * pull * 0.8;
        tip.y = geo.tip.y + ((end.y - geo.tip.y) / reach) * pull * 0.6 + pull * 0.34 - 7 * Math.sin(Math.PI * twitch);
        return tip;
    }

    /** Что на крючке в этот кадр, для FishingCatch.paintHooked. */
    _hookedState(frame, end, tip, fled) {
        const { geo, kept } = this;
        const { fish, now } = frame;
        const toTip = Math.atan2(tip.y - end.y, tip.x - end.x);
        const away = fish ? fish.away : kept.away;
        const state = {
            x: end.x, y: end.y, now, dt: frame.dt, phase: frame.phase,
            grade: fish ? fish.grade : null,
            power: fish ? fish.power : null,
            mode: fish ? fish.mode : 'calm',
            activity: fish ? fish.activity : 0,
            stamina: fish ? fish.stamina : 1,
            tension: fish ? frame.tension : 0.4,
            dist: fish ? fish.dist : frame.spot,
            away,
            wiggle: fish ? fish.wiggle : kept.wiggle,
            line: toTip,
            heading: toTip + Math.PI * FishingScene.ease(away),
            murk: FishingScene.clamp(0.25 + 0.75 * ((end.y - geo.surface) / geo.depth) / 0.6),
            gone: 0,
        };
        if (fled) {
            // Сорвалось: тень уходит вглубь и гаснет
            const share = FishingScene.clamp((now - fled.at) / fled.ms);
            state.x = fled.x + geo.width * 0.16 * FishingScene.ease(share);
            state.y = fled.y + geo.depth * 0.1 * share;
            state.heading = 0.25;
            state.away = 1;
            state.gone = share;
        }
        return state;
    }

    /** Отметка выбранной глубины: место, куда уйдёт приманка, и пунктир от воды до него. */
    _drawMark(ctx) {
        const { geo } = this;
        const place = this._floatPlace();
        ctx.setLineDash([3, 5]);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = this._ink('wet', 0.5);
        ctx.beginPath();
        ctx.moveTo(place.x, geo.surface + 4);
        ctx.lineTo(place.x, place.depth - 9);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(place.x, place.depth, 6, 0, Math.PI * 2);
        ctx.strokeStyle = this._ink('wet', 0.85);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(place.x, place.depth, 2, 0, Math.PI * 2);
        ctx.fillStyle = this._ink('wet', 0.85);
        ctx.fill();
    }

    /** Простая тень на крючке, если FishingCatch не загрузился. */
    _drawShadow(ctx, state) {
        const size = this.geo.width * 0.05;
        ctx.save();
        ctx.translate(state.x, state.y);
        ctx.rotate(state.heading);
        ctx.globalAlpha = (0.75 - 0.4 * state.murk) * (1 - state.gone);
        ctx.beginPath();
        ctx.ellipse(-size, 0, size * 1.2, size * 0.55, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#0b2530';
        ctx.fill();
        ctx.restore();
    }

    /** Простая карточка улова, если FishingCatch не загрузился. */
    _drawCard(ctx, reveal) {
        if (reveal.result !== 'landed') return;
        const { box } = reveal;
        ctx.globalAlpha = FishingScene.ease(reveal.share);
        ctx.fillStyle = 'rgba(10, 28, 36, 0.78)';
        ctx.fillRect(box.x, box.y, box.width, box.height);
        ctx.fillStyle = this._ink('text', 1);
        ctx.font = '500 15px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(reveal.catch?.name ?? reveal.catch?.title ?? 'Улов'), box.x + box.width / 2, box.y + box.height / 2);
        ctx.globalAlpha = 1;
    }

    /**
     * Леска от кончика удилища до своего конца. Провисшая лежит дугой, натянутая прямая и дрожит тем сильнее, чем глубже натяжение
     * в красной зоне. Цвет по натяжению: спокойный, жёлтый у границы, красный за ней. Над водой и под водой краска разная: небо светлое.
     */
    _drawLine(ctx, tip, end, frame) {
        const { geo } = this;
        const { now, phase } = frame;
        const rules = FISHING_FIGHT;
        const tension = phase === 'fighting' ? frame.tension : 0;
        const length = Math.hypot(end.x - tip.x, end.y - tip.y);
        const over = FishingScene.clamp((tension - rules.red) / (1 - rules.red));
        const shake = this.moves && !frame.lite && phase === 'fighting' ? (0.4 * FishingScene.clamp((tension - 0.5) / 0.3) + 2.2 * over) * Math.sin(now / 13) : 0;
        const midX = (tip.x + end.x) / 2 - ((end.y - tip.y) / (length || 1)) * shake;
        const midY = (tip.y + end.y) / 2 + ((end.x - tip.x) / (length || 1)) * shake + end.sag * Math.min(length * 0.22, geo.depth * 0.3);
        const hot = tension > rules.red ? 'loss' : tension > rules.red - 0.14 ? 'warn' : null;
        const stroke = (ink, top, bottom) => {
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, top, geo.width, bottom - top);
            ctx.clip();
            ctx.beginPath();
            ctx.moveTo(tip.x, tip.y);
            ctx.quadraticCurveTo(midX, midY, end.x, end.y);
            ctx.strokeStyle = ink;
            ctx.stroke();
            ctx.restore();
        };
        ctx.lineCap = 'round';
        ctx.lineWidth = hot === 'loss' ? 1.9 : 1.4;
        stroke(hot ? this._ink(hot, 1) : this._ink('air', 0.85), 0, geo.surface);
        stroke(hot ? this._ink(hot, 0.95) : this._ink('wet', 0.7), geo.surface, geo.height);

        // Леска от поплавка вниз к приманке
        if (end.float && (phase === 'waiting' || phase === 'bite')) {
            const place = this._floatPlace(frame.spot);
            ctx.lineWidth = 1;
            ctx.strokeStyle = this._ink('wet', 0.35);
            ctx.beginPath();
            ctx.moveTo(end.x, Math.max(end.y, geo.surface) + 4);
            ctx.lineTo(place.x, place.depth - 3);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(place.x, place.depth, 2.2, 0, Math.PI * 2);
            ctx.fillStyle = this._ink('wet', 0.7);
            ctx.fill();
        }

        // Обрыв: верхний конец лески хлещет назад к удилищу
        const whip = this.fx.find(fx => fx.kind === 'snap');
        if (whip) {
            const share = FishingScene.clamp((now - whip.at) / whip.ms);
            const back = 1 - FishingScene.ease(share);
            ctx.lineWidth = 1.4;
            ctx.strokeStyle = this._ink('loss', 1 - share);
            ctx.beginPath();
            ctx.moveTo(end.x, end.y);
            ctx.quadraticCurveTo(
                FishingScene.mix(end.x, whip.x, back * 0.5) + 18 * Math.sin(share * 9) * back,
                FishingScene.mix(end.y, whip.y, back * 0.5) - 24 * back,
                FishingScene.mix(end.x, whip.x, back * 0.7),
                FishingScene.mix(end.y, whip.y, back * 0.7),
            );
            ctx.stroke();
        }
    }

    /** Удилище: от руки за левым краем к кончику, гнётся дугой, к кончику тоньше. */
    _drawRod(ctx, tip) {
        const { geo } = this;
        const { hand } = geo;
        // Комель держит направление покоя, гнётся верхняя треть
        const kneeX = FishingScene.mix(hand.x, geo.tip.x, 0.62);
        const kneeY = FishingScene.mix(hand.y, geo.tip.y, 0.62);
        const steps = 10;
        // Верхняя кромка идёт в путь сразу, нижняя после неё и в обратном порядке: её точки ждут в запасе, одном на все кадры
        const lower = this.rodEdge ?? (this.rodEdge = new Float64Array((steps + 1) * 2));
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
            const share = i / steps;
            const rest = 1 - share;
            const x = rest * rest * hand.x + 2 * rest * share * kneeX + share * share * tip.x;
            const y = rest * rest * hand.y + 2 * rest * share * kneeY + share * share * tip.y;
            const dx = 2 * rest * (kneeX - hand.x) + 2 * share * (tip.x - kneeX);
            const dy = 2 * rest * (kneeY - hand.y) + 2 * share * (tip.y - kneeY);
            const norm = Math.hypot(dx, dy) || 1;
            const half = FishingScene.mix(2.6, 0.7, share);
            if (i) ctx.lineTo(x - (dy / norm) * half, y + (dx / norm) * half);
            else ctx.moveTo(x - (dy / norm) * half, y + (dx / norm) * half);
            lower[i * 2] = x + (dy / norm) * half;
            lower[i * 2 + 1] = y - (dx / norm) * half;
        }
        for (let i = steps; i >= 0; i--) ctx.lineTo(lower[i * 2], lower[i * 2 + 1]);
        ctx.closePath();
        ctx.fillStyle = this._ink('rod', 1);
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, 1.6, 0, Math.PI * 2);
        ctx.fillStyle = this._ink('loss', 1);
        ctx.fill();
    }

    /** Поплавок: красный верх, белый низ. Под водой гаснет. */
    _drawFloat(ctx, end) {
        const alpha = 1 - 0.65 * end.under;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.ellipse(end.x, end.y - 1, 3.6, 5.6, 0, 0, Math.PI * 2);
        ctx.fillStyle = this._ink('text', 1);
        ctx.fill();
        ctx.save();
        ctx.beginPath();
        ctx.rect(end.x - 5, end.y - 8, 10, 7);
        ctx.clip();
        ctx.beginPath();
        ctx.ellipse(end.x, end.y - 1, 3.6, 5.6, 0, 0, Math.PI * 2);
        ctx.fillStyle = this._ink('loss', 1);
        ctx.fill();
        ctx.restore();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = this._ink('air', 0.9);
        ctx.beginPath();
        ctx.moveTo(end.x, end.y - 6.6);
        ctx.lineTo(end.x, end.y - 11);
        ctx.stroke();
        ctx.globalAlpha = 1;
    }

    /** Круг на воде: плоский овал расходится от места x и гаснет. */
    _drawRing(ctx, fx, share) {
        const { geo } = this;
        const reach = (8 + 26 * FishingScene.ease(share)) * (0.6 + 0.4 * fx.force);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = this._ink('wet', 0.7 * (1 - share));
        ctx.beginPath();
        ctx.ellipse(fx.x, geo.surface + 1, reach, reach * 0.2, 0, 0, Math.PI * 2);
        ctx.stroke();
    }

    /** Знак перед рывком: круг в воде расходится от улова. */
    _drawTell(ctx, end, share) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = this._ink('wet', 0.8 * (1 - share));
        ctx.beginPath();
        ctx.arc(end.x, end.y, 10 + 22 * FishingScene.ease(share), 0, Math.PI * 2);
        ctx.stroke();
    }

    /** Клюёт: знак над местом, где нырнул поплавок. Одинаковый для любого улова. */
    _drawBite(ctx, end, now) {
        const { geo } = this;
        const beat = this.moves ? 1 + 0.12 * Math.sin(now / 60) : 1;
        const y = geo.surface - 18;
        ctx.beginPath();
        ctx.arc(end.x, y, 9 * beat, 0, Math.PI * 2);
        ctx.fillStyle = this._ink('warn', 1);
        ctx.fill();
        ctx.fillStyle = this._ink('air', 1);
        ctx.fillRect(end.x - 1.25, y - 5, 2.5, 6);
        ctx.fillRect(end.x - 1.25, y + 2.5, 2.5, 2.5);
    }
}
