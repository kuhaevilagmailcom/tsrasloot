// =============================================
//  Резина шара: рисунок и то, как он меняется с множителем.
//  Предмет той же семьи, что assets/icons/balloon.svg, рецепт тот же: заливка с мягким центром,
//  серп тени с жёстким краем, бледная кромка, контур. На 1× это густая мягкая груша,
//  на 11× тугой шар из тонкой резины на просвет, с тёмной пяткой на макушке и складками у горла.
//
//  Холст 300×352: макушка на y=6, горло на y=352. Шар растёт только через transform от горла,
//  а всё остальное рисуется один раз за шаг: разница на шаге меньше пикселя и процента цвета,
//  анимировать её не нужно. Рисунок лежит готовой картинкой: движение и рост её не перерисовывают,
//  а шаг это один проход по холсту, а не пересборка десятков узлов и растр всего поля.
// =============================================

const BALLOON_RUBBER = {
    width: 300,
    height: 352,

    // Пары с одинаковой записью: мягкая форма на 1× и тугая на 11×, между ними считает morph
    shapes: {
        body: [
            'M150 6C228 6 282 68 282 150C282 218 238 280 186 324C174 334 167 344 165 352L135 352C133 344 126 334 114 324C62 280 18 218 18 150C18 68 72 6 150 6Z',
            'M150 6C240 6 294 72 294 158C294 238 230 312 170 340C163 343 159 347 158 352L142 352C141 347 137 343 130 340C70 312 6 238 6 158C6 72 60 6 150 6Z',
        ],
        rim: [
            'M270 184C265 234 244 276 202 313C248 280 281 234 286 184C287 171 272 171 270 184Z',
            'M283 176C277 238 238 292 188 330C240 298 287 240 291 176C292 164 284 164 283 176Z',
        ],
        arc: [
            'M52 169C48 102 85 56 135 40C146 37 151 46 142 51C101 72 72 110 66 169C65 179 53 179 52 169Z',
            'M30 152C32 90 72 44 128 26C136 24 138 28 132 31C88 52 50 96 40 154C38 165 30 164 30 152Z',
        ],
        spot: [
            'M58 190C62 190 65 196 64 203C63 210 60 213 56 212C52 211 51 205 52 199C53 193 55 190 58 190Z',
            'M33 176C36 176 38 186 38 196C38 206 36 212 33 210C30 208 29 199 29 191C30 183 31 176 33 176Z',
        ],
    },

    // Ширина шара на холсте: на 1× и на 11×
    bodyWidth: [264, 288],

    // Серпы тени: всё вне пятна света, под маской силуэта
    sickleThick: 'M-60 -60H360V420H-60ZM133.3 -10.7C225.9 -10.7 283.3 54.2 283.3 148.6C283.3 235.6 218.5 300.5 133.3 300.5C48.1 300.5 -16.7 235.6 -16.7 148.6C-16.7 54.2 40.7 -10.7 133.3 -10.7Z',
    sickleTaut: 'M-60 -60H360V420H-60ZM130 -24C232 -24 296 52 296 154C296 252 226 326 130 326C34 326 -36 252 -36 154C-36 52 28 -24 130 -24Z',

    // Складки у горла тугого шара: клинья разной длины
    folds: 'M146.2 348Q135.4 349.4 122.6 335.8Q137.2 345.4 149.2 348ZM146.6 348Q131.4 338.7 115.8 317.2Q134.4 335.4 149.6 348ZM147.3 348Q138.6 335.6 131 315.1Q142.4 333.4 150.3 348ZM147.9 348Q141.8 323.5 137.9 295.4Q146.1 322.5 150.9 348ZM148.7 348Q149.2 328.3 152.8 308.1Q153.6 328.6 151.7 348ZM149.4 348Q157.5 323 169.2 295.4Q161.6 324.5 152.4 348ZM150 348Q160.6 334.6 174.6 316.5Q164 337.3 153 348ZM150.6 348Q167.8 338.3 188.1 322.3Q170.3 341.9 153.6 348ZM150.8 348Q162.4 346.8 176.3 338.4Q163.9 350.9 153.8 348Z',

    // Блик справа, его форма не меняется. glossBox: где на холсте лежит весь блик на любом множителе, картинка блика только такого размера
    glint: 'M208 38C226 48 240 62 248 78C250 83 247 84 244 80C234 64 222 52 206 42C202 39 204 36 208 38Z',
    glossBox: { x: 26, y: 22, width: 227, height: 194 },

    // Опорные точки на 1×, 6× и 11×: цвет резины, контур сверху и снизу, толщина контура на холсте (половину срезает маска)
    tones: {
        rubber: [[58, 147, 232], [90, 179, 246], [150, 214, 254]],
        lineTop: [[0, 17, 71], [11, 58, 166], [73, 164, 247]],
        lineLow: [[0, 17, 71], [0, 32, 127], [10, 72, 188]],
    },
    lineWidth: [13, 7, 3.4],

    // Наклон мягкого шара в градусах: тугой выпрямляется
    lean: 7,

    // Краски: круг [cx, cy, r] или отрезок [x1, y1, x2, y2] на холсте и остановки [доля, цвет, непрозрачность]
    paints: {
        fillThick: [[85, 99, 298], [0, '212, 240, 255'], [0.15, '148, 208, 245'], [0.42, '58, 147, 232'], [0.72, '15, 95, 187'], [1, '0, 48, 127']],
        neckThick: [[150, 352, 126], [0, '0, 12, 82', 0.92], [0.46, '0, 26, 102', 0.5], [1, '0, 42, 128', 0]],
        sickleThick: [[219, 358, 98, 62], [0.05, '0, 10, 56', 0.72], [0.42, '0, 16, 72', 0.42], [0.8, '0, 16, 72', 0]],
        rimThick: [[280, 184, 184, 319], [0, '159, 226, 255', 0], [0.36, '166, 228, 255', 0.7], [1, '92, 182, 245', 0]],
        edge: [[24, 15, 219, 312], [0, '230, 242, 255'], [0.52, '207, 227, 255', 0.5], [1, '159, 198, 255', 0]],
        fillTaut: [[92, 104, 290], [0, '230, 247, 255'], [0.13, '174, 226, 252'], [0.38, '90, 179, 246'], [0.7, '28, 122, 226'], [1, '10, 77, 180']],
        neckTaut: [[150, 356, 104], [0, '0, 26, 120', 0.95], [0.45, '10, 58, 160', 0.5], [1, '15, 85, 192', 0]],
        sickleTaut: [[240, 340, 120, 90], [0.05, '0, 23, 122', 0.5], [0.42, '0, 37, 138', 0.22], [0.8, '0, 37, 138', 0]],
        fillThin: [[110, 112, 296], [0, '230, 247, 255'], [0.16, '200, 236, 255'], [0.38, '150, 214, 254'], [0.6, '92, 181, 249'], [0.8, '47, 143, 242'], [1, '23, 102, 224']],
        coreThin: [[116, 128, 226], [0.58, '31, 114, 230', 0], [0.82, '27, 106, 224', 0.5], [1, '27, 106, 224', 0.12]],
        bounceThin: [[126, 138, 222], [0.72, '205, 238, 255', 0], [0.88, '205, 238, 255', 0.34], [1, '220, 244, 255', 0.62]],
        litThin: [[30, 40, 150, 170], [0, '255, 255, 255', 0.85], [1, '255, 255, 255', 0]],
        neckThin: [[150, 356, 58], [0, '0, 40, 140'], [0.42, '10, 76, 192', 0.72], [1, '42, 134, 234', 0]],
        crownThin: [[150, 4, 34], [0, '10, 76, 192', 0.95], [0.45, '31, 116, 224', 0.42], [1, '74, 163, 238', 0]],
        rimThin: [[292, 168, 168, 340], [0, '255, 255, 255', 0], [0.42, '255, 255, 255', 0.9], [1, '200, 236, 255', 0]],
        foldsTone: [[150, 350, 60], [0, '6, 64, 176', 0.74], [0.55, '15, 90, 208', 0.3], [1, '31, 114, 230', 0]],
        arcTone: [[131, 37, 52, 176], [0, '255, 255, 255'], [0.5, '255, 255, 255', 0.72], [1, '255, 255, 255', 0.1]],
    },
};

class BalloonRubber {
    /** @param {HTMLCanvasElement} art - резина, @param {HTMLCanvasElement} gloss - блик, у него своё движение */
    constructor(art, gloss) {
        this.art = art;
        this.gloss = gloss;
        this.look = null;
        this.key = '';
        this.size = 1;
        this.lean = 0;
        art.addEventListener('contextrestored', () => this._paint());
        gloss.addEventListener('contextrestored', () => this._paint());
    }

    /** Доля от 0 до 1 между двумя значениями множителя, с плавными концами. */
    static _share(progress, from, to) {
        const x = Math.min(1, Math.max(0, (progress - from) / (to - from)));
        return x * x * (3 - 2 * x);
    }

    /** Форма от 0 до 1: шар круглеет быстрее, чем растёт. */
    static round(progress) {
        return progress ** 0.8;
    }

    /** Шаг между двумя записями одной формы: меняются только числа. */
    static morph([soft, taut], k) {
        const target = taut.match(/-?\d+(\.\d+)?/g);
        let index = 0;
        return soft.replace(/-?\d+(\.\d+)?/g, (value) => {
            const from = Number(value);
            return String(Math.round((from + (Number(target[index++]) - from) * k) * 10) / 10);
        });
    }

    /** Силуэт на холсте для этой доли пути от 1× до 11×. */
    static path(progress) {
        return BalloonRubber.morph(BALLOON_RUBBER.shapes.body, BalloonRubber.round(progress));
    }

    /** Наклон в градусах. */
    static lean(progress) {
        return BALLOON_RUBBER.lean * (1 - BalloonRubber._share(progress, 0, 0.8));
    }

    /** Ширина шара в долях холста. */
    static bodyWidth(progress) {
        const [soft, taut] = BALLOON_RUBBER.bodyWidth;
        return (soft + (taut - soft) * BalloonRubber.round(progress)) / BALLOON_RUBBER.width;
    }

    /** Цвет по трём опорным точкам. */
    static _tone(list, progress) {
        const at = progress < 0.5 ? 0 : 1;
        const part = progress * 2 - at;
        return `rgb(${list[at].map((value, i) => Math.round(value + (list[at + 1][i] - value) * part)).join(', ')})`;
    }

    /** Цвет резины на этой доле пути. */
    static rubberAt(progress) {
        return BalloonRubber._tone(BALLOON_RUBBER.tones.rubber, progress);
    }

    /** Вид резины на этой доле пути: формы, доли слоёв и контур. */
    static lookAt(progress) {
        const share = (from, to) => BalloonRubber._share(progress, from, to);
        const round = BalloonRubber.round(progress);
        const thin = share(0.42, 1);
        const at = progress < 0.5 ? 0 : 1;
        const part = progress * 2 - at;
        const number = (list) => list[at] + (list[at + 1] - list[at]) * part;
        const tone = list => BalloonRubber._tone(list, progress);
        const { shapes, tones, lineWidth, bodyWidth } = BALLOON_RUBBER;
        const shape = (pair) => new Path2D(BalloonRubber.morph(pair, round));
        return {
            body: shape(shapes.body),
            rim: shape(shapes.rim),
            arc: shape(shapes.arc),
            spot: shape(shapes.spot),
            rubber: tone(tones.rubber),
            lineTop: tone(tones.lineTop),
            lineLow: tone(tones.lineLow),
            lineWidth: number(lineWidth),
            taut: share(0.02, 0.5),
            thin,
            folds: share(0.25, 0.85),
            fit: (bodyWidth[0] + (bodyWidth[1] - bodyWidth[0]) * round) / bodyWidth[1],
            spotAlpha: 0.62 + 0.23 * thin,
            glintAlpha: share(0.4, 0.9) * 0.4,
        };
    }

    /**
     * Рисунок на этой доле пути. els.shadow берёт цвет резины. unit: сколько пикселей экрана на единицу холста при полном размере шара.
     * Рисунок считается под размер шара на этом шаге, поэтому он стоит почти пиксель в пиксель. coarse для слабых устройств: резина меняется
     * раз в пять шагов, остальные шаги обходятся без рисования.
     */
    render(els, exact, coarse, unit) {
        const progress = coarse ? Math.round(exact * 20) / 20 : exact;
        const size = unit * (BALLOON_MIN_SCALE + (1 - BALLOON_MIN_SCALE) * progress);
        const key = `${progress}|${size}`;
        if (key === this.key) return;
        this.key = key;
        this.size = size;
        this.look = BalloonRubber.lookAt(progress);
        this.lean = BalloonRubber.lean(progress);

        els.shadow.style.setProperty('--stretch', (progress ** 0.75).toFixed(3));
        els.shadow.style.setProperty('--rubber', this.look.rubber);
        this._paint();
    }

    _paint() {
        if (!this.look) return;
        const { art, gloss, look, size } = this;
        const { width, height, glossBox } = BALLOON_RUBBER;
        // Холст растёт ступенями: новая видеопамять и пересчёт раскладки не на каждом шаге, а лишние меньше 8 пикселей глаз не видит
        const snap = (pixels) => Math.ceil(pixels / 8) * 8;
        const artCtx = BalloonRubber._fit(art, snap(width * size), snap(height * size));
        artCtx.setTransform(art.width / width, 0, 0, art.height / height, 0, 0);
        BalloonRubber.paintBody(artCtx, look);

        const glossCtx = BalloonRubber._fit(gloss, snap(glossBox.width * size), snap(glossBox.height * size));
        const unitX = gloss.width / glossBox.width;
        const unitY = gloss.height / glossBox.height;
        glossCtx.setTransform(unitX, 0, 0, unitY, -glossBox.x * unitX, -glossBox.y * unitY);
        BalloonRubber.paintGloss(glossCtx, look);
    }

    /** Холст нужного размера и чистый. */
    static _fit(canvas, width, height) {
        const ctx = canvas.getContext('2d');
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        } else {
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, width, height);
        }
        return ctx;
    }

    static _kit() {
        if (BalloonRubber.kit) return BalloonRubber.kit;
        // Краски и формы не привязаны к холсту, общие на все рисунки
        const maker = document.createElement('canvas').getContext('2d');
        const paints = {};
        Object.entries(BALLOON_RUBBER.paints).forEach(([name, [at, ...stops]]) => {
            const paint = at.length === 3
                ? maker.createRadialGradient(at[0], at[1], 0, at[0], at[1], at[2])
                : maker.createLinearGradient(at[0], at[1], at[2], at[3]);
            stops.forEach(([offset, rgb, alpha = 1]) => paint.addColorStop(offset, `rgba(${rgb}, ${alpha})`));
            paints[name] = paint;
        });
        BalloonRubber.kit = {
            maker,
            paints,
            sickleThick: new Path2D(BALLOON_RUBBER.sickleThick),
            sickleTaut: new Path2D(BALLOON_RUBBER.sickleTaut),
            folds: new Path2D(BALLOON_RUBBER.folds),
            glint: new Path2D(BALLOON_RUBBER.glint),
            layer: document.createElement('canvas'),
        };
        return BalloonRubber.kit;
    }

    /**
     * Резина на холст, координаты 300×352 уже в ctx. Снизу вверх: густая, натянутая и тонкая на просвет, складки у горла, контур, всё под маской силуэта.
     * Натянутая и тонкая идут целым слоем со своей долей. Слой полной доли закрывает всё, что под ним, поэтому нижние слои тогда не рисуются.
     */
    static paintBody(ctx, look) {
        const { body, taut, thin, folds, lineTop, lineLow, lineWidth } = look;
        const kit = BalloonRubber._kit();
        const { paints } = kit;

        ctx.save();
        ctx.miterLimit = 4;
        ctx.clip(body);
        if (taut < 1 && thin < 1) BalloonRubber._thick(ctx, look, kit);
        if (thin < 1) BalloonRubber._layer(ctx, taut, c => BalloonRubber._taut(c, look, kit));
        BalloonRubber._layer(ctx, thin, c => BalloonRubber._thin(c, look, kit));

        if (folds > 0) {
            ctx.globalAlpha = folds;
            ctx.fillStyle = paints.foldsTone;
            ctx.fill(kit.folds);
            ctx.globalAlpha = 1;
        }

        const line = kit.maker.createLinearGradient(60, 30, 240, 330);
        line.addColorStop(0, lineTop);
        line.addColorStop(0.6, lineLow);
        ctx.strokeStyle = line;
        ctx.lineWidth = lineWidth;
        ctx.stroke(body);
        ctx.restore();
    }

    /** Блик на холст, координаты те же. */
    static paintGloss(ctx, look) {
        const kit = BalloonRubber._kit();
        ctx.fillStyle = kit.paints.arcTone;
        ctx.fill(look.arc);
        ctx.fillStyle = '#fff';
        ctx.globalAlpha = look.spotAlpha;
        ctx.fill(look.spot);
        if (look.glintAlpha > 0) {
            ctx.globalAlpha = look.glintAlpha;
            ctx.fill(kit.glint);
        }
        ctx.globalAlpha = 1;
    }

    /** Слой со своей долей: сначала целиком на отдельный холст. Полной доле отдельный холст не нужен. */
    static _layer(ctx, share, draw) {
        if (share <= 0) return;
        if (share >= 1) {
            draw(ctx);
            return;
        }
        const { layer } = BalloonRubber._kit();
        const { width, height } = ctx.canvas;
        const layerCtx = BalloonRubber._fit(layer, width, height);
        layerCtx.setTransform(ctx.getTransform());
        layerCtx.miterLimit = 4;
        draw(layerCtx);
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = share;
        ctx.drawImage(layer, 0, 0);
        ctx.restore();
    }

    static _fill(ctx, shape, paint) {
        ctx.fillStyle = paint;
        ctx.fill(shape);
    }

    static _edge(ctx, look, paint, width, alpha) {
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = paint;
        ctx.lineWidth = width;
        ctx.stroke(look.body);
        ctx.globalAlpha = 1;
    }

    /** Серп тени садится по ширине шара: мягкий уже тугого. */
    static _sickle(ctx, shape, paint, fit) {
        ctx.save();
        ctx.translate(150, 0);
        ctx.scale(fit, 1);
        ctx.translate(-150, 0);
        ctx.fillStyle = paint;
        ctx.fill(shape, 'evenodd');
        ctx.restore();
    }

    static _thick(ctx, look, { paints, sickleThick }) {
        BalloonRubber._fill(ctx, look.body, paints.fillThick);
        BalloonRubber._fill(ctx, look.body, paints.neckThick);
        BalloonRubber._sickle(ctx, sickleThick, paints.sickleThick, look.fit);
        BalloonRubber._fill(ctx, look.rim, paints.rimThick);
        BalloonRubber._edge(ctx, look, paints.edge, 24, 0.32);
    }

    static _taut(ctx, look, { paints, sickleTaut }) {
        BalloonRubber._fill(ctx, look.body, paints.fillTaut);
        BalloonRubber._fill(ctx, look.body, paints.neckTaut);
        BalloonRubber._sickle(ctx, sickleTaut, paints.sickleTaut, look.fit);
        BalloonRubber._fill(ctx, look.rim, paints.rimThick);
        BalloonRubber._edge(ctx, look, paints.edge, 20, 0.26);
    }

    static _thin(ctx, look, { paints }) {
        BalloonRubber._fill(ctx, look.body, paints.fillThin);
        BalloonRubber._fill(ctx, look.body, paints.coreThin);
        BalloonRubber._fill(ctx, look.body, paints.bounceThin);
        BalloonRubber._fill(ctx, look.body, paints.neckThin);
        BalloonRubber._fill(ctx, look.body, paints.crownThin);
        BalloonRubber._fill(ctx, look.rim, paints.rimThin);
        BalloonRubber._edge(ctx, look, paints.litThin, 9, 0.55);
    }

    /**
     * Готовая картинка для разрыва и стаи: их много, они живут недолго и каждая нужна сразу. Маленький холст браузер рисовал бы процессором,
     * а вытягивал бы рисунок шара из видеопамяти, поэтому всё идёт через один холст в памяти видеокарты и отдаётся элементу без копии.
     * @param {(ctx: CanvasRenderingContext2D) => void} draw
     * @param {HTMLCanvasElement} [canvas] - уже созданный элемент
     */
    static stamp(width, height, draw, canvas = document.createElement('canvas')) {
        canvas.width = width;
        canvas.height = height;
        if (typeof OffscreenCanvas !== 'function') {
            draw(canvas.getContext('2d'));
            return canvas;
        }
        if (!BalloonRubber.press) BalloonRubber.press = new OffscreenCanvas(width, height);
        const { press } = BalloonRubber;
        press.width = width;
        press.height = height;
        draw(press.getContext('2d'));
        canvas.getContext('bitmaprenderer').transferFromImageBitmap(press.transferToImageBitmap());
        return canvas;
    }

    /** Картинка больше не нужна: память на видеокарте освобождается сразу. */
    static free(canvas) {
        canvas.getContext('bitmaprenderer')?.transferFromImageBitmap(null);
    }

    /** Краски узла: лежат вне #balloon-tether, чтобы нить можно было спрятать, а клоны узла не теряли заливку. */
    static defs() {
        return `
            <svg class="balloon-defs" aria-hidden="true">
                <defs>
                    <linearGradient id="balloon-knot-tone" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#60ace3" /><stop offset="0.5" stop-color="#1f6fd0" /><stop offset="1" stop-color="#00307f" /></linearGradient>
                    <linearGradient id="balloon-ring-tone" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#60ace3" /><stop offset="1" stop-color="#00307f" /></linearGradient>
                </defs>
            </svg>
        `;
    }

    /** Рисунок резины. Блик отдельным слоем. */
    static art() {
        return '<canvas class="balloon-art"></canvas><canvas class="balloon-gloss"></canvas>';
    }

    /** Узел: рюмочка с закатанным краем и колечко завязки, резина тут не растягивается. */
    static knot() {
        return `
            <svg viewBox="0 0 32 30" width="32" height="30">
                <path d="M11.5 5C11 11 8 17 4 22.5H28C24 17 21 11 20.5 5Z" fill="url(#balloon-knot-tone)" stroke="#001147" stroke-width="2" stroke-linejoin="round" />
                <path d="M14 7.5C13.6 12 12.6 17 11 21.5M18 7.5C18.4 12 19.4 17 21 21.5" fill="none" stroke="#001147" stroke-opacity="0.38" stroke-width="1.1" stroke-linecap="round" />
                <rect x="2.5" y="21" width="27" height="6.5" rx="3.25" fill="url(#balloon-knot-tone)" stroke="#001147" stroke-width="1.8" />
                <path d="M6 23.4H17" fill="none" stroke="#bfe6ff" stroke-opacity="0.75" stroke-width="1.3" stroke-linecap="round" />
                <rect x="9" y="1" width="14" height="6.4" rx="3.2" fill="url(#balloon-ring-tone)" stroke="#001147" stroke-width="1.8" />
            </svg>
        `;
    }
}
