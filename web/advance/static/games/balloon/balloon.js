// =============================================
//  BALLOON GAME - Mountable Module
//  Шар на нитке, привязанной к ставке: чем он больше, тем больше на кону.
//  Валюта выбирается перед игрой и закрепляется за ней до конца.
// =============================================

const BALLOON_API_URL = window.location.origin;

// Правила из game_engine.py: шаг множителя и множитель на пределе надуваний
const BALLOON_MULT_STEP = 0.1;
const BALLOON_MAX_MULT = 11;

// Ступени цвета множителя, те же, что у линии Краша, CRASH_HERO.HUES в app.js
const BALLOON_HUE_STEPS = [2, 10];

/*
 * Рисунок шара 300×352: макушка на y=6, горло на y=352. Шар растёт от горла,
 * и его высота линейна по множителю, поэтому макушка стоит на отметке шкалы
 * всю дорогу до предела. Размер на 1× это доля от полного.
 */
const BALLOON_VIEW_W = 300;
const BALLOON_VIEW_H = 352;
const BALLOON_CROWN = (BALLOON_VIEW_H - 6) / BALLOON_VIEW_H;
const BALLOON_MIN_SCALE = 0.46;

// Раскладка поля в px: стол, запас над пределом, колонка шкалы, край справа, нитка и узел
const BALLOON_TABLE_H = 64;
const BALLOON_TOP = 52;
const BALLOON_TOP_LOW = 40;
const BALLOON_SCALE_W = 44;
const BALLOON_LABEL_ROOM = 28;
const BALLOON_RIGHT = 12;
const BALLOON_STRING_MIN = 28;
const BALLOON_KNOT_H = 22;

/*
 * Нить от узла до ставки, рисунок и движение в BalloonCord. На этой длине изгиб полный, короче пропорционально
 * меньше. Натяжение убирает изгиб, а на пределе шар отрывает ставку от стола на BALLOON_STAKE_LIFT.
 */
const BALLOON_CORD_FULL = 180;
const BALLOON_STAKE_LIFT = 14;

// Чем нить обвязана: колечко на верхнем луче звезды. Координаты знака 24×24
const BALLOON_STAKE_TIES = {
    stars: '<svg class="balloon-stake-tie" viewBox="0 0 24 24"><circle cx="11.75" cy=".5" r="1" /></svg>',
};

// Длительности событий на поле: совпадают с токенами в styles.css
const BALLOON_FX_FAST = 120;
const BALLOON_FX_SLOW = 320;

// Ответ показываем не раньше этого, внизу и наверху: вдох успевает стать виден, а запросы не обгоняют лимит сервера
const BALLOON_HOLD = [110, 240];
// Нажатие во время запроса: ждёт ответа одно, самое свежее, и устаревает за столько мс
const BALLOON_TAP_KEEP = 450;
// Два нажатия чаще этого это дребезг одного пальца
const BALLOON_TAP_GAP = 50;
// После старта партии: вторая половина двойного нажатия по «Поставить» не надувает шар
const BALLOON_PUMP_GUARD = 350;
// Ответа нет столько мс: кнопка показывает ожидание, потом говорит прямо
const BALLOON_WAIT_SHOW = 400;
const BALLOON_WAIT_LONG = 4000;
// Шаг столбика числа в em, как line-height у .balloon-roll-lines
const BALLOON_ROLL_LINE = 1.4;
// Свет на стене лежит картинкой с таким шагом в CSS-пикселях, см. _bakeLight
const BALLOON_LIGHT_STEP = 2;
// Заготовка хлопка, _preparePop: через столько надувов её пересобираем и через столько она уже не годится. Цвет клочка на надув меняется меньше чем на 1,2 из 255
const BALLOON_POP_RENEW = 2;
const BALLOON_POP_FRESH = 4;

/** Цифры меняются в готовом текстовом узле: textContent пересоздавал бы его, и браузер заново собирал бы раскладку строки. */
function balloonWrite(element, text) {
    const node = element.firstChild;
    if (!node || node !== element.lastChild || node.nodeType !== Node.TEXT_NODE) element.textContent = text;
    else if (node.data !== text) node.data = text;
}

/** radial-gradient(rx ry at x y) на холст размером width×height. */
function balloonGlow(ctx, width, height, x, y, rx, ry, stops) {
    const paint = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    stops.forEach(([offset, color]) => paint.addColorStop(offset, color));
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    ctx.fillStyle = paint;
    ctx.fillRect(-x / rx, -y / ry, width / rx, height / ry);
    ctx.restore();
}

class BalloonGame {
    /**
     * @param {AdvanceIrisApp} appInstance - ссылка на главное приложение
     */
    constructor(appInstance) {
        this.app = appInstance;
        this.tg = appInstance.tg;

        // Состояние
        this.gameId = null;
        this.currency = appInstance.currency;  // валюта текущей игры
        this.phase = 'setup';         // setup | playing | ended
        this.betAmount = 10;
        this.pumps = 0;
        this.currentMultiplier = 1.0;
        this.potentialPayout = 0;
        this.nextMultiplier = null;   // множитель и шанс лопнуть для следующего надувания считает сервер
        this.popChance = null;
        this.outcome = null;          // итог партии: { win, multiplier, amount }
        this.mounted = false;
        this.isProcessing = false;

        // Поле
        this._geometry = null;
        this._scale = BALLOON_MIN_SCALE;
        this._progress = 0;
        this._fx = [];                // анимации, которые отменяет новая партия
        this._timers = new Set();
        this._swayDirection = 1;
        this._ignoreStartUntil = 0;   // палец ещё жмёт «Надуть»: кнопка под ним уже другая
        this._bounce = null;          // упругость шара, bounce.js
        this._cord = null;            // нить, bounce.js
        this._pumping = false;        // запрос надува в пути
        this._ignorePumpUntil = 0;
        this._lastTapAt = 0;
        this._nextTapAt = 0;          // нажатие во время запроса
        this._cashoutNext = false;    // «Забрать» во время запроса
        this._lastHaptic = 0;
        this._liftTimer = 0;
        this._waitTimer = 0;
        this._waiting = false;        // ожидание ответа уже видно на кнопке
        this._figureRoll = null;      // столбик числа в пути
        this._figureTo = 1;
        this._shownFigure = 1;
        this._fieldObserver = null;
        this._lightKey = '';          // для какой геометрии лежит свет картинкой
        this._popReady = null;        // хлопок, собранный заранее
        this._popNext = null;         // и тот, что собирается
        this._popWait = null;

        // DOM
        this.elements = {};
    }

    // ===================================
    //  Lifecycle
    // ===================================

    mount(container) {
        if (this.mounted) return;
        this.mounted = true;

        container.innerHTML = this._generateHTML();
        this._cacheElements(container);
        this._cord = new BalloonCord(this.elements.cord, !this.app.perfLow);
        this._rubber = new BalloonRubber(this.elements.art, this.elements.gloss);
        this._lightKey = '';
        this.elements.art.addEventListener('contextrestored', () => {
            this._lightKey = '';
            this._bakeLight();
        });
        this._tetherTurn = BalloonTrack.turn(this.elements.tether);
        this._tetherMove = BalloonTrack.move(this.elements.tether);
        this._stakeTurn = BalloonTrack.turn(this.elements.stakeItem);
        this._stakeMove = BalloonTrack.move(this.elements.stakeItem);
        this._frameMove = BalloonTrack.move(this.elements.frame);
        this._stakeDip = BalloonTrack.fade(this.elements.stakeShadow);
        this._flinch = BalloonTrack.fade(this.elements.flinch);
        this._bounce = new BalloonBounce({
            frameMove: this._frameMove,
            body: this.elements.body,
            gloss: this.elements.gloss,
            figure: this.elements.figureLine,
        });
        this._liftoff = new BalloonLiftoff(this);
        this._bindEvents();

        // Кривые для WAAPI: общая из токенов и своя для полёта и падения из переменной поля
        const fieldStyle = getComputedStyle(this.elements.field);
        this._ease = fieldStyle.getPropertyValue('--ease').trim() || 'ease-out';
        this._fall = fieldStyle.getPropertyValue('--fall').trim() || 'ease-in';

        // Обновляем UI
        this._applyCurrency(true);
        this._observeField();
        this._measureField();

        // Проверяем есть ли активная игра
        this._checkActiveGame();
    }

    unmount() {
        if (!this.mounted) return;
        this.mounted = false;

        if (this.app.el.tabBar) {
            this.app.el.tabBar.classList.remove('hidden');
        }

        this._clearTimers();
        this._cancelEffects();
        this._stopPumpMotion();
        this._dropPop();
        this._cord.stop();
        this._fieldObserver?.disconnect();
        this._fieldObserver = null;
        this.amount?.destroy();

        // Незавершённая игра остаётся на сервере и снова закрепит валюту при возврате
        this.app.unlockCurrency();
        this.elements = {};
    }

    // ===================================
    //  Валюта
    // ===================================

    /** Вызывает app при смене валюты: во время игры валюта закреплена, сюда попадаем до старта. */
    onCurrencyChange() {
        this._applyCurrency(true);
    }

    /** Знак в поле суммы и быстрые суммы выбранной валюты; resetAmount ставит её сумму по умолчанию. */
    _applyCurrency(resetAmount) {
        if (!this.elements.quickBets) return;
        const info = this.app.currencyInfo();

        this.elements.inputCurrency.innerHTML = this.app.currencyGlyph(this.app.currency, 'input-glyph');
        this.elements.quickBets.innerHTML = [
            ...info.presets.map(Number).map(amount => `<button type="button" class="balloon-quick-bet-btn chip" data-amount="${amount}">${this.app.formatAmount(amount)}</button>`),
            '<button type="button" class="balloon-quick-bet-btn chip max-btn" data-amount="max">Макс</button>',
        ].join('');

        // Сумма по умолчанию не больше баланса: первый экран не начинается с ошибки
        if (resetAmount) this._setBet(Math.min(info.default_bet, Math.max(info.min_bet, Math.floor(this.app.userBalance))));
        this._syncBet();
    }

    // ===================================
    //  HTML
    // ===================================

    _generateHTML() {
        return `
            <div class="game-screen balloon-screen">
                <div class="game-body" id="balloon-scroll">
                    <section class="game-field game-field-fill balloon-field" id="balloon-area" data-phase="setup" aria-label="Шарик">
                        <div class="balloon-frame" id="balloon-frame">
                            <div class="balloon-gloom" aria-hidden="true"></div>
                            <div class="balloon-lamp" aria-hidden="true"></div>
                            <div class="balloon-umbra" aria-hidden="true"></div>
                            <div class="balloon-table" aria-hidden="true"><i class="balloon-pool"><i class="balloon-pool-soft"></i><i class="balloon-pool-hard"></i></i><i class="balloon-table-dusk"></i></div>
                            <div class="balloon-flinch" id="balloon-flinch" aria-hidden="true"></div>
                            <div class="balloon-scale" aria-hidden="true">${this._scaleHTML()}</div>
                            <div class="balloon-level" id="balloon-level" aria-hidden="true"></div>
                            <div class="balloon-shadow" aria-hidden="true"></div>

                            <!-- Предмет под нитью: она ложится поверх хвостика и кончается на шейке фантика -->
                            <div class="balloon-stake-mark" id="balloon-stake-mark" aria-hidden="true">
                                <i class="balloon-stake-shadow" id="balloon-stake-shadow"></i>
                                <div class="balloon-stake-pose">
                                    <div class="balloon-stake-item" id="balloon-stake-item"></div>
                                </div>
                            </div>

                            ${BalloonRubber.defs()}
                            <div class="balloon-tether" id="balloon-tether" aria-hidden="true">
                                <div class="balloon-string" id="balloon-string"><canvas class="balloon-cord" id="balloon-cord"></canvas></div>
                                <div class="balloon-rig" id="balloon-wrapper">
                                    <div class="balloon-body" id="balloon-body">
                                        ${BalloonRubber.art()}
                                    </div>
                                </div>
                                <div class="balloon-knot" id="balloon-knot">
                                    ${BalloonRubber.knot()}
                                </div>
                            </div>

                            <div class="balloon-figure" id="balloon-figure" aria-hidden="true"><span class="balloon-figure-line" id="balloon-figure-line"><span class="balloon-figure-number" id="balloon-figure-number"><span id="balloon-multiplier">1,00</span><span class="balloon-roll"><span class="balloon-roll-lines" id="balloon-roll"></span></span></span><span class="balloon-figure-x">×</span></span></div>

                            <div class="balloon-debris" id="balloon-debris" aria-hidden="true"></div>
                            <div class="balloon-stake" id="balloon-stake">
                                <span class="balloon-stake-word">Ставка</span>
                                <span class="balloon-stake-amount" id="balloon-stake-amount"></span>
                            </div>
                        </div>

                        <p class="balloon-rules">
                            <span class="balloon-rule balloon-rule-step">+${this.app.formatMultiplier(BALLOON_MULT_STEP)} за нажатие</span>
                            <span class="balloon-rule balloon-rule-limit">На ${BALLOON_MAX_MULT}× заберём за вас</span>
                        </p>
                        <span class="balloon-live" id="balloon-live" aria-live="polite"></span>
                    </section>
                </div>

                <!-- Прибор под полем: показатели или итог, настройка и кнопки -->
                <div class="game-console">
                    <!-- Показатели партии -->
                    <div class="stats-bar hidden" id="balloon-stats-bar">
                        <div class="kpi">
                            <span class="kpi-label">Можно забрать</span>
                            <span class="kpi-value balloon-take"><span id="balloon-take-sum"></span><span class="balloon-sum-mark" id="balloon-take-mark"></span></span>
                        </div>
                        <div class="kpi-sep"></div>
                        <div class="kpi">
                            <span class="kpi-label">Дальше</span>
                            <span class="kpi-value balloon-next"><span id="balloon-next-sum"></span><span class="balloon-sum-mark" id="balloon-next-mark"></span></span>
                        </div>
                        <div class="kpi-sep"></div>
                        <div class="kpi">
                            <span class="kpi-label">Шанс лопнуть</span>
                            <span class="kpi-value balloon-chance" id="balloon-chance"></span>
                        </div>
                    </div>

                    <!-- Итог партии: живёт до следующей партии -->
                    <div class="balloon-result-slot" id="balloon-result-slot"></div>

                    <!-- Настройка перед партией -->
                    <div class="balloon-setup-section panel" id="balloon-setup-section">
                        <div class="form-head">
                            <span class="form-title">Новая игра</span>
                            ${this.app.renderCurrencySwitch()}
                        </div>
                        ${this.app.renderAmountRow('balloon')}
                        <!-- Быстрые суммы свои у каждой валюты, их рисует _applyCurrency -->
                        <div class="chips" id="balloon-quick-bets"></div>
                    </div>

                    <!-- Кнопки созданы заранее и переключаются классом hidden -->
                    <div class="game-dock" id="balloon-action-container">
                        <button type="button" class="btn-main" id="balloon-start-btn">
                            <span class="btn-text" id="balloon-start-text"></span>
                        </button>
                        <button type="button" class="btn-main hidden" id="balloon-pump-btn">
                            <span class="btn-text balloon-pump-text">
                                <span class="balloon-pump-word">Надуть</span>
                                <span class="balloon-pump-wait" id="balloon-pump-wait" aria-hidden="true">Надуваем</span>
                            </span>
                        </button>
                        <button type="button" class="btn-main cashout-btn hidden" id="balloon-cashout-btn" disabled>
                            <span class="btn-text is-stacked" id="balloon-cashout-text">Забрать</span>
                        </button>
                    </div>
                </div>
            </div>
        `;
    }

    /**
     * Шкала тем же языком, что у графика Краша: волоски через поле и тихие подписи в колонке слева. Подписаны старт,
     * смена цвета на 2× и 10×, чётные между ними и предел, на нечётных только засечка. На рейке цветом то, что уже пройдено.
     */
    _scaleHTML() {
        let html = '<i class="balloon-rail"><i class="balloon-rail-fill"></i></i>';
        for (let value = 1; value < BALLOON_MAX_MULT; value++) {
            const offset = value - 1;
            html += value === 1 || value % 2 === 0
                ? `<i class="balloon-grid" style="--m: ${offset}"></i><span class="balloon-tick-label" data-m="${offset}" style="--m: ${offset}">${value}×</span>`
                : `<i class="balloon-tick" style="--m: ${offset}"></i>`;
        }
        return `${html}
            <i class="balloon-limit"></i>
            <span class="balloon-tick-label" data-m="${BALLOON_MAX_MULT - 1}" style="--m: ${BALLOON_MAX_MULT - 1}">${BALLOON_MAX_MULT}×</span>`;
    }

    _cacheElements(container) {
        const byId = (id) => container.querySelector(`#${id}`);
        this.elements = {
            scroll: byId('balloon-scroll'),
            field: byId('balloon-area'),
            gameConsole: container.querySelector('.game-console'),
            frame: byId('balloon-frame'),
            flinch: byId('balloon-flinch'),
            level: byId('balloon-level'),
            tether: byId('balloon-tether'),
            string: byId('balloon-string'),
            cord: byId('balloon-cord'),
            rig: byId('balloon-wrapper'),
            body: byId('balloon-body'),
            knot: byId('balloon-knot'),
            gloom: container.querySelector('.balloon-gloom'),
            lamp: container.querySelector('.balloon-lamp'),
            umbra: container.querySelector('.balloon-umbra'),
            table: container.querySelector('.balloon-table'),
            tableDusk: container.querySelector('.balloon-table-dusk'),
            poolSoft: container.querySelector('.balloon-pool-soft'),
            poolHard: container.querySelector('.balloon-pool-hard'),
            shadow: container.querySelector('.balloon-shadow'),
            railFill: container.querySelector('.balloon-rail-fill'),
            stakePose: container.querySelector('.balloon-stake-pose'),
            art: container.querySelector('.balloon-art'),
            gloss: container.querySelector('.balloon-gloss'),
            multiplier: byId('balloon-multiplier'),
            roll: byId('balloon-roll'),
            figure: byId('balloon-figure'),
            figureLine: byId('balloon-figure-line'),
            figureNumber: byId('balloon-figure-number'),
            figureX: container.querySelector('.balloon-figure-x'),
            scaleLabels: container.querySelectorAll('.balloon-tick-label'),
            takeSum: byId('balloon-take-sum'),
            takeMark: byId('balloon-take-mark'),
            nextSum: byId('balloon-next-sum'),
            nextMark: byId('balloon-next-mark'),
            debris: byId('balloon-debris'),
            stake: byId('balloon-stake'),
            stakeMark: byId('balloon-stake-mark'),
            stakeItem: byId('balloon-stake-item'),
            stakeShadow: byId('balloon-stake-shadow'),
            stakeAmount: byId('balloon-stake-amount'),
            live: byId('balloon-live'),
            statsBar: byId('balloon-stats-bar'),
            chance: byId('balloon-chance'),
            resultSlot: byId('balloon-result-slot'),
            setupSection: byId('balloon-setup-section'),
            amountRow: byId('balloon-amount-row'),
            betInput: byId('balloon-bet-amount'),
            inputCurrency: byId('balloon-input-currency'),
            quickBets: byId('balloon-quick-bets'),
            halfBtn: byId('balloon-btn-half'),
            doubleBtn: byId('balloon-btn-double'),
            startBtn: byId('balloon-start-btn'),
            startText: byId('balloon-start-text'),
            pumpBtn: byId('balloon-pump-btn'),
            pumpWait: byId('balloon-pump-wait'),
            cashoutBtn: byId('balloon-cashout-btn'),
            cashoutText: byId('balloon-cashout-text'),
        };
    }

    _bindEvents() {
        // Кнопки создаются один раз и дальше только переключаются классом hidden
        this.elements.startBtn.addEventListener('click', () => this._handleStartClick());
        this.elements.pumpBtn.addEventListener('click', () => this._tapPump());
        this.elements.cashoutBtn.addEventListener('click', () => this._cashout());

        // Шар отвечает уже на касание, запрос уходит только по нажатию: съехавший палец ничего не надувает
        this.elements.pumpBtn.addEventListener('pointerdown', () => this._pressPump(), { passive: true });
        this.elements.pumpBtn.addEventListener('pointerup', () => this._liftPump(60), { passive: true });
        this.elements.pumpBtn.addEventListener('pointercancel', () => this._liftPump(0), { passive: true });
        this.elements.pumpBtn.addEventListener('pointerleave', (e) => {
            if (e.pointerType === 'mouse') this._liftPump(0);
        }, { passive: true });
        // Зажатый Enter повторял бы нажатие сам
        this.elements.pumpBtn.addEventListener('keydown', (e) => {
            if (e.repeat) e.preventDefault();
        });

        // Все кнопки панели отзываются одинаково, главная сразу под пальцем и сильнее. У «Надуть» отклик свой, он зависит от высоты шара
        this.elements.gameConsole.addEventListener('click', (e) => {
            if (e.target.closest('.stepper, .chip')) this.app._hapticSelection();
        });
        this.elements.gameConsole.addEventListener('pointerdown', (e) => {
            // Палец добивает серию по кнопке, которая пока не реагирует: отвечать ему нечем
            if (performance.now() < this._ignoreStartUntil) return;
            if (e.target.closest('.btn-main:not(:disabled):not(#balloon-pump-btn)')) this.app.vibrate('medium');
        }, { passive: true });

        // Bet adjust
        this.elements.halfBtn.addEventListener('click', () => this._adjustBet(0.5));
        this.elements.doubleBtn.addEventListener('click', () => this._adjustBet(2));
        this.amount = this.app.createAmountField(this.elements.amountRow, () => this._syncBet());

        // Quick bets: кнопки перерисовываются при смене валюты, поэтому делегирование
        this.elements.quickBets.addEventListener('click', (e) => {
            const btn = e.target.closest('.balloon-quick-bet-btn');
            if (!btn) return;
            const amount = btn.dataset.amount;
            if (amount === 'max') this._setBetMax();
            else this._setBet(parseFloat(amount));
            this._syncBet();
        });
    }

    // ===================================
    //  Actions
    // ===================================

    _handleStartClick() {
        if (performance.now() < this._ignoreStartUntil || this.isProcessing) return;
        if (this.phase === 'setup') {
            this._startGame();
        } else if (this.phase === 'ended') {
            this._newGame();
        }
    }

    async _startGame() {
        const betAmount = this._betValue();
        const currency = this.app.currency;

        if (this._betProblem(betAmount)) {
            this._syncBet();
            return;
        }

        this.isProcessing = true;
        this.elements.startBtn.disabled = true;
        this.elements.startBtn.classList.add('is-busy');
        this._goLive();

        try {
            const response = await fetch(`${BALLOON_API_URL}/api/balloon/start`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `TelegramWebApp ${this.tg.initData}`
                },
                body: JSON.stringify({ bet_amount: betAmount, currency })
            });

            const result = await response.json();

            // Ушли с экрана: партия осталась на сервере, вход в игру её восстановит
            if (!this.mounted) {
                if (result.success) this.app.updateBalance(result.new_balance, result.currency || currency);
                return;
            }

            if (result.success) {
                this.gameId = result.game_id;
                this.currency = result.currency || currency;
                this.betAmount = betAmount;
                this.pumps = 0;
                this.currentMultiplier = result.current_multiplier;
                this.potentialPayout = result.potential_payout;
                this.nextMultiplier = result.next_multiplier;
                this.popChance = result.pop_chance;

                this.app.lockCurrency(this.currency);
                this.app.updateBalance(result.new_balance, this.currency);
                this.phase = 'playing';
                this._ignorePumpUntil = performance.now() + BALLOON_PUMP_GUARD;
                this._enterPlayingState();

                this.app.vibrate('medium');
            } else {
                // Ставка могла пройти, а ответ потеряться: партия уже идёт, и её надо показать
                const restored = await this._checkActiveGame();
                if (!this.mounted) return;
                if (!restored) {
                    this.app.showNotification(result.error || result.detail || 'Партия не началась', 'error');
                }
            }
        } catch (error) {
            console.error('[Balloon] Start error:', error);
            if (!this.mounted) return;
            this.app.showNotification('Нет ответа сервера. Проверьте баланс и попробуйте снова', 'error');
        }

        this.isProcessing = false;
        this.elements.startBtn.classList.remove('is-busy');
        this._syncBet();
    }

    /** Можно ли сейчас надувать: идёт партия, вывод не начат, защита после старта прошла. */
    _canPump() {
        return this.phase === 'playing'
            && Boolean(this.gameId)
            && !this._cashoutNext
            && (!this.isProcessing || this._pumping)
            && performance.now() >= this._ignorePumpUntil;
    }

    /** Палец коснулся кнопки: шар и вибрация отвечают сразу, результата это не обещает. */
    _pressPump() {
        if (!this._canPump() || this._waiting) return;
        this._pumpHaptic(this._tension() < 0.5 ? 'light' : 'medium');
        this._playBreath();
    }

    /** Палец ушёл, а запроса нет: нажатие не состоялось, шар выдыхает без роста. */
    _liftPump(delay) {
        clearTimeout(this._liftTimer);
        this._liftTimer = setTimeout(() => {
            if (this.mounted && !this._pumping) this._releaseBreath();
        }, delay);
    }

    /**
     * Нажатие. Запросы идут по одному, как и шли. Нажатие во время запроса не копится и не теряется:
     * ждёт ответа одно, самое свежее. Перестал жать, и после ответа уйдёт самое большее ещё один надув.
     * Когда на кнопке уже видно ожидание, нажатие не считается: это нетерпение, а не второй надув.
     */
    _tapPump() {
        if (!this._canPump()) return;
        const now = performance.now();
        if (now - this._lastTapAt < BALLOON_TAP_GAP) return;
        this._lastTapAt = now;

        if (!this._pumping) this._pump();
        else if (!this._waiting) this._nextTapAt = now;
    }

    /** Что игрок успел нажать, пока шёл запрос: «Забрать» важнее, а устаревшее нажатие не считается. */
    _afterPump() {
        const tapAt = this._nextTapAt;
        const cashout = this._cashoutNext;
        this._nextTapAt = 0;
        this._cashoutNext = false;
        if (this.phase !== 'playing') return;

        if (cashout) this._cashout();
        else if (tapAt && performance.now() - tapAt <= BALLOON_TAP_KEEP) this._pump();
    }

    /** «Забрать» во время запроса надува: нажатие не теряется, вывод уйдёт сразу после ответа, если шар цел. */
    _holdCashout() {
        const { cashoutBtn, pumpBtn } = this.elements;
        this._cashoutNext = true;
        this._nextTapAt = 0;
        cashoutBtn.disabled = true;
        cashoutBtn.classList.add('is-busy');
        pumpBtn.disabled = true;
    }

    async _pump() {
        this.isProcessing = true;
        this._pumping = true;
        const sentAt = performance.now();
        const tension = this._tension();

        // Вдох держится до ответа. Рост и хлопок только по нему
        this._playBreath();
        this._watchWait();

        try {
            const response = await fetch(`${BALLOON_API_URL}/api/balloon/pump`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `TelegramWebApp ${this.tg.initData}`
                },
                body: JSON.stringify({ game_id: this.gameId })
            });

            const result = await response.json();

            // Ушли с экрана: деньги учитываем, интерфейса уже нет
            const leftScreen = () => {
                if (this.mounted) return false;
                if (result.success && result.auto_cashout) this.app.updateBalance(result.new_balance, this.currency);
                return true;
            };
            if (leftScreen()) return;

            const hold = BalloonBounce.mix(BALLOON_HOLD, tension) - (performance.now() - sentAt);
            if (hold > 0) await new Promise(done => setTimeout(done, hold));
            if (leftScreen()) return;
            this._endWait();

            if (response.status === 429) {
                // Сервер просит реже, до игры запрос не дошёл: партия та же, спрашивать о ней нечего
                this._dropPumpTap();
                this.app.showNotification(result.detail || 'Слишком часто, нажмите через секунду', 'error');
            } else if (!result.success) {
                this._dropPumpTap();
                await this._handleRefusal(result.error || result.detail || 'Шар не надулся, нажмите ещё раз');
            } else if (result.popped) {
                // Шарик лопнул
                this.pumps = result.pumps;
                this.app.unlockCurrency();
                this._finishRound({
                    win: false,
                    multiplier: result.pop_at_multiplier ?? this.nextMultiplier ?? this.currentMultiplier,
                    amount: this.betAmount,
                });
            } else {
                // Шарик цел - обновляем UI
                const crossedWhole = Math.floor(result.current_multiplier + 1e-6) > Math.floor(this.currentMultiplier + 1e-6);
                const from = this.currentMultiplier;
                this.pumps = result.pumps;
                this.currentMultiplier = result.current_multiplier;
                this.potentialPayout = result.potential_payout;
                this.nextMultiplier = result.next_multiplier ?? null;
                this.popChance = result.pop_chance ?? null;

                this._renderBalloon({ figure: false });
                this._renderStats();
                this._updateCashoutButton();
                this._syncPumpWeight();
                this._playPuff();
                this._rollFigure(from, this.currentMultiplier);
                this._sway();
                this._feelPump(crossedWhole);

                if (result.game_over && result.auto_cashout) {
                    // Достигли максимума - авто-кешаут
                    this.app.updateBalance(result.new_balance, this.currency);
                    this.app.unlockCurrency();
                    this._finishRound({ win: true, multiplier: this.currentMultiplier, amount: result.payout });
                }
            }
        } catch (error) {
            console.error('[Balloon] Pump error:', error);
            if (!this.mounted) return;
            this._endWait();
            this._dropPumpTap();
            this.app.showNotification('Нет ответа сервера. Нажмите ещё раз', 'error');
        }

        this.isProcessing = false;
        this._pumping = false;
        this._afterPump();
        this._preparePop();
    }

    /** Ответа по делу не будет: шар выдыхает, а нажатие, сделанное до этого, не надует его само. */
    _dropPumpTap() {
        this._nextTapAt = 0;
        this._releaseBreath();
    }

    async _cashout() {
        if (this._pumping) {
            this._holdCashout();
            return;
        }
        if (this.phase !== 'playing' || !this.gameId || this.isProcessing) return;
        if (this.pumps === 0) return;

        this.isProcessing = true;

        // Блокируем кнопки (используем кешированные ссылки)
        const { cashoutBtn, pumpBtn } = this.elements;
        cashoutBtn.disabled = true;
        cashoutBtn.classList.add('is-busy');
        pumpBtn.disabled = true;
        this._liftoff.pullTug();

        try {
            const response = await fetch(`${BALLOON_API_URL}/api/balloon/cashout`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `TelegramWebApp ${this.tg.initData}`
                },
                body: JSON.stringify({ game_id: this.gameId })
            });

            const result = await response.json();

            if (!this.mounted) {
                if (result.success) this.app.updateBalance(result.new_balance, this.currency);
                return;
            }

            if (result.success) {
                this.app.updateBalance(result.new_balance, this.currency);
                this.app.unlockCurrency();
                this._finishRound({
                    win: true,
                    multiplier: result.multiplier ?? this.currentMultiplier,
                    amount: result.payout,
                });
            } else {
                this._liftoff.dropTug();
                await this._handleRefusal(result.error || result.detail || 'Выигрыш не забран, нажмите ещё раз');
                if (!this.mounted) return;
                if (this.phase === 'playing') this._setPlayingButtons();
            }
        } catch (error) {
            console.error('[Balloon] Cashout error:', error);
            if (!this.mounted) return;
            this.app.showNotification('Нет ответа сервера. Нажмите ещё раз', 'error');
            this._liftoff.dropTug();
            this._setPlayingButtons();
        }

        this.isProcessing = false;
    }

    /**
     * Сервер отказал в ходе. Партия могла закрыться без клиента: по таймауту или
     * ответ на прошлый ход потерялся. Спрашиваем у сервера, что с ней. Если её
     * больше нет, показываем итог и возвращаем игрока к настройке, иначе он
     * остался бы на кнопках, которые всегда отказывают.
     */
    async _handleRefusal(message) {
        let active = null;
        try {
            const response = await fetch(`${BALLOON_API_URL}/api/balloon/active`, {
                headers: {
                    'Authorization': `TelegramWebApp ${this.tg.initData}`
                }
            });
            // Отказ здесь, например лимит запросов, про партию ничего не говорит
            if (response.ok) active = await response.json();
        } catch (error) {
            console.error('[Balloon] Check after refusal error:', error);
        }
        if (!this.mounted) return;

        if (!active) {
            this.app.showNotification(message, 'error');
            return;
        }

        if (active.game && active.game.game_id === this.gameId) {
            this.app.showNotification(message, 'error');
            this._adoptGame(active.game);
            return;
        }

        if (active.closed) {
            this.app.showClosedGames([active.closed], active.balances);
        } else {
            if (active.balances) this.app.setBalances(active.balances);
            this.app.showNotification('Партия уже закрыта, баланс обновлён', 'info');
        }

        if (active.game) {
            this._adoptGame(active.game);
        } else {
            this.app.unlockCurrency();
            this._newGame();
        }
    }

    /** Партия с сервера: при входе в игру и после отказа. */
    _adoptGame(game) {
        this.gameId = game.game_id;
        this.currency = game.currency || this.app.currency;
        this.app.lockCurrency(this.currency);
        this.betAmount = game.bet;
        this.pumps = game.pumps;
        this.currentMultiplier = game.current_multiplier;
        this.potentialPayout = game.potential_payout;
        this.nextMultiplier = game.next_multiplier ?? null;
        this.popChance = game.pop_chance ?? null;

        this.phase = 'playing';
        this._enterPlayingState({ instant: true });
    }

    _newGame() {
        this.phase = 'setup';
        this.gameId = null;
        this.pumps = 0;
        this.currentMultiplier = 1.0;
        this.potentialPayout = 0;
        this.nextMultiplier = null;
        this.popChance = null;
        this.outcome = null;
        this.isProcessing = false;

        this._clearTimers();
        this._cancelEffects();
        this._stopPumpMotion();
        this._dropPop();

        const { field, setupSection, statsBar, resultSlot, tether } = this.elements;

        this._flipField(() => {
            field.dataset.phase = 'setup';
            setupSection.classList.remove('hidden');
            statsBar.classList.add('hidden');
            statsBar.classList.remove('is-ended');
            this.app.clearResult(resultSlot);
        });

        if (field.dataset.outcome === 'loss' && !this._still()) {
            field.classList.add('is-edge-fading');
            this._later(() => field.classList.remove('is-edge-fading'), BALLOON_FX_SLOW);
        }
        delete field.dataset.outcome;
        this._clearDebris();
        this._liftoff.reset();

        // Новый шар сразу маленький и поднимается от ставки: без перехода от размера прошлого
        tether.hidden = false;
        this._renderBalloon({ instant: true });
        this._liftoff.arrive();

        // Переключаем кнопки на setup-состояние
        this.elements.pumpBtn.classList.add('hidden');
        this.elements.cashoutBtn.classList.add('hidden');
        this.elements.cashoutBtn.classList.remove('is-busy');
        this.elements.startBtn.classList.remove('hidden');
        this._ignoreStartUntil = performance.now() + 400;
        this._syncBet();
    }

    /** Есть ли на сервере идущая партия; если есть, продолжаем её. */
    async _checkActiveGame() {
        try {
            const response = await fetch(`${BALLOON_API_URL}/api/balloon/active`, {
                headers: {
                    'Authorization': `TelegramWebApp ${this.tg.initData}`
                }
            });

            const result = await response.json();
            if (!this.mounted) return false;
            this.app.showClosedGames(result.closed ? [result.closed] : [], result.balances);
            if (result.success && result.game) {
                this._adoptGame(result.game);
                return true;
            }
            // Закрытая партия могла изменить баланс, а с ним и то, проходит ли сумма
            this._syncBet();
        } catch (error) {
            console.error('[Balloon] Check active game error:', error);
        }
        return false;
    }

    // ===================================
    //  UI State Transitions
    // ===================================

    /** Постоянные слои поля, см. конец balloon.css. Пока партий не было, экран стоит и держать их незачем. */
    _goLive() {
        if (this.app.perfLow) return;
        this.elements.field.classList.add('is-live');
        this._bakeLight();
    }

    /**
     * Свет, тени и вспышка резины стоят в своих слоях постоянно, и градиентом брали бы видеопамять почти на три поля. Деталей в них нет, поэтому те же градиенты
     * из balloon.css лежат маленькой картинкой. До первой партии, на perf-low и без нужных API работает CSS.
     */
    _bakeLight() {
        const { field, gloom, lamp, umbra, tableDusk, poolSoft, poolHard, shadow } = this.elements;
        const geometry = this._geometry;
        if (!geometry || !field?.classList.contains('is-live') || typeof OffscreenCanvas !== 'function') return;
        const { width, height, bw, bh, knot, cx, floor } = geometry;
        const key = `${width}|${height}|${bw}`;
        if (key === this._lightKey) return;
        this._lightKey = key;

        const bake = (element, boxWidth, boxHeight, draw) => {
            const canvas = BalloonRubber.stamp(Math.ceil(boxWidth / BALLOON_LIGHT_STEP), Math.ceil(boxHeight / BALLOON_LIGHT_STEP), (ctx) => {
                ctx.setTransform(ctx.canvas.width / boxWidth, 0, 0, ctx.canvas.height / boxHeight, 0, 0);
                draw(ctx);
            });
            canvas.className = 'balloon-light';
            element.replaceChildren(canvas);
            element.classList.add('is-baked');
        };
        // radial-gradient(closest-side, ...) на весь элемент
        const bakeGlow = (element, boxWidth, boxHeight, stops) => bake(element, boxWidth, boxHeight, ctx => (
            balloonGlow(ctx, boxWidth, boxHeight, boxWidth / 2, boxHeight / 2, boxWidth / 2, boxHeight / 2, stops)
        ));

        bake(gloom, width, height, ctx => balloonGlow(ctx, width, height, cx, height * 0.46, width * 0.7, height * 0.56, [
            [0.3, 'rgba(0, 0, 0, 0)'],
            [1, 'rgba(0, 0, 0, 0.66)'],
        ]));

        bakeGlow(umbra, bw * 1.1, knot + bh * 0.3, [
            [0, 'rgba(0, 0, 0, 0.62)'],
            [0.5, 'rgba(0, 0, 0, 0.5)'],
            [1, 'rgba(0, 0, 0, 0)'],
        ]);
        bakeGlow(this._bounce.flash, bw * 0.74, bh * 0.625, [
            [0, 'rgba(255, 255, 255, 0.9)'],
            [1, 'rgba(255, 255, 255, 0)'],
        ]);
        bakeGlow(shadow, bw * 1.04, bw * 0.3, [
            [0, 'rgba(0, 0, 0, 0.92)'],
            [0.52, 'rgba(0, 0, 0, 0.78)'],
            [0.8, 'rgba(0, 0, 0, 0.3)'],
            [1, 'rgba(0, 0, 0, 0)'],
        ]);
        bakeGlow(poolSoft, width * 1.1, floor, [
            [0, 'rgba(255, 255, 255, 0.2)'],
            [0.52, 'rgba(255, 255, 255, 0.11)'],
            [0.82, 'rgba(255, 255, 255, 0.03)'],
            [1, 'rgba(255, 255, 255, 0)'],
        ]);
        bakeGlow(poolHard, width * 1.1, floor, [
            [0, 'rgba(255, 255, 255, 0.17)'],
            [0.7, 'rgba(255, 255, 255, 0.13)'],
            [0.88, 'rgba(255, 255, 255, 0.05)'],
            [1, 'rgba(255, 255, 255, 0)'],
        ]);
        bake(tableDusk, width, floor, (ctx) => {
            balloonGlow(ctx, width, floor, cx, floor * 0.46, width * 0.58, floor, [
                [0.66, 'rgba(0, 0, 0, 0)'],
                [1, 'rgba(0, 0, 0, 0.72)'],
            ]);
            const edge = ctx.createLinearGradient(0, floor, 0, 0);
            [[0, 0.78], [0.3, 0.42], [0.62, 0]].forEach(([offset, alpha]) => edge.addColorStop(offset, `rgba(0, 0, 0, ${alpha})`));
            ctx.fillStyle = edge;
            ctx.fillRect(0, 0, width, floor);
        });

        if (!('createConicGradient' in CanvasRenderingContext2D.prototype)) return;
        const lampWidth = width * 1.7;
        bake(lamp, lampWidth, height, (ctx) => {
            const beam = ctx.createConicGradient(Math.PI / 2, lampWidth / 2, -80);
            [[0, 0.05], [10, 0.04], [21, 0], [339, 0], [350, 0.04], [360, 0.05]].forEach(([angle, alpha]) => beam.addColorStop(angle / 360, `rgba(255, 255, 255, ${alpha})`));
            ctx.fillStyle = beam;
            ctx.fillRect(0, 0, lampWidth, height);
            balloonGlow(ctx, lampWidth, height, lampWidth / 2, height * 0.38, lampWidth * 0.46, height * 0.42, [
                [0, 'rgba(255, 255, 255, 0.1)'],
                [0.56, 'rgba(255, 255, 255, 0.04)'],
                [1, 'rgba(255, 255, 255, 0)'],
            ]);
            balloonGlow(ctx, lampWidth, height, lampWidth / 2, height - floor, lampWidth * 0.24, 72, [
                [0, 'rgba(255, 255, 255, 0.055)'],
                [1, 'rgba(255, 255, 255, 0)'],
            ]);
        });
    }

    _enterPlayingState({ instant = false } = {}) {
        const { field, setupSection, statsBar, resultSlot } = this.elements;

        this._goLive();
        this._flipField(() => {
            field.dataset.phase = 'playing';
            setupSection.classList.add('hidden');
            statsBar.classList.remove('hidden');
            this.app.clearResult(resultSlot);
        });

        this._renderBalloon({ instant });
        this._renderStats();
        this._renderStake();
        this._setPlayingButtons();
        this._syncPumpWeight();
        // Ставка принята: шар впервые дёргает нить. Возврат в идущую партию ничего не дёргает
        if (!instant && !this._still()) this._tugStake(4, 4);
        this._preparePop();
    }

    _setPlayingButtons() {
        // Скрываем start, показываем pump + cashout
        this.elements.startBtn.classList.add('hidden');
        this.elements.pumpBtn.classList.remove('hidden');
        this.elements.pumpBtn.disabled = false;
        this.elements.cashoutBtn.classList.remove('hidden');
        this._updateCashoutButton();
    }

    _setEndedButtons() {
        // Скрываем pump + cashout, показываем start как "Новая игра"
        this.elements.pumpBtn.classList.add('hidden');
        this.elements.cashoutBtn.classList.add('hidden');
        this.elements.cashoutBtn.classList.remove('is-busy');
        this.elements.startBtn.classList.remove('hidden');
        this.elements.startText.textContent = 'Новая игра';
        this.elements.startBtn.disabled = false;
    }

    _updateCashoutButton() {
        const { cashoutBtn, cashoutText } = this.elements;
        if (!cashoutBtn || !cashoutText) return;

        cashoutBtn.classList.remove('is-busy');
        if (this.pumps === 0) {
            cashoutBtn.disabled = true;
            cashoutText.textContent = 'Забрать';
            return;
        }

        // Выпадает в сокращение только там, где сумма уже не помещается
        const full = this.app.formatFixed(this.potentialPayout);
        const amount = full.length > 10 ? this.app.formatCompact(this.potentialPayout) : full;
        cashoutBtn.disabled = false;
        // В партии меняются только цифры: разметка со знаком валюты стоит на месте
        if (cashoutText.dataset.currency !== this.currency || !this._cashoutSum?.isConnected) {
            cashoutText.dataset.currency = this.currency;
            cashoutText.innerHTML = `<span class="btn-label">Забрать</span> <span class="btn-value"><span class="cashout-amount"></span> ${this.app.currencyGlyph(this.currency)}</span>`;
            this._cashoutLabel = cashoutText.querySelector('.btn-label');
            this._cashoutSum = cashoutText.querySelector('.cashout-amount');
        }
        balloonWrite(this._cashoutLabel, 'Забрать');
        balloonWrite(this._cashoutSum, amount);
    }

    /** Партия кончилась: сразу кнопка и анимация, итог чуть позже, чтобы не перебивать хлопок. */
    _finishRound(outcome) {
        // Предел: партия закрыта, но поле ещё на вдох стоит как в партии. Всё начнётся разом, когда шар отпустят
        if (this._liftoff.needsHold(outcome)) {
            this._liftoff.hold(outcome);
            return;
        }

        const { field, statsBar, cashoutBtn } = this.elements;
        const keyWidth = outcome.win ? cashoutBtn.offsetWidth : 0;

        // Хлопок начинается с покоя, а вывод не обрывает отдачу: шар улетает, ещё дрожа
        this._stopPumpMotion({ settle: outcome.win });
        this.phase = 'ended';
        this.outcome = outcome;
        this.nextMultiplier = null;
        this.popChance = null;

        field.dataset.phase = 'ended';
        field.dataset.outcome = outcome.win ? 'win' : 'loss';
        statsBar.classList.add('is-ended');
        this._setEndedButtons();
        this._ignoreStartUntil = performance.now() + 600;

        if (outcome.win) {
            this._dropPop();
            this._liftoff.play(outcome, keyWidth);
            this._dropStake();
        } else {
            this._animatePop(outcome);
        }

        const delay = this._still() ? 0 : (outcome.win ? BALLOON_FX_FAST : BALLOON_POP_RESULT);
        this._later(() => this._showOutcome(), delay);
    }

    /** Нить отпустили: ставка падает на стол переходом из balloon.css и чуть подскакивает от удара. При хлопке её подбрасывает сам pop.js. */
    _dropStake() {
        const pull = this._pull ?? 0;
        if (this._still() || pull < 0.05) return;
        const hop = 2 + 3 * pull;
        this._stakeMove.stop();
        this._stakeTurn.stop();
        this._track(this.elements.stakeItem.animate([
            { transform: 'none' },
            { transform: 'none', offset: 0.5 },
            { transform: `translateY(${-hop}px) rotate(3deg)`, offset: 0.7 },
            { transform: 'none' },
        ], { duration: BALLOON_FX_SLOW * 2, easing: this._ease }));
    }

    /** Итог на месте показателей. */
    _showOutcome() {
        const { statsBar, resultSlot } = this.elements;
        const { win, multiplier, amount } = this.outcome;

        let note = `Лопнул на ${this.app.formatMultiplier(multiplier)}`;
        if (win) {
            note = multiplier >= BALLOON_MAX_MULT
                ? `На ${BALLOON_MAX_MULT}× забрали за вас`
                : `${this.app.formatMultiplier(multiplier)} за ${this.pumps} ${this._getPumpWord(this.pumps)}`;
        }

        this._flipField(() => {
            statsBar.classList.add('hidden');
            statsBar.classList.remove('is-ended');
            this.app.renderResult(resultSlot, { win, amount, currency: this.currency, note });
        });
    }

    // ===================================
    //  Поле: геометрия
    // ===================================

    _observeField() {
        if (typeof ResizeObserver === 'undefined') return;
        this._fieldObserver = new ResizeObserver(() => this._measureField());
        this._fieldObserver.observe(this.elements.scroll);
    }

    /**
     * Рисунок считается от высоты поля в партии и не меняется между фазами:
     * панель ставки срезает только верх шкалы, поэтому шар не перестраивается
     * при старте. Лишняя высота уходит в нитку, шар упирается в ширину поля.
     */
    _measureField() {
        const { scroll, field, frame, betInput, setupSection, statsBar, resultSlot } = this.elements;
        if (!scroll || !field) return;
        // Клавиатура сжала экран на время ввода суммы: рисунок не трогаем
        if (document.activeElement === betInput && this._geometry) return;

        const style = getComputedStyle(scroll);
        const inner = scroll.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
        // Показатели и итог одной высоты, поле в партии и после неё одно. В панели виден один из этих блоков, скрытые дают 0
        const metrics = parseFloat(style.getPropertyValue('--metrics-h')) || 60;
        // Форма на выходе ещё видна, но в раскладке её уже нет: её высота подняла бы шкалу выше края поля
        const form = setupSection.classList.contains('hidden') ? 0 : setupSection.offsetHeight;
        const shown = Math.max(form, statsBar.offsetHeight, resultSlot.offsetHeight);

        const border = field.offsetHeight - field.clientHeight;
        const width = field.clientWidth;
        const height = inner + shown - metrics - border;
        if (width <= 0 || height <= 0) return;

        const top = isLowScreen() ? BALLOON_TOP_LOW : BALLOON_TOP;
        const knotMin = BALLOON_TABLE_H + BALLOON_STRING_MIN + BALLOON_KNOT_H;
        const bh = Math.max(120, Math.min(
            (height - top - knotMin) / BALLOON_CROWN,
            (width - BALLOON_SCALE_W - BALLOON_RIGHT) * (BALLOON_VIEW_H / BALLOON_VIEW_W),
        ));
        const bw = bh * (BALLOON_VIEW_W / BALLOON_VIEW_H);
        const knot = height - top - bh * BALLOON_CROWN;
        const cx = BALLOON_SCALE_W + (width - BALLOON_SCALE_W - BALLOON_RIGHT) / 2;
        const y1 = knot + bh * BALLOON_MIN_SCALE * BALLOON_CROWN;
        const per = (bh * (1 - BALLOON_MIN_SCALE) * BALLOON_CROWN) / (BALLOON_MAX_MULT - 1);
        const stringY = BALLOON_TABLE_H / 2 + 16;

        // --floor-h в balloon.css
        const floor = Math.max(BALLOON_TABLE_H + 24, bw * 0.34);
        const geometry = { width, height, bw, bh, knot, cx, y1, per, stringY, floor };
        // Смена фазы тоже приводит сюда, а рисунок тот же: заготовка хлопка остаётся в силе
        if (JSON.stringify(geometry) !== JSON.stringify(this._geometry)) this._geometry = geometry;
        this._bakeLight();
        this._preparePop();
        this._cord.fit(knot - stringY);

        const set = (name, value) => frame.style.setProperty(name, `${value.toFixed(2)}px`);
        set('--frame-h', height);
        set('--table-h', BALLOON_TABLE_H);
        set('--bw', bw);
        set('--bh', bh);
        set('--knot', knot);
        set('--cx', cx);
        set('--y1', y1);
        set('--per', per);
        set('--string-y', stringY);
        set('--string-h', knot - stringY);
        set('--scale-w', BALLOON_SCALE_W);
        // Сколько кадра срезано сверху: шкала гаснет к этому краю, а не обрывается на половине подписи
        set('--frame-cut', Math.max(0, height - field.clientHeight));
        // Подпись либо целиком ниже зоны гашения, либо её нет
        const labelsTop = field.clientHeight - BALLOON_LABEL_ROOM;
        this.elements.scaleLabels.forEach(label => label.classList.toggle('is-cut', y1 + per * Number(label.dataset.m) > labelsTop));

        // У предела число заходит на подсказку в том же углу: она гаснет заранее, с этого множителя
        this._ruleYieldsAt = BALLOON_MAX_MULT - (this.elements.figure.offsetHeight * 0.84) / per;
        this._renderBalloon({ instant: true });
    }

    _scaleFor(multiplier) {
        return BALLOON_MIN_SCALE + (1 - BALLOON_MIN_SCALE) * this._progressFor(multiplier);
    }

    /** Размер шара, толщина латекса и линия уровня для множителя. */
    _renderBalloon({ multiplier = this.outcome?.multiplier ?? this.currentMultiplier, instant = false, figure = true, wait = false } = {}) {
        const { field, frame, rig, knot, umbra, shadow, gloom, lamp, table, railFill, level, figure: figureBox, scaleLabels } = this.elements;
        const geometry = this._geometry;
        if (!frame || !geometry) return;

        const progress = this._progressFor(multiplier);
        const scale = this._scaleFor(multiplier);
        const dpr = window.devicePixelRatio || 1;
        this._scale = scale;
        this._progress = progress;

        if (instant) frame.classList.add('instant');
        this._rubber.render(this.elements, progress, this.app.perfLow, (geometry.bw / BALLOON_VIEW_W) * dpr);

        // Каждое значение пишем только тому, кому оно нужно: переменная на кадре пересчитывала бы стиль всего поля на каждом шаге
        const sized = scale.toFixed(4);
        const lean = `${this._rubber.lean.toFixed(2)}deg`;
        rig.style.transform = `rotate(${lean}) scale(${sized})`;
        knot.style.transform = `rotate(${lean}) scale(${this._knotScale().toFixed(3)})`;
        umbra.style.transform = `scaleX(${sized})`;
        shadow.style.setProperty('--s', sized);
        railFill.style.transform = `scaleY(${progress.toFixed(4)})`;
        scaleLabels.forEach(label => label.classList.toggle('is-passed', multiplier - 1 >= Number(label.dataset.m) - 1e-6));

        const hue = heroRgba(heroHue(multiplier, true));
        if (hue !== this._hueShown) {
            this._hueShown = hue;
            const soft = heroRgba(heroHue(multiplier, true), 0.28);
            [railFill, level, figureBox].forEach((element) => {
                element.style.setProperty('--lvl-hue', hue);
                element.style.setProperty('--lvl-hue-soft', soft);
            });
        }
        field.classList.toggle('is-fresh', multiplier <= 1);
        field.classList.toggle('is-near', multiplier >= this._ruleYieldsAt);
        const hueStep = BALLOON_HUE_STEPS.filter(step => multiplier >= step).length;
        if (!instant && hueStep > this._hueStep) this._playHueStep();
        this._hueStep = hueStep;
        // Свет сцены: каждое удвоение ставки напрягает поле одинаково, большинство партий кончается до 3×
        const risk = Math.log(Math.max(1, multiplier)) / Math.log(BALLOON_MAX_MULT);
        [gloom, lamp, table, shadow].forEach(element => element.style.setProperty('--risk', risk.toFixed(3)));
        // Линия уровня толщиной в один пиксель: стоит на сетке экрана, иначе мылится
        const height = Math.round((geometry.y1 + geometry.per * (multiplier - 1)) * dpr) / dpr;
        level.style.transform = `translateY(${-height}px)`;
        this._liftoff.tag.style.transform = `translateY(${-height}px)`;
        figureBox.style.transform = `translateY(${-height}px) scale(${(0.8 + 0.2 * risk).toFixed(3)})`;
        this._renderTension(progress, instant);
        if (figure) this._writeFigure(multiplier);
        if (!instant) return;
        if (wait) {
            // Стиль посчитает ближайший кадр, после него переходы снова работают
            requestAnimationFrame(() => setTimeout(() => frame.classList.remove('instant')));
            return;
        }
        void frame.offsetWidth;
        frame.classList.remove('instant');
    }

    /** Шаг на новый цвет шкалы: знак × и кольцо на рейке откликаются один раз, как ступень в Краше. */
    _playHueStep() {
        if (this._still()) return;
        const { figureX, level } = this.elements;
        const timing = { duration: BALLOON_FX_SLOW + 160, easing: this._ease };
        balloonOnce(figureX.animate([
            { transform: 'none' },
            { transform: 'scale(1.5)', offset: 0.28 },
            { transform: 'none' },
        ], timing));
        balloonOnce(level.animate({ transform: ['scale(0.25)', 'none'], opacity: [0.9, 0] }, { ...timing, pseudoElement: '::after' }));
    }

    _progressFor(multiplier) {
        return Math.min(1, Math.max(0, (multiplier - 1) / (BALLOON_MAX_MULT - 1)));
    }

    /** Силуэт шара на этом множителе, на холсте 300×352. */
    _bodyPath(multiplier = this.outcome?.multiplier ?? this.currentMultiplier) {
        return BalloonRubber.path(this._progressFor(multiplier));
    }

    /** Середина и полуоси шара на экране в px: x от левого края кадра, y вверх от низа кадра. */
    _balloonBox() {
        const { bw, bh, knot, cx } = this._geometry;
        const lean = (BalloonRubber.lean(this._progress) * Math.PI) / 180;
        const rise = bh * this._scale * 0.56;
        return {
            x: cx + Math.sin(lean) * rise,
            y: knot + Math.cos(lean) * rise,
            rx: bw * this._scale * BalloonRubber.bodyWidth(this._progress) * 0.5,
            ry: bh * this._scale * 0.44,
        };
    }

    /** Узел почти не растёт вместе с шаром, но садится на горло любого размера поля. */
    _knotScale() {
        return (0.62 + 0.38 * this._scale) * (this._geometry.bw / BALLOON_VIEW_W);
    }

    /**
     * Натяжение от шара до ставки. Большинство партий кончается до 3×, поэтому первые шаги
     * заметнее: на 2× четверть пути, на 5× больше половины. Нить выпрямляется, фантик
     * поворачивается шейкой к шару, потом ставка отрывается от стола.
     */
    _renderTension(progress, instant) {
        const { string, stakePose, stakeShadow } = this.elements;
        const { knot, stringY } = this._geometry;
        const pull = progress ** 0.6;
        const lift = pull ** 1.5 * BALLOON_STAKE_LIFT;
        const length = knot - stringY;

        this._pull = pull;
        this._slack = Math.min(1, length / BALLOON_CORD_FULL) * (1 - pull) ** 1.4 + 0.03;
        this._stringFit = 1 - lift / length;
        this._cord.glide(this._slack, instant || this.app.perfLow ? 0 : BALLOON_FX_SLOW, this._ease);
        string.style.transform = `translateY(${(-lift).toFixed(2)}px) scaleY(${this._stringFit.toFixed(4)})`;
        stakePose.style.setProperty('--stake-pull', pull.toFixed(3));
        stakePose.style.setProperty('--stake-lift', `${lift.toFixed(2)}px`);
        stakeShadow.style.setProperty('--stake-pull', pull.toFixed(3));
    }

    /**
     * Табло партии и то же самое для скринридера. Слева то, что уже взято, дальше что даст нажатие и чем оно грозит.
     * До первого надувания сервер забрать не даст, поэтому там прочерк.
     */
    _renderStats() {
        const { statsBar, takeMark, nextMark, chance, live } = this.elements;

        // Знак один на партию, дальше меняются только цифры
        if (statsBar.dataset.currency !== this.currency) {
            statsBar.dataset.currency = this.currency;
            takeMark.innerHTML = this.app.currencyGlyph(this.currency);
            nextMark.innerHTML = this.app.currencyGlyph(this.currency);
        }

        const chanceText = this.popChance === null ? '–' : `${this.popChance.toFixed(1).replace('.', ',')}%`;
        balloonWrite(chance, chanceText);
        statsBar.classList.toggle('is-fresh', this.pumps === 0);
        this._writeBoardSums();

        const take = this.pumps > 0 ? `, можно забрать ${this.app.formatAmount(this.potentialPayout)}` : '';
        balloonWrite(live, `${this.app.formatMultiplier(this.currentMultiplier)}${take}, шанс лопнуть ${chanceText}`);
    }

    /**
     * Суммы на табло. Следующая считается как на сервере: ставка на множитель, вниз. Длинные не входят в три колонки: сначала уходит
     * знак у следующей суммы, валюта та же, потом обе пишутся коротко, тоже вниз. Мерить нужно только когда стало больше знаков,
     * и мерка ждёт начала кадра: в ответе сервера она бы пересчитала раскладку лишний раз, после неё ещё пишется половина экрана.
     */
    _writeBoardSums() {
        const { statsBar, takeSum, nextSum, chance } = this.elements;
        const nextPayout = this.nextMultiplier === null ? null : this.betAmount * this.nextMultiplier;
        const sum = (value) => (this._boardShort ? this.app.formatCompact(value) : this.app.formatFixed(value));
        const write = () => {
            balloonWrite(takeSum, this.pumps > 0 ? sum(this.potentialPayout) : '–');
            balloonWrite(nextSum, nextPayout === null ? '–' : sum(nextPayout));
        };

        write();
        const widths = [this.pumps > 0, this.app.formatFixed(this.potentialPayout).length, this.app.formatFixed(nextPayout ?? 0).length, chance.textContent.length].join();
        if (widths === this._boardWidths) return;
        this._boardWidths = widths;

        cancelAnimationFrame(this._boardFrame);
        this._boardFrame = requestAnimationFrame(() => {
            if (!this.mounted) return;
            const over = () => [...statsBar.querySelectorAll('.kpi')].some(kpi => kpi.scrollWidth > kpi.clientWidth + 1);
            this._boardShort = false;
            statsBar.classList.remove('is-tight', 'is-tighter');
            write();
            if (!over()) return;
            statsBar.classList.add('is-tight');
            if (!over()) return;
            this._boardShort = true;
            write();
            statsBar.classList.toggle('is-tighter', over());
        });
    }

    /** Ставка на столе: в партии закреплённая сумма. */
    _renderStake() {
        const { stakeAmount, stake } = this.elements;
        this._setStakeMark(this.currency);
        stakeAmount.textContent = this._shortAmount(this.betAmount);
        stake.classList.remove('is-invalid', 'is-empty');
        this.elements.stakeMark.classList.remove('is-quiet');
    }

    _setStakeMark(currency) {
        const { stakeMark, stakeItem } = this.elements;
        if (stakeMark.dataset.currency === currency) return;
        stakeMark.dataset.currency = currency;
        stakeItem.innerHTML = `${this.app.currencyGlyph(currency)}${BALLOON_STAKE_TIES[currency] ?? ''}`;
    }

    /** До партии стол и кнопка показывают сумму из поля ввода, а причина отказа лежит в самом поле. */
    _syncBet() {
        const { betInput, stakeAmount, stake, stakeMark, startBtn, startText, quickBets, halfBtn, doubleBtn } = this.elements;
        if (!betInput || this.phase !== 'setup') return;

        const value = this._betValue();
        const problem = this._betProblem(value);
        const valid = Number.isFinite(value) && value > 0;
        const glyph = this.app.currencyGlyph(this.app.currency);
        const info = this.app.currencyInfo();
        const most = Math.floor(this.app.userBalance);

        this._setStakeMark(this.app.currency);
        const stakeText = valid ? this._shortAmount(value) : '–';
        // Сумма поменялась на панели: предмет на столе откликается
        if (stakeAmount.textContent && stakeAmount.textContent !== stakeText && !this._still()) this._tugStake(3, -3);
        stakeAmount.textContent = stakeText;
        stake.classList.toggle('is-empty', !valid);

        // Пустое поле не ошибка, игрок ещё печатает
        const shownProblem = this.amount.isEmpty() ? '' : problem;
        this.amount.setHint(shownProblem);
        stake.classList.toggle('is-invalid', Boolean(shownProblem));
        stakeMark.classList.toggle('is-quiet', !valid || Boolean(shownProblem));

        // То, что сейчас не сработает, видно до нажатия
        halfBtn.disabled = most < info.min_bet || (valid && value <= info.min_bet);
        doubleBtn.disabled = most < info.min_bet || (valid && value >= most);

        startText.innerHTML = valid ? `Поставить ${this.app.formatAmount(value)} ${glyph}` : 'Поставить';
        startBtn.disabled = Boolean(problem) || this.isProcessing;

        quickBets.querySelectorAll('.balloon-quick-bet-btn').forEach(chip => {
            const amount = chip.dataset.amount === 'max' ? Math.floor(this.app.userBalance) : parseFloat(chip.dataset.amount);
            chip.classList.toggle('active', valid && amount === value);
        });
    }

    /** На столе мало места: от миллиона сумма сокращается, вниз, как и все суммы. */
    _shortAmount(value) {
        return value >= 1e6 ? this.app.formatCompact(value) : this.app.formatAmount(value);
    }

    /** Что не так с суммой: разметка для подсказки или пусто, если всё верно. Те же правила проверяет сервер. */
    _betProblem(amount) {
        const info = this.app.currencyInfo();
        const glyph = this.app.currencyGlyph();
        const balance = this.app.userBalance;
        // В поле мало места: от миллиона короткая запись, она тоже округляет вниз
        const shown = balance < 1e6 ? this.app.formatAmount(balance) : this.app.formatCompact(balance);
        // Меньше минимума: никакая сумма не пройдёт, а остаток и так виден в шапке
        if (balance < info.min_bet) return 'Пополните баланс вверху';
        if (!amount || amount < info.min_bet) return `Минимум ${this.app.formatAmount(info.min_bet)} ${glyph}`;
        if (info.max_bet && amount > info.max_bet) return `Максимум ${this.app.formatAmount(info.max_bet)} ${glyph}`;
        if (amount > balance) return `На балансе ${shown} ${glyph}`;
        return '';
    }

    // ===================================
    //  Поле: движение
    // ===================================

    _still() {
        return this.app.perfLow || (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
    }

    /** Смена фазы меняет высоту поля. Содержимое прижато к низу и съезжает плавно, а не прыгает. */
    _flipField(change, instant = false) {
        const { field, frame, gameConsole, setupSection } = this.elements;
        const before = field.getBoundingClientRect().bottom;
        const consoleBefore = gameConsole.offsetHeight;
        const formShown = !setupSection.classList.contains('hidden');
        change();
        const delta = field.getBoundingClientRect().bottom - before;
        if (!delta || instant || this._still()) return;

        const timing = { duration: BALLOON_FX_SLOW, easing: this._ease };
        balloonOnce(frame.animate([{ transform: `translateY(${-delta}px)` }, { transform: 'none' }], timing));
        // Фон панели едет вместе с низом поля, а кнопки и цифры уже на своих местах
        const drop = consoleBefore - gameConsole.offsetHeight;
        balloonOnce(gameConsole.animate({ transform: [`scaleY(${consoleBefore / gameConsole.offsetHeight})`, 'none'] }, { ...timing, pseudoElement: '::before' }));
        balloonOnce(gameConsole.animate({ opacity: [0, 1] }, { ...timing, pseudoElement: '::after' }));
        // Форма не пропадает рывком: гаснет и уходит вниз вместе с верхом панели
        if (formShown && setupSection.classList.contains('hidden')) {
            setupSection.classList.add('is-leaving');
            const leaving = setupSection.animate([{ transform: 'none', opacity: 1 }, { opacity: 0, offset: 0.8 }, { transform: `translateY(${drop}px)`, opacity: 0 }], timing);
            leaving.onfinish = leaving.oncancel = () => {
                leaving.onfinish = leaving.oncancel = null;
                leaving.cancel();
                setupSection.classList.remove('is-leaving');
            };
        }
    }

    /** Насколько страшно: каждое удвоение ставки добавляет одинаково, как свет сцены. */
    _tension() {
        return Math.min(1, Math.log(Math.max(1, this.currentMultiplier)) / Math.log(BALLOON_MAX_MULT));
    }

    /** Кнопка тяжелеет вместе с шаром: нажимается глубже и дольше возвращается. */
    _syncPumpWeight() {
        this.elements.pumpBtn.style.setProperty('--pump-heavy', this._tension().toFixed(3));
    }

    /** Вдох: шар сплющивается от горла и держит так до ответа. Он становится ниже, а не больше, поэтому ничего не обещает. */
    _playBreath() {
        if (!this._still()) this._bounce?.breathe(this._tension());
    }

    /** Выдох без роста: нажатие отменилось или ответа не будет. */
    _releaseBreath() {
        if (!this._still()) this._bounce?.exhale(this._tension());
    }

    /** Ответ сервера: шар раздувается с перелётом и затухает. Наверху медленнее и с дрожью резины. */
    _playPuff() {
        if (this._still()) return;
        this._bounce?.puff(this._tension(), this._geometry.bh * this._scale, this._swayMs());
        this._flinchLight();
    }

    /** Сколько шар качается на нити: самое долгое движение нажатия вне шара. */
    _swayMs() {
        return 1000 - 240 * (this._pull ?? 0);
    }

    /** Шар вырос и на миг заслонил лампу: свет проседает, чем больше на кону, тем глубже. */
    _flinchLight() {
        this._flinch.stop();
        this._flinch.add(
            [[0, 0], [0.14, 0.04 + 0.2 * this._tension()], [1, 0]],
            { duration: BALLOON_FX_SLOW * 1.4, steps: ['ease-out', this._ease], until: this._bounce.endsAt },
        );
    }

    /**
     * Число бежит за шаром: растёт вместе с ним и не обгоняет ответ сервера. Все значения пути лежат столбиком и едут за окном
     * ступеньками по кривой счёта: один пересчёт текста на нажатие, дальше кадры идут без главного потока.
     */
    _rollFigure(from, to) {
        const now = performance.now();
        const origin = Math.min(from, this._figureAt(now));
        this._figureTo = to;
        if (this._still() || to <= origin) {
            this._writeFigure(to);
            return;
        }
        const { roll, multiplier, figureNumber } = this.elements;
        const duration = BalloonBounce.mix([160, 280], this._tension());
        // Кончается вместе со всем нажатием, см. BalloonTrack
        const span = Math.max(duration, (this._bounce?.endsAt ?? 0) - now);
        const lines = [];
        const frames = [];
        const last = Math.floor(to * 100 + 1e-6);
        for (let cents = Math.floor(origin * 100 + 1e-6); cents <= last; cents++) {
            const share = Math.min(1, Math.max(0, (cents / 100 - origin) / (to - origin)));
            const at = lines.length ? 1 - (1 - share) ** (1 / 3) : 0;
            const shift = `translateY(${(-lines.length * BALLOON_ROLL_LINE).toFixed(2)}em)`;
            frames.push({ offset: (at * duration) / span, transform: shift, easing: 'step-end' });
            lines.push(this.app.formatMultiplier(cents / 100, ''));
        }
        const { transform } = frames[frames.length - 1];
        frames.push({ offset: 1, transform });

        this._figureRoll?.animation.cancel();
        balloonWrite(multiplier, lines[lines.length - 1]);
        balloonWrite(roll, lines.join('\n'));
        roll.style.transform = transform;
        figureNumber.classList.add('is-rolling');
        const animation = roll.animate(frames, { duration: span });
        // Столбик приехал: на его месте настоящая цифра, и высокий слой со всеми значениями не держит память до следующего нажатия
        animation.onfinish = () => {
            if (this._figureRoll?.animation === animation) this._writeFigure(to);
        };
        this._figureRoll = { start: now, duration, origin, to, animation };
    }

    /** Что на табло в этот момент: тот же счёт, что у столбика. */
    _figureAt(now) {
        if (!this._figureRoll) return this._shownFigure;
        const { start, duration, origin, to } = this._figureRoll;
        const k = Math.min(1, Math.max(0, (now - start) / duration));
        return origin + (to - origin) * (1 - (1 - k) ** 3);
    }

    /** Одно число на все места, где оно показано. */
    _writeFigure(value) {
        const { multiplier: number, figureNumber } = this.elements;
        this._shownFigure = value;
        if (!number) return;
        if (this._figureRoll) {
            this._figureRoll.animation.cancel();
            this._figureRoll = null;
            figureNumber.classList.remove('is-rolling');
        }
        balloonWrite(number, this.app.formatMultiplier(value, ''));
    }

    /** Конец партии и уход с экрана. settle: шар сам докачается, новых толчков не будет. */
    _stopPumpMotion({ settle = false } = {}) {
        clearTimeout(this._liftTimer);
        this._endWait();
        if (this._figureRoll) this._writeFigure(this._figureTo);
        this._stakeDip.stop();
        if (settle) this._releaseBreath();
        else this._bounce?.stop();
    }

    /** Ответа нет дольше обычного: кнопка говорит об этом честно, шар держит вдох и не растёт. */
    _watchWait() {
        clearTimeout(this._waitTimer);
        this._waitTimer = setTimeout(() => {
            const { pumpBtn, pumpWait, live } = this.elements;
            this._waiting = true;
            pumpBtn.classList.add('is-waiting');
            pumpBtn.setAttribute('aria-busy', 'true');
            this._playBreath();
            this._waitTimer = setTimeout(() => {
                pumpWait.textContent = 'Ждём ответ';
                live.textContent = 'Сервер пока не ответил, ждём';
            }, BALLOON_WAIT_LONG - BALLOON_WAIT_SHOW);
        }, BALLOON_WAIT_SHOW);
    }

    _endWait() {
        clearTimeout(this._waitTimer);
        this._waiting = false;
        const { pumpBtn, pumpWait } = this.elements;
        if (!pumpBtn) return;
        pumpBtn.classList.remove('is-waiting');
        pumpBtn.removeAttribute('aria-busy');
        pumpWait.textContent = 'Надуваем';
    }

    /** Вибрация в серии не сливается в сплошной гул. */
    _pumpHaptic(type) {
        const now = performance.now();
        if (now - this._lastHaptic < 60) return;
        this._lastHaptic = now;
        this.app.vibrate(type);
    }

    /** Ответ сервера под пальцем: тяжелее с высотой, целое число на ступень сильнее, наверху резина ещё и щёлкает. */
    _feelPump(crossedWhole) {
        const tension = this._tension();
        const steps = ['soft', 'light', 'medium', 'heavy'];
        const step = Math.min(steps.length - 1, Math.floor(tension * steps.length) + (crossedWhole ? 1 : 0));
        this._pumpHaptic(steps[step]);
        if (tension >= 0.6) this._later(() => this._pumpHaptic('rigid'), 90);
    }

    /**
     * Надувание дёргает нить. Шар качается на ней с затуханием, каждый раз в другую сторону,
     * по нити пробегает дрожь, ставка на конце подпрыгивает. Чем туже нить, тем короче и чаще.
     */
    _sway() {
        if (!this.elements.tether || this._still()) return;

        this._swayDirection *= -1;
        const side = this._swayDirection;
        const pull = this._pull ?? 0;
        const slack = this._slack ?? 0;

        const until = this._bounce.endsAt;
        const angle = side * (0.7 + 0.5 * pull);
        this._tetherTurn.add(
            [[0, 0], [0.24, angle], [0.56, -angle * 0.45], [0.82, angle * 0.16], [1, 0]],
            { duration: this._swayMs(), easing: 'ease-in-out', until },
        );

        // Новая дрожь подхватывает нить там, где её застала прошлая
        const from = this._cord.struck ? this._cord.value() : slack;
        const kick = side * (0.42 + 0.2 * pull);
        this._cord.play(
            [[0, from], [0.22, slack - kick], [0.48, slack + kick * 0.55], [0.74, slack - kick * 0.24], [1, slack]],
            { duration: 560 - 200 * pull, easing: 'ease-in-out' },
        );

        this._tugStake(3 + 2 * pull, side * 5, until);
    }

    /** Рывок от шара по нити к ставке: конец нити и предмет ходят вместе, тень на столе на миг бледнеет. */
    _tugStake(height, turn, until = 0) {
        const timing = { duration: BALLOON_FX_SLOW + 120, easing: this._ease, until };
        this._tetherMove.add([[0, 0, 0], [0.28, 0, -height], [1, 0, 0]], timing);
        this._stakeMove.add([[0, 0, 0], [0.28, 0, -height], [0.62, 0, 0], [1, 0, 0]], timing);
        this._stakeTurn.add([[0, 0], [0.28, turn], [0.62, -turn * 0.4], [1, 0]], timing);
        // Покой тени задан в balloon.css и бледнеет с тягой: старт и конец берёт оттуда же
        const rest = 1 - 0.6 * (this._pull ?? 0);
        this._stakeDip.stop();
        this._stakeDip.add([[0, rest], [0.28, rest * 0.55], [1, rest]], timing);
    }

    /** Хлопок по ответу сервера, сам он в pop.js. Шар уже стоит на последнем множителе. */
    _animatePop(outcome) {
        this._cancelEffects();
        // Стиль и раскладка не считаются дважды: принудительно здесь и снова в кадре уже со всем хлопком
        this._renderBalloon({ multiplier: outcome.multiplier, instant: true, wait: true });
        const pop = this._takePop(outcome.multiplier);
        if (this._still()) pop.lay();
        else pop.play();
    }

    /**
     * Хлопок собирается заранее, пока главный поток свободен: иначе вся стройка ложится на ответ сервера, и разрыв начинается позже.
     * Не на каждом шаге: сила и цвет клочьев меняются медленно, а всё точное достаётся в BalloonPop._fit. Готовая ждёт, пока собирается новая.
     */
    _preparePop() {
        if (this._popNext || this.phase !== 'playing' || !this.nextMultiplier || !this._geometry || this._still()) return;
        const ready = this._popReady;
        if (ready && ready.geometry === this._geometry && this.pumps - ready.born < BALLOON_POP_RENEW) return;

        const pop = new BalloonPop(this, this.nextMultiplier, BalloonRubber.rubberAt(this._progressFor(this.nextMultiplier)));
        this._popNext = pop;
        this._popWait = balloonWhenFree(() => {
            if (!pop.step()) return false;
            this._popReady?.dispose();
            this._popReady = pop;
            this._popNext = null;
            return true;
        });
    }

    /** Хлопок на этот ответ: готовая заготовка, начатая или новый. */
    _takePop(multiplier) {
        const fits = pop => pop && pop.geometry === this._geometry && this.pumps - pop.born <= BALLOON_POP_FRESH;
        let pop = null;
        if (fits(this._popReady)) {
            pop = this._popReady;
            this._popReady = null;
        } else if (fits(this._popNext)) {
            pop = this._popNext;
            this._popNext = null;
        }
        this._dropPop();
        return pop ?? new BalloonPop(this, multiplier, this._rubber.look.rubber);
    }

    _dropPop() {
        this._popWait?.();
        this._popWait = null;
        this._popReady?.dispose();
        this._popNext?.dispose();
        this._popReady = null;
        this._popNext = null;
    }

    _clearDebris() {
        const { debris } = this.elements;
        if (!debris.childElementCount) return;
        if (this._still()) {
            debris.replaceChildren();
            return;
        }
        const pieces = [...debris.children];
        const fade = balloonOnce(debris.animate([{ opacity: 1 }, { opacity: 0 }], { duration: BALLOON_FX_FAST, easing: this._ease }));
        fade.onfinish = () => pieces.forEach(piece => piece.remove());
    }

    /** Анимации с конечным кадром: держат шар улетевшим или лопнувшим до новой партии. */
    _track(animation) {
        this._fx.push(animation);
        return animation;
    }

    /** Новая партия и уход с экрана: шар, нитка и узел возвращаются на место. */
    _cancelEffects() {
        this._fx.forEach(animation => animation.cancel());
        this._fx = [];
        const { rig, tether } = this.elements;
        if (rig) rig.style.visibility = '';
        if (tether) tether.style.visibility = '';
    }

    _later(callback, delay) {
        const timer = setTimeout(() => {
            this._timers.delete(timer);
            if (this.mounted) callback();
        }, delay);
        this._timers.add(timer);
    }

    _clearTimers() {
        this._timers.forEach(timer => clearTimeout(timer));
        this._timers.clear();
    }

    _getPumpWord(n) {
        if (n % 100 >= 11 && n % 100 <= 19) return 'нажатий';
        const last = n % 10;
        if (last === 1) return 'нажатие';
        if (last >= 2 && last <= 4) return 'нажатия';
        return 'нажатий';
    }

    // ===================================
    //  Utilities
    // ===================================

    _betValue() {
        return this.amount.value();
    }

    _setBet(value) {
        this.amount.set(value);
    }

    _adjustBet(factor) {
        if (!this.elements.betInput) return;
        const info = this.app.currencyInfo();
        const currentValue = this._betValue() || info.default_bet;
        const newValue = Math.max(info.min_bet, Math.floor(currentValue * factor));
        // Удвоение упирается в баланс, а не создаёт ошибку само
        this._setBet(factor > 1 ? Math.min(newValue, Math.max(info.min_bet, Math.floor(this.app.userBalance))) : newValue);
        this._syncBet();
    }

    _setBetMax() {
        if (this.elements.betInput) {
            this._setBet(Math.floor(this.app.userBalance));
        }
    }
}
