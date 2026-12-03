// =============================================
//  MINES GAME - Mountable Module
//  Для встраивания в общую WebApp. Валюта выбирается перед игрой
//  и закрепляется за ней до конца.
// =============================================

const MINES_API_URL = window.location.origin;
const MINES_DEFAULT_GRID = 5;          // такое поле стоит на экране, пока не пришли правила с сервера
const MINES_COUNT_SKELETON = 7;        // и столько пустых кнопок вместо вариантов числа мин
const MINES_BIG_WIN_MULTIPLIER = 10;   // с этого множителя выигрыш считается большим, порог общий для игр

// Кнопка стоит на одном месте, а действие под пальцем меняется: быстрые нажатия не ставят деньги незаметно
const MINES_NEW_GAME_GUARD_MS = 600;
const MINES_START_GUARD_MS = 400;

// Движение поля. Сами анимации в mines.css, отсюда только задержки, счёт цифр и рост поля
const MINES_FLIP_OUT_MS = 120;
const MINES_SLOW_MS = 320;
const MINES_PRESS_HOLD_MS = 60;
const MINES_WAIT_AFTER_MS = 500;       // обычный ответ по сети обгоняет свет плитки: обводка не мигает на каждом ходу
const MINES_BREATH_AFTER_MS = 200;     // --dur: дыхание начинается, когда свет уже загорелся
const MINES_DEAL_STEP_MS = 20;
const MINES_RAIN_MARKS = 16;
const MINES_RAIN_MS = 1200;
const MINES_RAIN_FALL_MS = 800;
const MINES_EASE_IN = 'cubic-bezier(0.5, 0, 1, 0.6)'; // то же, что --mines-ease-in: плашка уходит с ускорением

// Взрыв играет настоящий стикер мины из бота: 60 кадров в секунду, на кадре 71 она лопается
const MINES_BLAST_SRC = '/static/assets/tgs/exploding-mine.tgs';
const MINES_BLAST_FPS = 60;
const MINES_BLAST_BOOM_FRAME = 71;
const MINES_BLAST_FUSE_MS = 180;       // от ответа сервера до удара: фитиль прогорает ускоряясь
const MINES_BLAST_IN_MS = 60;          // стикер проявляется вместо сдутой плитки
const MINES_BLAST_GROW_MS = 200;       // с ударом вырастает из предмета в огонь, столько же гаснет в конце
const MINES_BLAST_FADE_MS = 280;       // от удара до начала гашения, кадр 88: огонь прошёл, дым за ним держать незачем
const MINES_BLAST_SPAN = 3.6;          // сторона стикера в ширинах ячейки: огонь выходит на соседние плитки
const MINES_BLAST_ITEM = 464 / 512;    // сторона assets/mines/mine.svg в долях стикера: кадр 0 ложится на предмет точка в точку
const MINES_BLAST_ITEM_X = 16 / 464;   // и центр стикера от центра предмета в долях стороны предмета
const MINES_BLAST_ITEM_Y = -12 / 464;
const MINES_BLAST_BALL = 0.44;         // радиус огня в долях стикера
const MINES_BLAST_MS = MINES_BLAST_FUSE_MS + MINES_BLAST_FADE_MS + MINES_BLAST_GROW_MS;
const MINES_BLAST_FUSE_STEP_MS = 1000 / 90; // фитиль пролетает 71 кадр за 180 мс в размер предмета: чаще глаз не различит
const MINES_BLAST_START = 0.8 / (MINES_BLAST_SPAN * MINES_BLAST_ITEM); // с чего огонь растёт, в долях своей стороны: предмет это 80% ширины ячейки, --mines-mine-size
const MINES_BLAST_GROW_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'; // то же, что --ease. Отсюда только размеры кадров на листе: раскладка не должна зависеть от токена, листы собраны заранее
const MINES_BLAST_SHEET_SIDE = 4096;   // больше не везде возможно: сторона текстуры и предел холста на iOS
const MINES_BLAST_GUTTER = 1;          // пустой пиксель вокруг кадра: соседний не попадёт на край при сглаживании
const MINES_BLAST_BOX_MARGIN = 2;      // запас к границам кадра: при другой плотности сглаживание выходит чуть дальше
const MINES_BLAST_BOOK_BYTES = 44 * 1024 * 1024; // потолок памяти на кадры: на телефонах вплоть до 412 при плотности 3,5 кадры пиксель в пиксель, больше только там, где экран необычно велик
// Где на кадрах стикера есть пиксели, в тысячных его стороны: левый, верхний, правый, нижний край. Остальное пусто и памяти не занимает
const MINES_BLAST_FUSE_BOX = [77, 74, 981, 915];
const MINES_BLAST_FIRE_BOXES = [       // кадры с 71 по 95: дальше огонь прозрачнее 5%, и до конца стоит последний
    [104, 76, 838, 897], [104, 68, 850, 897], [95, 61, 866, 897], [83, 52, 884, 897], [70, 44, 900, 897],
    [56, 37, 917, 897], [44, 29, 933, 897], [31, 22, 951, 897], [17, 14, 968, 911], [4, 5, 986, 923],
    [74, 106, 909, 935], [58, 94, 923, 948], [41, 88, 927, 953], [25, 88, 927, 953], [43, 88, 927, 953],
    [28, 88, 944, 953], [11, 82, 966, 953], [0, 76, 927, 953], [62, 70, 927, 953], [62, 65, 927, 963],
    [62, 61, 927, 977], [62, 58, 927, 992], [62, 55, 933, 953], [62, 53, 945, 953], [55, 52, 956, 953],
];
const MINES_BOOK_KEEP_MS = 60000;
const MINES_BAKE_GAP_MS = 40;
// Готовые листы кадров, devtools/bake-blast.mjs. Берётся ближайший не меньше кадра на экране: 624 это 393 при плотности 2,75, 689 это 376 при 3,25
const MINES_BLAST_FILES = '/static/assets/webm/mines-blast-';
const MINES_BLAST_FILE_SIDES = [482, 624, 689, 840];
const MINES_AFTER_FRAME_MS = 50;       // скрытая вкладка не рисует кадров: партия всё равно доходит до конца
const MINES_BOOK_WAIT_MS = 1500;       // столько от входа файлу даётся фора, дальше рядом с ним собирается стикер
const MINES_BLAST_HOLD_MS = 1500;      // мина пришла раньше кадров и стикера: столько ждём огонь, плитка остаётся утопленной, как при долгом ответе

// Что поле делает после удара
const MINES_KNOCK_MS = 360;            // сетка отходит от взрыва и быстро успокаивается
const MINES_LIT_MS = 440;              // свет на ячейке
const MINES_HIT_MS = 300;              // толчок уже открытого алмаза рядом с миной
const MINES_HIT_PUSH_PX = 8;
const MINES_TILE_PUSH_PX = 8;          // насколько смещается сдутая плитка
const MINES_LIGHT_STEP_MS = 24;        // красный свет доходит до соседа, шаг на ширину ячейки
const MINES_LIGHT_REACH = 3.4;         // дальше стольких ячеек света нет
const MINES_WAVE_START_MS = 40;        // волна открытия трогается вслед за светом
const MINES_WAVE_STEP_MS = 46;         // и идёт от мины по расстоянию, шаг на ширину ячейки
const MINES_LOST_RESULT_MS = 280;      // итог на панели после удара: пик огня уже прошёл

// Вывод: волна идёт снизу, от кнопки «Забрать», и немного расходится от середины ряда
const MINES_WON_ROW_MS = 64;
const MINES_WON_SIDE_MS = 14;
const MINES_WON_RESULT_MS = 140;
const MINES_WON_NEXT_MS = 20;          // остальные ряды готовятся сразу после первого кадра волны

const MINES_WAVE_LEAD_MS = 60;         // за столько до своего момента ячейка готовится к волне
const MINES_SETTLE_MS = 900;           // к этому моменту все движения конца партии уже закончились
const MINES_LOCK_MS = 100;             // поле гаснет для нажатий уже после первого кадра конца партии

// Открытие алмаза. Ответ сервера это момент 0, сами анимации в mines.css, отсюда только состав бликов, лесенка и уборка
const MINES_OPEN_MS = 700;             // столько живут клинья плитки и блики, потом их нет в разметке
const MINES_OPEN_STAGGER_MS = 45;      // ответы пришли пачкой: ячейки раскрываются лесенкой
const MINES_OPEN_STAGGER_MAX_MS = 180; // но не позже этого, поэтому серия нажатий не копится
const MINES_OPEN_HALO_MS = 460;
const MINES_OPEN_MOTE_MS = 420;
const MINES_OPEN_HEAT_FULL = 30;       // при таком множителе свет открытия самый сильный
const MINES_OPEN_STARS = [             // блики у алмаза: x и y в его квадрате, размер, задержка
    [18, 14, 52, 90],
    [96, 34, 30, 170],
    [72, 76, 22, 240],
];
const MINES_FIGURES_LAG_MS = 70;       // цифры откликаются, когда алмаз уже выходит из света
const MINES_SUM_LIMIT = 1e7;           // с этой суммы табло и кнопка пишут её коротко
const MINES_SUM_LIMIT_TIGHT = 1e5;     // две суммы табло не входят в один ряд: коротко уже с этой
const MINES_REVEAL_TIMEOUT_MS = 15000; // ответа нет так долго: ячейку снова можно нажать

const MINES_CLOSE_MS = 340;            // новая партия: столько плашки ложатся обратно поверх лунок
const MINES_CELL_VARS = ['--d', '--count-d', '--hit-d', '--mine-at'];

// Предметы стоят в mines.css фоном, а фон грузится, когда уже нужен: файлы берутся заранее, иначе первая открытая ячейка стоит пустой
const MINES_ITEM_FILES = ['/static/assets/mines/gem.svg', '/static/assets/mines/mine.svg'];

class MinesGame {
    /**
     * @param {AdvanceIrisApp} appInstance - ссылка на главное приложение
     */
    constructor(appInstance) {
        this.app = appInstance;
        this.tg = appInstance.tg;

        // Состояние
        this.config = null;           // правила с сервера: размер поля, варианты числа мин
        this.gameId = null;
        this.currency = appInstance.currency;  // валюта текущей игры
        this.phase = 'loading';      // loading | unavailable | setup | playing | ended
        this.minesCount = null;
        this.betAmount = 10;
        this.currentMultiplier = 1.0;
        this.potentialPayout = 0;
        this.revealedCells = new Set();   // открытые алмазы
        this.gridData = null;         // полная сетка (после окончания)
        this.multipliersPreview = [];
        this.nextStep = null;         // что даст следующий алмаз: множитель и сумма из ответа сервера
        this.mounted = false;

        // Служебное
        this._gridSize = null;
        this._calm = false;           // меньше движения или слабое устройство
        this._starting = false;
        this._cashingOut = false;
        this._ignoreActionUntil = 0;  // палец ещё жмёт прежнее действие: кнопка под ним уже другая
        this._stateRequest = 0;       // ответ на устаревший запрос состояния не применяется
        this._timers = new Set();
        this._figuresFrame = 0;
        this._figuresShown = null;    // счёт идёт: цифры, что сейчас на экране
        this._multiplierBump = null;
        this._ease = '';
        this._nextOpenAt = 0;         // раньше этого момента следующая ячейка не раскроется
        this._blastAnim = null;       // стикер взрыва, собирается заранее
        this._blastBook = null;       // его кадры готовыми картинками: когда они есть, стикера уже нет
        this._blastComing = null;     // готов огонь: кадры или стикер, либо отказали оба
        this._blastHold = false;      // мина ждёт огонь
        this._hurrySticker = null;
        this._blastFrame = 0;
        this._blastMotion = [];
        this._tileMotion = [];        // сдувание плиток держит конец движения, пока плитки не убраны
        this._sumLimit = MINES_SUM_LIMIT;
        this._fittedShape = null;     // для какой формы чисел табло уже подогнано
        this._rulerPlaces = null;     // куда прокручивается лента на каждом шаге
        this._onResize = () => { this._rulerPlaces = null; };

        // DOM
        this.elements = {};
    }

    // ===================================
    //  Lifecycle
    // ===================================

    mount(container) {
        if (this.mounted) return;
        this.mounted = true;
        this._calm = this.app.perfLow || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        container.innerHTML = this._generateHTML();
        this._cacheElements(container);
        this._bindEvents();

        // Обновляем UI
        this._renderGrid(MINES_DEFAULT_GRID);
        this._applyCurrency(true);

        // Поле рисуется по правилам с сервера, заодно восстанавливается активная игра
        this._loadState();
        this._warmEnding();
        this._itemImages = MINES_ITEM_FILES.map(src => Object.assign(new Image(), { src }));

        // Партия могла восстановиться раньше шрифта: ширины цифр надо мерить заново
        document.fonts?.ready.then(() => {
            if (!this.mounted) return;
            this._rulerPlaces = null;
            this._fitFigures();
        });
        window.addEventListener('resize', this._onResize);
    }

    unmount() {
        if (!this.mounted) return;
        this.mounted = false;
        window.removeEventListener('resize', this._onResize);

        this._clearTimers();
        this._stopFigures();
        this._stopBlast();
        if (this._blastAnim) this.app._destroyAnimation(this._blastAnim);
        this._blastAnim = null;
        this._hurrySticker = null;
        this._keepBook();
        this.amount?.destroy();

        // Показываем таб-бар обратно
        if (this.app.el.tabBar) {
            this.app.el.tabBar.classList.remove('hidden');
        }

        // Незавершённая игра остаётся на сервере и снова закрепит валюту при возврате
        this.app.unlockCurrency();
        this.elements = {};
    }

    /** Таймер, который снимается при новой партии и при уходе с экрана. */
    _later(callback, delay) {
        const timer = setTimeout(() => {
            this._timers.delete(timer);
            callback();
        }, delay);
        this._timers.add(timer);
    }

    _clearTimers() {
        this._timers.forEach(clearTimeout);
        this._timers.clear();
    }

    /**
     * Конец партии готовится заранее: сеть и разбор кадров не должны попасть на момент взрыва. Огонь есть всегда: кадры из готового листа, иначе живой стикер.
     * Файлу даётся фора: успел к MINES_BOOK_WAIT_MS, и стикер не нужен. Не успел: стикер собирается в тишине рядом с загрузкой и ждёт в скрытом месте, поздний файл его заменит.
     * Файл отказал: сам стикер рисует кадры. Удар и свет без огня только при отказе обоих. Утки итога собирает app.
     */
    async _warmEnding() {
        if (this._calm) return;
        const entered = performance.now();
        let ready;
        this._blastComing = new Promise(done => { ready = done; });
        await new Promise(done => this.app._whenIdle(done));
        if (!this.mounted) return;
        if (this._takeBook()) {
            ready();
            return;
        }

        let sticker = null;
        const startSticker = () => {
            sticker ??= this._buildSticker().then((anim) => {
                if (anim) ready();
                return anim;
            });
            return sticker;
        };
        this._hurrySticker = startSticker;
        const lead = setTimeout(startSticker, Math.max(0, MINES_BOOK_WAIT_MS - (performance.now() - entered)));
        const loaded = await this._loadBook();
        clearTimeout(lead);
        if (!this.mounted) return;
        if (loaded) {
            this._dropSticker();
            ready();
            return;
        }

        const anim = await startSticker();
        ready();
        if (anim && this.mounted) this._bakeBlast(anim);
    }

    /**
     * Стикер собирается в скрытом месте, первая за сеанс сборка ждёт тишину. За это время могли прийти кадры: тогда он не нужен.
     * Контейнер свой: уничтожаясь, Lottie очищает его целиком и вместе с ним снёс бы холст кадров.
     */
    async _buildSticker() {
        if (!this.mounted) return null;
        const box = document.createElement('div');
        box.className = 'mines-blast-live';
        this.elements.blast.appendChild(box);
        const anim = await this.app.playTgsAnimation(box, MINES_BLAST_SRC, { loop: false, autoplay: false });
        if (anim && !anim.isLoaded) await new Promise(done => anim.addEventListener('DOMLoaded', done));
        if (!anim || !this.mounted || this._blastBook) {
            if (anim) this.app._destroyAnimation(anim);
            box.remove();
            return null;
        }
        this._blastAnim = anim;
        return anim;
    }

    _dropSticker() {
        if (this._blastAnim) this.app._destroyAnimation(this._blastAnim);
        this._blastAnim = null;
        this.elements.blast?.querySelector('.mines-blast-live')?.remove();
    }

    /**
     * Мина пришла раньше кадров и стикера: огонь важнее мгновенности. Стикер собирается сразу, плитка остаётся утопленной, как при долгом ответе сервера.
     * Ждёт не дольше MINES_BLAST_HOLD_MS, потом удар и свет.
     */
    async _holdBlast(blow) {
        this._ignoreActionUntil = performance.now() + MINES_BLAST_HOLD_MS + MINES_NEW_GAME_GUARD_MS;
        this._blastHold = true;
        this._hurrySticker?.();
        await Promise.race([this._blastComing, new Promise(done => setTimeout(done, MINES_BLAST_HOLD_MS))]);
        this._blastHold = false;
        blow();
    }

    /**
     * Кадры из готового листа: на устройстве ничего не рисуется, разбор идёт вне главного потока, поэтому стикер с его семьюстами узлами не нужен и кадры есть
     * уже на первом ходу. Лист ложится на холст пиксель в пиксель с экраном: сторона совпала, как есть, иначе с пересчётом каждого кадра в его границах.
     * Файл не пришёл, браузер не умеет или кадр крупнее самого большого листа: false, кадры соберёт стикер.
     */
    async _loadBook() {
        const width = this.elements.grid.firstElementChild?.offsetWidth;
        const dpr = window.devicePixelRatio || 1;
        const size = Math.round(width * MINES_BLAST_SPAN);
        const art = Math.round(size * dpr);
        const side = MINES_BLAST_FILE_SIDES.find(item => item >= art);
        if (!side || !window.createImageBitmap || navigator.connection?.saveData) return false;

        let sheet = null;
        try {
            const response = await fetch(versioned(`${MINES_BLAST_FILES}${side}.webp`), { priority: 'low' });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            sheet = await createImageBitmap(await response.blob());
            await this.app._whenQuiet();
            if (!this.mounted) return false;

            const plan = this._planBook(art);
            const source = side === art ? plan : this._planBook(side);
            const canvas = this._bookCanvas(plan, dpr);
            const pen = canvas.getContext('2d');
            pen.imageSmoothingEnabled = side !== art;
            pen.imageSmoothingQuality = 'high';
            plan.pages.forEach((page, index) => {
                const from = source.pages[index];
                const scaleX = page.w / page.spanX;
                const scaleY = page.h / page.spanY;
                pen.save();
                pen.beginPath();
                pen.rect(page.x, page.y, page.w, page.h);
                pen.clip();
                pen.drawImage(sheet, from.x, from.y, from.w, from.h,
                    page.x + (from.left * art / side - page.left) * scaleX,
                    page.y + (from.top * art / side - page.top) * scaleY,
                    from.spanX * art / side * scaleX,
                    from.spanY * art / side * scaleY);
                pen.restore();
            });
            this._openBook(plan, canvas, width);
            return true;
        } catch (error) {
            return false;
        } finally {
            sheet?.close();
        }
    }

    /** Пиксель холста это пиксель экрана, размер слоя равен памяти холста. При целой плотности размер тоже целый: округление раскладки не растянет кадры. */
    _bookCanvas(plan, dpr) {
        const canvas = document.createElement('canvas');
        const whole = (pixels) => Number.isInteger(dpr) ? Math.ceil(pixels / dpr) * dpr : pixels;
        canvas.width = whole(plan.width);
        canvas.height = whole(plan.height);
        canvas.style.width = `${canvas.width / dpr}px`;
        canvas.style.height = `${canvas.height / dpr}px`;
        return canvas;
    }

    /**
     * Кадры взрыва рисуются заранее, по одному в тишине, самим стикером из бота. Запасной путь, когда листа нет. Готово: семьсот узлов SVG убираются.
     * Не успело или не вышло: взрыв идёт стикером по кадрам.
     */
    async _bakeBlast(anim) {
        const { blast, grid } = this.elements;
        const svg = blast.querySelector('svg');
        const width = grid.firstElementChild?.offsetWidth;
        if (!svg || !width) return;

        const dpr = window.devicePixelRatio || 1;
        const size = Math.round(width * MINES_BLAST_SPAN);
        const art = Math.round(size * dpr);
        const plan = this._planBook(art);
        const canvas = this._bookCanvas(plan, dpr);
        const pen = canvas.getContext('2d');

        try {
            for (const page of plan.pages) {
                // Редко и только в тишине: кадр стоит несколько миллисекунд главного потока, нажатия и переходы важнее
                await new Promise(done => setTimeout(done, MINES_BAKE_GAP_MS));
                await this.app._whenQuiet();
                if (!this.mounted) return;
                await this._bakeFrame(anim, svg, pen, page, art);
                if (!this.mounted) return;
            }
        } catch (error) {
            console.error('[Mines] Blast frames:', error);
            return;
        }

        this._dropSticker();
        this._openBook(plan, canvas, width);
    }

    /**
     * Кадры готовы: взрыв листает картинки на компоновщике, без работы главного потока. Холст сразу встаёт своим слоем за нулевой прозрачностью, класс .has-book:
     * в момент удара нет ни новых слоёв, ни загрузки большой текстуры, ни растра перед первым кадром огня.
     */
    _openBook(plan, canvas, width) {
        const { blast } = this.elements;
        const dpr = window.devicePixelRatio || 1;
        const size = Math.round(width * MINES_BLAST_SPAN);
        const art = Math.round(size * dpr);
        const box = document.createElement('div');
        box.className = 'mines-blast-sheet';
        box.style.width = `${art / dpr}px`;
        box.style.height = `${art / dpr}px`;
        box.appendChild(canvas);
        blast.appendChild(box);
        blast.style.width = `${size}px`;
        blast.style.height = `${size}px`;
        blast.classList.add('has-book');

        // Окно размером со стикер сжимается до границ кадра, холст под ним встаёт так, чтобы в окно попал нужный кадр, и обратно растягивается
        const steps = (read) => {
            const keys = plan.pages.map(page => ({ offset: page.at / MINES_BLAST_MS, transform: read(page), easing: 'step-end' }));
            return [{ ...keys[0], offset: 0 }, ...keys.slice(1), { ...keys.at(-1), offset: 1 }];
        };
        this._blastBookWidth = width;
        this._blastBook = {
            box,
            canvas,
            art,
            size,
            frame: steps(({ left, top, spanX, spanY }) => `translate(${left / dpr}px, ${top / dpr}px) scale(${spanX / art}, ${spanY / art})`),
            flip: steps(({ x, y, w, h }) => `scale(${art / w}, ${art / h}) translate(${-x / dpr}px, ${-y / dpr}px)`),
        };
    }

    /**
     * Какие кадры заготовить и где на холсте они лежат. Мельче экрана только то, где разницы нет: пока огонь растёт из предмета, он и на экране
     * мельче, а когда гаснет, почти прозрачен. Кадры идут строками, высокие к высоким, поэтому места между ними почти не пропадает.
     * Зависит только от стороны: так же раскладывает кадры сборка листов, devtools/bake-blast.mjs.
     */
    _planBook(art) {
        const start = MINES_BLAST_START;
        const clock = new Animation(new KeyframeEffect(null, null, { duration: MINES_BLAST_GROW_MS, easing: MINES_BLAST_GROW_EASE }), null);
        const eased = (time) => {
            clock.currentTime = time;
            return clock.effect.getComputedTiming().progress ?? 1;
        };
        const frameMs = 1000 / MINES_BLAST_FPS;
        const fadeAt = MINES_BLAST_FUSE_MS + MINES_BLAST_FADE_MS;
        const pages = [];
        for (let at = 0; at < MINES_BLAST_FUSE_MS; at += MINES_BLAST_FUSE_STEP_MS) pages.push({ at, box: MINES_BLAST_FUSE_BOX, scale: start });
        MINES_BLAST_FIRE_BOXES.forEach((box, index) => {
            const at = MINES_BLAST_FUSE_MS + index * frameMs;
            const grown = start + (1 - start) * eased(at + frameMs - MINES_BLAST_FUSE_MS);
            const shown = at < fadeAt ? 1 : 1 - eased(at - fadeAt);
            const scale = Math.min(grown, 0.5 + shown);
            // Почти в размер: памяти не сэкономит, а лишнее растяжение замылит картинку
            pages.push({ at, box, scale: scale > 0.95 ? 1 : scale });
        });

        const pixels = pages.reduce((sum, { box, scale }) => sum + (box[2] - box[0]) * (box[3] - box[1]) * (art * scale / 1000) ** 2, 0);
        const fit = Math.min(1, Math.sqrt(MINES_BLAST_BOOK_BYTES / 4 / pixels));
        for (const page of pages) {
            const { box, scale } = page;
            page.left = Math.max(0, Math.floor(box[0] * art / 1000) - MINES_BLAST_BOX_MARGIN);
            page.top = Math.max(0, Math.floor(box[1] * art / 1000) - MINES_BLAST_BOX_MARGIN);
            page.spanX = Math.min(art, Math.ceil(box[2] * art / 1000) + MINES_BLAST_BOX_MARGIN) - page.left;
            page.spanY = Math.min(art, Math.ceil(box[3] * art / 1000) + MINES_BLAST_BOX_MARGIN) - page.top;
            page.w = Math.ceil(page.spanX * scale * fit);
            page.h = Math.ceil(page.spanY * scale * fit);
        }

        // Кадры идут строками, высокие к высоким, мелкие заполняют остатки строк. Ширина холста подбирается перебором: так пропадает десятая часть, а не четверть
        const order = [...pages].sort((a, b) => b.h - a.h);
        const lay = (limit) => {
            const rows = [];
            for (const page of order) {
                let row = rows.find(({ x }) => x + page.w + MINES_BLAST_GUTTER <= limit);
                if (!row) {
                    const last = rows.at(-1);
                    row = { x: MINES_BLAST_GUTTER, y: last ? last.y + last.h + MINES_BLAST_GUTTER : MINES_BLAST_GUTTER, h: page.h };
                    rows.push(row);
                }
                page.x = row.x;
                page.y = row.y;
                row.x += page.w + MINES_BLAST_GUTTER;
            }
            const last = rows.at(-1);
            return { width: Math.max(...rows.map(({ x }) => x)), height: last.y + last.h + MINES_BLAST_GUTTER };
        };
        let best = null;
        for (let limit = Math.max(...pages.map(({ w }) => w)) + 2 * MINES_BLAST_GUTTER; limit <= MINES_BLAST_SHEET_SIDE; limit += 16) {
            const { width, height } = lay(limit);
            if (height <= MINES_BLAST_SHEET_SIDE && (!best || width * height < best.width * best.height)) best = { width, height, limit };
        }
        const { width, height } = lay(best.limit);
        return { pages, width, height };
    }

    /**
     * Готовые кадры занимают память видеокарты, но и рисуются не мгновенно. Ушли с экрана: они ждут минуту, игрок часто возвращается.
     * Не вернулся: память освобождается.
     */
    _keepBook() {
        const book = this._blastBook;
        if (!book) return;
        this._blastBook = null;
        const kept = { book, width: this._blastBookWidth, dpr: window.devicePixelRatio };
        kept.timer = setTimeout(() => {
            book.canvas.width = 0;
            if (MinesGame._keptBook === kept) MinesGame._keptBook = null;
        }, MINES_BOOK_KEEP_MS);
        MinesGame._keptBook = kept;
    }

    _takeBook() {
        const kept = MinesGame._keptBook;
        if (!kept) return false;
        const { blast, grid } = this.elements;
        const lost = kept.book.canvas.getContext('2d').isContextLost?.();
        if (lost || kept.width !== grid.firstElementChild?.offsetWidth || kept.dpr !== window.devicePixelRatio) return false;
        clearTimeout(kept.timer);
        MinesGame._keptBook = null;
        blast.append(kept.book.box);
        blast.classList.add('has-book');
        this._blastBook = kept.book;
        this._blastBookWidth = kept.width;
        return true;
    }

    /** Один кадр стикера картинкой: тот же SVG, что на странице, только нарисован один раз. */
    async _bakeFrame(anim, svg, pen, { at, x, y, w, h, left, top, spanX, spanY }, art) {
        const scaleX = w / spanX;
        const scaleY = h / spanY;
        const side = Math.ceil(art * Math.max(scaleX, scaleY));
        anim.goToAndStop(this._blastFrameAt(at), true);
        svg.setAttribute('width', side);
        svg.setAttribute('height', side);
        const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
        try {
            const image = new Image();
            image.src = url;
            await image.decode();
            pen.save();
            pen.beginPath();
            pen.rect(x, y, w, h);
            pen.clip();
            pen.drawImage(image, x - left * scaleX, y - top * scaleY, art * scaleX, art * scaleY);
            pen.restore();
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    /** Идут ли сейчас кадры: в это время заранее готовить ничего не надо, один длинный шаг остановил бы цифры, утку или переход между экранами. */
    framesRunning() {
        if (this._blastHold) return false;
        const ducks = this.app._resultDucks;
        return Boolean(this._figuresShown || this._blastFrame
            || [...(ducks?.values() ?? [])].some(({ box, anim }) => box.isConnected && !anim.isPaused)
            || document.getAnimations().some(motion => motion.playState === 'running'));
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
            ...info.presets.map(Number).map(amount => `<button type="button" class="mines-quick-bet-btn chip" data-amount="${amount}">${this.app.formatAmount(amount)}</button>`),
            '<button type="button" class="mines-quick-bet-btn chip max-btn" data-amount="max">Макс</button>',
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
                    <!-- Поле стоит на месте с первого кадра, правила с сервера только уточняют его -->
                    <section class="game-field game-field-fill mines-grid-section ${this._calm ? 'is-calm' : ''}" id="mines-grid-section" data-state="loading" aria-label="Игровое поле">
                        <div class="mines-field-light" aria-hidden="true"></div>
                        <div class="mines-grid" id="mines-grid"></div>
                        <div class="mines-field-note state-block hidden" id="mines-field-note" role="status">
                            <div class="state-title">Поле не загрузилось</div>
                            <div class="state-text">Проверьте связь и нажмите «Повторить»</div>
                        </div>
                        <div class="mines-blast" id="mines-blast" aria-hidden="true"></div>
                    </section>
                </div>

                <!-- Прибор под полем. Основная кнопка в нём не двигается между настройкой и партией -->
                <div class="game-console">
                    <div class="mines-console">
                        <!-- Настройка партии -->
                        <div class="mines-setup-section panel" id="mines-setup-section">
                            <div class="form-head">
                                <span class="form-title">Новая игра<span class="form-title-note" id="mines-count-display"></span></span>
                                ${this.app.renderCurrencySwitch()}
                            </div>

                            <!-- Mines count selector -->
                            <div class="mines-count-buttons chips" id="mines-count-buttons">
                                ${'<span class="chip" aria-hidden="true"></span>'.repeat(MINES_COUNT_SKELETON)}
                            </div>

                            <!-- Bet input -->
                            <div class="mines-bet-section field-group" id="mines-bet-section">
                                ${this.app.renderAmountRow('mines')}
                                <!-- Быстрые суммы свои у каждой валюты, их рисует _applyCurrency -->
                                <div class="chips" id="mines-quick-bets"></div>
                            </div>
                        </div>

                        <!-- Партия: что можно забрать, что даст следующий алмаз, лента шагов. Итог встаёт на место чисел -->
                        <div class="mines-hud panel is-off" id="mines-hud">
                            <div class="mines-hud-top">
                                <div class="mines-figures" id="mines-figures">
                                    <span class="mines-figure-label">Можно забрать</span>
                                    <span class="mines-figure-label mines-next-part" id="mines-next-label">Следующий алмаз</span>
                                    <span class="mines-figure-big" id="mines-multiplier"><span class="mines-mult-line"><span id="mines-multiplier-digits"></span><span class="mines-x">×</span></span></span>
                                    <span class="mines-next-mult mines-next-part"><span class="mines-mult-line"><span id="mines-next-digits"></span><span class="mines-x">×</span></span></span>
                                    <span class="mines-figure-sum" id="mines-payout"></span>
                                    <span class="mines-next-sum mines-next-part" id="mines-next-sum"></span>
                                </div>
                                <div class="mines-result-slot" id="mines-result-slot"></div>
                            </div>
                            <div class="mines-facts" id="mines-facts">
                                <span class="mines-fact"><span class="mines-fact-word">Ставка</span> <span class="mines-fact-value" id="mines-info-bet"></span></span>
                                <span class="mines-fact mines-odds"><span class="mines-item mines-item-mine" role="img" aria-label="Мины"></span><span class="mines-fact-value" id="mines-info-count"></span></span>
                                <span class="mines-chance" id="mines-chance"></span>
                            </div>
                            <div class="mines-tape">
                                <div class="mines-mult-preview" id="mines-mult-preview"></div>
                            </div>
                        </div>
                    </div>

                    <div class="game-dock">
                        <button type="button" class="btn-main" id="mines-action-btn" disabled>
                            <span class="btn-text" id="mines-btn-text">Загрузка…</span>
                        </button>
                    </div>
                </div>

                <div class="mines-sr" id="mines-sr" role="status"></div>
            </div>
        `;
    }

    _renderGrid(size) {
        this._gridSize = size;
        const grid = this.elements.grid;
        grid.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
        grid.style.gridTemplateRows = `repeat(${size}, 1fr)`;
        grid.style.setProperty('--cells', size);
        grid.innerHTML = this._generateGridCells(size);
    }

    _generateGridCells(size) {
        let html = '';
        for (let r = 0; r < size; r++) {
            for (let c = 0; c < size; c++) {
                html += `
                    <button type="button" class="mines-cell disabled" id="mines-cell-${r}-${c}" data-row="${r}" data-col="${c}"
                            style="--diag:${r + c};--sheet-at:${c / (size - 1) * 100}% ${r / (size - 1) * 100}%" aria-disabled="true" aria-label="${this._cellLabel(r, c, 'закрыта')}">
                        <span class="cell-back" aria-hidden="true"><span class="cell-glass"></span></span>
                    </button>
                `;
            }
        }
        return html;
    }

    _cellLabel(row, col, state) {
        return `Ряд ${row + 1}, столбец ${col + 1}, ${state}`;
    }

    _cacheElements(container) {
        this.elements = {
            body: container.querySelector('.game-body'),
            gridSection: container.querySelector('#mines-grid-section'),
            grid: container.querySelector('#mines-grid'),
            fieldNote: container.querySelector('#mines-field-note'),
            blast: container.querySelector('#mines-blast'),
            setupSection: container.querySelector('#mines-setup-section'),
            hud: container.querySelector('#mines-hud'),
            gameConsole: container.querySelector('.game-console'),
            resultSlot: container.querySelector('#mines-result-slot'),
            multPreview: container.querySelector('#mines-mult-preview'),
            actionBtn: container.querySelector('#mines-action-btn'),
            btnText: container.querySelector('#mines-btn-text'),
            betSection: container.querySelector('#mines-bet-section'),
            amountRow: container.querySelector('#mines-amount-row'),
            betInput: container.querySelector('#mines-bet-amount'),
            inputCurrency: container.querySelector('#mines-input-currency'),
            quickBets: container.querySelector('#mines-quick-bets'),
            halfBtn: container.querySelector('#mines-btn-half'),
            doubleBtn: container.querySelector('#mines-btn-double'),
            countDisplay: container.querySelector('#mines-count-display'),
            countButtons: container.querySelector('#mines-count-buttons'),
            figures: container.querySelector('#mines-figures'),
            facts: container.querySelector('#mines-facts'),
            multiplierDisplay: container.querySelector('#mines-multiplier'),
            multiplierDigits: container.querySelector('#mines-multiplier-digits'),
            payoutDisplay: container.querySelector('#mines-payout'),
            nextLabel: container.querySelector('#mines-next-label'),
            nextDigits: container.querySelector('#mines-next-digits'),
            nextSum: container.querySelector('#mines-next-sum'),
            chance: container.querySelector('#mines-chance'),
            infoBet: container.querySelector('#mines-info-bet'),
            infoCount: container.querySelector('#mines-info-count'),
            announcer: container.querySelector('#mines-sr'),
        };
    }

    _bindEvents() {
        // Action button
        this.elements.actionBtn.addEventListener('click', () => this._handleActionClick());

        // Mines count buttons: кнопки появляются после загрузки правил, поэтому делегирование
        this.elements.countButtons.addEventListener('click', (e) => {
            const btn = e.target.closest('.mines-count-btn');
            if (!btn) return;
            const count = parseInt(btn.dataset.count);
            if (count !== this.minesCount) this._waveField();
            this.minesCount = count;
            this._updateMinesCountButtons();
        });

        // Все кнопки панели отзываются одинаково, главная сразу под пальцем и сильнее
        this.elements.gameConsole.addEventListener('click', (e) => {
            if (e.target.closest('.stepper, .chip')) this.app._hapticSelection();
        });
        this.elements.gameConsole.addEventListener('pointerdown', (e) => {
            if (e.target.closest('.btn-main:not(:disabled)')) this.app.vibrate('medium');
        }, { passive: true });

        // Bet adjust
        this.elements.halfBtn.addEventListener('click', () => this._adjustBet(0.5));
        this.elements.doubleBtn.addEventListener('click', () => this._adjustBet(2));
        this.amount = this.app.createAmountField(this.elements.amountRow, () => this._syncBet());

        // Quick bets: кнопки перерисовываются при смене валюты, поэтому делегирование
        this.elements.quickBets.addEventListener('click', (e) => {
            const btn = e.target.closest('.mines-quick-bet-btn');
            if (!btn) return;
            const amount = btn.dataset.amount;
            if (amount === 'max') this._setBetMax();
            else this._setBet(parseFloat(amount));
            this._syncBet();
        });

        // Без этого iOS не показывает :active: плашка не утапливалась бы под пальцем
        this.elements.grid.addEventListener('touchstart', () => {}, { passive: true });

        // Плитка уходит под пальцем сразу с касанием: :active на Android приходит только с отпусканием
        this.elements.grid.addEventListener('pointerdown', (e) => {
            const cell = e.target.closest('.mines-cell');
            if (!cell || cell.classList.contains('disabled')) return;
            cell.classList.add('is-pressed');
            const release = () => {
                window.removeEventListener('pointerup', release);
                window.removeEventListener('pointercancel', release);
                // click приходит чуть позже отпускания и ставит .pending: лицо не успевает всплыть между ними
                setTimeout(() => cell.classList.remove('is-pressed'), MINES_PRESS_HOLD_MS);
            };
            window.addEventListener('pointerup', release);
            window.addEventListener('pointercancel', release);
        }, { passive: true });

        // То же нажатие с клавиатуры: пробел утапливает плитку, пока держится
        this.elements.grid.addEventListener('keydown', (e) => {
            const cell = e.target.closest('.mines-cell');
            if (e.key === ' ' && cell && !cell.classList.contains('disabled')) cell.classList.add('is-pressed');
        });
        this.elements.grid.addEventListener('keyup', (e) => e.target.closest('.mines-cell')?.classList.remove('is-pressed'));

        // Grid clicks
        this.elements.grid.addEventListener('click', (e) => {
            const cell = e.target.closest('.mines-cell');
            if (!cell || cell.classList.contains('disabled') || cell.classList.contains('revealed')) return;
            const row = parseInt(cell.dataset.row);
            const col = parseInt(cell.dataset.col);
            this._revealCell(row, col);
        });
    }

    // ===================================
    //  Actions
    // ===================================

    _handleActionClick() {
        if (performance.now() < this._ignoreActionUntil) return;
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
        if (this._starting || this._betProblem(betAmount)) return;

        this._starting = true;
        this.elements.actionBtn.disabled = true;
        this.elements.actionBtn.classList.add('is-busy');
        this.elements.btnText.textContent = 'Запускаем…';

        try {
            const response = await fetch(`${MINES_API_URL}/api/mines/start`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `TelegramWebApp ${this.tg.initData}`
                },
                body: JSON.stringify({
                    bet_amount: betAmount,
                    currency,
                    mines_count: this.minesCount
                })
            });

            if (response.status >= 500) throw new Error(`HTTP ${response.status}`);
            const result = await response.json();
            this._starting = false;

            // Ушли с экрана: партия осталась на сервере, вход в игру её восстановит
            if (!this.mounted) {
                if (result.success) this.app.updateBalance(result.new_balance, result.currency || currency);
                return;
            }

            if (result.success) {
                this._stateRequest += 1;
                this.gameId = result.game_id;
                this.currency = result.currency || currency;
                this.betAmount = betAmount;
                this.currentMultiplier = 1.0;
                this.potentialPayout = 0;
                this.revealedCells = new Set();
                this.gridData = null;
                this.multipliersPreview = result.multipliers_preview || [];
                this.nextStep = this.multipliersPreview[0] || null;

                this.app.lockCurrency(this.currency);
                this.app.updateBalance(result.new_balance, this.currency);
                this.phase = 'playing';
                this._enterPlayingState();

                this.app.vibrate('medium');
            } else {
                this.app.showNotification(result.error || result.detail || 'Партия не началась', 'error');
                this._resetActionButton();
                // Отказ сервера: партия могла уже идти, например, на другом устройстве
                if (response.status === 400) this._loadState({ resync: true });
            }
        } catch (error) {
            console.error('[Mines] Start error:', error);
            this._starting = false;
            if (!this.mounted) return;
            this.app.showNotification('Нет ответа сервера. Проверьте баланс и попробуйте снова', 'error');
            this._resetActionButton();
        }
    }

    async _revealCell(row, col) {
        // «Забрать» уже ушло на сервер: ход после него только сбил бы итог
        if (this.phase !== 'playing' || !this.gameId || this._cashingOut) return;

        const cellKey = `${row}-${col}`;
        if (this.revealedCells.has(cellKey)) return;

        // Ячейка отмечена сразу, пока идёт запрос
        const cell = document.getElementById(`mines-cell-${row}-${col}`);
        if (!cell) return;
        const gameId = this.gameId;
        cell.classList.add('disabled', 'pending');
        cell.setAttribute('aria-disabled', 'true');
        // Дыхание отдельным классом и позже: пока висит анимация того же свойства, переход к свету шёл бы на главном потоке
        this._later(() => {
            if (!cell.classList.contains('pending')) return;
            cell.classList.add('is-waiting');
            this._later(() => {
                if (cell.classList.contains('pending')) cell.classList.add('is-breathing');
            }, MINES_BREATH_AFTER_MS);
        }, MINES_WAIT_AFTER_MS);

        // Запрос без ответа не держит ячейку вечно. Ход мог пройти: это выяснится при повторном нажатии
        const abort = new AbortController();
        const timeout = setTimeout(() => abort.abort(), MINES_REVEAL_TIMEOUT_MS);

        try {
            const response = await fetch(`${MINES_API_URL}/api/mines/reveal`, {
                method: 'POST',
                signal: abort.signal,
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `TelegramWebApp ${this.tg.initData}`
                },
                body: JSON.stringify({
                    game_id: gameId,
                    row: row,
                    col: col
                })
            });

            if (response.status >= 500) throw new Error(`HTTP ${response.status}`);
            const result = await response.json();

            // Ушли с экрана: деньги учитываем, интерфейса уже нет
            if (!this.mounted) {
                if (result.success && result.auto_cashout) this.app.updateBalance(result.new_balance, this.currency);
                return;
            }

            // Партия закончилась, пока шёл этот ход: поле уже показывает итог
            if (this.phase !== 'playing' || this.gameId !== gameId) return;

            if (!result.success) {
                this._releaseCell(cell);
                const refusal = result.error || result.detail || 'Ход не прошёл';
                // Отказ сервера: партия могла закрыться без нас, экран приходит к правде
                if (response.status === 400) this._loadState({ resync: true, refusal, pressed: cellKey });
                else this.app.showNotification(refusal, 'error');
                return;
            }

            if (result.is_mine) {
                // Попали на мину: сетка приходит вместе с ответом, поле показывает её волной от взрыва
                if (result.grid) this.gridData = result.grid;
                this.phase = 'ended';
                this._ignoreActionUntil = performance.now() + MINES_NEW_GAME_GUARD_MS;
                const blow = () => {
                    if (!this.mounted || this.gameId !== gameId) return;
                    // Панель меняется уже за первым кадром огня: ей нужен растр, и огонь ждал бы его
                    const boom = this._explode(row, col, () => {
                        this.app.unlockCurrency();
                        this._setResultOnRuler('lost');
                        this.elements.hud.classList.add('is-over');
                        this._setActionNewGame();
                        this._announce('Мина. Ставка потеряна');
                    });
                    if (boom) this._later(() => this.app.vibrate('heavy'), boom);
                    else this.app.vibrate('heavy');
                    this._showResult(false, this.betAmount, this._calm ? 0 : boom + MINES_LOST_RESULT_MS);
                };
                if (this._calm || this._blastBook || this._blastAnim || !this._blastComing) blow();
                else this._holdBlast(blow);
            } else {
                // Безопасная ячейка
                const previousMultiplier = this.currentMultiplier;
                // Первый алмаз: сумма считается от ставки, как множитель от единицы. На кнопке нет кадра «Забрать 0,00»
                const previousPayout = this.potentialPayout || this.betAmount;

                this.revealedCells.add(cellKey);

                // Ответы параллельных ходов могут прийти не по порядку: показываем наибольший
                if (result.current_multiplier >= this.currentMultiplier) {
                    this.currentMultiplier = result.current_multiplier;
                    this.potentialPayout = result.potential_payout;
                    this.nextStep = result.next_multiplier
                        ? { multiplier: result.next_multiplier, payout: result.next_payout }
                        : null;
                }

                const delay = this._openDelay();
                this._showGem(row, col, { delay });
                // Большой множитель чувствуется и под пальцем
                const touch = this.currentMultiplier >= MINES_BIG_WIN_MULTIPLIER ? 'medium' : 'light';
                if (delay) this._later(() => this.app.vibrate(touch), delay);
                else this.app.vibrate(touch);

                // Первые кадры принадлежат ячейке: табло с его замерами откликается, когда алмаз уже выходит из света
                const respond = () => {
                    this._syncRuler();
                    this._syncNext();
                    if (this.phase === 'playing') this._updateCashoutButton();
                    this._tweenFigures(previousMultiplier, previousPayout);
                    this._bumpMultiplier();
                    this._nudgeNext();
                    const nextNote = this.nextStep ? `. Следующий ${this.app.formatMultiplier(this.nextStep.multiplier)}, ${this.elements.chance.textContent.toLowerCase()}` : '';
                    this._announce(`Алмаз. Множитель ${this.app.formatMultiplier(this.currentMultiplier)}, выигрыш ${this.app.formatFixed(this.potentialPayout)}${nextNote}`);
                };
                if (this._calm) respond();
                else this._later(respond, delay + MINES_FIGURES_LAG_MS);

                if (result.game_over && result.auto_cashout) {
                    // Все безопасные открыты - автокешаут
                    this.phase = 'ended';
                    this.app.updateBalance(result.new_balance, this.currency);
                    this.app.unlockCurrency();
                    this._finishWin(result.payout, result.grid, true);
                    this.app.vibrate('heavy');
                }
            }
        } catch (error) {
            console.error('[Mines] Reveal error:', error);
            if (!this.mounted || this.phase !== 'playing' || this.gameId !== gameId) return;
            this._releaseCell(cell);
            this.app.showNotification('Нет ответа сервера. Нажмите ячейку ещё раз', 'error');
        } finally {
            clearTimeout(timeout);
        }
    }

    async _cashout() {
        if (this.phase !== 'playing' || !this.gameId) return;
        if (this.revealedCells.size === 0) {
            this.app.showNotification('Откройте хотя бы одну ячейку', 'error');
            return;
        }

        const gameId = this.gameId;
        this._cashingOut = true;
        this.elements.actionBtn.disabled = true;
        this.elements.actionBtn.classList.add('is-busy');
        this.elements.btnText.textContent = 'Забираем…';

        try {
            const response = await fetch(`${MINES_API_URL}/api/mines/cashout`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `TelegramWebApp ${this.tg.initData}`
                },
                body: JSON.stringify({ game_id: gameId })
            });

            if (response.status >= 500) throw new Error(`HTTP ${response.status}`);
            const result = await response.json();

            if (!this.mounted) {
                if (result.success) this.app.updateBalance(result.new_balance, this.currency);
                return;
            }

            this._cashingOut = false;

            // Параллельный ход успел попасть на мину: поле уже показывает итог
            if (this.phase !== 'playing' || this.gameId !== gameId) return;

            if (result.success) {
                this.phase = 'ended';
                this.app.updateBalance(result.new_balance, this.currency);
                this.app.unlockCurrency();
                this._finishWin(result.payout, result.grid, false);
                this.app.vibrate('heavy');
            } else {
                this._updateCashoutButton();
                const refusal = result.error || result.detail || 'Выигрыш не забран';
                // Отказ сервера: партия могла закрыться без нас, экран приходит к правде
                if (response.status === 400) this._loadState({ resync: true, refusal });
                else this.app.showNotification(refusal, 'error');
            }
        } catch (error) {
            console.error('[Mines] Cashout error:', error);
            if (!this.mounted) return;
            this._cashingOut = false;
            if (this.phase !== 'playing' || this.gameId !== gameId) return;
            this.app.showNotification('Нет ответа сервера. Нажмите ещё раз', 'error');
            this._updateCashoutButton();
        }
    }

    /** Партия выиграна: зелёная волна от кнопки открывает поле и пересчитывает алмазы, итог и кнопка новой партии. */
    _finishWin(payout, grid, isAuto) {
        this.elements.gridSection.classList.add('is-won');
        if (grid) {
            this.gridData = grid;
            this._revealField(null, null);
        }
        this._countStones();
        this._setResultOnRuler('won');
        // Итог встаёт, когда волна уже тронулась
        this._showResult(true, payout, this._calm ? 0 : MINES_WON_RESULT_MS);
        this._setActionNewGame();
        this._announce(`Выигрыш ${this.app.formatAmount(payout)}`);
        if (isAuto || this.currentMultiplier >= MINES_BIG_WIN_MULTIPLIER) this._rainInField();
        if (!this._calm) this._later(() => this._settleField(), MINES_SETTLE_MS);
    }

    _newGame() {
        this._clearTimers();
        this._stopFigures();

        this.phase = 'setup';
        this.gameId = null;
        this.currentMultiplier = 1.0;
        this.potentialPayout = 0;
        this.revealedCells = new Set();
        this.gridData = null;
        this.multipliersPreview = [];
        this.nextStep = null;

        // Плашки ложатся обратно, настройки возвращаются на место показателей
        this._resetGrid(true);
        this._flipField(() => this._showSetup({ fading: true }));
        this._resetActionButton();
        this._ignoreActionUntil = performance.now() + MINES_START_GUARD_MS;
    }

    /**
     * Правила игры и активная партия с сервера: при входе и после отказа сервера.
     * resync: экран уже на месте, запрос лишь приводит его к тому, что знает сервер.
     * refusal: текст отказа, который привёл сюда, показывается, когда стало понятно, жива ли партия.
     * pressed: ячейка, которую нажали повторно после обрыва. Если сервер уже считает её открытой,
     * ход тогда прошёл, просто ответ потерялся: это не отказ, ячейка раскрывается как обычно.
     */
    async _loadState({ resync = false, refusal = null, pressed = null } = {}) {
        const request = ++this._stateRequest;

        if (!resync) {
            this.phase = 'loading';
            this.elements.gridSection.dataset.state = 'loading';
            this.elements.fieldNote.classList.add('hidden');
            this.elements.actionBtn.disabled = true;
            this.elements.btnText.textContent = 'Загрузка…';
        }

        try {
            const response = await fetch(`${MINES_API_URL}/api/mines/active`, {
                headers: {
                    'Authorization': `TelegramWebApp ${this.tg.initData}`
                }
            });

            const result = await response.json();
            if (!this.mounted || request !== this._stateRequest) return;
            if (!result.config) throw new Error(result.detail || 'No game config');

            this._applyConfig(result.config);
            this.app.showClosedGames(result.closed ? [result.closed] : [], result.balances);
            const lostAnswer = Boolean(pressed && result.game?.revealed?.some(([r, c]) => `${r}-${c}` === pressed));
            if (refusal && !result.closed && !lostAnswer) {
                this.app.showNotification(result.game ? refusal : 'Партия уже закрыта, начните новую', 'error');
            }

            this._clearTimers();
            this._stopFigures();
            this.app.unlockCurrency();

            this.phase = 'setup';
            this.gameId = null;
            this.revealedCells = new Set();
            this.gridData = null;
            this._cashingOut = false;
            this._resetGrid();
            this._showSetup();
            this._resetActionButton();
            // Сервер закрыл партию, пока палец на кнопке: повторное нажатие не должно стать новой ставкой
            if (resync) this._ignoreActionUntil = performance.now() + MINES_START_GUARD_MS;

            if (result.success && result.game) this._restoreGame(result.game, lostAnswer ? pressed : null);
        } catch (error) {
            console.error('[Mines] Load state error:', error);
            if (!this.mounted || request !== this._stateRequest) return;

            this._clearTimers();
            this.app.unlockCurrency();
            this.phase = 'unavailable';
            this.gameId = null;
            this._cashingOut = false;
            this._resetGrid();
            this._showSetup();
            this.elements.gridSection.dataset.state = 'error';
            this.elements.fieldNote.classList.remove('hidden');
            this.elements.setupSection.classList.add('is-inert');
            this.elements.setupSection.inert = true;

            const btn = this.elements.actionBtn;
            btn.classList.remove('cashout-btn');
            btn.disabled = false;
            this.elements.btnText.textContent = 'Повторить';
        }
    }

    /**
     * Незавершённая партия с сервера: поле сразу на месте, без волн и открытий.
     * opening: ячейка, ответ на которую потерялся: игрок ещё не видел её алмаза, она одна раскрывается живьём.
     */
    _restoreGame(game, opening = null) {
        const shownMultiplier = this.currentMultiplier;
        const shownPayout = this.potentialPayout || this.betAmount;

        this.gameId = game.game_id;
        this.currency = game.currency || this.app.currency;
        this.app.lockCurrency(this.currency);
        this.minesCount = game.mines_count;
        this.betAmount = game.bet;
        this.currentMultiplier = game.current_multiplier;
        this.multipliersPreview = game.multipliers_preview || [];
        this.nextStep = game.next_multiplier
            ? { multiplier: game.next_multiplier, payout: game.next_payout }
            : null;
        this.revealedCells = new Set();

        // Восстанавливаем открытые ячейки
        const revealed = game.revealed || [];
        // Без открытых ячеек забирать нечего, хотя сервер считает выплату от ставки
        this.potentialPayout = revealed.length ? game.potential_payout : 0;
        revealed.forEach(([r, c]) => {
            this.revealedCells.add(`${r}-${c}`);
        });

        this._updateMinesCountButtons();
        this.phase = 'playing';
        this._enterPlayingState({ restored: true });

        // Показываем открытые ячейки
        revealed.forEach(([r, c]) => {
            this._showGem(r, c, { instant: `${r}-${c}` !== opening });
        });

        if (opening) {
            this.app.vibrate('light');
            this._tweenFigures(shownMultiplier, shownPayout);
            this._bumpMultiplier();
        }
    }

    _applyConfig(config) {
        this.config = config;

        if (config.grid_size !== this._gridSize) this._renderGrid(config.grid_size);

        this.elements.countButtons.innerHTML = config.mines_options
            .map(Number)
            .map(count => `<button type="button" class="mines-count-btn chip" data-count="${count}" aria-label="${count} ${this._plural(count, 'мина', 'мины', 'мин')}">${count}</button>`)
            .join('');
        if (!config.mines_options.includes(this.minesCount)) {
            this.minesCount = config.default_mines;
        }
        this._updateMinesCountButtons();
    }

    // ===================================
    //  UI State Transitions
    // ===================================

    /** fading: итог партии ещё гаснет вместе с панелью, числа партии за ним не показываются. */
    _showSetup({ fading = false } = {}) {
        const { gridSection, setupSection, hud, resultSlot, fieldNote, multPreview, multiplierDisplay } = this.elements;
        gridSection.dataset.state = 'idle';
        gridSection.classList.remove('is-starting');
        fieldNote.classList.add('hidden');

        setupSection.classList.remove('is-off', 'is-inert');
        setupSection.inert = false;
        hud.classList.add('is-off');

        const rain = gridSection.querySelector('.mines-rain');
        const finish = () => {
            rain?.remove();
            hud.classList.remove('is-finished', 'is-over');
            multiplierDisplay.style.removeProperty('--mines-heat');
            this.app.clearResult(resultSlot);
            multPreview.removeAttribute('data-result');
        };
        if (fading && !this._calm) {
            rain?.classList.add('is-fading');
            this._later(finish, MINES_FLIP_OUT_MS);
        } else {
            finish();
        }
    }

    _enterPlayingState({ restored = false } = {}) {
        const { body, gridSection, setupSection, hud, resultSlot, infoBet, payoutDisplay, nextSum } = this.elements;

        // Сначала содержимое: по нему считается высота панели на низком экране
        this._fittedShape = null;
        this.app.clearResult(resultSlot);
        const glyph = this.app.currencyGlyph(this.currency);
        const bet = this.betAmount < 1e6 ? this.app.formatAmount(this.betAmount) : this.app.formatCompact(this.betAmount);
        infoBet.innerHTML = `${bet} ${glyph}`;
        payoutDisplay.innerHTML = `<span class="mines-payout-amount"></span> ${glyph}`;
        nextSum.innerHTML = `<span class="mines-next-amount"></span> ${glyph}`;
        this._buildRuler();
        this._syncNext();

        // Показатели встают на место настроек, поле снова перед глазами
        body.scrollTop = 0;
        const showFigures = () => {
            setupSection.classList.add('is-off');
            hud.classList.remove('is-off', 'is-finished', 'is-over');
        };
        if (restored) showFigures();
        else this._flipField(showFigures);
        this._fitFigures();
        this._syncRuler(true);
        this._easing();

        // Активируем сетку
        gridSection.dataset.state = 'live';
        gridSection.classList.remove('is-choosing');
        this.elements.grid.querySelectorAll('.mines-cell').forEach(cell => {
            if (cell.classList.contains('is-closing')) this._clearCell(cell);
            const key = `${cell.dataset.row}-${cell.dataset.col}`;
            if (!this.revealedCells.has(key)) {
                cell.classList.remove('disabled');
                cell.setAttribute('aria-disabled', 'false');
            }
        });

        // Старт партии: свет над столом и диагональ по плашкам вместо уведомления
        if (!restored && !this._calm) {
            gridSection.classList.add('is-starting');
            const steps = (this._gridSize - 1) * 2;
            this._later(() => gridSection.classList.remove('is-starting'), MINES_SLOW_MS + steps * MINES_DEAL_STEP_MS);
        }

        // Обновляем кнопку
        this._updateCashoutButton();
    }

    /**
     * На низком экране форма и показатели разной высоты, и поле забирает остаток. Раскладка
     * меняется сразу, а переход рисуют transform поля, его сетки и панели под ним.
     * На обычном экране высота поля не меняется, и движения нет.
     */
    _flipField(change) {
        const { gridSection, grid, gameConsole } = this.elements;
        const heightBefore = gridSection.offsetHeight;
        const widthBefore = grid.offsetWidth;
        const consoleBefore = gameConsole.offsetHeight;
        change();
        const heightAfter = gridSection.offsetHeight;
        const widthAfter = grid.offsetWidth;
        if (this._calm || !heightAfter || !widthAfter || heightBefore === heightAfter || !gridSection.animate) return;

        const motion = {
            duration: MINES_SLOW_MS,
            easing: getComputedStyle(gridSection).getPropertyValue('--ease').trim() || 'ease-out',
        };
        const squash = heightBefore / heightAfter;
        const scale = widthBefore / widthAfter;
        gridSection.animate([{ transform: `scaleY(${squash})` }, { transform: 'none' }], motion);
        grid.animate([{ transform: `scale(${scale}, ${scale / squash})` }, { transform: 'none' }], motion);
        // Фон панели едет вместе с низом поля, а кнопка и цифры уже на своих местах
        gameConsole.animate({ transform: [`scaleY(${consoleBefore / gameConsole.offsetHeight})`, 'none'] }, { ...motion, pseudoElement: '::before' });
        gameConsole.animate({ opacity: [0, 1] }, { ...motion, pseudoElement: '::after' });
    }

    /** Сумма на табло и на кнопке: длинная пишется коротко, тоже вниз. */
    _sumText(value, limit = MINES_SUM_LIMIT) {
        return Math.abs(value) < limit ? this.app.formatFixed(value) : this.app.formatCompact(value);
    }

    /** Кривая движения из общих токенов: читается один раз и не в тот момент, когда стили уже надо пересчитывать. */
    _easing() {
        if (!this._ease) this._ease = getComputedStyle(this.elements.gridSection).getPropertyValue('--ease').trim() || 'ease-out';
        return this._ease;
    }

    /** Текст пишется, только если поменялся: на равном значении браузер всё равно пересчитал бы строку. */
    _setText(element, text) {
        if (element && element.textContent !== text) element.textContent = text;
    }

    /** Числа партии: на табло и на кнопке «Забрать». Возвращает, как они записаны: по этой строке счёт видит, что дошёл. */
    _writeFigures(multiplier, payout) {
        const { multiplierDigits, payoutDisplay, btnText } = this.elements;
        const digits = this.app.formatMultiplier(multiplier, '');
        const sum = this._sumText(payout, this._sumLimit);
        const cashout = this._sumText(payout);
        this._setText(multiplierDigits, digits);
        this._setText(payoutDisplay.querySelector('.mines-payout-amount'), sum);
        this._setText(btnText.querySelector('.cashout-amount'), cashout);
        return `${digits} ${sum} ${cashout}`;
    }

    _writeNextSum() {
        const amount = this.elements.nextSum.querySelector('.mines-next-amount');
        if (this.nextStep) this._setText(amount, this._sumText(this.nextStep.payout, this._sumLimit));
    }

    /**
     * Форма чисел табло без самих цифр. Цифры табличные: пока форма та же, те же и все ширины,
     * поэтому между ступенями вроде 9,99× и 10,35× мерить нечего и принудительной раскладки в ходе нет.
     */
    _figuresShape(opened, closed) {
        const next = this.nextStep;
        return [
            this.app.formatMultiplier(this.currentMultiplier, ''),
            this._sumText(this.potentialPayout),
            next ? this.app.formatMultiplier(next.multiplier, '') : '',
            next ? this._sumText(next.payout) : '',
            closed,
            opened ? 1 : 0,
        ].join(' ').replace(/\d/g, '0');
    }

    /**
     * Следующий шаг и риск после открытого алмаза. Множитель и сумма из ответа сервера, шанс
     * считается по числу закрытых ячеек. Чем выше уже взятый множитель, тем крупнее цифра: есть что терять.
     */
    _syncNext() {
        const { hud, figures, multiplierDisplay, nextLabel, nextDigits, infoCount, chance } = this.elements;
        const opened = this.revealedCells.size;
        const closed = this._gridSize ** 2 - opened;
        const percent = Math.floor((closed - this.minesCount) / closed * 100);

        const shape = this._figuresShape(opened, closed);
        const refit = shape !== this._fittedShape;
        if (refit) this._sumLimit = MINES_SUM_LIMIT;
        this._writeFigures(this.currentMultiplier, this.potentialPayout);
        figures.classList.toggle('no-next', !this.nextStep);
        figures.classList.toggle('is-empty', !opened);
        this._setText(nextLabel, opened ? 'Следующий алмаз' : 'Первый алмаз');
        if (this.nextStep) {
            this._setText(nextDigits, this.app.formatMultiplier(this.nextStep.multiplier, ''));
            this._writeNextSum();
        }

        infoCount.innerHTML = `${Number(this.minesCount)}<span class="mines-fact-of"> из ${closed}</span>`;
        chance.textContent = this.nextStep ? `Шанс ${percent}%` : '';
        const risk = percent < 50 ? 'hot' : percent < 75 ? 'tense' : 'calm';
        if (hud.dataset.risk !== risk) hud.dataset.risk = risk;
        // Только на самой цифре: на панели переменная пересчитала бы стили всего табло
        multiplierDisplay.style.setProperty('--mines-heat', (1 - 1 / Math.max(1, this.currentMultiplier)).toFixed(3));
        if (refit) {
            this._fittedShape = shape;
            this._fitFigures();
        }
    }

    /**
     * Длинные множители ужимают обе цифры так, чтобы они вошли в один ряд, длинная ставка убирает слово из строки фактов.
     * Высота табло не меняется, поэтому ни поле, ни кнопка не двигаются. Мерить надо уже написанные числа.
     */
    _fitFigures() {
        const { figures, facts, multiplierDisplay, payoutDisplay, nextDigits, nextLabel, nextSum } = this.elements;
        const room = figures?.clientWidth;
        if (!room) return;

        facts.classList.remove('is-tight');
        facts.classList.toggle('is-tight', facts.scrollWidth > facts.clientWidth);

        const space = room - parseFloat(getComputedStyle(figures).columnGap);
        if (this._sumLimit === MINES_SUM_LIMIT && payoutDisplay.offsetWidth + nextSum.offsetWidth > space) {
            this._sumLimit = MINES_SUM_LIMIT_TIGHT;
            this._writeFigures(this.currentMultiplier, this.potentialPayout);
            this._writeNextSum();
        }

        const fit = Number(figures.style.getPropertyValue('--mines-fit')) || 1;
        const big = multiplierDisplay.firstElementChild.offsetWidth / fit;
        const next = nextDigits.parentElement.offsetWidth / fit;
        const side = Math.max(nextLabel.offsetWidth, nextSum.offsetWidth);

        let wanted = space / (big + next);
        if (next * wanted < side) wanted = (space - side) / big;
        figures.style.setProperty('--mines-fit', Math.max(0.4, Math.min(1, wanted)).toFixed(3));
    }

    /** Следующая цель подъезжает на место вместе с толчком крупной цифры: алмаз взят, планка поднялась. */
    _nudgeNext() {
        const { nextDigits, nextSum } = this.elements;
        if (this._calm || !nextSum.animate || !this.nextStep) return;

        [nextDigits.parentElement, nextSum].forEach(element => element.animate(
            [{ opacity: 0.4, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
            { duration: MINES_SLOW_MS, easing: this._easing() },
        ));
    }

    _stopFigures() {
        cancelAnimationFrame(this._figuresFrame);
        this._figuresShown = null;
    }

    /**
     * Множитель и выигрыш считаются вверх к текущим значениям. Серия ходов не копится: новый счёт
     * подхватывает прежний с той цифры, что уже на экране.
     */
    _tweenFigures(fromMultiplier, fromPayout) {
        if (this._figuresShown) [fromMultiplier, fromPayout] = this._figuresShown;
        this._stopFigures();

        const toMultiplier = this.currentMultiplier;
        const toPayout = this.potentialPayout;
        if (this._calm || (fromMultiplier === toMultiplier && fromPayout === toPayout)) {
            this._writeFigures(toMultiplier, toPayout);
            return;
        }

        // Кривая сходит на нет: последние кадры цифр не меняют. Как только на экране конечные числа, кадры больше не нужны
        const last = this._writeFigures(toMultiplier, toPayout);
        this._writeFigures(fromMultiplier, fromPayout);
        this._figuresShown = [fromMultiplier, fromPayout];
        const start = performance.now();
        const step = (now) => {
            if (!this.mounted) return;
            const progress = Math.min(1, Math.max(0, now - start) / MINES_SLOW_MS);
            const eased = 1 - (1 - progress) ** 3;
            const multiplier = fromMultiplier + (toMultiplier - fromMultiplier) * eased;
            const payout = fromPayout + (toPayout - fromPayout) * eased;
            const going = this._writeFigures(multiplier, payout) !== last && progress < 1;
            this._figuresShown = going ? [multiplier, payout] : null;
            if (going) this._figuresFrame = requestAnimationFrame(step);
        };
        this._figuresFrame = requestAnimationFrame(step);
    }

    /**
     * Крупная цифра отзывается на алмаз коротким толчком. Толкается строка внутри неё: масштаб самой цифры
     * растёт с множителем. Следующий ход подхватывает толчок с того места, где он сейчас.
     */
    _bumpMultiplier() {
        const line = this.elements.multiplierDisplay?.firstElementChild;
        if (this._calm || !line?.animate) return;

        const from = this._multiplierBump?.playState === 'running' ? getComputedStyle(line).transform : 'none';
        this._multiplierBump?.cancel();
        const ease = this._easing();

        this._multiplierBump = line.animate([
            { transform: from, easing: ease },
            { transform: 'scale(1.06)', offset: 0.28, easing: ease },
            { transform: 'none' },
        ], { duration: MINES_SLOW_MS });
    }

    _updateCashoutButton() {
        if (this._cashingOut) return;

        const btn = this.elements.actionBtn;
        const text = this.elements.btnText;

        btn.classList.remove('is-busy');
        btn.classList.add('cashout-btn');

        if (this.revealedCells.size === 0) {
            btn.disabled = true;
            btn.classList.remove('cashout-btn');
            text.textContent = 'Откройте ячейку';
        } else {
            btn.disabled = false;
            const amount = text.querySelector('.cashout-amount');
            if (amount) {
                amount.textContent = this._sumText(this.potentialPayout);
            } else {
                text.innerHTML = `<span class="mines-cashout-line">Забрать <span class="cashout-amount">${this._sumText(this.potentialPayout)}</span> ${this.app.currencyGlyph(this.currency)}</span>`;
            }
        }
    }

    _setActionNewGame() {
        const btn = this.elements.actionBtn;
        const text = this.elements.btnText;
        btn.disabled = false;
        btn.classList.remove('cashout-btn', 'is-busy');
        text.textContent = 'Новая игра';
        this._ignoreActionUntil = performance.now() + MINES_NEW_GAME_GUARD_MS;

        // Блокируем сетку. Ходов уже нет: после конца партии сервер не спрашивают, а стили всех ячеек не должны стоять в первом кадре взрыва
        const lock = () => {
            this.elements.gridSection.dataset.state = 'ended';
            this.elements.grid.querySelectorAll('.mines-cell').forEach(cell => {
                cell.classList.add('disabled');
                cell.setAttribute('aria-disabled', 'true');
            });
        };
        if (this._calm) lock();
        else this._later(lock, MINES_LOCK_MS);
    }

    _resetActionButton() {
        this.elements.actionBtn.classList.remove('cashout-btn', 'is-busy');
        this._syncBet();
    }

    _announce(message) {
        if (this.elements.announcer) this.elements.announcer.textContent = message;
    }

    // ===================================
    //  Grid Rendering
    // ===================================

    /**
     * Под плиткой встаёт лунка с алмазом или миной. Ячейка несёт класс
     * состояния, остальное делает mines.css.
     */
    _openCell(cell, classes, label, { delay = 0, instant = false } = {}) {
        cell.classList.remove('pending', 'is-waiting', 'is-breathing', 'is-closing');
        cell.classList.add('disabled', ...classes);
        if (instant) cell.classList.add('instant');
        if (delay) cell.style.setProperty('--d', `${delay}ms`);
        cell.setAttribute('aria-disabled', 'true');
        cell.setAttribute('aria-label', this._cellLabel(Number(cell.dataset.row), Number(cell.dataset.col), label));
        cell.insertAdjacentHTML('beforeend', '<span class="cell-front" aria-hidden="true"><span class="cell-art"></span></span>');
    }

    _releaseCell(cell) {
        cell.classList.remove('pending', 'is-waiting', 'is-breathing', 'disabled');
        cell.setAttribute('aria-disabled', 'false');
    }

    /** Ответы пришли пачкой: ячейки раскрываются лесенкой. Задержка ограничена, серия нажатий не копится. */
    _openDelay() {
        if (this._calm) return 0;
        const now = performance.now();
        const at = Math.min(Math.max(now, this._nextOpenAt), now + MINES_OPEN_STAGGER_MAX_MS);
        this._nextOpenAt = at + MINES_OPEN_STAGGER_MS;
        return Math.round(at - now);
    }

    _showGem(row, col, options = {}) {
        const cell = document.getElementById(`mines-cell-${row}-${col}`);
        // Опоздавший ответ хода: после сверки с сервером ячейка уже открыта
        if (!cell || cell.classList.contains('revealed')) return;
        const lit = cell.classList.contains('is-waiting');
        this._openCell(cell, ['revealed', 'safe'], 'алмаз', options);
        if (!options.instant && !this._calm) this._playGemOpen(cell, options.delay || 0, lit);
    }

    /**
     * Плитка отдаёт алмаз. Её копии, разрезанные по диагоналям, расходятся клиньями в стенки гнезда,
     * в открывшемся ромбе горит свет, алмаз выходит из него белым и остывает до своего цвета, вокруг
     * загораются блики. Чем выше множитель, тем сильнее свет и больше бликов, и каждый раз они лежат
     * чуть иначе: двадцатое открытие не повторяет первое. Всё это живёт меньше секунды.
     * lit: свет ожидания успел загореться, и клинья уносят его с собой. Не успел: обводке неоткуда браться.
     */
    _playGemOpen(cell, delay, lit = false) {
        const front = cell.querySelector('.cell-front');
        const plate = cell.querySelector('.cell-back');
        const heat = Math.min(1, Math.log(Math.max(1, this.currentMultiplier)) / Math.log(MINES_OPEN_HEAT_FULL));
        const between = (from, to) => from + Math.random() * (to - from);

        const gate = document.createElement('span');
        gate.className = 'cell-gate';
        gate.innerHTML = '<span class="cell-gate-light"></span>';
        ['is-up', 'is-right', 'is-down', 'is-left'].forEach(side => {
            const wedge = document.createElement('span');
            wedge.className = `cell-wedge ${side}`;
            wedge.appendChild(plate.cloneNode(true));
            gate.appendChild(wedge);
            if (!lit) return;
            const light = document.createElement('span');
            light.className = `cell-wedge ${side} is-lit`;
            light.innerHTML = '<span class="cell-wedge-cut"><span class="cell-wedge-light"></span></span>';
            gate.appendChild(light);
        });
        front.prepend(gate);

        const mirrored = Math.random() < 0.5;
        cell.classList.toggle('is-mirror', mirrored);
        const stars = heat < 0.2 ? MINES_OPEN_STARS.slice(0, 2) : MINES_OPEN_STARS;
        const sparks = stars.map(([x, y, size, wait], index) => {
            const scale = index ? 1 : 0.85 + heat * 0.3;
            return `<span class="cell-star" style="--x:${mirrored ? 100 - x : x};--y:${y};--s:${(size * scale).toFixed(0)};--t:${(wait + between(0, 24)).toFixed(0)}ms"></span>`;
        }).join('');

        const fx = document.createElement('span');
        fx.className = 'cell-fx';
        fx.innerHTML = `<span class="cell-halo"></span>${sparks}`;
        front.appendChild(fx);

        // Свет и искры со своими числами на каждое открытие: значения прямо в кадрах, var() в кадрах браузер разбирал бы заново на каждом кадре счёта
        const ease = this._easing();
        fx.firstElementChild.animate([
            { opacity: 0, transform: 'scale(0.35)', easing: ease },
            { opacity: 0.45 + heat * 0.45, offset: 0.2, easing: ease },
            { opacity: 0, transform: 'none' },
        ], { duration: MINES_OPEN_HALO_MS, delay });

        const motes = 3 + Math.round(heat * 5);
        const turn = between(0, Math.PI * 2);
        for (let i = 0; i < motes; i++) {
            const angle = turn + (i / motes) * Math.PI * 2 + between(-0.3, 0.3);
            const reach = between(1200, 1700);
            const x = Math.cos(angle) * reach;
            const y = Math.sin(angle) * reach;
            const mote = document.createElement('span');
            mote.className = 'cell-mote';
            fx.appendChild(mote);
            // Искра рождается у края алмаза и летит наружу, поэтому не ложится на него пылью
            mote.animate([
                { opacity: 0, transform: `translate(${(x * 0.6).toFixed(0)}%, ${(y * 0.6).toFixed(0)}%) scale(0.7)`, easing: ease },
                { opacity: 0.9, offset: 0.16, easing: ease },
                { opacity: 0.9, offset: 0.6, easing: ease },
                { opacity: 0, transform: `translate(${x.toFixed(0)}%, ${y.toFixed(0)}%) scale(0.35)` },
            ], { duration: MINES_OPEN_MOTE_MS, delay: delay + between(30, 90) });
        }

        cell.classList.add('is-opening');
        this._later(() => {
            gate.remove();
            fx.remove();
            cell.classList.remove('is-opening', 'is-mirror');
        }, MINES_OPEN_MS + delay);
    }

    /**
     * Мина. Настоящий стикер встаёт на ячейку в размер предмета, фитиль прогорает, и огонь вырывается
     * на соседние плитки. Поле получает удар и красный свет от точки взрыва, остальное открывает волна.
     * Без движения всё сразу. Возвращает, через сколько мс наступит удар.
     *
     * Работа разведена по кадрам: сначала один огонь, за ним панель, за ней волна. Растр каждой пачки держит поток видеочипа, поэтому всё это идёт на фитиле,
     * а не на пике огня. Пока плитка не тронулась, под ней ничего не видно. showLost: что меняется на панели.
     */
    _explode(row, col, showLost) {
        const cell = document.getElementById(`mines-cell-${row}-${col}`);
        if (!cell) {
            showLost();
            return 0;
        }
        // Замеры до первой записи: раскладка ещё чистая и ничего не стоит
        const place = this._calm ? null : this._measureBlast(cell);
        this._openCell(cell, ['revealed', 'mine'], 'мина');

        if (this._calm) {
            showLost();
            this._revealField(row, col);
            return 0;
        }

        const start = performance.now();
        this._blowTile(cell, 0, 0, 0);
        const boom = this._blastBook || this._blastAnim ? MINES_BLAST_FUSE_MS : 0;
        const { gridSection } = this.elements;
        const aim = this._aimBlast(cell, place, boom);
        gridSection.classList.add('is-blast');
        gridSection.classList.toggle('is-sticker', Boolean(boom));
        if (boom) this._playBlast(aim);
        this._afterFrame(() => {
            showLost();
            this._afterFrame(() => {
                const rest = Math.max(0, boom - (performance.now() - start));
                this._shockField(row, col, rest);
                this._revealField(row, col, rest);
            });
        });
        this._later(() => this._settleField(), MINES_SETTLE_MS);
        return boom;
    }

    /** Задача сразу за ближайшим кадром: то, что записано до неё, уже ушло в кадр и не ждёт её растра. Пока растр прошлой пачки не готов, нового кадра главного потока браузер не даёт. */
    _afterFrame(run) {
        let done = false;
        const once = () => {
            if (done) return;
            done = true;
            run();
        };
        requestAnimationFrame(() => {
            if (this.mounted) this._later(once, 0);
        });
        this._later(once, MINES_AFTER_FRAME_MS);
    }

    /**
     * Работа поля делается незадолго до своего момента, а не вся сразу в кадр ответа сервера. Пока плитка не тронулась, под ней ничего не видно,
     * а первый кадр взрыва или вывода не ждёт полсотни элементов и двадцати перерисованных ячеек. rest: сколько мс осталось до момента.
     */
    _ahead(delay, run) {
        const wait = Math.max(0, delay - MINES_WAVE_LEAD_MS);
        if (wait) this._later(() => run(delay - wait), wait);
        else run(delay);
    }

    /** Волна прошла: слоёв невидимых плиток и света больше не нужно. На экране ничего не меняется, а каждый кадр утки итога стоит дешевле. */
    _settleField() {
        this.elements.grid.querySelectorAll('.mines-cell').forEach(cell => {
            if (!cell.querySelector('.cell-front')) return;
            cell.classList.add('is-settled');
            cell.querySelector('.cell-lit:not(.is-paid)')?.remove();
        });
        this._stopTiles();
    }

    /**
     * Куда ляжет огонь. Только чтение. Предмета ещё нет на поле, но он в середине ячейки, а его сторона это доля её ширины.
     * Стикер сначала стоит ровно на предмете, с ударом вырастает. У края поля огонь растёт к середине:
     * шар целиком на виду, его не режут ни шапка, ни край экрана, ни панель.
     */
    _measureBlast(cell) {
        const { body, gameConsole, gridSection } = this.elements;
        const field = gridSection.getBoundingClientRect();
        const room = body.getBoundingClientRect();
        const floor = gameConsole.getBoundingClientRect().top;
        const box = cell.getBoundingClientRect();
        const width = cell.offsetWidth;
        const item = width * parseFloat(getComputedStyle(gridSection).getPropertyValue('--mines-mine-size')) / 100;
        const left = field.left + gridSection.clientLeft;
        const top = field.top + gridSection.clientTop;

        const x = box.left + box.width / 2 - left;
        const y = box.top + box.height / 2 - top;
        const size = Math.round(width * MINES_BLAST_SPAN);
        const ball = size * MINES_BLAST_BALL;
        return {
            x,
            y,
            size,
            width,
            item,
            fieldWidth: gridSection.clientWidth,
            fieldHeight: gridSection.clientHeight,
            fireX: Math.min(Math.max(x, room.left - left + ball), room.right - left - ball),
            fireY: Math.min(Math.max(y, room.top - top + ball), floor - top - ball),
        };
    }

    /** Переменные только тем, кто их читает: на секции и на сетке они пересчитали бы и весь стикер, и все ячейки. */
    _aimBlast(cell, { x, y, size, width, item, fieldWidth, fieldHeight, fireX, fireY }, boom) {
        const { blast, gridSection } = this.elements;
        const light = gridSection.querySelector('.mines-field-light');
        const reach = width * MINES_LIGHT_REACH;
        const lightLeft = Math.max(0, x - reach);
        const lightTop = Math.max(0, y - reach);
        cell.style.setProperty('--mine-at', `${boom ? boom + MINES_BLAST_FADE_MS : 0}ms`);
        // Слой света не больше самого света: у края поля это четверть памяти
        light.style.inset = `${lightTop}px ${Math.max(0, fieldWidth - x - reach)}px ${Math.max(0, fieldHeight - y - reach)}px ${lightLeft}px`;
        light.style.setProperty('--boom', `${boom}ms`);
        light.style.setProperty('--blast-x', `${x - lightLeft}px`);
        light.style.setProperty('--blast-y', `${y - lightTop}px`);
        light.style.setProperty('--blast-reach', `${reach}px`);
        blast.style.width = `${size}px`;
        blast.style.height = `${size}px`;

        // Огонь встаёт на целый пиксель экрана: на доле пикселя готовый кадр размылся бы
        const dpr = window.devicePixelRatio || 1;
        const snap = (value) => Math.round(value * dpr) / dpr;
        return {
            size,
            from: `translate(${x + item * MINES_BLAST_ITEM_X - size / 2}px, ${y + item * MINES_BLAST_ITEM_Y - size / 2}px) scale(${item / (size * MINES_BLAST_ITEM)})`,
            to: `translate(${snap(fireX - size / 2)}px, ${snap(fireY - size / 2)}px)`,
        };
    }

    /** Какой кадр стикера на часах взрыва: фитиль ускоряется к удару, огонь в своём темпе. */
    _blastFrameAt(time) {
        return time < MINES_BLAST_FUSE_MS
            ? MINES_BLAST_BOOM_FRAME * (time / MINES_BLAST_FUSE_MS) ** 1.5
            : MINES_BLAST_BOOM_FRAME + (time - MINES_BLAST_FUSE_MS) * MINES_BLAST_FPS / 1000;
    }

    /** Стикер идёт по часам взрыва. Готовые картинки листает компоновщик, не успели они готовиться: сам стикер по кадрам. */
    _playBlast({ size, from, to }) {
        const { blast } = this.elements;
        const ease = this._easing();
        blast.style.transform = to;
        blast.classList.add('is-on');
        // Проявление и гашение одной анимацией: две анимации одного свойства не уходят на компоновщик
        this._blastMotion = [
            blast.animate([
                { offset: 0, opacity: 0 },
                { offset: MINES_BLAST_IN_MS / MINES_BLAST_MS, opacity: 1 },
                { offset: (MINES_BLAST_FUSE_MS + MINES_BLAST_FADE_MS) / MINES_BLAST_MS, opacity: 1, easing: ease },
                { offset: 1, opacity: 0 },
            ], { duration: MINES_BLAST_MS, fill: 'forwards' }),
            blast.animate({ transform: [from, to] }, { duration: MINES_BLAST_GROW_MS, delay: MINES_BLAST_FUSE_MS, easing: ease, fill: 'backwards' }),
        ];

        if (this._blastBook) {
            const { box, canvas, art, size: bakedSize, frame, flip } = this._blastBook;
            // Поле сменило размер после заготовки: кадры растягиваются, иначе идут пиксель в пиксель
            const zoom = `scale(${size * (window.devicePixelRatio || 1) / art}) `;
            this._blastMotion.push(
                box.animate(size === bakedSize ? frame : frame.map(key => ({ ...key, transform: zoom + key.transform })), { duration: MINES_BLAST_MS, fill: 'both' }),
                canvas.animate(flip, { duration: MINES_BLAST_MS, fill: 'both' }),
            );
            this._later(() => this._stopBlast(), MINES_BLAST_MS);
            return;
        }

        const anim = this._blastAnim;
        anim.goToAndStop(0, true);
        const start = performance.now();
        const step = (now) => {
            const time = Math.max(0, now - start);
            if (time >= MINES_BLAST_MS) {
                this._blastFrame = 0;
                this._stopBlast();
                return;
            }
            anim.goToAndStop(this._blastFrameAt(time), true);
            this._blastFrame = requestAnimationFrame(step);
        };
        this._blastFrame = requestAnimationFrame(step);
    }

    _stopBlast() {
        cancelAnimationFrame(this._blastFrame);
        this._blastFrame = 0;
        this._blastMotion.forEach(motion => motion.cancel());
        this._blastMotion = [];
        this.elements.blast?.classList.remove('is-on');
    }

    /**
     * Удар: поле отходит от взрыва к своей середине, из середины просто вниз. Ячейки рядом освещает со стороны
     * мины, чем дальше, тем слабее и позже. Уже открытые алмазы толкает от мины, закрытые плитки сдувает волна.
     */
    _shockField(row, col, boom) {
        const { grid } = this.elements;
        const middle = (this._gridSize - 1) / 2;
        const pushX = middle - col;
        const pushY = middle - row;
        const push = Math.hypot(pushX, pushY);
        const knockX = push ? pushX / push : 0;
        const knockY = push ? pushY / push : 1;
        const shift = (distance) => `translate(${(knockX * distance).toFixed(2)}px, ${(knockY * distance).toFixed(2)}px)`;
        const ease = this._easing();
        grid.animate([
            { transform: 'none', easing: ease },
            { transform: `${shift(7)} scale(0.985)`, offset: 0.16, easing: ease },
            { transform: shift(-3), offset: 0.42, easing: ease },
            { transform: shift(1), offset: 0.7, easing: ease },
            { transform: 'none' },
        ], { duration: MINES_KNOCK_MS, delay: boom });

        grid.querySelectorAll('.mines-cell').forEach(cell => {
            const dx = Number(cell.dataset.col) - col;
            const dy = Number(cell.dataset.row) - row;
            const distance = Math.hypot(dx, dy);
            if (!distance || distance >= MINES_LIGHT_REACH) return;

            // Числа прямо в кадрах, свои у каждой ячейки: с var() в кадрах браузер разбирал бы их заново на каждом кадре главного потока
            const hit = 1 - (distance - 1) / (MINES_LIGHT_REACH - 1);
            const delay = Math.round(boom + distance * MINES_LIGHT_STEP_MS);
            this._lightCell(cell, '', Math.atan2(dx, -dy) * 180 / Math.PI).animate([
                { opacity: 0, easing: ease },
                { opacity: hit * (0.35 + hit * 0.65), offset: 0.14, easing: ease },
                { opacity: 0 },
            ], { duration: MINES_LIT_MS, delay });

            // Уже открытые алмазы рядом толкает от мины
            if (!cell.classList.contains('safe')) return;
            const away = hit * MINES_HIT_PUSH_PX / distance;
            cell.animate([
                { transform: 'none', easing: ease },
                { transform: `translate(${(dx * away).toFixed(2)}px, ${(dy * away).toFixed(2)}px) scale(${(1 - hit * 0.04).toFixed(3)})`, offset: 0.24, easing: ease },
                { transform: 'none' },
            ], { duration: MINES_HIT_MS, delay });
        });
    }

    /** Свет на ячейке лежит поверх плитки и лунки: только прозрачность, ячейка под ним не перерисовывается. */
    _lightCell(cell, kind, angle = 0) {
        cell.insertAdjacentHTML('beforeend', `<span class="cell-lit ${kind}" aria-hidden="true" style="--lit-angle:${angle.toFixed(0)}deg"></span>`);
        return cell.lastElementChild;
    }

    /** Плитку сдувает от мины или вверх при выводе. Долетела: её слой сразу убирается, в пик волны на слоях только то, что видно. */
    _blowTile(cell, delay, awayX, awayY) {
        const motion = cell.querySelector('.cell-back').animate([
            { opacity: 1, transform: 'none' },
            { opacity: 0, transform: `translate(${(awayX * MINES_TILE_PUSH_PX).toFixed(2)}px, ${(awayY * MINES_TILE_PUSH_PX).toFixed(2)}px) scale(0.82)` },
        ], { duration: MINES_FLIP_OUT_MS, delay, easing: MINES_EASE_IN, fill: 'forwards' });
        motion.onfinish = () => {
            cell.classList.add('is-settled');
            motion.cancel();
        };
        this._tileMotion.push(motion);
    }

    _stopTiles() {
        this._tileMotion.forEach(motion => motion.cancel());
        this._tileMotion = [];
    }

    /**
     * Конец партии: всё, что лежало на поле. После взрыва волна идёт от мины по расстоянию,
     * при выводе снизу, от кнопки «Забрать». boom: через сколько мс удар.
     */
    _revealField(explodedRow, explodedCol, boom = 0) {
        if (!this.gridData) return;
        const blast = explodedRow !== null && explodedRow !== undefined;
        const next = [];
        for (let r = 0; r < this.gridData.length; r++) {
            for (let c = 0; c < this.gridData[r].length; c++) {
                if (r === explodedRow && c === explodedCol) continue; // уже показана
                if (this.revealedCells.has(`${r}-${c}`)) continue;
                const cell = document.getElementById(`mines-cell-${r}-${c}`);
                if (!cell || cell.classList.contains('revealed')) continue;

                let delay = 0;
                if (!this._calm) {
                    delay = blast
                        ? boom + MINES_WAVE_START_MS + Math.round(Math.hypot(r - explodedRow, c - explodedCol) * MINES_WAVE_STEP_MS)
                        : this._wonDelay(r, c);
                }

                const mine = this.gridData[r][c] === 1;
                const away = blast ? Math.hypot(c - explodedCol, r - explodedRow) : 1;
                const open = (passed) => {
                    this._openCell(cell, [mine ? 'game-over-mine' : 'game-over-gem'], mine ? 'мина' : 'алмаз', { delay: delay - passed });
                    if (!this._calm) this._blowTile(cell, delay - passed, blast ? (c - explodedCol) / away : 0, blast ? (r - explodedRow) / away : -1);
                };
                if (!blast && delay >= MINES_WAVE_LEAD_MS) next.push(open);
                else open(0);
            }
        }
        // Лунки лежат в общем слое поля, поэтому одной пачкой, а не на каждый ряд. При выводе первый кадр волны не ждёт тех, до кого она ещё не дошла
        if (next.length) this._later(() => next.forEach(open => open(MINES_WON_NEXT_MS)), MINES_WON_NEXT_MS);
    }

    _wonDelay(row, col) {
        const last = this._gridSize - 1;
        return (last - row) * MINES_WON_ROW_MS + Math.round(Math.abs(col - last / 2) * MINES_WON_SIDE_MS);
    }

    /**
     * Вывод: зелёная волна проходит по всему полю, собранные алмазы на ней отзываются и остаются
     * в зелёной кромке: это и есть пересчёт того, что забрал игрок. Без движения кромка сразу на месте.
     */
    _countStones() {
        this.elements.grid.querySelectorAll('.mines-cell').forEach(cell => {
            const safe = cell.classList.contains('safe');
            if (!safe && this._calm) return;
            const delay = this._calm ? 0 : this._wonDelay(Number(cell.dataset.row), Number(cell.dataset.col));
            // Последний алмаз партии доигрывает своё открытие, второй толчок ему не нужен
            const counted = safe && !cell.classList.contains('is-opening');
            this._ahead(delay, rest => {
                cell.style.setProperty('--hit-d', `${rest}ms`);
                this._lightCell(cell, safe ? 'is-paid' : 'is-won');
                if (!counted) return;
                cell.style.setProperty('--count-d', `${rest}ms`);
                cell.classList.add('counted');
            });
        });
    }

    /** Большой выигрыш: знаки валюты падают внутри поля и обрезаются его краем, один раз. */
    _rainInField() {
        if (this._calm) return;
        const section = this.elements.gridSection;
        const glyph = this.app.currencyGlyph(this.currency);
        const between = (from, to) => from + Math.random() * (to - from);

        let marks = '';
        for (let i = 0; i < MINES_RAIN_MARKS; i++) {
            marks += `
                <span class="mines-rain-mark" style="left:${between(2, 92).toFixed(1)}%;font-size:${between(14, 24).toFixed(0)}px">${glyph}</span>
            `;
        }

        const fall = section.offsetHeight + 48;
        const rain = document.createElement('div');
        rain.className = 'mines-rain';
        rain.setAttribute('aria-hidden', 'true');
        rain.innerHTML = marks;
        section.appendChild(rain);
        Array.from(rain.children).forEach(mark => mark.animate([
            { opacity: 1, transform: 'translate3d(0, 0, 0) rotate(0deg)', easing: MINES_EASE_IN },
            { opacity: 1, offset: 0.8, easing: MINES_EASE_IN },
            { opacity: 0, transform: `translate3d(${between(-24, 24).toFixed(0)}px, ${fall}px, 0) rotate(${between(-160, 160).toFixed(0)}deg)` },
        ], { duration: MINES_RAIN_FALL_MS, delay: between(0, 400), fill: 'both' }));
        this._later(() => rain.remove(), MINES_RAIN_MS);
    }

    /**
     * Поле в покое. animate: плашки ложатся обратно поверх лунок, и те убираются уже под ними,
     * поэтому пустых кадров нет. Если партия началась раньше, _enterPlayingState снимает лунки сам.
     */
    _resetGrid(animate = false) {
        const { grid, gridSection } = this.elements;
        this._stopBlast();
        this._stopTiles();
        gridSection.classList.remove('is-blast', 'is-sticker', 'is-won');
        gridSection.querySelector('.mines-field-light').style.removeProperty('inset');

        const closing = animate && !this._calm;
        grid.querySelectorAll('.mines-cell').forEach(cell => {
            if (closing && cell.querySelector('.cell-front')) {
                cell.classList.remove('instant', 'pending', 'is-waiting', 'is-breathing', 'is-settled');
                cell.classList.add('disabled', 'is-closing');
                cell.setAttribute('aria-disabled', 'true');
                cell.setAttribute('aria-label', this._cellLabel(Number(cell.dataset.row), Number(cell.dataset.col), 'закрыта'));
            } else {
                this._clearCell(cell);
            }
        });
        if (closing) {
            this._later(() => grid.querySelectorAll('.mines-cell.is-closing').forEach(cell => this._clearCell(cell)), MINES_CLOSE_MS);
        }
    }

    _clearCell(cell) {
        cell.querySelector('.cell-front')?.remove();
        cell.querySelector('.cell-lit')?.remove();
        cell.className = 'mines-cell disabled';
        MINES_CELL_VARS.forEach(name => cell.style.removeProperty(name));
        cell.setAttribute('aria-disabled', 'true');
        cell.setAttribute('aria-label', this._cellLabel(Number(cell.dataset.row), Number(cell.dataset.col), 'закрыта'));
    }

    /** Итог встаёт в панель под полем и остаётся до новой партии. */
    _showResult(isWin, amount, delay = 0) {
        const render = () => {
            const gems = this.revealedCells.size;
            this.app.renderResult(this.elements.resultSlot, {
                win: isWin,
                amount,
                currency: this.currency,
                note: isWin
                    ? `${this.app.formatMultiplier(this.currentMultiplier)} за ${gems} ${this._plural(gems, 'алмаз', 'алмаза', 'алмазов')}`
                    : 'Ставка потеряна',
            });
            this.elements.hud.classList.add('is-finished');
        };
        if (delay) this._later(render, delay);
        else render();
    }

    // ===================================
    //  Multiplier Preview
    // ===================================

    _stepHtml(multiplier) {
        return `<span class="mines-mult-step">${this.app.formatMultiplier(multiplier)}</span>`;
    }

    /** Лента шагов партии: строится один раз, дальше меняются только отметки. */
    _buildRuler() {
        const ruler = this.elements.multPreview;
        ruler.removeAttribute('data-result');
        ruler.innerHTML = this.multipliersPreview.map(step => this._stepHtml(step.multiplier)).join('');
        ruler.scrollLeft = 0;
        this._rulerPlaces = null;
    }

    /** Куда прокрутить ленту, чтобы шаг встал по центру. Отметка ширину шага не меняет: места мерятся один раз на партию. */
    _rulerPlace(index) {
        const ruler = this.elements.multPreview;
        if (this._rulerPlaces?.length !== ruler.children.length) {
            const room = ruler.clientWidth;
            this._rulerPlaces = Array.from(ruler.children, step => Math.max(0, step.offsetLeft - (room - step.offsetWidth) / 2));
        }
        return this._rulerPlaces[index];
    }

    /** Отметки по числу открытых алмазов: пройденные, текущий шаг и следующий. */
    _syncRuler(instant = false) {
        const ruler = this.elements.multPreview;
        const reached = this.revealedCells.size;

        // Превью короче партии: шаги за его краем приходят в ответах хода
        if (ruler.children.length < reached) ruler.insertAdjacentHTML('beforeend', this._stepHtml(this.currentMultiplier));
        if (this.nextStep && ruler.children.length === reached) ruler.insertAdjacentHTML('beforeend', this._stepHtml(this.nextStep.multiplier));

        // Прокрутка раньше отметок: она читает раскладку, а пока ничего не записано, раскладка чистая и пересчитывать нечего
        const anchor = Math.max(reached - 1, 0);
        if (ruler.children[anchor]) ruler.scrollTo({ left: this._rulerPlace(anchor), behavior: instant || this._calm ? 'auto' : 'smooth' });

        Array.from(ruler.children).forEach((step, index) => {
            const number = index + 1;
            step.classList.toggle('done', number < reached);
            step.classList.toggle('current', number === reached);
            step.classList.toggle('next', number === reached + 1);
        });
    }

    _setResultOnRuler(result) {
        this.elements.multPreview.dataset.result = result;
    }

    // ===================================
    //  Utilities
    // ===================================

    _updateMinesCountButtons() {
        if (!this.elements.countButtons) return;
        this.elements.countButtons.querySelectorAll('.mines-count-btn').forEach(btn => {
            const active = parseInt(btn.dataset.count) === this.minesCount;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
            if (active) {
                const row = this.elements.countButtons;
                const left = btn.offsetLeft - row.offsetLeft;
                if (left < row.scrollLeft || left + btn.offsetWidth > row.scrollLeft + row.clientWidth) {
                    row.scrollLeft = left - (row.clientWidth - btn.offsetWidth) / 2;
                }
            }
        });
        if (this.elements.countDisplay && this.config) {
            // Отклик на выбор: шанс первого хода. Множитель сервер отдаёт только на старте
            const cells = this.config.grid_size ** 2;
            const percent = Math.floor((cells - this.minesCount) / cells * 100);
            this.elements.countDisplay.innerHTML = `${Number(this.minesCount)} ${this._plural(this.minesCount, 'мина', 'мины', 'мин')}, шанс<span class="mines-note-long"> на алмаз</span> ${percent}%`;
        }
    }

    /** Поле отзывается на выбор числа мин короткой волной света, одинаковой на всех плитках: ничего о том, где лежат мины, она не говорит. */
    _waveField() {
        if (this._calm) return;
        const { gridSection } = this.elements;
        gridSection.classList.remove('is-choosing');
        void gridSection.offsetWidth;
        gridSection.classList.add('is-choosing');
    }

    _plural(count, one, few, many) {
        const tens = count % 100;
        const units = count % 10;
        if (tens >= 11 && tens <= 14) return many;
        if (units === 1) return one;
        if (units >= 2 && units <= 4) return few;
        return many;
    }

    /** До партии кнопка показывает сумму из поля ввода, а причина отказа лежит в самом поле. */
    _syncBet() {
        const { betInput, actionBtn, btnText, quickBets, halfBtn, doubleBtn } = this.elements;
        if (!betInput || this.phase !== 'setup' || this._starting) return;

        const value = this._betValue();
        const problem = this._betProblem(value);
        const filled = Number.isFinite(value) && value > 0;
        const info = this.app.currencyInfo();
        const most = Math.floor(this.app.userBalance);

        // Пустое поле не ошибка, игрок ещё печатает
        this.amount.setHint(this.amount.isEmpty() ? '' : problem);

        // То, что сейчас не сработает, видно до нажатия
        halfBtn.disabled = most < info.min_bet || (filled && value <= info.min_bet);
        doubleBtn.disabled = most < info.min_bet || (filled && value >= most);

        btnText.innerHTML = filled
            ? `Поставить ${this.app.formatAmount(value)} ${this.app.currencyGlyph(this.app.currency)}`
            : 'Поставить';
        actionBtn.disabled = Boolean(problem);

        quickBets.querySelectorAll('.mines-quick-bet-btn').forEach(chip => {
            const amount = chip.dataset.amount === 'max' ? Math.floor(this.app.userBalance) : parseFloat(chip.dataset.amount);
            chip.classList.toggle('active', filled && amount === value);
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
