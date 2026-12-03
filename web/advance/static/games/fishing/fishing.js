// =============================================
//  FISHING GAME - Mountable Module
//  Рыбалка: летнее озеро сбоку. Игрок выбирает глубину и ставку, забрасывает, ждёт поклёвку, подсекает и тянет улов к берегу,
//  не давая леске порваться. Что клюнет, сервер решает в момент заброса, руками улов можно только упустить.
//  Воду, удилище, поклёвку и борьбу ведёт FishingScene из fishing-scene.js, здесь игра, панель под полем, таблица «Что ловится»
//  и разговор с сервером. Договор о запросах в шапке router.py, вызовы сцены в шапке fishing-scene.js.
//  Панель в игре сворачивается: форма ставки нужна только между забросами, её высота отдана воде. Поле при этом размера не меняет: форма
//  лежит поверх его низа и на забросе уезжает, см. _fit. Главная кнопка в игре
//  работает наравне с пальцем на воде: нажать, когда клюёт, и держать, чтобы тянуть, см. scene.hold.
// =============================================

const FISHING_API_URL = window.location.origin;

// Кнопка стоит на одном месте, а после итога под пальцем снова «Поставить»: быстрые нажатия не ставят деньги незаметно
const FISHING_REPLAY_GUARD_MS = 600;
// Сцена не сообщила, что улов показан: итог всё равно встаёт на панель, деньги уже посчитаны
const FISHING_REVEAL_TIMEOUT_MS = 8000;
// Запрос дольше этого считается обрывом: сам fetch ждёт минутами
const FISHING_REQUEST_TIMEOUT_MS = 12000;
// Столько без ответа на подсечку или итог, и кнопка говорит, что ждём сервер
const FISHING_SLOW_MS = 4000;
// Подсечка и итог при сбое не снимаются, а повторяются: сервер на повтор отвечает тем же и деньги второй раз не двигает, см. router.py.
// Одна попытка ждёт ответа не дольше TRY, паузы между попытками растут, все вместе укладываются в BUDGET. Дальше решает игрок: кнопка «Повторить»
const FISHING_TRY_MS = 6000;
const FISHING_PAUSES_MS = [600, 1200, 2000];
const FISHING_BUDGET_MS = 12000;
// Панель сворачивается за это время, как форма Краша
const FISHING_TWEEN_MS = 320;
// Шторка «Что ловится» уходит за это время, то же число в fishing.css
const FISHING_SHEET_OUT_MS = 200;
// Выбранная глубина переживает перезапуск мини-приложения
const FISHING_DEPTH_KEY = 'advance-iris.fishing-depth';
// Улов вытащен, а итог ещё не дошёл до сервера: исход и номер игры переживают закрытие мини-приложения, см. FishingGame.keepUnsent
const FISHING_UNSENT_KEY = 'advance-iris.fishing-unsent';
// Сегментов в ряду глубин до ответа сервера
const FISHING_DEPTHS_SKELETON = 3;
// От этой суммы показатель пишется коротко: колонки стоят в одном ряду и на 320 px
const FISHING_STAT_LIMIT = 1e6;
// Класс улова из ответа на подсечку, от 0 до 4: сила, с которой он тянет, 0 это хлам. Слово для игрока, то же стоит в таблице уловов,
// и ключ борьбы в сцене, см. FISHING_GRADES в fishing-scene.js. Слово класса 0 говорит только, как он тянет: что именно на крючке,
// называет итог. Неизвестный класс ведётся как самый слабый: борьба не должна оказаться тяжелее, чем заслужил улов
const FISHING_CLASS_WORDS = { 0: 'вялый', 1: 'лёгкий', 2: 'средний', 3: 'крупный', 4: 'трофей' };
const FISHING_CLASS_GRADES = { 0: 'junk', 1: 'small', 2: 'medium', 3: 'large', 4: 'trophy' };
const FISHING_GRADE_FALLBACK = 'junk';
// Картинки уловов для таблицы: один лист, квадратные плитки в ряд в порядке ids, id улова из правил сервера. Лист снят с моделей игры её же шейдером,
// devtools/bake-fishing-catches.mjs: после правки моделей или их красок он собирается заново. Улов, которого в листе нет, и лист, который не пришёл,
// оставляют на месте картинки заглушку того же размера
const FISHING_TABLE_ART = {
    src: '/static/assets/fishing/catches.webp',
    ids: ['boot', 'gudgeon', 'perch', 'crucian', 'bream', 'pike', 'catfish', 'duck'],
};
// Фазы, в которых главная кнопка это рука на снасти, а не ставка
const FISHING_HOLD_PHASES = ['waiting', 'hooking', 'fighting'];
// Палец, который тянул улов, отпущен: столько кнопка не принимает нажатие, click от этого отпускания приходит сразу за ним
const FISHING_RELEASE_GUARD_MS = 300;
// «Леска на пределе» держится на кнопке не меньше этого: натяжение, которое дрожит у края красной зоны, не мигает кнопкой
const FISHING_ALERT_MS = 450;
// «Рано» и «Не успели» под «Ждём поклёвку» живут столько, дальше вторая строка снова говорит, чего ждать
const FISHING_HINT_MS = 2600;

class FishingGame {
    /**
     * @param {AdvanceIrisApp} appInstance - ссылка на главное приложение
     */
    constructor(appInstance) {
        this.app = appInstance;
        this.tg = appInstance.tg;

        // Состояние
        this.config = null;           // правила с сервера: глубины и таблица улова каждой
        this.depthId = null;          // выбранная глубина
        this.gameId = null;
        this.currency = appInstance.currency;  // валюта идущей игры
        this.phase = 'loading';       // loading | unavailable | setup | waiting | hooking | fighting | landing | stalled
        this.betAmount = 0;           // ставка идущей игры
        this.round = null;            // глубина и класс улова идущей игры, всё с сервера
        this.outcome = null;          // итог прошлой игры, пока он на экране: { bet }
        this.pending = null;          // запрос, который так и не дошёл: его повторяет кнопка
        this.mounted = false;
        this.isProcessing = false;    // заброс в пути
        this.ignoreActionUntil = 0;   // палец ещё жмёт прошлое действие: кнопка под ним уже другая
        this.amount = null;           // поле суммы, общее для всех игр
        this.scene = null;            // озеро, fishing-scene.js
        this.settle = null;           // баланс из ответа на итог ждёт, пока сцена покажет улов

        // Служебное
        this._stateRequest = 0;       // ответ на устаревший запрос состояния не применяется
        this._roundToken = 0;         // обещания сцены от прошлой игры не трогают новую
        this._slowTimer = 0;
        this._alertAt = 0;            // когда кнопка сказала «Леска на пределе»
        this._calmTimer = 0;          // подпись борьбы вернётся после FISHING_ALERT_MS
        this._hintTimer = 0;          // подпись ожидания вернётся после FISHING_HINT_MS
        this._sheetDepth = null;
        this._sheetReturn = null;
        this._art = null;             // лист картинок уловов, см. _loadArt
        this._fold = null;            // идущее сворачивание формы: его анимации, см. _setFormShown
        this._layout = null;          // числа слоёной раскладки, см. _fit: { layered, fold, bare, rim, ease }
        this._oddsKey = null;         // что сейчас написано и подогнано в полосе показателей и в полосе игры: то же самое заново не пишется
        this._roundKey = null;
        this._liveKey = null;         // подпись хода на главной кнопке, см. _sayLive
        this._pressInRound = false;   // главная кнопка нажата ещё с игры и не отпущена: это ход, а не ставка
        this._watcher = null;
        this._onKey = event => this._handleKey(event);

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

        // Раскладка до первого кадра: сцена меряет уже готовое поле
        this._fit();
        if (window.ResizeObserver) {
            // Высота формы тоже меняет раскладку: на неё подняты полоса показателей и верх стекла, см. _fit
            this._watcher = new ResizeObserver(() => this._fit());
            this._watcher.observe(this.elements.screen);
            this._watcher.observe(this.elements.setupSection);
        }
        this._mountScene();

        // Обновляем UI
        this._applyCurrency(true);

        // Правила приходят с сервера, заодно восстанавливается незавершённая игра
        this._loadState();
    }

    unmount() {
        if (!this.mounted) return;
        this.mounted = false;

        this._watcher?.disconnect();
        this._watcher = null;
        this.amount?.destroy();
        clearTimeout(this._slowTimer);
        clearTimeout(this._calmTimer);
        clearTimeout(this._hintTimer);
        document.removeEventListener('keydown', this._onKey);

        // Улов ещё показывался, а деньги уже посчитаны: баланс верен и без сцены
        this.settle?.();
        this.settle = null;

        this._stage('destroy');
        this.scene = null;

        // Незавершённая игра остаётся на сервере и снова закрепит валюту при возврате
        this.app.unlockCurrency();
        this.elements = {};
    }

    /**
     * Для того, что app готовит заранее: пока идёт игра, длинная задача остановила бы воду под пальцем. Утки итога файлом (см. duckReelsAllowed
     * в app.js) длинных задач не дают: файл приходит и разбирается вне главного потока. Пока они не готовы, игра их не задерживает: первый заброс
     * делают через пару секунд после входа, и иначе итог собирал бы стикер Lottie прямо в момент показа улова, длинной задачей.
     */
    framesRunning() {
        if (this._ducksWanted()) return false;
        // settling: сцена ещё собирается кусками между кадрами, см. _chore в fishing-scene3d.js: длинная задача оболочки встала бы между ними
        return ['waiting', 'hooking', 'fighting', 'landing'].includes(this.phase) || Boolean(this.scene?.running) || Boolean(this.scene?.settling);
    }

    /** Утки итога идут файлом, их подготовка начата и ещё не кончена. */
    _ducksWanted() {
        if (typeof duckReelsAllowed !== 'function' || typeof RESULT_ANIMATIONS === 'undefined' || !duckReelsAllowed()) return false;
        const ducks = this.app?._resultDucks;
        return Boolean(ducks) && this.app._resultDucksStarted === true && RESULT_ANIMATIONS.some(src => !ducks.has(src));
    }

    // ===================================
    //  Валюта
    // ===================================

    /** Вызывает app при смене валюты: во время игры валюта закреплена, сюда попадаем между забросами. */
    onCurrencyChange() {
        this._applyCurrency(true);
    }

    /** Знак в поле суммы и быстрые суммы выбранной валюты; resetAmount ставит её сумму по умолчанию. */
    _applyCurrency(resetAmount) {
        if (!this.elements.quickBets) return;
        const info = this.app.currencyInfo();

        this.elements.inputCurrency.innerHTML = this.app.currencyGlyph(this.app.currency, 'input-glyph');
        this.elements.quickBets.innerHTML = [
            ...info.presets.map(Number).map(amount => `<button type="button" class="fishing-quick-bet-btn chip" data-amount="${amount}">${this.app.formatAmount(amount)}</button>`),
            '<button type="button" class="fishing-quick-bet-btn chip max-btn" data-amount="max">Макс</button>',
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
            <div class="game-screen fishing-screen">
                <div class="game-body">
                    <!-- Озеро занимает карточку поля целиком, до самой кромки: сцене нужна вся площадь -->
                    <section class="game-field game-field-fill fishing-field" id="fishing-field" data-phase="loading" aria-label="Озеро">
                        <div class="fishing-scene" id="fishing-scene"></div>
                        <div class="fishing-note state-block hidden" id="fishing-note" role="status">
                            <div class="state-title">Озеро не загрузилось</div>
                            <div class="state-text">Проверьте связь и нажмите «Повторить»</div>
                        </div>
                    </section>
                </div>

                <!-- Прибор под полем. Между забросами в нём форма ставки, в игре остаются полоса показателей и кнопка -->
                <div class="game-console">
                    <!-- Слоёная раскладка, см. _fit: штора закрывает низ озера под открытой формой и рисует нижнюю кромку видимой части поля,
                         за ней фон открытой панели -->
                    <div class="fishing-shade" aria-hidden="true">
                        <div class="fishing-shade-sheet" id="fishing-shade-sheet"><div class="fishing-shade-fill"></div><div class="fishing-shade-edge"></div></div>
                    </div>
                    <div class="fishing-tall" aria-hidden="true"></div>
                    <!-- Стекло панели на время сворачивания формы, см. _setFormShown: в покое его нет -->
                    <div class="fishing-fold" aria-hidden="true">
                        <div class="fishing-fold-glass" id="fishing-fold-glass"><div class="fishing-fold-glow" id="fishing-fold-glow"></div></div>
                    </div>
                    <!-- Три полосы на одном месте: что даёт выбранная глубина, идущая игра, итог. Высота общая, поэтому смена полосы ничего не двигает -->
                    <div class="fishing-board" id="fishing-board">
                        <div class="stats-bar fishing-odds" id="fishing-odds">
                            <div class="kpi fishing-kpi-hit">
                                <span class="kpi-label">С выплатой</span>
                                <span class="kpi-value" id="fishing-hit">–</span>
                            </div>
                            <div class="kpi-sep"></div>
                            <div class="kpi fishing-kpi-top">
                                <span class="kpi-label">Выигрыш до</span>
                                <span class="kpi-value"><span id="fishing-top">–</span><span id="fishing-top-currency"></span></span>
                            </div>
                            <!-- Таблица уловов по глубинам: числа из правил сервера -->
                            <button type="button" class="fishing-table-btn" id="fishing-table-btn" aria-haspopup="dialog" aria-label="Что ловится" disabled>
                                <span class="fishing-table-long">Что ловится</span><span class="fishing-table-short">Уловы</span>${ICON_CHEVRON}
                            </button>
                        </div>
                        <div class="stats-bar fishing-round is-off" id="fishing-round">
                            <div class="kpi fishing-kpi-bet">
                                <span class="kpi-label">Ставка</span>
                                <span class="kpi-value"><span id="fishing-round-bet">–</span><span id="fishing-round-currency"></span></span>
                            </div>
                            <div class="kpi-sep"></div>
                            <div class="kpi fishing-kpi-depth">
                                <span class="kpi-label">Глубина</span>
                                <span class="kpi-value" id="fishing-round-depth">–</span>
                            </div>
                            <div class="kpi-sep"></div>
                            <!-- До итога об улове не пишется ничего: тихий прочерк до подсечки, в борьбе пустое место под улов в пунктирной рамке со знаком вопроса,
                                 .fishing-hook в fishing.css. Силу улова игрок чувствует по леске, владелец: «интересно же самому вытянуть» -->
                            <div class="kpi fishing-kpi-class">
                                <span class="kpi-label">Улов</span>
                                <span class="kpi-value"><span class="fishing-hook" id="fishing-round-class">–</span></span>
                            </div>
                        </div>
                        <div class="fishing-result-slot" id="fishing-result-slot"></div>
                    </div>

                    <!-- Настройка игры. В раунде её нет: ставка и глубина уже у сервера. Ряды лежат во внутренней обёртке: на забросе она уезжает вниз,
                         а сама форма стоит и режет её по своему нижнему краю, см. _setFormShown -->
                    <div class="fishing-setup panel" id="fishing-setup">
                        <div class="fishing-setup-rows" id="fishing-setup-rows">
                            <div class="form-head">
                                <span class="form-title">Новая игра</span>
                                ${this.app.renderCurrencySwitch()}
                            </div>

                            <!-- Глубина: на мели клюёт часто и мелко, на глубине редко и крупно. Кнопки приходят с правилами -->
                            <div class="fishing-depths chips" id="fishing-depths" role="radiogroup" aria-label="Глубина">
                                ${'<span class="chip" aria-hidden="true"></span>'.repeat(FISHING_DEPTHS_SKELETON)}
                            </div>

                            ${this.app.renderAmountRow('fishing')}
                            <!-- Быстрые суммы свои у каждой валюты, их рисует _applyCurrency. На невысоком экране ряд уступает место полю -->
                            <div class="fishing-quick-bets chips" id="fishing-quick-bets"></div>
                        </div>
                    </div>

                    <div class="game-dock">
                        <button type="button" class="btn-main" id="fishing-action-btn" disabled>
                            <span class="btn-text" id="fishing-btn-text">Загружаем…</span>
                        </button>
                    </div>
                </div>

                <div class="fishing-sr" id="fishing-sr" role="status"></div>
            </div>

            <!-- «Что ловится»: шторка поверх экрана игры, встаёт на место панели и растёт вверх -->
            <div class="fishing-sheet-layer hidden" id="fishing-sheet-layer">
                <div class="fishing-sheet-scrim" data-sheet-close></div>
                <div class="fishing-sheet" id="fishing-sheet" role="dialog" aria-modal="true" aria-labelledby="fishing-sheet-title" tabindex="-1">
                    <div class="fishing-sheet-head">
                        <span class="form-title" id="fishing-sheet-title">Что ловится</span>
                        <button type="button" class="fishing-sheet-close" data-sheet-close aria-label="Закрыть">
                            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>
                        </button>
                    </div>
                    <div class="fishing-sheet-tabs chips" id="fishing-sheet-tabs" role="tablist" aria-label="Глубина"></div>
                    <div class="fishing-sheet-lead" id="fishing-sheet-lead"></div>
                    <div class="fishing-sheet-cols" aria-hidden="true"><span>Улов</span><span>Шанс</span><span>Множитель</span></div>
                    <div class="fishing-sheet-list" id="fishing-sheet-list" role="tabpanel"></div>
                    <!-- Неразрывные пробелы держат вывод правила вместе: на узком экране строка ломается после двоеточия, а не перед последним словом -->
                    <ul class="fishing-sheet-rules">
                        <li>Что клюнет, решается в&nbsp;момент&nbsp;заброса</li>
                        <li>Леска порвалась или улов ушёл: ставка&nbsp;проиграна</li>
                        <li>Вышли во время борьбы: улов&nbsp;сорвётся</li>
                    </ul>
                </div>
            </div>
        `;
    }

    _cacheElements(container) {
        this.elements = {
            screen: container.querySelector('.game-screen'),
            field: container.querySelector('#fishing-field'),
            scene: container.querySelector('#fishing-scene'),
            note: container.querySelector('#fishing-note'),
            gameConsole: container.querySelector('.game-console'),
            shadeSheet: container.querySelector('#fishing-shade-sheet'),
            foldGlass: container.querySelector('#fishing-fold-glass'),
            foldGlow: container.querySelector('#fishing-fold-glow'),
            board: container.querySelector('#fishing-board'),
            odds: container.querySelector('#fishing-odds'),
            hit: container.querySelector('#fishing-hit'),
            top: container.querySelector('#fishing-top'),
            topCurrency: container.querySelector('#fishing-top-currency'),
            tableBtn: container.querySelector('#fishing-table-btn'),
            roundBar: container.querySelector('#fishing-round'),
            roundBet: container.querySelector('#fishing-round-bet'),
            roundCurrency: container.querySelector('#fishing-round-currency'),
            roundDepth: container.querySelector('#fishing-round-depth'),
            roundClass: container.querySelector('#fishing-round-class'),
            resultSlot: container.querySelector('#fishing-result-slot'),
            setupSection: container.querySelector('#fishing-setup'),
            setupRows: container.querySelector('#fishing-setup-rows'),
            depths: container.querySelector('#fishing-depths'),
            amountRow: container.querySelector('#fishing-amount-row'),
            betInput: container.querySelector('#fishing-bet-amount'),
            inputCurrency: container.querySelector('#fishing-input-currency'),
            btnHalf: container.querySelector('#fishing-btn-half'),
            btnDouble: container.querySelector('#fishing-btn-double'),
            quickBets: container.querySelector('#fishing-quick-bets'),
            actionBtn: container.querySelector('#fishing-action-btn'),
            btnText: container.querySelector('#fishing-btn-text'),
            announcer: container.querySelector('#fishing-sr'),
            sheetLayer: container.querySelector('#fishing-sheet-layer'),
            sheet: container.querySelector('#fishing-sheet'),
            sheetTabs: container.querySelector('#fishing-sheet-tabs'),
            sheetLead: container.querySelector('#fishing-sheet-lead'),
            sheetList: container.querySelector('#fishing-sheet-list'),
        };
    }

    _bindEvents() {
        const { actionBtn, gameConsole, depths, btnHalf, btnDouble, amountRow, quickBets, tableBtn, sheetLayer, sheetTabs } = this.elements;

        actionBtn.addEventListener('click', e => this._handleActionClick(e));

        // В игре кнопка это вторая рука на снасти: нажать, когда клюёт, держать, чтобы тянуть. Сцена принимает её наравне с пальцем на воде.
        // Нажатие, начатое в игре, ставкой не станет, даже если палец отпустили уже над «Поставить»: его отпускание закрывает кнопку
        // на мгновение, в которое браузер присылает click. Пока ход за сервером, кнопка выключена классом, а не атрибутом, см. _sayBusy:
        // выключенная атрибутом не узнала бы, что палец отпустили
        const press = (event) => {
            this._pressInRound = FISHING_HOLD_PHASES.includes(this.phase);
            if (!this._pressInRound) return;
            try {
                if (event.pointerId !== undefined) actionBtn.setPointerCapture(event.pointerId);
            } catch (error) {
                // Указатель уже отпущен: отпускание придёт обычным путём
            }
            this._stage('hold', true);
        };
        const release = () => {
            this._stage('hold', false);
            if (!this._pressInRound) return;
            this._pressInRound = false;
            this.ignoreActionUntil = Math.max(this.ignoreActionUntil, performance.now() + FISHING_RELEASE_GUARD_MS);
        };
        actionBtn.addEventListener('pointerdown', (e) => {
            if (e.pointerType !== 'mouse' || e.button === 0) press(e);
        });
        ['pointerup', 'pointercancel', 'lostpointercapture', 'blur'].forEach(type => actionBtn.addEventListener(type, release));
        actionBtn.addEventListener('keydown', (e) => {
            if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) press(e);
        });
        actionBtn.addEventListener('keyup', (e) => {
            if (e.key === ' ' || e.key === 'Enter') release();
        });
        // Долгое нажатие в игре это ход, а не меню
        actionBtn.addEventListener('contextmenu', (e) => {
            if (FISHING_HOLD_PHASES.includes(this.phase)) e.preventDefault();
        });

        // Все кнопки панели отзываются одинаково, главная сразу под пальцем и сильнее. В игре отклик на нажатие даёт сцена
        gameConsole.addEventListener('click', (e) => {
            if (e.target.closest('.stepper, .chip, .fishing-table-btn')) this.app._hapticSelection();
        });
        gameConsole.addEventListener('pointerdown', (e) => {
            if (e.target.closest('.btn-main:not(:disabled):not(.is-off)') && !FISHING_HOLD_PHASES.includes(this.phase)) this.app.vibrate('medium');
        }, { passive: true });

        // Глубины: кнопки появляются после загрузки правил, поэтому делегирование
        depths.addEventListener('click', (e) => {
            const btn = e.target.closest('.fishing-depth-btn');
            if (btn) this._chooseDepth(btn.dataset.depth);
        });

        // Сумма
        btnHalf.addEventListener('click', () => this._adjustBet(0.5));
        btnDouble.addEventListener('click', () => this._adjustBet(2));
        this.amount = this.app.createAmountField(amountRow, () => this._syncBet());

        // Быстрые суммы перерисовываются при смене валюты, поэтому делегирование
        quickBets.addEventListener('click', (e) => {
            const btn = e.target.closest('.fishing-quick-bet-btn');
            if (!btn) return;
            const amount = btn.dataset.amount;
            if (amount === 'max') this._setBetMax();
            else this._setBet(parseFloat(amount));
            this._syncBet();
        });

        // Таблица уловов
        tableBtn.addEventListener('click', () => this._openSheet());
        sheetLayer.addEventListener('click', (e) => {
            if (e.target.closest('[data-sheet-close]')) {
                this._closeSheet();
                return;
            }
            const tab = e.target.closest('.fishing-sheet-tab');
            if (tab) {
                this.app._hapticSelection();
                this._renderSheet(tab.dataset.depth);
            }
        });
        sheetTabs.addEventListener('keydown', e => this._handleTabKey(e));
        document.addEventListener('keydown', this._onKey);
    }

    // ===================================
    //  Раскладка
    // ===================================

    /**
     * Раскладка экрана. Ряд быстрых сумм остаётся, только пока с ним озеру хватает высоты, то же правило у каркаса загрузки,
     * см. fishingHasPresets в app.js.
     * Слоёная раскладка (.is-layered, стили и устройство слоёв в fishing.css): поле и холст озера всегда полной высоты, панель в раскладке
     * всегда без формы, а форма, полоса показателей и верх стекла стоят над ней поверх низа озера. Заброс и итог тогда не меняют ни раскладку
     * поля, ни размер холста: на телефоне именно это стоило двух-трёх опоздавших кадров на каждый заброс. Здесь меряется, на сколько
     * панель с формой выше панели без неё (--fold), и решается, хватает ли экрану высоты: озеру над формой нужно не меньше 200 точек,
     * как полю в прежней раскладке. Не хватает (открыта клавиатура) или панель прокручивается сама: прежняя раскладка, форма в потоке
     * и поле над ней. Зовётся при монтировании и наблюдателем размера, когда страница уже разложена: чтение размеров здесь раскладку
     * не пересчитывает, а в момент заброса готовые числа берутся отсюда
     */
    _fit() {
        const { screen, field, setupSection, gameConsole, board, actionBtn } = this.elements;
        if (!screen) return;
        screen.classList.toggle('is-compact', !fishingHasPresets());
        // Экран сменил размер: полосы показателей при следующей записи подгоняются заново
        this._oddsKey = null;
        this._roundKey = null;

        const look = getComputedStyle(gameConsole);
        const size = value => parseFloat(value) || 0;
        const gap = size(look.rowGap);
        const rim = size(look.borderTopWidth);
        // Высота формы известна, пока она в раскладке. В прежней раскладке у скрытой формы её нет: остаётся прошлое число
        const form = setupSection.offsetHeight;
        const fold = form ? form + gap : this._layout?.fold ?? 0;
        // Панель без формы: кромка, поля, полоса показателей, зазор и кнопка
        const bare = 2 * rim + size(look.paddingTop) + size(look.paddingBottom) + board.offsetHeight + gap + actionBtn.offsetHeight;
        // Сколько высоты экрана осталось бы озеру над открытой формой: экран без полей вокруг поля, панели с формой и её отступа снизу
        const body = getComputedStyle(field.parentElement);
        const around = size(body.paddingTop) + size(body.paddingBottom) + size(body.marginBottom) + size(look.marginBottom);
        const layered = fold > 0 && look.overflowY === 'visible' && screen.clientHeight - around - bare - fold >= 200;

        const last = this._layout;
        this._layout = { layered, fold, bare, rim, ease: look.getPropertyValue('--ease').trim() || 'ease-out' };
        if (!last || last.fold !== fold || last.bare !== bare || last.rim !== rim) {
            screen.style.setProperty('--fold', `${fold}px`);
            // Во сколько раз пятно света на стекле открытой панели выше, чем у панели без формы: высоты без кромки, как считает его фон панели
            screen.style.setProperty('--fold-glow', String((bare + fold - 2 * rim) / Math.max(1, bare - 2 * rim)));
        }
        screen.classList.toggle('is-layered', layered);
        screen.classList.toggle('is-open', !setupSection.classList.contains('hidden'));
        if (!layered) gameConsole.classList.remove('is-armed');
        this._cover();
    }

    /** Сцене: сколько точек низа поля сейчас под открытой формой. В игре и в прежней раскладке поле открыто целиком. */
    _cover() {
        const { screen } = this.elements;
        const layout = this._layout;
        const open = Boolean(screen && layout?.layered) && screen.classList.contains('is-open');
        this._stage('cover', open ? layout.fold : 0);
    }

    /**
     * Форма ставки нужна только между забросами. В игре её нет, и вся её высота отдана озеру. Движение рисуют слои на одном сдвиге,
     * без масштаба: верх стекла панели, полоса показателей и ряды формы. Низ озера при этом открывается из-под панели, верх стоит на месте.
     * Назад форма встаёт сразу, её появление рисует общее правило панели.
     * Слоёная раскладка, см. _fit: ни поле, ни панель размера не меняют и ничего не перерисовывают, вместе с верхом стекла вниз едет штора,
     * которая закрывала низ озера и рисовала нижнюю кромку его видимой части, а сцена узнаёт, что низ открыт (_cover). Размеры страницы
     * здесь не читаются: числа готовы с _fit. Прежняя раскладка (экрану не хватает высоты): форма в потоке, поле меняет высоту сразу,
     * сцена получает новый размер одним шагом.
     * Стекло: настоящий фон панели стоит в размере панели без формы и не движется, его нижние углы и кромка под кнопкой весь переход те же.
     * Поверх него на время перехода лежит .fishing-fold-glass: такой же верх панели с углами и бликом и полотно под ним, он съезжает
     * вниз на высоту формы и приходит точно на верх настоящего фона; то, что опустилось ниже прямой части панели, срезает прямоугольник
     * .fishing-fold. Масштаб остался только у мягкого света на верху стекла (.fishing-fold-glow): у высокой панели его пятно выше, и без этого
     * панель на первом кадре темнела бы на шесть ступеней; растянутое пятно света без краёв ничем себя не выдаёт. Раньше масштабом растягивался весь
     * фон: углы и кромка на время перехода вытягивались вдвое, а слой рисовался крупнее экрана.
     * Форма: ряды едут вниз вместе с полосой показателей и гаснут, а сама форма стоит и режет их по своему нижнему краю: под кнопку,
     * которая в ожидании поклёвки прозрачная, они не заезжают. Слой рядов готов ещё с нажатия «Поставить» (.is-locked в fishing.css),
     * в момент сворачивания заново он не рисуется. В слоёной раскладке с того же нажатия готовы и слои стекла (.is-armed, см. _lockSetup).
     */
    _setFormShown(shown) {
        const { screen, setupSection, setupRows, gameConsole, foldGlass, foldGlow, board, shadeSheet } = this.elements;
        if (!setupSection || setupSection.classList.contains('hidden') === !shown) return;

        // Форма возвращается раньше, чем доиграло сворачивание: его слои снимаются сразу
        this._fold?.forEach(motion => motion.cancel());
        this._fold = null;

        if (!shown && setupSection.contains(document.activeElement)) document.activeElement.blur();
        const layout = this._layout;
        const layered = Boolean(layout?.layered);
        // Слоёная раскладка: высоты панели уже известны. Прежняя: читаются у страницы до и после смены раскладки
        const before = layered ? layout.bare + layout.fold : gameConsole.offsetHeight;
        const look = layered ? null : getComputedStyle(gameConsole);
        const dimmed = shown ? '1' : getComputedStyle(setupRows).opacity;
        setupSection.classList.toggle('hidden', !shown);
        gameConsole.classList.toggle('is-bare', !shown);
        gameConsole.classList.remove('is-armed');
        screen.classList.toggle('is-open', shown);
        this._cover();
        // Экран ниже панели (открыта клавиатура): панель прокручивается сама и режет всё, что выше неё, движение там не рисуется
        if (shown || this.app._isCalm() || !foldGlass?.animate || (look && look.overflowY !== 'visible')) return;

        const after = layered ? layout.bare : gameConsole.offsetHeight;
        const drop = before - after;
        if (!after || drop <= 0) return;
        const timing = { duration: FISHING_TWEEN_MS, easing: layered ? layout.ease : look.getPropertyValue('--ease').trim() || 'ease-out' };

        // Верх стекла опускается к кнопке и открывает озеро, кнопка уже на своём месте
        if (!layered) screen.style.setProperty('--fold', `${drop}px`);
        gameConsole.classList.add('is-folding');
        const glass = foldGlass.animate({ transform: ['none', `translateY(${drop}px)`] }, { ...timing, fill: 'forwards' });
        // Пятно света на стекле сжимается от высоты прежней панели к новой: высоты без кромки, как считает его фон панели
        const rim = 2 * (layered ? layout.rim : parseFloat(look.borderTopWidth) || 0);
        const glow = foldGlow.animate({ transform: [`scaleY(${(before - rim) / (after - rim)})`, 'none'] }, timing);
        // Полоса показателей едет вместе с верхом панели
        const ride = board.animate({ transform: [`translateY(${-drop}px)`, 'none'] }, timing);
        // Штора с нижней кромкой видимой части поля едет вместе со стеклом: низ озера открывается из-под неё, а доехав, её кромка ложится
        // на настоящую нижнюю кромку поля
        const sheet = layered ? shadeSheet.animate({ transform: ['none', `translateY(${drop}px)`] }, { ...timing, fill: 'forwards' }) : null;
        // Ряды формы не пропадают рывком: гаснут и уходят вниз за нижний край формы
        setupSection.classList.add('is-leaving');
        const leaving = setupRows.animate([
            { transform: 'none', opacity: dimmed },
            { opacity: 0, offset: 0.4 },
            { transform: `translateY(${drop}px)`, opacity: 0 },
        ], { ...timing, fill: 'forwards' });
        leaving.onfinish = leaving.oncancel = () => {
            setupSection.classList.remove('is-leaving');
            if (leaving.playState !== 'idle') leaving.cancel();
        };
        // Стекло доехало: под ним точно такой же настоящий фон, под кромкой шторы настоящий низ поля, смена незаметна
        glass.onfinish = glass.oncancel = () => {
            gameConsole.classList.remove('is-folding');
            if (glass.playState !== 'idle') glass.cancel();
            if (sheet && sheet.playState !== 'idle') sheet.cancel();
        };
        this._fold = sheet ? [glass, glow, ride, leaving, sheet] : [glass, glow, ride, leaving];
    }

    // ===================================
    //  Сцена
    // ===================================

    _mountScene() {
        if (this.scene) return;
        try {
            this.scene = new FishingScene({ app: this.app, onEvent: name => this._onSceneEvent(name) });
            // Сцена с первого замера знает, сколько низа поля под формой: холст сразу заводится на всё поле, а рисунок ставится по видимой части
            this._cover();
            this.scene.mount(this.elements.scene);
        } catch (error) {
            console.error('[Fishing] Scene mount error:', error);
            this.scene = null;
        }
    }

    /** Вызов сцены. Её сбой не должен остановить игру: ставка уже списана, и итог игрок получит в любом случае. */
    _stage(method, ...args) {
        try {
            return this.scene?.[method]?.(...args);
        } catch (error) {
            console.error(`[Fishing] Scene ${method} error:`, error);
            return undefined;
        }
    }

    /** Обещание сцены. Сбой сцены для игры то же, что её молчание. */
    _stageAsync(method, ...args) {
        return Promise.resolve(this._stage(method, ...args)).catch((error) => {
            console.error(`[Fishing] Scene ${method} error:`, error);
        });
    }

    /** Озеро между забросами: спокойная вода и выбранная глубина. */
    _previewDepth() {
        if (this.depthId) this._stage('setDepth', this.depthId);
    }

    // ===================================
    //  Сервер
    // ===================================

    async _request(path, body, timeout = FISHING_REQUEST_TIMEOUT_MS) {
        const init = { headers: { 'Authorization': `TelegramWebApp ${this.tg.initData}` } };
        if (body) {
            init.method = 'POST';
            init.headers['Content-Type'] = 'application/json';
            init.body = JSON.stringify(body);
        }
        const abort = new AbortController();
        const timer = setTimeout(() => abort.abort(), timeout);
        try {
            const response = await fetch(`${FISHING_API_URL}/api/fishing/${path}`, { ...init, signal: abort.signal });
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

    /**
     * Подсечка или итог с повторами. answer: ответ сервера. refusal: сервер отказал сам, повторять нечего.
     * Ни того ни другого: связи не было весь отведённый срок, и дошёл ли запрос, неизвестно.
     * persist: запрос несёт исход борьбы, его повторы не бросаются, даже если игрок ушёл с экрана.
     */
    async _send(path, request, fallback, persist = false) {
        const deadline = performance.now() + FISHING_BUDGET_MS;
        for (let attempt = 0; ; attempt++) {
            try {
                const { status, data } = await this._request(path, request, FISHING_TRY_MS);
                // Сбой расчёта и лимит частоты проходят сами: это тот же повтор, что при обрыве. Сорвавшуюся выплату доводит он же
                if (status >= 500 || status === 429) throw new Error(`HTTP ${status}`);
                if (data.success) return { answer: data };
                return { refusal: this._refusal(data, fallback) };
            } catch (error) {
                console.error(`[Fishing] ${path} error:`, error);
                const pause = FISHING_PAUSES_MS[attempt];
                if ((!this.mounted && !persist) || pause === undefined || performance.now() + pause >= deadline) return {};
                if (this.mounted && request.game_id === this.gameId) this._sayBusy('Ждём ответ');
                await new Promise(done => setTimeout(done, pause));
            }
        }
    }

    /** Состояние игрока на сервере одним запросом; null, если ответа нет или он не про игру. */
    async _fetchState(timeout) {
        try {
            const { status, data } = await this._request('active', null, timeout);
            // Отказ здесь, например лимит запросов, про игру ничего не говорит
            if (status === 200 && data.config) return data;
        } catch (error) {
            console.error('[Fishing] Sync error:', error);
        }
        return null;
    }

    // ===================================
    //  Actions
    // ===================================

    _handleActionClick(e) {
        // Палец лёг на кнопку ещё в игре, чтобы подсечь или тянуть, и ещё не отпущен: это не ставка
        if (this._pressInRound) return;
        // По времени самого нажатия: на слабом телефоне второе нажатие ждёт в очереди, пока меняется экран, и иначе прошло бы защиту
        if (e.timeStamp < this.ignoreActionUntil) return;
        if (this.phase === 'setup') {
            this._startRound();
        } else if (this.phase === 'stalled') {
            this._retryPending();
        } else if (this.phase === 'unavailable') {
            this._loadState();
        }
    }

    async _startRound() {
        const betAmount = this._betValue();
        const currency = this.app.currency;
        const depth = this._depth();

        // Кнопка уже выключена, причина видна в поле суммы
        if (this.isProcessing || this.phase !== 'setup' || !depth || this._betProblem(betAmount)) return;

        this.isProcessing = true;
        this.elements.betInput.blur();
        this._lockSetup(true, true);
        // Полоса игры пишется уже сейчас, пока она скрыта: ставка и глубина известны, а подгонка длинной суммы читает раскладку.
        // С ответом сервера, в момент заброса, полоса уже готова
        this._fillRound(betAmount, currency, depth.id);
        this.elements.actionBtn.disabled = true;
        this.elements.actionBtn.classList.add('is-busy');
        this._say('Забрасываем…');

        let failure = null;
        try {
            const { status, data } = await this._request('start', { bet_amount: betAmount, currency, depth: depth.id });
            if (status >= 500) throw new Error(`HTTP ${status}`);

            if (data.success) {
                // Ставка уже списана: баланс верен, даже если экран успели закрыть. Игра осталась на сервере, вход в игру её восстановит
                this.app.updateBalance(data.new_balance, data.currency || currency);
                if (!this.mounted) return;

                this.isProcessing = false;
                this._beginRound({ ...data, bet: betAmount });
                this.app.vibrate('medium');
                return;
            }
            failure = this._refusal(data, 'Игра не началась. Попробуйте ещё раз');
        } catch (error) {
            console.error('[Fishing] Start error:', error);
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

    /** Игра начата или вернулась с сервера до подсечки: удочка заброшена, ждём поклёвку. */
    _beginRound(game) {
        this._adoptGame(game);
        this._wait(game.bite_in_ms);
        this._announce(`Заброс на глубину «${this._depthName(game.depth)}». Ждите поклёвку и подсекайте`);
    }

    /** Игра сервера становится идущей: валюта закреплена, на месте показателей полоса игры. collapse убирает форму: её высота нужна воде. */
    _adoptGame(game, collapse = true) {
        this._roundToken += 1;
        this.gameId = game.game_id;
        this.currency = game.currency || this.app.currency;
        this.betAmount = Number(game.bet);
        this.round = { depth: game.depth, strength: game.class ?? null };
        this.pending = null;

        // Смена валюты ставит её сумму по умолчанию, поэтому ставка игры пишется после
        this.app.lockCurrency(this.currency);
        if (this._betValue() !== this.betAmount) this._setBet(this.betAmount);
        if (this._depthOf(game.depth)) this.depthId = game.depth;
        this._renderDepths();
        this.amount.setHint('');

        this._closeSheet();
        this._showBoard('round');
        this._renderRound();
        this._lockSetup(true);
        if (collapse) this._setFormShown(false);
        // Нажатие, оставшееся от прошлой игры, новую не тянет
        this._stage('hold', false);
        this.elements.actionBtn.classList.remove('is-busy');
        this.elements.actionBtn.disabled = true;
        this._liveKey = null;
    }

    /**
     * Ждём поклёвку. Подсекают пальцем на воде или главной кнопкой: обещание сцены исполняется, когда игрок подсёк вовремя,
     * пропущенную поклёвку она повторяет сама. Кнопка до поклёвки тихая: нажатие раньше времени только отодвигает поклёвку.
     */
    async _wait(biteIn) {
        const token = this._roundToken;
        this.phase = 'waiting';
        this.elements.field.dataset.phase = 'waiting';
        this._sayLive('Ждём поклёвку', 'Нырнёт поплавок: жмите', false);

        this._stage('reset');
        this._stage('setDepth', this.round.depth);
        const delay = Math.max(0, Number(biteIn) || 0);
        const cast = this._stage('cast', { biteIn: delay, depth: this.round.depth });
        if (typeof cast?.then === 'function') {
            // false: показ прерван, например новым забросом: подсечки не было
            const hooked = await cast.catch(error => console.error('[Fishing] Scene cast error:', error));
            if (hooked === false) return;
        } else {
            // Сцена заброс не повела: подсечь нечем, а раньше поклёвки сервер подсечку не примет
            await new Promise(done => setTimeout(done, delay + 300));
        }
        if (!this.mounted || token !== this._roundToken || this.phase !== 'waiting') return;
        this._hook();
    }

    /**
     * События сцены для панели: подпись кнопки и текст для диктора идут за тем, что происходит на воде. Клюёт: кнопка загорается
     * на время подсечки. В борьбе она горит всё время и говорит, держать или отпускать. Отклик под пальцем даёт сама сцена.
     */
    _onSceneEvent(name) {
        if (!this.mounted) return;
        if (this.phase === 'waiting') {
            if (name === 'bite') {
                this._sayLive('Подсекайте');
                this._announce('Клюёт, подсекайте');
            } else if (name === 'miss') {
                this._sayWait('Не успели: клюнет ещё');
                this._announce('Поклёвка пропущена, ждите следующую');
            } else if (name === 'early') {
                this._sayWait('Рано: поплавок ещё не нырнул');
            } else if (name === 'hooked') {
                // Ответ сервера на подсечку придёт через мгновение, а палец уже на кнопке: она сразу говорит, что делать дальше
                this._sayLive('Держите, чтобы тянуть', 'Отпускайте на рывках');
            }
        } else if (this.phase === 'fighting') {
            if (name === 'red') {
                // В красное натяжение загоняет и рука игрока, и рывок самой рыбы: подпись верна в обоих случаях. Тянуть сейчас нельзя, поэтому
                // кнопка гаснет, как в ожидании поклёвки, и краснеет кромкой и первой строкой: от обычной борьбы её видно с одного взгляда
                clearTimeout(this._calmTimer);
                this._alertAt = performance.now();
                this._sayLive('Леска на пределе', 'Не тяните, пока не ослабнет', false, true);
                this._announce('Леска на пределе. Не тяните, пока не ослабнет');
            } else if (name === 'safe') {
                // Натяжение у самого края красной зоны ходит туда и обратно: предупреждение достаивает своё время, кнопка не мигает
                const token = this._roundToken;
                clearTimeout(this._calmTimer);
                this._calmTimer = setTimeout(() => {
                    if (this.mounted && token === this._roundToken && this.phase === 'fighting') this._sayFight();
                }, Math.max(0, FISHING_ALERT_MS - (performance.now() - this._alertAt)));
                this._announce('Леска ослабла, можно тянуть');
            }
        }
    }

    /**
     * Кнопка в ожидании поклёвки отвечает на промах игрока второй строкой: нажал рано, не успел. Ответ живёт недолго: дальше строка
     * снова говорит, чего ждать, иначе «Рано» висело бы до самой поклёвки, когда оно уже не к месту.
     */
    _sayWait(note) {
        const token = this._roundToken;
        this._sayLive('Ждём поклёвку', note, false);
        this._hintTimer = setTimeout(() => {
            if (this.mounted && token === this._roundToken && this.phase === 'waiting') this._sayLive('Ждём поклёвку', 'Нырнёт поплавок: жмите', false);
        }, FISHING_HINT_MS);
    }

    /** Подпись кнопки в борьбе. Хлам идёт ровной тяжестью, рывков у него нет, и совет отпускать на них был бы неправдой. */
    _sayFight() {
        this._sayLive('Держите, чтобы тянуть', this.round?.strength === 0 ? 'Идёт тяжело, без рывков' : 'Отпускайте на рывках');
    }

    /** Подсечка: с этого ответа известен класс улова, а ставка уже не вернётся. */
    async _hook() {
        const token = this._roundToken;
        this.phase = 'hooking';
        this.elements.field.dataset.phase = 'hooking';
        // Подпись борьбы уже стоит на кнопке с события подсечки; сцена промолчала: ставим её сами
        this._sayLive('Держите, чтобы тянуть', 'Отпускайте на рывках');
        this._watchSlow(token);

        const request = { game_id: this.gameId };
        const { answer, refusal } = await this._send('hook', request, 'Подсечка не засчитана. Подсеките ещё раз');
        clearTimeout(this._slowTimer);
        if (!this.mounted || token !== this._roundToken) return;

        if (answer) this._fight(answer);
        else await this._settleLost('hook', request, refusal);
    }

    /** Борьба идёт на сцене: игрок тянет улов и бережёт леску. Сервер её не видит и верит исходу. */
    async _fight(hooked) {
        const token = this._roundToken;
        this.phase = 'fighting';
        this.pending = null;
        this.round.strength = hooked.class ?? null;
        this.elements.field.dataset.phase = 'fighting';
        this._renderRound();
        this._sayFight();
        // Что на крючке, игрок узнаёт только вытащив: ни силу, ни вид улова до итога не называем
        this._announce('Улов на крючке. Держите кнопку, чтобы тянуть его к берегу, и отпускайте на рывках, чтобы леска не порвалась');

        const grade = FISHING_CLASS_GRADES[this.round.strength] || FISHING_GRADE_FALLBACK;
        const ended = await this._stageAsync('fight', { grade, depth: this.round.depth });
        if (!this.mounted || token !== this._roundToken || this.phase !== 'fighting') return;
        // Упустить улов можно только на сцене: её сбой или молчание игрока улова не лишают
        const lost = ended?.outcome === 'lost';
        // Как именно упущен: леска лопнула или улов ушёл со слабой лески. Серверу это всё равно, игроку нет
        this.round.lostWhy = lost ? ended.reason : null;
        this._finish(lost ? 'lost' : 'landed');
    }

    /** Строка на кнопке, пока сервер считает упущенный улов и сцена его показывает. */
    _lostLine() {
        const why = this.round?.lostWhy;
        return why === 'snap' ? 'Леска порвалась' : why === 'escape' ? 'Улов ушёл' : 'Улов сорвался';
    }

    /** Борьба кончилась: сервер рассчитывает игру и впервые называет улов, вытащен он или упущен. */
    async _finish(outcome) {
        const token = this._roundToken;
        this.phase = 'landing';
        this.elements.field.dataset.phase = 'landing';
        // Кнопка больше не тянет, даже если палец ещё на ней
        this._stage('hold', false);
        this._sayBusy(outcome === 'lost' ? this._lostLine() : 'Вытаскиваем…');
        this._watchSlow(token);

        const request = { game_id: this.gameId, outcome };
        // Вытащенный улов, о котором сервер ещё не знает: если игрок уйдёт с экрана или закроет приложение и вернётся, итог не превратится в проигрыш
        FishingGame.keepUnsent(outcome === 'landed' ? request : null);
        const { answer, refusal } = await this._send('finish', request, 'Итог не засчитан. Попробуйте ещё раз', true);
        clearTimeout(this._slowTimer);

        if (answer) {
            FishingGame.keepUnsent(null);
            // Ушли с экрана, пока запрос повторялся: показывать некому, а баланс верен
            if (!this.mounted || token !== this._roundToken) this.app.updateBalance(answer.new_balance, answer.currency || this.currency);
            else await this._reveal(answer);
            return;
        }
        if (this.mounted && token === this._roundToken) await this._settleLost('finish', request, refusal);
    }

    /** Сервер молчит дольше обычного: вода живёт дальше, а кнопка честно говорит, чего ждём. */
    _watchSlow(token) {
        clearTimeout(this._slowTimer);
        this._slowTimer = setTimeout(() => {
            if (this.mounted && token === this._roundToken && ['hooking', 'landing'].includes(this.phase)) this._sayBusy('Ждём ответ');
        }, FISHING_SLOW_MS);
    }

    /**
     * Ответа на подсечку или итог так и нет. Один запрос сверяет клиента с сервером. Игра открыта: запрос не дошёл или ответ потерялся,
     * повтор безопасен в обоих случаях. Среди открытых её нет: итог уже посчитан, и сервер отдаёт его на повтор; если не отдаёт,
     * игру закрыло время или перезапуск, тогда настройка и баланс сервера. Нет ответа и на сверку: игра стоит, повтор за кнопкой.
     */
    async _settleLost(kind, request, refusal) {
        const token = this._roundToken;
        const state = await this._fetchState(FISHING_TRY_MS);

        // Ушли с экрана: показывать некому, баланс сервера верен в любом случае
        if (!this.mounted) {
            if (state?.balances) this.app.setBalances(state.balances);
            return;
        }
        if (token !== this._roundToken) return;

        if (!state) {
            this._stall(kind, request, refusal || 'Нет связи с сервером. Нажмите «Повторить»');
            return;
        }

        const game = state.game;
        if (game && game.game_id === this.gameId) {
            if (refusal && kind === 'hook' && game.stage === 'wait') {
                // Сервер подсечку не принял, например счёл её ранней: удочка в воде, ждём поклёвку заново
                this.app.showNotification(refusal, 'info');
                this._wait(game.bite_in_ms);
                return;
            }
            // Игра ждёт этого запроса. Отказ сервера повтором не лечится, обрыв лечится: одна попытка сразу, дальше кнопка
            if (refusal) {
                this._stall(kind, request, refusal);
                return;
            }
            await this._deliver(kind, request);
            return;
        }

        if (game) {
            // На сервере уже другая игра, например начатая на втором устройстве
            FishingGame.keepUnsent(null);
            this._stage('cancel');
            this._resume(game);
            return;
        }

        // Итог мог быть посчитан, а ответ потерян: сервер пять минут отдаёт его на повтор. Сам отказавший сервер его не хранит
        if (kind === 'finish' && !state.closed && !refusal) {
            const stored = await this._send('finish', request, '', true);
            if (!this.mounted || token !== this._roundToken) return;
            if (stored.answer) {
                FishingGame.keepUnsent(null);
                // Баланс из сверки свежее того, что записан в итоге, и появляется тоже только с уловом на сцене
                await this._reveal(stored.answer, state.balances);
                return;
            }
        }

        FishingGame.keepUnsent(null);
        this._stage('cancel');
        this.app.setBalances(state.balances);
        this.app.unlockCurrency();
        this._showSetup();
        this.ignoreActionUntil = performance.now() + FISHING_REPLAY_GUARD_MS;
        if (state.closed) this.app.showClosedGames([state.closed]);
        else this.app.showNotification('Игра уже закрыта, баланс обновлён', 'info');
    }

    /** Запрос, который ждёт сервер: шлём ещё раз. Дошёл: игра идёт дальше. Нет: она стоит, повтор за кнопкой. */
    async _deliver(kind, request) {
        const token = this._roundToken;
        const { answer, refusal } = await this._send(kind, request, '', kind === 'finish');
        if (answer && kind === 'finish') FishingGame.keepUnsent(null);
        if (!this.mounted || token !== this._roundToken) {
            if (answer && kind === 'finish') this.app.updateBalance(answer.new_balance, answer.currency || this.currency);
            return;
        }
        if (answer && kind === 'hook') this._fight(answer);
        else if (answer) await this._reveal(answer);
        else this._stall(kind, request, refusal || 'Нет связи с сервером. Нажмите «Повторить»');
    }

    /** Связи нет: улов на крючке или уже у берега, игра ждёт. Кнопка повторяет запрос, пока сервер держит игру. */
    _stall(kind, request, message) {
        this.phase = 'stalled';
        this.pending = { kind, request };
        const { actionBtn } = this.elements;
        actionBtn.classList.remove('is-busy');
        actionBtn.disabled = false;
        this._say('Повторить');
        this.app.showNotification(message, 'error');
    }

    async _retryPending() {
        if (!this.pending) return;
        const { kind, request } = this.pending;
        const token = this._roundToken;
        this.pending = null;
        this.phase = kind === 'hook' ? 'hooking' : 'landing';
        this._sayBusy('Ждём ответ');

        const { answer, refusal } = await this._send(kind, request, '', kind === 'finish');
        if (answer && kind === 'finish') FishingGame.keepUnsent(null);
        if (!this.mounted || token !== this._roundToken) {
            if (answer && kind === 'finish') this.app.updateBalance(answer.new_balance, answer.currency || this.currency);
            return;
        }
        if (answer && kind === 'hook') this._fight(answer);
        else if (answer) await this._reveal(answer);
        else await this._settleLost(kind, request, refusal);
    }

    /**
     * Ответ на итог. Улов сначала показывает сцена, и только потом на панели встают сумма и новый баланс:
     * цифра в шапке не выдаёт исход раньше воды.
     */
    async _reveal(result, balances = null) {
        const currency = result.currency || this.currency;
        // При выплате 0 баланса в ответе может не быть: он тот же, что после ставки. balances: свежие балансы из сверки
        const settle = () => (balances ? this.app.setBalances(balances) : this.app.updateBalance(result.new_balance, currency));
        if (!this.mounted) {
            settle();
            return;
        }
        this.settle = settle;
        this.phase = 'landing';
        this.pending = null;
        this.elements.field.dataset.phase = 'landing';
        this._sayBusy(result.outcome === 'landed' ? 'Вытаскиваем…' : this._lostLine());

        const token = this._roundToken;
        let shown = false;
        const show = () => {
            // Ушли с экрана: баланс уже применил unmount
            if (shown || !this.mounted || token !== this._roundToken) return;
            shown = true;
            this.settle = null;
            settle();
            this._finishRound(result);
        };
        const played = this._stageAsync('reveal', { catch: result.catch, result: result.outcome });
        // Сцена не довела показ до конца или молчит: итог всё равно на панели
        await Promise.race([played, new Promise(done => setTimeout(done, FISHING_REVEAL_TIMEOUT_MS))]);
        show();
    }

    /** Улов показан: итог встаёт на место показателей, форма возвращается, следующий заброс в одно нажатие. */
    _finishRound(result) {
        const currency = result.currency || this.currency;
        const bet = Number(result.bet) || this.betAmount;
        const payout = Number(result.payout) || 0;
        const prize = result.catch || {};
        const name = prize.name || 'Улов';
        // Множитель итога полной записью, как в итогах других игр и на карточке улова на воде
        const factor = this.app.formatMultiplier(prize.multiplier);
        const landed = result.outcome === 'landed';

        this.app.unlockCurrency();
        this.gameId = null;
        this.round = null;
        this.pending = null;
        this.phase = 'setup';
        this.outcome = { bet: this._betValue() };
        this.elements.field.dataset.phase = 'setup';

        // Итог игроку это выплата минус ставка. В плюсе показана вся выплата, как в остальных играх, в минусе то, что ушло
        const win = payout >= bet && payout > 0;
        let note;
        if (!landed) note = Number(prize.multiplier) > 0 ? `Сорвалось: ${name.toLowerCase()}, ${factor}` : `Сорвалось: ${name.toLowerCase()}`;
        else if (win) note = `${name}, ${factor}`;
        else if (payout > 0) note = `${name}, ${factor}: вернулось ${this.app.formatAmount(payout)}`;
        else note = `${name}, без выплаты`;

        this._showBoard('result');
        this.app.renderResult(this.elements.resultSlot, { win, amount: win ? payout : bet - payout, currency, note });

        this._setFormShown(true);
        this._lockSetup(false);
        this._resetActionButton();
        // Подгонка суммы читает раскладку: после всех правок разметки это та же раскладка, что нужна кадру, а не лишняя посреди них
        this._fitResult();
        this.ignoreActionUntil = performance.now() + FISHING_REPLAY_GUARD_MS;

        if (!landed) this._announce(`Улов сорвался: ${name}. Ставка ${this.app.formatAmount(bet)} проиграна`);
        else if (win) this._announce(`${name}, ${factor}. Выигрыш ${this.app.formatAmount(payout)}`);
        else if (payout > 0) this._announce(`${name}, ${factor}. Вернулось ${this.app.formatAmount(payout)} из ${this.app.formatAmount(bet)}`);
        else this._announce(`${name}, без выплаты. Ставка ${this.app.formatAmount(bet)} проиграна`);
    }

    /**
     * Заброс не прошёл: отказ или обрыв. Ставка могла пройти, а ответ потеряться, или игра уже идёт на другом устройстве.
     * Один запрос сверяет клиента с сервером. Нет ответа и здесь: всё остаётся как есть, игрок повторит сам.
     */
    async _syncAfterFailure(message) {
        const state = await this._fetchState();
        if (!this.mounted) return;

        if (!state) {
            this.app.showNotification(message, 'error');
            return;
        }

        if (state.balances) this.app.setBalances(state.balances);

        if (state.game) {
            this.isProcessing = false;
            this._resume(state.game);
            return;
        }

        if (state.closed) this.app.showClosedGames([state.closed]);
        // Сумма больше не проходит, например денег стало меньше: причина окажется в самом поле, второе сообщение не нужно
        else if (!this._betProblem(this._betValue())) this.app.showNotification(message, 'error');
    }

    /**
     * Незавершённая игра с сервера. До подсечки она просто продолжается с остатка времени до поклёвки. После подсечки борьбу заново
     * не начинают, иначе порванную леску лечила бы перезагрузка: клиент сам сообщает, что улов упущен, и показывает, что сорвалось.
     * Исключение одно: улов этой игры уже был вытащен, а итог не дошёл до сервера, в этом сеансе или до закрытия приложения:
     * тогда уходит сохранённый исход. Серверу это ничем не грозит: в исходе борьбы он и так верит клиенту.
     */
    _resume(game) {
        if (game.stage !== 'fight') {
            this._beginRound(game);
            this.app.showNotification('Игра восстановлена. Ждите поклёвку', 'info');
            return;
        }

        // Форма остаётся на месте, но заперта: итог придёт через мгновение, и сворачивать панель ради него незачем
        this._adoptGame(game, false);
        const landed = FishingGame.unsentFor(game.game_id);
        if (!landed) this.app.showNotification('Вы вышли во время борьбы, улов сорвался', 'info', 6000);
        this._finish(landed ? 'landed' : 'lost');
    }

    async _loadState() {
        const request = ++this._stateRequest;
        const { field, note, setupSection, actionBtn, tableBtn } = this.elements;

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
            if (!data.config?.depths?.length) throw new Error(data.detail || 'No game config');

            this._applyConfig(data.config);
            tableBtn.disabled = false;
            this.app.showClosedGames(data.closed ? [data.closed] : [], data.balances);

            // Открытой игры нет: сохранённый исход, если он остался, уже ни к чему не относится
            if (!data.game) FishingGame.keepUnsent(null);

            if (data.success && data.game) this._resume(data.game);
            else this._showSetup();
        } catch (error) {
            console.error('[Fishing] Load state error:', error);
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
        // Сцене нужен порядок глубин: по нему она ставит место заброса и длину борьбы
        this._stage('configure', config);

        let saved = null;
        try {
            saved = localStorage.getItem(FISHING_DEPTH_KEY);
        } catch (error) {
            // Хранилище недоступно: начинаем с глубины по умолчанию
        }
        if (!this._depthOf(this.depthId)) {
            this.depthId = [saved, config.default_depth, config.depths[0].id].find(id => this._depthOf(id));
        }

        const escape = text => this.app._escapeHtml(String(text));
        this.elements.depths.innerHTML = config.depths.map((depth) => {
            const top = `до ${this._multiplierText(this._topMultiplier(depth))}`;
            const label = `${depth.name}: с выплатой ${this._percentText(this._hitChance(depth))} забросов, улов ${top}`;
            return `
                <button type="button" class="fishing-depth-btn chip" role="radio" data-depth="${escape(depth.id)}" aria-label="${escape(label)}">
                    <span class="fishing-depth-name">${escape(depth.name)}</span>
                    <span class="fishing-depth-top">${top}</span>
                </button>
            `;
        }).join('');
        this.elements.sheetTabs.innerHTML = config.depths.map(depth => (
            `<button type="button" class="fishing-sheet-tab chip" role="tab" data-depth="${escape(depth.id)}">${escape(depth.name)}</button>`
        )).join('');
        // Таблица шторки одной высоты на всех глубинах, под самую длинную: вкладки не уезжают из-под пальца при смене глубины
        this.elements.sheetList.style.setProperty('--rows', Math.max(...config.depths.map(depth => depth.catches.length)));
        this._renderDepths();
        this._loadArt();
    }

    /**
     * Лист картинок уловов запрашивается один раз, вместе с правилами: к первому открытию таблицы он уже на месте. Шторка получает его адрес
     * только после загрузки, все картинки встают разом; до этого и при сбое в строках стоят заглушки.
     */
    _loadArt() {
        if (this._art) return;
        const src = versioned(FISHING_TABLE_ART.src);
        const picture = new Image();
        picture.decoding = 'async';
        picture.onload = () => {
            const { sheet } = this.elements;
            if (!this.mounted || !sheet) return;
            sheet.style.setProperty('--fishing-art', `url("${src}")`);
            sheet.classList.add('has-art');
        };
        picture.onerror = () => {
            if (this._art === picture) this._art = null;
        };
        picture.src = src;
        this._art = picture;
    }

    // ===================================
    //  UI State Transitions
    // ===================================

    /** Настройка без итога: спокойная вода, форма открыта. */
    _showSetup() {
        this.phase = 'setup';
        this.gameId = null;
        this.round = null;
        this.pending = null;
        this.elements.field.dataset.phase = 'setup';

        this._showBoard('odds');
        this._stage('reset');
        this._previewDepth();
        this._setFormShown(true);
        this._lockSetup(false);
        this._renderOdds();
        this._resetActionButton();
    }

    /** Какая из трёх полос сейчас на месте показателей: odds между забросами, round в игре, result после неё. */
    _showBoard(mode) {
        const { odds, roundBar, resultSlot } = this.elements;
        if (mode !== 'result') {
            this.outcome = null;
            this.app.clearResult(resultSlot);
        }
        odds.classList.toggle('is-off', mode !== 'odds');
        odds.inert = mode !== 'odds';
        roundBar.classList.toggle('is-off', mode !== 'round');
    }

    /** Игрок начал готовить следующий заброс: итог прошлого уступает место показателям, вода успокаивается. */
    _dismissResult() {
        if (!this.outcome) return;
        this._showBoard('odds');
        this._stage('reset');
        this._previewDepth();
    }

    /**
     * Заброс в пути: форма ещё на месте, но заперта. arm: с ответом сервера она свернётся. В слоёной раскладке стекло и свет перехода
     * встают на место фона панели уже сейчас (.is-armed в fishing.css) и получают слои, пока идёт запрос: забросу остаётся их сдвинуть.
     */
    _lockSetup(locked, arm = false) {
        const { setupSection, gameConsole } = this.elements;
        setupSection.inert = locked;
        setupSection.classList.toggle('is-locked', locked);
        if (!locked) gameConsole.classList.remove('is-armed');
        else if (arm && this._layout?.layered && !setupSection.classList.contains('hidden') && !this.app._isCalm()) gameConsole.classList.add('is-armed');
    }

    _resetActionButton() {
        this.elements.actionBtn.classList.remove('is-busy');
        this._syncBet();
    }

    /** Одна строка на кнопке, вид обычный. Включена она или нет, решает тот, кто зовёт. */
    _say(text) {
        const { actionBtn, btnText } = this.elements;
        if (!actionBtn) return;
        this._plainButton();
        btnText.textContent = text;
    }

    /** Кнопка без признаков игры: не рука на снасти и не выключена классом. Любая новая подпись проходит здесь и отменяет отложенную. */
    _plainButton() {
        const { actionBtn, btnText } = this.elements;
        clearTimeout(this._hintTimer);
        this._liveKey = null;
        actionBtn.classList.remove('is-live', 'is-quiet', 'is-alert', 'is-off');
        actionBtn.removeAttribute('aria-disabled');
        btnText.classList.remove('is-stacked');
    }

    /**
     * Ход за сервером или за сценой: кнопка выключена и говорит, чего ждём. Выключена классом и aria-disabled, вид тот же:
     * на ней может лежать палец, который только что тянул улов, и его отпускание нужно услышать. Нажатия отсекает фаза игры.
     */
    _sayBusy(text) {
        const { actionBtn } = this.elements;
        if (!actionBtn) return;
        this._say(text);
        actionBtn.disabled = false;
        actionBtn.classList.remove('is-busy');
        actionBtn.classList.add('is-off');
        actionBtn.setAttribute('aria-disabled', 'true');
    }

    /**
     * Ход игрока на воде: кнопка включена и работает как рука на снасти, см. _bindEvents. На ней что делать сейчас и, второй строкой,
     * на что смотреть. lit: нажимать пора, заливка как у обычной кнопки; без него кнопка тихая, как выключенная, но текст читается.
     * alert: тихая кнопка предупреждает, кромка и первая строка красные: леска на пределе.
     * Та же подпись заново не пишется: на подсечке её ставят трижды подряд (событие сцены, запрос, ответ сервера), и каждая запись заново раскладывала
     * и рисовала кнопку под пальцем именно в те кадры, когда на воде встаёт шкала и начинается борьба.
     */
    _sayLive(title, note = '', lit = true, alert = false) {
        const { actionBtn, btnText } = this.elements;
        if (!actionBtn) return;
        const key = `${title}|${note}|${lit}|${alert}`;
        if (key === this._liveKey) {
            // Подпись та же: отменяется только отложенная, как при любой новой
            clearTimeout(this._hintTimer);
            return;
        }
        this._plainButton();
        this._liveKey = key;
        actionBtn.disabled = false;
        actionBtn.classList.remove('is-busy');
        actionBtn.classList.add('is-live');
        actionBtn.classList.toggle('is-quiet', !lit);
        actionBtn.classList.toggle('is-alert', alert);
        btnText.classList.toggle('is-stacked', Boolean(note));
        btnText.innerHTML = note ? `<span class="btn-value">${title}</span><span class="btn-label">${note}</span>` : title;
    }

    // ===================================
    //  Глубина
    // ===================================

    _depthOf(id) {
        return this.config?.depths.find(depth => depth.id === id) || null;
    }

    _depth() {
        return this._depthOf(this.depthId);
    }

    _depthName(id) {
        return this._depthOf(id)?.name || '–';
    }

    _chooseDepth(id) {
        if (this.phase !== 'setup' || this.isProcessing || !this._depthOf(id)) return;
        const changed = id !== this.depthId;
        this.depthId = id;
        try {
            localStorage.setItem(FISHING_DEPTH_KEY, id);
        } catch (error) {
            // Хранилище недоступно: выбор проживёт до закрытия игры
        }
        this._renderDepths();
        if (this.outcome) this._dismissResult();
        else if (changed) this._previewDepth();
        this._renderOdds();
    }

    _renderDepths() {
        this.elements.depths.querySelectorAll('.fishing-depth-btn').forEach((btn) => {
            const active = btn.dataset.depth === this.depthId;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-checked', active ? 'true' : 'false');
        });
    }

    /** Доля забросов глубины, после которых что-то выплачивается: сумма шансов улова с множителем больше нуля. */
    _hitChance(depth) {
        return depth.catches.reduce((sum, item) => sum + (Number(item.multiplier) > 0 ? Number(item.chance) || 0 : 0), 0);
    }

    _topMultiplier(depth) {
        return depth.catches.reduce((top, item) => Math.max(top, Number(item.multiplier) || 0), 0);
    }

    /** Множитель без лишних нулей: 0,3×, 8×, 50×. */
    _multiplierText(value) {
        return this.app.formatMultiplier(value).replace(/,?0+×$/, '×');
    }

    /** Шанс в процентах как у сервера, без округления: шаг таблицы 0,1, сумма шансов набегает без хвоста дробной погрешности. */
    _percentText(value) {
        const number = Math.round((Number(value) || 0) * 1e4) / 1e4;
        return `${String(number).replace('.', ',')}%`;
    }

    // ===================================
    //  Показатели
    // ===================================

    /** Между забросами: как часто выбранная глубина что-то платит и сколько даст самый дорогой её улов с суммы в поле. */
    _renderOdds() {
        const { hit, top, topCurrency, odds } = this.elements;
        if (!hit) return;

        const depth = this._depth();
        const bet = this._betValue();
        // Как на сервере: ставка на множитель, копейки вниз
        const prize = depth && bet > 0 ? bet * this._topMultiplier(depth) : null;
        const hitText = depth ? this._percentText(this._hitChance(depth)) : '–';
        const topText = Number.isFinite(prize) ? this._statAmount(prize) : '–';
        // Без суммы знака валюты рядом с прочерком нет
        const currency = Number.isFinite(prize) ? this.app.currency : '';
        // Те же числа уже стоят и подогнаны: подгонка читает раскладку, а сюда заходят и с итогом игры, когда на воде ещё качается улов
        const key = `${hitText}|${topText}|${currency}`;
        if (key === this._oddsKey) return;
        this._oddsKey = key;

        this._setText(hit, hitText);
        this._setText(top, topText);

        if (topCurrency.dataset.currency !== currency) {
            topCurrency.dataset.currency = currency;
            topCurrency.innerHTML = currency ? this.app.currencyGlyph(currency) : '';
        }
        if (!this._fitBar(odds) && Math.abs(prize) >= 1000) {
            this._setText(top, this.app.formatCompact(prize));
            this._fitBar(odds);
        }
    }

    /** В игре: ставка и глубина, которые уже у сервера. Об улове только то, что он на крючке: вместо прочерка пустое место под улов со знаком вопроса. */
    _renderRound() {
        const { roundBet, roundClass } = this.elements;
        if (!roundBet || !this.round) return;

        this._fillRound(this.betAmount, this.currency, this.round.depth);
        // Место под улов постоянной ширины и в свою колонку входит всегда: подгонка полосы на подсечке не нужна
        const hooked = this.round.strength != null;
        this._setText(roundClass, hooked ? '?' : '–');
        roundClass.classList.toggle('is-hooked', hooked);
    }

    /**
     * Ставка и глубина в полосе игры. Пишутся и подгоняются, только когда сменились: подгонка читает раскладку страницы, а в момент заброса
     * и подсечки лишняя раскладка стоит кадра. Полосу заполняет уже нажатие «Поставить», пока она скрыта, см. _startRound.
     */
    _fillRound(bet, currency, depthId) {
        const { roundBar, roundBet, roundCurrency, roundDepth } = this.elements;
        if (!roundBet) return;
        const depthName = this._depthName(depthId);
        const key = `${bet}|${currency}|${depthName}`;
        if (key === this._roundKey) return;
        this._roundKey = key;

        this._setText(roundBet, this._statAmount(bet));
        if (roundCurrency.dataset.currency !== currency) {
            roundCurrency.dataset.currency = currency;
            roundCurrency.innerHTML = this.app.currencyGlyph(currency);
        }
        this._setText(roundDepth, depthName);
        if (!this._fitBar(roundBar) && Math.abs(bet) >= 1000) {
            this._setText(roundBet, this.app.formatCompact(bet));
            this._fitBar(roundBar);
        }
    }

    /** Сумма в показателях: длинная короткой записью, обе вниз. */
    _statAmount(value) {
        return Math.abs(value) < FISHING_STAT_LIMIT ? this.app.formatAmount(value) : this.app.formatCompact(value);
    }

    /** Цифра меняется на месте: textContent пересоздавал бы текстовый узел, даже если число то же. Прочерк на месте значения тихий, .is-blank. */
    _setText(el, text) {
        el.classList.toggle('is-blank', text === '–');
        const node = el.firstChild;
        if (node?.nodeType !== Node.TEXT_NODE || node.nextSibling) el.textContent = text;
        else if (node.data !== text) node.data = text;
    }

    /** Длинное значение не наезжает на соседей: шрифт полосы идёт вниз по шкале. Возвращает, вошло ли всё. */
    _fitBar(bar) {
        const values = [...bar.querySelectorAll('.kpi-value')];
        const crowded = () => values.some(el => el.scrollWidth > el.clientWidth);
        bar.classList.remove('is-tight', 'is-tighter');
        if (crowded()) bar.classList.add('is-tight');
        if (crowded()) bar.classList.add('is-tighter');
        return !crowded();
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
    //  «Что ловится»
    // ===================================

    /** Шторка с таблицей улова. Открывается на глубине, выбранной в форме, выбор в форме не меняет. */
    _openSheet() {
        const { sheetLayer, sheet, screen } = this.elements;
        if (!this.config || !sheetLayer.classList.contains('hidden')) return;

        this._sheetReturn = document.activeElement;
        this._renderSheet(this.depthId);
        sheetLayer.classList.remove('hidden', 'is-closing');
        screen.inert = true;
        sheet.focus({ preventScroll: true });
    }

    _closeSheet() {
        const { sheetLayer, screen } = this.elements;
        if (!sheetLayer || sheetLayer.classList.contains('hidden') || sheetLayer.classList.contains('is-closing')) return;

        screen.inert = false;
        const done = () => {
            sheetLayer.classList.add('hidden');
            sheetLayer.classList.remove('is-closing');
        };
        if (this.app._isCalm()) {
            done();
        } else {
            // Столько длится уход шторки в fishing.css
            sheetLayer.classList.add('is-closing');
            setTimeout(done, FISHING_SHEET_OUT_MS);
        }
        if (this._sheetReturn?.isConnected) this._sheetReturn.focus({ preventScroll: true });
        this._sheetReturn = null;
    }

    _renderSheet(depthId) {
        const { sheetTabs, sheetLead, sheetList } = this.elements;
        const depth = this._depthOf(depthId) || this._depth();
        if (!depth) return;
        this._sheetDepth = depth.id;

        sheetTabs.querySelectorAll('.fishing-sheet-tab').forEach((tab) => {
            const active = tab.dataset.depth === depth.id;
            tab.classList.toggle('active', active);
            tab.setAttribute('aria-selected', active ? 'true' : 'false');
            tab.tabIndex = active ? 0 : -1;
        });

        // Число не отрывается от предлога: между ними неразрывный пробел. Время до поклёвки здесь не пишется: владелец счёл его лишним
        const glue = String.fromCharCode(160);
        sheetLead.innerHTML = `Выплата в${glue}<span class="fishing-sheet-hit">${this._percentText(this._hitChance(depth))}</span> забросов`;

        const escape = text => this.app._escapeHtml(String(text));
        sheetList.setAttribute('aria-label', depth.name);
        sheetList.innerHTML = depth.catches.map((item) => {
            // Номер плитки в листе картинок; улова в листе нет: остаётся заглушка
            const tile = FISHING_TABLE_ART.ids.indexOf(item.id);
            const paid = Number(item.multiplier) > 0;
            return `
                <div class="fishing-catch${paid ? '' : ' is-empty'}" data-catch="${escape(item.id)}">
                    <span class="fishing-catch-art${tile < 0 ? '' : ' is-drawn'}"${tile < 0 ? '' : ` style="--art: ${tile}"`}></span>
                    <span class="fishing-catch-text">
                        <span class="fishing-catch-name">${escape(item.name)}</span>
                        <span class="fishing-catch-class">${paid ? escape(FISHING_CLASS_WORDS[item.class] || '') : 'без выплаты'}</span>
                    </span>
                    <span class="fishing-catch-chance">${this._percentText(item.chance)}</span>
                    <span class="fishing-catch-mult">${this._multiplierText(item.multiplier)}</span>
                </div>
            `;
        }).join('');
        sheetList.scrollTop = 0;
    }

    /** Стрелки ходят по вкладкам глубин, как положено списку вкладок. */
    _handleTabKey(event) {
        if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        const tabs = [...this.elements.sheetTabs.querySelectorAll('.fishing-sheet-tab')];
        const at = tabs.findIndex(tab => tab.dataset.depth === this._sheetDepth);
        const next = tabs[(at + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
        if (!next) return;
        event.preventDefault();
        this._renderSheet(next.dataset.depth);
        next.focus();
    }

    _handleKey(event) {
        if (event.key === 'Escape') this._closeSheet();
    }

    // ===================================
    //  Сумма ставки
    // ===================================

    /** Между забросами кнопка показывает сумму из поля ввода, а причина отказа лежит в самом поле. */
    _syncBet() {
        const { betInput, actionBtn, btnText, quickBets, btnHalf, btnDouble } = this.elements;
        if (!betInput || !this.amount) return;

        const value = this._betValue();
        // Сумма изменилась после итога: игрок уже готовит следующий заброс
        if (this.outcome && value !== this.outcome.bet) this._dismissResult();
        this._renderOdds();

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
            this._plainButton();
            btnText.innerHTML = filled ? `Поставить ${this._buttonAmount(value)} ${glyph}` : 'Поставить';
            actionBtn.disabled = Boolean(problem) || !this._depth();
        }

        // То, что сейчас не сработает, видно до нажатия
        btnHalf.disabled = most < info.min_bet || (filled && value <= info.min_bet);
        btnDouble.disabled = most < info.min_bet || (filled && value >= most);

        const preset = info.presets.includes(value);
        quickBets.querySelectorAll('.fishing-quick-bet-btn').forEach((chip) => {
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

    /** То, что зрячий игрок видит на воде, диктор читает один раз. */
    _announce(text) {
        if (this.elements.announcer) this.elements.announcer.textContent = text;
    }

    /**
     * Исход «вытащил», который ещё не дошёл до сервера: request это запрос finish с game_id, null стирает запись. Лежит в памяти
     * и в хранилище браузера, пока сервер не ответил на итог или игра не закрылась: так он переживает и уход с экрана, и закрытие приложения.
     */
    static keepUnsent(request) {
        FishingGame._unsent = request ? String(request.game_id) : null;
        try {
            if (request) localStorage.setItem(FISHING_UNSENT_KEY, JSON.stringify({ game_id: request.game_id, outcome: 'landed' }));
            else localStorage.removeItem(FISHING_UNSENT_KEY);
        } catch (error) {
            // Хранилище недоступно: исход проживёт до закрытия приложения
        }
    }

    /** Был ли улов этой игры вытащен раньше, чем об этом узнал сервер. Запись о другой игре устарела и стирается. */
    static unsentFor(gameId) {
        let kept = FishingGame._unsent;
        if (!kept) {
            try {
                const record = JSON.parse(localStorage.getItem(FISHING_UNSENT_KEY) || 'null');
                if (record?.outcome === 'landed' && record.game_id) kept = String(record.game_id);
            } catch (error) {
                // Хранилище недоступно или запись испорчена: сохранённого исхода нет
            }
        }
        if (kept && kept === String(gameId)) return true;
        if (kept) FishingGame.keepUnsent(null);
        return false;
    }
}

FishingGame._unsent = null;
