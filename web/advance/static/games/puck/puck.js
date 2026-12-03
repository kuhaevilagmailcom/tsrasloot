// =============================================
//  PUCK GAME - Mountable Module
//  Шайба: квадратное поле, дом и шайба. Игрок выбирает множитель и ставку, видит дом раунда
//  и бросает шайбу. Исход зависит от точности: бросок задаёт точку прицела, сервер добавляет случайный
//  снос льда и считает выигрыш по месту, где шайба встала. Лучший прицел это центр дома, шанс там равен chance
//  из правил, в остальных местах он ниже. Поле, его вид и рогатку ведёт PuckScene из puck-scene.js с puck-ice.js
//  и puck-house.js, здесь партия, панель под полем и разговор с сервером. Договор о запросах в шапке router.py.
//  В коде и в договоре это дом (PuckHouse, zone), игроку он везде назван мишенью: слово «дом» из кёрлинга ему незнакомо.
// =============================================

const PUCK_API_URL = window.location.origin;

// Кнопка стоит на одном месте, а после остановки шайбы под пальцем снова «Поставить»: быстрые нажатия не ставят деньги незаметно
const PUCK_REPLAY_GUARD_MS = 600;
// Сцена не сообщила, что шайба остановилась: итог всё равно показывается, деньги уже посчитаны
const PUCK_PLAY_TIMEOUT_MS = 8000;
// Запрос дольше этого считается обрывом: сам fetch ждёт минутами, а шайба всё это время ехала бы по полю
const PUCK_REQUEST_TIMEOUT_MS = 12000;
// Столько без ответа на бросок, и кнопка говорит, что ждём сервер
const PUCK_SLOW_THROW_MS = 4000;
// Бросок не дошёл, ответ потерялся или сервер сорвался на расчёте: шайба едет дальше, а тот же запрос уходит ещё раз. Повтор безопасен: сервер пять минут
// отвечает на ту же игру тем же итогом и деньги второй раз не двигает, см. router.py. Одна попытка ждёт ответа не дольше TRY, паузы между
// попытками растут, а все вместе они укладываются в BUDGET от броска: дольше шайбу без ответа по полю не возим
const PUCK_THROW_TRY_MS = 6000;
const PUCK_THROW_PAUSES_MS = [600, 1200, 2000];
const PUCK_THROW_BUDGET_MS = 12000;
// Выбранный множитель переживает перезапуск мини-приложения
const PUCK_LEVEL_KEY = 'advance-iris.puck-level';
// Сегментов в ряду множителей до ответа сервера
const PUCK_LEVELS_SKELETON = 5;
// От этой суммы показатель пишется коротко: три колонки стоят в одном ряду и на 320 px
const PUCK_STAT_LIMIT = 1e6;

class PuckGame {
    /**
     * @param {AdvanceIrisApp} appInstance - ссылка на главное приложение
     */
    constructor(appInstance) {
        this.app = appInstance;
        this.tg = appInstance.tg;

        // Состояние
        this.config = null;           // правила с сервера: множители, шанс лучшего броска и радиус дома каждой сложности
        this.levelId = null;          // выбранная сложность
        this.gameId = null;
        this.currency = appInstance.currency;  // валюта идущего раунда
        this.phase = 'loading';       // loading | unavailable | setup | aiming | flying
        this.betAmount = 0;           // ставка идущего раунда
        this.round = null;            // дом, множитель и выплата идущего раунда, всё с сервера
        this.outcome = null;          // итог прошлого раунда, пока он на экране: { win, bet }
        this.mounted = false;
        this.isProcessing = false;    // старт раунда в пути
        this.ignoreActionUntil = 0;   // палец ещё жмёт прошлое действие: кнопка под ним уже другая
        this.amount = null;           // поле суммы, общее для всех игр
        this.scene = null;            // поле с шайбой, puck-scene.js
        this.settle = null;           // баланс из ответа на бросок ждёт, пока шайба остановится

        // Служебное
        this._stateRequest = 0;       // ответ на устаревший запрос состояния не применяется
        this._watcher = null;
        this._onThrow = shot => this._throw(shot);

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

        // Раскладка до первого кадра: поле сразу своего размера, сцена меряет уже готовый квадрат
        this._fit();
        if (window.ResizeObserver) {
            this._watcher = new ResizeObserver(() => this._fit());
            this._watcher.observe(this.elements.screen);
        }
        this._mountScene();

        // Обновляем UI
        this._applyCurrency(true);

        // Правила приходят с сервера, заодно восстанавливается незавершённый раунд
        this._loadState();
    }

    unmount() {
        if (!this.mounted) return;
        this.mounted = false;

        this._watcher?.disconnect();
        this._watcher = null;
        this.amount?.destroy();

        // Шайба ещё летела, а деньги уже посчитаны: баланс верен и без остановки на экране
        this.settle?.();
        this.settle = null;

        this._stage('destroy');
        this.scene = null;

        // Незавершённый раунд остаётся на сервере и снова закрепит валюту при возврате
        this.app.unlockCurrency();
        this.elements = {};
    }

    /** Для того, что app готовит заранее: пока шайба летит по кадрам, длинная задача остановила бы её. */
    framesRunning() {
        return this.phase === 'flying' || Boolean(this.scene?.running);
    }

    // ===================================
    //  Валюта
    // ===================================

    /** Вызывает app при смене валюты: во время раунда валюта закреплена, сюда попадаем до старта. */
    onCurrencyChange() {
        this._applyCurrency(true);
    }

    /** Знак в поле суммы и быстрые суммы выбранной валюты; resetAmount ставит её сумму по умолчанию. */
    _applyCurrency(resetAmount) {
        if (!this.elements.quickBets) return;
        const info = this.app.currencyInfo();

        this.elements.inputCurrency.innerHTML = this.app.currencyGlyph(this.app.currency, 'input-glyph');
        this.elements.quickBets.innerHTML = [
            ...info.presets.map(Number).map(amount => `<button type="button" class="puck-quick-bet-btn chip" data-amount="${amount}">${this.app.formatAmount(amount)}</button>`),
            '<button type="button" class="puck-quick-bet-btn chip max-btn" data-amount="max">Макс</button>',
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
            <div class="game-screen puck-screen">
                <div class="game-body">
                    <!-- Поле квадратное и стоит на месте во всех фазах: под ним ничего не меняет высоту -->
                    <section class="game-field game-field-fill puck-field" id="puck-field" data-phase="loading" aria-label="Поле с шайбой">
                        <div class="puck-stage" id="puck-stage">
                            <div class="puck-scene" id="puck-scene"></div>
                            <div class="puck-note state-block hidden" id="puck-note" role="status">
                                <div class="state-title">Поле не загрузилось</div>
                                <div class="state-text">Проверьте связь и нажмите «Повторить»</div>
                            </div>
                        </div>
                    </section>
                </div>

                <!-- Прибор под полем. Его высота одна во всех фазах, основная кнопка не двигается -->
                <div class="game-console">
                    <!-- Что даёт выбранный множитель. После раунда на этом месте лежит итог, пока игрок не начал готовить следующий -->
                    <div class="puck-board">
                        <div class="stats-bar" id="puck-stats">
                            <div class="kpi">
                                <span class="kpi-label">Множитель</span>
                                <span class="kpi-value" id="puck-multiplier">–</span>
                            </div>
                            <div class="kpi-sep"></div>
                            <!-- Шанс с сервера это предел: столько даёт бросок точно в центр дома, любой другой меньше -->
                            <div class="kpi puck-kpi-chance">
                                <span class="kpi-label">Шанс<span class="puck-kpi-where"> в центре</span></span>
                                <span class="kpi-value"><span class="puck-kpi-lead" id="puck-chance-lead" hidden>до</span><span id="puck-chance">–</span></span>
                            </div>
                            <div class="kpi-sep"></div>
                            <div class="kpi puck-kpi-payout">
                                <span class="kpi-label">Выигрыш</span>
                                <span class="kpi-value"><span id="puck-payout">–</span><span id="puck-payout-currency"></span></span>
                            </div>
                        </div>
                        <div class="puck-result-slot" id="puck-result-slot"></div>
                    </div>

                    <!-- Настройка раунда. Пока шайба в игре, форма на месте, но заперта -->
                    <div class="puck-setup panel" id="puck-setup">
                        <div class="form-head">
                            <span class="form-title">Новая игра</span>
                            ${this.app.renderCurrencySwitch()}
                        </div>

                        <!-- Множитель: чем он выше, тем меньше дом. Кнопки приходят с правилами -->
                        <div class="puck-levels chips" id="puck-levels" role="radiogroup" aria-label="Множитель и размер мишени">
                            ${'<span class="chip" aria-hidden="true"></span>'.repeat(PUCK_LEVELS_SKELETON)}
                        </div>

                        ${this.app.renderAmountRow('puck')}
                        <!-- Быстрые суммы свои у каждой валюты, их рисует _applyCurrency. На невысоком экране ряд уступает место полю -->
                        <div class="puck-quick-bets chips" id="puck-quick-bets"></div>
                    </div>

                    <div class="game-dock">
                        <button type="button" class="btn-main" id="puck-action-btn" disabled>
                            <span class="btn-text" id="puck-btn-text">Загружаем…</span>
                        </button>
                    </div>
                </div>

                <div class="puck-sr" id="puck-sr" role="status"></div>
            </div>
        `;
    }

    _cacheElements(container) {
        this.elements = {
            screen: container.querySelector('.game-screen'),
            body: container.querySelector('.game-body'),
            field: container.querySelector('#puck-field'),
            stage: container.querySelector('#puck-stage'),
            scene: container.querySelector('#puck-scene'),
            note: container.querySelector('#puck-note'),
            gameConsole: container.querySelector('.game-console'),
            stats: container.querySelector('#puck-stats'),
            multiplier: container.querySelector('#puck-multiplier'),
            chance: container.querySelector('#puck-chance'),
            chanceLead: container.querySelector('#puck-chance-lead'),
            payout: container.querySelector('#puck-payout'),
            payoutCurrency: container.querySelector('#puck-payout-currency'),
            resultSlot: container.querySelector('#puck-result-slot'),
            setupSection: container.querySelector('#puck-setup'),
            levels: container.querySelector('#puck-levels'),
            amountRow: container.querySelector('#puck-amount-row'),
            betInput: container.querySelector('#puck-bet-amount'),
            inputCurrency: container.querySelector('#puck-input-currency'),
            btnHalf: container.querySelector('#puck-btn-half'),
            btnDouble: container.querySelector('#puck-btn-double'),
            quickBets: container.querySelector('#puck-quick-bets'),
            actionBtn: container.querySelector('#puck-action-btn'),
            btnText: container.querySelector('#puck-btn-text'),
            announcer: container.querySelector('#puck-sr'),
        };
    }

    _bindEvents() {
        this.elements.actionBtn.addEventListener('click', e => this._handleActionClick(e));

        // Все кнопки панели отзываются одинаково, главная сразу под пальцем и сильнее
        this.elements.gameConsole.addEventListener('click', (e) => {
            if (e.target.closest('.stepper, .chip')) this.app._hapticSelection();
        });
        this.elements.gameConsole.addEventListener('pointerdown', (e) => {
            if (e.target.closest('.btn-main:not(:disabled)')) this.app.vibrate('medium');
        }, { passive: true });

        // Множители: кнопки появляются после загрузки правил, поэтому делегирование
        this.elements.levels.addEventListener('click', (e) => {
            const btn = e.target.closest('.puck-level-btn');
            if (btn) this._chooseLevel(btn.dataset.level);
        });

        // Сумма
        this.elements.btnHalf.addEventListener('click', () => this._adjustBet(0.5));
        this.elements.btnDouble.addEventListener('click', () => this._adjustBet(2));
        this.amount = this.app.createAmountField(this.elements.amountRow, () => this._syncBet());

        // Быстрые суммы перерисовываются при смене валюты, поэтому делегирование
        this.elements.quickBets.addEventListener('click', (e) => {
            const btn = e.target.closest('.puck-quick-bet-btn');
            if (!btn) return;
            const amount = btn.dataset.amount;
            if (amount === 'max') this._setBetMax();
            else this._setBet(parseFloat(amount));
            this._syncBet();
        });
    }

    // ===================================
    //  Раскладка
    // ===================================

    /**
     * Ряд быстрых сумм остаётся, только пока с ним поле во всю ширину экрана, то же правило у каркаса загрузки, см. puckHasPresets в app.js.
     * Сторону поля считает CSS по свободному месту; где единиц контейнера нет, её ставит этот метод.
     */
    _fit() {
        const { screen, body, field } = this.elements;
        if (!screen) return;
        screen.classList.toggle('is-compact', !puckHasPresets());
        if (PuckGame.squareByCss) return;

        const style = getComputedStyle(body);
        const width = body.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        const height = body.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
        const side = Math.max(200, Math.floor(Math.min(width, height)));
        field.style.flex = 'none';
        field.style.margin = 'auto';
        field.style.minHeight = '0';
        field.style.width = field.style.height = `${side}px`;
    }

    // ===================================
    //  Сцена
    // ===================================

    _mountScene() {
        if (this.scene) return;
        try {
            this.scene = new PuckScene({ app: this.app });
            this.scene.mount(this.elements.scene);
        } catch (error) {
            console.error('[Puck] Scene mount error:', error);
            this.scene = null;
        }
    }

    /** Вызов сцены. Её сбой не должен остановить раунд: ставка уже списана, и итог игрок получит в любом случае. */
    _stage(method, ...args) {
        try {
            return this.scene?.[method]?.(...args);
        } catch (error) {
            console.error(`[Puck] Scene ${method} error:`, error);
            return undefined;
        }
    }

    /** Дом до старта: размер и множитель выбранной сложности, место условное, его выбирает сцена. Без правил дома на поле нет. */
    _previewZone() {
        const level = this._level();
        this._stage('setZone', level ? { r: level.zone_radius } : null, { preview: true, multiplier: level?.multiplier });
    }

    // ===================================
    //  Сервер
    // ===================================

    async _request(path, body, timeout = PUCK_REQUEST_TIMEOUT_MS) {
        const init = { headers: { 'Authorization': `TelegramWebApp ${this.tg.initData}` } };
        if (body) {
            init.method = 'POST';
            init.headers['Content-Type'] = 'application/json';
            init.body = JSON.stringify(body);
        }
        const abort = new AbortController();
        const timer = setTimeout(() => abort.abort(), timeout);
        try {
            const response = await fetch(`${PUCK_API_URL}/api/puck/${path}`, { ...init, signal: abort.signal });
            let data = {};
            try {
                data = await response.json();
            } catch (error) {
                // Срок вышел на чтении тела: это тот же обрыв. Тело просто не разобралось: дальше решает код ответа
                if (abort.signal.aborted) throw error;
            }
            return { status: response.status, data };
        } finally {
            clearTimeout(timer);
        }
    }

    /** Отказ сервера для игрока. Технические ответы без русского текста (подпись, проверка полей) не показываем. */
    _refusal(data, fallback) {
        const text = data.error || data.detail;
        return typeof text === 'string' && /[а-яё]/i.test(text) ? text : fallback;
    }

    // ===================================
    //  Actions
    // ===================================

    _handleActionClick(e) {
        // По времени самого нажатия: на слабом телефоне второе нажатие ждёт в очереди, пока меняется экран, и иначе прошло бы защиту
        if (e.timeStamp < this.ignoreActionUntil) return;
        if (this.phase === 'setup') {
            this._startRound();
        } else if (this.phase === 'unavailable') {
            this._loadState();
        }
    }

    async _startRound() {
        const betAmount = this._betValue();
        const currency = this.app.currency;
        const level = this._level();

        // Кнопка уже выключена, причина видна в поле суммы
        if (this.isProcessing || this.phase !== 'setup' || !level || this._betProblem(betAmount)) return;

        this.isProcessing = true;
        this.elements.betInput.blur();
        this._lockSetup(true);
        this.elements.actionBtn.disabled = true;
        this.elements.actionBtn.classList.add('is-busy');
        this._say('Запускаем…');

        let failure = null;
        try {
            const { status, data } = await this._request('start', { bet_amount: betAmount, currency, difficulty: level.id });
            if (status >= 500) throw new Error(`HTTP ${status}`);

            if (data.success) {
                // Ставка уже списана: баланс верен, даже если экран успели закрыть. Раунд остался на сервере, вход в игру его восстановит
                this.app.updateBalance(data.new_balance, data.currency || currency);
                if (!this.mounted) return;

                this.isProcessing = false;
                this._beginRound({ ...data, bet: betAmount });
                // Бросок, борта и исход отзываются под пальцем сами, это делает сцена
                this.app.vibrate('medium');
                return;
            }
            failure = this._refusal(data, 'Игра не началась. Попробуйте ещё раз');
        } catch (error) {
            console.error('[Puck] Start error:', error);
            failure = 'Нет связи с сервером. Попробуйте ещё раз';
        }

        if (!this.mounted) return;
        await this._syncAfterFailure(failure);
        if (!this.mounted) return;
        this.isProcessing = false;
        if (this.phase === 'setup') {
            this._lockSetup(false);
            this._resetActionButton();
        }
    }

    /** Раунд начат или вернулся с сервера: дом на поле, шайба ждёт броска. */
    _beginRound(round) {
        this.gameId = round.game_id;
        this.currency = round.currency || this.app.currency;
        this.betAmount = round.bet;
        this.round = {
            zone: round.zone,
            multiplier: round.multiplier,
            winPayout: round.win_payout,
        };
        this.phase = 'aiming';

        // Смена валюты ставит её сумму по умолчанию, поэтому ставка раунда пишется после
        this.app.lockCurrency(this.currency);
        if (this._betValue() !== round.bet) this._setBet(round.bet);
        if (this._levelOf(round.difficulty)) this.levelId = round.difficulty;
        this._renderLevels();
        this.amount.setHint('');

        this._showStats();
        this._renderStats();
        this._lockSetup(true);

        const { field, actionBtn } = this.elements;
        field.dataset.phase = 'aiming';
        actionBtn.classList.remove('is-busy');
        actionBtn.disabled = true;
        this._sayAim();

        this._stage('reset');
        this._stage('setZone', round.zone, { preview: false, multiplier: round.multiplier });
        this._stage('enableThrow', this._onThrow);
        this._announce(`Игра начата, множитель ${this.app.formatMultiplier(round.multiplier)}. Бросьте шайбу в центр мишени, лёд может её снести`);
    }

    /** Бросок: сцена уже ведёт шайбу, сервер отвечает, где она остановится. */
    async _throw(shot) {
        if (this.phase !== 'aiming' || !this.gameId) return;
        this.phase = 'flying';
        this.elements.field.dataset.phase = 'flying';
        this._say('Шайба летит');

        // Границы те же, что проверяет сервер: угол от -π до π, сила от 0 до 1
        const raw = Number(shot?.angle) || 0;
        const angle = Math.atan2(Math.sin(raw), Math.cos(raw));
        const power = Math.min(1, Math.max(0, Number(shot?.power) || 0));

        // Сервер молчит дольше обычного: шайба всё ещё едет, а кнопка честно говорит, чего ждём
        const slow = setTimeout(() => {
            if (this.mounted && this.phase === 'flying') this._say('Ждём ответ');
        }, PUCK_SLOW_THROW_MS);

        const request = { game_id: this.gameId, angle, power };
        const { answer, refusal } = await this._sendThrow(request);
        clearTimeout(slow);

        if (answer) {
            await this._land(answer);
            return;
        }
        if (this.mounted) await this._settleLostThrow(request, refusal);
    }

    /**
     * Бросок с повторами, пока шайба летит. answer: итог с сервера. refusal: сервер отказал сам, повторять нечего.
     * Ни того ни другого: связи не было весь отведённый срок, и дошёл ли бросок до сервера, неизвестно.
     */
    async _sendThrow(request) {
        const deadline = performance.now() + PUCK_THROW_BUDGET_MS;
        for (let attempt = 0; ; attempt++) {
            try {
                const { status, data } = await this._request('throw', request, PUCK_THROW_TRY_MS);
                // Сбой расчёта и лимит частоты проходят сами: это тот же повтор, что при обрыве
                if (status >= 500 || status === 429) throw new Error(`HTTP ${status}`);
                if (data.success) return { answer: data };
                return { refusal: this._refusal(data, 'Бросок не засчитан. Бросьте шайбу ещё раз') };
            } catch (error) {
                console.error('[Puck] Throw error:', error);
                const pause = PUCK_THROW_PAUSES_MS[attempt];
                if (!this.mounted || pause === undefined || performance.now() + pause >= deadline) return {};
                if (this.phase === 'flying') this._say('Ждём ответ');
                await new Promise(done => setTimeout(done, pause));
            }
        }
    }

    /**
     * Ответа на бросок так и нет, шайба ещё едет. Один запрос сверяет клиента с сервером. Игра всё ещё открыта: бросок не дошёл,
     * шайба возвращается на старт и ждёт нового. Среди открытых её нет: бросок сыгран, а ответ потерялся, и сервер отдаёт его
     * итог на повтор, шайба доезжает до своей точки без возврата. Итога уже нет (игру закрыло время или срок хранения вышел):
     * настройка и баланс сервера. Нет ответа и здесь: шайба на старте, следующий бросок игрока доведёт дело до конца.
     */
    async _settleLostThrow(request, refusal) {
        const message = refusal || 'Нет связи с сервером. Бросьте шайбу ещё раз';
        let state = null;
        try {
            const { status, data } = await this._request('active', null, PUCK_THROW_TRY_MS);
            // Отказ здесь, например лимит запросов, про игру ничего не говорит
            if (status === 200 && data.config) state = data;
        } catch (error) {
            console.error('[Puck] Sync error:', error);
        }

        // Сам сервер на бросок уже отказал: хранимого итога у него нет, спрашивать второй раз незачем
        let stored = null;
        if (this.mounted && state && !state.game && !state.closed && !refusal) {
            try {
                const { status, data } = await this._request('throw', request, PUCK_THROW_TRY_MS);
                if (status === 200 && data.success) stored = data;
            } catch (error) {
                console.error('[Puck] Stored throw error:', error);
            }
        }

        // Ушли с экрана: показывать некому, баланс сервера верен в любом случае
        if (!this.mounted) {
            if (state?.balances) this.app.setBalances(state.balances);
            return;
        }

        if (stored) {
            // Баланс из сверки свежее того, что записан в итоге броска, и появляется тоже только с остановкой шайбы
            await this._land(stored, state.balances);
            return;
        }

        this._stage('cancel');
        if (state?.balances) this.app.setBalances(state.balances);

        if (state && !state.game) {
            this.app.unlockCurrency();
            this._showSetup();
            this.ignoreActionUntil = performance.now() + PUCK_REPLAY_GUARD_MS;
            if (state.closed) this.app.showClosedGames([state.closed]);
            else this.app.showNotification('Игра уже закрыта, баланс обновлён', 'info');
            return;
        }

        if (state && state.game.game_id !== this.gameId) {
            // На сервере уже другая игра, например начатая на втором устройстве
            this._beginRound(state.game);
            this.app.showNotification('Игра восстановлена. Бросьте шайбу', 'info');
            return;
        }

        this.app.showNotification(message, 'error');
        this._aimAgain();
    }

    /**
     * Ответ на бросок. Сумма и баланс появляются в тот момент, когда шайба встала: цифра не выдаёт исход раньше поля,
     * а вспышка исхода на поле и итог на панели идут вместе.
     */
    async _land(result, balances = null) {
        const currency = result.currency || this.currency;
        // При проигрыше баланса в ответе может не быть: он тот же, что после ставки. balances: свежие балансы из сверки, если итог пришлось добывать повтором
        const settle = () => (balances ? this.app.setBalances(balances) : this.app.updateBalance(result.new_balance, currency));
        if (!this.mounted) {
            settle();
            return;
        }
        this.settle = settle;
        this._say('Шайба летит');

        const win = result.result === 'win';
        let shown = false;
        const show = () => {
            // Ушли с экрана: баланс уже применил unmount
            if (shown || !this.mounted) return;
            shown = true;
            this.settle = null;
            settle();
            this._finishRound(win, win ? result.payout : this.betAmount, result.multiplier);
        };
        const played = Promise.resolve(this._stage('play', { rest: result.rest, result: result.result, aim: result.aim, onRest: show })).catch((error) => {
            console.error('[Puck] Scene play error:', error);
        });
        // Сцена не довела показ до остановки или молчит: итог всё равно на панели
        await Promise.race([played, new Promise(done => setTimeout(done, PUCK_PLAY_TIMEOUT_MS))]);
        show();
    }

    /** Шайба остановилась: итог встаёт на место показателей, форма снова открыта, следующий раунд в одно нажатие. */
    _finishRound(win, amount, multiplier) {
        const currency = this.currency;
        this.app.unlockCurrency();
        this.gameId = null;
        this.round = null;
        this.phase = 'setup';
        this.outcome = { win, bet: this._betValue() };

        const { field, stats, resultSlot } = this.elements;
        field.dataset.phase = 'setup';

        stats.classList.add('is-off');
        this.app.renderResult(resultSlot, {
            win,
            amount,
            currency,
            note: win ? `Шайба в мишени, ${this.app.formatMultiplier(multiplier)}` : 'Шайба мимо мишени',
        });
        this._fitResult();

        this._lockSetup(false);
        this._resetActionButton();
        this.ignoreActionUntil = performance.now() + PUCK_REPLAY_GUARD_MS;
        this._announce(win ? `Выигрыш ${this.app.formatAmount(amount)}` : `Мимо мишени, ставка ${this.app.formatAmount(amount)} проиграна`);
    }

    /**
     * Старт не прошёл: отказ или обрыв. Ставка могла пройти, а ответ потеряться, или игра уже идёт на другом устройстве.
     * Один запрос сверяет клиента с сервером. Нет ответа и здесь: всё остаётся как есть, игрок повторит сам.
     */
    async _syncAfterFailure(message) {
        let state = null;
        try {
            const { status, data } = await this._request('active');
            // Отказ здесь, например лимит запросов, про игру ничего не говорит
            if (status === 200 && data.config) state = data;
        } catch (error) {
            console.error('[Puck] Sync error:', error);
        }
        if (!this.mounted) return;

        if (!state) {
            this.app.showNotification(message, 'error');
            return;
        }

        if (state.balances) this.app.setBalances(state.balances);

        if (state.game) {
            this.isProcessing = false;
            this._beginRound(state.game);
            this.app.showNotification('Игра восстановлена. Бросьте шайбу', 'info');
            return;
        }

        if (state.closed) this.app.showClosedGames([state.closed]);
        // Сумма больше не проходит, например денег стало меньше: причина окажется в самом поле, второе сообщение не нужно
        else if (!this._betProblem(this._betValue())) this.app.showNotification(message, 'error');
    }

    /** Бросок не дошёл до сервера: шайба снова на старте и ждёт. */
    _aimAgain() {
        this.phase = 'aiming';
        this.elements.field.dataset.phase = 'aiming';
        this._sayAim();
        this._stage('enableThrow', this._onThrow);
    }

    async _loadState() {
        const request = ++this._stateRequest;
        const { field, note, setupSection, actionBtn } = this.elements;

        this.phase = 'loading';
        field.dataset.phase = 'loading';
        note.classList.add('hidden');
        setupSection.classList.remove('is-unavailable');
        setupSection.inert = false;
        actionBtn.disabled = true;
        this._say('Загружаем…');

        try {
            this._mountScene();
            if (!this.scene) throw new Error('No scene');

            const { data } = await this._request('active');
            if (!this.mounted || request !== this._stateRequest) return;
            if (!data.config?.difficulties?.length) throw new Error(data.detail || 'No game config');

            this._applyConfig(data.config);
            this.app.showClosedGames(data.closed ? [data.closed] : [], data.balances);

            if (data.success && data.game) this._beginRound(data.game);
            else this._showSetup();
        } catch (error) {
            console.error('[Puck] Load state error:', error);
            if (!this.mounted || request !== this._stateRequest) return;

            this.phase = 'unavailable';
            field.dataset.phase = 'unavailable';
            note.classList.remove('hidden');
            setupSection.classList.add('is-unavailable');
            setupSection.inert = true;
            actionBtn.classList.remove('is-busy');
            actionBtn.disabled = false;
            this._say('Повторить');
        }
    }

    _applyConfig(config) {
        this.config = config;
        // Сцена с настройкой правил берёт размер шайбы и точку старта отсюда же
        this._stage('configure', config);

        let saved = null;
        try {
            saved = localStorage.getItem(PUCK_LEVEL_KEY);
        } catch (error) {
            // Хранилище недоступно: начинаем с множителя по умолчанию
        }
        if (!this._levelOf(this.levelId)) {
            this.levelId = [saved, config.default_difficulty, config.difficulties[0].id].find(id => this._levelOf(id));
        }

        this.elements.levels.innerHTML = config.difficulties.map((level) => {
            const label = `Множитель ${this._chipMultiplier(level.multiplier)}, шанс до ${this._chanceText(level.chance)}`;
            return `<button type="button" class="puck-level-btn chip" role="radio" data-level="${this.app._escapeHtml(String(level.id))}" aria-label="${label}">${this._chipMultiplier(level.multiplier)}</button>`;
        }).join('');
        this._renderLevels();
    }

    // ===================================
    //  UI State Transitions
    // ===================================

    /** Настройка без итога: шайба на старте, на поле дом выбранного размера. */
    _showSetup() {
        this.phase = 'setup';
        this.gameId = null;
        this.round = null;
        this.elements.field.dataset.phase = 'setup';

        this._showStats();
        this._stage('disableThrow');
        this._stage('reset');
        this._previewZone();
        this._lockSetup(false);
        this._renderStats();
        this._resetActionButton();
    }

    /** Показатели возвращаются на место итога. */
    _showStats() {
        this.outcome = null;
        this.app.clearResult(this.elements.resultSlot);
        this.elements.stats.classList.remove('is-off');
    }

    /** Игрок начал готовить следующий раунд: итог прошлого уступает место показателям, поле возвращается к началу. */
    _dismissResult() {
        if (!this.outcome) return;
        this._showStats();
        this._stage('reset');
        this._previewZone();
    }

    /** Пока раунд идёт, форма на месте, но заперта: ставка и множитель уже у сервера. */
    _lockSetup(locked) {
        const { setupSection } = this.elements;
        setupSection.inert = locked;
        setupSection.classList.toggle('is-locked', locked);
    }

    _resetActionButton() {
        this.elements.actionBtn.classList.remove('is-busy');
        this._syncBet();
    }

    /** Одна строка на кнопке. */
    _say(text) {
        const { actionBtn, btnText } = this.elements;
        actionBtn.classList.remove('is-aiming');
        btnText.classList.remove('is-stacked');
        btnText.textContent = text;
    }

    /**
     * Ход игрока. Кнопка выключена, бросок делается на поле, а на её месте лежит правило игры в две строки: куда целиться
     * и почему точный бросок ещё не выигрыш. «Немного» про снос не пишем: обычный снос сравним с размером дома,
     * см. drift в правилах сервера. Сам жест показывает сцена.
     */
    _sayAim() {
        const { actionBtn, btnText } = this.elements;
        actionBtn.classList.add('is-aiming');
        btnText.classList.add('is-stacked');
        btnText.innerHTML = '<span class="btn-value">Бросьте шайбу в центр мишени</span><span class="btn-label">Лёд может её снести</span>';
    }

    // ===================================
    //  Множитель
    // ===================================

    _levelOf(id) {
        return this.config?.difficulties.find(level => level.id === id) || null;
    }

    _level() {
        return this._levelOf(this.levelId);
    }

    _chooseLevel(id) {
        if (this.phase !== 'setup' || this.isProcessing || !this._levelOf(id)) return;
        const changed = id !== this.levelId;
        this.levelId = id;
        try {
            localStorage.setItem(PUCK_LEVEL_KEY, id);
        } catch (error) {
            // Хранилище недоступно: выбор проживёт до закрытия игры
        }
        this._renderLevels();
        if (this.outcome) this._dismissResult();
        else if (changed) this._previewZone();
        this._renderStats();
    }

    _renderLevels() {
        this.elements.levels.querySelectorAll('.puck-level-btn').forEach((btn) => {
            const active = btn.dataset.level === this.levelId;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-checked', active ? 'true' : 'false');
        });
    }

    /** Множитель на сегменте: без лишних нулей, пять сегментов стоят в ряд и на 320 px. */
    _chipMultiplier(value) {
        return this.app.formatMultiplier(value).replace(/,?0+×$/, '×');
    }

    /**
     * Шанс с сервера, округлённый до десятых, как «Шанс лопнуть» в Шарике: 31,67 это 31,7%. Целое число без «,0».
     * Это шанс лучшего броска, поэтому на экране перед ним всегда стоит «до».
     */
    _chanceText(chance) {
        const tenths = Math.round(Number(chance) * 10) / 10;
        return `${String(tenths).replace('.', ',')}%`;
    }

    // ===================================
    //  Показатели
    // ===================================

    /** До старта выигрыш считается от суммы в поле, как на сервере: ставка на множитель, вниз. В раунде это число сервера. */
    _renderStats() {
        const { multiplier, chance, chanceLead, payout, payoutCurrency } = this.elements;
        if (!multiplier) return;

        const level = this._level();
        const bet = this._betValue();
        const inRound = Boolean(this.round);
        const factor = inRound ? this.round.multiplier : level?.multiplier;
        const prize = inRound ? this.round.winPayout : (level && bet > 0 ? bet * level.multiplier : null);

        this._setText(multiplier, factor ? this.app.formatMultiplier(factor) : '–');
        this._setText(chance, level ? this._chanceText(level.chance) : '–');
        chanceLead.hidden = !level;
        this._setText(payout, Number.isFinite(prize) ? this._statAmount(prize) : '–');

        // Без суммы знака валюты рядом с прочерком нет
        const currency = Number.isFinite(prize) ? (inRound ? this.currency : this.app.currency) : '';
        if (payoutCurrency.dataset.currency !== currency) {
            payoutCurrency.dataset.currency = currency;
            payoutCurrency.innerHTML = currency ? this.app.currencyGlyph(currency) : '';
        }
        this._fitStats(prize);
    }

    /** Сумма в показателях: длинная короткой записью, обе вниз. */
    _statAmount(value) {
        return Math.abs(value) < PUCK_STAT_LIMIT ? this.app.formatAmount(value) : this.app.formatCompact(value);
    }

    /** Цифра меняется на месте: textContent пересоздавал бы текстовый узел, даже если число то же. */
    _setText(el, text) {
        const node = el.firstChild;
        if (node?.nodeType !== Node.TEXT_NODE || node.nextSibling) el.textContent = text;
        else if (node.data !== text) node.data = text;
    }

    /**
     * Длинная сумма не наезжает на соседей: шрифт показателей идёт вниз по шкале, а если и так не входит, сумма пишется коротко.
     * Обычные цифры входят всегда и раскладку не трогают: под них заданы ширины колонок в puck.css.
     */
    _fitStats(prize) {
        const { stats, payout } = this.elements;
        const values = [...stats.querySelectorAll('.kpi-value')];
        const crowded = () => values.some(el => el.scrollWidth > el.clientWidth);
        const squeeze = () => {
            stats.classList.remove('is-tight', 'is-tighter');
            if (crowded()) stats.classList.add('is-tight');
            if (crowded()) stats.classList.add('is-tighter');
            return !crowded();
        };
        if (squeeze() || !(Math.abs(prize) >= 1000)) return;
        this._setText(payout, this.app.formatCompact(prize));
        squeeze();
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
    //  Сумма ставки
    // ===================================

    /** До раунда кнопка показывает сумму из поля ввода, а причина отказа лежит в самом поле. */
    _syncBet() {
        const { betInput, actionBtn, btnText, quickBets, btnHalf, btnDouble } = this.elements;
        if (!betInput || !this.amount) return;

        const value = this._betValue();
        // Сумма изменилась после итога: игрок уже готовит следующий раунд
        if (this.outcome && value !== this.outcome.bet) this._dismissResult();
        this._renderStats();

        const ready = this.phase === 'setup' && !this.isProcessing;
        if (!ready && this.phase !== 'loading') return;

        const problem = this._betProblem(value);
        const filled = Number.isFinite(value) && value > 0;
        const currency = this.app.currency;
        const info = this.app.currencyInfo(currency);
        const balance = this.app.balanceOf(currency);
        const most = Math.floor(balance);
        const glyph = this.app.currencyGlyph(currency);

        this.amount.setHint(this.amount.isEmpty() ? '' : problem);
        if (ready) {
            actionBtn.classList.remove('is-aiming');
            btnText.classList.remove('is-stacked');
            btnText.innerHTML = filled ? `Поставить ${this._buttonAmount(value)} ${glyph}` : 'Поставить';
            actionBtn.disabled = Boolean(problem) || !this._level();
        }

        // То, что сейчас не сработает, видно до нажатия
        btnHalf.disabled = most < info.min_bet || (filled && value <= info.min_bet);
        btnDouble.disabled = most < info.min_bet || (filled && value >= most);

        const preset = info.presets.includes(value);
        quickBets.querySelectorAll('.puck-quick-bet-btn').forEach((chip) => {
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

    _adjustBet(factor) {
        const info = this.app.currencyInfo();
        const currentValue = this._betValue() || info.default_bet;
        const newValue = Math.max(info.min_bet, Math.floor(currentValue * factor));
        // Удвоение упирается в баланс, а не создаёт ошибку само
        this._setBet(factor > 1 ? Math.min(newValue, Math.max(info.min_bet, Math.floor(this.app.userBalance))) : newValue);
        this._syncBet();
    }

    _setBetMax() {
        this._setBet(Math.floor(this.app.userBalance));
    }

    _betValue() {
        return this.amount.value();
    }

    _setBet(value) {
        this.amount.set(value);
    }

    /** Сумма на основной кнопке: на 320 px входит до миллиарда, дальше короткая запись. Обе вниз: кнопка не обещает больше. */
    _buttonAmount(value) {
        return Math.abs(value) >= 1e9 ? this.app.formatCompact(value) : this.app.formatAmount(value);
    }

    // ===================================
    //  Utilities
    // ===================================

    /** То, что зрячий игрок видит на поле, диктор читает один раз. */
    _announce(text) {
        if (this.elements.announcer) this.elements.announcer.textContent = text;
    }
}

// Сторону квадратного поля считает CSS, см. .puck-game-wrapper в styles.css. Старые движки без единиц контейнера получают её из _fit
PuckGame.squareByCss = typeof CSS !== 'undefined' && CSS.supports('width', '1cqw');
