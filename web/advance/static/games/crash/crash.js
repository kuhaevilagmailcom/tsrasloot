// =============================================
//  CRASH GAME - Mountable Module
//  Для встраивания в общую WebApp. У каждой ставки своя валюта из CURRENCY_ORDER
//  в app.js: у звёзд она одна, в Advance Iris в одном раунде ставят в двух.
// =============================================

const CRASH_API_URL = window.location.origin;
const CRASH_WS_URL = `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws/crash`;

// Связь с сервером. Сервер отвечает на каждый ping, поэтому тишина
// дольше WS_SILENCE_TIMEOUT_MS значит, что соединение зависло, даже если
// сокет формально открыт.
const WS_PING_INTERVAL_MS = 10000;
const WS_SILENCE_TIMEOUT_MS = 25000;
const WS_RECONNECT_BASE_MS = 1000;
const WS_RECONNECT_MAX_MS = 30000;

// Время раунда на сервере, game_engine.py: приём ставок, пауза после итога и ожидание
const BETTING_MS = 15000;
const RESULT_PAUSE_MS = 3000;
const WAITING_MS = 3000;
// За это время до конца приёма сервер уже отказывает, кнопка «Поставить» закрывается заранее
const BET_CLOSE_MS = 200;
// Запоздавший тап по «Поставить» не должен попасть в появившуюся на её месте «Забрать»
const CASHOUT_GUARD_MS = 350;

// Множитель на сервере: e^(rate * t). Кадр клиентам уходит раз в 0,2 с по коду движка,
// на деле раз в 200–250 мс: цикл расчёта идёт шагами по 50 мс
const GROWTH_RATE = CRASH_HERO.GROWTH_RATE;
const MULTIPLIER_TICK_MS = 200;
// Показ идёт от времени и отстаёт на один кадр сервера: шкала едет ровно при любом
// дрожании сети, а число не обгоняет то, что сервер уже прислал
const DISPLAY_LAG_MS = MULTIPLIER_TICK_MS;
// Потолок: показ уходит дальше последнего кадра не больше чем на этот запас на дрожание
// (не больше 1,5% множителя) и ждёт. При краше число сразу встаёт на точку краша сервера
const TICK_JITTER_MS = 100;
// Часы разошлись сильнее: показ сразу встаёт на время сервера, например после сворачивания
const CLOCK_RESYNC_MS = 1000;
// После паузы показ догоняет время сервера с этой скоростью, а не прыжком
const CATCH_UP_SPEED = 3;
// Без кадров дольше этого статус предупреждает о связи
const TICK_SILENCE_MS = 1500;

// Частота перерисовки: обычная и на слабых устройствах
const FRAME_MIN_MS = 11;
const FRAME_MIN_LOW_MS = 28;
// Экран чаще 90 Гц: сначала кадр через одно обновление, ровно. Такты экрана полторы секунды не опаздывают: запас есть, кадр идёт на каждом обновлении.
// Начали опаздывать: ровный шаг важнее числа кадров, до конца сессии возвращается кадр через одно. Первое время полёта не в счёт: там разовая работа взлёта
const FRAME_MIN_FAST_MS = 6;
const FRAME_FAST_AFTER_MS = 1500;
const FRAME_FAST_WINDOW_MS = 500;
const FRAME_FAST_LATE_SHARE = 0.1;
const FRAME_LATE_FACTOR = 1.5;
const FRAME_WATCH_FROM_MS = 800;
const FRAME_TICK_MIN_MS = 3;
// Решение о частоте живёт дольше экрана игры: телефон тот же
const CRASH_FRAMES = { min: FRAME_MIN_MS, fastClosed: false };
const NUMBER_EVERY_MS = 50;
const NUMBER_EVERY_LOW_MS = 100;
const AMOUNT_EVERY_MS = 100;
const AMOUNT_EVERY_LOW_MS = 200;
// Кадры дольше этого в течение секунды: телефон не тянет, переходим на облегчённую отрисовку
const SLOW_FRAME_MS = 34;
const SLOW_FRAME_WINDOW_MS = 1000;

// Длительности совпадают с --dur и --dur-slow в styles.css
const SCENE_FADE_MS = 200;
const CRASH_TWEEN_MS = 320;
// Точка краша от сервера уточняет показанную вершину: линия дотягивается до неё, а не прыгает
const CRASH_REFINE_MS = 120;

// Новый раунд встаёт в ленту, когда падение уже отыграно: сначала событие, потом запись о нём
const RIBBON_SETTLE_MS = 700;
const { RIBBON_SLOTS } = CRASH_FLIGHT;

// Россыпь знаков валюты при большом выигрыше: общий порог игр
const BURST_MIN_MULTIPLIER = 10;
const BURST_MARKS = 14;
const BURST_STAGGER_MS = 50;
const BURST_CLEAR_MS = 480;

// Ответ сервера на кнопке: сколько держится «Ставка принята» и «Ставка не прошла».
// Принятая ставка заодно не даёт второму нажатию подряд поставить ещё раз
const ACCEPTED_HOLD_MS = 700;
const REFUSED_HOLD_MS = 1800;
// Причина отказа в полосе: своих ставок нет, она лежит до нового приёма, есть, уступает им место
const REFUSAL_OVER_BETS_MS = 2600;
// Отметка вывода: кольцо от точки и вспышка заливки
const MARK_RING_MS = 560;
const PAID_LIGHT_MS = 700;
const PAID_LIGHT_PEAK = 3;
// Потеря ставки: красный свет снизу поля, длина совпадает с crash-burn-wash в crash.css
const FIELD_FLASH_MS = 900;
// Разовый отклик клавиши на вывод и потерю, длина совпадает с анимациями в crash.css
const KEY_FLASH_MS = 640;
// Раунд упал, а итога ещё нет: сколько сумма на кнопке стоит замёршей, дальше подпись честно говорит, что итог считается
const SETTLING_NOTE_MS = 600;
const ACCEPTED_CHECK = '<svg class="crash-check" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// Ответы сервера на границах раунда, game_engine.py
const BET_WINDOW_CLOSED = /Прием ставок завершен|Ставки сейчас не принимаются/;
const BET_TOO_LATE = /не успела к началу раунда/;
const CASHOUT_TOO_LATE = /Нельзя забрать ставку сейчас/;

// Чужие выводы на полосе за ракетой: точек не больше этого
const MAX_OTHER_CASHOUTS = 40;

// Крупная цифра: разовые движения шапки поля. Падение набирает скорость, остальное замедляется к концу, как --ease
const FIGURE = {
    EASE: 'cubic-bezier(0.22, 1, 0.36, 1)',
    FALL_EASE: 'cubic-bezier(0.55, 0, 1, 0.45)',
    ROLL_MS: 240,
    // Последние секунды перед взлётом отбивает сама цифра
    BEAT_FROM_MS: 3000,
    BEAT_MS: 320,
    GLIDE_MS: 320,
    SWAP_OUT_MS: 160,
    SWAP_IN_MS: 320,
    CAPTION_MS: 200,
    ECHO_MS: 640,
    FALL_MS: 420,
    // Без строки под цифрой и мельче: поле ниже этого, графику нужна высота
    SHORT_FIELD: 320,
    // Ступени полёта: отклик тем сильнее, чем реже ступень. echo яркость эха, spread на сколько оно вырастает, beat как поднимается сама цифра
    STEPS: [
        { at: 2, haptic: 'light', echo: 0.24, spread: 1.08, beat: 1.02 },
        { at: 10, haptic: 'medium', echo: 0.34, spread: 1.14, beat: 1.03 },
        { at: 100, haptic: 'heavy', echo: 0.44, spread: 1.2, beat: 1.04 },
    ],
};

const FULL_TURN = Math.PI * 2;

const CRASH_ICON_PLAYERS = '<svg class="crash-stat-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';

// Общее с карточкой на главной лежит в CRASH_FLIGHT в app.js: шкала, ряды, полоса, волна. Здесь только то, что есть только в игре
const GRAPH = {
    ...CRASH_FLIGHT,
    // Верх сцены считается от шапки поля, снизу полоса подписей шкалы, см. resizeCanvas
    PLOT: { right: CRASH_FLIGHT.RIBBON_RIGHT, bottom: 28, underHud: 16 },
    MAX_DPR: 2,
    MAX_DPR_LOW: 1.5,
    // Ближе этого к подписи цели или вывода подпись шкалы уступает место
    TICK_ROOM: 36,
    // Пройденное на полосе не доходит до края поля
    TRAIL_EDGE: 10,
    // Высота ряда подписей своих ставок: гребень на него не заходит
    WAVE_TAGS: 28,
    // Ракета прошла линию шкалы: подпись вспыхивает и гаснет за это время полёта
    PASS_SECONDS: 0.9,
    OTHER_DOT: 1.75,
    DOT_RING: 1.5,
    // Цель автовывода: тихий пунктир поперёк шкалы, разгорается за эту долю до цели. За правым краем поля подпись с уголком
    TARGET_ALPHA: 0.5,
    TARGET_DRAFT: 0.6,
    TARGET_NEAR: 0.12,
    TARGET_DASH: [3, 4],
    TARGET_CHEVRON: 7,
    // Кольцо от ракеты в момент ответа сервера на вывод
    MARK_RING_ALPHA: 0.8,
    MARK_RING_GROW: 26,
    LABEL_HEIGHT: 16,
    SPRITES_MAX: 128,
    SPRITE_SHEET: 512,
    // Заранее собираемое для полёта: штук за паузу браузера и до какого множителя, выше раунды редкие и добирают на ходу
    WARM_BATCH: 4,
    WARM_RETRY_MS: 400,
    WARM_LABELS_TO: 32,
    WARM_FLASH_TO: 12,
};

const clamp01 = (value) => Math.min(1, Math.max(0, value));
const easeOut = (value) => 1 - Math.pow(1 - value, 3);


class CrashGame {
    /**
     * @param {AdvanceIrisApp} appInstance - ссылка на главное приложение
     */
    constructor(appInstance) {
        this.app = appInstance;
        this.tg = appInstance.tg;

        // Состояние
        this.ws = null;
        this.gameState = {
            phase: 'waiting',
            multiplier: 1.00,
            roundId: null,
            roundNumber: null,
            bets: [],
            history: []
        };
        this.userBets = [];
        this.maxBets = 3;
        this.mainButtonMode = 'bet';
        this.animationFrameId = null;
        this.mounted = false;

        // Сцена на холсте: idle (старт на приёме ставок), flight (полёт), crash (падение)
        this._scene = 'idle';
        this.flight = null;
        this._crash = null;
        this._fade = null;
        this._shownMultiplier = 1;
        this._ownCashouts = [];
        this._ownMarks = new Map();
        this._marksUntil = 0;
        this._paidAt = -Infinity;
        this._otherCashouts = [];
        this._seenCashouts = new Set();
        this._rounds = [];
        this._historySignature = null;

        // Отсчёты
        this.timerInterval = null;
        this.timerStartTime = null;
        this.timerDuration = BETTING_MS;
        this._timerRoundId = null;
        this._bettingClosed = false;
        this._nextRoundTimer = null;
        this._nextRoundAt = 0;

        // Итог прошлого раунда лежит в полосе, пока его не сменит новая ставка
        this._settled = null;
        // Отказ в ставке: причина в полосе и короткая подпись на кнопке
        this._refusal = null;
        this._refusalTimer = null;
        this._refusedUntil = 0;
        this._acceptedUntil = 0;
        this._crashedAt = -Infinity;
        this._ticketsShown = 0;
        this._roundStats = { players: 0, totals: Object.fromEntries(CURRENCY_ORDER.map(code => [code, 0])) };
        this._statsKnown = false;
        this._statsHtml = null;
        this._ribbonRounds = null;
        this._ribbonTimer = null;
        // До первого ответа сервера форма стоит, как в каркасе
        this._phaseKnown = false;

        // Флаги
        this.initialStateReceived = false;
        this.wsConnected = false;
        this._placing = false;
        this._cashoutGuardUntil = 0;
        this._connectionNote = '';
        this._statusBase = 'Подключаемся';

        // Сеть: ping, сторож тишины и переподключение с нарастающей паузой
        this.pingInterval = null;
        this.watchdogInterval = null;
        this.reconnectTimer = null;
        this.reconnectAttempts = 0;
        this.lastMessageAt = 0;

        // Растёт при каждом изменении баланса здесь: баланс из ответа
        // /my-bets не должен затереть более свежий, полученный за время запроса.
        this._balanceVersion = 0;

        // DOM (заполнится при mount)
        this.elements = {};
        this.ctx = null;

        // Холст: геометрия, кэши света и подписей
        this._geo = null;
        this._tokens = null;
        this._trailTop = [];
        this._wave = null;
        this._tickAlpha = 1;
        this._tickFlashFrom = 0;
        this._visitTick = (value, x, lit) => this._courseTick(value, x, this._tickAlpha * lit, this._tickFlashFrom);
        this._sprites = new Map();
        this._axisSprites = new Map();
        this._flashSprites = new Map();
        this._sheet = null;
        this._rocket = null;
        this._targets = [];
        this._markOrder = [];

        // Dirty-флаги: DOM трогаем только когда значение сменилось
        this._lastNumber = null;
        this._lastUnit = null;
        this._lastTone = null;
        this._lastStatus = null;
        this._lastStatusWarn = null;
        this._digits = [];
        this._hudPhase = 'connecting';
        this._lastMeta = '';
        this._lastNote = '';
        this._lastHue = null;
        this._nextStep = 0;
        this._nextRoundLeft = 0;
        this._priorRounds = null;
        this._noteStage = 0;
        this._mainButtonHtml = null;
        this._buttonMood = '';
        this._cashoutAmountEl = null;
        this._cells = new Map();
        this._cellAmounts = [];
        this._slateHtml = null;

        // Частота обновлений
        this._calm = false;
        this._low = false;
        this._lastFrameAt = 0;
        this._frameAverage = 0;
        this._slowSince = 0;
        this._tickAt = 0;
        this._tickBest = Infinity;
        this._watchFrom = 0;
        this._frameTimer = null;
        this._steadySince = 0;
        this._ticks = 0;
        this._lateTicks = 0;
        this._ticksFrom = 0;
        this._numberAt = 0;
        this._amountsAt = 0;

        this._loop = (now) => this.animationLoop(now);
        this._wakeFrames = () => {
            this._frameTimer = null;
            this._requestFrames();
        };

        // Привязка callback для resize с debounce
        this._resizeTimer = null;
        this._onResize = () => {
            if (this._resizeTimer) cancelAnimationFrame(this._resizeTimer);
            this._resizeTimer = requestAnimationFrame(() => {
                this._resizeTimer = null;
                this.resizeCanvas();
            });
        };
        this._resizeObserver = null;
        this._stateFallbackTimer = null;
    }

    // ===================================
    //  Mount / Unmount (lifecycle)
    // ===================================

    mount(container) {
        if (this.mounted) return;
        this.mounted = true;

        // Генерируем HTML краша и вставляем в контейнер
        container.innerHTML = this._generateHTML();

        // Сохраняем ссылки на DOM-элементы
        this._cacheElements(container);

        // Настраиваем canvas
        this.ctx = this.elements.canvas.getContext('2d');
        this._calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        this._low = Boolean(this.app.perfLow);
        this._readTokens();
        this._rocket = new CrashRocket(this, container.querySelector('#crash-flyer'));

        // Привязка событий
        this.elements.autoCashoutEnabled.addEventListener('change', () => this.toggleAutoCashout());
        window.addEventListener('resize', this._onResize);
        if (typeof ResizeObserver === 'function') {
            this._resizeObserver = new ResizeObserver(this._onResize);
            this._resizeObserver.observe(this.elements.field);
        }

        // Инициализация UI
        this._applyCurrency(true);
        this.resizeCanvas();
        this._rocket.loadSticker();
        this.toggleAutoCashout();
        this.renderMyBets();
        this.updateBetButtonState();
        this._showIdleFigure();

        // Шрифт подписей оси мог загрузиться позже первой отрисовки
        document.fonts?.ready?.then(() => {
            if (!this.mounted) return;
            this._clearSprites();
            this._redrawStill();
            this._warmDrawing();
        });

        // Подключаем WebSocket
        this.connectWebSocket();

        // HTTP fallback
        this._stateFallbackTimer = setTimeout(() => {
            this._stateFallbackTimer = null;
            if (!this.initialStateReceived) {
                this.loadGameState();
            }
        }, 2000);
    }

    unmount() {
        if (!this.mounted) return;
        this.mounted = false;

        // Отключаем WebSocket без переподключения
        this._dropSocket();
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }

        // Останавливаем анимации и отсчёты
        this.stopCrashAnimation();
        this.hideBettingTimer();
        this._stopNextRoundCountdown();

        // Отписка от событий
        window.removeEventListener('resize', this._onResize);
        if (this._resizeObserver) {
            this._resizeObserver.disconnect();
            this._resizeObserver = null;
        }
        if (this._resizeTimer) {
            cancelAnimationFrame(this._resizeTimer);
            this._resizeTimer = null;
        }
        if (this._stateFallbackTimer) {
            clearTimeout(this._stateFallbackTimer);
            this._stateFallbackTimer = null;
        }
        clearTimeout(this._ribbonTimer);

        // Показываем таб-бар обратно
        if (this.app.el.tabBar) {
            this.app.el.tabBar.classList.remove('hidden');
        }

        this.amount?.destroy();

        this._rocket?.destroy();

        // Сбрасываем кэши
        this._clearSprites();
        this._sheet = null;
        this._fade = null;
        this.flight = null;
        this._crash = null;

        this.elements = {};
        this.ctx = null;
    }

    // ===================================
    //  HTML генерация
    // ===================================

    _generateHTML() {
        // Готовые наборы как «2×» у суммы, коротко: они делят один ряд с переключателем и полем
        const multiplierChips = [1.5, 2, 5, 10].map(value => (
            `<button type="button" class="quick-mult-btn chip" data-mult="${value}" aria-label="${this.app.formatMultiplier(value)}">${String(value).replace('.', ',')}×</button>`
        )).join('');

        return `
            <div class="game-screen">
                <div class="game-body">
                    <!-- Поле раунда: весь цвет и свет экрана живут здесь -->
                    <section class="game-field game-field-fill crash-field" id="crash-field" aria-label="График раунда">
                        <canvas id="crash-canvas" aria-hidden="true"></canvas>
                        <div class="crash-marks" id="crash-marks" aria-hidden="true"></div>
                        <div class="particles-container" id="crash-particles-container" aria-hidden="true"></div>
                        <div class="crash-flyer" id="crash-flyer" aria-hidden="true"><div class="crash-flyer-body"><div class="crash-flyer-pulse"><img src="${ROCKET.STILL}" alt="" width="72" height="72" decoding="async"><span class="crash-sticker"></span></div></div></div>
                        <div class="crash-hud" id="crash-hud" data-phase="connecting">
                            <div class="crash-hud-status">
                                <span class="crash-hud-dot" aria-hidden="true"></span>
                                <span class="status-text" id="crash-status-text">Подключаемся</span>
                                <span class="crash-hud-meta" id="crash-hud-meta"></span>
                                <span class="crash-stats" id="crash-stats" role="group"></span>
                            </div>
                            <div class="crash-figure" id="crash-figure">
                                <div class="multiplier-display" id="crash-multiplier-display" data-tone="pending" data-unit="x">
                                    <span class="multiplier-value" id="crash-multiplier"></span>
                                    <span class="multiplier-x" id="crash-multiplier-unit">×</span>
                                </div>
                                <div class="crash-time hidden" id="crash-time" aria-hidden="true"><span class="crash-timebar" id="crash-timebar"></span></div>
                            </div>
                            <div class="crash-hud-note" id="crash-hud-note"></div>
                        </div>
                        <div class="crash-ribbon" id="crash-history" role="group" aria-label="Последние раунды"></div>
                        <div class="crash-live" id="crash-live" role="status"></div>
                        <div class="state-block crash-field-error hidden" id="crash-field-error" role="alert">
                            <div class="state-title">Нет связи с игрой</div>
                            <div class="state-text">Проверьте интернет, подключаемся снова</div>
                            <button type="button" class="btn-secondary" id="crash-retry-btn">Повторить</button>
                        </div>
                    </section>
                </div>

                <!-- Прибор под полем -->
                <div class="game-console">
                    <!-- Свои ставки или итог, без них полоса свёрнута, см. _syncConsole -->
                    <div class="crash-slate hidden" id="crash-slate"></div>

                    <!-- Форма новой ставки -->
                    <div class="betting-card panel" id="crash-bet-input-container">
                        <div class="bet-header form-head">
                            <span class="bet-title form-title">Новая ставка</span>
                            ${this.app.renderCurrencySwitch()}
                        </div>

                        ${this.app.renderAmountRow('crash')}

                        <!-- Быстрые суммы свои у каждой валюты, их рисует _applyCurrency -->
                        <div class="quick-bets chips" id="crash-quick-bets"></div>

                        <!-- Автовывод одним рядом: быстрые множители встают на место подписи, когда он включён -->
                        <div class="auto-cashout-section" id="crash-auto-cashout-section">
                            <label class="auto-cashout-toggle">
                                <span class="toggle-switch">
                                    <input type="checkbox" id="crash-auto-cashout-enabled">
                                    <span class="toggle-slider"></span>
                                </span>
                                <span class="auto-cashout-label">Автовывод</span>
                            </label>
                            <div class="quick-multipliers chips" id="crash-quick-multipliers">${multiplierChips}</div>
                            <div class="auto-cashout-input-wrapper" id="crash-auto-cashout-wrapper">
                                <input type="number" id="crash-auto-cashout-value" class="auto-cashout-input"
                                       min="1.01" step="0.1" value="2.00" placeholder="2.00" aria-label="Множитель автовывода">
                                <span class="auto-cashout-x">×</span>
                            </div>
                        </div>
                    </div>

                    <!-- Основная кнопка на одном месте. Две и три ставки в полёте: по кнопке на каждую. До ответа сервера выключена: белая заливка вспыхнула бы в момент входа -->
                    <div class="game-dock" id="crash-action-button-container">
                        <button type="button" class="action-btn btn-main bet-btn" id="crash-bet-btn" disabled>
                            <span class="btn-text" id="crash-bet-btn-text"></span>
                        </button>
                        <div class="crash-cells hidden" id="crash-cashout-cells"></div>
                    </div>
                </div>
            </div>
        `;
    }

    _cacheElements(container) {
        this.elements = {
            field: container.querySelector('#crash-field'),
            canvas: container.querySelector('#crash-canvas'),
            marks: container.querySelector('#crash-marks'),
            hud: container.querySelector('#crash-hud'),
            hudDot: container.querySelector('.crash-hud-dot'),
            hudMeta: container.querySelector('#crash-hud-meta'),
            hudNote: container.querySelector('#crash-hud-note'),
            figure: container.querySelector('#crash-figure'),
            time: container.querySelector('#crash-time'),
            timebar: container.querySelector('#crash-timebar'),
            multiplierValue: container.querySelector('#crash-multiplier'),
            multiplierUnit: container.querySelector('#crash-multiplier-unit'),
            multiplierDisplay: container.querySelector('#crash-multiplier-display'),
            statusText: container.querySelector('#crash-status-text'),
            live: container.querySelector('#crash-live'),
            fieldError: container.querySelector('#crash-field-error'),
            crashHistory: container.querySelector('#crash-history'),
            stats: container.querySelector('#crash-stats'),
            slate: container.querySelector('#crash-slate'),
            betForm: container.querySelector('#crash-bet-input-container'),
            gameConsole: container.querySelector('.game-console'),
            amountRow: container.querySelector('#crash-amount-row'),
            betAmountInput: container.querySelector('#crash-bet-amount'),
            halfBtn: container.querySelector('#crash-btn-half'),
            doubleBtn: container.querySelector('#crash-btn-double'),
            inputCurrency: container.querySelector('#crash-input-currency'),
            quickBets: container.querySelector('#crash-quick-bets'),
            dock: container.querySelector('#crash-action-button-container'),
            betBtn: container.querySelector('#crash-bet-btn'),
            betBtnText: container.querySelector('#crash-bet-btn-text'),
            cashoutCells: container.querySelector('#crash-cashout-cells'),
            particlesContainer: container.querySelector('#crash-particles-container'),
            autoCashoutEnabled: container.querySelector('#crash-auto-cashout-enabled'),
            autoCashoutValue: container.querySelector('#crash-auto-cashout-value'),
            autoCashoutWrapper: container.querySelector('#crash-auto-cashout-wrapper'),
            autoCashoutSection: container.querySelector('#crash-auto-cashout-section'),
            quickMultipliers: container.querySelector('#crash-quick-multipliers'),
        };

        // Все кнопки панели отзываются одинаково, главная сразу под пальцем и сильнее
        const gameConsole = container.querySelector('.game-console');
        gameConsole.addEventListener('click', (event) => {
            if (event.target.closest('.stepper, .chip, .auto-cashout-toggle input')) this.app._hapticSelection();
        });
        gameConsole.addEventListener('pointerdown', (event) => {
            if (event.target.closest('.btn-main:not(:disabled)')) this.app.vibrate('medium');
        }, { passive: true });

        this.elements.halfBtn.addEventListener('click', () => this.adjustBet(0.5));
        this.elements.doubleBtn.addEventListener('click', () => this.adjustBet(2));
        container.querySelector('#crash-retry-btn').addEventListener('click', () => this._retryConnection());
        this.elements.betBtn.addEventListener('click', () => this.handleMainButtonClick());

        // Сумма и множитель меняют подпись кнопки и выбранный чип на лету
        this.amount = this.app.createAmountField(this.elements.amountRow, () => this._syncBetForm());
        this.elements.autoCashoutValue.addEventListener('input', () => this._syncAutoChips());
        // Палец на значении цели значит, что цель нужна: переключатель включается сам
        this.elements.autoCashoutValue.addEventListener('focus', () => {
            if (this.elements.autoCashoutEnabled.checked) return;
            this.elements.autoCashoutEnabled.checked = true;
            this.toggleAutoCashout();
        });

        // Кнопки ставок в полёте перерисовываются вместе со статусами, поэтому делегирование
        this.elements.cashoutCells.addEventListener('click', (event) => {
            const cell = event.target.closest('[data-cashout-bet]');
            if (cell && this._cashoutArmed()) this.cashOut(cell.dataset.cashoutBet);
        });

        // Quick bets: кнопки перерисовываются при смене валюты, поэтому делегирование
        this.elements.quickBets.addEventListener('click', (event) => {
            const btn = event.target.closest('.quick-bet-btn');
            if (!btn) return;
            const amount = btn.dataset.amount;
            if (amount === 'max') this.setBetMax();
            else this.setBet(parseFloat(amount));
        });

        // Quick multipliers
        container.querySelectorAll('#crash-quick-multipliers .quick-mult-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                this.setAutoCashout(parseFloat(btn.dataset.mult));
            });
        });
    }

    // ===================================
    //  Вибрация (делегируем в app)
    // ===================================

    vibrate(type = 'light') {
        this.app.vibrate(type);
    }

    // ===================================
    //  Валюта новой ставки
    // ===================================

    /** Вызывает app, когда игрок меняет валюту. Уже сделанные ставки остаются в своей. */
    onCurrencyChange() {
        this._applyCurrency(true);
    }

    /** Знак в поле суммы и быстрые суммы выбранной валюты; resetAmount ставит её сумму по умолчанию. */
    _applyCurrency(resetAmount) {
        if (!this.elements.quickBets) return;
        const info = this.app.currencyInfo();

        this.elements.inputCurrency.innerHTML = this.app.currencyGlyph(this.app.currency, 'input-glyph');
        this.elements.quickBets.innerHTML = [
            ...info.presets.map(Number).map(amount => `<button type="button" class="quick-bet-btn chip" data-amount="${amount}">${this.app.formatAmount(amount)}</button>`),
            '<button type="button" class="quick-bet-btn chip max-btn" data-amount="max">Макс</button>',
        ].join('');

        // Сумма сбрасывается на обычную для валюты: сумма в одной валюте не должна
        // незаметно стать такой же суммой в другой
        if (resetAmount) this.setBet(Math.min(info.default_bet, Math.max(info.min_bet, Math.floor(this.app.userBalance))));
        else this._syncBetForm();
    }

    // ===================================
    //  Сетевое взаимодействие
    // ===================================

    connectWebSocket() {
        if (!this.mounted) return;
        this.reconnectTimer = null;

        const ws = new WebSocket(CRASH_WS_URL);
        this.ws = ws;
        this.lastMessageAt = Date.now();
        this._startHeartbeat();

        ws.onopen = () => {
            this.wsConnected = true;
            this.lastMessageAt = Date.now();
        };

        ws.onmessage = (event) => {
            this.lastMessageAt = Date.now();
            if (event.data === 'pong') return;

            let message;
            try {
                message = JSON.parse(event.data);
            } catch (error) {
                console.error('[Crash] Bad WebSocket message:', error);
                return;
            }
            this.handleWebSocketMessage(message);
        };

        ws.onerror = (error) => console.error('[Crash] WebSocket error:', error);

        ws.onclose = () => {
            this._dropSocket();
            this._scheduleReconnect();
        };
    }

    _startHeartbeat() {
        this._stopHeartbeat();

        this.pingInterval = setInterval(() => {
            if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                this.ws.send('ping');
            }
        }, WS_PING_INTERVAL_MS);

        // Сторож: сервер мог забыть соединение, а сокет у клиента остаётся
        // открытым, и график замирает. Тишина дольше порога ведёт к переподключению.
        this.watchdogInterval = setInterval(() => {
            if (Date.now() - this.lastMessageAt > WS_SILENCE_TIMEOUT_MS) {
                this._dropSocket();
                this._scheduleReconnect();
            }
        }, WS_PING_INTERVAL_MS / 2);
    }

    _stopHeartbeat() {
        if (this.pingInterval) {
            clearInterval(this.pingInterval);
            this.pingInterval = null;
        }
        if (this.watchdogInterval) {
            clearInterval(this.watchdogInterval);
            this.watchdogInterval = null;
        }
    }

    /** Закрывает текущий сокет так, чтобы его события больше не приходили. */
    _dropSocket() {
        this._stopHeartbeat();
        this.wsConnected = false;

        const ws = this.ws;
        this.ws = null;
        if (!ws) return;

        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        if (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN) {
            ws.close();
        }
    }

    _scheduleReconnect() {
        if (!this.mounted || this.reconnectTimer) return;

        this._setConnectionNote('Нет связи, подключаемся');

        // Пауза растёт с каждой неудачей, а разброс не даёт всем клиентам
        // подключаться одновременно после перезапуска сервера.
        const delay = Math.min(WS_RECONNECT_MAX_MS, WS_RECONNECT_BASE_MS * 2 ** this.reconnectAttempts);
        this.reconnectAttempts += 1;
        this.reconnectTimer = setTimeout(() => this.connectWebSocket(), delay * (1 + Math.random() * 0.3));
    }

    /** «Повторить» на месте поля: не ждём конца нарастающей паузы. */
    _retryConnection() {
        if (!this.mounted) return;
        this.elements.fieldError?.classList.add('hidden');
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
        this._dropSocket();
        this.connectWebSocket();
        this.loadGameState();
    }

    async loadGameState() {
        if (this.initialStateReceived || !this.mounted) return;

        try {
            const response = await fetch(`${CRASH_API_URL}/api/crash/state`);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const state = await response.json();
            if (!state || typeof state.phase === 'undefined') throw new Error('Invalid state');
            if (!this.mounted) return;
            this.elements.fieldError?.classList.add('hidden');
            this.updateGameState(state);
            this.loadMyBets();
        } catch (error) {
            console.error('[Crash] HTTP state error:', error);
            if (this.mounted && !this.wsConnected && !this.initialStateReceived) {
                this.elements.fieldError?.classList.remove('hidden');
            }
        }
    }

    /**
     * Свои ставки текущего раунда и баланс. Трансляция не говорит, чья
     * ставка чья, поэтому после входа на экран и переподключения свои
     * ставки берутся здесь.
     */
    async loadMyBets() {
        if (!this.mounted) return;
        const balanceVersion = this._balanceVersion;

        try {
            const response = await fetch(`${CRASH_API_URL}/api/crash/my-bets`, {
                headers: { 'Authorization': `TelegramWebApp ${this.tg.initData}` }
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const result = await response.json();
            if (!this.mounted) return;

            if (balanceVersion === this._balanceVersion && result.balances) {
                this._balanceVersion += 1;
                this.app.setBalances(result.balances);
            }
            if (result.round_id === this.gameState.roundId) {
                this._mergeMyBets(result.bets || []);
            }
        } catch (error) {
            console.error('[Crash] My bets error:', error);
        }
    }

    _setBalance(value, currency) {
        if (typeof value !== 'number') return;
        this._balanceVersion += 1;
        this.app.updateBalance(value, currency);
    }

    _newRequestId() {
        if (window.crypto?.randomUUID) return window.crypto.randomUUID();
        // randomUUID есть не во всех WebView, getRandomValues есть везде
        const bytes = window.crypto.getRandomValues(new Uint8Array(16));
        return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    }

    /**
     * POST с одним повтором при сетевом сбое. Подходит только для запросов
     * с ключом идемпотентности: сервер узнаёт повтор и не выполнит
     * действие дважды.
     */
    async _postWithRetry(url, body) {
        const request = {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `TelegramWebApp ${this.tg.initData}`
            },
            body: JSON.stringify(body)
        };

        try {
            return await fetch(url, request);
        } catch (error) {
            console.error('[Crash] Request failed, retrying:', error);
            await new Promise(resolve => setTimeout(resolve, 500));
            return fetch(url, request);
        }
    }

    /** Защита только от тапа сразу после взлёта; автовывод и кадры сервера её не касаются. */
    _cashoutArmed() {
        return performance.now() >= this._cashoutGuardUntil;
    }

    handleMainButtonClick() {
        if (this.mainButtonMode === 'cashout') {
            if (!this._cashoutArmed()) return;
            const activeBet = this.userBets.find(b => b.status === 'active');
            if (activeBet) this.cashOut(activeBet.bet_id);
        } else {
            this.placeBet();
        }
    }

    async placeBet() {
        if (!this.mounted) return;
        const betAmount = this._betValue();
        // Валюта фиксируется на момент нажатия: смена во время запроса её не меняет
        const currency = this.app.currency;
        const info = this.app.currencyInfo(currency);

        if (this.elements.betBtn.disabled) return;

        if (!betAmount || betAmount < info.min_bet) {
            this._markAmountInvalid();
            this.app.showNotification(`Минимальная ставка: ${this.app.formatAmount(info.min_bet)} ${info.symbol}`, 'error');
            return;
        }

        if (info.max_bet && betAmount > info.max_bet) {
            this._markAmountInvalid();
            this.app.showNotification(`Максимальная ставка: ${this.app.formatAmount(info.max_bet)} ${info.symbol}`, 'error');
            return;
        }

        if (betAmount > this.app.balanceOf(currency)) {
            this._markAmountInvalid();
            this.app.showNotification(`Не хватает средств: на балансе ${this.app.formatAmount(this.app.balanceOf(currency))} ${info.symbol}`, 'error');
            return;
        }

        if (this.userBets.length >= this.maxBets) {
            this.app.showNotification(`Максимум ${this.maxBets} ставки за раунд`, 'error');
            return;
        }

        let autoCashoutAt = null;
        if (this.elements.autoCashoutEnabled.checked) {
            autoCashoutAt = parseFloat(this.elements.autoCashoutValue.value);
            if (!autoCashoutAt || autoCashoutAt <= 1) {
                this.app.showNotification(`Автовывод должен быть больше ${this.app.formatMultiplier(1)}`, 'error');
                return;
            }
        }

        this._placing = true;
        this.updateBetButtonState();

        // Ключ создаётся на каждое нажатие: повтор этого же запроса сервер
        // узнаёт и второй ставки не создаст.
        const body = { amount: betAmount, currency, request_id: this._newRequestId() };
        if (autoCashoutAt) body.auto_cashout_at = autoCashoutAt;

        try {
            const response = await this._postWithRetry(`${CRASH_API_URL}/api/crash/bet`, body);
            const result = await response.json();

            if (response.ok && result.success) {
                const betCurrency = result.currency || currency;
                if (!this.userBets.some(b => b.bet_id === result.bet_id)) {
                    this.userBets.push({
                        bet_id: result.bet_id,
                        currency: betCurrency,
                        amount: betAmount,
                        auto_cashout_at: autoCashoutAt,
                        status: 'active'
                    });
                }
                this._setBalance(result.new_balance, betCurrency);
                this._clearSettled();
                this._clearRefusal();
                this._acceptedUntil = performance.now() + ACCEPTED_HOLD_MS;
                this._wakeButtonAt(this._acceptedUntil);
                this.renderMyBets();
                this._refreshIdleTargets();
                this.vibrate('medium');
                this._announce(`Ставка принята: ${this.app.formatAmount(betAmount)}`);
            } else {
                this._refuseBet(this._refusalReason(result.detail, betAmount, info.symbol));
            }
        } catch (error) {
            console.error('[Crash] Bet error:', error);
            this._refuseBet({ key: 'Нет ответа', title: 'Нет ответа сервера', text: 'Ставка могла не пройти, проверьте баланс' });
        } finally {
            this._placing = false;
            this.updateBetButtonState();
        }
    }

    async cashOut(betId = null) {
        if (!this.mounted || this.gameState.phase !== 'playing') return;

        let bet;
        if (betId) {
            bet = this.userBets.find(b => b.bet_id === betId && b.status === 'active');
        } else {
            bet = this.userBets.find(b => b.status === 'active');
        }

        if (!bet) return;

        bet.status = 'processing';
        // Выигрыш придёт и в трансляции; флаг не даёт прибавить его к
        // балансу, если он обгонит ответ с новым балансом.
        bet.manualCashout = true;
        this.renderMyBets();
        this.updateBetButtonState();

        try {
            const response = await fetch(`${CRASH_API_URL}/api/crash/cashout`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `TelegramWebApp ${this.tg.initData}`
                },
                body: JSON.stringify({ bet_id: bet.bet_id })
            });

            const result = await response.json();

            if (response.ok && result.success) {
                this._setBalance(result.new_balance, result.currency || bet.currency);
                bet.status = 'won';
                bet.won_amount = result.won_amount;
                bet.cashout_multiplier = result.multiplier;
                this._celebrateWin(bet);
            } else if (CASHOUT_TOO_LATE.test(result.detail)) {
                // Сервер уже закрыл раунд: кнопка не оживает, итог скажет сообщение о конце раунда
                bet.tooLate = true;
                this._refreshResultNote();
            } else {
                this.app.showNotification(result.detail || 'Не удалось забрать', 'error');
                this._revertCashout(bet);
            }
        } catch (error) {
            console.error('[Crash] Cashout error:', error);
            this.app.showNotification('Нет ответа сервера, попробуйте ещё раз', 'error');
            this._revertCashout(bet);
        }
    }

    _revertCashout(bet) {
        // Трансляция могла уже принести выигрыш этой ставки
        if (bet.status !== 'processing') return;
        bet.status = 'active';
        bet.manualCashout = false;
        this.renderMyBets();
        this.updateBetButtonState();
    }

    // ===================================
    //  WebSocket Messages
    // ===================================

    handleWebSocketMessage(message) {
        if (!this.mounted || !message) return;

        switch (message.type) {
            case 'game_state':
                this.initialStateReceived = true;
                this.reconnectAttempts = 0;
                this.elements.fieldError?.classList.add('hidden');
                this._setConnectionNote('');
                this.updateGameState(message.data);
                this.loadMyBets();
                break;
            case 'phase_change': this.handlePhaseChange(message.data); break;
            case 'multiplier_update': this.updateMultiplier(message.data.multiplier); break;
            case 'bets_delta': this.handleBetsDelta(message.data); break;
            case 'round_end': this.handleRoundEnd(message.data); break;
        }
    }

    updateGameState(state) {
        if (!state || typeof state !== 'object' || !this.mounted) return;

        // После переподключения раунд мог смениться: ставки прошлого раунда
        // уже не забрать, а ставки текущего придут из loadMyBets.
        if (state.round_id !== this.gameState.roundId) {
            this._settleMissedRound(state.history);
            this._rollSettled();
            this.userBets = [];
            this._ownCashouts = [];
            this._syncMarks(false);
            this._otherCashouts = [];
            this._seenCashouts.clear();
        }

        this.gameState = { ...this.gameState, ...state };
        this.gameState.roundId = state.round_id;
        this.gameState.roundNumber = state.round_number;
        this._phaseKnown = true;

        if (state.bets) this.gameState.bets = state.bets;
        this._setRoundStats(state.players_count, state.total_bets);
        if (state.history) this.updateCrashHistory(state.history);

        if (state.phase === 'playing') {
            this.hideBettingTimer();
            this._stopNextRoundCountdown();
            this._collectOtherCashouts(this.gameState.bets);
            this.startCrashAnimation(state.multiplier);
            this.updatePhaseDisplay('playing');
        } else if (state.phase === 'crashed') {
            this.hideBettingTimer();
            this._collectOtherCashouts(this.gameState.bets);
            this._showFinishedRound(state.multiplier);
            this.updatePhaseDisplay('crashed');
        } else {
            this._stopNextRoundCountdown();
            // Отсчёт идёт, только если начало этого приёма клиент видел сам
            const timerAlive = state.phase === 'betting' && this.timerInterval && this._timerRoundId === state.round_id;
            if (!timerAlive) this.hideBettingTimer();
            this._enterIdle(false);
            if (!timerAlive) {
                this._showIdleFigure();
                this.updatePhaseDisplay(state.phase);
            }
        }

        this.renderMyBets();
        this.updateBetButtonState();
    }

    handlePhaseChange(data) {
        if (!this.mounted) return;

        this.gameState.phase = data.phase;
        this.gameState.roundId = data.round_id;
        this.gameState.roundNumber = data.round_number;
        this._setConnectionNote('');
        this.updatePhaseDisplay(data.phase);

        if (data.phase === 'betting') {
            this._rollSettled();
            this.userBets = [];
            this._clearRefusal();
            this._acceptedUntil = 0;
            this._stopNextRoundCountdown();
            this._enterIdle(true);
            this.startBettingTimer();
            this._rocket.armLaunch(performance.now() + BETTING_MS);

            this.gameState.bets = data.bets ?? [];
            this.gameState.multiplier = data.multiplier !== undefined ? data.multiplier : 1.00;

            this._setRoundStats(data.players_count ?? 0, data.total_bets ?? Object.fromEntries(CURRENCY_ORDER.map(code => [code, 0])));
            this.renderMyBets();
            this.updateBetButtonState();

        } else if (data.phase === 'playing') {
            this.hideBettingTimer();
            this._cashoutGuardUntil = performance.now() + CASHOUT_GUARD_MS;
            this.startCrashAnimation();
            this.renderMyBets();
            this.updateBetButtonState();
            this._announce('Раунд начался');

        } else if (data.phase === 'crashed') {
            // Точную точку краша принесёт round_end следующим сообщением
            this._enterCrash(Math.max(this.gameState.multiplier, this._shownMultiplier));
            this._crashedAt = performance.now();
            this._wakeButtonAt(this._crashedAt + SETTLING_NOTE_MS);
            this.renderMyBets();
            this.updateBetButtonState();

        } else if (data.phase === 'waiting') {
            if (!this._nextRoundTimer) this._startNextRoundCountdown(WAITING_MS);
            this._rocket.rearm();
            this.updateBetButtonState();
            this.renderMyBets();
        }
    }

    /** Кадр сервера: показ ведут часы, кадр только поправляет начало отсчёта. */
    updateMultiplier(multiplier) {
        this.gameState.multiplier = multiplier;

        const flight = this.flight;
        if (!flight) return;

        const now = performance.now();
        const tickTime = this._flightTime(multiplier);
        const drift = now - tickTime - flight.origin;

        // Кадр пришёл раньше ожидания: мы отстаём, подтягиваемся быстро.
        // Позже ожидания: скорее всего это дрожание сети, поэтому двигаемся медленно.
        if (Math.abs(drift) > CLOCK_RESYNC_MS) flight.origin += drift;
        else flight.origin += drift * (drift < 0 ? 0.5 : 0.05);

        flight.tickTime = Math.max(flight.tickTime, tickTime);
        flight.tickAt = now;
    }

    handleRoundEnd(data) {
        if (!this.mounted) return;

        this.gameState.phase = 'crashed';
        this.gameState.multiplier = data.crash_point;

        this._enterCrash(data.crash_point);
        this._startNextRoundCountdown(RESULT_PAUSE_MS + WAITING_MS);
        this._announce(`Краш на ${this.app.formatMultiplier(data.crash_point)}`);

        if (data.history) this.updateCrashHistory(data.history, RIBBON_SETTLE_MS);

        // Выигрыши раунда уже пришли в bets_delta, остальные ставки проиграли
        this.gameState.bets.forEach(bet => {
            if (bet.status !== 'won') bet.status = 'lost';
        });
        this._setRoundStats(data.players_count, data.total_bets);

        let hadLoss = false;
        this.userBets.forEach(bet => {
            if (bet.status === 'active' || bet.status === 'processing') {
                bet.status = 'lost';
                hadLoss = true;
            }
        });

        this._showSingleResult();
        this._refreshResultNote();
        this.renderMyBets();
        this.updateBetButtonState();
        this._syncMarks(hadLoss);

        if (hadLoss) {
            this.vibrate('heavy');
            this.userBets.forEach(bet => {
                if (bet.status === 'lost') this._flashKey(this._betKey(bet), 'is-flash-burnt');
            });
            this._flashField();
        }
    }

    /** Новые ставки и выигрыши раунда; свои ставки узнаются по bet_id. */
    handleBetsDelta(data) {
        if (!this.mounted || !data || data.round_id !== this.gameState.roundId) return;

        (data.bets || []).forEach(bet => {
            const index = this.gameState.bets.findIndex(b => b.bet_id === bet.bet_id);
            if (index === -1) this.gameState.bets.push(bet);
            else this.gameState.bets[index] = bet;

            const myBet = this.userBets.find(b => b.bet_id === bet.bet_id);
            if (myBet && bet.status === 'won') this._markOwnBetWon(myBet, bet, true);
        });

        this._collectOtherCashouts(data.bets);
        this._setRoundStats(data.players_count, data.total_bets);
    }

    /**
     * Отмечает свою ставку выигравшей. Выигрыш автовывода прибавляется
     * к балансу здесь: новый баланс сервер отдаёт только в ответе на
     * запрос самого игрока, а автовывод идёт без запроса.
     */
    _markOwnBetWon(bet, serverBet, addToBalance) {
        if (bet.status === 'won' && bet.notified) return;

        const isAuto = !bet.manualCashout;
        bet.status = 'won';
        bet.won_amount = serverBet.won_amount;
        bet.cashout_multiplier = serverBet.cashout_multiplier;

        if (addToBalance && isAuto && typeof serverBet.won_amount === 'number') {
            const currency = bet.currency || serverBet.currency;
            this._setBalance(this.app.balanceOf(currency) + serverBet.won_amount, currency);
        }
        this._celebrateWin(bet);
    }

    _celebrateWin(bet) {
        if (bet.notified) return;
        bet.notified = true;

        const multiplier = Number(bet.cashout_multiplier) || 0;
        this._paidAt = performance.now();
        this._addOwnCashout(multiplier);
        this._syncMarks(true);
        this._showSingleResult();
        this.renderMyBets();
        this.updateBetButtonState();
        this._flashKey(this._betKey(bet), 'is-flash-paid');
        this.vibrate('heavy');
        this._announce(`Выигрыш ${this.app.formatAmount(Number(bet.won_amount) || 0)} на ${this.app.formatMultiplier(multiplier)}`);

        if (multiplier >= BURST_MIN_MULTIPLIER) this._burstMarks(bet.currency);
    }

    /**
     * Раунд сменился, пока не было связи. Итог ставок задаёт его точка краша из истории, сервер считает
     * по тому же правилу: цель автовывода не выше неё достигнута, остальные ставки проиграли.
     * Выигрыш уже в балансе из ответа /my-bets, поэтому праздника и прибавки здесь нет.
     */
    _settleMissedRound(history) {
        const missed = (history || []).find(round => round.round_number === this.gameState.roundNumber);
        if (!missed) return;

        const point = Number(missed.crash_point);
        this.userBets.forEach(bet => {
            // «Забрать» без связи сервер уже отклонил: ставка осталась в раунде
            if (bet.status !== 'active' && !bet.tooLate) return;
            const target = Number(bet.auto_cashout_at);
            if (target && target <= point) {
                bet.status = 'won';
                bet.notified = true;
                bet.cashout_multiplier = target;
                bet.won_amount = Math.floor(bet.amount * target * 100 + 1e-6) / 100;
            } else {
                bet.status = 'lost';
            }
        });

        this.gameState.multiplier = point;
        this._showSingleResult();
    }

    /** Добавляет свои ставки из ответа /my-bets и обновляет уже известные. */
    _mergeMyBets(serverBets) {
        serverBets.forEach(serverBet => {
            const localBet = this.userBets.find(b => b.bet_id === serverBet.bet_id);
            if (!localBet) {
                this.userBets.push({
                    bet_id: serverBet.bet_id,
                    currency: serverBet.currency,
                    amount: serverBet.amount,
                    auto_cashout_at: serverBet.auto_cashout_at,
                    status: serverBet.status,
                    won_amount: serverBet.won_amount,
                    cashout_multiplier: serverBet.cashout_multiplier,
                    // Выигрыш до входа на экран уже есть в балансе из ответа
                    notified: serverBet.status === 'won',
                });
                if (serverBet.status === 'won') this._addOwnCashout(Number(serverBet.cashout_multiplier) || 0);
            } else if (serverBet.status === 'won') {
                this._markOwnBetWon(localBet, serverBet, false);
            } else if (serverBet.status === 'lost' && (localBet.status === 'active' || localBet.status === 'processing')) {
                // Падение прошло, пока не было связи
                localBet.status = 'lost';
            }
        });

        // Итог прошлого раунда уступает место ставкам этого, итог этого раунда остаётся
        if (this.userBets.length && !this.userBets.includes(this._settled?.bet)) this._clearSettled();
        this._syncMarks(false);
        this._showSingleResult();
        this.renderMyBets();
        this.updateBetButtonState();
    }

    // ===================================
    //  Поле: подпись и число
    // ===================================

    /**
     * Крупное число поля: множитель или секунды отсчёта, с отдельной единицей. Редкая смена фазы идёт одним движением:
     * старое число уходит вверх, новое поднимается на его место. Падение своё: число краснеет в тот же кадр.
     */
    _setNumber(text, unit, tone) {
        const { multiplierValue, multiplierUnit, multiplierDisplay } = this.elements;
        if (!multiplierValue) return;

        const first = this._lastNumber === null;
        const toneChanged = Boolean(tone) && tone !== this._lastTone;
        const unitChanged = unit !== this._lastUnit;
        const impact = toneChanged && tone === 'crash' && this._lastTone === 'live' && this._lastUnit === '×';
        const swap = !first && !impact && (toneChanged || unitChanged);

        if (swap) this._figureSwapOut();
        if (impact) this._figureFall(text);

        if (toneChanged) this._dropDigits();
        if (toneChanged || text !== this._lastNumber) {
            this._paintDigits(text, unit, swap || impact);
            this._lastNumber = text;
            // Сервер уточнил точку краша, пока эхо ещё падает
            if (this._fallEcho?.isConnected) this._fallEcho.textContent = text;
        }
        if (unitChanged) {
            this._lastUnit = unit;
            multiplierUnit.textContent = unit;
            multiplierDisplay.dataset.unit = unit === 'с' ? 's' : 'x';
        }
        if (toneChanged) {
            this._lastTone = tone;
            multiplierDisplay.dataset.tone = tone;
        }
        if (swap) {
            this._figureMove(multiplierDisplay, [
                { opacity: 0, transform: 'translateY(0.14em)' },
                { opacity: 1, transform: 'none' },
            ], FIGURE.SWAP_IN_MS);
        }
    }

    updateMultiplierDisplay(multiplier) {
        this._setNumber(this.app.formatMultiplier(multiplier, ''), '×', 'live');

        const hue = heroRgba(heroHue(multiplier));
        if (hue !== this._lastHue) {
            this._lastHue = hue;
            // На тех, кто цветом пользуется, а не на всей шапке: переменная на ней пересчитывает под шестьдесят элементов при каждом шаге цвета
            const { hudDot, multiplierUnit, hudNote } = this.elements;
            if (hudDot) {
                hudDot.style.setProperty('--crash-hue', hue);
                multiplierUnit.style.setProperty('--crash-hue', hue);
                hudNote.style.setProperty('--crash-hue', hue);
            }
        }

        // Показ может уйти чуть вперёд последнего кадра сервера: ступень и сравнение только по тому, что сервер уже подтвердил
        const reached = Math.min(multiplier, Number(this.gameState.multiplier) || 1);
        // Показ догнал время сервера рывком через несколько ступеней: ответ один, на старшую
        let step = null;
        while (FIGURE.STEPS[this._nextStep]?.at <= reached) step = FIGURE.STEPS[this._nextStep++];
        if (step) this._answerStep(step);
        const stage = this._comparisonStage(reached);
        if (stage !== this._noteStage) {
            this._noteStage = stage;
            this._renderCaption();
        }
    }

    updatePhaseDisplay(phase) {
        switch (phase) {
            case 'waiting':
                // Число упавшего раунда лежит на экране до нового приёма, подпись остаётся при нём
                if (this._scene === 'crash') this._setHudPhase('crash', 'Ракета упала');
                else this._setHudPhase('waiting', 'Скоро новый раунд');
                break;
            case 'betting':
                this._setHudPhase('betting', 'Приём ставок');
                break;
            case 'playing':
                this._setHudPhase('flight', 'В полёте');
                break;
            case 'crashed':
                this._setHudPhase('crash', 'Ракета упала');
                break;
        }
    }

    updateStatusText(text) {
        this._statusBase = text;
        this._renderStatus();
    }

    /** Предупреждение о связи важнее подписи фазы; пустая строка возвращает подпись. */
    _setConnectionNote(text) {
        if (this._connectionNote === text) return;
        this._connectionNote = text;
        this._renderStatus();
    }

    /**
     * Ячейки живут один цвет и один кегль. У элемента с разовыми движениями Chromium может оставить старое унаследованное значение:
     * без этого цифра отсчёта оставалась красной после падения.
     */
    _dropDigits() {
        this.elements.multiplierValue.textContent = '';
        this._digits.length = 0;
    }

    /** Знаки числа в своих ячейках: пишется только то, что изменилось. Колонки считаются с конца: новая встаёт слева. */
    _paintDigits(text, unit, still) {
        const box = this.elements.multiplierValue;
        const cells = this._digits;
        const chars = Array.from(text);
        const grown = chars.length - cells.length;
        const countdown = unit === 'с';
        const kept = grown ? cells.slice(Math.max(0, -grown)) : null;

        for (let i = 0; i < grown; i++) {
            const el = document.createElement('span');
            el.className = 'crash-digit';
            box.prepend(el);
            cells.unshift({ el, char: '' });
        }
        if (grown < 0) cells.splice(0, -grown).forEach(cell => cell.el.remove());

        // Секунды катятся все, из множителя только ведущая цифра: она меняется редко, остальные бегут быстрее глаза. Место читается до записи: после неё браузер раскладывал бы шапку заново
        const rolls = !still && !grown && !this._calm && !this._low;
        chars.forEach((char, index) => {
            const cell = cells[index];
            cell.left = rolls && cell.char && cell.char !== char && (countdown || index === 0) ? cell.el.offsetLeft : null;
        });
        chars.forEach((char, index) => {
            const cell = cells[index];
            if (cell.char === char) return;
            const previous = cell.char;
            cell.char = char;
            cell.el.textContent = char;
            if (cell.left !== null) this._rollDigit(cell.el, previous, countdown, cell.left);
        });

        if (grown) this.elements.multiplierDisplay.classList.toggle('is-wide', chars.length > 6);
        if (grown && !still && this._lastNumber !== null) this._glideColumns(kept, grown);
    }

    /** Разовое движение шапки: на слабых устройствах и без движения его нет, значение сразу на месте. */
    _figureMove(el, frames, duration, easing = FIGURE.EASE) {
        if (this._calm || this._low || !el.animate) return null;
        return el.animate(frames, { duration, easing });
    }

    /** Цифра меняется на месте: старая уходит, новая приходит с другой стороны. Отсчёт катится вниз, рост вверх. left: место цифры, прочитано до записи текста. */
    _rollDigit(el, previous, down, left) {
        if (this._calm || this._low || !el.animate) return;
        const ghost = document.createElement('span');
        ghost.className = 'crash-digit-ghost';
        ghost.setAttribute('aria-hidden', 'true');
        ghost.dataset.char = previous;
        ghost.style.left = `${left}px`;
        this.elements.multiplierDisplay.append(ghost);

        const travel = down ? '0.3em' : '-0.3em';
        const from = down ? '-0.3em' : '0.3em';
        this._figureMove(el, [
            { opacity: 0, transform: `translateY(${from})` },
            { opacity: 1, transform: 'none' },
        ], FIGURE.ROLL_MS);
        this._figureMove(ghost, [
            { opacity: 1, transform: 'none' },
            { opacity: 0, transform: `translateY(${travel})` },
        ], FIGURE.SWAP_OUT_MS).onfinish = () => ghost.remove();
    }

    /** Число набрало или потеряло колонку: остальные цифры и знак переезжают, а не прыгают. */
    _glideColumns(kept, grown) {
        if (this._calm || this._low) return;
        const column = this._digits[this._digits.length - 1].el.offsetWidth;
        const from = { transform: `translateX(${-grown * column}px)` };
        [...kept.map(cell => cell.el), this.elements.multiplierUnit].forEach(el => {
            this._figureMove(el, [from, { transform: 'none' }], FIGURE.GLIDE_MS);
        });
        this._digits.slice(0, Math.max(0, grown)).forEach(cell => {
            this._figureMove(cell.el, [{ opacity: 0 }, { opacity: 1 }], FIGURE.GLIDE_MS);
        });
    }

    /** Слой поверх цифры в том же месте: уходящее число или эхо. Живёт одно движение. */
    _figureGhost(text, unit, tone, frames, duration, easing) {
        if (this._calm || this._low || !this.elements.figure.animate) return null;
        const ghost = document.createElement('div');
        ghost.className = 'multiplier-display crash-figure-ghost';
        ghost.setAttribute('aria-hidden', 'true');
        ghost.dataset.tone = tone;
        ghost.dataset.unit = unit === 'с' ? 's' : 'x';
        const number = document.createElement('span');
        number.textContent = text;
        const sign = document.createElement('span');
        sign.className = 'multiplier-x';
        sign.textContent = unit;
        if (this._lastHue) sign.style.setProperty('--crash-hue', this._lastHue);
        ghost.append(number, sign);
        this.elements.figure.append(ghost);
        this._figureMove(ghost, frames, duration, easing).onfinish = () => ghost.remove();
        return number;
    }

    _figureSwapOut() {
        if (!this._lastNumber) return;
        this._figureGhost(this._lastNumber, this._lastUnit, this._lastTone, [
            { opacity: 1, transform: 'none' },
            { opacity: 0, transform: 'translateY(-0.14em)' },
        ], FIGURE.SWAP_OUT_MS);
    }

    /** Падение: красное эхо падает с ускорением вместе с ракетой, цифра проседает от удара и встаёт. */
    _figureFall(text) {
        this._fallEcho = this._figureGhost(text, '×', 'crash', [
            { opacity: 0.36, transform: 'none' },
            { opacity: 0, transform: 'translateY(0.42em)' },
        ], FIGURE.FALL_MS, FIGURE.FALL_EASE);
        this._figureMove(this.elements.multiplierDisplay, [
            { transform: 'none' },
            { transform: 'translateY(0.07em)', offset: 0.24 },
            { transform: 'none' },
        ], FIGURE.FALL_MS);
    }

    /** Ступень пройдена: цифра поднимается и оставляет за собой эхо самой ступени. Без цвета и без свечения. */
    _answerStep(step) {
        if (this.userBets.some(bet => bet.status === 'active')) this.vibrate(step.haptic);
        this._figureGhost(this.app.formatMultiplier(step.at, ''), '×', 'live', [
            { opacity: step.echo, transform: 'none' },
            { opacity: 0, transform: `translateY(-0.1em) scale(${step.spread})` },
        ], FIGURE.ECHO_MS);
        this._figureMove(this.elements.multiplierDisplay, [
            { transform: 'none' },
            { transform: `scale(${step.beat})`, offset: 0.22 },
            { transform: 'none' },
        ], FIGURE.ECHO_MS);
    }

    /** Поле меняет высоту от фазы, на низком цифра мельче: она вырастает и садится масштабом, а не прыжком кегля. */
    _fitHud(height) {
        const { field, figure } = this.elements;
        const short = height < FIGURE.SHORT_FIELD;
        if (short === field.classList.contains('is-short')) return;

        const before = figure.offsetHeight;
        field.classList.toggle('is-short', short);
        this._dropDigits();
        if (this._lastNumber) this._paintDigits(this._lastNumber, this._lastUnit, true);
        const after = figure.offsetHeight;
        if (before && after && before !== after) {
            this._figureMove(figure, [{ transform: `scale(${before / after})` }, { transform: 'none' }], FIGURE.GLIDE_MS);
        }
    }

    /** Пока ничего не летит и отсчёта нет: точка прошлого раунда, как на карточке на главной. Раундов ещё нет: тихий прочерк, ложного 1,00× нет. */
    _showIdleFigure() {
        const last = this._rounds[this._rounds.length - 1];
        if (last) this._setNumber(this.app.formatMultiplier(last, ''), '×', 'idle');
        else this._setNumber('–,––', '×', 'pending');
    }

    /** 0 ниже прошлого раунда, 1 выше него, 2 выше всех, что хранит сервер. */
    _comparisonStage(multiplier) {
        const prior = this._priorRounds;
        if (!prior?.length) return 0;
        if (prior.length > 1 && multiplier >= Math.max(...prior)) return 2;
        return multiplier >= prior[prior.length - 1] ? 1 : 0;
    }

    /** Подпись фазы и точка рядом с ней. Слова те же, что на карточке главной. */
    _setHudPhase(kind, text) {
        if (kind !== this._hudPhase) {
            this._hudPhase = kind;
            if (this.elements.hud) this.elements.hud.dataset.phase = kind;
        }
        this.updateStatusText(text);
        this._renderCaption();
    }

    /** Правое поле строки статуса и строка под числом: только то, что знает сервер. */
    _renderCaption() {
        const { hudMeta, hudNote } = this.elements;
        if (!hudMeta) return;

        const phase = this._hudPhase;
        const { roundNumber } = this.gameState;
        const round = Number.isFinite(roundNumber) ? `Раунд ${roundNumber}` : '';
        const tagline = GAMES_CONFIG.find(game => game.id === 'crash')?.description || '';
        const last = this._rounds[this._rounds.length - 1];
        const next = this._nextRoundLeft > 0 ? `Новый раунд через ${this._nextRoundLeft} с` : 'Новый раунд скоро';
        const delta = (words) => `${round}, <span class="crash-hud-delta">${words}</span>`;
        let meta = '';
        let note = '';

        if (phase === 'flight' || phase === 'crash') {
            meta = phase === 'flight' ? '' : next;
            // Фаза меняется на шаг раньше сцены: без этого строка мигнула бы на взлёте
            const prior = this._priorRounds ?? (phase === 'flight' ? this._rounds : null);
            if (prior?.length) {
                const stage = this._comparisonStage(this._shownMultiplier);
                if (stage === 2) note = delta('выше всех последних');
                else if (stage === 1) note = delta('выше прошлого');
                else note = `${round}, прошлый ${this.app.formatMultiplier(prior[prior.length - 1])}`;
            } else {
                note = round || tagline;
            }
        } else if (phase === 'betting' || phase === 'closing') {
            const counting = this._timerRoundId !== null && this._timerRoundId === this.gameState.roundId;
            // Отсчёта нет: точка прошлого раунда уже стоит крупно
            if (!last) note = round || tagline;
            else note = counting ? `${round}, прошлый ${this.app.formatMultiplier(last)}` : 'Прошлый раунд';
        } else if (phase === 'waiting') {
            // Слева уже сказано «Скоро новый раунд», справа только время, если оно известно
            meta = this._nextRoundLeft > 0 ? `через ${this._nextRoundLeft} с` : '';
            note = last ? 'Прошлый раунд' : tagline;
        }

        const metaChanged = meta !== this._lastMeta;
        this._setCaption(hudMeta, '_lastMeta', meta);
        if (metaChanged) this._fitStats();
        this._setCaption(hudNote, '_lastNote', note);
    }

    /** Подпись сменила смысл и проявляется мягко. Та же фраза с другим числом просто меняется. */
    _setCaption(el, key, text) {
        if (text === this[key]) return;
        const sameWords = this[key].replace(/\d+/g, '') === text.replace(/\d+/g, '');
        this[key] = text;
        el.innerHTML = text;
        if (sameWords || !text) return;
        // Подпись меняется дважды за смену фазы: две анимации сразу не идут на компоновщике, видна всё равно только последняя
        el.getAnimations().forEach(animation => animation.cancel());
        this._figureMove(el, [{ opacity: 0 }, { opacity: 1 }], FIGURE.CAPTION_MS);
    }

    _renderStatus() {
        const el = this.elements.statusText;
        if (!el) return;
        const warn = Boolean(this._connectionNote);
        const text = this._connectionNote || this._statusBase;
        if (text !== this._lastStatus) {
            this._lastStatus = text;
            el.textContent = text;
            // Падение в тот же кадр, что и число
            if (text && this._hudPhase !== 'crash') this._figureMove(el, [{ opacity: 0 }, { opacity: 1 }], FIGURE.CAPTION_MS);
            this._fitStats();
        }
        if (warn !== this._lastStatusWarn) {
            this._lastStatusWarn = warn;
            this.elements.hud?.classList.toggle('is-warn', warn);
        }
    }

    /** Статус важнее: не входит рядом целиком, сперва уходят суммы, потом и число игроков. */
    _fitStats() {
        const { stats, statusText } = this.elements;
        if (!stats || !statusText) return;
        const squeezed = () => statusText.scrollWidth - statusText.clientWidth > 1;
        stats.classList.remove('is-tight', 'is-off');
        if (!squeezed()) return;
        stats.classList.add('is-tight');
        if (squeezed()) stats.classList.add('is-off');
    }

    _announce(text) {
        if (this.elements.live) this.elements.live.textContent = text;
    }

    // ===================================
    //  Последние раунды
    // ===================================

    /** settleMs: данные обновляются сразу, а лента после падения ждёт, пока оно отыграет. */
    updateCrashHistory(history, settleMs = 0) {
        if (!this.elements.crashHistory) return;

        const rounds = history
            .map(round => Number(round?.crash_point))
            .filter(point => Number.isFinite(point) && point > 0)
            .slice(-RIBBON_SLOTS);

        const signature = rounds.join('|');
        if (signature === this._historySignature) return;
        this._historySignature = signature;
        this._rounds = rounds;

        clearTimeout(this._ribbonTimer);
        if (settleMs > 0 && !this._calm && !this._low) this._ribbonTimer = setTimeout(() => this._renderRibbon(), settleMs);
        else this._renderRibbon();
    }

    /** Лента общая с карточкой на главной, см. flightRibbonHtml. В данных порядок сервера: подпись «прошлый» и сравнения берут последний, переворачивается только показ. */
    _renderRibbon() {
        const box = this.elements.crashHistory;
        if (!box) return;

        const rounds = this._rounds;
        const shown = this._ribbonRounds;
        this._ribbonRounds = rounds;
        const slot = this._geo?.ribbon.slot ?? CRASH_FLIGHT.RIBBON_WIDE_SLOT;
        box.innerHTML = flightRibbonHtml(this.app, rounds, shown, slot, !this._calm && !this._low, 'Здесь появятся последние раунды');
    }

    /** Показатели в строке статуса: валюта без ставок место не занимает, до ответа сервера пусто. */
    _renderStats() {
        const el = this.elements.stats;
        if (!el || !this._statsKnown) return;

        const { players, totals } = this._roundStats;
        const money = (currency) => {
            const total = Math.floor(totals[currency]);
            return total > 0 ? `<span class="crash-stat">${this._shortAmount(total, 1e5)} ${this.app.currencyGlyph(currency)}</span>` : '';
        };
        const html = `<span class="crash-stat">${CRASH_ICON_PLAYERS}${this.app.formatAmount(players)}</span>${CURRENCY_ORDER.map(money).join('')}`;
        if (html === this._statsHtml) return;
        this._statsHtml = html;
        el.innerHTML = html;
        const sums = CURRENCY_ORDER.map(code => `${this.app.currencyInfo(code).title.toLowerCase()} ${this._shortAmount(Math.floor(totals[code] || 0))}`);
        el.setAttribute('aria-label', [`Игроки ${this.app.formatAmount(players)}`, ...sums].join(', '));
        this._fitStats();
    }

    // ===================================
    //  Полоса под полем: показатели, мои ставки, итог
    // ===================================

    /** Счётчики раунда считает сервер: в трансляции нет id игроков. */
    _setRoundStats(playersCount, totals) {
        if (typeof playersCount === 'number') {
            this._roundStats.players = playersCount;
            this._statsKnown = true;
        }
        if (totals) this._roundStats.totals = { ...this._roundStats.totals, ...totals };
        this._renderCaption();
        this._renderStats();
        this.renderMyBets();
    }

    _kpi(label, valueHtml, tone = '') {
        return `<div class="kpi"><div class="kpi-label">${label}</div><div class="kpi-value ${tone}">${valueHtml}</div></div>`;
    }

    _statsBar(columns) {
        return `<div class="stats-bar">${columns.join('<div class="kpi-sep"></div>')}</div>`;
    }

    /** Сумма для узкой колонки: длинная идёт короткой записью, тоже вниз. */
    _shortAmount(value, limit = 1e6) {
        const number = Number(value) || 0;
        return number < limit ? this.app.formatAmount(number) : this.app.formatCompact(number);
    }

    /** Колонка ставки. Пока под ней своя клавиша, итог на клавише, а здесь сама ставка; клавиши ушли, итог переходит сюда. */
    _betColumn(bet, overKey) {
        const glyph = this.app.currencyGlyph(bet.currency);
        const stake = `${this._shortAmount(bet.amount)} ${glyph}`;
        if (bet.status === 'won') {
            const label = `Вывод ${this.app.formatMultiplier(bet.cashout_multiplier)}`;
            return overKey ? this._kpi(label, stake) : this._kpi(label, `+${this._shortAmount(bet.won_amount)} ${glyph}`, 'is-win');
        }
        if (bet.status === 'lost') {
            return overKey ? this._kpi('Краш', stake) : this._kpi('Краш', `−${stake}`, 'is-loss');
        }
        const label = bet.status === 'processing'
            ? 'Забираем'
            : (bet.auto_cashout_at ? `Авто ${this.app.formatMultiplier(bet.auto_cashout_at)}` : 'Вручную');
        return this._kpi(label, stake);
    }

    /**
     * Что стоит над кнопкой. Форма только на приёме ставок: в остальное время сервер ставку не примет,
     * а графику она стоит всей своей высоты. Полоса только при своих ставках, итоге или отказе.
     */
    _syncConsole() {
        const { slate, betForm, gameConsole } = this.elements;
        if (!betForm) return;

        const showForm = !this._phaseKnown || this.gameState.phase === 'betting';
        const showSlate = this.userBets.length > 0 || Boolean(this._settled) || Boolean(this._refusal);
        if (betForm.classList.contains('hidden') !== showForm && slate.classList.contains('hidden') !== showSlate) return;

        if (!showForm && betForm.contains(document.activeElement)) document.activeElement.blur();
        this._flipField(() => {
            betForm.classList.toggle('hidden', !showForm);
            slate.classList.toggle('hidden', !showSlate);
            gameConsole.classList.toggle('is-bare', !showForm);
        });
    }

    /**
     * Поле меняет высоту вместе с панелью. Раскладка и график меняются сразу, а движение рисуют transform поля и фон панели.
     * Шапка и лента держат форму: на них обратный масштаб на том же отрезке.
     */
    _flipField(change) {
        const { field, hud, crashHistory, slate, betForm, gameConsole } = this.elements;
        const before = field.offsetHeight;
        const consoleBefore = gameConsole.offsetHeight;
        const formShown = !betForm.classList.contains('hidden');
        const slateTop = slate.classList.contains('hidden') ? null : slate.getBoundingClientRect().top;

        change();

        const after = field.offsetHeight;
        this.resizeCanvas();
        if (this._calm || this._low || !before || !after || before === after || !field.animate) return;

        const timing = { duration: CRASH_TWEEN_MS, easing: getComputedStyle(field).getPropertyValue('--ease').trim() || 'ease-out' };
        field.animate([{ transform: `scaleY(${before / after})` }, { transform: 'none' }], timing);
        const keepShape = [{ transform: `scaleY(${after / before})` }, { transform: 'none' }];
        hud.animate(keepShape, timing);
        crashHistory.animate(keepShape, timing);
        this._rocket.fieldFlipped(before, after, keepShape, timing);

        // Фон панели едет вместе с низом поля, а кнопка уже на своём месте
        const consoleAfter = gameConsole.offsetHeight;
        gameConsole.animate({ transform: [`scaleY(${consoleBefore / consoleAfter})`, 'none'] }, { ...timing, pseudoElement: '::before' });
        gameConsole.animate({ opacity: [0, 1] }, { ...timing, pseudoElement: '::after' });

        // Полоса едет вместе с верхом панели
        if (slateTop !== null && !slate.classList.contains('hidden')) {
            const shift = slateTop - slate.getBoundingClientRect().top;
            if (shift) slate.animate([{ transform: `translateY(${shift}px)` }, { transform: 'none' }], timing);
        }

        // Форма не пропадает рывком: гаснет и уходит вниз вместе с верхом панели
        if (formShown && betForm.classList.contains('hidden')) {
            betForm.classList.add('is-leaving');
            const leaving = betForm.animate([
                { transform: 'none', opacity: 1 },
                { opacity: 0, offset: 0.4 },
                { transform: `translateY(${consoleBefore - consoleAfter}px)`, opacity: 0 },
            ], timing);
            leaving.onfinish = leaving.oncancel = () => betForm.classList.remove('is-leaving');
        }
    }

    renderMyBets() {
        const slate = this.elements.slate;
        if (!slate) return;

        this._syncConsole();

        // Отказ в ставке лежит на месте показателей: глаза уже здесь, уведомление наверху можно пропустить
        if (this._refusal) {
            const { title, text } = this._refusal;
            const notice = `<div class="crash-notice" role="alert"><div class="crash-notice-title">${this.app._escapeHtml(title)}</div><div class="crash-notice-text">${this.app._renderNotificationText(text)}</div></div>`;
            if (notice !== this._slateHtml) {
                this._slateHtml = notice;
                slate.innerHTML = notice;
            }
            return;
        }

        // Итог одной ставки собирает app.renderResult, он лежит до новой ставки
        if (this._settled?.single) return;

        const bets = this.userBets.length ? this.userBets : (this._settled?.bets || []);

        // Показатели раунда живут на поле, полоса свёрнута
        if (bets.length === 0) {
            if (this._slateHtml !== '') {
                this._slateHtml = '';
                slate.innerHTML = '';
            }
            return;
        }

        let columns;
        if (bets.length === 1) {
            // Цель автовывода сразу говорит, сколько принесёт: та же сумма, что на кнопке в момент вывода
            const bet = bets[0];
            const glyph = this.app.currencyGlyph(bet.currency);
            const target = Number(bet.auto_cashout_at);
            columns = [
                this._kpi('Ставка', `${this._shortAmount(bet.amount)} ${glyph}`),
                target
                    ? this._kpi(`Автовывод ${this.app.formatMultiplier(target)}`, `${this._shortAmount(Math.floor(bet.amount * target * 100 + 1e-6) / 100)} ${glyph}`)
                    : this._kpi('Автовывод', 'Нет'),
            ];
        } else {
            const { phase } = this.gameState;
            const overKeys = bets === this.userBets && (phase === 'playing' || phase === 'crashed');
            columns = bets.map(bet => this._betColumn(bet, overKeys));
        }

        // Две и три ставки стоят над своими клавишами: та же сетка, что у ряда клавиш
        const html = bets.length > 1 ? `<div class="stats-bar crash-tickets">${columns.join('')}</div>` : this._statsBar(columns);
        if (html === this._slateHtml) return;
        this._slateHtml = html;
        slate.innerHTML = html;

        // Новая принятая ставка встаёт своей колонкой мягко, остальные на месте
        if (bets === this.userBets && bets.length > 1 && bets.length > this._ticketsShown) slate.querySelector('.kpi:last-child')?.classList.add('is-new');
        this._ticketsShown = bets.length;
    }

    /** Итог одной ставки: сумма, утка и подпись на месте показателей. Поле не двигается. */
    _showSingleResult() {
        const slate = this.elements.slate;
        if (!slate || this.userBets.length !== 1) return;

        const bet = this.userBets[0];
        if (bet.status !== 'won' && bet.status !== 'lost') return;
        // Ответ на «Забрать» может прийти уже после краша: тогда итог меняется на выигрыш
        if (this._settled?.bet === bet && this._settled.status === bet.status) return;

        this._clearRefusal();
        this._settled = { single: true, bet, status: bet.status, age: 0 };
        this._slateHtml = null;

        this.app.renderResult(slate, {
            win: bet.status === 'won',
            amount: bet.status === 'won' ? Number(bet.won_amount) || 0 : bet.amount,
            currency: bet.currency,
            note: this._resultNote(bet),
        });
    }

    /** Подпись итога. После падения она сравнивает точку вывода с точкой краша: стоило ли ждать. */
    _resultNote(bet) {
        const crashed = this.gameState.phase === 'crashed';
        const point = this.app.formatMultiplier(this.gameState.multiplier);
        if (bet.status === 'won') {
            const paid = this.app.formatMultiplier(bet.cashout_multiplier);
            if (crashed) return `Вывод на ${paid}, краш на ${point}`;
            return `${bet.manualCashout || !bet.auto_cashout_at ? 'Вывод' : 'Автовывод'} на ${paid}`;
        }
        return bet.tooLate ? `Не успели, краш на ${point}` : `Краш на ${point}`;
    }

    /** Итог уже лежит, поменялась только подпись: утка и сумма не перерисовываются. */
    _refreshResultNote() {
        const settled = this._settled;
        // Итог прошлого раунда не переписывается точкой краша нового, в котором ставки не было
        if (!settled?.single || settled.age > 0) return;
        const note = this.elements.slate?.querySelector('.result-sub');
        if (note) note.textContent = this._resultNote(settled.bet);
    }

    /** Что сказать об отказе. На границе приёма сервер отказывает до списания, остальное он объясняет сам. */
    _refusalReason(detail, amount, symbol) {
        const text = typeof detail === 'string' ? detail : '';
        if (BET_WINDOW_CLOSED.test(text)) {
            return { key: 'Не успели', title: 'Ставка не прошла', text: `Приём уже закрыт, ${this._shortAmount(amount)} ${symbol} не списаны` };
        }
        return { key: BET_TOO_LATE.test(text) ? 'Не успели' : 'Отказ', title: 'Ставка не прошла', text: text || 'Попробуйте ещё раз' };
    }

    /** Отказ: коротко на кнопке и причина в полосе, чтобы потом «Раунд идёт» не выглядело как принятая ставка. */
    _refuseBet(refusal) {
        this._clearSettled();
        this._clearRefusal();
        this._refusal = refusal;
        this._refusedUntil = performance.now() + REFUSED_HOLD_MS;
        this._wakeButtonAt(this._refusedUntil);
        if (this.userBets.length) {
            this._refusalTimer = setTimeout(() => {
                if (!this.mounted) return;
                this._clearRefusal();
                this.renderMyBets();
            }, REFUSAL_OVER_BETS_MS);
        }
        this.renderMyBets();
        this.vibrate('medium');
    }

    _clearRefusal() {
        clearTimeout(this._refusalTimer);
        if (!this._refusal) return;
        this._refusal = null;
        this._refusedUntil = 0;
        this._slateHtml = null;
    }

    /** На новом приёме итог прошлого раунда остаётся; раунд пропущен, и он уходит. */
    _rollSettled() {
        if (this.userBets.length >= 2) {
            this._settled = { bets: this.userBets, age: 1 };
            return;
        }
        if (!this._settled) return;
        this._settled.age += 1;
        if (this._settled.age >= 2) this._clearSettled();
    }

    _clearSettled() {
        if (!this._settled) return;
        if (this._settled.single && this.elements.slate) this.app.clearResult(this.elements.slate);
        this._settled = null;
        this._slateHtml = null;
    }

    // ===================================
    //  Кнопки в доке
    // ===================================

    /** Подпись основной кнопки в режиме ставки: живая сумма и знак выбранной валюты. Ставка уже есть: нажатие добавит ещё одну, кнопка говорит об этом. */
    _betLabel() {
        const value = this._betValue();
        const more = this.userBets.length > 0;
        const word = more ? 'Поставить ещё' : 'Поставить';
        if (!(value > 0)) return word;
        return `${word} ${this._shortAmount(value, more ? 1e7 : 1e9)} ${this.app.currencyGlyph(this.app.currency)}`;
    }

    /** mood: ответ сервера на кнопке, класс is-paid, is-burnt, is-refused или is-accepted. */
    _setMainButton(html, disabled, isCashout, isBusy = false, mood = '') {
        const { betBtn, betBtnText } = this.elements;
        betBtn.disabled = disabled;
        betBtn.classList.toggle('cashout-btn', isCashout);
        betBtn.classList.toggle('bet-btn', !isCashout);
        betBtn.classList.toggle('is-busy', isBusy);
        if (mood !== this._buttonMood) {
            if (this._buttonMood) betBtn.classList.remove(this._buttonMood);
            if (mood) betBtn.classList.add(mood);
            this._buttonMood = mood;
        }
        if (html !== this._mainButtonHtml) {
            this._mainButtonHtml = html;
            betBtnText.innerHTML = html;
            this._cashoutAmountEl = isCashout ? betBtnText.querySelector('.cashout-amount') : null;
        }
    }

    /** Подписи с ответом сервера считаются от времени, таймер только будит кнопку, когда срок вышел. */
    _wakeButtonAt(at) {
        setTimeout(() => {
            if (this.mounted) this.updateBetButtonState();
        }, Math.max(0, at - performance.now()));
    }

    /** Разовый отклик клавиши на ответ сервера: класс снимается, в покое ничего не остаётся. */
    _flashKey(key, name) {
        if (!key || this._calm || this._low) return;
        key.classList.remove('is-flash-paid', 'is-flash-burnt');
        key.classList.add(name);
        setTimeout(() => key.classList.remove(name), KEY_FLASH_MS);
    }

    /** Клавиша этой ставки: своя в ряду или основная, если ставка одна. */
    _betKey(bet) {
        return this._cells.get(bet.bet_id)?.el ?? (this.userBets.length === 1 ? this.elements.betBtn : null);
    }

    /** Короткая сумма для кнопки: с копейками, как живой счёт, длинная идёт короткой записью. */
    _keyAmount(value) {
        const number = Number(value) || 0;
        return number < 1e8 ? this.app.formatFixed(number) : this.app.formatCompact(number);
    }

    /** Основная кнопка при одной ставке в раунде. По статусу от сервера: ничего заранее. */
    _setBetButton(bet, isPlaying) {
        const glyph = this.app.currencyGlyph(bet.currency);

        if (bet.status === 'active') {
            const amount = this._keyAmount(bet.amount * this._shownMultiplier);
            const live = `Забрать <span class="cashout-amount">${amount}</span> ${glyph}`;
            if (isPlaying) {
                this.mainButtonMode = 'cashout';
                this._setMainButton(live, false, true);
            } else if (performance.now() - this._crashedAt < SETTLING_NOTE_MS) {
                // Раунд упал, сервер ещё считает: сумма замерла, итога ещё нет
                this._setMainButton(live, true, true, true);
            } else {
                this._setMainButton('Считаем итог', true, true, true);
            }
        } else if (bet.status === 'processing') {
            this._setMainButton('Забираем', true, true, true);
        } else if (bet.status === 'won') {
            this._setMainButton(`Забрано ${this._keyAmount(bet.won_amount)} ${glyph}`, true, true, false, 'is-paid');
        } else {
            this._setMainButton(`Сгорело ${this._shortAmount(bet.amount, 1e8)} ${glyph}`, true, true, false, 'is-burnt');
        }
    }

    updateBetButtonState() {
        const btn = this.elements.betBtn;
        if (!btn) return;

        const { phase } = this.gameState;
        const isPlaying = phase === 'playing';
        const isBetting = phase === 'betting';
        const inRound = isPlaying || phase === 'crashed';
        const bets = this.userBets;
        // Ставка идёт: плюс пополнения в шапке притихает, чтобы окно оплаты не закрыло «Забрать» посреди раунда. Экран уже другой: шапка не наша
        if (this.mounted) this.app.setRoundLive(bets.some(bet => bet.status === 'active' || bet.status === 'processing'));

        // Две и три ставки в раунде: у каждой своя клавиша до конца показа падения, основная уступает им место
        const showCells = inRound && bets.length > 1;
        btn.classList.toggle('hidden', showCells);
        this._renderCashoutCells(showCells);
        this.mainButtonMode = 'bet';
        if (showCells) return;

        if (inRound && bets.length === 1) {
            this._setBetButton(bets[0], isPlaying);
            return;
        }

        const now = performance.now();
        if (now < this._refusedUntil) {
            this._setMainButton(this._refusal?.key, true, false, false, 'is-refused');
        } else if (this._placing) {
            // Запрос в пути, даже если раунд уже начался: судьбу ставки решит ответ, а не подпись
            this._setMainButton('Ставим', true, false, true);
        } else if (isPlaying) {
            this._setMainButton('Раунд идёт', true, false);
        } else if (!isBetting) {
            this._setMainButton('Ждём новый раунд', true, false);
        } else if (now < this._acceptedUntil) {
            this._setMainButton(`${ACCEPTED_CHECK} Ставка принята`, true, false, true, 'is-accepted');
        } else if (bets.length >= this.maxBets) {
            this._setMainButton(`Лимит: ${this.maxBets} ставки`, true, false);
        } else if (this._bettingClosed) {
            this._setMainButton('Ставки закрыты', true, false);
        } else {
            // Кнопка выключена, пока сумма не проходит, как во всех играх: причина видна в самом поле
            this._syncAmountHint();
            this._setMainButton(this._betLabel(), Boolean(this._betProblem(this._betValue())) || !this._autoValid(), false);
        }
    }

    _cellAmount(value) {
        const number = Number(value) || 0;
        const limit = this.userBets.length >= 3 ? 1e6 : 1e8;
        return number < limit ? this.app.formatFixed(number) : this.app.formatCompact(number);
    }

    /** Что показывает клавиша ставки сейчас. value: null оставляет на месте последнюю сумму живого счёта. */
    _cellView(bet) {
        const glyph = this.app.currencyGlyph(bet.currency);
        if (bet.status === 'won') {
            return { mood: 'is-paid', label: `${this.app.formatMultiplier(bet.cashout_multiplier)} ${glyph}`, value: `+${this._cellAmount(bet.won_amount)}` };
        }
        if (bet.status === 'lost') {
            return { mood: 'is-burnt', label: `Сгорело ${glyph}`, value: `−${this._cellAmount(bet.amount)}` };
        }
        if (bet.status === 'processing') {
            return { mood: 'is-busy', label: `Забираем ${glyph}`, value: null };
        }
        if (this.gameState.phase === 'playing') {
            return { mood: '', label: `Забрать ${glyph}`, value: this._cellAmount(bet.amount * this._shownMultiplier), live: true };
        }
        const settling = performance.now() - this._crashedAt >= SETTLING_NOTE_MS;
        return { mood: 'is-busy', label: `${settling ? 'Считаем' : 'Забрать'} ${glyph}`, value: null };
    }

    /**
     * Клавиши двух и трёх ставок. У каждой ставки один элемент на весь раунд: автовывод соседней ставки
     * не пересобирает ряд, и палец, который в этот момент уже на стекле, попадёт по своей клавише.
     */
    _renderCashoutCells(show) {
        const box = this.elements.cashoutCells;
        if (!box) return;

        box.classList.toggle('hidden', !show);
        this._cellAmounts = [];
        if (!show) {
            if (this._cells.size) {
                box.replaceChildren();
                this._cells.clear();
            }
            return;
        }

        this.userBets.forEach(bet => {
            let cell = this._cells.get(bet.bet_id);
            if (!cell) {
                cell = this._makeCell(bet);
                this._cells.set(bet.bet_id, cell);
                box.appendChild(cell.el);
            }
            const view = this._cellView(bet);
            if (view.mood !== cell.mood) {
                if (cell.mood) cell.el.classList.remove(cell.mood);
                if (view.mood) cell.el.classList.add(view.mood);
                cell.mood = view.mood;
            }
            cell.el.disabled = !view.live;
            if (view.label !== cell.labelHtml) {
                cell.labelHtml = view.label;
                cell.label.innerHTML = view.label;
            }
            if (view.value !== null && view.value !== cell.value.textContent) cell.value.textContent = view.value;
            if (view.live) this._cellAmounts.push({ bet, amount: cell.value });
        });
    }

    _makeCell(bet) {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'btn-main cashout-btn crash-cell';
        el.dataset.cashoutBet = bet.bet_id;
        el.innerHTML = '<span class="crash-cell-label"></span><span class="crash-cell-value"></span>';
        return { el, label: el.firstElementChild, value: el.lastElementChild, labelHtml: null, mood: '' };
    }

    updateMainButtonCashoutAmount(multiplier) {
        if (this.mainButtonMode !== 'cashout' || !this._cashoutAmountEl) return;
        const activeBet = this.userBets.find(b => b.status === 'active');
        if (!activeBet) return;
        const text = this._keyAmount(activeBet.amount * multiplier);
        if (this._cashoutAmountEl.textContent !== text) this._cashoutAmountEl.textContent = text;
    }

    updateMyBetsCashoutAmounts(multiplier) {
        this._cellAmounts.forEach(({ bet, amount }) => {
            const text = this._cellAmount(bet.amount * multiplier);
            if (amount.textContent !== text) amount.textContent = text;
        });
    }

    // ===================================
    //  Отсчёты
    // ===================================

    /** Секунды и полоска времени: только там, где начало приёма клиент видел сам. */
    startBettingTimer() {
        this.hideBettingTimer();
        this.timerStartTime = performance.now();
        this.timerDuration = BETTING_MS;
        this._timerRoundId = this.gameState.roundId;

        const bar = this.elements.timebar;
        if (bar && !this._calm) {
            bar.style.animation = 'none';
            this.elements.time.classList.remove('hidden');
            // Сброс и запуск в разных кадрах, иначе анимация не начнётся заново. Сдвиг
            // учитывает опоздавший кадр, например в свёрнутом приложении
            requestAnimationFrame(() => {
                if (!this.mounted || !this.timerInterval) return;
                const elapsed = Math.round(performance.now() - this.timerStartTime);
                // Шаг равен точке экрана: плавнее глаз не увидит, а компоновщик рисует кадр только когда край сдвинулся, а не на каждом обновлении экрана
                const steps = Math.max(1, Math.round(this.elements.time.clientWidth * (window.devicePixelRatio || 1)));
                bar.style.animation = `crash-time ${BETTING_MS}ms steps(${steps}) ${-elapsed}ms both`;
            });
        }

        const tick = () => {
            if (!this.mounted) return;
            const remaining = Math.max(0, this.timerDuration - (performance.now() - this.timerStartTime));
            const seconds = String(Math.ceil(remaining / 1000));
            if (seconds !== this._lastNumber && remaining > 0 && remaining <= FIGURE.BEAT_FROM_MS) {
                this._figureMove(this.elements.multiplierDisplay, [{ transform: 'scale(1.04)' }, { transform: 'none' }], FIGURE.BEAT_MS);
            }
            this._setNumber(seconds, 'с', 'live');

            if (remaining <= BET_CLOSE_MS && !this._bettingClosed) {
                this._bettingClosed = true;
                this._setHudPhase('closing', 'Ставки закрыты');
                this.updateBetButtonState();
            }

            if (remaining > 0 && this.gameState.phase === 'betting') {
                const toSecond = remaining % 1000 || 1000;
                const toClose = remaining - BET_CLOSE_MS;
                const delay = toClose > 0 ? Math.min(toSecond, toClose) : toSecond;
                this.timerInterval = setTimeout(tick, delay);
            } else {
                this.timerInterval = null;
            }
        };

        this.timerInterval = setTimeout(tick, 0);
        this._setNumber(String(Math.ceil(BETTING_MS / 1000)), 'с', 'live');
        this._renderCaption();
    }

    hideBettingTimer() {
        this._bettingClosed = false;
        this._timerRoundId = null;
        if (this.timerInterval) {
            clearTimeout(this.timerInterval);
            this.timerInterval = null;
        }
        const bar = this.elements.timebar;
        if (bar) {
            this.elements.time.classList.add('hidden');
            bar.style.animation = 'none';
        }
    }

    /** Подпись до следующего раунда: отсчёт идёт от события, которое клиент видел сам. */
    _startNextRoundCountdown(duration) {
        this._stopNextRoundCountdown();
        this._nextRoundAt = performance.now() + duration;

        const tick = () => {
            if (!this.mounted) return;
            const remaining = this._nextRoundAt - performance.now();
            this._nextRoundLeft = remaining > 0 ? Math.ceil(remaining / 1000) : 0;
            this._renderCaption();
            if (remaining <= 0) {
                this._nextRoundTimer = null;
                return;
            }
            this._nextRoundTimer = setTimeout(tick, remaining % 1000 || 1000);
        };

        tick();
    }

    _stopNextRoundCountdown() {
        this._nextRoundLeft = 0;
        if (this._nextRoundTimer) {
            clearTimeout(this._nextRoundTimer);
            this._nextRoundTimer = null;
        }
    }

    // ===================================
    //  Показ полёта: часы
    // ===================================

    /** Время полёта в мс, на котором множитель достигает значения. */
    _flightTime(multiplier) {
        return multiplier > 1 ? (Math.log(multiplier) / GROWTH_RATE) * 1000 : 0;
    }

    /** Показываемое значение на этот кадр: от времени, но не дальше последнего кадра сервера с запасом. */
    _advanceFlight() {
        const flight = this.flight;
        const now = performance.now();
        const wanted = Math.min(now - flight.origin - DISPLAY_LAG_MS, flight.tickTime + TICK_JITTER_MS);
        const elapsed = now - flight.frameAt;
        flight.frameAt = now;

        if (wanted > flight.shownTime) {
            const gap = wanted - flight.shownTime;
            flight.shownTime = gap > CLOCK_RESYNC_MS
                ? wanted
                : Math.min(wanted, flight.shownTime + elapsed * CATCH_UP_SPEED);
        }

        this._shownMultiplier = Math.exp((GROWTH_RATE * flight.shownTime) / 1000);
        return this._shownMultiplier;
    }

    // ===================================
    //  Отрисовка: подготовка
    // ===================================

    _readTokens() {
        const css = getComputedStyle(document.documentElement);
        const read = (name) => css.getPropertyValue(name).trim();
        const rgb = (hex) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));
        const field = getComputedStyle(this.elements.field);
        this._tokens = {
            win: read('--win'),
            loss: read('--loss'),
            lossRgb: rgb(read('--loss')),
            grid: field.getPropertyValue('--crash-grid').trim(),
            base: field.getPropertyValue('--crash-base').trim(),
            text: read('--text'),
            text3: read('--text-3'),
            surface: read('--surface'),
            marks: Object.fromEntries(CURRENCY_ORDER.map(code => [code, read(`--${code}`)])),
            font: read('--font'),
            regular: read('--fw-regular'),
            medium: read('--fw-medium'),
            labelSize: read('--fs-xs'),
        };
    }

    _canvasDpr() {
        return Math.min(window.devicePixelRatio || 1, this._low ? GRAPH.MAX_DPR_LOW : GRAPH.MAX_DPR);
    }

    resizeCanvas(force = false) {
        if (!this.elements.canvas || !this.ctx) return;
        const { canvas, field } = this.elements;
        const width = field.clientWidth;
        const height = field.clientHeight;
        if (!width || !height) return;

        this._fitHud(height);

        const dpr = this._canvasDpr();
        const geo = this._geo;
        const { bottom, underHud } = GRAPH.PLOT;
        const hud = field.querySelector('.crash-hud');
        const top = Math.ceil(hud.offsetTop + hud.offsetHeight + Math.max(8, underHud));
        this.elements.marks.style.paddingTop = `${top}px`;
        if (!force && geo && geo.width === width && geo.height === height && geo.dpr === dpr && geo.plot.top === top) return;

        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const foot = parseFloat(getComputedStyle(field).getPropertyValue('--crash-foot')) || 0;
        const base = height - foot - bottom;
        const gridGap = Math.min(GRAPH.GRID_GAP_MAX, Math.max(GRAPH.GRID_GAP_MIN, Math.max(1, base - top) / GRAPH.GRID_LINES));
        const box = flightBox(width);
        this._geo = {
            width,
            height,
            dpr,
            plot: {
                right: width - GRAPH.PLOT.right,
                top,
                base,
                gridGap,
                labelY: base + GRAPH.TICK_LABEL_TOP + GRAPH.LABEL_HEIGHT / 2,
            },
            // Ракета стоит посреди поля, на низком поле ниже: иначе гребень закрывает ряд подписей. Геометрия общая с карточкой на главной, см. flightCourse
            course: flightCourse({ width, top, base, middle: height / 2, box, share: GRAPH.WAVE_HEIGHT, tags: GRAPH.WAVE_TAGS, still: this._calm || this._low }),
            ribbon: flightRibbonFrame(width),
        };
        this.ctx.imageSmoothingEnabled = true;
        this.ctx.imageSmoothingQuality = 'high';

        // От ширины слота зависит запись чисел
        this.elements.crashHistory.style.padding = `0 ${width - this._geo.ribbon.right}px 0 ${this._geo.ribbon.left}px`;
        if (geo?.width !== width && this._ribbonRounds) this._renderRibbon();
        this.elements.marks.style.paddingTop = `${top}px`;

        // Подписи под плотность: высота поля меняется на взлёте, текст там заново не набираем
        if (geo?.dpr !== dpr) this._clearSprites();
        this._rocket.resize();

        this._redrawStill();
    }

    _clearSprites() {
        this._sprites.clear();
        this._axisSprites.clear();
        this._flashSprites.clear();
        const sheet = this._sheet;
        if (sheet) {
            sheet.pen.clearRect(0, 0, GRAPH.SPRITE_SHEET, GRAPH.SPRITE_SHEET);
            sheet.x = 0;
            sheet.y = 0;
            sheet.row = 0;
        }
    }

    /** Подписи лежат на одном листе: с одной картинки кадр рисует их одним вызовом, а не десятком. Лист кончился: начинается заново. */
    _sheetSpot(width, height) {
        if (!this._sheet) {
            const canvas = document.createElement('canvas');
            canvas.width = GRAPH.SPRITE_SHEET;
            canvas.height = GRAPH.SPRITE_SHEET;
            this._sheet = { canvas, pen: canvas.getContext('2d'), x: 0, y: 0, row: 0 };
        }
        const sheet = this._sheet;
        if (sheet.x + width > GRAPH.SPRITE_SHEET) {
            sheet.x = 0;
            sheet.y += sheet.row + 1;
            sheet.row = 0;
        }
        if (sheet.y + height > GRAPH.SPRITE_SHEET) this._clearSprites();
        const spot = { x: sheet.x, y: sheet.y };
        sheet.x += width + 1;
        sheet.row = Math.max(sheet.row, height);
        return spot;
    }

    /** Переход на облегчённую отрисовку, когда телефон не тянет обычную. */
    _enterLowPower() {
        this._low = true;
        this._rocket.dropSticker();
        this.resizeCanvas(true);
    }

    /** Подпись готовой картинкой: текст на холсте каждый кадр дорог на слабых телефонах. */
    _sprite(text, color, weight) {
        const key = `${weight}|${color}|${text}`;
        let sprite = this._sprites.get(key);
        if (sprite) return sprite;

        if (this._sprites.size >= GRAPH.SPRITES_MAX) this._clearSprites();

        const { dpr } = this._geo;
        const font = `${weight} ${this._tokens.labelSize} ${this._tokens.font}`;
        if (!this._measurer) this._measurer = document.createElement('canvas').getContext('2d');
        const measurer = this._measurer;
        measurer.font = font;

        // Холст не знает tabular-nums: цифры расставляем сами, иначе колонка подписей пляшет
        const digit = measurer.measureText('0').width;
        const chars = [...text].map(char => {
            const inked = measurer.measureText(char).width;
            return { char, inked, advance: char >= '0' && char <= '9' ? digit : inked };
        });
        const width = Math.ceil(chars.reduce((sum, { advance }) => sum + advance, 0)) + 2;
        const height = GRAPH.LABEL_HEIGHT;

        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(width * dpr);
        canvas.height = Math.ceil(height * dpr);
        const pen = canvas.getContext('2d');
        pen.scale(dpr, dpr);
        pen.font = font;
        pen.fillStyle = color;
        pen.textBaseline = 'middle';
        let x = 1;
        chars.forEach(({ char, inked, advance }) => {
            pen.fillText(char, x + (advance - inked) / 2, height / 2);
            x += advance;
        });

        const spot = this._sheetSpot(canvas.width, canvas.height);
        this._sheet.pen.drawImage(canvas, spot.x, spot.y);
        sprite = { sx: spot.x, sy: spot.y, sw: canvas.width, sh: canvas.height, width, height };
        this._sprites.set(key, sprite);
        return sprite;
    }

    /** Подпись встаёт в целые точки холста: иначе на ходу текст мылится. */
    _drawSprite(sprite, right, centerY, alpha = 1) {
        const { ctx } = this;
        const { dpr } = this._geo;
        const x = Math.round((right - sprite.width) * dpr) / dpr;
        const y = Math.round((centerY - sprite.height / 2) * dpr) / dpr;
        ctx.globalAlpha = alpha;
        // Точка в точку: сглаживание не меняет ни одного пикселя, а с ним подписи не склеиваются в один вызов отрисовки
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(this._sheet.canvas, sprite.sx, sprite.sy, sprite.sw, sprite.sh, x, y, sprite.sw / dpr, sprite.sh / dpr);
        ctx.imageSmoothingEnabled = true;
        ctx.globalAlpha = 1;
    }

    // ===================================
    //  Отрисовка: шкала множителя
    // ===================================

    /** Путь ракеты до этого множителя в точках поля, см. flightCourseAt. */
    _courseAt(value) {
        return flightCourseAt(value, this._geo.course);
    }

    /** Точек в секунду мимо ракеты: с этой скоростью уезжает всё, что осталось в воздухе. */
    _courseSpeed(multiplier) {
        return flightCourseSpeed(multiplier, this._geo.course);
    }

    /** Смещение ракеты от середины волны в эту секунду раунда, вниз положительное. Волна своя у каждого раунда, см. FlightWave. */
    _waveAt(seconds) {
        const { wave } = this._geo.course;
        return wave && this._wave ? -wave * this._wave.heightAt(seconds) : 0;
    }

    /** Волна этого раунда. Зерно только номер: волна не знает ни точки краша, ни множителя. Стоит до следующего полёта: сцена падения рисуется по ней же, номер нового приёма к ней отношения не имеет. */
    _waveForRound() {
        const { roundNumber } = this.gameState;
        if (!this._wave || this._wave.round !== roundNumber) this._wave = new FlightWave(roundNumber);
    }

    /** Место уже пройденного на полосе за соплом: полоса это весь раунд во времени, начало у левого края, «сейчас» у сопла. Чужой вывод на 1,5× виден и на 50×, шкала к этому времени давно уехала. */
    _trailX(value, multiplier) {
        const { x } = this._geo.course;
        if (multiplier <= 1) return x;
        return GRAPH.TRAIL_EDGE + (x - GRAPH.TRAIL_EDGE) * clamp01(Math.log(Math.max(value, 1)) / Math.log(multiplier));
    }

    /** Подпись оси короче обычного множителя: 2×, 1,5×. */
    _axisText(value) {
        const text = this.app.formatAmount(value);
        return `${text.includes(',') ? text.replace(/0$/, '') : text}×`;
    }

    /** Подпись оси по значению: текст не собирается заново каждый кадр. */
    _axisSprite(value) {
        let sprite = this._axisSprites.get(value);
        if (!sprite) {
            sprite = this._sprite(this._axisText(value), this._tokens.text3, this._tokens.regular);
            this._axisSprites.set(value, sprite);
        }
        return sprite;
    }

    /** Та же подпись ярко, пока линия вспыхивает. */
    _flashSprite(value) {
        let sprite = this._flashSprites.get(value);
        if (!sprite) {
            sprite = this._sprite(this._axisText(value), this._tokens.text, this._tokens.regular);
            this._flashSprites.set(value, sprite);
        }
        return sprite;
    }

    /**
     * То, что иначе родится в полёте, собирается заранее, в паузах браузера: подписи шкалы и пятна следа.
     * Иначе первый раунд платит за них прямо на взлёте.
     */
    _warmDrawing() {
        if (this._calm || this._low) return;
        const work = [];
        for (let value = 1.25; value <= GRAPH.WARM_LABELS_TO; value += value < 4 ? 0.25 : value < 8 ? 0.5 : value < 12 ? 1 : value < 24 ? 2 : 4) {
            work.push(() => this._axisSprite(value));
            if (value <= GRAPH.WARM_FLASH_TO) work.push(() => this._flashSprite(value));
        }
        this._rocket.warmDots(work);

        const step = () => {
            if (!this.mounted || this._low || !this._geo) return;
            if (this.framesRunning()) {
                setTimeout(() => this.app._whenIdle(step), GRAPH.WARM_RETRY_MS);
                return;
            }
            work.splice(0, GRAPH.WARM_BATCH).forEach(item => item());
            if (work.length) this.app._whenIdle(step);
        };
        this.app._whenIdle(step);
    }

    /** Неподвижные ряды и база. */
    _drawRows(alpha) {
        const { ctx } = this;
        const { width, plot, course, dpr } = this._geo;
        ctx.globalAlpha = alpha;
        flightDrawRows(ctx, course, width, plot.top, plot.base, plot.gridGap, dpr, this._tokens);
        ctx.globalAlpha = 1;
    }

    /**
     * Шкала множителя едет мимо ракеты: это и есть движение полёта. Без движения шкала не едет, остаются ряды, цифра и полоса.
     * live: полёт идёт, подпись вспыхивает на проходе, состояния для этого нет.
     */
    _drawCourse(multiplier, alpha, minorShare = 1, live = false) {
        this._drawRows(alpha);
        if (this._calm) return;
        this._tickAlpha = alpha;
        this._tickFlashFrom = live ? multiplier : 0;
        flightEachTick(multiplier, this._geo.course, this._geo.width, minorShare, this._visitTick);
    }

    /** Линия шкалы с подписью. Линия тихая и одна на всю высоту, на проходе вспыхивает только подпись. */
    _courseTick(value, x, alpha, multiplier) {
        const { ctx } = this;
        const { plot, dpr } = this._geo;
        const column = Math.round(x * dpr) / dpr;

        ctx.globalAlpha = alpha;
        ctx.fillStyle = this._tokens.grid;
        ctx.fillRect(column, plot.top, 1, plot.base - plot.top);
        ctx.globalAlpha = 1;

        if (this._labelTaken(x)) return;
        const sprite = this._axisSprite(value);
        this._drawSprite(sprite, column + sprite.width / 2, plot.labelY, alpha);
        const flash = value <= multiplier ? 1 - Math.log(multiplier / value) / GROWTH_RATE / GRAPH.PASS_SECONDS : 0;
        if (flash > 0) this._drawSprite(this._flashSprite(value), column + sprite.width / 2, plot.labelY, alpha * flash);
    }

    /** Подпись шкалы уступает место подписи цели автовывода: наполовину скрытая цифра хуже любой. */
    _labelTaken(x) {
        return this._targets.some(target => Math.abs(target.labelX - x) < GRAPH.TICK_ROOM);
    }

    /** Цели автовывода у ставок, которые ещё летят. Линия живёт, пока сервер не подтвердил вывод, даже если ракета её уже прошла. */
    _collectTargets(multiplier) {
        this._targets.length = 0;
        this.userBets.forEach(bet => {
            if (bet.status === 'active' || bet.status === 'processing') this._addTarget(Number(bet.auto_cashout_at), bet.currency, multiplier);
        });
    }

    /** Цель стоит на шкале впереди и подъезжает к ракете. За правым краем поля она прижата к нему: игрок видит её с первой секунды. */
    _addTarget(value, currency, multiplier, draft = false) {
        if (!value || this._targets.some(target => target.value === value)) return;
        const { plot, course, dpr } = this._geo;
        const x = Math.round((course.nowX + this._courseAt(value) - this._courseAt(multiplier)) * dpr) / dpr;
        const ahead = x > plot.right;
        // За краем виден только ближайший уголок: остальные придут по очереди, две подписи в одном месте не прочесть
        if (ahead) {
            const pinned = this._targets.findIndex(target => target.ahead);
            if (pinned !== -1 && this._targets[pinned].value <= value) return;
            if (pinned !== -1) this._targets.splice(pinned, 1);
        }
        this._targets.push({
            value,
            ahead,
            draft,
            x,
            labelX: ahead ? plot.right - GRAPH.TICK_ROOM / 2 : x,
            near: clamp01(1 - (value - multiplier) / (value * GRAPH.TARGET_NEAR)),
            color: this._tokens.marks[currency] || this._tokens.marks[CURRENCY_ORDER[0]],
        });
    }

    /** Множитель цели и вывода: длинный идёт без дробной части. */
    _targetText(value) {
        if (value < 100) return this.app.formatMultiplier(value);
        return value < 1e4 ? `${this.app.formatAmount(Math.floor(value))}×` : `${this.app.formatCompact(value)}×`;
    }

    /** Цель автовывода как уровень фиксации прибыли: тихий пунктир цвета валюты поперёк шкалы и подпись в её полосе. Ракета подходит ближе, линия разгорается. */
    _drawTargets(alpha) {
        const { ctx } = this;
        const { plot } = this._geo;
        const placed = [];
        this._targets.forEach(({ value, x, ahead, draft, near, color }) => {
            const sprite = this._sprite(this._targetText(value), color, this._tokens.medium);
            const strength = draft ? alpha * GRAPH.TARGET_DRAFT : alpha;
            const right = ahead ? plot.right - GRAPH.TARGET_CHEVRON : Math.max(sprite.width, Math.min(plot.right, x + sprite.width / 2));
            if (!placed.some(at => Math.abs(at - right) < sprite.width)) {
                placed.push(right);
                this._drawSprite(sprite, right, plot.labelY, strength);
            }

            ctx.save();
            ctx.strokeStyle = color;
            ctx.beginPath();
            if (ahead) {
                // Цель за правым краем: уголок у подписи вместо линии
                ctx.globalAlpha = strength;
                ctx.lineWidth = 1.25;
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                ctx.moveTo(plot.right - 3, plot.labelY - 3);
                ctx.lineTo(plot.right, plot.labelY);
                ctx.lineTo(plot.right - 3, plot.labelY + 3);
            } else {
                ctx.globalAlpha = strength * (GRAPH.TARGET_ALPHA + (1 - GRAPH.TARGET_ALPHA) * near);
                ctx.lineWidth = 1;
                ctx.setLineDash(GRAPH.TARGET_DASH);
                ctx.moveTo(x + 0.5, plot.top);
                ctx.lineTo(x + 0.5, plot.base);
            }
            ctx.stroke();
            ctx.restore();
        });
    }

    /**
     * Сплошная полупрозрачная полоса за ракетой: от её пути вниз до пола и назад до левого края поля.
     * Цвет значит одно, как на карточке главной: как высоко ушёл раунд. redX: после падения отсюда и до конца она красная.
     */
    _drawTrail(multiplier, now, hue, light, redX = null) {
        const { climb, rising, stop } = this._rocket;
        const line = this._trailTop;
        line.length = 0;
        if (rising && !climb.length) return;

        const { ctx } = this;
        const { course, plot } = this._geo;
        const end = this._rocket.lineEnd(multiplier);
        // В полёте конец заходит под корпус, после падения обрывается там, где двигатель встал
        const endX = redX === null ? end.x + course.under : end.x;
        if (climb.length || course.wave) flightTraceTop(line, course, this._wave, this._flightTime(multiplier) / 1000, endX, end.y, climb, this._rocket._unsqueezed(1, now), rising || Boolean(stop));

        ctx.globalAlpha = Math.min(GRAPH.TRAIL_ALPHA_MAX, GRAPH.TRAIL_ALPHA * light);
        flightFillTop(ctx, line, 0, redX ?? endX, end.y, course, plot.base, hue);
        if (redX !== null) flightFillTop(ctx, line, redX, endX, end.y, course, plot.base, this._tokens.lossRgb);
        ctx.globalAlpha = 1;
    }

    /** Высота верхнего края полосы в этом месте. */
    _trailTopAt(x, flat) {
        const { _trailTop: line } = this;
        for (let i = 2; i < line.length; i += 2) {
            if (line[i] < x) continue;
            const run = line[i] - line[i - 2];
            return run > 0 ? line[i - 1] + ((line[i + 1] - line[i - 1]) * Math.max(0, x - line[i - 2])) / run : line[i + 1];
        }
        return line.length ? line[line.length - 1] : flat;
    }

    /** Чужие выводы: мелкие нейтральные точки по верхнему краю полосы, одним контуром на все. */
    _drawOtherCashouts(multiplier, flat) {
        if (!this._otherCashouts.length) return;
        const { ctx } = this;
        const tokens = this._tokens;

        const trace = (radius) => {
            ctx.beginPath();
            this._otherCashouts.forEach(value => {
                if (value > multiplier) return;
                const x = this._trailX(value, multiplier);
                const y = this._trailTopAt(x, flat);
                ctx.moveTo(x + radius, y);
                ctx.arc(x, y, radius, 0, FULL_TURN);
            });
        };

        trace(GRAPH.OTHER_DOT + GRAPH.DOT_RING / 2);
        ctx.fillStyle = tokens.surface;
        ctx.fill();
        trace(GRAPH.OTHER_DOT);
        ctx.globalAlpha = 0.7;
        ctx.fillStyle = tokens.text;
        ctx.fill();
        ctx.globalAlpha = 1;
    }

    /** Момент ответа сервера на вывод: кольцо расходится от ракеты и гаснет. Сам вывод стоит подписью, см. _syncMarks. */
    _drawOwnCashouts(now) {
        if (!this._markOrder.length || this._rocket.state !== 'fly') return;
        const { ctx } = this;
        const { box } = this._rocket;
        this._markOrder.forEach(mark => {
            const age = (now - mark.at) / MARK_RING_MS;
            if (mark.kind !== 'win' || age >= 1) return;
            const { x, y } = this._rocket.center();
            ctx.globalAlpha = (1 - age) * GRAPH.MARK_RING_ALPHA;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(x, y, box * ROCKET.CENTER + easeOut(age) * GRAPH.MARK_RING_GROW, 0, FULL_TURN);
            ctx.stroke();
            ctx.globalAlpha = 1;
        });
    }

    /**
     * Отметки своих ставок: вывод с множителем, потеря одной суммой на валюту. Стоят рядом под шапкой и до нового приёма не двигаются: раунд идёт дальше, а вывод остаётся на месте.
     * Считаются от статусов, потому поздний ответ на «Забрать» сам превращает потерю в вывод. Подпись это настоящий элемент: знак валюты и цифры чёткие на любой плотности.
     * fresh: момент ответа сервера, новая отметка появляется движением; вход на экран ставит её сразу.
     */
    _syncMarks(fresh) {
        const box = this.elements.marks;
        if (!box) return;

        // Вернулись на ожидание или приём: линии нет, подпись суммы не к чему привязать, итог лежит в полосе
        const wanted = new Map();
        if (this._scene !== 'idle') this.userBets.forEach(bet => {
            if (bet.status === 'won') {
                wanted.set(bet.bet_id, {
                    kind: 'win',
                    multiplier: Math.max(1, Number(bet.cashout_multiplier) || 1),
                    amount: Number(bet.won_amount) || 0,
                    currency: bet.currency,
                });
            } else if (bet.status === 'lost') {
                const key = `loss-${bet.currency}`;
                const entry = wanted.get(key);
                if (entry) entry.amount += Number(bet.amount) || 0;
                else wanted.set(key, { kind: 'loss', multiplier: Math.max(1, Number(this.gameState.multiplier) || 1), amount: Number(bet.amount) || 0, currency: bet.currency });
            }
        });

        this._ownMarks.forEach((mark, key) => {
            if (wanted.has(key)) return;
            mark.el.remove();
            this._ownMarks.delete(key);
        });

        const animated = fresh && !this._calm && !this._low;
        const now = performance.now();
        wanted.forEach((next, key) => {
            let mark = this._ownMarks.get(key);
            if (!mark) {
                const el = document.createElement('div');
                el.className = `crash-tag ${next.kind === 'win' ? 'is-win' : 'is-loss'}${animated ? ' is-fresh' : ''}`;
                el.innerHTML = '<div class="crash-tag-body"></div>';
                box.appendChild(el);
                mark = { ...next, el, at: animated ? now : -Infinity, shown: null };
                this._ownMarks.set(key, mark);
            }
            mark.multiplier = next.multiplier;
            mark.amount = next.amount;
            const amount = `${next.kind === 'win' ? '+' : '−'}${this._shortAmount(next.amount)} ${this.app.currencyGlyph(next.currency)}`;
            const text = next.kind === 'win' ? `<span class="crash-tag-at">${this._targetText(next.multiplier)}</span>${amount}` : amount;
            if (text !== mark.shown) {
                mark.shown = text;
                mark.el.firstElementChild.innerHTML = text;
            }
        });

        this._markOrder = [...this._ownMarks.values()].sort((a, b) => a.multiplier - b.multiplier);
        const burnt = this._markOrder.some(mark => mark.kind === 'loss');
        box.classList.toggle('is-burnt', burnt);
        // Ответ на «Забрать» пришёл после падения и потери больше нет: красный свет уходит сразу
        if (!burnt) box.classList.remove('is-burn-flash');
        if (animated) this._marksUntil = now + MARK_RING_MS;

        if (this._crash) {
            this._crash.dirty = true;
            this._requestFrames();
        }
    }

    /** Новый приём: подписи гаснут вместе с полосой. */
    _clearMarks(animated) {
        const box = this.elements.marks;
        if (!box) return;
        box.classList.remove('is-burnt');
        this._ownMarks.forEach(mark => {
            if (animated) {
                mark.el.classList.add('is-leaving');
                setTimeout(() => mark.el.remove(), SCENE_FADE_MS);
            } else {
                mark.el.remove();
            }
        });
        this._ownMarks.clear();
        this._markOrder = [];
    }

    /** Потеря ставки: красный свет снизу поля, один раз. Без ставки падение обходится без него. */
    _flashField() {
        const box = this.elements.marks;
        if (!box || this._calm || this._low) return;
        box.classList.add('is-burn-flash');
        setTimeout(() => box.classList.remove('is-burn-flash'), FIELD_FLASH_MS);
    }

    /** До какого множителя полоса не краснеет при падении: самая высокая подтверждённая точка вывода. */
    _paidUpTo(multiplier) {
        return this._ownCashouts.length ? Math.min(Math.max(...this._ownCashouts), multiplier) : 1;
    }

    /** Свет полосы при выводе: в момент ответа сервера вспыхивает и садится до обычного. */
    _paidLight(now) {
        const age = (now - this._paidAt) / PAID_LIGHT_MS;
        if (this._calm || this._low || age >= 1) return 1;
        return 1 + (PAID_LIGHT_PEAK - 1) * (1 - easeOut(clamp01(age)));
    }

    /**
     * Сцена полёта: шкала едет мимо ракеты, за соплом сплошная полоса волной. Красный только у падения.
     * crash: ход краша от 0 до 1 или null в полёте.
     */
    _drawCourseScene(multiplier, { crash = null, now = performance.now() } = {}) {
        const { width, height } = this._geo;
        this.ctx.clearRect(0, 0, width, height);

        const crashed = crash !== null;
        if (crashed) this._targets.length = 0;
        else this._collectTargets(multiplier);

        // Падение лежит на экране шесть секунд: полупрозрачные линии мелкого шага уходят со светом
        this._drawCourse(multiplier, 1, crashed ? 1 - crash : 1, !crashed);
        this._drawTargets(1);

        const { x: tipX, y: tipY } = this._rocket.lineEnd(multiplier);
        if (crashed) {
            // Красный бежит от ракеты назад. До точки вывода полоса остаётся цвета уровня раунда
            const paid = this._paidUpTo(multiplier);
            const paidX = paid > 1 ? this._trailX(paid, multiplier) : 0;
            const redX = tipX - (tipX - paidX) * this._rocket.redShare(now, this._crash.startedAt);
            this._drawTrail(multiplier, now, heroHue(multiplier, true), 1 - (1 - GRAPH.CRASH_LIGHT) * crash, redX);
        } else {
            // Полоса одна, в момент ответа сервера на вывод она вспыхивает
            const light = (1 + GRAPH.HEAT * clamp01(Math.log(multiplier) / Math.log(GRAPH.HEAT_FULL_AT))) * this._paidLight(now);
            this._drawTrail(multiplier, now, heroHue(multiplier), light);
        }

        this._drawOtherCashouts(multiplier, tipY);
        this._drawOwnCashouts(now);
        if (crashed) this._rocket.drawCrashPoint(now, this._crash.startedAt, tipX, tipY);

        this._rocket.frame(now, multiplier);
    }

    // ===================================
    //  Отрисовка: поле до взлёта
    // ===================================

    _drawIdle() {
        const { width, height } = this._geo;
        this.ctx.clearRect(0, 0, width, height);
        this._drawStart();
        this._rocket.frame(performance.now());
    }

    /**
     * Поле до взлёта: шкала и цели автовывода как в первом кадре полёта, на взлёте они просто трогаются с места.
     * Кроме принятых ставок цель из формы, тише: это ещё не ставка.
     */
    _drawStart(alpha = 1) {
        this._collectTargets(1);
        const { autoCashoutEnabled, autoCashoutValue } = this.elements;
        if (autoCashoutEnabled?.checked && this.gameState.phase === 'betting' && this.userBets.length < this.maxBets) {
            const value = parseFloat(autoCashoutValue.value);
            if (value > 1) this._addTarget(value, this.app.currency, 1, true);
        }
        this._drawCourse(1, alpha);
        this._drawTargets(alpha);
    }

    /** Форма или ставки поменяли цель: неподвижное поле рисуется заново, цикл кадров не нужен. */
    _refreshIdleTargets() {
        if (this._scene === 'idle' && !this._fade) this._redrawStill();
    }

    // ===================================
    //  Отрисовка: сцены и ракета
    // ===================================

    /** Кадр для неподвижной сцены: после смены размера, шрифта или истории. */
    _redrawStill() {
        if (!this._geo || !this.ctx) return;
        if (this._scene === 'crash' && this._crash) {
            this._drawCourseScene(this._crash.multiplier, { crash: 1 });
        } else if (this._scene === 'flight' && this.flight) {
            this._requestFrames();
        } else {
            this._drawIdle();
        }
    }

    /** Россыпь знаков валюты от ракеты, только внутри поля. */
    _burstMarks(currency) {
        const box = this.elements.particlesContainer;
        if (!box || !this._geo || this._calm || this._low) return;

        const { x, y } = this._rocket.center();
        const glyph = this.app.currencyGlyph(currency);

        let html = '';
        for (let i = 0; i < BURST_MARKS; i++) {
            const angle = (i / BURST_MARKS) * FULL_TURN + Math.random() * 0.3;
            const distance = 36 + Math.random() * 44;
            const dx = (Math.cos(angle) * distance).toFixed(1);
            const dy = (Math.sin(angle) * distance).toFixed(1);
            const delay = Math.round((i % 3) * BURST_STAGGER_MS);
            html += `<span class="crash-spark" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;--dx:${dx}px;--dy:${dy}px;animation-delay:${delay}ms">${glyph}</span>`;
        }
        box.insertAdjacentHTML('beforeend', html);
        const marks = [...box.children].slice(-BURST_MARKS);
        setTimeout(() => marks.forEach(mark => mark.remove()), BURST_CLEAR_MS);
    }

    _addOwnCashout(multiplier) {
        if (multiplier <= 1 || this._ownCashouts.includes(multiplier)) return;
        this._ownCashouts.push(multiplier);
        // Вывод подтвердился уже после краша: сцена перерисовывается с отметкой
        if (this._crash) {
            this._crash.dirty = true;
            this._requestFrames();
        }
    }

    /** Чужие выводы раунда для точек на линии; свои отмечаются отдельно. */
    _collectOtherCashouts(bets) {
        (bets || []).forEach(bet => {
            if (bet.status !== 'won' || !bet.cashout_multiplier || this._seenCashouts.has(bet.bet_id)) return;
            this._seenCashouts.add(bet.bet_id);
            if (this.userBets.some(own => own.bet_id === bet.bet_id)) return;
            this._otherCashouts.push(Number(bet.cashout_multiplier));
            if (this._otherCashouts.length > MAX_OTHER_CASHOUTS) this._otherCashouts.shift();
        });
    }

    // ===================================
    //  Смена сцен
    // ===================================

    /** Новый приём ставок: линия уходит, на поле остаётся старт. */
    _enterIdle(animated) {
        const previous = this._scene;
        this._scene = 'idle';
        this.flight = null;
        this._crash = null;
        this._shownMultiplier = 1;
        this._priorRounds = null;
        this._noteStage = 0;
        this._ownCashouts = [];
        this._otherCashouts = [];
        this._seenCashouts.clear();
        this._paidAt = -Infinity;
        this._clearMarks(animated && previous !== 'idle' && !this._calm && !this._low);
        this._rocket.park(animated && previous !== 'idle');

        if (!this._geo) return;

        if (animated && previous !== 'idle' && !this._calm && !this._low) {
            const snapshot = document.createElement('canvas');
            snapshot.width = this.elements.canvas.width;
            snapshot.height = this.elements.canvas.height;
            snapshot.getContext('2d').drawImage(this.elements.canvas, 0, 0);
            this._fade = { startedAt: performance.now(), snapshot };
            this._requestFrames();
        } else {
            this._fade = null;
            this._drawIdle();
        }
    }

    _enterCrash(multiplier) {
        const value = Math.max(1, Number(multiplier) || 1);
        const now = performance.now();
        if (this._scene === 'crash' && this._crash) {
            // Точка краша от сервера уточняет значение, показанное до неё
            const crash = this._crash;
            if (value !== crash.multiplier) {
                crash.shownFrom = this._crashValue(now);
                crash.refinedAt = now;
                crash.multiplier = value;
            }
            crash.dirty = true;
        } else {
            this._scene = 'crash';
            this.flight = null;
            this._fade = null;
            this._crash = { multiplier: value, shownFrom: value, refinedAt: -Infinity, startedAt: now, dirty: true };
            this._waveForRound();
            this._rocket.fall(now);
        }
        this._shownMultiplier = value;
        this._setNumber(this.app.formatMultiplier(value, ''), '×', 'crash');
        this._setHudPhase('crash', 'Ракета упала');
        this._requestFrames();
    }

    _crashValue(now) {
        const { multiplier, shownFrom, refinedAt } = this._crash;
        const share = this._calm ? 1 : easeOut(clamp01((now - refinedAt) / CRASH_REFINE_MS));
        return shownFrom + (multiplier - shownFrom) * share;
    }

    /** Вход на экран, когда раунд уже закончен: сцена падения сразу, без движения. */
    _showFinishedRound(multiplier) {
        const value = Math.max(1, Number(multiplier) || 1);
        this._scene = 'crash';
        this.flight = null;
        this._fade = null;
        this._crash = { multiplier: value, shownFrom: value, refinedAt: -Infinity, startedAt: -Infinity, dirty: true };
        this._waveForRound();
        this._rocket.vanish();
        this._shownMultiplier = value;
        this._priorRounds = null;
        this._setNumber(this.app.formatMultiplier(value, ''), '×', 'crash');
        this._requestFrames();
    }

    // ===================================
    //  Animation Loop
    // ===================================

    _requestFrames() {
        if (!this.animationFrameId && this.mounted) {
            this.animationFrameId = requestAnimationFrame(this._loop);
        }
    }

    /** Для того, что app готовит заранее: пока поле идёт по кадрам, длинная задача остановила бы холст. */
    framesRunning() {
        return this._needsFrames(performance.now());
    }

    _needsFrames(now) {
        if (this._scene === 'flight') return Boolean(this.flight);
        if (this._scene === 'crash' && this._crash) {
            const crash = this._crash;
            return crash.dirty || now - crash.startedAt < CRASH_TWEEN_MS || now - crash.refinedAt < CRASH_REFINE_MS || now < this._marksUntil || this._rocket.busy();
        }
        return Boolean(this._fade) || this._rocket.busy();
    }

    /** Кадров не больше нужного; в покое цикл стоит. */
    animationLoop(now) {
        this.animationFrameId = null;
        if (!this.mounted || !this._geo) return;

        this._watchRefresh(now);
        const interval = now - this._lastFrameAt;
        const minFrame = this._low ? FRAME_MIN_LOW_MS : CRASH_FRAMES.min;
        const drawn = interval >= minFrame;
        if (drawn) {
            this._lastFrameAt = now;
            this._watchFrameRate(interval, now);
            this._drawFrame(now);
        }

        if (!this._needsFrames(now)) return;
        const wait = drawn ? this._idleTicks(now, minFrame) : 0;
        if (wait > 0) this._frameTimer = setTimeout(this._wakeFrames, wait);
        else this._requestFrames();
    }

    /**
     * Сколько ждать до следующего запроса кадра. Такт, на котором кадр всё равно пропустим, стоит главному потоку почти как настоящий: стили, слои, передача компоновщику.
     * Запрос ждёт его таймером. Пока решается вопрос о частоте, нужны все такты. На слабом устройстве тоже: таймер там опаздывает, и пропущенный такт стоил бы половины кадров.
     */
    _idleTicks(now, minFrame) {
        if (this._low || !CRASH_FRAMES.fastClosed) return 0;
        const skipped = Math.ceil(minFrame / this._tickBest) - 1;
        if (skipped <= 0) return 0;
        return now + this._tickBest * (skipped + 0.1) - performance.now();
    }

    /** Такты экрана в полёте: есть ли запас рисовать на каждом. Обновление опоздало, значит прошлый кадр не влез в один такт. */
    _watchRefresh(now) {
        const tick = now - this._tickAt;
        this._tickAt = now;
        if (tick >= FRAME_TICK_MIN_MS && tick < this._tickBest) this._tickBest = tick;
        if (this._low || CRASH_FRAMES.fastClosed || this._scene !== 'flight' || tick > 100 || this._tickBest >= FRAME_MIN_MS || now < this._watchFrom) {
            this._steadySince = 0;
            this._ticksFrom = 0;
            return;
        }

        const late = tick > this._tickBest * FRAME_LATE_FACTOR;
        if (!this._ticksFrom) {
            this._ticksFrom = now;
            this._ticks = 0;
            this._lateTicks = 0;
        }
        this._ticks += 1;
        if (late) this._lateTicks += 1;
        if (now - this._ticksFrom >= FRAME_FAST_WINDOW_MS) {
            if (this._lateTicks > this._ticks * FRAME_FAST_LATE_SHARE) {
                CRASH_FRAMES.min = FRAME_MIN_MS;
                CRASH_FRAMES.fastClosed = true;
                return;
            }
            this._ticksFrom = 0;
        }

        if (CRASH_FRAMES.min !== FRAME_MIN_MS) return;
        if (late || !this._steadySince) {
            this._steadySince = now;
        } else if (now - this._steadySince > FRAME_FAST_AFTER_MS) {
            CRASH_FRAMES.min = FRAME_MIN_FAST_MS;
            this._ticksFrom = 0;
        }
    }

    /** Телефон не тянет: дальше без штриховки, реже и с меньшей плотностью холста. */
    _watchFrameRate(interval, now) {
        if (this._low || this._scene !== 'flight' || interval > 250) return;
        this._frameAverage += (interval - this._frameAverage) * 0.1;
        if (this._frameAverage <= SLOW_FRAME_MS) {
            this._slowSince = 0;
        } else if (!this._slowSince) {
            this._slowSince = now;
        } else if (now - this._slowSince > SLOW_FRAME_WINDOW_MS) {
            this._enterLowPower();
        }
    }

    _drawFrame(now) {
        if (this._scene === 'flight' && this.flight) {
            const multiplier = this._advanceFlight();
            this._drawCourseScene(multiplier, { now });
            this._updateLiveTexts(multiplier, now);
            this._watchTicks(now);
        } else if (this._scene === 'crash' && this._crash) {
            const crash = this._crash;
            crash.dirty = false;
            const progress = this._calm ? 1 : clamp01((now - crash.startedAt) / CRASH_TWEEN_MS);
            this._drawCourseScene(this._crashValue(now), { crash: progress, now });
        } else if (this._fade) {
            const { width, height } = this._geo;
            const progress = clamp01((now - this._fade.startedAt) / SCENE_FADE_MS);
            const { ctx } = this;
            ctx.clearRect(0, 0, width, height);
            ctx.globalAlpha = 1 - progress;
            ctx.drawImage(this._fade.snapshot, 0, 0, width, height);
            ctx.globalAlpha = 1;
            this._drawStart(progress);
            this._rocket.frame(now);
            if (progress >= 1) this._fade = null;
        } else if (this._rocket.busy()) {
            this._rocket.frame(now);
        }
    }

    /** Цифры меняются реже кадров: чаще их всё равно не прочесть, а текст дороже холста. */
    _updateLiveTexts(multiplier, now) {
        if (now - this._numberAt >= (this._low ? NUMBER_EVERY_LOW_MS : NUMBER_EVERY_MS)) {
            this._numberAt = now;
            this.updateMultiplierDisplay(multiplier);
        }
        if (now - this._amountsAt >= (this._low ? AMOUNT_EVERY_LOW_MS : AMOUNT_EVERY_MS)) {
            this._amountsAt = now;
            this.updateMainButtonCashoutAmount(multiplier);
            this.updateMyBetsCashoutAmounts(multiplier);
        }
    }

    /** Кадры сервера перестали приходить, а сокет ещё считается живым. */
    _watchTicks(now) {
        if (this._connectionNote && this.wsConnected === false) return;
        const silent = now - this.flight.tickAt > TICK_SILENCE_MS;
        this._setConnectionNote(silent ? 'Связь прерывается' : '');
    }

    startCrashAnimation(startMultiplier = 1.0) {
        if (!this.mounted) return;

        const now = performance.now();
        const serverTime = this._flightTime(startMultiplier);
        const previous = this._scene === 'flight' ? this.flight : null;
        const fresh = !previous && startMultiplier <= 1;

        this.gameState.multiplier = startMultiplier;
        this._scene = 'flight';
        this._crash = null;
        this._fade = null;
        this._frameAverage = 0;
        this._slowSince = 0;
        this._tickBest = Infinity;
        this._watchFrom = now + FRAME_WATCH_FROM_MS;
        this._steadySince = 0;
        this._ticksFrom = 0;
        this.flight = {
            origin: now - serverTime,
            tickTime: serverTime,
            tickAt: now,
            shownTime: Math.max(previous ? previous.shownTime : 0, serverTime - DISPLAY_LAG_MS),
            frameAt: now,
        };

        this._shownMultiplier = Math.exp((GROWTH_RATE * this.flight.shownTime) / 1000);
        // Ступени ниже входа в полёт уже пройдены. Сравнение с тем, что было до этого раунда: он сам попадёт в историю при финише
        if (!previous) {
            const ahead = FIGURE.STEPS.findIndex(step => step.at > startMultiplier);
            this._nextStep = ahead === -1 ? FIGURE.STEPS.length : ahead;
            this._priorRounds = this._rounds.slice();
            this._noteStage = this._comparisonStage(startMultiplier);
        }
        this.updateMultiplierDisplay(this._shownMultiplier);
        this._renderCaption();
        this._waveForRound();
        if (fresh) this._rocket.launch(now);
        else if (!previous) this._rocket.join(now);
        this._requestFrames();
    }

    stopCrashAnimation() {
        clearTimeout(this._frameTimer);
        this._frameTimer = null;
        if (this.animationFrameId) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
        }
    }

    // ===================================
    //  Форма новой ставки
    // ===================================

    toggleAutoCashout() {
        if (!this.elements.autoCashoutEnabled) return;
        const enabled = this.elements.autoCashoutEnabled.checked;
        this.elements.autoCashoutWrapper?.classList.toggle('active', enabled);
        this.elements.autoCashoutSection?.classList.toggle('is-on', enabled);
        this.elements.quickMultipliers?.classList.toggle('active', enabled);
        this._syncAutoChips();
    }

    setAutoCashout(value) {
        if (!this.elements.autoCashoutValue) return;
        this.elements.autoCashoutValue.value = value.toFixed(2);
        this.elements.autoCashoutEnabled.checked = true;
        this.toggleAutoCashout();
    }

    /** Выбранный чип суммы, подпись кнопки и причина отказа в поле. */
    _syncBetForm() {
        const { betAmountInput, quickBets, halfBtn, doubleBtn } = this.elements;
        if (!betAmountInput) return;
        const value = this._betValue();
        const info = this.app.currencyInfo();
        const most = Math.floor(this.app.userBalance);
        const filled = Number.isFinite(value) && value > 0;

        quickBets.querySelectorAll('.quick-bet-btn').forEach(chip => {
            chip.classList.toggle('active', parseFloat(chip.dataset.amount) === value);
        });

        // То, что сейчас не сработает, видно до нажатия
        halfBtn.disabled = most < info.min_bet || (filled && value <= info.min_bet);
        doubleBtn.disabled = most < info.min_bet || (filled && value >= most);

        this._syncAmountHint();
        this.updateBetButtonState();
    }

    /** Пустое поле не ошибка, игрок ещё печатает. */
    _syncAmountHint() {
        this.amount.setHint(this.amount.isEmpty() ? '' : this._betProblem(this._betValue()));
    }

    /** Что не так с суммой: разметка для подсказки или пусто, если всё верно. Те же правила проверяет placeBet и сервер. */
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

    _syncAutoChips() {
        const { autoCashoutValue, quickMultipliers } = this.elements;
        if (!autoCashoutValue) return;
        const value = parseFloat(autoCashoutValue.value);
        quickMultipliers.querySelectorAll('.quick-mult-btn').forEach(chip => {
            chip.classList.toggle('active', parseFloat(chip.dataset.mult) === value);
        });
        this.elements.autoCashoutWrapper?.classList.toggle('is-invalid', !this._autoValid());
        this._refreshIdleTargets();
        this.updateBetButtonState();
    }

    /** Цель автовывода выключена или проходит. То же правило проверяет placeBet и сервер: причина видна в самом поле, кнопка ждёт. */
    _autoValid() {
        const { autoCashoutEnabled, autoCashoutValue } = this.elements;
        return !autoCashoutEnabled?.checked || parseFloat(autoCashoutValue.value) > 1;
    }

    _markAmountInvalid() {
        this.amount.setHint(this._betProblem(this._betValue()));
    }

    // ===================================
    //  Utilities
    // ===================================

    _betValue() {
        return this.amount?.value();
    }

    setBet(amount) {
        if (this.elements.betAmountInput) {
            this.amount.set(amount);
            this._syncBetForm();
        }
    }

    setBetMax() {
        if (this.elements.betAmountInput) {
            this.amount.set(Math.floor(this.app.userBalance));
            this._syncBetForm();
        }
    }

    adjustBet(factor) {
        if (!this.elements.betAmountInput) return;
        const info = this.app.currencyInfo();
        const currentValue = this._betValue() || info.default_bet;
        const newValue = Math.max(info.min_bet, Math.floor(currentValue * factor));
        // Удвоение упирается в баланс, а не создаёт ошибку само
        this.amount.set(factor > 1 ? Math.min(newValue, Math.max(info.min_bet, Math.floor(this.app.userBalance))) : newValue);
        this._syncBetForm();
    }
}
