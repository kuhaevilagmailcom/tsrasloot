// =============================================
//  Вывод. Ответ сервера это момент 0: нитку отпустили, шар уходит вверх, сумма на кнопке,
//  зелёная волна доходит до высоты, на которой забрали. На низком множителе больше ничего.
//  Чем выше, тем сильнее отдача и больше мелких шаров следом. На пределе это приз: шар упирается
//  в ленту, через вдох рвёт её и уходит, поднимается вся стая, сумма встаёт посреди поля.
//
//  Без движения всё сразу на месте. Новая партия: шар поднимается от ставки, нить натягивается.
// =============================================

// С какого множителя шар уходит не один, и сколько шаров в стае на пределе
const BALLOON_LIFT_BIG = 5;
const BALLOON_LIFT_FLOCK = 14;

// Полёт, вдох на пределе, когда «Забрано» уступает место «Новая игра» на пределе, счёт суммы приза, приход нового шара
const BALLOON_LIFT_RISE = 860;
const BALLOON_LIFT_HOLD = 460;
const BALLOON_LIFT_KEY = 1500;
const BALLOON_LIFT_COUNT = 720;
const BALLOON_LIFT_ARRIVE = 700;

// На какой доле прихода новый шар натягивает нить
const BALLOON_LIFT_TAUT = 0.56;

// На сколько px шар тянет нить, пока идёт ответ на «Забрать», и через сколько мс ожидания клавиша скажет об этом
const BALLOON_LIFT_TUG = 4;
const BALLOON_LIFT_WAIT = 300;

// Узел и нить мелкого шара: сам шар это копия большого
const BALLOON_LIFT_TAIL = '<svg class="balloon-flock-tail" viewBox="0 0 24 96"><path class="balloon-flock-skirt" d="M9 0C8 4 6 7 3 10C8 13 16 13 21 10C18 7 16 4 15 0Z" /><path class="balloon-flock-string" d="M12 11C8 34 16 58 12 94" /></svg>';

class BalloonLiftoff {
    /** @param {BalloonGame} game - поле уже в документе, свои слои кладём в него сами */
    constructor(game) {
        this.game = game;
        this.tug = null;

        const { frame, debris } = game.elements;
        frame.querySelector('.balloon-table').insertAdjacentHTML('beforebegin', '<div class="balloon-flare" aria-hidden="true"></div><div class="balloon-sky" aria-hidden="true"></div>');
        frame.querySelector('.balloon-scale').insertAdjacentHTML('beforebegin', '<div class="balloon-wash" aria-hidden="true"></div>');
        // Линия с суммой лежит под шаром, как и линия уровня: шар открывает её, уходя вверх
        game.elements.level.insertAdjacentHTML('afterend', '<div class="balloon-tag" aria-hidden="true"><span class="balloon-tag-sum"></span></div>');
        debris.insertAdjacentHTML('beforebegin', `
            <i class="balloon-tape is-left" aria-hidden="true"></i>
            <i class="balloon-tape is-right" aria-hidden="true"></i>
            <div class="balloon-prize" aria-hidden="true">
                <span class="balloon-prize-sum"><span class="balloon-prize-num"></span><span class="balloon-prize-mark"></span></span>
                <span class="balloon-prize-note">Предел ${BALLOON_MAX_MULT}×</span>
            </div>
        `);

        const find = (selector) => frame.querySelector(selector);
        this.flare = find('.balloon-flare');
        this.sky = find('.balloon-sky');
        this.wash = find('.balloon-wash');
        this.tapes = [find('.balloon-tape.is-left'), find('.balloon-tape.is-right')];
        this.tag = find('.balloon-tag');
        this.tagSum = find('.balloon-tag-sum');
        this.prize = find('.balloon-prize');
        this.prizeNum = find('.balloon-prize-num');
        this.prizeMark = find('.balloon-prize-mark');
    }

    // ===================================
    //  До ответа сервера
    // ===================================

    /** «Забрать» нажато: шар натягивает нить, пока идёт ответ. Результата это не обещает. Ответ задержался: клавиша говорит об этом. */
    pullTug() {
        const { game } = this;
        clearTimeout(this.waitTimer);
        this.waitTimer = setTimeout(() => {
            const label = game.elements.cashoutText?.querySelector('.btn-label');
            if (label) label.textContent = 'Забираем';
        }, BALLOON_LIFT_WAIT);
        if (game._still()) return;
        this.tug = game._tetherMove.add(
            [[0, 0, 0], [1, 0, -BALLOON_LIFT_TUG]],
            { duration: BALLOON_FX_FAST, easing: game._ease, hold: true },
        );
    }

    /** Сервер не отпустил: нить ослабла. */
    dropTug() {
        const { game, tug } = this;
        clearTimeout(this.waitTimer);
        if (!tug) return;
        this.tug = null;
        game._tetherMove.remove(tug);
        game._tetherMove.add([[0, 0, -BALLOON_LIFT_TUG], [1, 0, 0]], { duration: BALLOON_FX_FAST, easing: game._ease });
    }

    /** Отпускаем: полёт начнётся с той высоты, на которую шар уже подтянулся. */
    _takeTug() {
        clearTimeout(this.waitTimer);
        if (!this.tug) return 0;
        this.game._tetherMove.remove(this.tug);
        this.tug = null;
        return BALLOON_LIFT_TUG;
    }

    // ===================================
    //  Предел
    // ===================================

    /** Нужен ли вдох перед отпусканием: только на пределе и только с движением. */
    needsHold(outcome) {
        return outcome.win && !outcome.held && outcome.multiplier >= BALLOON_MAX_MULT && !this.game._still();
    }

    /** Шар упёрся в предел: партия закрыта, лента загорается, резина дрожит, через вдох его отпустят. */
    hold(outcome) {
        const { game } = this;
        const { pumpBtn, cashoutBtn } = game.elements;
        const lit = BALLOON_LIFT_HOLD - 240;

        game.phase = 'ended';
        game.outcome = outcome;
        game.nextMultiplier = null;
        game.popChance = null;
        pumpBtn.disabled = true;
        cashoutBtn.disabled = true;
        cashoutBtn.classList.add('is-busy');

        this.tapes.forEach((tape) => { tape.style.visibility = 'visible'; });
        this.tapes.forEach(tape => game._track(tape.animate(
            { opacity: [0, 1] },
            { duration: BALLOON_FX_FAST, delay: lit, easing: game._ease, fill: 'both' },
        )));
        game._tetherMove.add(
            [0, 1.2, -1.2, 1.5, -1.5, 1.8, -1.8, 0].map((x, i, all) => [i / (all.length - 1), x, 0]),
            { duration: BALLOON_LIFT_HOLD - lit, delay: lit },
        );

        game._later(() => game._finishRound({ ...outcome, held: true }), BALLOON_LIFT_HOLD);
    }

    // ===================================
    //  Шар отпустили
    // ===================================

    /** @param {number} keyWidth - ширина «Забрать», с неё зелень растёт на весь док */
    play(outcome, keyWidth) {
        const { game } = this;
        const { field, tether } = game.elements;
        const { multiplier } = outcome;
        const prize = multiplier >= BALLOON_MAX_MULT;
        const tug = this._takeTug();

        game._cancelEffects();
        if (prize) field.dataset.prize = '';
        this._feel(multiplier);

        if (game._still()) {
            game._track(tether.animate({ opacity: [0, 0] }, { duration: 1, fill: 'forwards' }));
            if (prize) this._showPrize(outcome);
            else this._showTag(outcome);
            return;
        }

        this._showTakenKey(outcome, keyWidth);
        this._fly((multiplier - 1) / (BALLOON_MAX_MULT - 1), tug);
        const reached = this._raiseWash(multiplier);
        game._later(() => this._deliver(prize), BALLOON_LIFT_RISE * 0.62);

        if (prize) {
            this._tearTape();
            this._recoil(12);
            this._releaseFlock(BALLOON_LIFT_FLOCK, 80, 1, 160);
            // Сумма встаёт на место шара, когда он его уже освободил
            game._later(() => this._showPrize(outcome), reached + 160);
            game._later(() => {
                this._endKey();
                game._ignoreStartUntil = performance.now() + 300;
            }, BALLOON_LIFT_KEY);
            return;
        }

        if (multiplier >= BALLOON_LIFT_BIG) {
            this._recoil(4);
            this._releaseFlock(3 + Math.floor((multiplier - BALLOON_LIFT_BIG) / 2), 220, 0.5, 360);
        }
        game._later(() => this._showTag(outcome), reached);
        game._later(() => this._endKey(), BALLOON_LIFT_RISE);
    }

    /** Шар дошёл до верха: плашка баланса в шапке отзывается, выигрыш уже в нём. */
    _deliver(prize) {
        const { game } = this;
        game.app.el.gameBalances[game.currency]?.parentElement?.animate(
            { transform: ['none', `scale(${prize ? 1.12 : 1.06})`, 'none'] },
            { duration: BALLOON_FX_SLOW, easing: 'ease-out' },
        );
    }

    /** Вывод под пальцем по силе: толчок на малом множителе, успех на большом, на пределе он ещё и затухает серией. */
    _feel(multiplier) {
        const { game } = this;
        const { app, tg } = game;
        const big = multiplier >= BALLOON_LIFT_BIG;
        if (big && app._supportsHaptics()) tg.HapticFeedback.notificationOccurred('success');
        else app.vibrate(big ? 'heavy' : 'medium');

        if (multiplier >= BALLOON_MAX_MULT && !game._still()) {
            game._later(() => app.vibrate('heavy'), 140);
            game._later(() => app.vibrate('medium'), 300);
            game._later(() => app.vibrate('light'), 480);
        }
    }

    /** На время взлёта вся клавиша зелёная с суммой: ответ сервера виден под пальцем, «Новая игра» придёт, когда шар улетит. */
    _showTakenKey({ amount }, keyWidth) {
        const { game } = this;
        const { startBtn, startText } = game.elements;
        const full = game.app.formatFixed(amount);
        const shown = full.length > 10 ? game.app.formatCompact(amount) : full;

        startBtn.disabled = true;
        startBtn.classList.add('is-taken');
        startText.innerHTML = `Забрано <span class="cashout-amount">${shown}</span> ${game.app.currencyGlyph(game.currency)}`;

        // Зелень растёт от нажатой клавиши на весь док, надпись приезжает с её места
        const timing = { duration: BALLOON_FX_SLOW, easing: game._ease };
        const width = startBtn.offsetWidth;
        if (keyWidth && width) balloonOnce(startBtn.animate({ transform: [`scaleX(${(keyWidth / width).toFixed(3)})`, 'none'] }, { ...timing, pseudoElement: '::after' }));
        balloonOnce(startText.animate({ opacity: [0, 1], transform: [`translateX(${((width - keyWidth) / 2).toFixed(1)}px)`, 'none'] }, timing));
    }

    /** Зелёная клавиша сделала своё: гаснет, на её месте «Новая игра». */
    _endKey() {
        const { game } = this;
        const { startBtn, startText } = game.elements;
        startBtn.classList.remove('is-taken');
        game._setEndedButtons();
        balloonOnce(startText.animate({ opacity: [0, 1] }, { duration: BALLOON_FX_SLOW, easing: game._ease }));
    }

    /**
     * Путь отпущенного шара кадрами для WAAPI: рывок с места, дальше разгон,
     * покачивание затухает с подъёмом, вдалеке шар чуть меньше.
     */
    _riseFrames({ rise, from = 0, sway, tilt, turns, shrink = 0, power = 2.3, kick = 0, steps = 18 }) {
        const frames = [];
        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const jerk = Math.sin(Math.min(1, t / 0.25) * Math.PI / 2);
            const y = from + rise * (kick * jerk + (1 - kick) * t ** power);
            const wave = Math.sin(t * turns * Math.PI * 2) * (1 - 0.45 * t);
            frames.push({ transform: `translate(${(sway * wave).toFixed(2)}px, ${(-y).toFixed(2)}px) rotate(${(tilt * wave).toFixed(2)}deg) scale(${(1 - shrink * t).toFixed(3)})` });
        }
        return frames;
    }

    /** Шар уходит с нитью. Мелкий лёгкий и качается сильнее, большой тянет прямо и резче. */
    _fly(progress, from) {
        const { game } = this;
        const { tether, string, body } = game.elements;
        const { height } = game._geometry;
        const fit = game._stringFit ?? 1;
        const slack = game._slack ?? 0;

        game._swayDirection *= -1;
        const side = game._swayDirection;

        // В полёте шар поворачивается вокруг своей середины, а низ нити ходит шире
        tether.style.setProperty('--fly-y', `${game._balloonBox().y.toFixed(1)}px`);
        tether.classList.add('is-flying');
        game._tetherTurn.stop();
        game._tetherMove.stop();

        const timing = { duration: BALLOON_LIFT_RISE, fill: 'forwards' };
        game._track(tether.animate(this._riseFrames({
            rise: height + 40,
            from,
            sway: side * (22 - 14 * progress),
            tilt: side * (5 - 3 * progress),
            turns: 1.25,
            shrink: 0.18 * (1 - progress),
            kick: 0.035 + 0.025 * progress,
            power: 2.3 - 0.4 * progress,
        }), timing));

        // Отпущенная нить сразу провисает и хлещет вслед за шаром
        const whip = (frames) => frames.map(([offset, transform]) => ({ offset, transform, easing: 'ease-in-out' }));
        game._track(string.animate(whip([
            [0, `rotate(0deg) scaleY(${fit})`],
            [0.16, `rotate(${side * 7}deg) scaleY(1)`],
            [0.4, `rotate(${-side * 5}deg) scaleY(1)`],
            [0.66, `rotate(${side * 3}deg) scaleY(1)`],
            [1, `rotate(${-side * 2}deg) scaleY(1)`],
        ]), timing));
        game._track(game._cord.play(
            [[0, slack], [0.14, -side * 1.5], [0.36, side * 1.2], [0.6, -side * 0.9], [1, side * 0.7]],
            { duration: BALLOON_LIFT_RISE, hold: true, steps: Array(4).fill('ease-in-out') },
        ));

        // Резина вытягивается по ходу, отдача последнего надува продолжает доживать в своём transform
        game._track(body.animate(
            { scale: ['1', '0.97 1.045', '0.985 1.025'], offset: [0, 0.22, 1] },
            { ...timing, easing: game._ease },
        ));
    }

    /** Зелёная волна от кнопки идёт за шаром и гаснет на высоте, где забрали. Возвращает, через сколько мс дойдёт. */
    _raiseWash(multiplier) {
        const { game, wash } = this;
        const { height, y1, per } = game._geometry;
        const level = y1 + per * (multiplier - 1);
        const band = wash.offsetHeight;
        const reached = 120 + 240 * (level / height);
        const fade = BALLOON_FX_SLOW;
        const stop = `translateY(${(band - level).toFixed(1)}px)`;

        // Кончается вместе с полётом, см. balloonStretch
        const total = Math.max(reached + fade, BALLOON_LIFT_RISE);
        this._showFor(wash, wash.animate(balloonStretch([
            { transform: `translateY(${band}px)`, opacity: 1, easing: game._ease },
            { transform: stop, opacity: 1, offset: reached / (reached + fade), easing: game._ease },
            { transform: stop, opacity: 0 },
        ], reached + fade, total), { duration: total }));
        return reached;
    }

    /** Шар ушёл за край поля: наверху открывается зелёный свет и медленно гаснет. ends: когда кончается стая, свет кончается вместе с ней. */
    _openSky(power, delay, ends) {
        const total = Math.max(1500, ends - delay);
        this._showFor(this.flare, this.flare.animate(balloonStretch([
            { opacity: 0, easing: 'ease-out' },
            { opacity: power, offset: 0.2, easing: 'ease-in-out' },
            { opacity: 0 },
        ], 1500, total), { duration: total, delay }));
    }

    /** Слой поля виден только на время своей анимации, см. balloon.css: в покое он не занимает место в составе кадра. */
    _showFor(element, animation) {
        element.style.visibility = 'visible';
        animation.onfinish = animation.oncancel = () => { element.style.visibility = ''; };
    }

    /** Шар рванул вверх: стол и шкала приседают и возвращаются. */
    _recoil(depth) {
        const { game } = this;
        game._frameMove.add(
            [[0, 0, 0], [0.2, 0, depth], [0.58, 0, -depth * 0.25], [1, 0, 0]],
            { duration: 560, steps: [game._ease, 'ease-in-out', 'ease-in-out'], until: performance.now() + BALLOON_LIFT_RISE },
        );
    }

    /** Шар проходит предел: лента рвётся посередине, концы уносит вверх следом за ним. */
    _tearTape() {
        const { game } = this;
        const tear = (side) => [
            { transform: 'none', opacity: 1 },
            { transform: `translateY(-8px) rotate(${side * 7}deg)`, opacity: 1, offset: 0.3 },
            { transform: `translateY(-14px) rotate(${side * 13}deg) scaleX(0.7)`, opacity: 0 },
        ];
        const timing = { duration: 460, easing: game._ease, fill: 'forwards' };
        this.tapes.forEach((tape, i) => game._track(tape.animate(tear(i ? 1 : -1), timing)));
    }

    /**
     * Следом из-за дальнего края стола поднимаются мелкие шары. Ближние идут по краям и быстрее, дальние мельче,
     * бледнее и по середине: сумма на поле остаётся читаемой. Зелёный свет идёт вместе с ними: все кончаются в один момент, см. balloonStretch.
     */
    _releaseFlock(count, delay, power, skyDelay) {
        const { game, sky } = this;
        const { width, height, bw } = game._geometry;
        const ratio = window.devicePixelRatio || 1;
        const depths = [
            { size: 0.25, time: 1150, shade: 1 },
            { size: 0.17, time: 1550, shade: 0.72 },
            { size: 0.11, time: 1950, shade: 0.5 },
        ];
        const order = [...Array(count).keys()].sort(() => Math.random() - 0.5);
        const gap = Math.min(110, 680 / count);
        const ends = delay + (count - 1) * gap + depths[2].time * 1.08;

        this._openSky(power, skyDelay, ends);
        game._later(() => sky.replaceChildren(), ends);

        for (let i = 0; i < count; i++) {
            const fromMiddle = Math.abs(order[i] + 0.5 - count / 2) / (count / 2);
            const depth = depths[fromMiddle > 0.62 ? 0 : (fromMiddle > 0.3 ? 1 : 2)];
            const w = bw * depth.size * (0.9 + Math.random() * 0.2);
            const h = w * (BALLOON_VIEW_H / BALLOON_VIEW_W);
            const tail = w * 0.8;
            const side = Math.random() < 0.5 ? -1 : 1;
            const x = (order[i] + 0.2 + Math.random() * 0.6) * (width / count) - w / 2;

            const item = document.createElement('div');
            item.className = 'balloon-flock';
            item.style.cssText = `left: ${x.toFixed(1)}px; width: ${w.toFixed(1)}px; height: ${h.toFixed(1)}px; opacity: ${depth.shade}`;
            // Резина на мелких гуще, чем на большом: доля тонкого слоя своя, контур виден и в маленьком размере
            const look = { ...game._rubber.look, thin: Math.random() * 0.45, lineWidth: 9, folds: 0.4, glintAlpha: 0 };
            const art = BalloonRubber.stamp(Math.ceil(w * ratio), Math.ceil(h * ratio), (ctx) => {
                ctx.setTransform(ctx.canvas.width / BALLOON_VIEW_W, 0, 0, ctx.canvas.height / BALLOON_VIEW_H, 0, 0);
                BalloonRubber.paintBody(ctx, look);
                BalloonRubber.paintGloss(ctx, look);
            });
            art.className = 'balloon-art';
            item.append(art);
            item.insertAdjacentHTML('beforeend', BALLOON_LIFT_TAIL);
            sky.append(item);

            const frames = this._riseFrames({
                rise: height + h + tail + 40,
                from: -(h + tail + 8),
                sway: side * (5 + Math.random() * 9),
                tilt: side * (4 + Math.random() * 4),
                turns: 0.7 + Math.random() * 0.7,
                power: 1.3,
                steps: 12,
            });
            const start = delay + i * gap;
            const time = depth.time * (0.92 + Math.random() * 0.16);
            item.animate(balloonStretch(frames, time, ends - start), { duration: Math.max(time, ends - start), delay: start, fill: 'backwards' });
        }
    }

    /** Линия уровня идёт до края поля, как у своей ставки на графике Краша: над ней число, под ней сумма. */
    _showTag({ amount }) {
        const { game, tag, tagSum } = this;
        tagSum.innerHTML = `+${game._shortAmount(amount)} ${game.app.currencyGlyph(game.currency)}`;
        tag.classList.add('is-shown');
    }

    /** Приз: сумма встаёт посреди поля на месте шара и досчитывает от ставки до выплаты. */
    _showPrize({ amount }) {
        const { game, prize, prizeNum, prizeMark } = this;
        const { app } = game;
        const shown = `+${game._shortAmount(amount)}`;

        prizeMark.innerHTML = app.currencyGlyph(game.currency);
        prize.classList.add('is-shown');

        if (game._still() || amount >= 1e6) {
            prizeNum.textContent = shown;
            return;
        }

        const from = Math.min(game.betAmount, amount);
        const start = performance.now();
        prizeNum.textContent = `+${app.formatAmount(from)}`;
        const step = (now) => {
            if (!game.mounted || !game.outcome) return;
            const k = Math.min(1, Math.max(0, (now - start) / BALLOON_LIFT_COUNT));
            prizeNum.textContent = k < 1 ? `+${app.formatAmount(Math.floor(from + (amount - from) * (1 - (1 - k) ** 3)))}` : shown;
            if (k < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
    }

    // ===================================
    //  Новая партия
    // ===================================

    /** Всё своё с поля: шары, которые ещё в воздухе, гаснут. */
    reset() {
        const { game, sky, tag, prize } = this;
        const { field, tether, startBtn } = game.elements;

        delete field.dataset.prize;
        tether.classList.remove('is-flying');
        startBtn.classList.remove('is-taken');
        tag.classList.remove('is-shown');
        prize.classList.remove('is-shown');
        this.tapes.forEach((tape) => { tape.style.visibility = ''; });

        if (!sky.childElementCount) return;
        const pieces = [...sky.children];
        const gone = () => pieces.forEach(piece => piece.remove());
        if (game._still()) {
            gone();
            return;
        }
        balloonOnce(sky.animate({ opacity: [1, 0] }, { duration: BALLOON_FX_FAST, easing: game._ease })).onfinish = gone;
    }

    /**
     * Новый шар поднимается от ставки, надуваясь на ходу. Нить вытягивается вместе с ним и верхом
     * всё время стоит на узле, на своей длине шар натягивает её и дёргает ставку.
     */
    arrive() {
        const { game } = this;
        if (game._still()) return;
        const { tether, string, body } = game.elements;
        const { knot, stringY } = game._geometry;
        const length = knot - stringY;
        const drop = length * 0.84;
        const timing = { duration: BALLOON_LIFT_ARRIVE };
        game._tetherTurn.stop();
        game._tetherMove.stop();

        // Доля пути по кадрам: шар чуть перелетает длину нити, она его возвращает
        const path = (make) => [[0, 0], [BALLOON_LIFT_TAUT, 1.03], [0.8, 0.992], [1, 1]].map(([offset, done], i) => ({
            offset,
            transform: make(1 - done),
            easing: i ? 'ease-in-out' : 'cubic-bezier(0.3, 0.6, 0.45, 1)',
        }));
        balloonOnce(tether.animate(path(rest => `translateY(${(drop * rest).toFixed(2)}px)`), timing));
        balloonOnce(string.animate(path(rest => `translateY(${(-drop * rest).toFixed(2)}px) scaleY(${(1 - (drop / length) * rest).toFixed(4)})`), timing));
        balloonOnce(body.animate([
            { transform: 'scale(0.5)', opacity: 0, easing: 'linear' },
            { transform: 'scale(0.58)', opacity: 1, offset: 0.08, easing: game._ease },
            { transform: 'scale(1.04)', offset: BALLOON_LIFT_TAUT, easing: 'ease-in-out' },
            { transform: 'none' },
        ], timing));

        // Тень на стене и на столе приходит вместе с шаром
        [game.elements.umbra, game.elements.shadow].forEach((shade) => {
            balloonOnce(shade.animate(balloonStretch(
                [{ opacity: 0, easing: game._ease }, { opacity: getComputedStyle(shade).opacity }],
                BALLOON_LIFT_ARRIVE * BALLOON_LIFT_TAUT,
                BALLOON_LIFT_ARRIVE,
            ), timing));
        });

        game._later(() => game._sway(), BALLOON_LIFT_ARRIVE * BALLOON_LIFT_TAUT);
    }
}
