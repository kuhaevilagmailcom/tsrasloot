// =============================================
//  Хлопок шара. Ответ сервера это момент 0: резина перетягивается и белеет, рвётся
//  от случайной точки, куски самого шара стягиваются и разлетаются, клочья падают
//  на стол, нить с узлом и рваным горлом обвисает. Чем выше множитель, тем дольше шар
//  держится перед разрывом и тем сильнее удар.
//
//  Всё собирается заранее и идёт по часам анимаций: ни стройка, ни итог на панели
//  не лягут на кадр разрыва. Новая партия убирает всё вместе с #balloon-debris.
//
//  Заранее значит пока главный поток свободен, см. _preparePop: узлы вне документа, картинки клочьев, разобранные кадры. На ответ сервера
//  остаются точные значения шага, куски из готового рисунка и запуск. Не успели: та же сборка доходит до конца прямо там.
// =============================================

// Сила от 0 до 1 растёт по логарифму множителя: 2× уже заметно сильнее первого шага, большинство партий кончается до 3×, упор на 10×
const BALLOON_POP_FULL = 10;
// От ответа сервера: итог встаёт на панель, когда самое громкое уже прошло; всё, что летело, уже легло на стол или погасло
const BALLOON_POP_RESULT = 380;
const BALLOON_POP_SETTLE = 1300;

// Срыв с места: резкий старт и торможение воздухом. Падение: разгон вниз
const BALLOON_POP_SNAP = 'cubic-bezier(0.08, 0.8, 0.22, 1)';
const BALLOON_POP_DROP = 'cubic-bezier(0.4, 0, 0.9, 0.6)';

// Рваная резина стянулась и свернулась: края мягкие, основа, тень на изнанке и блик. Холст 40×28, у каждого клочка своя форма
const BALLOON_POP_SCRAPS = [
    { body: 'M6 20C3 14 6 7 13 4.5C20 2 29 3 34 8C36.5 10.5 36 14 33 14.5C30 15 28.5 12.5 25 11.5C20.5 10.2 16 12 14.5 16.5C13.5 19.5 12.5 23 9.5 23.5C8 23.7 6.8 22 6 20Z', shade: 'M14.5 16.5C16 12 20.5 10.2 25 11.5C28.5 12.5 30 15 33 14.5C31 17 27 16.5 24 15.5C21 14.6 18 15.6 16.6 18.6C15.4 21.2 13 24.5 9.5 23.5C12.5 23 13.5 19.5 14.5 16.5Z', glint: 'M9 15C10.5 10.5 15 7.5 21 7' },
    { body: 'M5 12C7 6 14 3 21 4C28 5 35 8 36 13C36.8 17 33 19.5 29.5 18C27.5 17.2 26.5 15.5 24.5 15.8C22 16.2 22.5 20 20 22.5C17.5 25 13 24.5 11 21.5C9.5 19.2 10.5 17 8.5 16.5C6.5 16 4.3 15 5 12Z', shade: 'M8.5 16.5C10.5 17 9.5 19.2 11 21.5C13 24.5 17.5 25 20 22.5C22.5 20 22 16.2 24.5 15.8C26.5 15.5 27.5 17.2 29.5 18C33 19.5 36.8 17 36 13C33 15 30 13.5 26 12.5C20 11 12 12 8.5 16.5Z', glint: 'M10.5 9.5C14.5 7 20 6.5 25 7.8' },
    { body: 'M3 17C8 11 15 9 22 10C27 10.7 31 9 35 6C37 4.6 38.5 6.5 37.5 8.5C35 13.5 29 16.5 22.5 16C16.5 15.5 11.5 17 7.5 20.5C5.5 22.2 1.5 19 3 17Z', shade: 'M7.5 20.5C11.5 17 16.5 15.5 22.5 16C29 16.5 35 13.5 37.5 8.5C37.5 13 31 19 23 19C17 19 12.5 20 9.5 22C8.5 22.5 7.8 21.5 7.5 20.5Z', glint: 'M8 15.5C12 12.8 17 11.8 22 12.4' },
    { body: 'M10 7C15 3 24 3 29 7C33 10 33.5 16 30 19.5C27 22.5 23 20.5 20 22C16.5 23.8 11.5 23 9 19.5C6.5 16 6.5 10 10 7Z', shade: 'M9 19.5C11.5 23 16.5 23.8 20 22C23 20.5 27 22.5 30 19.5C31.5 18 32.3 16 32.4 14C29 17 25.5 15.5 21.5 16.5C17 17.6 12 17.5 8 15.2C8 16.7 8.3 18.4 9 19.5Z', glint: 'M13 9C16 7 20.5 6.6 24 7.6' },
    { body: 'M4 19C5 11 12 5 20 5C28 5 35 11 36 19C36.3 21.5 33 22.5 32 20C30.5 15 26 11.5 20 11.5C14 11.5 9.5 15 8 20C7 22.5 3.7 21.5 4 19Z', shade: 'M8 20C9.5 15 14 11.5 20 11.5C26 11.5 30.5 15 32 20C32.7 21.7 34.5 21.7 35.6 20.9C34 22.8 31.5 23 30 20.6C28.3 17 25 14.6 20 14.6C15 14.6 11.7 17 10 20.6C8.5 23 6 22.8 4.4 20.9C5.5 21.7 7.3 21.7 8 20Z', glint: 'M10 11C13 8.4 16.5 7.4 20.5 7.4' },
    { body: 'M4 12C8 7 16 5 24 6C30 6.8 35 10 36 13C36.5 15 34.5 16 33 15.5C30 14.5 28 16.5 24 17.5C19 18.8 14 21.5 9.5 20.5C5.5 19.5 1.5 15.5 4 12Z', shade: 'M9.5 20.5C14 21.5 19 18.8 24 17.5C28 16.5 30 14.5 33 15.5C34.5 16 36.5 15 36 13C36.8 16.5 33 19 28.5 20C22 21.5 14.5 24.5 9.5 20.5Z', glint: 'M9 11.5C13 9 18 8 23.5 8.5' },
];

// Нить на столе: холст 112×40, правый край на ставке, левый у узла. BALLOON_POP_ROPE_END: узел от ставки в px
const BALLOON_POP_ROPE = 'M112 20C110 10 102 5 92 7S74 13 62 10S38 3 26 7S12 11 4 8';
const BALLOON_POP_ROPE_END = { x: 108, y: 12 };

// Те же цвета, что --latex-shade и --latex-deep в balloon.css
const BALLOON_POP_SCRAP_LINE = '#001147';
const BALLOON_POP_SCRAP_SHADE = '#0f5fbb';

const balloonPopMix = (from, to, power) => from + (to - from) * power;

let balloonPopScraps = null;

function balloonPopScrapShapes() {
    if (!balloonPopScraps) balloonPopScraps = BALLOON_POP_SCRAPS.map(({ body, shade, glint }) => ({ body: new Path2D(body), shade: new Path2D(shade), glint: new Path2D(glint) }));
    return balloonPopScraps;
}

class BalloonPop {
    /**
     * @param {BalloonGame} game
     * @param {number} multiplier - на каком множителе лопнет: сила хлопка
     * @param {string} tone - цвет резины на нём: клочья
     */
    constructor(game, multiplier, tone) {
        this.game = game;
        this.multiplier = multiplier;
        this.tone = tone;
        this.geometry = game._geometry;
        this.born = game.pumps;
        this.power = Math.min(1, Math.log(Math.max(1, multiplier)) / Math.log(BALLOON_POP_FULL));
        this.hold = Math.round(this.mix(36, 90));
        this.strain = this.mix(1.035, 1.08);
        this.flying = [];
        this.effects = [];
        this.knocks = [];
        this.shards = [];
        this.scrapImages = [];
        this._steps = this._build();
    }

    mix(from, to) {
        return balloonPopMix(from, to, this.power);
    }

    /** Ещё один кусок сборки, не больше миллисекунды-двух. true: всё собрано. */
    step() {
        return this._steps.next().done;
    }

    /** Заготовка не пригодилась: картинки отдают память сразу, не дожидаясь сборки мусора. */
    dispose() {
        this.scrapImages.forEach(BalloonRubber.free);
        this.scrapImages = [];
    }

    /** Без движения: всё сразу на месте, ни разлёта, ни вспышки. */
    lay() {
        const { game } = this;
        const wreck = this._buildWreck();
        this._fitWreck(wreck);
        game.elements.tether.style.visibility = 'hidden';
        game.elements.debris.append(wreck);
        this._scatterScraps();
        game.app.vibrate('heavy');
    }

    play() {
        const { game, hold, strain } = this;
        const { tether, body, debris } = game.elements;
        while (!this.step());
        this._fit();

        game._track(body.animate(
            [{ transform: 'none' }, { transform: `scale(${strain.toFixed(3)})` }],
            { duration: hold, easing: 'ease-in', fill: 'forwards' },
        ));
        game._track(tether.animate({ opacity: [1, 0] }, { duration: 1, delay: hold, fill: 'forwards' }));

        debris.append(this.light, this.wreck, this.scraps, this.burst);
        this.effects.forEach(effect => this._start(effect));
        this.knocks.forEach(effect => balloonOnce(this._start(effect)));

        game._later(() => game.app.vibrate('heavy'), hold);
        if (this.power > 0.3) game._later(() => game.app.vibrate('rigid'), hold + 70);
        if (this.power > 0.7) game._later(() => game.app.vibrate('heavy'), hold + 150);

        game._later(() => {
            tether.style.visibility = 'hidden';
            this.light.remove();
            this.burst.remove();
            this.flying.forEach(scrap => scrap.remove());
        }, BALLOON_POP_SETTLE);
    }

    /** Всё, что можно сделать, пока шар цел. */
    *_build() {
        const { hold, strain } = this;
        yield* this._buildBurst(hold, strain);
        this.light = this._buildLight(hold);
        this.wreck = this._dropWreck(hold);
        yield;
        yield* this._flingScraps(hold);
        this._knockField(hold);
    }

    /** То, что зависит от точного шага: заготовку могли собрать на пару шагов раньше. Шар уже стоит на последнем множителе, куски режутся из него. */
    _fit() {
        const { game, burst } = this;
        burst.style.setProperty('--s', game._scale.toFixed(4));
        burst.style.setProperty('--lean', `${game._rubber.lean.toFixed(2)}deg`);
        burst.querySelector('.balloon-burst-flash path').setAttribute('d', game._bodyPath());
        this._fitLight(this.light);
        this._fitWreck(this.wreck);
        this.shards.forEach(shard => this._cutSkin(shard));
    }

    /** Всё движение хлопка кончается в один момент: у десятков блёсток своя длительность, и без этого главный поток занят всю секунду, см. balloonStretch. */
    _effect(element, frames, { duration, delay = 0, fill = 'none' }) {
        const total = Math.max(duration, BALLOON_POP_SETTLE - delay);
        return new KeyframeEffect(element, balloonStretch(frames, duration, total), { duration: total, delay, fill });
    }

    /** Кадры разобраны сейчас, запуск потом и дешёвый: разбор это почти вся цена animate(). */
    _move(element, frames, timing) {
        this.effects.push(this._effect(element, frames, timing));
    }

    _start(effect) {
        const animation = new Animation(effect, document.timeline);
        animation.play();
        return animation;
    }

    /** Появиться кадром разрыва: всё собрано заранее и до него не показывается. */
    _showAt(element, at) {
        this.effects.push(new KeyframeEffect(element, { opacity: [0, 1] }, { duration: 1, delay: at, fill: 'backwards' }));
        return element;
    }

    _fitLight(light) {
        const box = this.game._balloonBox();
        const { height, width } = this.game._geometry;
        light.style.setProperty('--pop-x', `${box.x.toFixed(1)}px`);
        light.style.setProperty('--pop-y', `${(height - box.y).toFixed(1)}px`);
        light.style.setProperty('--pop-r', `${(Math.max(box.rx, width * 0.4) * this.mix(1.5, 2.1)).toFixed(1)}px`);
    }

    /** Красный свет от места разрыва и снизу, как при падении в Краше. Гаснет сам, на поле после него только кромка. */
    _buildLight(at) {
        const { game } = this;
        const light = document.createElement('div');
        light.className = 'balloon-pop-light';
        const duration = this.mix(520, 1000);
        this._move(light, [
            { opacity: 0, easing: 'linear' },
            { opacity: this.mix(0.62, 1), offset: 28 / duration, easing: game._ease },
            { opacity: 0 },
        ], { duration, delay: at, fill: 'backwards' });
        return light;
    }

    /** Удар по полю: карточка отходит и успокаивается, на большом множителе дальше и дольше. Панель с кнопкой стоит на месте. */
    _knockField(at) {
        const { game } = this;
        const { field, stakeMark } = game.elements;
        const reach = this.mix(4, 13);
        const side = Math.random() < 0.5 ? -1 : 1;
        const push = this.mix(1.012, 1.03);
        const pose = (x, y, scale) => `translate(${(side * x * reach).toFixed(1)}px, ${(y * reach).toFixed(1)}px) scale(${scale.toFixed(4)})`;
        this.knocks.push(this._effect(field, [
            { transform: pose(0, 0, 1), easing: BALLOON_POP_SNAP },
            { transform: pose(0.7, -1, push), offset: 0.14, easing: 'ease-in-out' },
            { transform: pose(-0.55, 0.7, 1 + (push - 1) * 0.4), offset: 0.34, easing: 'ease-in-out' },
            { transform: pose(0.28, -0.32, 1 + (push - 1) * 0.15), offset: 0.56, easing: 'ease-in-out' },
            { transform: pose(-0.1, 0.12, 1), offset: 0.78, easing: 'ease-in-out' },
            { transform: pose(0, 0, 1) },
        ], { duration: this.mix(280, 460), delay: at }));

        // Ставку подбрасывает вместе со столом
        const hop = this.mix(6, 18);
        this.knocks.push(this._effect(stakeMark, [
            { transform: 'translateY(0) rotate(0deg)', easing: BALLOON_POP_SNAP },
            { transform: `translateY(${-hop}px) rotate(${side * 8}deg)`, offset: 0.34, easing: game._fall },
            { transform: 'translateY(0) rotate(0deg)', offset: 0.78, easing: 'ease-out' },
            { transform: `translateY(${-hop * 0.14}px) rotate(0deg)`, offset: 0.88, easing: 'ease-in' },
            { transform: 'translateY(0) rotate(0deg)' },
        ], { duration: this.mix(320, 460), delay: at }));
    }

    /**
     * Разрыв на месте шара: слой той же геометрии, что у рисунка, поэтому куски первым кадром стоят точно на нём.
     * Снизу вверх: хлопок талька из шара, след воздуха, линии удара, куски резины, вспышка.
     */
    *_buildBurst(at, strain) {
        const { game } = this;
        const burst = document.createElement('div');
        burst.className = 'balloon-rig balloon-burst';
        const canvas = `viewBox="0 0 ${BALLOON_VIEW_W} ${BALLOON_VIEW_H}"`;
        // transform движет обёртки: при плотности экрана больше 1 браузер ведёт анимацию самого svg на главном потоке
        burst.innerHTML = `
            <div class="balloon-burst-puff"></div>
            <div class="balloon-burst-ring"><svg viewBox="-100 -100 200 200"><circle r="60" /></svg></div>
            <div class="balloon-burst-lines"><svg viewBox="-100 -100 200 200"><path d="${this._linesPath()}" /></svg></div>
            <div class="balloon-burst-skin" style="transform: scale(${strain.toFixed(3)})"></div>
            <div class="balloon-burst-flash"><svg ${canvas}><path /></svg></div>
        `;
        const [puff, ring, lines, skin, flash] = burst.children;
        this.burst = burst;

        yield* this._tearSkin(skin, at, strain);
        this._showAt(skin, at);

        const flashEnd = at + this.mix(70, 110);
        this._move(flash, [
            { opacity: 0, transform: 'none', easing: 'ease-in' },
            { opacity: 0.72, transform: `scale(${strain.toFixed(3)})`, offset: at / flashEnd, easing: 'steps(1)' },
            { opacity: 1, transform: `scale(${(strain * 1.02).toFixed(3)})`, offset: (at + 1) / flashEnd, easing: game._ease },
            { opacity: 0, transform: `scale(${(strain * 1.05).toFixed(3)})` },
        ], { duration: flashEnd, fill: 'both' });

        this._move(
            ring,
            [{ opacity: this.mix(0.5, 0.8), transform: 'scale(0.86)', easing: game._ease }, { opacity: 0, transform: `scale(${this.mix(1.3, 1.62)})` }],
            { duration: this.mix(170, 240), delay: at },
        );
        this._move(
            lines,
            [{ opacity: 1, transform: 'scale(0.82)', easing: game._ease }, { opacity: 0, transform: `scale(${this.mix(1.16, 1.36)})` }],
            { duration: this.mix(100, 150), delay: at },
        );
        this._move(puff, [
            { opacity: 0, transform: 'scale(0.72)', easing: 'linear' },
            { opacity: 1, transform: 'scale(0.86)', offset: 0.1, easing: game._ease },
            { opacity: 0, transform: `scale(${this.mix(1.3, 1.6)})` },
        ], { duration: this.mix(360, 520), delay: at });
    }

    /** Линии удара от шара наружу, веретёнами. На большом множителе их больше и они длиннее. */
    _linesPath() {
        const count = Math.round(this.mix(14, 26));
        let path = '';
        for (let i = 0; i < count; i++) {
            const angle = ((i + Math.random() * 0.7) / count) * Math.PI * 2;
            const ux = Math.cos(angle);
            const uy = Math.sin(angle);
            const inner = 60 + Math.random() * 10;
            const outer = inner + this.mix(12, 22) + Math.random() * this.mix(10, 20);
            const middle = inner + (outer - inner) * 0.4;
            const wide = 0.7 + Math.random() * 0.8;
            const point = (r, side) => `${(ux * r - uy * side).toFixed(1)} ${(uy * r + ux * side).toFixed(1)}`;
            path += `M${point(inner, 0)}L${point(middle, wide)}L${point(outer, 0)}L${point(middle, -wide)}Z`;
        }
        return path;
    }

    /**
     * Как рвётся резина: лучи от точки разрыва и неровное кольцо поперёк. Соседние куски делят вершины,
     * поэтому в кадр разрыва они складываются в целый шар без щелей. Координаты рисунка.
     */
    _cutLines(spokes, tear) {
        const stations = [0, 22, 46, 68, 92, 118, 146, 176, 210, 480];
        const last = stations.length - 1;
        const turn = (Math.PI * 2) / spokes;
        const start = Math.random() * turn;
        const rays = Array.from({ length: spokes }, (_, i) => {
            const angle = start + i * turn + (Math.random() - 0.5) * turn * 0.5;
            const ux = Math.cos(angle);
            const uy = Math.sin(angle);
            return stations.map((r, k) => {
                const wobble = k === 0 || k === last ? 0 : (Math.random() - 0.5) * (8 + r * 0.16);
                return [tear.x + ux * r - uy * wobble, tear.y + uy * r + ux * wobble];
            });
        });

        const pieces = [];
        rays.forEach((ray, i) => {
            const next = rays[(i + 1) % spokes];
            const ring = Math.random() < 0.78 ? 3 + Math.floor(Math.random() * 3) : 0;
            if (!ring) {
                pieces.push([...ray, ...next.slice(1).reverse()]);
                return;
            }
            const seam = [
                (ray[ring][0] + next[ring][0]) / 2 + (Math.random() - 0.5) * 22,
                (ray[ring][1] + next[ring][1]) / 2 + (Math.random() - 0.5) * 22,
            ];
            pieces.push([...ray.slice(0, ring + 1), seam, ...next.slice(1, ring + 1).reverse()]);
            pieces.push([...ray.slice(ring), ...next.slice(ring).reverse(), seam]);
        });
        return pieces;
    }

    /** Край куска: полигон сглажен через середины сторон. Прямые края читаются как стекло, резина рвётся волной. */
    _softEdge(points, left, top, unit) {
        const at = ([x, y]) => `${((x - left) * unit).toFixed(1)} ${((y - top) * unit).toFixed(1)}`;
        const middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        let path = `M${at(middle(points[points.length - 1], points[0]))}`;
        points.forEach((point, i) => {
            path += `Q${at(point)} ${at(middle(point, points[(i + 1) % points.length]))}`;
        });
        return `${path}Z`;
    }

    /**
     * Кусок резины: готовая картинка шара с бликом, вырезанная по линии разрыва. Вырез уже в картинке,
     * поэтому композитору не нужна маска на каждый кусок в каждом кадре. Координаты в px размера полного шара.
     */
    _cutSkin({ canvas, x, y, width, height, edge }) {
        const { art, gloss } = this.game.elements;
        const { bw, bh } = this.game._geometry;
        const { glossBox } = BALLOON_RUBBER;
        const unit = bw / BALLOON_VIEW_W;
        const ratio = art.width / bw;
        BalloonRubber.stamp(Math.ceil(width * ratio), Math.ceil(height * ratio), (ctx) => {
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
            ctx.clip(new Path2D(edge));
            ctx.drawImage(art, -x, -y, bw, bh);
            ctx.drawImage(gloss, glossBox.x * unit - x, glossBox.y * unit - y, glossBox.width * unit, glossBox.height * unit);
        }, canvas);
    }

    /** Куски самого шара: срываются от точки разрыва наружу, резина на лету стягивается и кувыркается. */
    *_tearSkin(skin, at, strain) {
        const { bw } = this.game._geometry;
        const unit = bw / BALLOON_VIEW_W;
        const toLocal = 1 / (this.game._scale * strain);
        const tear = { x: 150 + (Math.random() - 0.5) * 130, y: 130 + (Math.random() - 0.5) * 120 };
        const reach = this.mix(56, 170) * toLocal;
        const duration = this.mix(250, 350);
        const pose = (x, y, turn, sx, sy) => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${turn.toFixed(1)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;

        for (const points of this._cutLines(Math.round(this.mix(6, 10)), tear)) {
            const xs = points.map(point => point[0]);
            const ys = points.map(point => point[1]);
            const left = Math.max(0, Math.min(...xs));
            const right = Math.min(BALLOON_VIEW_W, Math.max(...xs));
            const top = Math.max(0, Math.min(...ys));
            const bottom = Math.min(BALLOON_VIEW_H, Math.max(...ys));
            if (right - left < 4 || bottom - top < 4) continue;

            const width = (right - left) * unit;
            const height = (bottom - top) * unit;
            const shard = document.createElement('canvas');
            this.shards.push({ canvas: shard, x: left * unit, y: top * unit, width, height, edge: this._softEdge(points, left, top, unit) });
            shard.className = 'balloon-shard';
            shard.style.cssText = `left:${(left * unit).toFixed(1)}px;top:${(top * unit).toFixed(1)}px;width:${width.toFixed(1)}px;height:${height.toFixed(1)}px`;
            skin.append(shard);

            // Ближние к разрыву срываются первыми и летят дальше: видно, откуда пошло
            const midX = (left + right) / 2;
            const midY = (top + bottom) / 2;
            const near = 1 - Math.min(1, Math.hypot(midX - tear.x, midY - tear.y) / 280);
            const angle = Math.atan2(midY - 165, midX - 150) + (Math.random() - 0.5) * 0.6;
            const far = reach * (0.5 + near * 0.5 + Math.random() * 0.35);
            // Резина стягивается к горлу: куски у него не летят наружу, а втягиваются в узел
            const neck = Math.max(0, Math.min(1, (midY - 200) / 110));
            const x = Math.cos(angle) * far * (1 - neck) + (150 - midX) * unit * neck;
            const y = Math.sin(angle) * far * (1 - neck) + (BALLOON_VIEW_H - midY) * unit * neck;
            const spin = (Math.random() < 0.5 ? -1 : 1) * (70 + Math.random() * 170);
            const flip = Math.random() < 0.5 ? -1 : 1;
            const end = 0.1 + Math.random() * 0.08;
            const curl = 0.5 + Math.random() * 0.5;

            this._move(shard, [
                { transform: pose(0, 0, 0, 1, 1), opacity: 1, easing: BALLOON_POP_SNAP },
                { transform: pose(x * 0.7, y * 0.7, spin * 0.26, 0.46, 0.46 * curl * flip), opacity: 1, offset: 0.16, easing: 'linear' },
                { transform: pose(x, y, spin * 0.7, 0.24, 0.24 * curl * -flip), opacity: 1, offset: 0.5, easing: BALLOON_POP_DROP },
                { transform: pose(x * 1.06, y + 36 * toLocal * (1 - neck), spin, end, end * flip), opacity: 0 },
            ], { duration: duration * (0.85 + Math.random() * 0.3) * (1 - 0.3 * neck), delay: at + (1 - near) * 34, fill: 'both' });
            yield;
        }
    }

    /**
     * Клочок: одна и та же рваная резина в полёте и лёжа. Готовая картинка: их до сорока за один кадр, а потом они только летят.
     * size: самый большой размер клочка в полёте, под него и рисуем.
     */
    _createScrap(index, size) {
        const shapes = balloonPopScrapShapes()[index % BALLOON_POP_SCRAPS.length];
        const rubber = this.tone;
        const unit = (window.devicePixelRatio || 1) * size;
        const scrap = BalloonRubber.stamp(Math.ceil(40 * unit), Math.ceil(28 * unit), (ctx) => {
            ctx.setTransform(unit, 0, 0, unit, 0, 0);
            // Тень под клочком: та же форма со сдвигом, на столе он лежит, а не висит
            ctx.translate(0.8, 2);
            ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
            ctx.fill(shapes.body);
            ctx.translate(-0.8, -2);
            ctx.fillStyle = rubber;
            ctx.fill(shapes.body);
            ctx.strokeStyle = BALLOON_POP_SCRAP_LINE;
            ctx.lineWidth = 1;
            ctx.lineJoin = 'round';
            ctx.stroke(shapes.body);
            ctx.fillStyle = BALLOON_POP_SCRAP_SHADE;
            ctx.fill(shapes.shade);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
            ctx.lineWidth = 1.2;
            ctx.lineCap = 'round';
            ctx.stroke(shapes.glint);
        });
        scrap.className = 'balloon-scrap';
        return scrap;
    }

    /** Поза клочка от левого края и низа рисунка. flat: на столе он лежит в перспективе и сплющен. */
    _scrapPose(x, y, turn, flat, sx, sy) {
        return `translate(${(x - 20).toFixed(1)}px, ${(-y - 14).toFixed(1)}px) scale(1, ${flat.toFixed(3)}) rotate(${turn.toFixed(1)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
    }

    /**
     * Куда лягут клочья, от левого края и вверх от низа рисунка: перед ставкой слева, справа от подписи
     * и на дальней части стола за ними. Сама ставка и сумма остаются чистыми.
     */
    _tableSpots(count) {
        const { width, cx, floor } = this.game._geometry;
        // Всё это уже известно, см. .balloon-stake и --floor-h: чтение из раскладки пересчитывало бы всё поле в самый тяжёлый кадр хлопка
        const labelEnd = width - 8;
        const zones = [
            { x0: 14, x1: cx - 44, y0: 12, y1: BALLOON_TABLE_H - 8, share: 3 },
            { x0: 14, x1: width - 14, y0: BALLOON_TABLE_H + 4, y1: floor - 8, share: floor - BALLOON_TABLE_H > 20 ? 3 : 0 },
            { x0: labelEnd + 18, x1: width - 14, y0: 12, y1: BALLOON_TABLE_H - 8, share: width - 14 - labelEnd - 18 > 24 ? 1 : 0 },
        ].filter(zone => zone.share > 0);
        const shares = zones.reduce((sum, zone) => sum + zone.share, 0);
        const spots = [];
        zones.forEach((zone) => {
            const here = Math.max(1, Math.round((count * zone.share) / shares));
            for (let i = 0; i < here; i++) {
                spots.push({
                    x: zone.x0 + (zone.x1 - zone.x0) * ((i + 0.2 + Math.random() * 0.6) / here),
                    y: zone.y0 + (zone.y1 - zone.y0) * Math.random(),
                });
            }
        });
        return spots.sort(() => Math.random() - 0.5);
    }

    /** На узком столе клочья мельче и их меньше, иначе они сливаются в кучу. */
    _fieldShare() {
        return Math.min(1, this.game._geometry.bw / BALLOON_VIEW_W);
    }

    _restCount() {
        return Math.round(this.mix(5, 11) * this._fieldShare());
    }

    _scrapSize() {
        return this.mix(0.62, 1) * this._fieldShare() ** 0.5 * (0.7 + Math.random() * 0.5);
    }

    /** Без полёта: клочья просто лежат. */
    _scatterScraps() {
        this._tableSpots(this._restCount()).forEach((spot, i) => {
            const size = this._scrapSize();
            const scrap = this._createScrap(i, size);
            scrap.style.transform = this._scrapPose(spot.x, spot.y, Math.random() * 360, 0.62, size, size);
            this.game.elements.debris.append(scrap);
        });
    }

    /** Клочья вылетают быстро, воздух их тормозит, дальше падают, кувыркаясь. Часть ложится на стол и остаётся до новой партии. */
    *_flingScraps(at) {
        const box = this.game._balloonBox();
        const group = document.createElement('div');
        group.className = 'balloon-scraps';
        const spots = this._tableSpots(this._restCount());
        const count = spots.length + Math.round(this.mix(9, 22));
        const reach = this.mix(70, 210);

        for (let i = 0; i < count; i++) {
            const spot = spots[i] ?? null;
            const angle = ((i + Math.random() * 0.8) / count) * Math.PI * 6;
            const from = 0.3 + Math.random() * 0.62;
            const startX = box.x + Math.cos(angle) * box.rx * from;
            const startY = box.y - Math.sin(angle) * box.ry * from;
            const push = reach * (0.35 + Math.random() * 0.85);
            const outX = startX + Math.cos(angle) * push;
            const outY = startY - Math.sin(angle) * push * 0.86;
            const size = this._scrapSize();
            const scrap = this._createScrap(i, size * 1.35);
            this.scrapImages.push(scrap);
            const spin = (Math.random() < 0.5 ? -1 : 1) * (160 + Math.random() * 360);
            const first = Math.random() * 360;
            const sway = (Math.random() - 0.5) * 60;
            const pose = (x, y, turn, flat, sx, sy) => this._scrapPose(x, y, first + turn, flat, sx, sy);

            if (spot) {
                const hop = 4 + Math.random() * 5;
                const midY = spot.y + (outY - spot.y) * 0.56;
                const rest = pose(spot.x, spot.y, spin, 0.62, size, size);
                scrap.style.transform = rest;
                this._move(scrap, [
                    { transform: pose(startX, startY, 0, 1, size * 1.35, size * 1.35), easing: BALLOON_POP_SNAP },
                    { transform: pose(outX, outY, spin * 0.3, 1, size, size * -0.5), offset: 0.2, easing: 'cubic-bezier(0.3, 0, 0.7, 0.7)' },
                    { transform: pose(outX + sway, midY, spin * 0.62, 1, size * 0.9, size * 0.7), offset: 0.54, easing: BALLOON_POP_DROP },
                    { transform: rest, offset: 0.84, easing: 'ease-out' },
                    { transform: pose(spot.x + sway * 0.06, spot.y + hop, spin + 6, 0.62, size, size), offset: 0.92, easing: 'ease-in' },
                    { transform: rest },
                ], { duration: 760 + Math.random() * 300, delay: at, fill: 'backwards' });
            } else {
                scrap.style.opacity = '0';
                this.flying.push(scrap);
                this._move(scrap, [
                    { transform: pose(startX, startY, 0, 1, size * 1.35, size * 1.35), opacity: 1, easing: BALLOON_POP_SNAP },
                    { transform: pose(outX, outY, spin * 0.4, 1, size, size * -0.5), opacity: 1, offset: 0.32, easing: BALLOON_POP_DROP },
                    { transform: pose(outX + sway, outY - 70 - Math.random() * 110, spin, 1, size * 0.7, size * 0.5), opacity: 0 },
                ], { duration: 420 + Math.random() * 340, delay: at, fill: 'backwards' });
            }
            group.append(scrap);
            yield;
        }
        this.scraps = this._showAt(group, at);
    }

    _fitWreck(wreck) {
        const { game } = this;
        wreck.style.setProperty('--k', game._knotScale().toFixed(3));
        wreck.style.setProperty('--lean', `${game._rubber.lean.toFixed(2)}deg`);
        wreck.style.setProperty('--rubber', game._rubber.look.rubber);
    }

    /** Что осталось на нити: сама нить на столе, узел и рваное горло шара. Начало координат там, где кончается нить. */
    _buildWreck() {
        const { game } = this;
        const wreck = document.createElement('div');
        wreck.className = 'balloon-wreck';
        wreck.innerHTML = `
            <div class="balloon-wreck-rope"><svg viewBox="0 0 112 40">
                <path class="balloon-cord-edge" d="${BALLOON_POP_ROPE}" />
                <path class="balloon-cord-line" d="${BALLOON_POP_ROPE}" />
            </svg></div>
            <div class="balloon-wreck-end">
                <div class="balloon-wreck-tie">
                    <div class="balloon-wreck-rag"><svg viewBox="0 0 52 44">
                        <path class="balloon-scrap-body" d="M22 42C21.5 38 20 35 17 32C15.5 30.5 13.8 29.5 12 29C9.5 28 7.5 28.5 6 30C4.5 31.5 2.3 30.5 2.5 28.5C3 25 6 23 8.7 23.2C8.2 20 11 18 13.5 19.5C15 17 18.5 16.5 20.5 18.5C22.5 15.5 28 15 30.5 18C33 16.5 37.5 17.5 38.5 20.5C39.5 24 35.5 26.5 33 29C31 31 30 33 29.5 36C29.2 38 29 40 28.5 42Z" />
                        <path class="balloon-scrap-shade" d="M26 42V30C28.5 30 31 29.5 33 29C31 31 30 33 29.5 36C29.2 38 29 40 28.5 42Z" />
                        <path class="balloon-wreck-mouth" d="M13.5 22.5C16 20.5 19 21 21 22.5C23.5 20.5 27 20.5 29.5 22.5C31.5 21.5 34 22 35.5 23.5C33.5 26.5 30 28 26 28C21.5 28 16.5 26 13.5 22.5Z" />
                        <path class="balloon-scrap-glint" d="M19 30.5C19.8 33 20.8 35.5 21.4 38" />
                    </svg></div>
                    <div class="balloon-wreck-knot">${game.elements.knot.innerHTML}</div>
                </div>
            </div>
        `;
        return wreck;
    }

    /**
     * Нить падает: сначала провисает на месте, потом складывается и уходит на стол. Кончается ровно там, где лежит:
     * нить и узел ведёт один поворот вокруг ставки и одно растяжение вдоль нити, поэтому узел всегда на её конце.
     */
    _dropWreck(at) {
        const { game } = this;
        const { knot, stringY } = game._geometry;
        const wreck = this._buildWreck();
        const [rope, end] = wreck.children;
        const tie = end.firstElementChild;
        const rag = tie.firstElementChild;
        const { x: spanX, y: spanY } = BALLOON_POP_ROPE_END;
        const length = (knot - stringY) / Math.hypot(spanX, spanY);
        const rise = 90 - Math.atan2(spanY * 0.2, spanX * length) * (180 / Math.PI);
        const stages = [
            { turn: rise, along: length, across: 0.2, easing: 'ease-in' },
            { turn: rise - 1.5, along: length * 0.93 + 0.07, across: 0.5, offset: 0.2, easing: 'cubic-bezier(0.4, 0, 0.8, 0.7)' },
            { turn: rise * 0.68, along: 1 + (length - 1) * 0.42, across: 0.9, offset: 0.62, easing: BALLOON_POP_DROP },
            { turn: -1.4, along: 1, across: 1, offset: 0.86, easing: 'ease-out' },
            { turn: 1.1, along: 1, across: 1, offset: 0.93, easing: 'ease-in' },
            { turn: 0, along: 1, across: 1 },
        ];
        const timing = { duration: 520, delay: at, fill: 'backwards' };

        this._move(rope, stages.map(({ turn, along, across, offset, easing }) => ({
            transform: `rotate(${turn.toFixed(2)}deg) scale(${along.toFixed(3)}, ${across})`, offset, easing,
        })), timing);
        this._move(end, stages.map(({ turn, along, across, offset, easing }) => ({
            transform: `rotate(${turn.toFixed(2)}deg) translate(${(-spanX * (along - 1)).toFixed(2)}px, ${(-spanY * (across - 1)).toFixed(2)}px)`, offset, easing,
        })), timing);
        // Первый кадр в позе настоящего узла: поворот нити снят, наклон шара на месте
        this._move(tie, [
            { transform: `rotate(calc(${(-rise).toFixed(1)}deg + var(--lean, 0deg))) scale(var(--k))`, easing: 'ease-out' },
            { transform: `rotate(${(14 - rise).toFixed(1)}deg) scale(var(--k))`, offset: 0.24, easing: 'ease-in-out' },
            { transform: 'rotate(-112deg) scale(var(--k))', offset: 0.62, easing: 'ease-in' },
            { transform: 'rotate(-80deg) scale(var(--k))', offset: 0.88, easing: 'ease-out' },
            { transform: 'rotate(-87deg) scale(var(--k))' },
        ], timing);
        this._move(rag, [
            { transform: 'scale(1.1, 1.9)', easing: BALLOON_POP_SNAP },
            { transform: 'scale(0.96, 0.82)', offset: 0.22, easing: 'ease-in-out' },
            { transform: 'scale(1.04, 1.1)', offset: 0.5, easing: 'ease-in-out' },
            { transform: 'scale(1, 1)' },
        ], timing);
        return this._showAt(wreck, at);
    }
}
