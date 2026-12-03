// =============================================
//  TOWER GAME - Mountable Module
//  Башня: ночное здание, 3 окна × 10 этажей, снизу вверх. Пройденный этаж
//  зажигает окно, ловушка гасит свет. Валюта выбирается перед игрой и
//  закрепляется за ней до конца.
// =============================================

const TOWER_API_URL = window.location.origin;

// Здание до ответа сервера: место поля занято сразу, цифры придут с правилами
const TOWER_PLACEHOLDER = { rows: 10, cols: 3, multipliers: [] };

// Рост поля и подсчёт цифр, как --dur-slow в styles.css
const TOWER_SLOW_MS = 320;
// Палец нацелился, пока поле ещё ехало: столько после конца движения нажатие ещё засчитывается текущему этажу
const TOWER_FLIGHT_GRACE_MS = 120;
// Ход сделан, пока поле ещё едет: под тем же пальцем уже следующий этаж, второе нажатие двойного в той же точке его не открывает
const TOWER_FLIGHT_DOUBLE_TAP_MS = 350;
const TOWER_FLIGHT_SAME_SPOT_PX = 24;

// Кнопка стоит на одном месте, а действие под пальцем меняется: быстрые нажатия не ставят деньги незаметно
const TOWER_NEW_GAME_GUARD_MS = 600;
const TOWER_START_GUARD_MS = 400;

// Сколько сообщение на месте лежит поверх быстрых сумм или показателей
const TOWER_ALERT_MS = 6000;

// Кабина лифта трогается и едет, как --tower-t-next и --tower-t-open в tower.css
const TOWER_LIFT_DELAY_MS = 200;
const TOWER_LIFT_MS = 420;
const TOWER_LIFT_H = 28;
// Кривая кабины, как в tower.css, и её падение в _dropLift: число на кабине считается той же кривой и приходит вместе с ней
const TOWER_LIFT_EASE = [0.45, 0.05, 0.15, 1];
const TOWER_LIFT_FALL_EASE = [0.5, 0, 0.9, 0.5];
// Новая цель на ходу: кривая начинается с текущей скорости кабины, средние точки дают скорость не выше обычного хода
const TOWER_LIFT_ROLL = { x1: 0.4, x2: 0.45, maxSlope: 2 };

// Шаг подсчёта цифр: они меняются быстрее, чем глаз их читает, 25 раз в секунду хватает
const TOWER_COUNT_TICK_MS = 40;

// Что видно при закрытых шторах: это грузится первым, номера и утки следом
const TOWER_ART_FIRST = /\/(facade-|shkala-|window-(?!drapes))/;
// Сколько пустое поле ждёт рисунки закрытых окон на плохой связи
const TOWER_ART_WAIT_MS = 3000;
// Сколько номера и утки ждут в очереди, если какой-то рисунок закрытых окон завис в сети
const TOWER_ART_HANG_MS = 15000;
// Сколько открытие шторы ждёт рисунки этого окна, которые ещё идут по плохой связи: штора не открывает пустоту
const TOWER_REVEAL_WAIT_MS = 4000;

// Как часто готовые картинки спрашивают, можно ли встать на место рисунков
const TOWER_BAKE_RETRY_MS = 500;

// Ход доиграл: после этого следующий этаж выносится на свои слои заранее, утка в текущем окне кончает движение около 1300 мс
const TOWER_LIVE_MS = 1400;

// Где на рисунке window-curtains.svg долины между складками: проценты ширины шторы от края у стены.
// Половины в порядке файла: левая и правая первого комплекта, левая и правая второго
const TOWER_FOLDS = [[0, 20, 47, 70], [0, 26, 49, 72], [0, 26, 50, 73], [0, 18, 44, 67]];
// Полоса заходит под следующую: при разной скорости между ними нет просвета
const TOWER_FOLD_OVERLAP = 12;
const TOWER_FOLD_STEPS = 14;
// Наклон ведущей складки в градусах, пока низ отстаёт от карниза
const TOWER_FOLD_LEAN = 7;

// Финал партии, всё в миллисекундах от ответа сервера. result: итог и кнопка; остальное описано в _finaleMoment
const TOWER_FINALE = {
    // Темнота идёт от пустого номера вниз по пути, потом от него же расходятся шторы
    lost: { result: 560, dark: 320, darkFloor: 60, darkSpread: 34, reveal: 860, floor: 46, col: 26 },
    // Свет бежит по пути вверх, салют на верхнем окне, остальное поле раскрывается позже
    won: { result: 180, wave: 44, reveal: 240, floor: 30, col: 16 },
    // Последняя штора, свет бежит вверх, взрыв на крыше и сверху вниз открывается весь отель
    full: { result: 1160, climb: 420, wave: 50, roof: 900, floor: 44, col: 14 },
};

// Башня на одном холсте, см. _scenePlan
const TOWER_SCENE_WAIT_MS = 200;
// Сколько игрок ждёт холст под каркасом при входе. Дольше: здание на DOM, а подготовка продолжается и включает холст со следующей партии
const TOWER_SCENE_HOLD_MS = 5000;
const TOWER_SCENE_PARTS = [
    '/static/games/tower/tower-scene.js',
    '/static/games/tower/tower-scene-art.js',
    '/static/games/tower/tower-scene-shelf.js',
    '/static/games/tower/tower-scene-windows.js',
    '/static/games/tower/tower-scene-lift.js',
    '/static/games/tower/tower-scene-finale.js',
    '/static/games/tower/tower-scene-bridge.js',
];

// Предметы салюта занимают один размер на файл, а больше или меньше их делает transform: SVG не перерисовывается на каждый размер
const TOWER_FX_SIZE = { spark: 200, glint: 48, star: 24, coin: 28, burst: 280 };

class TowerGame {
    /**
     * @param {AdvanceIrisApp} appInstance - ссылка на главное приложение
     */
    constructor(appInstance) {
        this.app = appInstance;
        this.tg = appInstance.tg;

        // Состояние
        this.config = null;           // правила с сервера: размер башни, множители этажей
        this.gameId = null;
        this.currency = appInstance.currency;  // валюта текущей игры
        this.phase = 'loading';      // loading | unavailable | setup | playing | ended
        this.betAmount = 10;
        this.currentRow = 0;          // этаж, который открывается сейчас
        this.currentMultiplier = 1.0;
        this.potentialPayout = 0;
        this.revealedTiles = [];      // [{row, col}]
        this.gridData = null;         // полная сетка (после окончания)
        this.mounted = false;
        this.isProcessing = false;    // блокировка двойных кликов
        this.counterFrame = 0;        // кадр подсчёта множителя и суммы
        this.ignoreActionUntil = 0;   // палец ещё жмёт прошлое действие: кнопка под ним уже другая
        this.finaleTimers = [];       // отложенные шаги финала
        this.alertTimer = 0;          // сообщение на месте убирается само
        this.amount = null;           // поле суммы, общее для всех игр
        this.liftRow = 0;             // этаж, на котором стоит кабина
        this.liftValue = undefined;   // число на кабине
        this.liftFrame = 0;           // кадр подсчёта числа на кабине
        this.liftY = 0;               // куда кабина поставлена, пиксели от верха сетки
        this.liftMotion = null;       // как она туда едет, см. _planLift
        this.fieldFlight = null;      // полоса экрана, по которой едет текущий этаж, см. _tileInFlight
        this.flightTap = null;        // где и до какого момента ждём второе нажатие двойного, пока поле едет
        this.buildingShown = false;   // здание уже видно: до этого ставить не на что
        this.preview = null;          // выплата за каждый этаж текущей партии, с сервера
        this.foldMotions = new Map(); // идущие движения штор по окнам
        this.sceneBridge = null;      // мост к холсту, см. tower-scene-bridge.js: на слабых устройствах и при reduced motion его нет
        this.scene = null;            // тот же мост, когда здание сейчас на холсте; на DOM пусто
        this.sceneWait = null;        // игрок ждёт холст: обещание, пока app держит каркас, см. _holdForScene
        this.sceneWaitDone = null;
        this.sceneWaitTimer = 0;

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
        this._bindEvents();
        this._holdForScene();
        this._showWhenArtReady();

        // Обновляем UI
        this._applyCurrency(true);
        this._renderBuilding(TOWER_PLACEHOLDER);

        // Поле меняет высоту вместе с панелями под ним: кабина остаётся на своём этаже
        if (window.ResizeObserver) {
            this.liftWatcher = new ResizeObserver(() => this._placeLift(true));
            this.liftWatcher.observe(this.elements.grid);
        }

        // Цифры приходят с сервера, заодно восстанавливается активная игра
        this._loadState();
        // Холст готовится сразу, не дожидаясь ответа. Готовые картинки нужны только DOM-версии
        if (this.sceneWait) this._scenePlan();
        else this._bakeArt();
    }

    unmount() {
        if (!this.mounted) return;
        this.mounted = false;
        clearTimeout(this.counterFrame);
        clearTimeout(this.liftFrame);
        clearTimeout(this.liveTimer);
        this.liftWatcher?.disconnect();
        this._cancelFinaleTimers();
        this._finishClosing();
        clearTimeout(this.alertTimer);
        this.amount?.destroy();
        this._sceneRelease();
        this.sceneBridge?.destroy();
        this.sceneBridge = null;

        if (this.app.el.tabBar) {
            this.app.el.tabBar.classList.remove('hidden');
        }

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
            ...info.presets.map(Number).map(amount => `<button type="button" class="tower-quick-bet-btn chip" data-amount="${amount}">${this.app.formatAmount(amount)}</button>`),
            '<button type="button" class="tower-quick-bet-btn chip max-btn" data-amount="max">Макс</button>',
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
            <div class="game-screen">
                <div class="game-body">
                    <!-- Здание: занимает всё свободное место экрана и всегда видно целиком -->
                    <section class="game-field game-field-fill tower-grid-section" id="tower-grid-section" aria-label="Башня">
                        <div class="tower-final-sky" aria-hidden="true"></div>
                        <div class="tower-building" id="tower-building">
                            <div class="tower-roof" aria-hidden="true"><span class="tower-sign-lit"></span><span class="tower-beacon"></span></div>
                            <div class="tower-grid" id="tower-grid"></div>
                            <div class="tower-ground" aria-hidden="true"></div>
                        </div>
                        <div class="tower-final-fx" id="tower-final-fx" aria-hidden="true"></div>
                        <div class="tower-message state-block hidden" id="tower-message">
                            <div class="state-title">Башня не загрузилась</div>
                            <div class="state-text">Проверьте интернет и нажмите «Повторить»</div>
                        </div>
                        <div class="tower-status" id="tower-status" role="status"></div>
                    </section>
                </div>

                <!-- Прибор под полем. Основная кнопка в нём на одном месте в настройке и в партии -->
                <div class="game-console">
                    <!-- Показатели партии -->
                    <div class="stats-bar hidden" id="tower-stats-bar">
                        <div class="kpi">
                            <span class="kpi-label">Множитель</span>
                            <span class="kpi-value multiplier" id="tower-multiplier"></span>
                        </div>
                        <div class="kpi-sep"></div>
                        <div class="kpi">
                            <span class="kpi-label" id="tower-payout-label">Выигрыш</span>
                            <span class="kpi-value"><span id="tower-payout"></span><span id="tower-payout-currency"></span></span>
                        </div>
                        <div class="kpi-sep"></div>
                        <div class="kpi tower-kpi-next">
                            <span class="kpi-label" id="tower-next-label"></span>
                            <span class="kpi-value"><span id="tower-next"></span><span id="tower-next-currency"></span></span>
                        </div>
                    </div>

                    <!-- Итог партии: живёт до следующей партии -->
                    <div class="tower-result-slot" id="tower-result-slot"></div>

                    <!-- Настройка перед партией -->
                    <div class="tower-setup-section panel" id="tower-setup-section">
                        <div class="form-head">
                            <span class="form-title">Новая игра</span>
                            ${this.app.renderCurrencySwitch()}
                        </div>
                        ${this.app.renderAmountRow('tower')}
                        <!-- Быстрые суммы свои у каждой валюты, их рисует _applyCurrency -->
                        <div class="chips" id="tower-quick-bets"></div>
                    </div>

                    <!-- Сообщение на месте: _showAlert кладёт его поверх быстрых сумм или показателей -->
                    <div class="tower-alert hidden" id="tower-alert" role="alert"></div>

                    <div class="game-dock">
                        <button type="button" class="btn-main" id="tower-action-btn" disabled>
                            <span class="btn-text" id="tower-btn-text">Загружаем…</span>
                        </button>
                    </div>
                </div>
            </div>
        `;
    }

    /** bare: окна без содержимого, для скрытой копии, см. readSceneMaps. */
    _generateTowerRows({ rows, cols, multipliers }, bare = false) {
        // Шахта лифта лежит под табличками этажей, кабина едет поверх них
        let html = `
            <div class="tower-lift-shaft" aria-hidden="true">
                <span class="tower-lift-run"><span class="tower-lift-light"></span><span class="tower-lift-cable"></span></span>
                <span class="tower-lift-dial"><span class="tower-lift-needle"></span></span>
            </div>
        `;
        // Рисуем сверху вниз: верхний этаж первым, row 0 внизу
        for (let row = rows - 1; row >= 0; row--) {
            let tiles = '';
            for (let col = 0; col < cols; col++) {
                tiles += `
                    <button type="button" class="tower-tile" id="tower-tile-${row}-${col}" data-row="${row}" data-col="${col}"
                            aria-label="${this._tileLabel(row, col)}" disabled>
                        <span class="tower-window${this._windowMood(row, col)}">${bare ? '' : `<span class="tower-pane">
                            <span class="tower-room" data-room="${(row + 2 * col) % 6}"${(Math.floor(row / 6) + col) % 2 ? ' data-flip' : ''}></span>
                            <span class="tower-curtain is-left"></span>
                            <span class="tower-curtain is-right"></span>
                            <span class="tower-frame"></span>
                        </span>`}</span>
                    </button>
                `;
            }
            html += `
                <div class="tower-row ${row === rows - 1 ? 'is-summit' : ''}" id="tower-row-${row}" data-row="${row}" style="--i: ${row}">
                    <div class="tower-floor">
                        <div class="tower-floor-label"><span class="tower-floor-num">${row + 1}</span></div>
                        <div class="tower-tiles">${tiles}</div>
                    </div>
                    <div class="tower-row-mult"><span class="tower-plate">${this._rowMultiplier(multipliers[row])}</span></div>
                </div>
            `;
        }
        return `${html}<div class="tower-lift-rail" aria-hidden="true"><div class="tower-lift"><span class="tower-lift-value"><span class="tower-lift-digits"></span></span><span class="tower-lift-spark is-big"></span><span class="tower-lift-spark"></span></div></div>`;
    }

    /** Два комплекта штор вперемежку и разный свет за ними: фасад не штамп. Рисунок не зависит от того, что за шторой. */
    _windowMood(row, col) {
        const light = (row * 7 + col * 5) % 6;
        return `${(row + col) % 2 ? ' is-alt' : ''}${light === 0 ? ' is-awake' : ''}${light === 3 ? ' is-asleep' : ''}`;
    }

    _rowMultiplier(multiplier) {
        return multiplier === undefined ? '' : this.app.formatMultiplier(multiplier);
    }

    _tileLabel(row, col) {
        return `Этаж ${row + 1}, окно ${col + 1}`;
    }

    _cacheElements(container) {
        this.elements = {
            gridSection: container.querySelector('#tower-grid-section'),
            gameConsole: container.querySelector('.game-console'),
            building: container.querySelector('#tower-building'),
            grid: container.querySelector('#tower-grid'),
            finalFx: container.querySelector('#tower-final-fx'),
            message: container.querySelector('#tower-message'),
            status: container.querySelector('#tower-status'),
            statsBar: container.querySelector('#tower-stats-bar'),
            resultSlot: container.querySelector('#tower-result-slot'),
            setupSection: container.querySelector('#tower-setup-section'),
            actionBtn: container.querySelector('#tower-action-btn'),
            btnText: container.querySelector('#tower-btn-text'),
            betInput: container.querySelector('#tower-bet-amount'),
            amountRow: container.querySelector('#tower-amount-row'),
            alert: container.querySelector('#tower-alert'),
            btnHalf: container.querySelector('#tower-btn-half'),
            btnDouble: container.querySelector('#tower-btn-double'),
            inputCurrency: container.querySelector('#tower-input-currency'),
            quickBets: container.querySelector('#tower-quick-bets'),
            payoutLabel: container.querySelector('#tower-payout-label'),
            nextLabel: container.querySelector('#tower-next-label'),
            nextDisplay: container.querySelector('#tower-next'),
            nextCurrency: container.querySelector('#tower-next-currency'),
            multiplierDisplay: container.querySelector('#tower-multiplier'),
            payoutDisplay: container.querySelector('#tower-payout'),
            payoutCurrency: container.querySelector('#tower-payout-currency'),
        };
    }

    _bindEvents() {
        // Action button
        this.elements.actionBtn.addEventListener('click', e => this._handleActionClick(e));

        // Главная кнопка панели отзывается сразу под пальцем и сильнее остальных кнопок
        this.elements.gameConsole.addEventListener('pointerdown', (e) => {
            if (e.target.closest('.btn-main:not(:disabled)')) this.app.vibrate('medium');
        }, { passive: true });

        // Bet adjust
        this.elements.btnHalf.addEventListener('click', () => this._adjustBet(0.5));
        this.elements.btnDouble.addEventListener('click', () => this._adjustBet(2));
        this.amount = this.app.createAmountField(this.elements.amountRow, () => this._syncBet());
        this.elements.betInput.addEventListener('input', () => this._hideAlert());

        // Quick bets: кнопки перерисовываются при смене валюты, поэтому делегирование
        this.elements.quickBets.addEventListener('click', (e) => {
            const btn = e.target.closest('.tower-quick-bet-btn');
            if (!btn) return;
            const amount = btn.dataset.amount;
            if (amount === 'max') this._setBetMax();
            else this._setBet(parseFloat(amount));
            this._hideAlert();
            this._syncBet();
            this._haptic('tap');
        });

        this.elements.alert.addEventListener('click', () => this._hideAlert());

        // Окна: заблокированная кнопка для пальца прозрачна, такое нажатие попадает в стену за ней
        this.elements.grid.addEventListener('click', (e) => {
            const last = this.flightTap;
            if (last && e.timeStamp < last.until && Math.hypot(e.clientX - last.x, e.clientY - last.y) < TOWER_FLIGHT_SAME_SPOT_PX) return;
            const tile = e.target.closest('.tower-tile') || this._tileInFlight(e);
            if (!tile) return;
            if (performance.now() < this.fieldFlight?.until) this.flightTap = { x: e.clientX, y: e.clientY, until: performance.now() + TOWER_FLIGHT_DOUBLE_TAP_MS };
            this._revealTile(parseInt(tile.dataset.row), parseInt(tile.dataset.col));
        });
    }

    // ===================================
    //  Сервер
    // ===================================

    _request(path, body) {
        const init = { headers: { 'Authorization': `TelegramWebApp ${this.tg.initData}` } };
        if (body) {
            init.method = 'POST';
            init.headers['Content-Type'] = 'application/json';
            init.body = JSON.stringify(body);
        }
        return fetch(`${TOWER_API_URL}/api/tower/${path}`, init).then(response => response.json());
    }

    // ===================================
    //  Actions
    // ===================================

    _handleActionClick(e) {
        // По времени самого нажатия: на слабом телефоне второе нажатие ждёт в очереди, пока меняется экран, и иначе прошло бы защиту
        if (e.timeStamp < this.ignoreActionUntil) return;
        if (this.phase === 'setup') {
            this._startGame();
        } else if (this.phase === 'playing') {
            this._cashout();
        } else if (this.phase === 'ended') {
            this._newGame();
        } else if (this.phase === 'unavailable') {
            this._loadState();
        }
    }

    async _startGame() {
        const betAmount = this._betValue();
        const currency = this.app.currency;

        // Кнопка уже выключена, причина видна в поле суммы
        if (this.isProcessing || this._betProblem(betAmount)) return;

        this.isProcessing = true;
        this.elements.betInput.blur();
        this._hideAlert();
        this.elements.actionBtn.disabled = true;
        this.elements.actionBtn.classList.add('is-busy');
        this.elements.btnText.textContent = 'Запускаем…';

        let failure = null;
        try {
            const result = await this._request('start', { bet_amount: betAmount, currency });

            if (result.success) {
                // Ставка уже списана: баланс верен, даже если экран успели закрыть
                if (!this.mounted) {
                    this.app.updateBalance(result.new_balance, result.currency || currency);
                    return;
                }

                this.gameId = result.game_id;
                this.currency = result.currency || currency;
                this.betAmount = betAmount;
                this.preview = result.multipliers_preview || null;
                this.currentRow = 0;
                this.currentMultiplier = 1.0;
                this.potentialPayout = 0;
                this.revealedTiles = [];
                this.gridData = null;

                this.app.lockCurrency(this.currency);
                this.app.updateBalance(result.new_balance, this.currency);
                this.isProcessing = false;
                this.phase = 'playing';
                this._enterPlayingState();

                this._haptic('start');
                return;
            }
            failure = this._refusal(result, 'Игра не началась. Попробуйте ещё раз');
        } catch (error) {
            console.error('[Tower] Start error:', error);
            failure = 'Нет связи с сервером. Попробуйте ещё раз';
        }

        if (!this.mounted) return;
        await this._syncAfterFailure(failure);
        if (!this.mounted) return;
        this.isProcessing = false;
        if (this.phase === 'setup') this._resetActionButton();
    }

    async _revealTile(row, col) {
        if (this.phase !== 'playing' || !this.gameId || this.isProcessing) return;

        // Только текущий этаж
        if (row !== this.currentRow) return;

        this.isProcessing = true;
        this.fieldFlight = null;
        this._hideAlert();

        // Нажатое окно отмечено сразу, остальные на этаже заблокированы до ответа
        const tile = this._tile(row, col);
        const keyboard = tile.matches(':focus-visible');
        this._setRowPending(row, tile);
        this._haptic('tap');

        let failure = null;
        try {
            const result = await this._request('reveal', { game_id: this.gameId, row, col });
            if (!this.mounted) return;

            if (!this.scene && !TowerGame.artDone) {
                await Promise.race([this._windowArtReady(tile), new Promise(done => setTimeout(done, TOWER_REVEAL_WAIT_MS))]);
                if (!this.mounted) return;
            }

            // Замер до снятия отметки: после него чтение стилей запускало бы обратные переходы, которые тут же отменяются
            const draw = result.success ? this._curtainPlan(tile) : null;
            this._setRowPending(row, null);

            if (result.success) {
                this.revealedTiles.push({ row, col });

                if (result.is_trap) {
                    this._endGame({ won: false, amount: this.betAmount, grid: result.grid, hit: { row, col }, draw });
                } else {
                    this._climb(row, col, result, keyboard, draw);
                }
                this.isProcessing = false;
                return;
            }
            failure = this._refusal(result, 'Ход не прошёл. Нажмите окно ещё раз');
        } catch (error) {
            console.error('[Tower] Reveal error:', error);
            if (!this.mounted) return;
            this._setRowPending(row, null);
            failure = 'Нет связи с сервером. Нажмите окно ещё раз';
        }

        await this._syncAfterFailure(failure);
        if (!this.mounted) return;
        if (this.phase === 'playing') this._activateRow(this.currentRow);
        this.isProcessing = false;
    }

    /** Безопасное окно: свет загорается, следующий этаж готов, цифры считаются к новому значению. */
    _climb(row, col, result, keyboard, draw) {
        const fromMultiplier = this.currentMultiplier;
        // Первый этаж считается от ставки: сумма на кону просто растёт
        const fromPayout = this.potentialPayout || this.betAmount;
        const fromNext = this._nextPayout();

        this._drawCurtains(this._tile(row, col), draw);
        this._showSafe(row, col, false);
        this._moveDuck(row, col);
        this._haptic('safe');

        this.currentMultiplier = result.current_multiplier;
        this.potentialPayout = result.potential_payout;
        this.currentRow = result.current_row;

        this._updateCashoutButton(fromPayout);
        const count = () => {
            this._updateFloorInfo();
            this._animateCounters(fromMultiplier, fromPayout, fromNext);
            this._feelGain(this.potentialPayout - fromPayout);
        };

        if (result.game_over && result.auto_cashout) {
            // Все этажи пройдены: выигрыш забран сам
            count();
            this.app.updateBalance(result.new_balance, this.currency);
            this._haptic('win');
            this._endGame({ won: true, amount: result.payout, grid: result.grid });
            return;
        }

        // Следующий этаж можно жать сразу, но первый кадр принадлежит шторе: она едет без главного потока, а этаж, лифт и цифры идут следом
        this._enableRow(this.currentRow);
        this._afterPaint(() => {
            if (this.phase !== 'playing') return;
            count();
            this._lightRow(this.currentRow);
            this.elements.status.textContent = `Этаж ${row + 1} пройден, ${this.app.formatMultiplier(this.currentMultiplier)}`;
            if (keyboard) this._tile(this.currentRow, col)?.focus();
        });
    }

    async _cashout() {
        // Пока идёт ход, его исход неизвестен: вывод ждёт ответа
        if (this.phase !== 'playing' || !this.gameId || this.isProcessing) return;
        if (this.revealedTiles.length === 0) {
            this._showAlert('Пройдите хотя бы один этаж');
            return;
        }

        this.isProcessing = true;
        this._hideAlert();
        this.elements.actionBtn.disabled = true;
        this.elements.actionBtn.classList.add('is-busy');
        this.elements.btnText.textContent = 'Забираем…';

        let failure = null;
        try {
            const result = await this._request('cashout', { game_id: this.gameId });

            if (result.success) {
                // Деньги начислены: баланс верен, даже если экран успели закрыть
                this.app.updateBalance(result.new_balance, this.currency);
                if (!this.mounted) return;

                this._haptic('win');
                this._endGame({ won: true, amount: result.payout, grid: result.grid });
                return;
            }
            failure = this._refusal(result, 'Не удалось забрать выигрыш. Нажмите «Забрать» ещё раз');
        } catch (error) {
            console.error('[Tower] Cashout error:', error);
            failure = 'Нет связи с сервером. Нажмите «Забрать» ещё раз';
        }

        if (!this.mounted) return;
        await this._syncAfterFailure(failure);
        if (!this.mounted) return;
        this.isProcessing = false;
        if (this.phase === 'playing') this._updateCashoutButton();
    }

    /**
     * Отказ или обрыв. Сервер мог уже закрыть игру по таймауту или засчитать ход,
     * ответ на который потерялся, и тогда каждая следующая попытка получала бы отказ.
     * Один запрос сверяет клиента с сервером. Нет ответа и здесь: всё остаётся как
     * есть, игрок повторит сам.
     */
    async _syncAfterFailure(message) {
        let state = null;
        try {
            state = await this._request('active');
        } catch (error) {
            console.error('[Tower] Sync error:', error);
        }
        if (!this.mounted) return;

        if (!state || !state.config) {
            this._showAlert(message);
            return;
        }

        if (state.balances) this.app.setBalances(state.balances);

        if (!state.game) {
            if (this.phase === 'playing') {
                this._closedByServer(state.closed);
                return;
            }
            if (state.closed) this._showClosedNotice(state.closed);
            // Сумма больше не проходит, например денег стало меньше: причина окажется в самом поле, второе сообщение не нужно
            else if (!this._betProblem(this._betValue())) this._showAlert(message);
            return;
        }

        const inStep = this.phase === 'playing'
            && state.game.game_id === this.gameId
            && state.game.current_row === this.currentRow;
        if (inStep) {
            this._showAlert(message);
            return;
        }
        this._resumeGame(state.game);
        this._showAlert('Партия восстановлена. Продолжайте', 'info');
    }

    _newGame() {
        this.phase = 'setup';
        this.gameId = null;
        this.currentRow = 0;
        this.currentMultiplier = 1.0;
        this.potentialPayout = 0;
        this.revealedTiles = [];
        this.gridData = null;
        this.isProcessing = false;
        clearTimeout(this.counterFrame);
        this._hideAlert();

        // Кнопка отвечает сразу, а смена поля занимает на слабом телефоне сотни миллисекунд и идёт следом
        this._resetActionButton();
        this.ignoreActionUntil = performance.now() + TOWER_START_GUARD_MS;

        this._afterPaint(() => {
            // Все записи внутри одного шага и ни одного чтения после них: стили и раскладка всех окон считаются один раз в кадре, а не внутри таймера
            this._flipField(() => {
                this._resetGrid(true);
                this.elements.grid.classList.add('is-idle');
                this.elements.status.textContent = '';
                this.app.clearResult(this.elements.resultSlot);
                this.elements.statsBar.classList.add('hidden');
                this.elements.setupSection.classList.remove('hidden');
            }, this.setupShape);
            // Поле сменило высоту: кабину на первый этаж в этом же кадре ставит liftWatcher, уже после раскладки. Высота не сменилась: следующий шаг
            this.liftRow = 0;
            this._countLift(this.config?.multipliers[0], true);
            this._afterPaint(() => this._placeLift(true));
            // Защита считается от момента, когда экран уже сменился: на слабом телефоне смена съедает её целиком
            this.ignoreActionUntil = performance.now() + TOWER_START_GUARD_MS;
        });
    }

    async _loadState() {
        this.phase = 'loading';
        this.elements.message.classList.add('hidden');
        this.elements.setupSection.classList.remove('is-unavailable');
        this.elements.setupSection.inert = false;
        this.elements.actionBtn.disabled = true;
        this.elements.btnText.textContent = 'Загружаем…';

        try {
            const result = await this._request('active');
            if (!this.mounted) return;
            if (!result.config) throw new Error(result.detail || 'No game config');

            this.config = result.config;
            this._renderBuilding(result.config);
            this.phase = 'setup';
            if (result.closed) {
                if (result.balances) this.app.setBalances(result.balances);
                this._showClosedNotice(result.closed);
            }
            this._resetActionButton();

            if (result.success && result.game) this._resumeGame(result.game);
            this._scenePlan();
        } catch (error) {
            console.error('[Tower] Load state error:', error);
            if (!this.mounted) return;
            this._sceneRelease();
            this.phase = 'unavailable';
            this.elements.message.classList.remove('hidden');
            this.elements.setupSection.classList.add('is-unavailable');
            this.elements.setupSection.inert = true;
            this.elements.actionBtn.disabled = false;
            this.elements.actionBtn.classList.remove('cashout-btn');
            this.elements.btnText.textContent = 'Повторить';
        }
    }

    /** Незавершённая игра с сервера: при входе в игру и после сверки. */
    _resumeGame(game) {
        this.gameId = game.game_id;
        this.currency = game.currency || this.app.currency;
        this.app.lockCurrency(this.currency);
        this.betAmount = game.bet;
        this.preview = game.multipliers_preview || null;
        this.currentRow = game.current_row;
        this.currentMultiplier = game.current_multiplier;
        this.revealedTiles = (game.revealed || []).map(([row, col]) => ({ row, col }));
        // До первого этажа забирать нечего, хотя сервер считает от ставки
        this.potentialPayout = this.revealedTiles.length ? game.potential_payout : 0;

        // Партия идёт: она доиграет на DOM без ожидания, холст включится со следующей
        this._sceneRelease();
        this._resetGrid();
        this.revealedTiles.forEach(({ row, col }) => this._showSafe(row, col));
        const last = this.revealedTiles[this.revealedTiles.length - 1];
        if (last) this._moveDuck(last.row, last.col);

        this.phase = 'playing';
        this._enterPlayingState();
    }

    _renderBuilding(config, bare = false) {
        const { grid, building } = this.elements;
        const shape = `${config.rows}x${config.cols}`;
        if (grid.dataset.shape === shape) {
            // Здание той же формы уже стоит: цифры ложатся на место, окна не пересоздаются и не перерисовываются
            grid.querySelectorAll('.tower-row').forEach((row) => {
                row.querySelector('.tower-plate').textContent = this._rowMultiplier(config.multipliers[row.dataset.row]);
            });
        } else {
            grid.innerHTML = this._generateTowerRows(config, bare);
            grid.dataset.shape = shape;
        }
        grid.classList.remove('is-won', 'is-lost', 'is-full');
        grid.classList.add('is-idle');
        building.style.setProperty('--tower-rows', config.rows);
        // Кабину поставит liftWatcher после первой раскладки: замер здесь считал бы её заранее
        this.liftRow = 0;
        this._countLift(config.multipliers[0], true);
        if (!window.ResizeObserver) this._placeLift(true);
    }

    // ===================================
    //  Лифт: шкала на фасаде
    // ===================================

    /** Кабина едет на этаж row и везёт число value. still: встаёт на место без движения. delay: когда трогается, если стояла. */
    _moveLift(row, value, still = false, delay = 0) {
        const moved = row !== this.liftRow;
        this.liftRow = row;
        this._placeLift(still, delay);
        const motion = this.liftMotion;
        this._countLift(value, still, motion ? Math.max(0, motion.start - performance.now()) : delay, motion?.ease);
        if (moved && !still && value > 0) this._twinkleLift();
    }

    /** Неверное окно: трос рвётся, кабина падает с ускорением вместе с темнотой на пути и подпрыгивает на дне шахты. */
    _dropLift() {
        const lift = this.elements.grid.querySelector('.tower-lift');
        const floors = this.liftRow;
        const from = this._isCalm() ? 0 : new DOMMatrixReadOnly(getComputedStyle(lift).transform).m42;
        const plan = TOWER_FINALE.lost;
        this._moveLift(0, 0, false, plan.dark);
        if (this._isCalm() || !lift.animate || !floors) return;

        const to = parseFloat(lift.parentElement.style.getPropertyValue('--tower-lift-y'));
        // Первый отрезок ключей это само падение: число летит вниз вместе с кабиной
        const fall = floors * plan.darkFloor + 120;
        this._countLift(0, false, plan.dark, TOWER_LIFT_FALL_EASE, fall);
        this.scene?.dropLift({ from, to, floors, delay: plan.dark, duration: fall / 0.72 });
        lift.animate([
            { transform: `translateY(${from}px)`, easing: `cubic-bezier(${TOWER_LIFT_FALL_EASE})` },
            { transform: `translateY(${to}px)`, offset: 0.72, easing: 'ease-out' },
            { transform: `translateY(${to - 7}px)`, offset: 0.86, easing: 'ease-in' },
            { transform: `translateY(${to}px)` },
        ], { duration: fall / 0.72, delay: plan.dark, fill: 'backwards' });
    }

    /** Кабина приехала: искры на кромках загораются по одной и остаются. */
    _twinkleLift() {
        if (this._isCalm()) return;
        if (this.scene) {
            this.scene.twinkle();
            return;
        }
        this.elements.grid.querySelectorAll('.tower-lift-spark').forEach((spark, index) => {
            spark.animate?.([
                { opacity: 0, transform: 'scale(0.2) rotate(-40deg)' },
                { opacity: 1, transform: 'scale(1.4) rotate(0deg)', offset: 0.45 },
                { opacity: 1, transform: 'none' },
            ], { duration: 560, delay: TOWER_LIFT_DELAY_MS + 240 + index * 90, easing: 'ease-out', fill: 'backwards' });
        });
    }

    /**
     * Как кабина поедет к новому месту. Стояла: трогается через delay обычной кривой. Ещё ждёт старта: старт не сдвигается.
     * Уже в пути: едет сразу, а кривая начинается с той скорости, что есть сейчас. Ход каждые 280 мс не останавливает кабину
     * и не обнуляет её разгон, а задержка и разгон заново каждый раз держали бы её на месте.
     */
    _planLift(y, delay) {
        const last = this.liftMotion;
        if (last?.to === y) return last;
        const now = performance.now();
        const plan = { start: now + delay, from: this.liftY, to: y, ease: TOWER_LIFT_EASE };
        if (!last || now >= last.start + TOWER_LIFT_MS) return plan;
        if (now < last.start) return { ...plan, start: last.start, from: last.from };

        const { value, slope } = this._curve(last.ease, (now - last.start) / TOWER_LIFT_MS);
        const from = last.from + (last.to - last.from) * value;
        // Скорость кабины в долях нового пути за всё время движения: это и есть наклон кривой в её начале
        const speed = y === from ? 0 : (last.to - last.from) * slope / (y - from);
        const { x1, x2, maxSlope } = TOWER_LIFT_ROLL;
        return { start: now, from, to: y, ease: [x1, x1 * Math.max(0, Math.min(maxSlope, speed)), x2, 1] };
    }

    /** Кривая cubic-bezier в момент time от 0 до 1: значение и наклон. Считается как в браузере, поэтому идёт в такт с transition. */
    _curve([x1, y1, x2, y2], time) {
        const point = (a, b, t) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * b + t ** 3;
        const rate = (a, b, t) => 3 * (1 - t) ** 2 * a + 6 * (1 - t) * t * (b - a) + 3 * t ** 2 * (1 - b);
        let t = time;
        for (let step = 0; step < 5; step++) {
            t = Math.max(0, Math.min(1, t - (point(x1, x2, t) - time) / Math.max(rate(x1, x2, t), 0.05)));
        }
        return { value: point(y1, y2, t), slope: rate(y1, y2, t) / Math.max(rate(x1, x2, t), 0.05) };
    }

    /** Ставит только переменные: раскладка не меняется, едут одни transform. */
    _placeLift(still = false, delay = 0) {
        const { grid } = this.elements;
        const lift = grid?.querySelector('.tower-lift');
        const rowEl = this._row(this.liftRow);
        if (!lift || !rowEl || !grid.offsetHeight) return;

        // На сжатом этаже кабина ниже, чтобы не лезть на табличку соседнего
        const height = Math.min(TOWER_LIFT_H, rowEl.offsetHeight);
        const y = rowEl.offsetTop + Math.round((rowEl.offsetHeight - height) / 2);
        const fill = Math.max(0, 1 - (y + height / 2) / grid.offsetHeight);

        this.liftMotion = still || this._isCalm() ? null : this._planLift(y, delay);
        const motion = this.liftMotion;
        this.liftY = y;
        this.scene?.placeLift(this.liftRow, { y, height, fill, still, delay, motion });

        if (still) grid.classList.add('is-lift-still');
        lift.parentElement.style.setProperty('--tower-lift-h', `${height}px`);
        // Верх кабины влезает на этаж от 32 px, ниже он лёг бы на табличку соседнего
        lift.classList.toggle('is-low', rowEl.offsetHeight < 32);
        // Только на лифт: наследуемая переменная на сетке пересчитывала бы стили всех 30 окон на каждом ходу
        [lift.parentElement, grid.querySelector('.tower-lift-shaft')].forEach((el) => {
            el.style.setProperty('--tower-lift-y', `${y}px`);
            el.style.setProperty('--tower-lift-fill', fill.toFixed(4));
            el.style.setProperty('--tower-lift-row', this.liftRow);
            if (motion) {
                el.style.setProperty('--tower-lift-ease', `cubic-bezier(${motion.ease})`);
                el.style.setProperty('--tower-lift-delay', `${Math.round(Math.max(0, motion.start - performance.now()))}ms`);
            }
        });
        if (still) {
            void grid.offsetHeight;
            grid.classList.remove('is-lift-still');
        }
    }

    /** Число на кабине растёт, пока она едет: те же задержка, время и кривая, что у движения. */
    _countLift(value, still = false, delay = 0, ease = TOWER_LIFT_EASE, duration = TOWER_LIFT_MS) {
        clearTimeout(this.liftFrame);
        const el = this.elements.grid?.querySelector('.tower-lift-digits');
        if (!el) return;

        const show = (number) => {
            this.liftValue = number;
            this._setText(el, this._rowMultiplier(number));
        };
        const from = this.liftValue;
        if (still || this._isCalm() || from === undefined || value === undefined || from === value) {
            show(value);
            return;
        }

        this._runCount('liftFrame', duration, delay, eased => show(from + (value - from) * eased), ease);
    }

    /**
     * Подсчёт цифры одной кривой. Таймер, а не requestAnimationFrame: тот заставлял бы главный поток считать
     * каждый кадр вместе со стилями всех идущих анимаций, а шторам и утке он не нужен. timer: поле, в котором живёт номер таймера.
     * ease: своя кривая cubic-bezier, без неё цифра быстро бежит и плавно садится.
     */
    _runCount(timer, duration, delay, draw, ease = null) {
        clearTimeout(this[timer]);
        const startedAt = performance.now() + delay;
        const tick = () => {
            if (!this.mounted) return;
            const progress = Math.max(0, Math.min(1, (performance.now() - startedAt) / duration));
            draw(ease ? this._curve(ease, progress).value : 1 - (1 - progress) ** 3);
            if (progress < 1) this[timer] = setTimeout(tick, TOWER_COUNT_TICK_MS);
        };
        draw(0);
        this[timer] = setTimeout(tick, delay + TOWER_COUNT_TICK_MS);
    }

    // ===================================
    //  UI State Transitions
    // ===================================

    _enterPlayingState() {
        this._finishClosing();
        this.sceneBridge?.begin();
        this.elements.status.textContent = '';
        // Все записи до замера кабины в _activateRow: стили и раскладка считаются один раз
        this._flipField(() => {
            this.app.clearResult(this.elements.resultSlot);
            this.elements.setupSection.classList.add('hidden');
            this.elements.statsBar.classList.remove('hidden');
            this.elements.grid.classList.remove('is-idle');
            this._updateCashoutButton();
            this._updateFloorInfo();
            this.elements.payoutCurrency.innerHTML = this.app.currencyGlyph(this.currency);
            this.elements.nextCurrency.innerHTML = this.app.currencyGlyph(this.currency);
            this._setCounters(this.currentMultiplier, this.potentialPayout, this._nextPayout());
            // Партия началась или вернулась: кабина уже стоит на своём этаже, а не едет к нему вместе с полем
            this._activateRow(this.currentRow, true);
        });
        this._fitStats();
    }

    /**
     * Поле меняет высоту вместе с панелями под ним. Раскладка меняется сразу, а
     * движение рисует один transform одного элемента: от прежней высоты к новой.
     * Этажи сжимаются вместе с полем, а вывеска и дверь держат форму: на них обратный масштаб на том же отрезке.
     * known: высоты цели уже известны, движение заводится до записей. Замер и сам animate() после них считали бы внутри таймера стили и раскладку всех окон с комнатами и утками.
     */
    _flipField(change, known = null) {
        const { gridSection: field, gameConsole, setupSection } = this.elements;
        const before = field.offsetHeight;
        const consoleBefore = gameConsole.offsetHeight;
        const formShown = !setupSection.classList.contains('hidden');
        const easing = getComputedStyle(field).getPropertyValue('--ease').trim() || 'ease-out';
        const screen = `${window.innerWidth}x${window.innerHeight}`;
        const target = known?.screen === screen ? known : null;
        // Форма сейчас на экране: такими поле и панель будут при возврате к ней
        if (formShown) this.setupShape = { field: before, console: consoleBefore, screen };
        this.fieldFlight = null;
        if (target) {
            this._playFlip({ before, after: target.field, consoleBefore, consoleAfter: target.console, easing, formShown });
            change();
            return;
        }
        change();
        this._playFlip({ before, after: field.offsetHeight, consoleBefore, consoleAfter: gameConsole.offsetHeight, easing, formShown });
    }

    _playFlip({ before, after, consoleBefore, consoleAfter, easing, formShown }) {
        const { gridSection: field, gameConsole, setupSection } = this.elements;
        if (this._isCalm() || !before || !after || before === after || !field.animate) return;
        const timing = { duration: TOWER_SLOW_MS, easing };
        // Замер до анимации: сейчас этаж на своём конечном месте
        const flight = this.phase === 'playing' ? this._flightBand(before / after) : null;
        const growth = field.animate([{ transform: `scaleY(${before / after})` }, { transform: 'none' }], timing);
        if (flight) {
            this.fieldFlight = flight;
            growth.onfinish = () => { flight.until = performance.now() + TOWER_FLIGHT_GRACE_MS; };
        }
        if (!this.scene) {
            const keepShape = [{ transform: `scaleY(${after / before})` }, { transform: 'none' }];
            this.elements.building.querySelector('.tower-roof').animate(keepShape, timing);
            this.elements.building.querySelector('.tower-ground').animate(keepShape, timing);
        }
        // Фон панели едет вместе с низом поля, а кнопка и цифры уже на своих местах
        const drop = consoleBefore - consoleAfter;
        gameConsole.animate({ transform: [`scaleY(${consoleBefore / consoleAfter})`, 'none'] }, { ...timing, pseudoElement: '::before' });
        gameConsole.animate({ opacity: [0, 1] }, { ...timing, pseudoElement: '::after' });
        // Форма не пропадает рывком: гаснет и уходит вниз вместе с верхом панели
        if (formShown && setupSection.classList.contains('hidden')) {
            setupSection.classList.add('is-leaving');
            const leaving = setupSection.animate([{ transform: 'none', opacity: 1 }, { opacity: 0, offset: 0.8 }, { transform: `translateY(${drop}px)`, opacity: 0 }], timing);
            leaving.onfinish = leaving.oncancel = () => setupSection.classList.remove('is-leaving');
        }
    }

    /** Полоса экрана, по которой едет текущий этаж, пока поле меняет высоту: верх поля стоит, всё ниже него сжато в scale раз. */
    _flightBand(scale) {
        const fieldTop = this.elements.gridSection.getBoundingClientRect().top;
        const { top, bottom } = this._row(this.currentRow).getBoundingClientRect();
        const scaled = edge => fieldTop + (edge - fieldTop) * scale;
        return { top: Math.min(top, scaled(top)), bottom: Math.max(bottom, scaled(bottom)), until: Infinity };
    }

    /**
     * Поле ещё едет после старта партии, а слабый телефон может начать это движение с опозданием. Палец бил по этажу там, где видел его,
     * но к моменту нажатия под ним уже запертый этаж выше. Нажатие в этой полосе достаётся окну текущего этажа в том же столбце.
     * Только одно: первый ход снимает полосу, и двойное нажатие не откроет следующий этаж.
     */
    _tileInFlight(e) {
        const flight = this.fieldFlight;
        if (!flight || e.timeStamp > flight.until || e.clientY < flight.top || e.clientY > flight.bottom) return null;
        const tiles = [...this._row(this.currentRow).querySelectorAll('.tower-tile')];
        return tiles.find((tile) => {
            const { left, right } = tile.getBoundingClientRect();
            return e.clientX >= left && e.clientX < right;
        }) || null;
    }

    _isCalm() {
        return this.app.perfLow || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    /** Будет ли холст на этом экране. Слабому устройству, reduced motion, низкому экрану и без WebGL ни файлов, ни ожидания, ни работы: сразу DOM. */
    static sceneWanted(app) {
        if (app._isCalm() || typeof ResizeObserver === 'undefined' || window.matchMedia('(max-height: 667px)').matches) return false;
        if (TowerGame.webgl === undefined) {
            const gl = document.createElement('canvas').getContext('webgl');
            TowerGame.webgl = Boolean(gl);
            gl?.getExtension('WEBGL_lose_context')?.loseContext();
        }
        return TowerGame.webgl;
    }

    /** Подготовка холста на фоне, не дожидаясь входа в Башню, см. tower-scene-shelf.js. Файлы холста по одному, в простое. */
    static async prepareScene(app) {
        for (const url of TOWER_SCENE_PARTS) {
            await new Promise(done => app._whenIdle(done));
            await app._loadJS(versioned(url));
        }
        TowerScenePrep.of(app).start();
    }

    /**
     * Карта здания без входа в игру: та же разметка в тех же стилях, в скрытой копии экрана того же размера. Окна без содержимого, как на холсте: считается только раскладка.
     * Порции с паузами turn(): разметка, стили, раскладка настройки, раскладка партии. Копия не рисуется. null: этаж мал под палец, холста на таком экране не будет.
     */
    static async readSceneMaps(app, turn) {
        await turn();
        const container = app.el.viewContainer;
        const host = document.createElement('div');
        host.className = 'game-root tower-game-wrapper tower-scene-probe';
        host.setAttribute('aria-hidden', 'true');
        host.inert = true;
        // Точная дробная высота, а не clientHeight: иначе карта расходится с настоящей на доли пикселя, и фасад рисуется заново
        const { top, height } = container.getBoundingClientRect();
        host.style.top = `${top}px`;
        host.style.height = `${height}px`;
        const probe = new TowerGame(app);
        host.innerHTML = probe._generateHTML();
        probe._cacheElements(host);
        probe._bindEvents();
        probe._applyCurrency(true);
        probe._renderBuilding(TOWER_PLACEHOLDER, true);
        const bridge = new TowerSceneBridge(probe);
        probe.elements.gridSection.dataset.render = 'canvas';
        try {
            await turn();
            document.body.appendChild(host);
            // Только стили, без раскладки: они самая дорогая часть и идут отдельной порцией
            getComputedStyle(host).getPropertyValue('--tower-art-k');
            await turn();
            const setup = bridge._readMap();
            await turn();
            const play = bridge._readPlayMap();
            if (play.lift.floorH < TOWER_CANVAS_MIN_FLOOR || !TowerSceneBridge._steady(setup) || !TowerSceneBridge._steady(play)) return null;
            return { setup, play };
        } finally {
            probe.amount?.destroy();
            host.remove();
        }
    }

    /** Холст будет: игрок видит каркас загрузки, а не здание на DOM с переключением потом. Настоящий экран уже стоит под каркасом, с него снимается карта. */
    _holdForScene() {
        if (!TowerGame.sceneWanted(this.app)) return;
        this.elements.gridSection.dataset.render = 'canvas';
        this.sceneWait = new Promise((done) => {
            this.sceneWaitDone = done;
        });
        this.sceneWaitTimer = setTimeout(() => this._sceneRelease(), TOWER_SCENE_HOLD_MS);
    }

    /** Ждать больше нечего: холст на экране, партия уже идёт, ошибка или вышло время. Холста нет: игрок идёт на DOM, рисунки для него пора грузить. */
    _sceneRelease() {
        if (!this.sceneWaitDone) return;
        clearTimeout(this.sceneWaitTimer);
        const done = this.sceneWaitDone;
        this.sceneWaitDone = null;
        this.sceneWait = null;
        if (typeof TowerScenePrep !== 'undefined') TowerScenePrep.current?.relax();
        if (this.mounted && !this.scene) {
            this.elements.gridSection.dataset.render = 'dom';
            this._loadRestArt();
        }
        done();
    }

    /** Первый кадр холста в этом же кадре уходит на экран, каркас гаснет поверх него. Без рисунков DOM-версии: кнопка ставки ждёт не их. */
    _sceneShown() {
        const { building, grid } = this.elements;
        this.buildingShown = true;
        building.classList.remove('is-waiting-art');
        grid.classList.remove('is-art-first');
        this._syncBet();
        requestAnimationFrame(() => this._sceneRelease());
    }

    /** Холст на этом экране больше не включится: здание на DOM до конца экрана, и готовые картинки снова нужны. */
    _sceneFailed() {
        this._sceneRelease();
        if (!this.mounted) return;
        this._loadRestArt();
        this._bakeArt();
    }

    /** Включает здание на холсте. Ошибка здесь не должна мешать партии. */
    _scenePlan() {
        if (!TowerGame.sceneWanted(this.app)) return;
        if (!this.sceneParts) {
            this.sceneParts = this._loadSceneParts().catch((error) => {
                console.warn('[Tower] Canvas:', error);
                this._sceneRelease();
            });
            return;
        }
        try {
            if (!this.sceneBridge && typeof TowerSceneBridge !== 'undefined' && TowerSceneBridge.allowed(this)) this.sceneBridge = new TowerSceneBridge(this);
            this.sceneBridge?.plan();
        } catch (error) {
            console.warn('[Tower] Canvas:', error);
        }
    }

    /** Игрок ждёт холст: файлы сразу. Уже идёт на DOM: здание видно раньше, на плохой сети файлы холста не встают в очередь вперёд его рисунков. */
    async _loadSceneParts() {
        while (this.mounted && !this.sceneWait && !this.buildingShown) await new Promise(done => setTimeout(done, TOWER_SCENE_WAIT_MS));
        if (!this.mounted) {
            this.sceneParts = null;
            return;
        }
        await Promise.all(TOWER_SCENE_PARTS.map(url => this.app._loadJS(versioned(url))));
        if (!this.mounted) return;
        this._scenePlan();
        // Файл куска не разобрался: класса нет, партия идёт на DOM
        if (!this.sceneBridge) this._sceneRelease();
    }

    /** Для того, что app готовит заранее: пока холст идёт по кадрам, длинная задача остановила бы его. */
    framesRunning() {
        return Boolean(this.scene?.running);
    }

    /** Тактильный отклик партии: щелчок нажатия, шаг на этаж, отказ при проигрыше, успех при выигрыше. */
    _haptic(kind) {
        if (!this.app._supportsHaptics()) {
            // В обычном браузере только события партии: нажатие и так видно
            if (kind !== 'tap') this.app.vibrate(kind === 'safe' ? 'light' : 'heavy');
            return;
        }
        const feedback = this.tg.HapticFeedback;
        if (kind === 'tap') feedback.selectionChanged();
        else if (kind === 'start') feedback.impactOccurred('medium');
        else if (kind === 'safe') feedback.impactOccurred('light');
        else if (kind === 'trap') feedback.notificationOccurred('error');
        else if (kind === 'win') feedback.notificationOccurred('success');
    }

    /** Адреса всех рисунков из tower.css, с правилами внутри @media. */
    static _artUrls() {
        const sheet = [...document.styleSheets].find(item => item.href?.includes('/tower/tower.css'));
        if (!sheet) return [];
        const urls = new Set();
        const walk = (rules) => {
            for (const rule of rules) {
                if (rule.cssRules?.length) walk(rule.cssRules);
                for (const match of (rule.style?.cssText || '').matchAll(/url\("?([^")]*\/assets\/tower\/[^")]+)"?\)/g)) {
                    urls.add(new URL(match[1], sheet.href).href);
                }
            }
        };
        walk(sheet.cssRules);
        return [...urls];
    }

    /**
     * Рисунки грузятся заранее и один раз за сессию: штора не открывает пустоту, утка и комнаты
     * не догружаются на глазах. Ссылки на картинки живут в классе, иначе кэш их отпустит.
     * Сначала идёт то, что видно при закрытых шторах. Эту часть можно начать, пока игрок ещё на главной,
     * см. _preloadTowerArt в app.js: тогда при первом входе здание уже стоит.
     */
    static loadFirstArt() {
        if (TowerGame.art) return;
        const urls = TowerGame._artUrls();
        TowerGame.art = TowerGame._loadArt(urls.filter(url => TOWER_ART_FIRST.test(url)));
        TowerGame.artRest = urls.filter(url => !TOWER_ART_FIRST.test(url));
        TowerGame.artFirst = Promise.race([TowerGame._artSettled(TowerGame.art), new Promise(done => setTimeout(done, TOWER_ART_HANG_MS))])
            .then(() => { TowerGame.artFirstDone = true; });
    }

    /**
     * Первый показ здания дорог: браузер растрирует десятки векторных рисунков под размер окон, и первый кадр входа стоял бы сотни миллисекунд.
     * Один раз экран собирается невидимым в host: готовый растр остаётся в кэше браузера. Без запросов к серверу и без номеров за шторами.
     * Возвращает уборку.
     */
    static warmFirstPaint(app, host) {
        const probe = new TowerGame(app);
        host.innerHTML = probe._generateHTML();
        probe._cacheElements(host);
        probe._bindEvents();
        probe.elements.grid.classList.add('is-art-first');
        probe._applyCurrency(true);
        probe._renderBuilding(TOWER_PLACEHOLDER);
        return () => probe.amount?.destroy();
    }

    static _loadArt(urls) {
        return urls.map((url) => {
            const image = new Image();
            image.src = url;
            return image;
        });
    }

    static _artSettled(images) {
        return Promise.all(images.map(image => image.decode?.().catch(() => {})));
    }

    /**
     * Здание показывается с первой очередью рисунков, целиком, а не кусками, но ждёт не дольше TOWER_ART_WAIT_MS:
     * на плохой связи лучше здание без части рисунков, чем пустое поле.
     * Номера до этого не запрашиваются, иначе встанут в очередь вперёд здания.
     */
    _showWhenArtReady() {
        TowerGame.loadFirstArt();
        if (!this.sceneWait) this._loadRestArt();
        if (TowerGame.artFirstDone) {
            this.buildingShown = true;
            return;
        }

        const { building, grid } = this.elements;
        const show = () => {
            building.classList.remove('is-waiting-art');
            this.buildingShown = true;
            this._syncBet();
        };
        building.classList.add('is-waiting-art');
        grid.classList.add('is-art-first');
        TowerGame.artFirst.then(() => {
            grid.classList.remove('is-art-first');
            return this.sceneWait ? null : this._bakeClosedWindows();
        }).then(show, show);
        // Рисунки здания уже пришли: здание покажется вот-вот, готовыми картинками
        setTimeout(() => { if (!TowerGame.artFirstDone) show(); }, TOWER_ART_WAIT_MS);
    }

    /** Номера и утки для DOM-версии. Здание на холсте их не показывает: у него свои листы, а эти картинки заняли бы память и главный поток. */
    _loadRestArt() {
        if (TowerGame.artLoaded) return;
        TowerGame.artLoaded = TowerGame.artFirst.then(() => {
            const rest = TowerGame._loadArt(this._artInOrder(TowerGame.artRest));
            TowerGame.art.push(...rest);
            return TowerGame._artSettled(rest);
        }).then(() => { TowerGame.artDone = true; });
    }

    /** Порядок номеров и уток: сначала собранные шторы, потом окна этажа, который откроется первым, и так снизу вверх. Салют последним. */
    _artInOrder(urls) {
        const ordered = new Set(urls.filter(url => url.includes('/window-drapes')));
        const rows = this.config?.rows || TOWER_PLACEHOLDER.rows;
        const tiles = [];
        for (let row = this.currentRow; row < rows; row++) {
            this._row(row)?.querySelectorAll('.tower-tile').forEach(tile => tiles.push(tile));
        }
        this._artOfTiles(tiles).forEach(url => ordered.add(url));
        return [...ordered, ...urls.filter(url => !ordered.has(url))];
    }

    /**
     * Рисунки за шторами этих окон: номер во всех видах и поза утки. Поза записана в стилях по этажу и столбцу, поэтому читается с пробной утки.
     * Пробные утки ставятся все сразу: по одной каждая заставляла бы заново считать стили при входе на экран.
     */
    _artOfTiles(tiles) {
        const probes = tiles.map((tile) => {
            const probe = document.createElement('span');
            probe.className = 'tower-duck';
            probe.style.display = 'none';
            tile.querySelector('.tower-room').appendChild(probe);
            return probe;
        });
        const values = probes.flatMap((probe) => {
            const roomStyle = getComputedStyle(probe.parentElement);
            return [
                ...['--room-back', '--room-front', '--room-dark', '--room-empty'].map(name => roomStyle.getPropertyValue(name)),
                ...[null, '::before', '::after'].map(pseudo => getComputedStyle(probe, pseudo).backgroundImage),
            ];
        });
        probes.forEach(probe => probe.remove());
        return values.map(value => value.match(/url\("?([^")]+)"?\)/)?.[1]).filter(Boolean).map(url => new URL(url, location.href).href);
    }

    /** Всё, что увидит открывшееся окно, уже пришло по сети. Остальные номера могут ещё идти, их штора не ждёт. */
    async _windowArtReady(tile) {
        await TowerGame.artFirst;
        const wanted = new Set(this._artOfTiles([tile]));
        const images = TowerGame.art.filter(image => wanted.has(image.src) || image.src.includes('/window-drapes'));
        await Promise.all(images.map(image => image.decode?.().catch(() => {})));
    }

    /**
     * Размер готовой картинки в пикселях экрана: всё по окну в партии, в настройке оно ниже и картинка только уменьшается.
     * null: рисунок остаётся вектором. Фасад написан резиновым SVG и в готовую картинку не переводится, он и не повторяется на 30 окнах.
     */
    _bakeSize(image, { width, height, closedHeight, rim, rimLow, pixels }) {
        const name = image.src.split('/').pop();
        const roomHeight = height - rim - rimLow;
        const curtainWidth = 4 * (width / 2 - rim + 1);
        const ratio = image.naturalWidth / image.naturalHeight;
        // Браузер рисует элемент по целым пикселям экрана, ровно половина уходит вниз: тогда картинка ложится пиксель в пиксель и не мылится
        const box = (w, h) => [Math.round(w * pixels - 0.01), Math.round(h * pixels - 0.01)];

        if (name === 'window-curtains.svg') return box(curtainWidth, closedHeight - rim - rimLow);
        if (name === 'window-drapes.svg' || name === 'window-drapes-dark.svg') return box(curtainWidth, roomHeight);
        if (name === 'window-frame.svg' || name === 'window-glass.svg') return box(width, 120);
        if (name === 'window-slit.svg') return box(0.32 * width, 50);
        // Номер ложится на стекло по высоте, бока уходят за раму
        if (name.startsWith('room-')) return box(roomHeight * ratio, roomHeight);
        // Блок утки занимает 85 % высоты номера
        if (name.startsWith('duck-wash-')) return box(0.85 * roomHeight * ratio, 0.85 * roomHeight);
        return null;
    }

    /** Размер окна в партии. Пока игрок выбирает ставку, поле ниже: высота считается по тому, что освободит панель. */
    _bakeMetrics() {
        const { grid, setupSection, statsBar } = this.elements;
        const windowEl = grid.querySelector('.tower-window');
        const rows = this.config?.rows || TOWER_PLACEHOLDER.rows;
        const style = getComputedStyle(windowEl);
        const number = (name, fallback) => parseFloat(style.getPropertyValue(name)) || fallback;
        const freed = setupSection.classList.contains('hidden') ? 0 : setupSection.offsetHeight - (statsBar.offsetHeight || number('--metrics-h', 56));
        const rowHeight = Math.min(Math.floor((grid.clientHeight + Math.max(0, freed)) / rows), number('--tower-floor-max', 64));
        const pad = 2 * number('--tower-window-pad-y', 4);
        return {
            width: windowEl.offsetWidth,
            height: rowHeight - pad,
            // Закрытые шторы видны и на текущем этаже, на низком экране он выше остальных и с обычными отступами, а открытые номера нет
            closedHeight: Math.max(rowHeight, number('--tower-floor-touch', 44)) - 2 * (parseFloat(getComputedStyle(grid).getPropertyValue('--tower-window-pad-y')) || 4),
            rim: number('--tower-rim', 0),
            rimLow: number('--tower-rim-low', 0),
            pixels: window.devicePixelRatio || 1,
        };
    }

    /**
     * Разовая отрисовка. Рисунки окна повторяются на 30 окнах, и при каждой смене раскладки и в финале браузер считал бы их кривые
     * заново. Пока браузер свободен, они один раз рисуются в готовые картинки точного размера и подменяют файлы в правилах стилей:
     * вид тот же, а дальше только копируются пиксели. Не получилось с каким-то файлом: он остаётся SVG.
     */
    async _bakeArt() {
        if (TowerGame.bakeDone || TowerGame.bakeRunning || !document.createElement('canvas').toBlob) return;
        TowerGame.bakeRunning = true;
        try {
            await this._bakeClosedWindows();
            await TowerGame.artLoaded;
            if (!this.mounted) return;
            await this._bakeImages(TowerGame.art);
            if (this.mounted) TowerGame.bakeDone = true;
        } catch (error) {
            console.warn('[Tower] Bake:', error);
        } finally {
            TowerGame.bakeRunning = false;
        }
    }

    /**
     * Часть разовой отрисовки, которая не ждёт номера. Закрытые окна видны сразу и на 30 местах: здание показывается уже из готовых картинок,
     * и старт партии на худой связи не пересчитывает их кривые, пока идут остальные файлы. Пока поле скрыто, ждать покоя не нужно.
     * Рисунки пришли заранее и здание уже видно: отрисовка идёт в простое, чтобы не мешать входу на экран.
     */
    _bakeClosedWindows() {
        if (!TowerGame.closedBake) {
            TowerGame.closedBake = TowerGame.artFirst
                .then(() => this._bakeImages(TowerGame.art.filter(image => TOWER_ART_FIRST.test(image.src)), this.buildingShown))
                .catch(error => console.warn('[Tower] Bake:', error));
        }
        return TowerGame.closedBake;
    }

    /** Рисует пришедшие по сети файлы в готовые картинки и ставит их в стили. calm: делать это, когда браузер свободен и на поле ничего не движется. */
    async _bakeImages(images, calm = true) {
        if (!document.createElement('canvas').toBlob) return;
        TowerGame.baked = TowerGame.baked || new Map();
        let fresh = false;
        for (const image of [...images]) {
            if (TowerGame.baked.has(image.src) || !image.complete) continue;
            // Игрок ушёл с экрана, пока шла отрисовка: мерить больше нечего
            if (!this.mounted) return;
            const size = this._bakeSize(image, this._bakeMetrics());
            if (!size) continue;
            if (calm) await new Promise(done => this.app._whenIdle(done));
            if (!this.mounted) return;
            await this._bakeOne(image, size);
            fresh = true;
        }
        if (fresh) await this._swapBakedArt(calm);
    }

    async _bakeOne(image, [width, height]) {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        context.drawImage(image, 0, 0, width, height);

        // WebView, у которого SVG без своего размера не рисуется на canvas, даст пустую картинку: такую не подменяем
        const probe = document.createElement('canvas');
        probe.width = probe.height = 8;
        const probeContext = probe.getContext('2d', { willReadFrequently: true });
        probeContext.drawImage(canvas, 0, 0, 8, 8);
        if (!probeContext.getImageData(0, 0, 8, 8).data.some((value, index) => index % 4 === 3 && value > 0)) return;

        const blob = await new Promise(done => canvas.toBlob(done));
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const ready = new Image();
        ready.src = url;
        await ready.decode?.();
        TowerGame.baked.set(image.src, { url, image: ready });
    }

    /**
     * Подмена файлов в правилах одним шагом. Она пересчитывает стили всего экрана, поэтому ждёт момент, когда на поле
     * ничего не движется и не идёт запрос. Новые картинки уже распакованы, здание не мигает.
     */
    async _swapBakedArt(waitCalm = true) {
        const calm = () => !this.mounted || (!this.isProcessing && this.phase !== 'ended' && !this.closingTimer && document.getAnimations().every(item => item.playState !== 'running'));
        // Пока здание скрыто, ждать нечего: подмену никто не увидит
        while ((waitCalm || this.buildingShown) && !calm()) await new Promise(done => setTimeout(done, TOWER_BAKE_RETRY_MS));

        const sheet = [...document.styleSheets].find(item => item.href?.includes('/tower/tower.css'));
        if (!sheet) return;
        const swap = (text) => text.replace(/url\("?([^")]*\/assets\/tower\/[^")]+)"?\)/g, (match, url) => {
            const baked = TowerGame.baked.get(new URL(url, sheet.href).href);
            return baked ? `url("${baked.url}")` : match;
        });
        const walk = (rules) => {
            for (const rule of rules) {
                if (rule.cssRules?.length) walk(rule.cssRules);
                if (!rule.style) continue;
                const before = rule.style.cssText;
                const after = swap(before);
                if (after !== before) rule.style.cssText = after;
            }
        };
        walk(sheet.cssRules);
    }

    _activateRow(row, still = false) {
        this._enableRow(row);
        this._lightRow(row, still);
    }

    /** Окна этажа можно жать, все остальные заперты. */
    _enableRow(row) {
        this.elements.grid.querySelectorAll('.tower-tile').forEach(tile => { tile.disabled = true; });
        this._row(row)?.querySelectorAll('.tower-tile').forEach(tile => { tile.disabled = false; });
        this.scene?.enableRow(row);
    }

    /** Этаж загорается, кабина едет к нему. still: встаёт сразу. */
    _lightRow(row, still = false) {
        this.elements.grid.querySelectorAll('.tower-row.active-row').forEach(el => el.classList.remove('active-row'));
        const rowEl = this._row(row);
        if (!rowEl) return;
        rowEl.classList.add('active-row');
        this.scene?.lightRow(row, still);
        this._keepRowsLive(row);
        this._moveLift(row, this.config?.multipliers[row], still, TOWER_LIFT_DELAY_MS);
    }

    /**
     * Текущий и следующий этажи на своих слоях, остальные в слое поля. Когда ход доиграл, следующий этаж выносится заранее:
     * в покое растр никому не мешает, а в начале движения он держал бы первые кадры хода.
     */
    _keepRowsLive(row) {
        clearTimeout(this.liveTimer);
        if (this.scene) return;
        this._row(row)?.classList.add('is-live');
        this.liveTimer = setTimeout(() => this.app._whenIdle(() => {
            if (!this.mounted || this.phase !== 'playing' || row !== this.currentRow) return;
            this.elements.grid.querySelectorAll('.tower-row').forEach((el) => {
                const floor = parseInt(el.dataset.row);
                el.classList.toggle('is-live', floor === row || floor === row + 1);
            });
        }), TOWER_LIVE_MS);
    }

    /** tile: нажатое окно на время запроса; null снимает отметку, этаж разблокирует _activateRow. */
    _setRowPending(row, tile) {
        const rowEl = this._row(row);
        if (!rowEl) return;
        rowEl.classList.toggle('has-pending', Boolean(tile));
        rowEl.querySelectorAll('.tower-tile').forEach(el => {
            el.disabled = true;
            el.classList.toggle('is-pending', el === tile);
        });
        this.scene?.setPending(row, tile ? parseInt(tile.dataset.col) : null);
    }

    /** Подписи показателей: до первого этажа на кону ставка, потом выигрыш; справа всегда текущий этаж. */
    _updateFloorInfo() {
        const { payoutLabel, nextLabel } = this.elements;
        payoutLabel.textContent = this.revealedTiles.length ? 'Выигрыш' : 'Ставка';
        if (this.currentRow < this.config.rows) nextLabel.textContent = `На ${this.currentRow + 1} этаже`;
    }

    /** Сколько будет на текущем этаже, если окно окажется верным. Цифра с сервера, он присылает её на все этажи в начале партии. */
    _nextPayout() {
        return this.preview?.[this.currentRow]?.payout;
    }

    /** Сумма в показателях: с копейками, чтобы цифры не прыгали, длинная короткой записью. Обе вниз, показатель не обещает больше. */
    _statAmount(value, limit = 1e7) {
        return Math.abs(value) < limit ? this.app.formatFixed(value) : this.app.formatCompact(value);
    }

    /** next: сколько будет на текущем этаже; без него цифра остаётся прежней. */
    _setCounters(multiplier, payout, next) {
        const { multiplierDisplay, payoutDisplay, nextDisplay, btnText } = this.elements;
        this._setText(multiplierDisplay, this.app.formatMultiplier(multiplier));
        this._setText(payoutDisplay, this.revealedTiles.length ? this._statAmount(payout) : this.app.formatAmount(this.betAmount));
        // Сумма на кону важнее: короткая запись включается сначала у следующего этажа
        if (next !== undefined) this._setText(nextDisplay, this._statAmount(next, 1e5));
        const amount = btnText.querySelector('.cashout-amount');
        if (amount) this._setText(amount, this._buttonAmount(payout, true));
    }

    /** Цифра меняется на месте: textContent пересоздавал бы текстовый узел и его раскладку на каждом шаге подсчёта, даже если число то же. */
    _setText(el, text) {
        const node = el.firstChild;
        if (node?.nodeType !== Node.TEXT_NODE || node.nextSibling) el.textContent = text;
        else if (node.data !== text) node.data = text;
    }

    /** Множитель, выигрыш, сумма на кнопке и следующий этаж считаются к новому значению одной кривой. */
    _animateCounters(fromMultiplier, fromPayout, fromNext) {
        clearTimeout(this.counterFrame);
        const toMultiplier = this.currentMultiplier;
        const toPayout = this.potentialPayout;
        const toNext = this._nextPayout();

        // Шрифт подбирается под конечные цифры один раз, а не на каждом кадре
        this._setCounters(toMultiplier, toPayout, toNext);
        this._fitStats();
        if (this._isCalm()) return;

        this._runCount('counterFrame', TOWER_SLOW_MS, 0, (eased) => {
            this._setCounters(
                fromMultiplier + (toMultiplier - fromMultiplier) * eased,
                fromPayout + (toPayout - fromPayout) * eased,
                fromNext === undefined || toNext === undefined ? toNext : fromNext + (toNext - fromNext) * eased,
            );
        });
    }

    /** Длинные суммы не наезжают на соседей: шрифт показателей идёт вниз по шкале. Короткие цифры входят всегда и раскладку не трогают. */
    _fitStats() {
        const { statsBar } = this.elements;
        const values = [...statsBar.querySelectorAll('.kpi-value')];
        statsBar.classList.remove('is-tight', 'is-tighter');
        if (values.reduce((sum, el) => sum + el.textContent.length, 0) < 16) return;
        const crowded = () => values.some(el => el.scrollWidth > el.clientWidth);
        if (crowded()) statsBar.classList.add('is-tight');
        if (crowded()) statsBar.classList.add('is-tighter');
    }

    /** Подъём чувствуется: цифры вздрагивают, над суммой всплывает, сколько прибавил этаж. Только transform и opacity. */
    _feelGain(gain) {
        const { multiplierDisplay, payoutDisplay, payoutLabel } = this.elements;
        if (this._isCalm() || !multiplierDisplay.animate || !(gain > 0)) return;

        [multiplierDisplay, payoutDisplay.parentElement].forEach((el) => {
            el.animate([{ transform: 'scale(1.14)' }, { transform: 'none' }], { duration: TOWER_SLOW_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
        });

        const kpi = payoutLabel.parentElement;
        kpi.querySelector('.tower-gain')?.remove();
        const label = document.createElement('span');
        label.className = 'tower-gain';
        label.setAttribute('aria-hidden', 'true');
        label.textContent = `+${this.app.formatFixed(gain)}`;
        kpi.appendChild(label);
        const timing = { duration: 1100, easing: 'ease-out' };
        label.animate([
            { opacity: 0, transform: 'translateY(8px)' },
            { opacity: 1, transform: 'none', offset: 0.14 },
            { opacity: 1, transform: 'none', offset: 0.72 },
            { opacity: 0, transform: 'translateY(-4px)' },
        ], timing).onfinish = () => label.remove();
        payoutLabel.animate([
            { opacity: 1 },
            { opacity: 0, offset: 0.1 },
            { opacity: 0, offset: 0.8 },
            { opacity: 1 },
        ], timing);
    }

    /** amount: что показать сейчас, если цифра ещё будет считаться к новому значению. */
    _updateCashoutButton(amount = this.potentialPayout) {
        const btn = this.elements.actionBtn;
        const text = this.elements.btnText;
        const canCashOut = this.revealedTiles.length > 0;

        btn.classList.remove('is-busy');
        btn.classList.toggle('cashout-btn', canCashOut);
        btn.disabled = !canCashOut;

        if (!canCashOut) {
            text.textContent = 'Выберите окно';
            return;
        }
        if (!text.querySelector('.cashout-amount')) {
            text.innerHTML = `Забрать <span class="cashout-amount"></span> ${this.app.currencyGlyph(this.currency)}`;
        }
        text.querySelector('.cashout-amount').textContent = this._buttonAmount(amount, true);
    }

    _setActionNewGame() {
        const btn = this.elements.actionBtn;
        btn.disabled = false;
        btn.classList.remove('cashout-btn', 'is-busy');
        this.elements.btnText.textContent = 'Новая игра';
    }

    _resetActionButton() {
        this.elements.actionBtn.classList.remove('cashout-btn', 'is-busy');
        this._syncBet();
    }

    /** До партии кнопка показывает сумму из поля ввода, а причина отказа лежит в самом поле. */
    _syncBet() {
        const { betInput, actionBtn, btnText, quickBets, btnHalf, btnDouble } = this.elements;
        if (!betInput) return;

        // Пока грузятся правила и здание, форма уже в своём виде, кнопка ждёт: на пустом небе ставить не на что
        const ready = this.phase === 'setup' && !this.isProcessing && this.buildingShown;
        if (!ready && this.phase !== 'loading') return;

        const value = this._betValue();
        const problem = this._betProblem(value);
        const filled = Number.isFinite(value) && value > 0;
        const currency = this.app.currency;
        const info = this.app.currencyInfo(currency);
        const balance = this.app.balanceOf(currency);
        const most = Math.floor(balance);
        const glyph = this.app.currencyGlyph(currency);

        this.amount.setHint(this.amount.isEmpty() ? '' : problem);
        if (ready) {
            btnText.innerHTML = filled ? `Поставить ${this._buttonAmount(value)} ${glyph}` : 'Поставить';
            actionBtn.disabled = Boolean(problem);
        }

        // То, что сейчас не сработает, видно до нажатия
        btnHalf.disabled = most < info.min_bet || (filled && value <= info.min_bet);
        btnDouble.disabled = most < info.min_bet || (filled && value >= most);

        const preset = info.presets.includes(value);
        quickBets.querySelectorAll('.tower-quick-bet-btn').forEach(chip => {
            const isMax = chip.dataset.amount === 'max';
            const amount = isMax ? most : parseFloat(chip.dataset.amount);
            chip.disabled = amount > balance || amount < info.min_bet;
            // Баланс ровно на быструю сумму: горит она одна, «Макс» рядом не дублирует
            chip.classList.toggle('active', !chip.disabled && filled && amount === value && !(isMax && preset));
        });
    }

    /** Что не так с суммой: разметка для подсказки или пусто, если всё верно. Те же правила проверяет сервер. */
    _betProblem(amount) {
        const currency = this.app.currency;
        const info = this.app.currencyInfo(currency);
        const glyph = this.app.currencyGlyph(currency);
        const balance = this.app.balanceOf(currency);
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
    //  Здание
    // ===================================

    _tile(row, col) {
        return document.getElementById(`tower-tile-${row}-${col}`);
    }

    _row(row) {
        return document.getElementById(`tower-row-${row}`);
    }

    /** instant: окно уже было открыто, партия восстанавливается. Ход игрока на DOM платит _drawCurtains, на холсте полное движение ведёт кусок окон. */
    _showSafe(row, col, instant = true) {
        const tile = this._tile(row, col);
        if (!tile) return;
        tile.classList.add('revealed', 'safe');
        tile.setAttribute('aria-label', `${this._tileLabel(row, col)}: безопасно`);
        tile.querySelector('.tower-room').innerHTML = '<span class="tower-duck"></span>';
        this._row(row)?.classList.add('completed');
        this.scene?.openSafe(row, col, instant);
    }

    /** Что движению штор нужно прочитать из стилей. Пока шёл запрос, штора успела натянуться: движение продолжает её, а не начинается заново. */
    _curtainPlan(tile) {
        if (!tile || this.scene || this._isCalm() || !tile.animate) return null;
        const style = getComputedStyle(tile);
        return {
            gather: parseFloat(style.getPropertyValue('--tower-gather')),
            duration: parseFloat(style.getPropertyValue('--tower-t-open')) * 1.25,
            curtains: [...tile.querySelectorAll('.tower-curtain')].map((curtain) => {
                const box = getComputedStyle(curtain);
                return { curtain, start: new DOMMatrixReadOnly(box.transform).a, wide: parseFloat(box.width) };
            }),
        };
    }

    /**
     * Главный момент хода: ткань собирается к краям. На время движения штора разрезана по долинам между
     * складками: ведущая трогается первой и тянет остальные, низ отстаёт от карниза и догоняет. Двигается
     * только transform, в конце снова один слой. Без движения штора просто стоит открытой, это делает CSS.
     */
    _drawCurtains(tile, plan) {
        if (!plan) return;
        const { gather, duration } = plan;
        const set = tile.querySelector('.tower-window').classList.contains('is-alt') ? 1 : 0;

        let first = null;
        const motions = [];
        plan.curtains.forEach(({ curtain, start, wide }, side) => {
            const stops = TOWER_FOLDS[set * 2 + side];
            // Под полосами уже лежит штора с подхватом: в конце полосы растворяются в ней
            const drape = document.createElement('span');
            drape.className = 'tower-fold is-drape';
            drape.style.cssText = `${side ? 'right' : 'left'}:0;width:100%;`
                + `background-size:${wide * 4}px 100%;`
                + `background-position-x:${-(set * 2 + side) * wide}px;`
                + `transform-origin:${side ? '100%' : '0'} 0;transform:scaleX(${gather})`;
            curtain.appendChild(drape);
            const appear = drape.animate({ opacity: [0, 0, 1], offset: [0, 0.72, 1] }, { duration, fill: 'both' });
            motions.push(appear);
            first = first || appear;
            stops.forEach((from, index) => {
                const last = index === stops.length - 1;
                const width = (last ? 100 : stops[index + 1] + TOWER_FOLD_OVERLAP) - from;
                const left = side ? 100 - from - width : from;
                const fold = document.createElement('span');
                fold.className = 'tower-fold';
                fold.style.cssText = `${side ? 'right' : 'left'}:${from}%;width:${width}%;`
                    + `background-size:${wide * 4}px 100%;`
                    + `background-position-x:${-(set * 2 + side + left / 100) * wide}px;`
                    + `transform-origin:${side ? '100%' : '0'} 0`;
                curtain.appendChild(fold);
                motions.push(fold.animate(this._foldFrames({
                    start, gather, from, width,
                    direction: side ? -1 : 1,
                    delay: (stops.length - 1 - index) * 0.06,
                    lean: TOWER_FOLD_LEAN * (index + 1) / stops.length,
                }), { duration, fill: 'both' }));
            });
        });
        this.foldMotions.set(tile, motions);
        tile.classList.add('is-drawing');
        first.onfinish = () => {
            this._dropFolds(tile);
            tile.classList.replace('is-drawing', 'is-drawn');
        };
    }

    /** Ключи одной полосы. Она сжимается вместе со всей шторой и отстаёт от ведущей на delay, поэтому складки наезжают друг на друга. */
    _foldFrames({ start, gather, from, width, direction, delay, lean }) {
        const frames = [];
        const clamp = value => Math.min(1, Math.max(0, value));
        for (let step = 0; step <= TOWER_FOLD_STEPS; step++) {
            const time = step / TOWER_FOLD_STEPS;
            const local = clamp((time - delay) / (1 - delay));
            const warped = local ** 0.9;
            // Плавный разгон и торможение, в конце ткань чуть проскакивает и возвращается
            const travel = warped ** 3 * (warped * (warped * 6 - 15) + 10) + 0.05 * Math.sin(Math.PI * clamp((local - 0.6) / 0.4));
            const scale = start + (gather - start) * travel;
            const shift = direction * from * (scale - 1) / width * 100;
            // Низ сначала отстаёт, потом проходит чуть дальше карниза и встаёт на место
            const sway = Math.sin(Math.PI * Math.min(1, time / 0.55)) ** 1.4 - 0.38 * Math.sin(Math.PI * clamp((time - 0.55) / 0.45));
            frames.push({
                transform: `translateX(${shift.toFixed(2)}%) scaleX(${scale.toFixed(4)}) skewX(${(direction * lean * sway).toFixed(2)}deg)`,
                opacity: clamp((1 - time) / 0.2),
            });
        }
        return frames;
    }

    /** getAnimations() здесь не подходит: на каждой полосе он заставляет считать стили и раскладку. */
    _dropFolds(tile) {
        const motions = this.foldMotions.get(tile);
        if (!motions) return;
        this.foldMotions.delete(tile);
        motions.forEach(motion => motion.cancel());
        tile.querySelectorAll('.tower-fold').forEach(fold => fold.remove());
    }

    /** Утка сидит в верхнем освещённом окне: там сейчас игрок. Без аргументов уходит из здания. */
    _moveDuck(row, col) {
        this.elements.grid.querySelector('.tower-tile.has-duck')?.classList.remove('has-duck');
        if (row !== undefined) this._tile(row, col)?.classList.add('has-duck');
        this.scene?.moveDuck(row, col);
    }

    /** Нажатое окно без утки: шторы расходятся, а в номере пусто. */
    _showEmptyRoom(row, col) {
        const tile = this._tile(row, col);
        if (!tile) return;
        tile.classList.add('revealed', 'trap');
        tile.setAttribute('aria-label', `${this._tileLabel(row, col)}: утки нет`);
        this.scene?.openEmpty(row, col);
    }

    /** Не нажатое окно после партии: шторы расходятся, и видно, была ли здесь утка. */
    _openRoom(tile, hasDuck) {
        const row = parseInt(tile.dataset.row);
        const col = parseInt(tile.dataset.col);
        tile.classList.add('revealed', hasDuck ? 'was-safe' : 'game-over-trap');
        tile.setAttribute('aria-label', `${this._tileLabel(row, col)}: ${hasDuck ? 'утка была здесь' : 'утки не было'}`);
        if (hasDuck) tile.querySelector('.tower-room').innerHTML = '<span class="tower-duck"></span>';
    }

    /** closing: новая партия, шторы закрываются на глазах, а комнаты за ними остаются до конца движения. */
    _resetGrid(closing = false) {
        const { grid, building, gridSection, finalFx } = this.elements;
        this._cancelFinaleTimers();
        this._finishClosing();
        delete gridSection.dataset.finale;
        gridSection.classList.remove('is-ending');
        finalFx.replaceChildren();
        building.classList.remove('is-hit');
        grid.classList.remove('is-won', 'is-lost', 'is-full');
        clearTimeout(this.liveTimer);
        grid.querySelectorAll('.tower-row').forEach(row => {
            row.classList.remove('active-row', 'completed', 'is-reached', 'is-struck', 'is-dark', 'has-pending', 'is-live');
        });
        const onScreen = closing && !this._isCalm();
        grid.querySelectorAll('.tower-tile').forEach(tile => {
            this._dropFolds(tile);
            tile.disabled = true;
            tile.style.removeProperty('--final-wave');
            tile.style.removeProperty('--final-delay');
            tile.setAttribute('aria-label', this._tileLabel(parseInt(tile.dataset.row), parseInt(tile.dataset.col)));
            if (onScreen) tile.classList.remove('revealed', 'has-duck', 'is-drawing', 'is-drawn', 'is-pending');
            else this._clearTile(tile);
        });
        if (onScreen) {
            gridSection.classList.add('is-closing');
            this.closingTimer = setTimeout(() => this._finishClosing(), TOWER_SLOW_MS);
        }
        this.scene?.reset(onScreen);
    }

    _clearTile(tile) {
        tile.className = 'tower-tile';
        tile.querySelector('.tower-room').replaceChildren();
    }

    /** Шторы закрылись: комнаты и утки за ними больше не нужны. */
    _finishClosing() {
        if (!this.closingTimer) return;
        clearTimeout(this.closingTimer);
        this.closingTimer = 0;
        if (!this.mounted) return;
        this.elements.gridSection.classList.remove('is-closing');
        this.elements.grid.querySelectorAll('.tower-tile').forEach(tile => this._clearTile(tile));
        this._scenePlan();
    }

    /**
     * Конец партии. Здание ведёт _playFinale. Итог и кнопка меняются, когда игрок уже
     * увидел номер: показатели уступают место итогу, поле не двигается, после партии
     * экран не врёт. hit: нажатое окно без утки, если проиграл.
     */
    _endGame({ won, amount, grid, hit = null, note = '', draw = null }) {
        this.phase = 'ended';
        this.isProcessing = false;
        this.app.unlockCurrency();
        this.gridData = grid || null;

        // Затемнение фасада появляется переходом, поэтому ставится на кадр раньше финала. В партии его нет: прозрачное, оно лежало бы отдельным слоем поверх здания
        this.elements.gridSection.classList.add('is-ending');

        const floors = this.elements.grid;
        const passed = hit ? hit.row : this.revealedTiles.length;
        const outcome = hit ? 'lost' : (passed >= this.config.rows ? 'full' : 'won');
        floors.querySelectorAll('.tower-row.active-row').forEach(el => el.classList.remove('active-row'));
        floors.querySelectorAll('.tower-tile').forEach(tile => { tile.disabled = true; });
        this.scene?.endRows(hit, passed);

        if (hit) {
            this._moveDuck();
            this._drawCurtains(this._tile(hit.row, hit.col), draw);
            this._showEmptyRoom(hit.row, hit.col);
            this._row(hit.row)?.classList.add('is-struck');
        }

        // Первый кадр принадлежит нажатому окну. Его шторы уже едут без главного потока, а пересчёт стилей
        // всех окон на слабом телефоне занимает десятки миллисекунд и не должен задержать старт
        this._afterPaint(() => {
            if (!this._isCalm() && !this.scene) this._measureFx();
            if (hit) this._dropLift();
            else this._moveLift(passed - 1, this.currentMultiplier);
            // Только тем, кто падает вместе с кабиной: на всей сетке переменная пересчитала бы стили всех окон
            if (hit) floors.querySelectorAll('.tower-lift-light, .tower-lift-needle, .tower-row.completed :is(.tower-floor-num, .tower-plate)').forEach(el => el.style.setProperty('--tower-top', passed));
            floors.classList.add(won ? 'is-won' : 'is-lost');
            floors.classList.toggle('is-full', outcome === 'full');
            if (hit) this.elements.building.classList.add('is-hit');
            else this._row(passed - 1)?.classList.add('is-reached');
            this._playFinale(outcome, hit, passed);
        });

        this.elements.status.textContent = '';
        // Партия уже кончилась: «Забрать» с суммой не остаётся на кнопке до конца финала
        this._setActionNewGame();
        this.elements.actionBtn.disabled = true;
        this.ignoreActionUntil = performance.now() + TOWER_NEW_GAME_GUARD_MS;
        this._holdResultDuck();
        // Отказ чувствуется в момент удара, когда пустая комната уже видна
        if (hit) this._atFinale(TOWER_FINALE.lost.dark, () => this._haptic('trap'));
        this._atFinale(TOWER_FINALE[outcome].result, () => {
            clearTimeout(this.counterFrame);
            this._flipField(() => {
                this.elements.statsBar.classList.add('hidden');
                this.app.renderResult(this.elements.resultSlot, {
                    win: won,
                    amount,
                    currency: this.currency,
                    note: note || this._resultNote(passed, hit),
                });
                this._fitResult();
            });
            this._setActionNewGame();
        });
    }

    /** Тяжёлый шаг сразу после ближайшего кадра. Выход с экрана его отменяет. */
    _afterPaint(action) {
        requestAnimationFrame(() => {
            setTimeout(() => {
                if (this.mounted) action();
            }, 0);
        });
    }

    /** Отложенный шаг финала. Без движения всё сразу, новая партия или выход отменяют невыполненное. */
    _atFinale(ms, action) {
        if (this._isCalm()) action();
        else this.finaleTimers.push(setTimeout(action, ms));
    }

    _cancelFinaleTimers() {
        this.finaleTimers.forEach(clearTimeout);
        this.finaleTimers = [];
        this._releaseResultDuck();
    }

    /**
     * Утка итога рисуется на главном потоке каждый кадр, и каждый такой кадр пересчитывает стили всех идущих анимаций.
     * Пока идёт волна окон, утка стоит на первом кадре и оживает последней: глаз в это время на здании.
     */
    _holdResultDuck() {
        if (this._isCalm() || typeof lottie === 'undefined' || !lottie.freeze) return;
        lottie.freeze();
        this.duckHeld = true;
    }

    _releaseResultDuck() {
        if (!this.duckHeld) return;
        this.duckHeld = false;
        lottie.unfreeze();
    }

    /**
     * Когда окно вступает в общий порядок. Проигрыш: путь гаснет сверху вниз, поле раскрывается
     * кругами от пустого номера. Вывод: путь вспыхивает снизу вверх, потом раскрытие от верхнего окна.
     * Вся башня: путь снизу вверх, затем с крыши вниз открывается весь отель.
     */
    _finaleMoment(outcome, tile, hit, top) {
        const plan = TOWER_FINALE[outcome];
        const row = parseInt(tile.dataset.row);
        const col = parseInt(tile.dataset.col);
        const picked = tile.classList.contains('safe') || tile.classList.contains('trap');

        if (outcome === 'lost') {
            if (tile.classList.contains('trap')) return 0;
            if (picked) return plan.dark + (hit.row - 1 - row) * plan.darkFloor;
            return plan.reveal + Math.abs(row - hit.row) * plan.floor + Math.abs(col - hit.col) * plan.col;
        }
        if (outcome === 'won') {
            if (picked) return row * plan.wave;
            return top.row * plan.wave + plan.reveal + Math.abs(row - top.row) * plan.floor + Math.abs(col - top.col) * plan.col;
        }
        if (picked) return plan.climb + row * plan.wave;
        return plan.roof + (top.row - row) * plan.floor + col * plan.col;
    }

    /**
     * Финал здания: секция получает data-finale, нажатые окна свой момент в --final-wave, а салют летит
     * в .tower-final-fx. Остальные окна меняются поэтажно: один таймер на этаж, сдвиг колонок в --final-delay. Каждое срабатывание
     * таймера это кадр главного потока со стилями всех идущих анимаций, а шторы и утки дальше едут без него. Новая партия снимает всё вместе с классами.
     */
    _playFinale(outcome, hit, passed) {
        const plan = TOWER_FINALE[outcome];
        const top = hit || this.revealedTiles[passed - 1] || { row: 0, col: 1 };
        const calm = this._isCalm();
        let lastMoment = 0;

        this.revealedTiles.forEach(({ row, col }) => {
            const tile = this._tile(row, col);
            const moment = calm ? 0 : this._finaleMoment(outcome, tile, hit, top);
            lastMoment = Math.max(lastMoment, moment);
            tile.style.setProperty('--final-wave', `${moment}ms`);
        });
        this.elements.gridSection.dataset.finale = outcome;

        // Темнота расходится от пустого номера: закрытые шторы гаснут раньше, чем откроются
        if (hit) {
            this.elements.grid.querySelectorAll('.tower-row').forEach((rowEl) => {
                const moment = plan.dark + Math.abs(parseInt(rowEl.dataset.row) - hit.row) * plan.darkSpread;
                this._atFinale(moment, () => rowEl.classList.add('is-dark'));
            });
        }

        (this.gridData || []).forEach((cells, row) => {
            const rooms = [];
            cells.forEach((cell, col) => {
                const tile = this._tile(row, col);
                if (!tile || tile.classList.contains('revealed')) return;
                rooms.push({ tile, hasDuck: cell === 0, moment: this._finaleMoment(outcome, tile, hit, top) });
            });
            if (!rooms.length) return;

            const moments = rooms.map(room => room.moment);
            const floorMoment = Math.min(...moments);
            lastMoment = Math.max(lastMoment, ...moments);
            this._atFinale(floorMoment, () => {
                rooms.forEach(({ tile, hasDuck, moment }) => {
                    tile.style.setProperty('--final-delay', `${moment - floorMoment}ms`);
                    this._openRoom(tile, hasDuck);
                });
            });
        });
        if (calm) return;

        this.finaleTimers.push(setTimeout(() => this._releaseResultDuck(), lastMoment + TOWER_LIFT_MS));
        if (this.scene) {
            this.scene.playFinale(outcome, hit, passed);
            return;
        }
        if (outcome === 'lost') this._fxLampPop(hit);
        else if (outcome === 'won') this._fxCelebrate(top, passed);
        else this._fxGrandFinale();
    }

    /**
     * Где стоят окна, вершина отеля и какого размера слой салюта. Читается один раз и до записи классов финала:
     * чтение после них пересчитало бы стили всего здания до первого кадра финала.
     */
    _measureFx() {
        const { finalFx, grid, building } = this.elements;
        const field = finalFx.getBoundingClientRect();
        const boxOf = (element) => {
            const box = element.getBoundingClientRect();
            return {
                x: box.left + box.width / 2 - field.left,
                y: box.top + box.height / 2 - field.top,
                width: box.width,
                height: box.height,
            };
        };
        const windows = new Map();
        grid.querySelectorAll('.tower-tile').forEach((tile) => {
            windows.set(`${tile.dataset.row}-${tile.dataset.col}`, boxOf(tile.querySelector('.tower-window')));
        });
        // Вершина: маячок, на низких экранах его нет, тогда верх вывески
        const beacon = building.querySelector('.tower-beacon');
        const sign = beacon?.offsetWidth ? null : boxOf(building.querySelector('.tower-sign-lit'));
        this.fxMap = {
            width: field.width,
            height: field.height,
            windows,
            peak: sign ? { ...sign, y: sign.y - sign.height / 2 } : boxOf(beacon),
        };
    }

    _fxWindow(row, col) {
        return this.fxMap.windows.get(`${row}-${col}`);
    }

    /** Один предмет салюта с центром в x, y. Только transform и opacity, по окончании удаляется сам. */
    _fx(kind, x, y, size, frames, timing) {
        const base = TOWER_FX_SIZE[kind.split('-')[0]];
        const sprite = document.createElement('span');
        sprite.className = `tower-fx is-${kind}`;
        sprite.style.cssText = `left:${x - base / 2}px;top:${y - base / 2}px;width:${base}px;height:${base}px`;
        this.elements.finalFx.appendChild(sprite);
        const scaled = frames.map(frame => ({ ...frame, transform: `${frame.transform} scale(${size / base})` }));
        const animation = sprite.animate(scaled, { fill: 'both', ...timing });
        animation.onfinish = () => sprite.remove();
        return animation;
    }

    /** Вспышка на месте: появляется, растёт и гаснет. */
    _fxPop(kind, x, y, size, delay, duration, turn = 0) {
        this._fx(kind, x, y, size, [
            { transform: `rotate(${-turn}deg) scale(0.15)`, opacity: 0 },
            { transform: 'rotate(0deg) scale(1)', opacity: 1, offset: 0.3 },
            { transform: `rotate(${turn}deg) scale(0.3)`, opacity: 0 },
        ], { delay, duration });
    }

    /** Искра на кромке: вспыхивает и остаётся гореть до новой партии. Кадров после этого нет. */
    _fxTwinkle(x, y, size, delay) {
        const motion = this._fx('glint', x, y, size, [
            { transform: 'rotate(-40deg) scale(0.1)', opacity: 0 },
            { transform: 'rotate(0deg) scale(1.25)', opacity: 1, offset: 0.4 },
            { transform: 'rotate(0deg) scale(0.8)', opacity: 0.9 },
        ], { delay, duration: 560 });
        this._fxKeep(motion);
    }

    /** Искра остаётся стоять своим конечным видом, а не держит слой закончившегося движения. */
    _fxKeep(motion) {
        motion.onfinish = () => {
            if (motion.effect.target.isConnected) motion.commitStyles();
            motion.cancel();
        };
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
            frames.push({ transform: `translate(${dx}px, ${dy}px) rotate(${spin * share}deg) scale(${scale})`, opacity: step === 0 ? 0 : opacity });
        }
        this._fx(kind, x, y, size, frames, { delay, duration });
    }

    /** Один залп: цветок раскрывается рывком, повисает и гаснет, оседая вниз, из него разлетаются звёзды. В рисунке хвосты уже прогнуты вниз, поэтому поворот небольшой. */
    _fxBurst(color, x, y, size, stars) {
        const turn = (Math.random() - 0.5) * 24;
        this._fx(`burst-${color}`, x, y, size, [
            { transform: `translate(0px, 0px) rotate(${turn}deg) scale(0.12)`, opacity: 0, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
            { transform: `translate(0px, 0px) rotate(${turn}deg) scale(0.34)`, opacity: 1, offset: 0.035, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
            { transform: `translate(0px, ${size * 0.012}px) rotate(${turn + 1.5}deg) scale(0.93)`, opacity: 1, offset: 0.4 },
            { transform: `translate(0px, ${size * 0.034}px) rotate(${turn + 2.5}deg) scale(0.98)`, opacity: 0.8, offset: 0.66, easing: 'ease-in' },
            { transform: `translate(0px, ${size * 0.08}px) rotate(${turn + 3}deg) scale(1)`, opacity: 0 },
        ], { duration: 860 });
        this._fxPop('spark', x, y, size * 0.42, 0, 360);
        for (let index = 0; index < stars; index++) {
            const angle = (index / stars) * Math.PI * 2 + Math.random() * 0.6;
            this._fxFlight(index % 3 === 2 ? 'star-white' : 'star', x, y, 10 + Math.random() * 8, {
                angle,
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
    _fxCelebrate(top, passed) {
        const plan = TOWER_FINALE.won;
        this.revealedTiles.forEach(({ row, col }) => {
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

        const roof = this.fxMap.peak;
        this._fxPop('spark', roof.x, roof.y, 72, 120, 340);
        this._fxPop('spark', roof.x, roof.y, 72, 460, 340);

        if (passed >= 4) this._atFinale(moment + 120, () => this._fxBurst('gold', point.x, Math.max(40, point.y - 70), 150, 0));
        if (passed >= 7) this._atFinale(moment + 320, () => this._fxBurst('rose', point.x * 0.6, Math.max(60, point.y - 20), 130, 0));
    }

    /** Вся башня: свет бежит по пути, взрыв на маячке, залпы над фасадом и дождь из того, что выиграно. */
    _fxGrandFinale() {
        const plan = TOWER_FINALE.full;
        const { width, height, peak: roof } = this.fxMap;

        this.revealedTiles.forEach(({ row, col }) => {
            const point = this._fxWindow(row, col);
            this._fxPop('glint', point.x, point.y, 44, plan.climb + row * plan.wave, 380, 30);
            if (row % 2) this._atFinale(plan.climb + row * plan.wave, () => this._haptic('safe'));
        });

        this._fxPop('spark', roof.x, roof.y, width * 0.95, plan.roof, 640);
        this._atFinale(plan.roof, () => this._haptic('win'));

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
            this._atFinale(plan.roof + delay, () => this._fxBurst(color, width * x, height * y, width * size, 5));
        });

        for (let batch = 0; batch < 10; batch++) {
            this._atFinale(plan.roof + 80 + batch * 220, () => this._fxRain(width, height, 3));
        }

        // Когда салют стихнет, на кромках окон остаётся россыпь искр
        const tiles = [...this.elements.grid.querySelectorAll('.tower-tile')];
        tiles.filter((tile, index) => index % 3 === (parseInt(tile.dataset.row) % 3)).forEach((tile, index) => {
            const point = this._fxWindow(tile.dataset.row, tile.dataset.col);
            const side = index % 2 ? 0.44 : -0.44;
            this._fxTwinkle(point.x + point.width * side, point.y - point.height * 0.42, 14 + (index % 3) * 4, plan.roof + 900 + index * 130);
        });
    }

    /** Одна горсть дождя: звёзды Telegram, на них играли, и звёзды утки из итога. */
    _fxRain(width, height, count) {
        const fall = height + 60;
        for (let index = 0; index < count; index++) {
            const sway = (Math.random() - 0.5) * 40;
            const spin = (Math.random() - 0.5) * 540;
            const kind = index === 2 ? 'star' : 'coin';
            this._fx(kind, Math.random() * width, -24, 14 + Math.random() * 10, [
                { transform: 'translate(0, 0) rotate(0deg)' },
                { transform: `translate(${sway}px, ${fall * 0.3}px) rotate(${spin * 0.3}deg)`, offset: 0.3 },
                { transform: `translate(${-sway * 0.5}px, ${fall * 0.65}px) rotate(${spin * 0.65}deg)`, offset: 0.65 },
                { transform: `translate(${sway * 0.6}px, ${fall}px) rotate(${spin}deg)` },
            ], { delay: Math.random() * 180, duration: 1500 + Math.random() * 900, easing: 'cubic-bezier(0.4, 0.1, 0.8, 0.9)' });
        }
    }

    _resultNote(passed, hit) {
        if (hit) return `На ${hit.row + 1} этаже утки не было`;
        const multiplier = this.app.formatMultiplier(this.currentMultiplier);
        if (passed >= this.config.rows) return `Вся башня, ${multiplier}`;
        return `${this._floorsLabel(passed)}, ${multiplier}`;
    }

    _floorsLabel(count) {
        const lastTwo = count % 100;
        const last = count % 10;
        if (lastTwo >= 11 && lastTwo <= 14) return `${count} этажей`;
        if (last === 1) return `${count} этаж`;
        if (last >= 2 && last <= 4) return `${count} этажа`;
        return `${count} этажей`;
    }

    // ===================================
    //  Utilities
    // ===================================

    _adjustBet(factor) {
        if (!this.elements.betInput) return;
        const info = this.app.currencyInfo();
        const currentValue = this._betValue() || info.default_bet;
        const newValue = Math.max(info.min_bet, Math.floor(currentValue * factor));
        // Удвоение упирается в баланс, а не создаёт ошибку само
        this._setBet(factor > 1 ? Math.min(newValue, Math.max(info.min_bet, Math.floor(this.app.userBalance))) : newValue);
        this._hideAlert();
        this._syncBet();
        this._haptic('tap');
    }

    _setBetMax() {
        if (this.elements.betInput) {
            this._setBet(Math.floor(this.app.userBalance));
        }
    }

    _betValue() {
        return this.amount.value();
    }

    _setBet(value) {
        this.amount.set(value);
    }

    /** Сумма на основной кнопке: на 320 px входит до миллиарда, дальше короткая запись. Обе вниз: кнопка не обещает больше. */
    _buttonAmount(value, fixed = false) {
        if (Math.abs(value) >= 1e9) return this.app.formatCompact(value);
        return fixed ? this.app.formatFixed(value) : this.app.formatAmount(value);
    }

    /** Большая сумма итога не вылезает за полосу: шрифт идёт вниз по шкале, пока она не войдёт. */
    _fitResult() {
        const amount = this.elements.resultSlot.querySelector('.result-amount');
        if (!amount) return;
        for (const size of ['--fs-xl', '--fs-lg', '--fs-base']) {
            if (amount.scrollWidth <= amount.clientWidth) break;
            amount.style.fontSize = `var(${size})`;
        }
    }

    // ===================================
    //  Сообщения на месте
    // ===================================

    /** Отказ сервера для игрока. Технические ответы без русского текста (подпись, проверка полей) не показываем. */
    _refusal(result, fallback) {
        const text = result.error || result.detail;
        return typeof text === 'string' && /[а-яё]/i.test(text) ? text : fallback;
    }

    /**
     * В настройке поверх быстрых сумм, в партии поверх показателей: поля сообщение не закрывает.
     * До первой точки или запятой это что случилось, дальше что делать: так построены и свои тексты, и отказы сервера.
     */
    _showAlert(message, tone = 'error') {
        const { alert, statsBar, setupSection } = this.elements;
        const text = String(message);
        const cut = text.search(/[.,] /);
        const parts = [`<span class="tower-alert-title">${this.app._renderNotificationText(cut < 0 ? text : text.slice(0, cut))}</span>`];
        if (cut >= 0) {
            const rest = text.slice(cut + 2);
            parts.push(`<span class="tower-alert-text">${this.app._renderNotificationText(rest[0].toUpperCase() + rest.slice(1))}</span>`);
        }

        clearTimeout(this.alertTimer);
        alert.innerHTML = parts.join('');
        alert.classList.toggle('is-info', tone === 'info');
        alert.classList.remove('hidden');
        (this.phase === 'playing' ? statsBar : setupSection).appendChild(alert);
        this.alertTimer = setTimeout(() => this._hideAlert(), TOWER_ALERT_MS);
    }

    _hideAlert() {
        clearTimeout(this.alertTimer);
        this.elements.alert?.classList.add('hidden');
    }

    /**
     * Сервер закрыл партию, пока игрок думал. С выплатой это обычный конец партии с итогом на месте:
     * пройденные окна остаются гореть. Без неё снова настройка и строка о том, что случилось.
     */
    _closedByServer(closed) {
        if (closed && closed.game_id === this.gameId && !closed.refunded && closed.payout > 0) {
            this._endGame({ won: true, amount: closed.payout, grid: null, note: 'Партия закрыта по времени' });
            return;
        }
        this.app.unlockCurrency();
        this._newGame();
        if (closed) this._showClosedNotice(closed);
        else this._showAlert('Партия уже закрыта. Баланс обновлён', 'info');
    }

    /** Текст сервера и то же уведомление, что в Минах и Шарике: он длиннее строки быстрых сумм, сообщение на месте закрыло бы поле суммы. */
    _showClosedNotice(closed) {
        this.app.showClosedGames([closed]);
    }
}
