// =============================================
//  ADVANCE STARS - SPA Controller
//  Игры на звёзды Telegram. Клиент перенесён из Advance Iris, где валют две:
//  механика валют осталась, в CURRENCY_ORDER одна stars, и выбор валюты не показывается
// =============================================

const API_URL = window.location.origin;

/**
 * Версия статики берётся из адреса самого app.js (?v=... в index.html). С ней
 * же грузятся стили и скрипты игр, поэтому после выкладки достаточно поднять
 * номер в index.html: страница не кэшируется, и все файлы придут новыми.
 */
const ASSET_VERSION = (() => {
    try {
        return new URL(document.currentScript.src).searchParams.get('v') || 'dev';
    } catch (error) {
        return 'dev';
    }
})();

function versioned(url) {
    return `${url}${url.includes('?') ? '&' : '?'}v=${encodeURIComponent(ASSET_VERSION)}`;
}

/**
 * Слабое устройство. Telegram для Android сам сообщает класс производительности
 * в User-Agent и просит убирать там эффекты; на прочих Android судим по памяти и
 * числу ядер. На iOS такие цифры ничего не значат, там эффекты остаются. Класс
 * html.perf-low выключает тяжёлое в стилях, app.perfLow то же для скриптов игр. Сам класс Telegram ('LOW', 'AVERAGE',
 * 'HIGH' или null, если клиент его не назвал) лежит в app.perfClass: по нему сильное устройство получает больше, чем обычное.
 */
const PERF_CLASS = (() => {
    const reported = navigator.userAgent.match(/Telegram-Android\/[^(]*\([^)]*;\s*(LOW|AVERAGE|HIGH)\)/i);
    return reported ? reported[1].toUpperCase() : null;
})();

const PERF_LOW = (() => {
    const ua = navigator.userAgent;
    if (PERF_CLASS) return PERF_CLASS === 'LOW';
    if (!/Android/i.test(ua)) return false;
    return (navigator.deviceMemory || 8) <= 2 || (navigator.hardwareConcurrency || 8) <= 4;
})();

document.documentElement.classList.toggle('perf-low', PERF_LOW);

// Lottie для анимаций TGS: своя копия облегчённой сборки lottie-web 5.12.2. Только SVG,
// выражения After Effects она не исполняет и обходится без eval. Выражение в наших стикерах
// одно, в rocketanimation.tgs: оно возвращает значение своего же свойства, и без него рисунок
// тот же. Грузится, только когда нужна анимация.
const LOTTIE_URL = versioned('/static/assets/lottie_light.min.js');

// Выбранная валюта переживает перезапуск мини-приложения
const CURRENCY_STORAGE_KEY = 'advance-iris.currency';
const CURRENCY_ORDER = ['stars'];

/**
 * Правила валют на случай, если сервер их не прислал. Совпадают с
 * webapp/games/common/stakes.py; при входе их заменяет ответ /api/auth/verify.
 */
const DEFAULT_CURRENCIES = {
    stars: { symbol: '⭐', title: 'Звёзды', min_bet: 1, max_bet: null, presets: [10, 50, 100, 500], default_bet: 10 },
};

/**
 * Пополнение звёздами Telegram, плюс у кошелька в шапке. Правила (минимум, максимум, быстрые суммы) приходят в ответе входа, см.
 * webapp/backend/deposit.py. Кнопка просит у сервера счёт (POST /api/deposit/invoice) и открывает его окном оплаты Telegram прямо поверх
 * приложения. Звёзды зачисляет бот, когда Telegram пришлёт ему платёж: статус paid ещё не значит, что баланс вырос.
 * После оплаты окно ждёт зачисления: пока приложение на экране, раз в FAST_MS первые FAST_FOR_MS после оплаты или возврата,
 * потом раз в SLOW_MS, всего WAIT_MS. В фоне не спрашивает, вернулся: сразу. INVOICE_MS: столько ждём счёт от сервера.
 * SENT_MS: столько главная кнопка после оплаты говорит «Оплачено» и не принимает повтор, NOTE_IN_MS: проявление строки под ней.
 */
const DEPOSIT = {
    INVOICE_API: '/api/deposit/invoice',
    INVOICE_MS: 15000,
    FAST_MS: 2000,
    SLOW_MS: 15000,
    FAST_FOR_MS: 120000,
    WAIT_MS: 15 * 60000,
    OUT_MS: 200,
    BUMP_MS: 1400,
    SENT_MS: 2400,
    NOTE_IN_MS: 320,
};

/**
 * Карточки игр на главной и в «Все игры», название в шапке игры.
 * Сама игра подключается через GAME_MODULES.
 * description: строка на главной. stat: крупная цифра и подпись в «Все игры», lead и unit при ней приглушены.
 * Числа в них это правила из game_engine.py каждой игры: меняются правила, меняются и здесь. У Краша цифра берётся из настоящих раундов, до них прочерк.
 */
const GAMES_CONFIG = [
    {
        id: 'crash',
        name: 'Краш',
        description: 'Забирай, пока ракета не упала',
        stat: { value: '–,––×', pending: true, note: 'Забирай, пока летит' },
        object: versioned('/static/assets/icons/crash.webp'),
    },
    {
        id: 'mines',
        name: 'Мины',
        description: 'Обойди до 24 мин',
        stat: { value: '5×5', note: 'От 3 до 24 мин на поле' },
        object: versioned('/static/assets/icons/mines.webp'),
    },
    {
        id: 'tower',
        name: 'Башня',
        description: 'Поднимись на 10 этажей',
        stat: { value: '10', unit: 'этажей', note: 'Одно окно из трёх пустое' },
        object: versioned('/static/assets/icons/tower.webp'),
    },
    {
        id: 'balloon',
        name: 'Шарик',
        description: 'Надуй до 11×',
        stat: { lead: 'до', value: '11×', note: '+0,1× за надувание' },
        object: versioned('/static/assets/icons/balloon.webp'),
    },
    {
        id: 'puck',
        name: 'Шайба',
        description: 'Останови шайбу в мишени',
        stat: { lead: 'до', value: '10×', note: 'Пять размеров мишени' },
        object: versioned('/static/assets/icons/puck.webp'),
    },
    {
        id: 'fishing',
        name: 'Рыбалка',
        description: 'Не порви леску',
        stat: { lead: 'до', value: '50×', note: 'Три глубины, свой улов' },
        object: versioned('/static/assets/icons/fishing.webp'),
    },
];

// Витрина главной, раздел «Ещё игры»: четыре игры, состав выбирает владелец. Остальные игры стоят только во «Все игры».
// Порядок как на экране: Рыбалка и под ней Мины слева, высокая Башня справа, ниже Шайба во всю ширину. Места Башни и Шайбы заданы в .quick-games-grid в styles.css
const HOME_GAMES = ['fishing', 'tower', 'mines', 'puck'];

const PRODUCT_NAME = 'LOOT STARS';

// Вкладки капсулы в её порядке: по нему экраны едут вперёд или назад. Всё остальное игры: в них капсула уезжает, а в шапке «Назад»
const TAB_ROUTES = ['home', 'games', 'contest'];

/**
 * Конкурс, третья вкладка. Данные даёт GET /api/contest, форма ответа в devtools/CONTEST.md. Опрос идёт, только пока вкладка на экране и приложение не свёрнуто,
 * и сразу при возврате на неё, например из игры. Отсчёт до итогов пишется раз в минуту, в последние сутки раз в секунду, иначе в покое кадров нет.
 * Утка с билетом в шапке экрана рисуется стилями .contest-duck из слоёв assets/contest/duck-ticket-*.svg.
 */
const CONTEST = {
    API: '/api/contest',
    STATUSES: ['none', 'active', 'counting', 'finished'],
    POLL_MS: 15000,
    TIMEOUT_MS: 10000,
    TOP: 10,
    TICKET_PRICE: 10,
    // Приглашение в конкурс: t.me/<бот>?startapp=contest_<ID пригласившего> открывает мини-приложение, код приходит в initData как start_param.
    // Привязку делает сервер сам при входе, см. «Приглашения: добавки к GET /api/contest» в devtools/CONTEST.md, страница только открывает вкладку
    INVITE_PARAM: /^contest_[A-Za-z0-9_-]{1,64}$/,
    COPIED_MS: 2000,
};

// Даты конкурса по Москве, как в боте: «30 ноября, 00:00 МСК» у игрока в любом поясе. Москва живёт в UTC+3 без перехода на летнее время,
// поэтому время сдвигается на 3 часа и пишется как UTC: пояс UTC есть в любом браузере, а базы поясов в старых WebView может не быть
const CONTEST_MSK_MS = 3 * 3600000;
const CONTEST_DAY = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const CONTEST_TIME = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' });

// Сколько живёт невидимая отрисовка Башни, см. _warmTowerView: браузер рисует её, пока свободен
const VIEW_WARMUP_MS = 3000;
// Строка браузера, на котором экран Башни уже рисовался целиком
const TOWER_WARM_KEY = 'advance-iris.tower-warm';

/**
 * Полёт один у игры и карточки Краша на главной: шкала, волна, полоса за ракетой, дуга взлёта, падение, лента раундов.
 * Игра грузится позже и берёт отсюда и числа, и функции flight*: GRAPH в crash.js и ROCKET в rocket.js начинаются с этого объекта.
 */
const CRASH_FLIGHT = {
    // Шкала множителя едет мимо ракеты справа налево. Путь на единицу логарифма множителя в ширинах поля и степень, с которой растёт скорость, см. flightCourseAt
    COURSE_PER_LOG: 1.3,
    COURSE_POWER: 0.4,
    // Шаги шкалы вложены друг в друга, при смене шага линии не скачут. Линия горит, пока до соседа её шага не меньше TICK_GAP, к TICK_FADE_GAP гаснет. С краёв поля входит плавно, на TICK_EDGE
    COURSE_STEP: 0.25,
    TICK_GAP: 64,
    TICK_FADE_GAP: 40,
    TICK_EDGE: 16,
    TICK_LABEL_TOP: 7,
    LABEL_HEIGHT: 16,
    // Неподвижные ряды: зазор от высоты сцены, их примерно GRID_LINES, на высоком поле не гуще
    GRID_LINES: 7,
    GRID_GAP_MIN: 44,
    GRID_GAP_MAX: 72,
    GRID_BASE_ROOM: 16,
    // Сплошная полоса за ракетой, залитая до пола: сколько заходит под корпус от стороны кадра ракеты, заливка у линии полёта, её потолок на вспышке вывода и доля от неё у пола
    TRAIL_UNDER: 0.16,
    TRAIL_ALPHA: 0.24,
    TRAIL_ALPHA_MAX: 0.6,
    TRAIL_FLOOR: 0.3,
    // Свет после краша: доля от обычного
    CRASH_LIGHT: 0.7,
    // Чем выше раунд, тем горячее свет: к 100× на эту долю ярче
    HEAT: 0.5,
    HEAT_FULL_AT: 100,
    // Волна: ракета без пауз то поднимается, то опускается, верх полосы повторяет её путь. Размах от высоты сцены и не больше доли кадра ракеты, сколько ширин поля в секунду она уезжает влево.
    // Запас под ракету до шапки и пола от стороны её кадра. С какой секунды раунда начинается: после дуги взлёта. Шаг точек верхнего края
    WAVE_HEIGHT: 0.11,
    WAVE_MAX: 0.55,
    WAVE_SCROLL: 0.18,
    WAVE_ROOM: 0.36,
    WAVE_FROM: 1.5,
    WAVE_STEP: 8,
    // Случайна только длительность каждого подъёма и спуска, в секундах, высота ровная, см. FlightWave. Первый подъём короче, эта доля от выпавшей: до вершины там четверть колебания, а короткий раунд тоже должен успеть покачаться. Наклон носа на самом быстром куске в радианах и сколько кадров компоновщика на кусок
    WAVE_SECONDS: [2.5, 6],
    WAVE_FIRST: 0.6,
    WAVE_TILT: 0.32,
    WAVE_TILT_STEPS: 6,

    // Картинка смотрит вверх-вправо на 45°. Точка кадра в конце линии за соплом лежит на оси ракеты, в огне: та же в .crash-flyer и на главной
    HEADING: Math.PI / 4,
    ANCHOR_X: 0.2,
    ANCHOR_Y: 0.8,
    // По оси от этой точки до центра ракеты и до носа, в сторонах кадра
    CENTER: 0.5,
    NOSE: 0.94,
    // Сторона кадра от ширины поля: не меняется между фазами, ракета одного размера на старте и в полёте
    BOX_MIN: 56,
    BOX_MIN_WIDTH: 286,
    BOX_PER_PX: 0.29,
    BOX_MAX: 88,
    // Стикер идёт от кадров поля, медленнее своих 60 в секунду: ракета стоит посреди поля, и быстрый огонь читается как дрожь
    STICKER_PER_MS: 0.042,
    // В полёте стикер ходит туда и обратно по спокойному участку, кадры 120–202 из 180 по кругу. На остальных он за 0,4 с сжимается на четверть и скачет на 5% кадра за кадр: посреди поля это та самая тряска. CALM_START: с этого места участка идёт кадр 0
    CALM_FROM: 120,
    CALM_SPAN: 82,
    CALM_START: 60,
    // Старт: без огня, слева на базовой линии, нос вверх-вправо
    PAD_INSET: 14,
    PAD_Y: 0.1,
    // Дуга со старта на середину поля, нос выравнивается вправо
    RISE_MS: 1500,
    RISE_HANDLE: 0.42,
    // Точки дуги для полосы за ракетой не гуще этого: ломаная из двух десятков отрезков глаз видит кривой
    CLIMB_STEP: 12,
    // Сила полёта от 0 до 1: на ней растут след и линии воздуха. Логарифм множителя: 2× чуть, 5× половина, 20× всё
    POWER_FROM: 1.25,
    POWER_SPAN: Math.log(16),
    // Редкий вдох: тяга плавно вытягивает ракету вдоль оси, потом сжимает, дальше долгая пауза. Поперёк она меняется в обратную сторону, сопло стоит на месте. Скорость не растёт с множителем. Вдоль, поперёк, доля цикла
    PULSE: [[1, 1, 0], [1.07, 0.975, 0.24], [0.965, 1.015, 0.46], [1, 1, 0.66], [1, 1, 1]],
    PULSE_MS: 4800,
    // Линии воздуха вокруг ракеты, каждая в своей дорожке по обе стороны от неё: смещение от оси в сторонах кадра и с какой доли пути начинает
    STREAK_LANES: [[0.55, 0], [-0.55, 0.5], [0.8, 0.72], [-0.8, 0.22], [1, 0.36], [-1, 0.86]],
    STREAKS_FROM: 4,
    STREAK_REACH: 1,
    STREAK_IN_MS: 500,
    STREAK_OUT_MS: 320,
    STREAK_SPEED: 240,
    STREAK_SPEED_POWER: 300,
    STREAK_LENGTH: 10,
    STREAK_LENGTH_POWER: 10,
    STREAK_WIDTH: 1.25,
    STREAK_ALPHA: 0.42,
    STREAK_ALPHA_POWER: 0.2,
    // Падение: тяги нет, летит дальше по инерции, нос клюёт вниз, уходит за край поля
    FALL_SPEED: 140,
    FALL_SPEED_POWER: 110,
    FALL_GRAVITY: 1150,
    FALL_EDGE: 0.6,
    FALL_TURN_MS: 820,
    FALL_NOSE: (-100 * Math.PI) / 180,
    FALL_SHRINK: 0.18,
    FALL_END_MS: 1400,
    // Что остаётся на поле: красный бежит по полосе от ракеты назад, в точке падения кольцо и точка
    RED_WAVE_MS: 260,
    RING_MS: 560,
    POINT: 4,
    POINT_HALO: 1.5,
    // Лента раундов. Длина чёрточки идёт по логарифму множителя, полная с RIBBON_FULL_AT: там начинается последний цвет шкалы. Слот уже RIBBON_WIDE_SLOT: двузначный множитель входит только без дробной части.
    // Столько раундов в ленте. Слева место подписи ряда, справа поле. Слот не уже RIBBON_MIN_SLOT, иначе число не войдёт: на узком экране подписи нет
    RIBBON_FULL_AT: 30,
    RIBBON_WIDE_SLOT: 44,
    RIBBON_SLOTS: 6,
    RIBBON_LEFT: 60,
    RIBBON_RIGHT: 16,
    RIBBON_MIN_SLOT: 36,
};

/**
 * Карточка Краша на главной. Мест в ленте столько же, сколько раундов хранит сервер. Раунд длится
 * не меньше 15 с приёма ставок, поэтому опроса раз в 10 с хватает, чтобы не пропустить ни один.
 */
const CRASH_HERO = {
    SLOTS: CRASH_FLIGHT.RIBBON_SLOTS,
    REFRESH_MS: 10000,
    // Показ отстаёт на период опроса с запасом на сеть: каждый кадр полёта уже подтверждён ответом сервера
    DELAY_MS: 11000,
    // Рост множителя, webapp/games/crash/game_engine.py
    GROWTH_RATE: 0.15,
    HOLD_MS: 2600,
    FADE_MS: 320,
    SLIDE_MS: 480,
    FALL_MS: 720,
    NUMBER_EVERY_MS: 50,
    ROCKET_FRAME_MS: 33,
    STALE_FAILS: 2,
    MAX_DPR: 3,
    // Сцена карточки ниже поля игры. На сколько ракете можно подняться над графиком: справа от подписи под цифрой свободно. Размах волны от высоты сцены и больше, чем в игре. Запас холста над этой границей под наклон ракеты
    BLEED: 30,
    WAVE_HEIGHT: 0.24,
    BLEED_ROOM: 12,
    // Сторона кадра как в игре, но не больше этого: иначе график тесен, а лист кадров мылится
    ROCKET_BOX_MAX: 72,
    ROCKET_STILL: versioned('/static/assets/webm/rocket.webp'),
    ROCKET_STICKER: '/static/assets/tgs/rocketanimation.tgs',
    // Кадры того же стикера листом, через один, без белых линий: их рисует холст. Собирает devtools/bake-rocket.mjs: 10 в ряд, поле 2 px. Игра берёт лист под свой кадр, карточка всегда меньший, см. _loadSheet
    ROCKET_SHEETS: [
        { cell: 176, url: versioned('/static/assets/webm/rocket-solo-176.webp') },
        { cell: 264, url: versioned('/static/assets/webm/rocket-solo-264.webp') },
    ],
    ROCKET_STICKER_FRAMES: 180,
    // Падение: через столько двигатель встал. Огонь запечён в кадр, он отрезается этим многоугольником, тем же, что в .crash-hero-rest img
    FLAME_OUT_MS: 170,
    UNLIT: [[0, 0], [1, 0], [1, 1], [0.33, 1], [0.25, 0.83], [0.3, 0.63], [0, 0.64]],
    ROCKET_SHEET_FRAMES: 90,
    ROCKET_SHEET_COLS: 10,
    ROCKET_SHEET_GAP: 2,
    // Цвет линии значит одно: как высоко ушёл раунд. Ниже 2× серый, от 2× зелёный эталона, от 10× жёлтый, внутри зелёного и жёлтого выше значит ярче, красный только у падения. Серый держит 4,5:1 на поле: числа ленты этого же цвета.
    // Точки краша с двумя знаками: стоп 1,999 стоит между 1,99× и 2,00×. true конец перехода через порог: в полёте он идёт полсекунды, у законченного раунда его нет, см. heroHue
    HUES: [
        [1, [140, 140, 140]],
        [1.999, [166, 166, 166]],
        [2.16, [48, 201, 149], true],
        [3, [55, 213, 159]],
        [5, [72, 225, 170]],
        [9.999, [113, 240, 190]],
        [10.8, [240, 184, 81], true],
        [20, [250, 199, 87]],
        [30, [255, 213, 111]],
    ],
};

// Подпись «9 мин» в ленте выигрышей стареет сама, к серверу за этим ходить незачем
const WINS_AGE_REFRESH_MS = 30000;

// Анимации итога партии во всех играх
const RESULT_ANIMATIONS = [
    '/static/assets/tgs/duckthrowingstars.tgs',
    '/static/assets/tgs/cryingduck.tgs',
];

// Те же утки готовым анимированным WebP, кадр в кадр из стикеров. Собирает devtools/bake-ducks.mjs
const RESULT_REELS = {
    [RESULT_ANIMATIONS[0]]: versioned('/static/assets/webm/duck-win.webp'),
    [RESULT_ANIMATIONS[1]]: versioned('/static/assets/webm/duck-lose.webp'),
};

/**
 * Утка файлом или стикером Lottie, выбор только здесь: вернуть Lottie всем значит вернуть false. Файл играет на компоновщике, а кадры Lottie занимали почти весь главный поток
 * на все 3 с показа. Движок как isChromium в assets/glass.js: как такой файл играет WebKit, проверить негде. Без движения нужен один кадр, а файлы тяжелее стикеров.
 */
function duckReelsAllowed() {
    const agent = navigator.userAgent;
    return /Chrome\/\d+/.test(agent) && !/CriOS|FxiOS|Firefox/.test(agent)
        && !PERF_LOW && !navigator.connection?.saveData
        && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Утка файлом, для итога выглядит как анимация Lottie. Картинка играет один раз с первого показа и замирает на последнем кадре, поэтому на каждый показ своя,
 * разобранная заранее. Главному потоку делать нечего, поэтому isPaused всегда true: подготовка в паузах его не ждёт.
 */
class DuckReel {
    constructor(blob) {
        this.blob = blob;
        this.box = document.createElement('div');
        this.box.className = 'result-anim';
        this.isPaused = true;
        this.armed = false;
    }

    arm() {
        this.armed = false;
        this.arming = (async () => {
            const image = new Image();
            image.alt = '';
            const url = URL.createObjectURL(this.blob);
            image.src = url;
            try {
                await image.decode();
            } finally {
                URL.revokeObjectURL(url);
            }
            this.box.replaceChildren(image);
            this.armed = true;
        })();
        return this.arming;
    }

    goToAndPlay() {}

    /** Показ окончен, см. _sweepAnimations. Не вышло: следующий итог соберёт стикер. */
    goToAndStop() {
        this.arm().catch(() => {});
    }
}

// Как часто заранее собираемая утка переспрашивает, не кончились ли кадры игры
const QUIET_RETRY_MS = 300;

/**
 * Модули игр: стили, скрипт и класс, который скрипт объявляет. Класс
 * объявлен в отдельном файле и становится виден только после его загрузки,
 * поэтому достаётся функцией. animations заранее грузятся после входа
 * в игру, чтобы итог первой партии показался сразу. skeleton: высоты блоков
 * под полем в настройке, с ними каркас при загрузке совпадает с экраном игры.
 * На низком экране панель ужимается, граница та же, что в @media в styles.css.
 */
const isLowScreen = () => window.matchMedia('(max-height: 640px)').matches;

/**
 * Шайба: поле квадратное, и ряд быстрых сумм в панели остаётся, только пока с ним поле во всю ширину экрана.
 * Одно правило на каркас загрузки и на саму игру, см. _fit в puck.js. 340 это панель с этим рядом, её отступ снизу и поля вокруг поля игры,
 * высоты те же, что в styles.css. Вырез экрана снизу берётся у капсулы навигации: её отступ это он и 12 px.
 */
const puckHasPresets = () => {
    if (isLowScreen()) return false;
    const view = document.getElementById('view-container');
    const safeBottom = Math.max(0, parseFloat(getComputedStyle(document.getElementById('tab-bar')).paddingBottom) - 12) || 0;
    const side = Math.min(view.clientWidth, 560) - 32;
    return view.clientHeight - safeBottom - 340 >= side;
};

/**
 * Рыбалка: ряд быстрых сумм в панели остаётся, только пока с ним озеру хватает высоты. Одно правило на каркас загрузки и на саму игру,
 * см. _fit в fishing.js. 352 это панель с этим рядом, её отступ снизу и поля вокруг поля игры, высоты те же, что в styles.css; 280 это озеро,
 * ниже которого ряд не стоит своей высоты. Вырез экрана снизу берётся у капсулы навигации, как у Шайбы.
 */
const fishingHasPresets = () => {
    if (isLowScreen()) return false;
    const view = document.getElementById('view-container');
    const safeBottom = Math.max(0, parseFloat(getComputedStyle(document.getElementById('tab-bar')).paddingBottom) - 12) || 0;
    return view.clientHeight - safeBottom - 352 >= 280;
};

const GAME_MODULES = {
    crash: {
        css: '/static/games/crash/crash.css',
        js: '/static/games/crash/crash.js',
        parts: ['/static/games/crash/rocket.js'],
        getClass: () => (typeof CrashGame !== 'undefined' ? CrashGame : null),
        animations: RESULT_ANIMATIONS,
        get skeleton() { return isLowScreen() ? [116] : [170]; },
    },
    mines: {
        css: '/static/games/mines/mines.css',
        js: '/static/games/mines/mines.js',
        getClass: () => (typeof MinesGame !== 'undefined' ? MinesGame : null),
        animations: RESULT_ANIMATIONS,
        get skeleton() { return isLowScreen() ? [152] : [170]; },
    },
    tower: {
        css: '/static/games/tower/tower.css',
        js: '/static/games/tower/tower.js',
        getClass: () => (typeof TowerGame !== 'undefined' ? TowerGame : null),
        animations: RESULT_ANIMATIONS,
        get skeleton() { return isLowScreen() ? [116] : [128]; },
    },
    balloon: {
        css: '/static/games/balloon/balloon.css',
        js: '/static/games/balloon/balloon.js',
        parts: ['/static/games/balloon/rubber.js', '/static/games/balloon/bounce.js', '/static/games/balloon/pop.js', '/static/games/balloon/liftoff.js'],
        getClass: () => (typeof BalloonGame !== 'undefined' ? BalloonGame : null),
        animations: RESULT_ANIMATIONS,
        get skeleton() { return isLowScreen() ? [116] : [128]; },
    },
    puck: {
        css: '/static/games/puck/puck.css',
        js: '/static/games/puck/puck.js',
        parts: ['/static/games/puck/puck-scene.js', '/static/games/puck/puck-ice.js', '/static/games/puck/puck-house.js'],
        getClass: () => (typeof PuckGame !== 'undefined' ? PuckGame : null),
        animations: RESULT_ANIMATIONS,
        // Показатели и форма: с быстрыми суммами форма как в Минах, без них как в Башне
        get skeleton() { return isLowScreen() ? [48, 116] : [56, puckHasPresets() ? 170 : 128]; },
    },
    fishing: {
        css: '/static/games/fishing/fishing.css',
        js: '/static/games/fishing/fishing.js',
        // Примерочная борьбы, fishing-lab.js: файл запрашивается только на машине разработчика и встаёт вместо игры только по адресу /fishing?lab.
        // На боевом адресе его нет среди файлов игры, и getClass отдаёт FishingGame
        parts: [
            '/static/games/fishing/fishing-scene.js',
            '/static/games/fishing/fishing-scene2d.js',
            '/static/games/fishing/fishing-water.js',
            '/static/games/fishing/fishing-catch.js',
            // Developer-only fishing lab is not present in the supplied archive.
        ],
        // Вид от первого лица: рендерер 3D и его вода, основной вид игры. Файлы необязательные: файла нет или он не разобрался,
        // нет WebGL2 или устройство слабое: игра идёт в 2D, выбор рендерера описан в шапке fishing-scene.js. Рендерер и вода разнесены по частям
        // (fishing-scene3d-*.js, fishing-water3d-*.js), части приходят в любом порядке и собираются при первом использовании; не пришла любая из них:
        // тоже 2D. Все файлы запрашиваются разом, см. _loadGameAssets
        optional: [
            '/static/games/fishing/fishing-scene3d.js',
            '/static/games/fishing/fishing-scene3d-rod.js',
            '/static/games/fishing/fishing-scene3d-cast.js',
            '/static/games/fishing/fishing-scene3d-fight.js',
            '/static/games/fishing/fishing-scene3d-show.js',
            '/static/games/fishing/fishing-water3d.js',
            '/static/games/fishing/fishing-water3d-surface.js',
            '/static/games/fishing/fishing-water3d-shallows.js',
            '/static/games/fishing/fishing-water3d-shore.js',
            '/static/games/fishing/fishing-water3d-sky.js',
            '/static/games/fishing/fishing-water3d-fx.js',
            '/static/games/fishing/fishing-water3d-wake.js',
        ],
        // Библиотека 3D, которую fishing-scene3d.js берёт через import(): запрос уходит вместе со скриптами игры, а не после того,
        // как тот файл пришёл и разобран. Слабому устройству и браузеру без WebGL2 она не нужна: там игра идёт в 2D.
        // Адрес тот же, что уходит в import() (FISHING_3D.lib через versioned): с другим адресом библиотека скачалась бы дважды
        preload: PERF_LOW || typeof WebGL2RenderingContext !== 'function' ? [] : ['/static/assets/three/three.fishing.min.js'],
        getClass: () => {
            if (typeof FishingLab !== 'undefined' && FishingLab.wanted()) return FishingLab;
            return typeof FishingGame !== 'undefined' ? FishingGame : null;
        },
        animations: RESULT_ANIMATIONS,
        // Показатели и форма между забросами: ряд глубин в две строки выше ряда множителей Шайбы на 12, на низком экране тоже
        get skeleton() { return isLowScreen() ? [48, 128] : [56, fishingHasPresets() ? 182 : 140]; },
    },
};

/** Маршрут приходит и из адреса: constructor и другие ключи прототипа игрой не считаются. */
const isGameRoute = (route) => Object.prototype.hasOwnProperty.call(GAME_MODULES, route);

const ICON_CHEVRON = '<svg class="icon-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';

// За это время клавиатура телефона успевает выехать и экран сжимается
const AMOUNT_KEYBOARD_MS = 320;

/**
 * Поле суммы ставки, одно на все игры: разметка app.renderAmountRow, вид в блоке суммы в styles.css.
 * Текстовое, а не number: запятая с русской клавиатуры, тысячи через пробел, как все суммы в приложении.
 * Игра читает сумму только через value(), пишет только через set(), причину отказа показывает через setHint().
 * onChange зовётся после каждого ввода и при выходе из поля. В unmount игра зовёт destroy().
 * whole: только целые, как в окне пополнения: запятая и всё после неё отбрасываются.
 */
class AmountField {
    constructor(app, row, onChange, { whole = false } = {}) {
        this.app = app;
        this.row = row;
        this.onChange = onChange;
        this.whole = whole;
        this.input = row.querySelector('.amount-input');
        this.field = row.querySelector('.amount-field');
        this.line = row.querySelector('.amount-line');
        this.mirror = row.querySelector('.amount-mirror');
        this.hint = row.querySelector('.amount-hint');
        this.shownHint = '';

        this.input.addEventListener('input', () => this._onInput());
        this.input.addEventListener('focus', () => {
            // Новая сумма набирается сразу поверх старой
            requestAnimationFrame(() => {
                if (document.activeElement === this.input) this.input.select();
            });
            // Низкий экран: поле не остаётся под клавиатурой
            setTimeout(() => {
                if (document.activeElement === this.input) this.row.scrollIntoView({ block: 'nearest' });
            }, AMOUNT_KEYBOARD_MS);
        });
        this.input.addEventListener('blur', () => {
            const value = this.value();
            if (Number.isFinite(value)) this.set(value);
            this.onChange();
        });
        this.input.addEventListener('keydown', (event) => {
            if (event.key === 'Enter') this.input.blur();
        });

        // iOS не убирает клавиатуру, когда палец ткнул мимо поля
        row.closest('.game-screen, .deposit-sheet').addEventListener('click', (event) => {
            if (document.activeElement === this.input && !this.field.contains(event.target)) this.input.blur();
        });

        // Шрифт догрузился, экран повернули, панель снова показана: сумма пересчитывает масштаб
        if (window.ResizeObserver) {
            this.observer = new ResizeObserver(() => this._fit());
            this.observer.observe(this.field);
            this.observer.observe(this.line);
        }
        this._refresh();
    }

    /** Сумма числом. У пустого поля NaN, как parseFloat от пустой строки. */
    value() {
        return parseFloat(this.input.value.replace(/\s/g, '').replace(',', '.'));
    }

    isEmpty() {
        return this.input.value === '';
    }

    set(value) {
        this.input.value = this.app.formatAmount(value);
        this._refresh();
    }

    /** Причина отказа в самом дисплее, разметка или пусто. Меняется только вместе с текстом: диктор прочтёт её один раз. */
    setHint(html) {
        if (html !== this.shownHint) {
            this.hint.innerHTML = html;
            this.shownHint = html;
        }
        this.row.classList.toggle('has-error', Boolean(html));
        this.input.setAttribute('aria-invalid', html ? 'true' : 'false');
    }

    destroy() {
        this.observer?.disconnect();
    }

    /** Текст поля: цифры, одна запятая, два знака после неё, тысячи через пробел. */
    _format(text) {
        const [whole, ...fraction] = text.replace(/[^\d.,]/g, '').replace(/\./g, ',').split(',');
        const digits = whole.replace(/^0+(?=\d)/, '').slice(0, 13);
        const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
        return fraction.length && !this.whole ? `${grouped || '0'},${fraction.join('').slice(0, 2)}` : grouped;
    }

    _onInput() {
        const { input } = this;
        const raw = input.value;
        const text = this._format(raw);
        if (text !== raw) {
            // Каретка остаётся после той же цифры, какими бы ни стали пробелы вокруг
            let left = raw.slice(0, input.selectionStart ?? raw.length).replace(/[^\d.,]/g, '').length;
            let caret = 0;
            while (caret < text.length && left > 0) {
                if (text[caret] !== ' ') left -= 1;
                caret += 1;
            }
            input.value = text;
            input.setSelectionRange(caret, caret);
        }
        this._refresh();
        this.onChange();
    }

    _refresh() {
        this.mirror.textContent = this.input.value || this.input.placeholder;
        this._fit();
    }

    /** Длинная сумма ужимается вместе со знаком масштабом: при шрифте меньше 16 px iOS приближает страницу на фокусе. */
    _fit() {
        const room = this.field.clientWidth - 20;
        const width = this.line.offsetWidth;
        if (room <= 0 || !width) return;
        this.line.style.setProperty('--fit', Math.min(1, room / width).toFixed(3));
    }
}


const heroEase = (value) => 1 - Math.pow(1 - value, 3);
const heroClamp = (value) => Math.min(1, Math.max(0, value));
const heroFlightSeconds = (multiplier) => Math.log(Math.max(multiplier, 1)) / CRASH_HERO.GROWTH_RATE;
const heroRgba = ([r, g, b], alpha = 1) => `rgba(${r}, ${g}, ${b}, ${alpha})`;

/** Лист кадров ракеты под плотность экрана. Разбирается вне главного потока, если браузер это умеет. */
async function loadRocketSheet(side, sheets = CRASH_HERO.ROCKET_SHEETS) {
    const { cell, url } = sheets.find(sheet => sheet.cell >= side * 0.9) ?? sheets[sheets.length - 1];
    if (window.createImageBitmap) {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return { image: await createImageBitmap(await response.blob()), cell };
    }
    const image = new Image();
    image.src = url;
    await image.decode();
    return { image, cell };
}

/** Цвет на этой высоте. settled: раунд уже закончен, в истории перехода через порог нет, сразу цвет его уровня. */
function heroHue(multiplier, settled = false) {
    const stops = CRASH_HERO.HUES;
    if (multiplier <= stops[0][0]) return stops[0][1];
    for (let i = 1; i < stops.length; i++) {
        if (multiplier <= stops[i][0]) {
            const [fromAt, from] = stops[i - 1];
            const [toAt, to, landing] = stops[i];
            if (settled && landing) return to;
            const share = (multiplier - fromAt) / (toAt - fromAt);
            return from.map((channel, index) => Math.round(channel + (to[index] - channel) * share));
        }
    }
    return stops[stops.length - 1][1];
}

// ===================================
//  Полёт: общее у игры и карточки
// ===================================

/** Сторона кадра ракеты при этой ширине поля: от неё зависит, где посреди поля стоит сопло. */
function flightBox(width) {
    const { BOX_MIN, BOX_MAX, BOX_MIN_WIDTH, BOX_PER_PX } = CRASH_FLIGHT;
    return Math.round(Math.min(BOX_MAX, Math.max(BOX_MIN, BOX_MIN + (width - BOX_MIN_WIDTH) * BOX_PER_PX)));
}

/**
 * Где летит ракета на поле этой ширины между top и base: x сопло и конец полосы, nowX множитель «сейчас» на шкале у носа, y середина волны, wave размах, scroll скорость волны влево.
 * middle: желаемая высота линии полёта, share: размах от высоты сцены, tags: сколько держать свободным под верхом на ряд подписей. still: без движения волны нет, прямой полёт и ровная заливка.
 */
function flightCourse({ width, top, base, middle, box, share = CRASH_FLIGHT.WAVE_HEIGHT, tags = 0, still = false }) {
    const { CENTER, NOSE, WAVE_MAX, WAVE_ROOM, WAVE_SCROLL, TRAIL_UNDER, COURSE_PER_LOG } = CRASH_FLIGHT;
    const room = box * WAVE_ROOM;
    const wish = still ? 0 : Math.min((base - top) * share, box * WAVE_MAX);
    const y = Math.round(Math.max(middle, top + box / 2, top + tags + room + wish));
    const x = Math.round(width / 2 - box * CENTER);
    return {
        x,
        nowX: x + Math.round(box * NOSE),
        y,
        wave: Math.max(0, Math.round(Math.min(wish, y - top - room, base - y - room))),
        scroll: width * WAVE_SCROLL,
        under: Math.round(box * TRAIL_UNDER),
        perLog: width * COURSE_PER_LOG,
    };
}

/**
 * Путь ракеты до этого множителя в точках поля. Всё, что едет мимо неё, стоит на этом пути, поэтому зависит только от множителя и не плывёт от частоты кадров.
 * Скорость растёт степенью множителя: на 2× в 1,3 раза, на 10× в 2,5, на 100× в 6.
 */
function flightCourseAt(value, course) {
    return (course.perLog * (Math.pow(value, CRASH_FLIGHT.COURSE_POWER) - 1)) / CRASH_FLIGHT.COURSE_POWER;
}

/** Какой множитель стоит на этом месте пути. До старта пути нет, там 1×. */
function flightCourseValue(distance, course) {
    return Math.pow(Math.max(1, 1 + (distance * CRASH_FLIGHT.COURSE_POWER) / course.perLog), 1 / CRASH_FLIGHT.COURSE_POWER);
}

/** Точек в секунду мимо ракеты: с этой скоростью уезжает всё, что осталось в воздухе. */
function flightCourseSpeed(multiplier, course) {
    return course.perLog * Math.pow(multiplier, CRASH_FLIGHT.COURSE_POWER) * CRASH_HERO.GROWTH_RATE;
}

/**
 * Линии шкалы на этом множителе: visit(значение, x, яркость). Линия принадлежит самому крупному шагу, которому кратна, и горит по зазору до соседа этого шага.
 * Выше по шкале значения теснее, поэтому яркость у каждой линии своя. minorShare: на сколько горят те, что уже гаснут от тесноты.
 */
function flightEachTick(multiplier, course, width, minorShare, visit) {
    const { COURSE_STEP, TICK_GAP, TICK_FADE_GAP, TICK_EDGE } = CRASH_FLIGHT;
    const origin = flightCourseAt(multiplier, course) - course.nowX;
    const first = flightCourseValue(origin, course);
    const last = flightCourseValue(origin + width, course);

    let step = COURSE_STEP;
    while (step * 2 <= last) step *= 2;

    for (; step >= COURSE_STEP; step /= 2) {
        let inside = 0;
        let shown = 0;
        for (let n = Math.ceil(first / step) | 1; n * step <= last; n += 2) {
            const value = n * step;
            inside += 1;
            const at = flightCourseAt(value, course);
            const share = heroClamp((flightCourseAt(value + step, course) - at - TICK_FADE_GAP) / (TICK_GAP - TICK_FADE_GAP));
            // Выше по шкале ещё теснее
            if (share <= 0) break;
            shown += 1;
            const x = at - origin;
            const lit = (share < 1 ? share * minorShare : 1) * heroClamp(Math.min(x, width - x) / TICK_EDGE);
            if (lit > 0) visit(value, x, lit);
        }
        // Этому шагу уже тесно, мелким подавно
        if (inside && !shown) break;
    }
}

/** Неподвижные ряды и база: вдоль них идёт полёт, один из рядов проходит через линию полёта. */
function flightDrawRows(ctx, course, width, top, base, gap, dpr, tokens) {
    ctx.fillStyle = tokens.grid;
    for (let y = course.y - Math.floor((course.y - top) / gap) * gap; y < base - CRASH_FLIGHT.GRID_BASE_ROOM; y += gap) ctx.fillRect(0, Math.round(y * dpr) / dpr, width, 1);
    ctx.fillStyle = tokens.base;
    ctx.fillRect(0, base, width, 1);
}

/**
 * Путь ракеты на волне в этом раунде: без пауз то поднимается, то опускается, высота ровная, случайна только длительность каждого куска. Высота в долях размаха от -1 до 1, вверх положительная.
 * Это косинус от фазы, а фаза идёт по узлам в вершинах и низинах кубическим сплайном: скорость фазы на стыке общая для двух кусков. Поэтому ни скорость, ни ускорение на стыках не прыгают, хотя длительности разные. Нос клонится по скорости.
 * Случайность с зерном только от номера раунда: у всех игроков волна одна, при входе посреди полёта сразу верная и от частоты кадров не зависит. Про точку краша и множитель она ничего не знает: подсказкой об исходе быть не может.
 * Таблица наращивается по мере надобности, поиск идёт от прошлого места и памяти не просит.
 */
class FlightWave {
    constructor(round) {
        this.round = round;
        this.seed = Math.imul(Number.isFinite(round) ? round : 0, 0x9E3779B1);
        // Узлы: в секунду starts[i] фаза phases[i], её скорость rates[i]. Первый узел начало волны на нулевой высоте, дальше вершины и низины
        this.first = this._pickSeconds() * CRASH_FLIGHT.WAVE_FIRST;
        this.next = this.first;
        this.starts = [CRASH_FLIGHT.WAVE_FROM];
        this.phases = [-Math.PI / 2];
        this.rates = [Math.PI / 2 / this.next];
        this.spot = 0;
        this.phase = 0;
        this.rate = 0;
    }

    /** Mulberry32: тот же ряд чисел в любом браузере. */
    _random() {
        this.seed = (this.seed + 0x6D2B79F5) | 0;
        let mix = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
        mix = (mix + Math.imul(mix ^ (mix >>> 7), 61 | mix)) ^ mix;
        return ((mix ^ (mix >>> 14)) >>> 0) / 4294967296;
    }

    _pickSeconds() {
        const [from, to] = CRASH_FLIGHT.WAVE_SECONDS;
        return from + (to - from) * this._random();
    }

    /** Ещё один кусок. Скорость фазы в новом узле среднее гармоническое двух соседних кусков: фаза только растёт, и кусок длится ровно столько, сколько выпало. */
    _grow() {
        const { starts, phases, rates } = this;
        const last = starts.length - 1;
        const seconds = this.next;
        this.next = this._pickSeconds();
        starts.push(starts[last] + seconds);
        phases.push(phases[last] + (last ? Math.PI : Math.PI / 2));
        // До первой вершины только четверть колебания: для среднего она как кусок вдвое длиннее
        rates.push((2 * Math.PI) / ((last ? seconds : seconds * 2) + this.next));
    }

    /** Фаза и её скорость в эту секунду, в this.phase и this.rate: вызовов десятки за кадр, памяти они не просят. */
    _seek(seconds) {
        const { starts, phases, rates } = this;
        while (starts[starts.length - 1] <= seconds) this._grow();
        let { spot } = this;
        while (spot > 0 && starts[spot] > seconds) spot -= 1;
        while (starts[spot + 1] <= seconds) spot += 1;
        this.spot = spot;
        const run = starts[spot + 1] - starts[spot];
        const u = (seconds - starts[spot]) / run;
        const uu = u * u;
        const from = phases[spot];
        const to = phases[spot + 1];
        const pushFrom = rates[spot] * run;
        const pushTo = rates[spot + 1] * run;
        this.phase = from + (to - from) * uu * (3 - 2 * u) + pushFrom * u * (1 - u) * (1 - u) - pushTo * uu * (1 - u);
        this.rate = ((to - from) * 6 * u * (1 - u) + pushFrom * (1 - u) * (1 - 3 * u) + pushTo * u * (3 * u - 2)) / run;
    }

    /** Высота в эту секунду раунда в долях размаха. С дуги ракета выходит горизонтально, размах набирается за первый подъём. */
    heightAt(seconds) {
        const since = seconds - CRASH_FLIGHT.WAVE_FROM;
        if (since <= 0) return 0;
        this._seek(seconds);
        const enter = heroClamp(since / this.first);
        return enter * enter * (3 - 2 * enter) * Math.cos(this.phase);
    }

    /** Наклон носа в эту секунду раунда, вверх положительный: от скорости по высоте, полный на самом быстром куске. */
    angleAt(seconds) {
        const { WAVE_FROM, WAVE_SECONDS, WAVE_TILT } = CRASH_FLIGHT;
        const since = seconds - WAVE_FROM;
        if (since <= 0) return 0;
        this._seek(seconds);
        const enter = heroClamp(since / this.first);
        const grown = enter * enter * (3 - 2 * enter);
        const growth = (6 * enter * (1 - enter)) / this.first;
        const speed = growth * Math.cos(this.phase) - grown * Math.sin(this.phase) * this.rate;
        return (WAVE_TILT * speed * WAVE_SECONDS[0]) / Math.PI;
    }

    /**
     * Тот же наклон кадрами для компоновщика, свойством rotate: от куска с этой секундой и на span секунд вперёд. Положительный поворот опускает нос.
     * Вернёт кадры, секунду их начала и длину в мс.
     */
    tiltFrames(seconds, span) {
        const { starts } = this;
        const { WAVE_FROM, WAVE_TILT_STEPS } = CRASH_FLIGHT;
        while (starts[starts.length - 1] <= seconds + span) this._grow();
        this._seek(Math.max(seconds, WAVE_FROM));
        const first = this.spot;
        let last = first;
        while (starts[last + 1] < seconds + span) last += 1;
        const from = starts[first];
        const total = starts[last + 1] - from;
        const frames = [];
        for (let i = first; i <= last; i++) {
            for (let step = 0; step < WAVE_TILT_STEPS; step++) {
                const at = starts[i] + ((starts[i + 1] - starts[i]) * step) / WAVE_TILT_STEPS;
                frames.push({ rotate: `${(-this.angleAt(at)).toFixed(4)}rad`, offset: (at - from) / total });
            }
        }
        frames.push({ rotate: `${(-this.angleAt(starts[last + 1])).toFixed(4)}rad`, offset: 1 });
        return { frames, from, ms: total * 1000 };
    }
}

/**
 * Верхний край полосы точками слева направо, плоский список x, y для этого кадра: дуга взлёта, пока она на поле, дальше волна от времени раунда. held: волны ещё нет или двигатель встал на дуге, край кончается в конце дуги.
 * За соплом видно меньше половины поля, поэтому волна уезжает ровно и не растягивается вместе с разгоном шкалы: иначе на 10× от неё остался бы просто косой срез.
 */
function flightTraceTop(line, course, wave, seconds, endX, endY, climb, stretch, held) {
    const { WAVE_STEP } = CRASH_FLIGHT;
    let x = 0;
    if (climb.length) {
        const shift = course.scroll * seconds;
        for (let i = 0; i < climb.length; i++) line.push(climb[i].x - shift, climb[i].y * stretch);
        x = line[line.length - 2] + WAVE_STEP;
    }
    if (held) {
        line.push(endX, endY);
        return;
    }
    const { y, wave: size, x: nozzle, scroll } = course;
    for (; x < endX; x += WAVE_STEP) line.push(x, y - size * wave.heightAt(seconds + (x - nozzle) / scroll));
    line.push(endX, y - size * wave.heightAt(seconds + (endX - nozzle) / scroll));
}

/** Кусок полосы от fromX до toX одной фигурой до пола. Без волны это прямоугольник, иначе верх идёт по точкам line. */
function flightFillTop(ctx, line, fromX, toX, y, course, base, hue) {
    if (toX <= fromX) return;
    const fade = ctx.createLinearGradient(0, course.y - course.wave, 0, base);
    fade.addColorStop(0, heroRgba(hue));
    fade.addColorStop(1, heroRgba(hue, CRASH_FLIGHT.TRAIL_FLOOR));
    ctx.fillStyle = fade;
    if (!line.length) {
        ctx.fillRect(fromX, y, toX - fromX, base - y);
        return;
    }

    let lastX = null;
    ctx.beginPath();
    for (let i = 2; i < line.length; i += 2) {
        const x0 = line[i - 2];
        const y0 = line[i - 1];
        const x1 = line[i];
        const y1 = line[i + 1];
        if (x1 <= fromX || x0 >= toX || x1 <= x0) continue;
        const slope = (y1 - y0) / (x1 - x0);
        if (lastX === null) {
            const startX = Math.max(x0, fromX);
            ctx.moveTo(startX, base);
            ctx.lineTo(startX, y0 + (startX - x0) * slope);
        }
        lastX = Math.min(x1, toX);
        ctx.lineTo(lastX, y0 + (lastX - x0) * slope);
    }
    if (lastX === null) return;
    ctx.lineTo(lastX, base);
    ctx.fill();
}

/** Старт: на базовой линии. */
function flightPad(box, base) {
    return {
        x: CRASH_FLIGHT.PAD_INSET + box * CRASH_FLIGHT.ANCHOR_X,
        y: base - box * CRASH_FLIGHT.PAD_Y,
        angle: CRASH_FLIGHT.HEADING,
    };
}

/** Дуга со старта на линию полёта: выходит под углом старта, кончается горизонтально, нос всё время смотрит по ней. Пишет x, screenY и angle в pose. */
function flightRise(pose, since, pad, fromY, toX, toY) {
    const handle = Math.hypot(toX - pad.x, toY - fromY) * CRASH_FLIGHT.RISE_HANDLE;
    const x1 = pad.x + handle * Math.cos(pad.angle);
    const y1 = fromY - handle * Math.sin(pad.angle);
    const x2 = toX - handle;
    const share = heroClamp(since / CRASH_FLIGHT.RISE_MS);
    const u = share * share * (3 - 2 * share);
    const v = 1 - u;
    pose.x = v * v * v * pad.x + 3 * v * v * u * x1 + 3 * v * u * u * x2 + u * u * u * toX;
    pose.screenY = v * v * v * fromY + 3 * v * v * u * y1 + 3 * v * u * u * toY + u * u * u * toY;
    const runX = v * v * (x1 - pad.x) + 2 * v * u * (x2 - x1) + u * u * (toX - x2);
    const runY = v * v * (y1 - fromY) + 2 * v * u * (toY - y1);
    pose.angle = Math.atan2(-runY, runX);
}

/** Точки дуги для полосы: уезжают влево вместе с волной, ушедшие за край поля выбрасываются. */
function flightNoteClimb(climb, x, y, rising, shift, box) {
    if (rising) {
        const at = x + shift;
        const last = climb[climb.length - 1];
        if (!last || Math.hypot(at - last.x, y - last.y) >= CRASH_FLIGHT.CLIMB_STEP) climb.push({ x: at, y });
        return;
    }
    while (climb.length > 1 && climb[1].x - shift < -box) climb.shift();
    if (climb.length === 1 && climb[0].x - shift < -box) climb.length = 0;
}

/** Сила полёта на этом множителе. */
function flightPower(multiplier) {
    return heroClamp(Math.log(Math.max(multiplier, 1) / CRASH_FLIGHT.POWER_FROM) / CRASH_FLIGHT.POWER_SPAN);
}

/** Двигатель встал: откуда и как падает центр ракеты. У правого края она падает круче: её видно целиком, пока она не уйдёт за нижний край. */
function flightFallPath(x, y, angle, box, power, width, bottom) {
    const { CENTER, FALL_SPEED, FALL_SPEED_POWER, FALL_GRAVITY, FALL_EDGE } = CRASH_FLIGHT;
    const reach = CENTER * box;
    const speed = FALL_SPEED + FALL_SPEED_POWER * power;
    const centerX = x + Math.cos(angle) * reach;
    const centerY = y - Math.sin(angle) * reach;
    const flight = Math.sqrt((2 * Math.max(1, bottom + box - centerY)) / FALL_GRAVITY);
    return {
        x: centerX,
        y: centerY,
        vx: Math.min(Math.cos(angle) * speed, (width - box * FALL_EDGE - centerX) / flight),
        vy: -Math.sin(angle) * speed,
        angle,
    };
}

/** Положение через ms после начала падения: пишет x, screenY, angle и size в pose. Вернёт высоту центра: по ней видно, ушла ли ракета за край. */
function flightFall(pose, path, ms, box) {
    const { CENTER, FALL_GRAVITY, FALL_TURN_MS, FALL_NOSE, FALL_SHRINK } = CRASH_FLIGHT;
    const seconds = ms / 1000;
    const centerX = path.x + path.vx * seconds;
    const centerY = path.y + path.vy * seconds + 0.5 * FALL_GRAVITY * seconds * seconds;
    const turn = heroClamp(ms / FALL_TURN_MS);
    const eased = turn * turn * (3 - 2 * turn);
    const angle = path.angle + (FALL_NOSE - path.angle) * eased;
    pose.size = 1 - FALL_SHRINK * turn;
    const reach = CENTER * box * pose.size;
    pose.x = centerX - Math.cos(angle) * reach;
    pose.screenY = centerY + Math.sin(angle) * reach;
    pose.angle = angle;
    return centerY;
}

/** Какая доля полосы уже красная: от точки падения назад. */
function flightRedShare(since) {
    return heroEase(heroClamp(since / CRASH_FLIGHT.RED_WAVE_MS));
}

/** Точка падения: кольцо расходится и гаснет, сама точка остаётся в конце полосы. */
function flightDrawCrashPoint(ctx, x, y, since, color, halo, alpha = 1) {
    const { POINT, POINT_HALO, RING_MS } = CRASH_FLIGHT;
    if (since < RING_MS) {
        const share = heroEase(heroClamp(since / RING_MS));
        ctx.globalAlpha = alpha * 0.8 * (1 - share);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y, 4 + share * 26, 0, Math.PI * 2);
        ctx.stroke();
    }
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, POINT + POINT_HALO, 0, Math.PI * 2);
    ctx.fillStyle = halo;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, POINT, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
}

/** Лента на поле этой ширины: left и right края слотов, slot их ширина. */
function flightRibbonFrame(width) {
    const { RIBBON_LEFT, RIBBON_RIGHT, RIBBON_MIN_SLOT, RIBBON_SLOTS } = CRASH_FLIGHT;
    const slot = Math.max(RIBBON_MIN_SLOT, (width - RIBBON_RIGHT - RIBBON_LEFT) / RIBBON_SLOTS);
    return { left: width - RIBBON_RIGHT - slot * RIBBON_SLOTS, right: width - RIBBON_RIGHT, slot };
}

/** Клетка ленты: цвет и чёрточка по высоте раунда. Большой множитель входит в слот только без дробной части. */
function flightRoundCell(app, point, classes, slot, attributes = '') {
    const hue = heroHue(point, true).join(', ');
    const level = heroClamp(Math.log(point) / Math.log(CRASH_FLIGHT.RIBBON_FULL_AT)).toFixed(3);
    const whole = slot < CRASH_FLIGHT.RIBBON_WIDE_SLOT ? 10 : 100;
    const text = point < whole ? app.formatMultiplier(point) : `${app.formatAmount(Math.floor(point))}×`;
    return `<span class="crash-round${classes}" style="--round: ${hue}; --level: ${level}" ${attributes}>${text}</span>`;
}

/**
 * Лента раундов: слева самые новые, rounds в порядке сервера, старые впереди, переворачивается только показ. shown: что стояло в ленте до этого.
 * Обычный шаг: новый раунд появляется слева и сдвигает остальные, при animated. Первый показ и пропущенные при обрыве связи раунды встают сразу. entrance: класс дорожки на первый показ.
 */
function flightRibbonHtml(app, rounds, shown, slot, animated, empty, entrance = '') {
    const { RIBBON_SLOTS } = CRASH_FLIGHT;
    if (!rounds.length) return `<span class="crash-ribbon-track"><span class="crash-ribbon-empty">${empty}</span></span>`;

    const full = shown?.length === RIBBON_SLOTS;
    const kept = full ? shown.slice(1) : shown;
    const stepped = Boolean(kept) && rounds.length === kept.length + 1 && kept.every((point, index) => point === rounds[index]);
    const slide = stepped && animated;

    const peak = Math.max(...rounds, 0);
    const cells = rounds.map((point, index) => {
        const classes = [point === peak ? ' is-peak' : '', slide && index === rounds.length - 1 ? ' is-new' : ''];
        return flightRoundCell(app, point, classes.join(''), slot);
    }).reverse();
    const blanks = Array(RIBBON_SLOTS - rounds.length).fill('<span></span>');
    const gone = slide && full ? flightRoundCell(app, shown[0], ' is-gone', slot, 'aria-hidden="true"') : '';
    return `<span class="crash-ribbon-title">Раунды</span><span class="crash-ribbon-track${slide ? ' is-sliding' : ''}${entrance}">${cells.join('')}${blanks.join('')}${gone}</span>`;
}

/** Каркас ленты на месте чисел. */
const flightRibbonBlanks = () => `<span class="crash-ribbon-track">${'<span class="crash-round is-blank"></span>'.repeat(CRASH_FLIGHT.RIBBON_SLOTS)}</span>`;

/**
 * Карточка Краша на главной: то же, что в игре, только меньше. Ракета носом вправо летит волной мимо шкалы, за ней заливка до пола цвета уровня, ниже лента прошлых раундов, слева новые.
 * Геометрия, волна, дуга взлёта, падение и лента общие с игрой, см. CRASH_FLIGHT. Дыма и капель нет: это первый экран, кадр здесь должен быть дешевле игрового.
 *
 * Данные только из /api/crash/state, его главная и так опрашивает раз в REFRESH_MS. Опрос редкий,
 * зато ход раунда считается той же формулой, что на сервере: e^(rate * t). Поэтому карточка показывает
 * настоящий полёт с задержкой не меньше периода опроса: к моменту, когда число появляется на экране,
 * сервер его уже подтвердил. Выше настоящего множителя показ не поднимется, а упадёт ракета в настоящей
 * точке краша. Цена этого: в самой игре раунд ушёл вперёд на эту задержку.
 *
 * Движение только пока что-то летит: в покое кадров нет. Без движения и на слабых устройствах
 * полёта и падения на времени нет, на карточке просто то, что сервер ответил последним.
 */
class CrashHeroCard {
    constructor(app, root) {
        this.app = app;
        this.root = root;
        this.chart = root.querySelector('.crash-hero-chart');
        this.canvas = root.querySelector('.crash-hero-canvas');
        this.ctx = this.canvas.getContext('2d');
        this.value = root.querySelector('.crash-hero-value');
        this.valueText = this.value.appendChild(document.createTextNode(''));
        this.dot = root.querySelector('.crash-hero-dot');
        this.unit = root.querySelector('.crash-hero-unit');
        this.statusText = root.querySelector('.crash-hero-status-text');
        this.note = root.querySelector('.crash-hero-note');
        this.ribbon = root.querySelector('.crash-ribbon');
        this.tagline = root.dataset.tagline || '';

        this.calm = Boolean(app.perfLow) || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        // Ракета ждёт на старте настоящей картинкой и проявляется целиком: на медленной сети не видно, как она ползёт сверху вниз
        const rest = root.querySelector('.crash-hero-rest img');
        this.still = rest;
        const showRest = () => {
            rest.classList.add('is-loaded');
            if (this.calm) this._repaint();
        };
        if (rest.complete) rest.classList.add('is-loaded');
        else rest.addEventListener('load', showRest, { once: true });

        // Что знает сервер и что сейчас на карточке: раунды в ленте, идущий полёт, следующий в очереди, упавший
        this.truth = null;
        this.history = [];
        this.rounds = [];
        this.lastNumber = null;
        this.fails = 0;
        this.flight = null;
        this.waiting = null;
        this.fallen = null;
        this.startTimer = 0;

        // Кадры: 0 старт, 1 полёт и падение, переход между ними. ghost: упавший раунд, пока его сцена гаснет
        this.raf = 0;
        this.mix = { from: 0, to: 0, at: 0 };
        this.ghost = null;
        this.lastLive = 1;
        this.numberAt = 0;
        this.shownText = null;

        // Ракета на холсте и то, что за ней: волна этого раунда, точки дуги, край полосы на этот кадр. stop: двигатель встал ещё на дуге
        this.wave = null;
        this.pose = { x: 0, screenY: 0, angle: CRASH_FLIGHT.HEADING, size: 1 };
        this.rising = false;
        this.climb = [];
        this.stop = null;
        this.line = [];
        this.streakRun = 0;
        this.streakAt = 0;

        // Лента: что в ней стоит сейчас
        this.ribbonKey = null;
        this.ribbonShown = null;

        // Готовые подписи шкалы
        this.sprites = new Map();
        this.tickAlpha = 1;
        this._drawTick = this._drawTick.bind(this);

        // Лист кадров ракеты: пока его нет, летит кадр 0 картинкой
        this.sheet = null;
        this.sheetRequested = false;
        this.sheetFrame = 0;
        this.sheetAt = 0;
        this.holdTimer = 0;

        this._tick = (now) => this._frame(now);
        this._measure();
        this._sync();
        this._repaint();

        if (window.ResizeObserver) {
            this.observer = new ResizeObserver(() => {
                // Скрытая главная ждёт возврата: клавиатура в игре не должна пересобирать холсты
                if (this.asleep) this.resized = true;
                else if (this._measure()) this._repaint();
            });
            this.observer.observe(this.chart);
        }
        // Подписи рисуются на холсте: шрифт мог загрузиться позже первой отрисовки
        document.fonts?.load?.('400 11px Rubik').then(() => {
            if (!this.geo || !this.canvas.isConnected) return;
            this.sprites.clear();
            this._repaint();
        }).catch(() => {});
    }

    destroy() {
        this.observer?.disconnect();
        this.sleep();
    }

    /** Главная ушла с экрана: ни кадров, ни таймеров, ответы сервера не принимаются. */
    sleep() {
        this.asleep = true;
        cancelAnimationFrame(this.raf);
        clearTimeout(this.startTimer);
        clearTimeout(this.holdTimer);
        this.raf = 0;
    }

    /**
     * Возврат на главную: всё как у новой карточки, но холст и готовые подписи те же. Память о прошлых раундах сбрасывается: пока её не было на экране,
     * раунды ушли вперёд, и проигрывать нечего. Ракета подаётся на старт заново: смена имени запускает её анимацию без пересчёта стилей.
     */
    restart(hasState) {
        this.asleep = false;
        this.truth = null;
        this.history = [];
        this.rounds = [];
        this.lastNumber = null;
        this.fails = 0;
        this.flight = null;
        this.waiting = null;
        this.fallen = null;
        this.ghost = null;
        this.wave = null;
        this.rising = false;
        this.climb.length = 0;
        this.stop = null;
        this.mix = { from: 0, to: 0, at: 0 };
        this.lastLive = 1;
        this.numberAt = 0;
        this.ribbonKey = null;
        this.ribbonShown = null;
        const rest = this.still.parentElement;
        rest.dataset.again = rest.dataset.again === 'a' ? 'b' : 'a';
        if (this.resized) {
            this.resized = false;
            this._measure();
        }
        if (hasState) return;
        this.shownText = null;
        this.valueText.data = '';
        this._sync();
        this._repaint();
    }

    // ===================================
    //  Данные
    // ===================================

    /** Ответ /api/crash/state. */
    feed(state) {
        if (this.asleep) return;
        const now = performance.now();
        const history = (Array.isArray(state?.history) ? state.history : [])
            .map(round => ({ number: Number(round?.round_number), point: Number(round?.crash_point) }))
            .filter(round => Number.isFinite(round.number) && Number.isFinite(round.point) && round.point > 0);
        const truth = {
            phase: state?.phase,
            number: Number(state?.round_number),
            multiplier: Number(state?.multiplier) || 1,
            players: Number(state?.players_count) || 0,
        };

        // Итог попадает в историю чуть позже смены фазы, но множитель этой фазы уже и есть точка краша
        if (truth.phase === 'crashed' && Number.isFinite(truth.number) && truth.number > (history[history.length - 1]?.number ?? -Infinity)) {
            history.push({ number: truth.number, point: truth.multiplier });
        }

        const newest = history[history.length - 1] ?? null;
        const seen = this.lastNumber;
        const first = !this.truth;
        this.truth = truth;
        this.history = history;
        this.fails = 0;

        if (this.calm) {
            this.rounds = history.slice(-CRASH_HERO.SLOTS);
            this.lastNumber = newest?.number ?? null;
            this._feedCalm();
            return;
        }

        // Первый ответ, перезапуск сервера или карточка спала: история встаёт сразу, старое не проигрывается
        const jumped = seen !== null && (newest === null || newest.number < seen || newest.number - seen > 1);
        if (first || jumped) {
            this.lastNumber = newest?.number ?? null;
            this.rounds = history.slice(-CRASH_HERO.SLOTS);
            if (jumped) this._dropFlight();
        } else if (newest && newest.number !== seen) {
            this.lastNumber = newest.number;
            this._onFinished(newest, now);
        }

        if (truth.phase === 'playing' && Number.isFinite(truth.number)) {
            this._onFlying(truth.number, truth.multiplier, now);
        }

        this._sync();
        if (first) this._repaint();
        // Лист нужен только полёту, а на карточке полёт отстаёт на DELAY_MS: лист успевает, а кто ушёл с главной раньше, его не качает
        if (this.flight || this.waiting) this._loadSheet();
    }

    /** Запрос не прошёл: на карточке остаётся то, что успели показать, и честная подпись. */
    fail() {
        if (this.asleep) return;
        this.fails += 1;
        if (!this.calm && this.flight && this.flight.point === null && this.fails >= CRASH_HERO.STALE_FAILS) {
            this._dropFlight();
        }
        this._sync();
        this._repaint();
    }

    _feedCalm() {
        const { phase, multiplier, number } = this.truth;
        const live = phase === 'playing' || phase === 'crashed';
        this.flight = phase === 'playing' ? { number, point: null, covered: 0, started: true, startAt: 0, multiplier } : null;
        this.fallen = phase === 'crashed' ? { number, point: multiplier, at: -Infinity, path: null, gone: true } : null;
        this.mix = { from: live ? 1 : 0, to: live ? 1 : 0, at: 0 };
        this._sync();
        this._repaint();
    }

    /** Показ догнал подтверждённое и ждал ответа: начало отсчёта сдвигается, число не прыгает. */
    _extend(entry, covered, now) {
        if (entry.started) {
            const elapsed = (now - entry.startAt) / 1000;
            if (elapsed > entry.covered) entry.startAt += (elapsed - entry.covered) * 1000;
        }
        entry.covered = Math.max(entry.covered, covered);
    }

    _onFinished(round, now) {
        const covered = heroFlightSeconds(round.point);
        const known = [this.flight, this.waiting].find(entry => entry?.number === round.number);
        if (known) {
            this._extend(known, covered, now);
            known.covered = covered;
            known.point = round.point;
            if (known === this.flight && !known.started) this._beginFlight(now);
            return;
        }
        const entry = { number: round.number, point: round.point, covered, started: false, startAt: now };
        if (this.flight || this.fallen) this.waiting = entry;
        else this._schedule(entry, now);
    }

    _onFlying(number, multiplier, now) {
        if (number <= (this.lastNumber ?? -Infinity)) return;
        const covered = heroFlightSeconds(multiplier);
        const known = [this.flight, this.waiting].find(entry => entry?.number === number);
        if (known) {
            this._extend(known, covered, now);
            return;
        }
        const entry = { number, point: null, covered, started: false, startAt: now + Math.max(0, CRASH_HERO.DELAY_MS - covered * 1000) };
        if (this.flight || this.fallen) this.waiting = entry;
        else this._schedule(entry, now);
    }

    _schedule(entry, now) {
        this.flight = entry;
        const delay = entry.startAt - now;
        if (delay <= 0) {
            this._beginFlight(now);
            return;
        }
        clearTimeout(this.startTimer);
        this.startTimer = setTimeout(() => {
            if (this.flight === entry && this.canvas.isConnected) this._beginFlight(performance.now());
        }, delay);
    }

    _beginFlight(now) {
        const flight = this.flight;
        clearTimeout(this.startTimer);
        flight.started = true;
        flight.startAt = now;
        flight.multiplier = 1;
        this.lastLive = 1;
        this.numberAt = 0;
        this.wave = new FlightWave(flight.number);
        this.rising = true;
        this.climb.length = 0;
        this.stop = null;
        this.ghost = null;
        this.streakRun = 0;
        this.streakAt = now;
        // Шкала на старте стоит там же, где в первом кадре полёта: она просто трогается с места
        this.mix = { from: 1, to: 1, at: now };
        this._setFigure(1);
        this._sync();
        this._wake();
    }

    _dropFlight() {
        clearTimeout(this.startTimer);
        this.flight = null;
        this.waiting = null;
        this.fallen = null;
        this.ghost = null;
        this._mergeRounds();
        this._setMix(0, performance.now());
        this._wake();
    }

    /** Лента: всё, что уже показано или знает сервер, кроме раундов, которые ещё будут показаны. */
    _mergeRounds() {
        const pending = [this.flight?.number, this.waiting?.number];
        const known = new Map();
        [...this.rounds, ...this.history].forEach(round => known.set(round.number, round));
        this.rounds = [...known.values()]
            .filter(round => !pending.includes(round.number))
            .sort((a, b) => a.number - b.number)
            .slice(-CRASH_HERO.SLOTS);
    }

    // ===================================
    //  Шапка карточки и лента
    // ===================================

    /** Подписи по тому, что сейчас на карточке: число и подпись под ним всегда про один раунд. */
    _sync() {
        const { truth } = this;
        const offline = this.fails > 0;
        const last = this.rounds[this.rounds.length - 1];
        const roundNote = (entry) => (Number.isFinite(entry.number) ? `Раунд ${entry.number}` : '');
        let state = 'idle';
        let status = '';
        let note = '';

        if (this.fallen) {
            state = 'crash';
            status = 'Ракета упала';
            note = roundNote(this.fallen);
            this._setFigure(this.fallen.point);
        } else if (this.flight?.started) {
            state = 'flight';
            status = 'В полёте';
            note = roundNote(this.flight);
            if (this.calm) this._setFigure(this.flight.multiplier);
        } else if (!truth && !offline) {
            state = 'loading';
        } else if (!truth) {
            state = 'offline';
            status = 'Нет связи с игрой';
            note = this.tagline;
            this._setFigure(null);
        } else {
            note = last ? 'Прошлый раунд' : this.tagline;
            if (offline) {
                state = 'stale';
                status = 'Нет связи';
            } else {
                status = { betting: 'Приём ставок', playing: 'Скоро старт' }[truth.phase] || 'Скоро новый раунд';
                if (truth.phase === 'betting' && truth.players > 0 && last) note += `, ${this._playersText(truth.players)}`;
            }
            this._setFigure(last ? last.point : null);
        }

        this.root.dataset.state = state;
        if (this.statusText.textContent !== status) this.statusText.textContent = status;
        if (this.note.textContent !== note) this.note.textContent = note;
        this._renderRibbon(state);

        const past = last && state !== 'flight' && state !== 'crash' ? `прошлый раунд ${this.app.formatMultiplier(last.point)}` : '';
        this.root.setAttribute('aria-label', ['Краш', status, past].filter(Boolean).join(', '));
    }

    _playersText(count) {
        const tens = count % 100;
        const units = count % 10;
        const many = (tens > 10 && tens < 20) || units === 0 || units > 4;
        return `ставят ${count} ${many ? 'игроков' : (units === 1 ? 'игрок' : 'игрока')}`;
    }

    /** Та же лента, что в игре. Перерисовывается, только когда раунды сменились: шаг ленты это анимация на компоновщике, кадров холста он не просит. */
    _renderRibbon(state) {
        const points = this.rounds.map(round => round.point);
        const slot = this.geo?.ribbon.slot ?? CRASH_FLIGHT.RIBBON_WIDE_SLOT;
        const key = `${state === 'loading' || state === 'offline' ? state : ''}|${slot < CRASH_FLIGHT.RIBBON_WIDE_SLOT}|${points.join()}`;
        if (key === this.ribbonKey) return;
        this.ribbonKey = key;
        if (state === 'loading') {
            this.ribbon.innerHTML = flightRibbonBlanks();
            return;
        }
        const empty = state === 'offline' ? 'Нет данных о раундах' : 'Здесь появятся последние раунды';
        const entrance = !this.ribbonShown?.length && !this.calm ? ' is-appearing' : '';
        this.ribbon.innerHTML = flightRibbonHtml(this.app, points, this.ribbonShown, slot, !this.calm, empty, entrance);
        this.ribbonShown = points;
    }

    _setFigure(value) {
        let text = '–,––';
        // Сервер не поднимает раунд выше 250×, короткая запись на случай, если потолок изменится: цифра не должна заезжать на ракету
        if (value !== null) text = value < 1000 ? this.app.formatMultiplier(value, '') : this.app.formatCompact(value);
        this.value.parentElement.classList.toggle('is-pending', value === null);
        if (text !== this.shownText) {
            this.shownText = text;
            this.valueText.data = text;
            if (value !== null) this._setHue(heroRgba(heroHue(value)));
        }
    }

    /** Цвет только тем двум элементам, которым он нужен: на корне он пересчитывал бы стили всей карточки при каждой смене цифры. */
    _setHue(hue) {
        if (hue === this.shownHue) return;
        this.shownHue = hue;
        this.dot.style.setProperty('--crash-hue', hue);
        this.unit.style.setProperty('--crash-hue', hue);
    }

    // ===================================
    //  Кадры: только пока что-то движется
    // ===================================

    _wake() {
        if (!this.raf && !this.calm && !this.asleep) this.raf = requestAnimationFrame(this._tick);
    }

    _setMix(to, now) {
        this.mix = { from: this._mixAt(now), to, at: now };
    }

    _mixAt(now) {
        const { from, to, at } = this.mix;
        if (this.calm || from === to) return to;
        return from + (to - from) * heroEase(heroClamp((now - at) / CRASH_HERO.FADE_MS));
    }

    _frame(now) {
        this.raf = 0;
        if (!this.canvas.isConnected) {
            this.destroy();
            return;
        }

        let moving = this._mixAt(now) !== this.mix.to;

        const { flight } = this;
        if (flight?.started) {
            // Время кадра бывает чуть раньше момента, когда полёт начат
            const elapsed = Math.max(0, (now - flight.startAt) / 1000);
            if (flight.point !== null && elapsed >= flight.covered) {
                this._fall(flight, now);
            } else {
                flight.multiplier = Math.exp(CRASH_HERO.GROWTH_RATE * Math.min(elapsed, flight.covered));
                if (now - this.numberAt >= CRASH_HERO.NUMBER_EVERY_MS) {
                    this.numberAt = now;
                    this._setFigure(flight.multiplier);
                }
            }
            moving = true;
        }

        // Падение кончилось: до конца удержания кадр не меняется, рисовать его заново незачем
        let holdFor = 0;
        if (this.fallen) {
            const since = now - this.fallen.at;
            if (since >= CRASH_HERO.HOLD_MS) {
                this._settle(now);
                moving = true;
            } else if (since < CRASH_HERO.FALL_MS || !this.fallen.gone) {
                moving = true;
            } else if (!moving) {
                holdFor = CRASH_HERO.HOLD_MS - since;
            }
        }

        this._draw(now);
        if (moving) this._wake();
        else if (holdFor) {
            clearTimeout(this.holdTimer);
            this.holdTimer = setTimeout(() => this._wake(), holdFor);
        }
    }

    _fall(flight, now) {
        const { pose, geo } = this;
        if (geo) this._placeRocket(now);
        this.flight = null;
        // Не успела выйти на прямую: полоса и точка падения кончаются там, где двигатель встал
        this.stop = this.rising ? { x: pose.x, y: pose.screenY } : null;
        this.rising = false;
        const path = geo ? flightFallPath(pose.x, pose.screenY, pose.angle, geo.box, flightPower(flight.point), geo.width, geo.bottom) : null;
        this.fallen = { point: flight.point, number: flight.number, at: now, path, gone: !path };
        this._sync();
    }

    /** Упавший раунд встаёт в ленту: старые сдвигаются, он занимает место слева. */
    _settle(now) {
        this.ghost = this.fallen;
        this.fallen = null;
        this._mergeRounds();
        this._setMix(0, now);
        const next = this.waiting;
        this.waiting = null;
        if (next) {
            next.startAt = Math.max(next.startAt, now + CRASH_HERO.SLIDE_MS);
            this._schedule(next, now);
        }
        this._sync();
    }

    _repaint() {
        this._draw(performance.now());
    }

    // ===================================
    //  Геометрия и токены
    // ===================================

    _measure() {
        const width = this.root.clientWidth;
        const height = this.chart.clientHeight;
        if (!width || !height) return false;
        const dpr = Math.min(window.devicePixelRatio || 1, CRASH_HERO.MAX_DPR);
        const { geo } = this;
        if (geo && geo.width === width && geo.height === height && geo.dpr === dpr) return false;

        this._readTokens();
        const css = getComputedStyle(this.root);
        const foot = parseFloat(css.getPropertyValue('--crash-foot')) || 0;
        const scale = parseFloat(css.getPropertyValue('--crash-hero-scale')) || 0;
        const base = Math.round(height - foot - scale);
        const top = -CRASH_HERO.BLEED;
        const box = Math.min(CRASH_HERO.ROCKET_BOX_MAX, flightBox(width));

        // Холст на всю ширину карточки, как поле в игре, начало координат на её левом краю и верху графика. Вверх он заходит под подпись, вниз до края карточки: туда падает ракета
        const bleedTop = CRASH_HERO.BLEED + CRASH_HERO.BLEED_ROOM;
        const bottom = Math.max(height, this.root.clientHeight - this.chart.offsetTop);
        const canvasHeight = bleedTop + bottom;
        // Размер на экране в целых точках: дробная высота растянула бы холст, и волоски сетки поплыли
        this.canvas.style.left = `${-this.chart.offsetLeft}px`;
        this.canvas.style.top = `${-bleedTop}px`;
        this.canvas.style.width = `${width}px`;
        this.canvas.style.height = `${canvasHeight}px`;
        this.canvas.width = Math.round(width * dpr);
        this.canvas.height = Math.round(canvasHeight * dpr);

        const ribbon = flightRibbonFrame(width);
        this.ribbon.style.padding = `0 ${width - ribbon.right}px 0 ${ribbon.left}px`;
        this.still.parentElement.style.setProperty('--crash-hero-box', `${box}px`);

        this.geo = {
            width,
            height,
            dpr,
            base,
            box,
            bleedTop,
            bottom,
            canvasHeight,
            ribbon,
            pad: flightPad(box, base),
            course: flightCourse({ width, top, base, middle: (top + base) / 2, box, share: CRASH_HERO.WAVE_HEIGHT, still: this.calm }),
            gridGap: Math.min(CRASH_FLIGHT.GRID_GAP_MAX, Math.max(CRASH_FLIGHT.GRID_GAP_MIN, Math.max(1, base) / CRASH_FLIGHT.GRID_LINES)),
            // Низкий экран: подписей шкалы нет, линии едут и без них
            labelY: scale ? base + CRASH_FLIGHT.TICK_LABEL_TOP + CRASH_FLIGHT.LABEL_HEIGHT / 2 : 0,
        };
        this.sprites.clear();
        return true;
    }

    _readTokens() {
        const css = getComputedStyle(this.root);
        const read = (name) => css.getPropertyValue(name).trim();
        const rgb = (hex) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));
        this.tokens = {
            grid: read('--crash-grid'),
            base: read('--crash-base'),
            loss: read('--loss'),
            lossRgb: rgb(read('--loss')),
            surface: read('--surface'),
            text: read('--text'),
            text3: read('--text-3'),
            font: read('--font'),
        };
    }

    /** Подпись шкалы готовой картинкой: текст не собирается заново каждый кадр. */
    _label(value) {
        let sprite = this.sprites.get(value);
        if (sprite) return sprite;

        const { dpr } = this.geo;
        const raw = this.app.formatAmount(value);
        const text = `${raw.includes(',') ? raw.replace(/0$/, '') : raw}×`;
        const font = `400 11px ${this.tokens.font}`;
        const canvas = document.createElement('canvas');
        const pen = canvas.getContext('2d');
        pen.font = font;
        const width = Math.ceil(pen.measureText(text).width) + 2;
        const height = CRASH_FLIGHT.LABEL_HEIGHT;
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        pen.scale(dpr, dpr);
        pen.font = font;
        pen.fillStyle = this.tokens.text3;
        pen.textBaseline = 'middle';
        pen.fillText(text, 1, height / 2 + 0.5);
        sprite = { canvas, width, height };
        if (this.sprites.size > 80) this.sprites.clear();
        this.sprites.set(value, sprite);
        return sprite;
    }

    // ===================================
    //  Отрисовка
    // ===================================

    _draw(now) {
        const { ctx, geo } = this;
        if (!geo) return;
        // Начало координат на левом краю карточки и верху графика
        ctx.setTransform(geo.dpr, 0, 0, geo.dpr, 0, Math.round(geo.bleedTop * geo.dpr));
        ctx.clearRect(0, -geo.bleedTop, geo.width, geo.canvasHeight);

        const flying = this.flight?.started || this.fallen;
        if (flying) this._placeRocket(now);

        flightDrawRows(ctx, geo.course, geo.width, 0, geo.base, geo.gridGap, geo.dpr, this.tokens);
        const mix = this._mixAt(now);
        if (mix < 1) this._drawScale(1, 1 - mix, 1);
        if (mix > 0) this._drawLive(mix, now);
        if (flying) this._drawRocket(now);
    }

    _liveMultiplier() {
        if (this.fallen) return this.fallen.point;
        if (this.flight?.started) return this.flight.multiplier ?? 1;
        return this.lastLive;
    }

    /** Где сейчас ракета: дуга взлёта, волна от времени раунда или падение. */
    _placeRocket(now) {
        const { pose, fallen, flight, geo } = this;
        const { course, box } = geo;
        if (fallen) {
            if (!fallen.path || fallen.gone) return;
            const ms = now - fallen.at;
            const centerY = flightFall(pose, fallen.path, Math.max(0, ms), box);
            if (centerY - box > geo.bottom || ms > CRASH_FLIGHT.FALL_END_MS) fallen.gone = true;
            return;
        }

        const since = now - flight.startAt;
        const seconds = heroFlightSeconds(flight.multiplier);
        this.rising = !this.calm && since < CRASH_FLIGHT.RISE_MS;
        if (this.rising) {
            flightRise(pose, Math.max(0, since), geo.pad, geo.pad.y, course.x, course.y);
        } else {
            pose.x = course.x;
            pose.screenY = course.y - (course.wave ? course.wave * this.wave.heightAt(seconds) : 0);
            pose.angle = course.wave ? this.wave.angleAt(seconds) : 0;
        }
        if (!this.calm) flightNoteClimb(this.climb, pose.x, pose.screenY, this.rising, course.scroll * seconds, box);
    }

    /** Шкала множителя. Без движения она стоит, остаются ряды, цифра и полоса. */
    _drawScale(multiplier, alpha, minorShare) {
        if (this.calm) return;
        this.tickAlpha = alpha;
        flightEachTick(multiplier, this.geo.course, this.geo.width, minorShare, this._drawTick);
        this.ctx.globalAlpha = 1;
    }

    _drawTick(value, x, lit) {
        const { ctx, geo } = this;
        const { dpr, base, labelY } = geo;
        const column = Math.round(x * dpr) / dpr;
        ctx.globalAlpha = this.tickAlpha * lit;
        ctx.fillStyle = this.tokens.grid;
        ctx.fillRect(column, 0, 1, base);
        if (!labelY) return;
        const sprite = this._label(value);
        ctx.drawImage(sprite.canvas, Math.round((column - sprite.width / 2) * dpr) / dpr, Math.round((labelY - sprite.height / 2) * dpr) / dpr, sprite.width, sprite.height);
    }

    _drawLive(alpha, now) {
        const { ctx, geo, tokens } = this;
        const { course, base } = geo;
        const multiplier = this._liveMultiplier();
        this.lastLive = multiplier;
        const crash = this.fallen ?? this.ghost;
        const since = crash ? now - crash.at : 0;
        const fall = crash ? (this.calm ? 1 : heroEase(heroClamp(since / CRASH_HERO.FALL_MS))) : 0;
        // Падение лежит на экране несколько секунд: линии мелкого шага уходят, остаётся ровная шкала
        this._drawScale(multiplier, alpha, 1 - fall);

        const line = this.line;
        line.length = 0;
        if (this.rising && !this.climb.length) return;

        const seconds = heroFlightSeconds(multiplier);
        let endX = course.x;
        let endY = course.y;
        if (this.stop) {
            endX = this.stop.x;
            endY = this.stop.y;
        } else if (this.rising) {
            endX = this.pose.x;
            endY = this.pose.screenY;
        } else if (course.wave) {
            endY -= course.wave * this.wave.heightAt(seconds);
        }
        // В полёте конец заходит под корпус, после падения обрывается там, где двигатель встал
        const tipX = crash ? endX : endX + course.under;
        if (this.climb.length || course.wave) flightTraceTop(line, course, this.wave, seconds, tipX, endY, this.climb, 1, this.rising || Boolean(this.stop));

        const light = crash
            ? 1 - (1 - CRASH_FLIGHT.CRASH_LIGHT) * fall
            : 1 + CRASH_FLIGHT.HEAT * heroClamp(Math.log(multiplier) / Math.log(CRASH_FLIGHT.HEAT_FULL_AT));
        ctx.globalAlpha = alpha * Math.min(CRASH_FLIGHT.TRAIL_ALPHA_MAX, CRASH_FLIGHT.TRAIL_ALPHA * light);
        const hue = heroHue(multiplier, Boolean(crash));
        if (crash) {
            // Красный бежит от ракеты назад
            const redX = endX * (1 - (this.calm ? 1 : flightRedShare(since)));
            flightFillTop(ctx, line, 0, redX, endY, course, base, hue);
            flightFillTop(ctx, line, redX, tipX, endY, course, base, tokens.lossRgb);
            flightDrawCrashPoint(ctx, endX, endY, this.calm ? Infinity : since, tokens.loss, tokens.surface, alpha);
        } else {
            flightFillTop(ctx, line, 0, tipX, endY, course, base, hue);
        }
        ctx.globalAlpha = 1;
    }

    /**
     * Ракета: огонь стикера на линии полёта, нос смотрит по ходу. Рисуется на том же холсте, что и полоса, а не отдельным элементом:
     * поворот элемента пересобирал бы слои страницы на каждом кадре, а стикер в SVG правил бы сотни узлов.
     */
    _drawRocket(now) {
        const { ctx, geo, pose, fallen, flight } = this;
        if (fallen?.gone) return;
        const { HEADING, ANCHOR_X, ANCHOR_Y } = CRASH_FLIGHT;
        if (!this.calm) this._drawStreaks(now);

        const { box } = geo;
        const x = -ANCHOR_X * box;
        const y = -ANCHOR_Y * box;
        ctx.save();
        ctx.translate(pose.x, pose.screenY);
        ctx.rotate(HEADING - pose.angle);
        if (fallen) ctx.scale(pose.size, pose.size);
        else if (!this.calm) this._applyPulse(now - flight.startAt);
        ctx.imageSmoothingEnabled = true;
        const stillReady = this.still.complete && this.still.naturalWidth;
        if (fallen && now - fallen.at > CRASH_HERO.FLAME_OUT_MS && stillReady) {
            // Двигатель встал: кадр 0 без огня, как на старте. Отрезается только на полсекунды падения
            ctx.beginPath();
            CRASH_HERO.UNLIT.forEach(([cutX, cutY]) => ctx.lineTo(x + cutX * box, y + cutY * box));
            ctx.clip();
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(this.still, x, y, box, box);
        } else if (this.sheet) {
            // Лист почти в размер кадра: простого сглаживания хватает, мип-уровни листа дороже и не видны
            if (now - this.sheetAt >= CRASH_HERO.ROCKET_FRAME_MS) {
                this.sheetAt = now;
                if (flight) this.sheetFrame = this._stickerFrame(now - flight.startAt);
            }
            const { image, cell } = this.sheet;
            const step = cell + CRASH_HERO.ROCKET_SHEET_GAP;
            const column = this.sheetFrame % CRASH_HERO.ROCKET_SHEET_COLS;
            const row = Math.floor(this.sheetFrame / CRASH_HERO.ROCKET_SHEET_COLS);
            ctx.imageSmoothingQuality = 'low';
            ctx.drawImage(image, column * step, row * step, cell, cell, x, y, box, box);
        } else if (stillReady) {
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(this.still, x, y, box, box);
        }
        ctx.restore();
    }

    /** Кадр листа: туда и обратно по спокойному участку стикера, как в игре. */
    _stickerFrame(ms) {
        const { CALM_FROM, CALM_SPAN, CALM_START, STICKER_PER_MS } = CRASH_FLIGHT;
        const run = (CALM_START + Math.max(0, ms) * STICKER_PER_MS) % (CALM_SPAN * 2);
        const frame = (CALM_FROM + (run < CALM_SPAN ? run : CALM_SPAN * 2 - run)) % CRASH_HERO.ROCKET_STICKER_FRAMES;
        return Math.floor((frame / CRASH_HERO.ROCKET_STICKER_FRAMES) * CRASH_HERO.ROCKET_SHEET_FRAMES) % CRASH_HERO.ROCKET_SHEET_FRAMES;
    }

    /** Редкий вдох вдоль оси картинки: она смотрит вверх-вправо на 45°, сопло стоит на месте. */
    _applyPulse(ms) {
        const { PULSE, PULSE_MS } = CRASH_FLIGHT;
        const share = (Math.max(0, ms) % PULSE_MS) / PULSE_MS;
        let i = 1;
        while (PULSE[i][2] < share) i += 1;
        const from = PULSE[i - 1];
        const to = PULSE[i];
        const part = (share - from[2]) / (to[2] - from[2]);
        const eased = part * part * (3 - 2 * part);
        const along = from[0] + (to[0] - from[0]) * eased;
        const across = from[1] + (to[1] - from[1]) * eased;
        if (along === 1 && across === 1) return;
        this.ctx.rotate(-Math.PI / 4);
        this.ctx.scale(along, across);
        this.ctx.rotate(Math.PI / 4);
    }

    /** Линии воздуха вокруг ракеты, как в игре, но без случайности и только в ближних дорожках: на графике дальним нет места. */
    _drawStreaks(now) {
        const { ctx, geo, pose, fallen, flight } = this;
        const { STREAK_LANES, STREAKS_FROM, STREAK_REACH, STREAK_SPEED, STREAK_SPEED_POWER, STREAK_LENGTH, STREAK_LENGTH_POWER, STREAK_WIDTH, STREAK_ALPHA, STREAK_ALPHA_POWER, STREAK_IN_MS, STREAK_OUT_MS, CENTER } = CRASH_FLIGHT;
        const shown = fallen ? 1 - (now - fallen.at) / STREAK_OUT_MS : heroClamp((now - flight.startAt) / STREAK_IN_MS);
        const dt = Math.min(50, Math.max(0, now - this.streakAt));
        this.streakAt = now;
        if (shown <= 0) return;

        const { box, base } = geo;
        const power = flightPower(this._liveMultiplier());
        const ux = Math.cos(pose.angle);
        const uy = -Math.sin(pose.angle);
        const centerX = pose.x + ux * box * CENTER;
        const centerY = pose.screenY + uy * box * CENTER;
        const reach = box * STREAK_REACH;
        this.streakRun += ((STREAK_SPEED + STREAK_SPEED_POWER * power) * (dt / 1000)) / (reach * 2);
        const length = STREAK_LENGTH + STREAK_LENGTH_POWER * power;
        const bright = STREAK_ALPHA + STREAK_ALPHA_POWER * power;

        ctx.lineWidth = STREAK_WIDTH;
        ctx.lineCap = 'round';
        ctx.strokeStyle = this.tokens.text;
        for (let i = 0; i < STREAKS_FROM; i++) {
            const [side, offset] = STREAK_LANES[i];
            const share = (this.streakRun + offset) % 1;
            const along = reach * (1 - share * 2);
            const across = box * side;
            const x = centerX + ux * along - uy * across;
            const y = centerY + uy * along + ux * across;
            if (y > base - 2) continue;
            ctx.globalAlpha = bright * shown * Math.sin(Math.PI * share);
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x - ux * length, y - uy * length);
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
    }

    // ===================================
    //  Кадры ракеты
    // ===================================

    /** Лист один на приложение и остаётся при возврате на главную. Всегда меньший: кадр на карточке не больше ROCKET_BOX_MAX, а разобранный лист это 11 МБ против 25. Не загрузился: летит кадр 0 картинкой, следующая карточка попробует снова. */
    async _loadSheet() {
        if (this.calm || this.sheetRequested || !this.geo) return;
        this.sheetRequested = true;
        CrashHeroCard.sheet ??= new Promise(done => this.app._whenIdle(() => done(loadRocketSheet(CRASH_HERO.ROCKET_SHEETS[0].cell).catch(() => null))));
        this.sheet = await CrashHeroCard.sheet;
        if (!this.sheet) CrashHeroCard.sheet = null;
    }

    /** В игре карточка не видна, а разобранный лист это десятки МБ: память нужнее игре. При возврате файл уже в кэше и разбирается вне главного потока. */
    dropSheet() {
        this.sheet?.image.close?.();
        this.sheet = null;
        this.sheetRequested = false;
        CrashHeroCard.sheet = null;
    }
}


class AdvanceIrisApp {
    constructor() {
        this.tg = window.Telegram.WebApp;
        this.perfLow = PERF_LOW;
        this.perfClass = PERF_CLASS;

        // Состояние приложения
        this.currentRoute = null;
        this.currentGame = null; // активный инстанс игры (e.g. CrashGame)
        this.userData = null;

        // Деньги: балансы по валютам, правила валют и валюта ставок. Валюта одна, звёзды, но игры и сервер говорят о ней так же, как в Iris.
        // Пока идёт игра с сессией (мины, башня, шарик), валюта закреплена за ней: по этому замку плюс пополнения ждёт конца партии.
        this.balances = Object.fromEntries(CURRENCY_ORDER.map(code => [code, 0]));
        this.currencies = DEFAULT_CURRENCIES;
        this.currency = this._loadSavedCurrency();
        this.lockedCurrency = null;
        document.documentElement.dataset.currency = this.currency;
        // Каждая запись балансов его двигает: ответ фонового запроса баланса, за время которого игра уже записала свой, устарел
        this._balanceStamp = 0;
        // В Краше есть своя ставка в раунде: валюта ей не закрепляется, но окно оплаты закрыло бы кнопку «Забрать», см. setRoundLive
        this._roundLive = false;

        // Пополнение: правила с сервера, окно и его части, суммы по валютам, счёт, итог и ожидание зачисления, см. openDeposit
        this.depositRules = null;
        this._deposit = {
            layer: null,
            els: null,
            field: null,
            currency: null,
            amounts: {},
            done: null,
            closeTimer: 0,
            bumpTimers: {},
            // Счёт: creating, пока его делает сервер, open, пока открыто окно оплаты. Номер отличает нынешний запрос от брошенного закрытием окна
            invoice: null,
            invoiceToken: 0,
            // Чем кончилась оплата (paid или pending) и таймеры отклика на кнопке и строки под ней, см. _ackDeposit
            prompt: null,
            sentTimer: 0,
            freshTimer: 0,
            returnFocus: null,
            // after: номер последнего известного зачисления, pending: когда пришла оплата, wakeAt: когда оплатил или вернулся в приложение
            after: null,
            pending: 0,
            wakeAt: 0,
            pollTimer: 0,
            request: null,
            onVisible: null,
        };

        // Загрузка ресурсов игр: один промис на игру, повторный вход его переиспользует
        this._gameAssets = new Map();
        this._loadedScripts = new Set();
        this._scriptsLoading = new Map();
        this._escapeCache = new Map();

        // Номер последней отрисовки экрана: отрисовка, которую обогнал
        // следующий переход, не монтирует игру в уже ненужный экран
        this._renderToken = 0;

        // Смена экрана: идущий переход и прокрутка каждой вкладки
        this._viewMotion = null;
        this._viewScroll = new Map();

        // Текущий экран и отрисованные Главная и Игры: между показами они лежат в контейнере готовыми, см. _retireView
        this._shownView = null;
        this._views = new Map();

        // Вкладка, с которой вошли в игру: «Назад» ведёт на неё
        this._gameOrigin = null;

        // Лента выигрышей и раунды Краша, запрошенные при запуске вместе со входом
        this._winsPrefetch = null;
        this._roundsPrefetch = null;

        // Карточка Краша на главной: таймер опроса, последний ответ сервера и раунды из него
        this._sawTimer = 0;
        this._sawRounds = null;
        this._crashState = null;
        this._crashHero = null;

        // Лента выигрышей: показанный список стоит на месте, пока идёт новый запрос, и с ним сравнивается ответ
        this._recentWins = null;
        this._winsAgeTimer = 0;
        this._winsStale = false;

        // Цифра и подпись карточек списка игр, как они сейчас на экране
        this._listStats = new Map();

        // Конкурс: последний ответ сервера и сдвиг его часов, запрос в пути, таймеры опроса и отсчёта, что сейчас нарисовано, см. _paintContest
        this._contest = {
            data: null,
            offset: 0,
            failure: null,
            request: null,
            pollTimer: 0,
            tickTimer: 0,
            stale: false,
            phase: null,
            parts: {},
            shown: null,
            units: '',
        };

        // Общие обработчики ставятся один раз, даже если вход повторяли
        this._signedIn = false;

        // Анимации TGS: lottie, разобранные файлы и запущенные анимации
        this._lottiePromise = null;
        this._tgsCache = new Map();
        this._lottiePrimed = false;
        this._animations = new Set();
        this._resultDucks = new Map();
        this._resultDucksStarted = false;

        // Показанные уведомления: одинаковые не копятся, больше двух сразу не лежит
        this._toasts = [];

        // DOM-элементы
        this.el = {
            viewContainer: document.getElementById('view-container'),
            gameHeader: document.getElementById('game-header'),
            gameBackBtn: document.getElementById('game-back-btn'),
            gameHeaderTitle: document.getElementById('game-header-title'),
            gameHeaderNote: document.getElementById('game-header-note'),
            gameHeaderSub: document.getElementById('game-header-sub'),
            gameWallet: document.getElementById('game-header-balance'),
            depositBtn: document.getElementById('game-deposit-btn'),
            gameBalances: Object.fromEntries(CURRENCY_ORDER.map(code => [code, document.getElementById(`game-balance-${code}`)])),
            notifications: document.getElementById('notifications'),
            tabBar: document.getElementById('tab-bar'),
            tabCapsule: document.getElementById('tab-capsule'),
        };

        // Привязка методов
        this._onPopState = this._onPopState.bind(this);
    }

    // ===================================
    //  Инициализация
    // ===================================

    async init() {
        this.tg.ready();
        this.tg.expand();
        const syncViewport = () => {
            const h = Math.min(window.innerHeight || Infinity,
                window.visualViewport?.height || Infinity,
                Number(this.tg.viewportHeight) || Infinity);
            if (Number.isFinite(h) && h > 0) {
                const px = Math.floor(h) + 'px';
                document.documentElement.style.setProperty('--loot-viewport-height', px);
                document.body.style.setProperty('height', px, 'important');
                const shell = document.getElementById('app');
                shell?.style.setProperty('max-height', px, 'important');
            }
        };
        syncViewport();
        window.addEventListener('resize', syncViewport, { passive: true });
        window.visualViewport?.addEventListener('resize', syncViewport, { passive: true });
        this.tg.onEvent?.('viewportChanged', syncViewport);
        this._applyTelegramColors();

        // Шапка меню без линии: волосок появляется, когда под ней уже есть прокрученное содержимое.
        // Наблюдатель за верхней кромкой вместо обработчика прокрутки: работа только на границе, а не на каждом кадре пальца
        this._scrollEdge = document.createElement('div');
        this._scrollEdge.className = 'scroll-edge';
        new IntersectionObserver((entries) => {
            this.el.gameHeader.classList.toggle('is-scrolled', !entries[entries.length - 1].isIntersecting);
        }, { root: this.el.viewContainer }).observe(this._scrollEdge);

        // Картинка не загрузилась: вместо значка браузера пустое место, раскладка его держит
        this.el.viewContainer.addEventListener('error', (event) => {
            if (event.target.tagName === 'IMG') event.target.classList.add('is-broken');
        }, true);

        // Без слушателя касания iOS не показывает :active: кнопки не утапливались бы под пальцем.
        // Он пассивный и пустой, прокрутку не задерживает
        document.addEventListener('touchstart', () => {}, { passive: true });

        // Отключаем вертикальные свайпы
        if (this.tg.disableVerticalSwipes) {
            this.tg.disableVerticalSwipes();
        }

        const route = this._routeFromPath();

        // Лента выигрышей и раунды Краша публичные: запросы идут одновременно со
        // входом, и главная получает их без лишнего ожидания сети
        if (route === 'home') {
            this._winsPrefetch = this._requestRecentWins();
            this._winsPrefetch.catch(() => {});
            this._roundsPrefetch = this._requestCrashRounds();
            this._roundsPrefetch.catch(() => {});
        }

        // Первый экран показывается сразу, не дожидаясь входа: на медленной
        // сети на его месте долго стоял бы чёрный экран
        this._updateHeader(route);
        this._updateTabBar(route);
        this._syncCurrencyControls();
        this._renderBoot(route);

        // Пока идёт вход, касание не теряется: выбранный экран откроется сразу после него
        this._earlyTap = (event) => {
            const target = event.target.closest('[data-game], [data-route], #home-all-games-btn');
            if (target) this._earlyRoute = target.dataset.game || target.dataset.route || 'games';
        };
        document.addEventListener('click', this._earlyTap);

        await this._signIn(route);
    }

    /** Первый экран до ответа сервера: главная без обработчиков или каркас игры. */
    _renderBoot(route) {
        const container = this.el.viewContainer;
        if (route === 'home') {
            this._renderHomeContent(container);
        } else if (route === 'contest') {
            container.innerHTML = this._contestViewHtml();
        } else {
            // Та же обёртка, что у готовой игры: без неё поле не забирает высоту экрана, и панель с кнопкой прыгают вниз после входа
            container.innerHTML = `<div class="game-root ${route}-game-wrapper">${this._gameSkeletonHtml(route)}</div>`;
        }
        container.firstElementChild.dataset.boot = route;
        this._shownView = container.firstElementChild;
        container.appendChild(this._scrollEdge);
    }

    async _signIn(route) {
        const authResult = await this.verifyAuth();
        if (!authResult.success) {
            this._renderSignInError(route);
            return;
        }

        this.userData = authResult.user;
        this.gamesAvailable = authResult.games_available !== false;
        if (authResult.closed_environment) {
            document.getElementById('game-header-balance')?.setAttribute('title','Игровые очки без денежной стоимости и вывода');
            const segment = document.querySelector('.balance-seg.stars');
            segment?.setAttribute('aria-label','Игровые очки без денежной стоимости');
            const note=document.getElementById('game-header-sub');
            if (note) note.title='Закрытый режим без оплаты и вывода';
        }
        if (authResult.perf_probe) {
            this.perfProbe = true;
            this._loadPerfProbe();
        }
        if (authResult.currencies) {
            this.currencies = authResult.currencies;
        }
        this.depositRules = this._readDepositRules(authResult.deposit);
        if (!this.currencies[this.currency]) {
            this.currency = CURRENCY_ORDER[0];
        }
        this.setBalances(authResult.user.balances || {
            stars: authResult.user.balance,
        });

        // Игры, закрытые по таймауту, пока игрока не было: балансы выше уже
        // со свежими цифрами, остаётся рассказать, что случилось
        this.showClosedGames(authResult.closed_games);

        if (!this._signedIn) {
            this._signedIn = true;
            this._attachGlobalHandlers();
            // С этого момента капсула уезжает и возвращается плавно. До него её место просто задано адресом
            document.documentElement.classList.add('nav-ready');
            this._whenIdle(() => this._warmGamesView());
            this._whenIdle(() => this._warmContestView());
        }
        this._syncCurrencyControls();

        // Стартуем с главной или с игры из адреса (/crash сразу открывает
        // «Краш»). Хеш прошлого сеанса сбрасывается без события hashchange:
        // иначе оно уводило бы с игры обратно на главную.
        history.replaceState(null, '', window.location.pathname);
        this.navigate(route, false);

        document.removeEventListener('click', this._earlyTap);
        if (this._earlyRoute && this._earlyRoute !== route) this.navigate(this._earlyRoute);
        this._earlyRoute = null;
    }

    _attachGlobalHandlers() {
        // Tab bar
        this._setupTabBar();

        // Выбор валюты: балансы в шапке и переключатели в играх размечены
        // data-currency-choice, обработчик на всех один
        document.addEventListener('click', (event) => {
            const choice = event.target.closest('[data-currency-choice]');
            if (choice) this.setCurrency(choice.dataset.currencyChoice);
        });

        // Ресурсы игры начинают грузиться с касания карточки, до самого клика
        document.addEventListener('pointerdown', (event) => {
            const card = event.target.closest('[data-game]');
            if (!card) return;
            if (isGameRoute(card.dataset.game)) this._loadGameAssets(card.dataset.game).catch(() => {});
            if (card.dataset.game === 'tower' && typeof TowerScenePrep !== 'undefined') TowerScenePrep.current?.warm();
            // Свет на карточке встаёт под палец
            const box = card.getBoundingClientRect();
            card.style.setProperty('--press-x', `${event.clientX - box.left}px`);
            card.style.setProperty('--press-y', `${event.clientY - box.top}px`);
        }, { passive: true });

        // Browser history (hash routing)
        window.addEventListener('hashchange', this._onPopState);

        // Кнопка назад (game header)
        this.el.gameBackBtn.addEventListener('click', () => this.goBack());

        this.el.depositBtn?.addEventListener('click', () => this.openDeposit());
    }

    /** Вход не прошёл: на месте чёрного экрана объяснение и повтор. */
    _renderSignInError(route) {
        const container = this.el.viewContainer;
        this._earlyRoute = null;
        clearInterval(this._sawTimer);
        this._crashHero?.destroy();
        this._views.clear();
        this._shownView = null;
        this._sleepContest();
        this.el.tabBar.classList.add('hidden');
        this.el.gameWallet.classList.add('is-off');
        container.innerHTML = `
            <div class="state-block state-block-screen" role="alert">
                <div class="state-card">
                    <div class="state-title">Не удалось войти</div>
                    <div class="state-text">Проверьте связь и повторите. Если не поможет, откройте игры из бота заново</div>
                    <button type="button" class="btn-secondary">Повторить</button>
                </div>
            </div>
        `;
        container.appendChild(this._scrollEdge);
        container.querySelector('.btn-secondary').addEventListener('click', () => {
            this.el.gameWallet.classList.remove('is-off');
            this._updateTabBar(route);
            this._renderBoot(route);
            this._signIn(route);
        });
    }

    /**
     * Шапка и фон Telegram в цвет приложения. Цвет берётся из темы в
     * styles.css (--bg). Приложение тёмное и в светлой теме Telegram.
     * Старые клиенты цвет шапки не принимают или принимают только ключи
     * темы, поэтому каждый вызов проверяет версию.
     */
    _applyTelegramColors() {
        const color = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#111111';
        const tg = this.tg;
        const supports = (version) => typeof tg.isVersionAtLeast === 'function' && tg.isVersionAtLeast(version);
        try {
            if (supports('6.9')) tg.setHeaderColor(color);
            if (supports('6.1')) tg.setBackgroundColor(color);
            if (supports('7.10') && typeof tg.setBottomBarColor === 'function') tg.setBottomBarColor(color);
        } catch (error) {
            // Клиент не принял цвет: остаются цвета Telegram
        }
    }

    _routeFromPath() {
        const segment = window.location.pathname.replace(/^\/+|\/+$/g, '');
        if (segment === 'contest') return 'contest';
        const game = GAMES_CONFIG.find(g => g.id === segment && !g.comingSoon);
        if (game) return game.id;
        // По приглашению в конкурс приложение открывается сразу на вкладке «Конкурс»: ссылка startapp ведёт на корень, а код лежит в initData
        return this._invitedToContest() ? 'contest' : 'home';
    }

    /** Мини-приложение открыто по ссылке-приглашению в конкурс. Привязку к пригласившему делает сервер по подписанному initData, страница только выбирает вкладку. */
    _invitedToContest() {
        const param = this.tg.initDataUnsafe?.start_param;
        return typeof param === 'string' && CONTEST.INVITE_PARAM.test(param);
    }

    // ===================================
    //  Авторизация
    // ===================================

    async verifyAuth() {
        try {
            const response = await fetch(`${API_URL}/api/auth/verify`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ initData: this.tg.initData })
            });
            return await response.json();
        } catch (error) {
            console.error('Auth error:', error);
            return { success: false };
        }
    }

    // ===================================
    //  Навигация (SPA Router)
    // ===================================

    navigate(route, pushState = true) {
        // Не навигируем в тот же route
        if (route === this.currentRoute) return;

        // Окно пополнения не переезжает на другой экран: туда ведёт только «Назад» браузера, шапка и капсула под ним не нажимаются
        this.closeDeposit(true);

        const motion = this._motionBetween(this.currentRoute, route);
        if (TAB_ROUTES.includes(this.currentRoute)) this._gameOrigin = this.currentRoute;

        // Выгружаем текущую игру если есть
        this._unmountGame();

        this.currentRoute = route;

        // Обновляем hash
        if (pushState) {
            window.location.hash = route;
        }

        // Рендерим view
        this._renderView(route, motion);

        // Обновляем UI
        this._updateTabBar(route);
        this._updateHeader(route, motion);

        this._preloadTowerArt();
    }

    /**
     * Экраны лежат на одной полосе: Главная, Игры, Конкурс, игра. Вперёд новый приходит справа,
     * назад слева. Первый экран, слабое устройство и системное «меньше движения» без анимации.
     */
    _motionBetween(from, to) {
        if (!from || this._isCalm()) return null;
        const place = route => (TAB_ROUTES.includes(route) ? TAB_ROUTES.indexOf(route) : TAB_ROUTES.length);
        return place(to) < place(from) ? 'back' : 'forward';
    }

    _isCalm() {
        return this.perfLow || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    goBack() {
        // Из игры туда, откуда в неё вошли, прокрутка вернётся вместе с экраном. По прямой ссылке входа не было: на главную
        if (this.currentRoute && !TAB_ROUTES.includes(this.currentRoute)) {
            this.navigate(this._gameOrigin || 'home');
        } else if (this.currentRoute === 'games') {
            this.navigate('home');
        }
    }

    _onPopState() {
        const hash = window.location.hash.replace('#', '') || 'home';
        this.navigate(TAB_ROUTES.includes(hash) || isGameRoute(hash) ? hash : 'home', false);
    }

    _unmountGame() {
        if (this.currentGame && typeof this.currentGame.unmount === 'function') {
            this.currentGame.unmount();
        }
        this.currentGame = null;
        this.setRoundLive(false);
    }

    /**
     * Смена экрана за один кадр: новый встаёт на место сразу, старый ещё виден и гаснет
     * рядом с ним, поэтому пустого кадра между ними нет. Кривая и время в стилях.
     */
    _renderView(route, motion = null) {
        const container = this.el.viewContainer;
        const token = ++this._renderToken;

        // Первый экран уже стоит на месте: главной остаётся ожить, каркас игры
        // меняется на такой же без анимации, и ничего не мигает
        const booted = container.firstElementChild?.dataset.boot;
        if (booted) {
            if (booted === 'home' && route === 'home') {
                delete container.firstElementChild.dataset.boot;
                container.firstElementChild.dataset.view = 'home';
                this._views.set('home', container.firstElementChild);
                this._bindHome(container);
                return;
            }
            container.innerHTML = '';
            container.appendChild(this._scrollEdge);
            this._shownView = null;
            if (isGameRoute(route)) {
                this._renderGame(container, route, token);
                return;
            }
        }

        this._settleViewMotion();

        const leaving = this._shownView;
        const leavingTop = container.scrollTop;
        if (leaving?.dataset.view) this._viewScroll.set(leaving.dataset.view, leavingTop);
        if (leaving?.dataset.view === 'home') {
            clearInterval(this._sawTimer);
            this._crashHero?.sleep();
        }
        if (leaving?.dataset.view === 'contest') this._sleepContest();
        if (isGameRoute(route)) this._crashHero?.dropSheet();

        if (leaving && !motion) {
            this._retireView(leaving);
            this._sweepAnimations();
        } else if (leaving) {
            // Уходящий экран держит свой кадр сам: ровно окно контейнера, прокрученное как было.
            // Замер до записей, а классы и переменные одной записью: иначе экран на тысячу элементов пересчитывается дважды
            const height = container.clientHeight;
            container.dataset.motion = motion;
            leaving.classList.add('view-leaving');
            leaving.style.height = `${height}px`;
            if (leavingTop) leaving.scrollTop = leavingTop;
        }

        const entering = this._placeView(route, token);
        const enteringTop = this._viewScroll.get(entering.dataset.view) || 0;
        if (enteringTop !== leavingTop) container.scrollTop = enteringTop;
        if (!leaving || !motion) return;

        // Ноль известен без замера, замер здесь пересчитал бы стили обоих экранов
        leaving.style.top = `${enteringTop && container.scrollTop}px`;
        entering.classList.add('view-entering');

        const onEnd = (event) => {
            if (event.target === entering && event.animationName === 'motion-move-in') this._settleViewMotion();
        };
        entering.addEventListener('animationend', onEnd);
        this._viewMotion = {
            leaving,
            entering,
            onEnd,
            // Страхует только случай, когда анимация не дошла до конца, например экран убрали
            timer: setTimeout(() => this._settleViewMotion(), 1000),
            headerGhost: null,
            headerParts: [],
        };
    }

    /** Новый экран в контейнере. Отрисовка пишет в контейнер целиком, поэтому ей отдаётся отдельный: старый экран ещё виден. */
    _placeView(route, token) {
        const container = this.el.viewContainer;
        if (isGameRoute(route)) {
            this._renderGame(container, route, token);
            return container.lastElementChild;
        }

        const name = TAB_ROUTES.includes(route) ? route : 'home';
        let view = this._views.get(name);
        if (view) {
            view.classList.remove('view-kept');
            this._shownView = view;
            if (name === 'games') this._resumeGames();
            else if (name === 'contest') this._resumeContest();
            else this._resumeHome();
            return view;
        }

        view = this._createView(name, (host) => {
            if (name === 'games') this._renderGames(host);
            else if (name === 'contest') this._renderContest(host);
            else this._renderHome(host);
        });
        this._shownView = view;
        if (name === 'contest') this._resumeContest();
        return view;
    }

    _createView(name, render) {
        const host = this.el.viewContainer.appendChild(document.createElement('div'));
        render(host);
        const view = host.firstElementChild;
        host.replaceWith(view);
        view.dataset.view = name;
        this._views.set(name, view);
        return view;
    }

    /**
     * Экран ушёл. Игра убирается, а Главная и Игры остаются в контейнере скрытыми со своими стилями и раскладкой: вернуть их на порядок дешевле,
     * чем разобрать HTML, посчитать стили и собрать картинки графика заново на каждое нажатие.
     */
    _retireView(view) {
        if (!view.dataset.view) {
            view.remove();
            return;
        }
        view.classList.remove('view-leaving');
        view.style.removeProperty('height');
        view.style.removeProperty('top');
        view.classList.add('view-kept');
    }

    /**
     * Первый вход в Башню: здание стоит сразу, а не пустое небо. Когда первый экран загрузился и браузер свободен,
     * заранее приходят файлы игры и рисунки фасада и закрытых окон, затем на фоне готовится её холст. Только статика. На слабом устройстве и при экономии трафика не грузим.
     */
    _preloadTowerArt() {
        if (this._towerArtRequested) return;
        this._towerArtRequested = true;
        // Слабому устройству и reduced motion холст не нужен: готовые листы могли остаться от прежних настроек
        if (this._isCalm()) window.caches?.keys().then(names => names.filter(name => name.startsWith('tower-canvas-')).forEach(name => caches.delete(name))).catch(() => {});
        if (this.perfLow || navigator.connection?.saveData) return;
        this._whenIdle(async () => {
            try {
                await this._loadGameAssets('tower');
                const Tower = GAME_MODULES.tower.getClass();
                Tower.loadFirstArt();
                await Tower.artFirst;
                // Прогрев нужен зданию на DOM. Будет холст: это одна программа рисования и один слой, греть нечего
                if (Tower.sceneWanted(this)) await Tower.prepareScene(this);
                else this._whenIdle(() => this._warmTowerView(Tower));
            } catch (error) {
                // Не загрузилось: при входе в игру всё пойдёт обычным путём
            }
        });
    }

    /**
     * В новом профиле браузера первый показ здания стоит секунды на видеокарте: программы рисования собираются при первом использовании. Поэтому один раз на версию браузера
     * экран рисуется заранее целиком, невидимым, в том же размере. Кэш программ лежит в профиле, и потом целый экран уже не нужен, он дорог для главного потока. Дальше рисуются только рисунки:
     * на WebView то, что кэш переживает перезапуск, проверить негде, а без кэша они снимают почти весь простой. Игрок уже в игре: не мешаем.
     */
    _warmTowerView(Tower) {
        if (!TAB_ROUTES.includes(this.currentRoute)) return;
        const agent = navigator.userAgent;
        let whole = true;
        try {
            whole = localStorage.getItem(TOWER_WARM_KEY) !== agent;
        } catch (error) {
            // Хранилище недоступно: каждый сеанс как первый
        }

        const host = document.createElement('div');
        host.className = whole ? 'view-warmup game-root tower-game-wrapper' : 'view-warmup view-warmup-art';
        host.setAttribute('aria-hidden', 'true');
        host.inert = true;
        let cleanup = null;
        if (whole) {
            const container = this.el.viewContainer;
            host.style.top = `${container.getBoundingClientRect().top}px`;
            host.style.height = `${container.clientHeight}px`;
            document.body.appendChild(host);
            cleanup = Tower.warmFirstPaint(this, host);
        } else {
            host.append(...Tower.art);
            document.body.appendChild(host);
        }
        setTimeout(() => {
            cleanup?.();
            host.remove();
            try {
                localStorage.setItem(TOWER_WARM_KEY, agent);
            } catch (error) {
                // Хранилище недоступно: см. выше
            }
        }, VIEW_WARMUP_MS);
    }

    /** Список игр сразу ложится к скрытым экранам готовым: первое нажатие на «Игры» только показывает его. */
    _warmGamesView() {
        if (this._views.has('games')) return;
        this._createView('games', host => this._renderGames(host)).classList.add('view-kept');
    }

    /** Завершает идущий переход: по его концу или сразу, если игрок уже перешёл дальше. */
    _settleViewMotion() {
        const motion = this._viewMotion;
        if (!motion) return;
        this._viewMotion = null;
        clearTimeout(motion.timer);
        motion.entering.removeEventListener('animationend', motion.onEnd);
        motion.entering.classList.remove('view-entering');
        this._retireView(motion.leaving);
        this._sweepAnimations();
        motion.headerGhost?.remove();
        motion.headerParts.forEach(part => part.classList.remove('header-entering'));
    }

    // ===================================
    //  Views
    // ===================================

    _renderHome(container) {
        this._renderHomeContent(container);
        this._bindHome(container);
    }

    /** Разметка главной и её данные. Обработчики отдельно: до входа игры не открываются. */
    _renderHomeContent(container) {
        const crash = GAMES_CONFIG.find(game => game.id === 'crash');
        const others = HOME_GAMES.map(id => GAMES_CONFIG.find(game => game.id === id)).filter(Boolean);

        container.innerHTML = `
            <div class="home-view">
                <button type="button" class="crash-hero" data-game="${crash.id}" data-state="loading" data-tagline="${crash.description}" aria-label="${crash.name}">
                    <span class="crash-hero-head">
                        <span class="crash-hero-label">
                            <span class="crash-hero-title">${crash.name}</span>
                            ${ICON_CHEVRON}
                            <span class="crash-hero-status"><span class="crash-hero-dot"></span><span class="crash-hero-status-text"></span></span>
                        </span>
                        <span class="crash-hero-figure"><span class="crash-hero-value"></span><span class="crash-hero-unit">×</span></span>
                        <span class="crash-hero-note"></span>
                    </span>
                    <span class="crash-hero-chart" aria-hidden="true">
                        <canvas class="crash-hero-canvas"></canvas>
                        <span class="crash-hero-rest"><img src="${CRASH_HERO.ROCKET_STILL}" alt="" width="72" height="72" decoding="async"></span>
                        <span class="crash-ribbon">${flightRibbonBlanks()}</span>
                    </span>
                </button>

                <section class="home-games-section">
                    <div class="section-header">
                        <h2 class="section-title">Ещё игры</h2>
                        <button type="button" class="section-link" id="home-all-games-btn">Все игры ${ICON_CHEVRON}</button>
                    </div>
                    <div class="quick-games-grid">
                        ${others.map(game => this._renderGameCard(game)).join('')}
                    </div>
                </section>

                <section class="recent-wins-section">
                    <div class="section-header">
                        <h2 class="section-title">Последние выигрыши</h2>
                    </div>
                    <div class="wins-card">
                        <div class="wins-clip" id="recent-wins-container">${this._recentWins?.length ? this._winsHtml(this._recentWins) : this._winsSkeletonHtml()}</div>
                    </div>
                </section>
            </div>
        `;

        this._fetchRecentWins();
        this._watchWinAges();
        this._watchCrashRounds();
    }

    /** Главная снова на экране: те же запросы и таймеры, что у новой отрисовки. Переписывается только то, что могло устареть. */
    _resumeHome() {
        const feed = document.getElementById('recent-wins-container');
        if (this._winsStale || !this._recentWins?.length) {
            feed.innerHTML = this._recentWins?.length ? this._winsHtml(this._recentWins) : this._winsSkeletonHtml();
        } else {
            this._refreshWinAges(feed);
        }
        this._winsStale = false;
        this._fetchRecentWins();
        this._watchWinAges();
        this._watchCrashRounds();
    }

    /** Список игр снова на экране: цифры и подписи могли уйти вперёд, пока он лежал скрытым. */
    _resumeGames() {
        this._watchWinAges();
        GAMES_CONFIG.filter(game => !game.comingSoon).forEach(game => this._refreshGameListCard(game));
    }

    _bindHome(container) {
        container.querySelector('.home-view')?.addEventListener('click', (event) => {
            if (event.target.closest('#home-all-games-btn')) {
                this.navigate('games');
                return;
            }
            const card = event.target.closest('[data-game]');
            if (card) this._openGameCard(card.dataset.game);
        });
    }

    /** Вход в игру с карточки: тот же лёгкий отклик под пальцем, что у вкладок. */
    _openGameCard(gameId) {
        this._hapticSelection();
        this.navigate(gameId);
    }

    // ===================================
    //  Карточка Краша
    // ===================================

    _requestCrashRounds() {
        return fetch(`${API_URL}/api/crash/state`).then(res => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json();
        });
    }

    /** Раунды обновляются, только пока главная на экране и приложение не свёрнуто. */
    _watchCrashRounds() {
        clearInterval(this._sawTimer);
        const root = this.el.viewContainer.querySelector('.crash-hero');
        let hero = this._crashHero;
        if (hero && hero.root === root) {
            hero.restart(Boolean(this._crashState));
        } else {
            hero?.destroy();
            // Холст может не создаться, когда мало памяти: карточка останется каркасом, но вход из-за неё не встанет
            hero = null;
            try {
                hero = root ? new CrashHeroCard(this, root) : null;
            } catch (error) {
                console.error('[Crash] Карточка не запустилась:', error);
            }
            this._crashHero = hero;
        }
        if (this._crashState) hero?.feed(this._crashState);

        const refresh = () => {
            if (!document.hidden) this._fetchCrashRounds();
        };
        refresh();
        this._sawTimer = setInterval(refresh, CRASH_HERO.REFRESH_MS);
    }

    async _fetchCrashRounds() {
        let state;
        try {
            const request = this._roundsPrefetch || this._requestCrashRounds();
            this._roundsPrefetch = null;
            state = await request;
        } catch (error) {
            this._crashHero?.fail();
            return;
        }
        const rounds = Array.isArray(state?.history) ? state.history : [];
        this._sawRounds = rounds
            .map(round => Number(round?.crash_point))
            .filter(point => Number.isFinite(point) && point > 0)
            .slice(-CRASH_HERO.SLOTS);
        this._refreshCrashListCard();
        this._crashState = state;
        this._crashHero?.feed(state);
    }

    // ===================================
    //  Лента выигрышей
    // ===================================

    _requestRecentWins() {
        return fetch(`${API_URL}/api/stats/recent-wins?limit=5`).then(res => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json();
        });
    }

    /** Строки-заготовки той же сетки и высоты, что настоящие: пока идёт загрузка, ничего не прыгает. */
    _winGhostRowsHtml(count) {
        return `
            <li class="win-row is-ghost">
                <span class="win-tile"></span>
                <span class="win-line"><span class="skeleton-bar is-game"></span><span class="skeleton-bar is-amount"></span></span>
                <span class="win-line win-sub"><span class="skeleton-bar is-who"></span><span class="skeleton-bar is-mult"></span></span>
            </li>
        `.repeat(count);
    }

    _winsSkeletonHtml() {
        return `
            <div class="win-feed" aria-busy="true" aria-hidden="true">
                <div class="win-lead is-ghost">
                    <div class="win-figure"><span class="skeleton-bar is-figure"></span></div>
                    <div class="win-by"><span class="skeleton-bar is-by"></span></div>
                    <div class="win-note"><span class="skeleton-bar is-note"></span></div>
                </div>
                <ol class="win-list">${this._winGhostRowsHtml(4)}</ol>
            </div>
        `;
    }

    /** Пусто и ошибка: сообщение на месте крупной суммы, под ним гаснут пустые строки. */
    _winsMessageHtml(title, text, side, ghostRows, role = '') {
        return `
            <div class="win-feed">
                <div class="win-lead is-message">
                    <div class="win-message" ${role}>
                        <div class="win-message-title">${title}</div>
                        <div class="win-message-text">${text}</div>
                    </div>
                    ${side}
                </div>
                <ol class="win-list win-ghosts" aria-hidden="true">${this._winGhostRowsHtml(ghostRows)}</ol>
            </div>
        `;
    }

    /** Ключ выигрыша: номера записи сервер не присылает. */
    _winKey(win) {
        return [win.timestamp, win.game, win.player, win.currency, win.payout].join('|');
    }

    /** Когда был выигрыш, коротко. Сервер пишет время в UTC без пояса. */
    _winAge(timestamp) {
        const time = Date.parse(`${String(timestamp).replace(/Z$/, '').slice(0, 23)}Z`);
        if (!Number.isFinite(time)) return '';
        const minutes = Math.floor((Date.now() - time) / 60000);
        if (minutes < 1) return 'только что';
        if (minutes < 60) return `${minutes} мин`;
        const hours = Math.floor(minutes / 60);
        if (hours < 24) return `${hours} ч`;
        return `${Math.floor(hours / 24)} дн`;
    }

    _watchWinAges() {
        clearInterval(this._winsAgeTimer);
        this._winsAgeTimer = setInterval(() => {
            const feed = this._shownView?.querySelector('#recent-wins-container, .games-list');
            if (!feed) {
                clearInterval(this._winsAgeTimer);
                return;
            }
            if (!document.hidden) this._refreshWinAges(feed);
        }, WINS_AGE_REFRESH_MS);
    }

    _refreshWinAges(feed) {
        feed.querySelectorAll('.win-age').forEach(el => {
            const age = this._winAge(el.getAttribute('datetime'));
            if (el.textContent !== age) el.textContent = age;
        });
    }

    /** Сумма с плюсом и знаком валюты. Копейки всегда и тише: цифры в столбце стоят ровно. */
    _winAmountHtml(value, currency) {
        const exact = Math.abs(value) < 1e6;
        const [whole, cents] = exact ? this.formatFixed(value).split(',') : [this.formatCompact(value)];
        const title = this._escapeHtml(this.currencyInfo(currency).title);
        return `<span class="win-plus">+</span>${whole}${cents ? `<span class="win-cents">,${cents}</span>` : ''}${this.currencyGlyph(currency)}<span class="win-sr"> ${title}</span>`;
    }

    /**
     * Что показывает выигрыш. Только то, что прислал сервер: имён и ников в ленте нет,
     * игрок это частично скрытый ID, множитель считается из выплаты и ставки.
     */
    _winView(win) {
        const game = GAMES_CONFIG.find(item => item.id === win.game);
        const payout = Number(win.payout) || 0;
        const bet = Number(win.bet) || 0;
        const multiplier = bet > 0 ? payout / bet : 0;
        const age = this._winAge(win.timestamp);
        const when = age ? ` · <time class="win-age" datetime="${this._escapeHtml(String(win.timestamp))}Z">${age}</time>` : '';
        return {
            gameId: this._escapeHtml(String(win.game)),
            gameName: this._escapeHtml(game ? game.name : String(win.game)),
            object: game?.object || '',
            currency: win.currency,
            payout,
            bet,
            amount: this._winAmountHtml(payout, win.currency),
            who: `${this._escapeHtml(win.player || 'Игрок')}${when}`,
            multiplier: multiplier ? (multiplier < 100 ? this.formatMultiplier(multiplier) : `${this.formatAmount(Math.floor(multiplier))}×`) : '',
        };
    }

    /**
     * Лента как выписка: последний выигрыш крупно, остальные строками. arrived: сколько
     * выигрышей пришло сверху к показанному списку, они появляются, а старые съезжают
     * вниз на столько же строк. null: прежнего списка на экране не было.
     */
    _winsHtml(wins, arrived = 0) {
        const [lead, ...rows] = wins.map(win => this._winView(win));
        const leadText = Math.abs(lead.payout) < 1e6 ? this.formatFixed(lead.payout) : this.formatCompact(lead.payout);
        const bet = Math.abs(lead.bet) < 1e6 ? this.formatAmount(lead.bet) : this.formatCompact(lead.bet);

        const rowsHtml = rows.map((row, index) => {
            const place = index + 1;
            let motion = '';
            if (arrived && place <= arrived) motion = `is-new" style="--win-order: ${index}`;
            else if (arrived) motion = `is-shift" style="--win-shift: ${arrived}`;
            return `
                <li class="win-row ${motion}">
                    <span class="win-tile">${row.object ? `<img src="${row.object}" alt="" width="26" height="26" decoding="sync">` : ''}</span>
                    <span class="win-line">
                        <span class="win-game">${row.gameName}</span>
                        <span class="win-amount">${row.amount}</span>
                    </span>
                    <span class="win-line win-sub">
                        <span class="win-who">${row.who}</span>
                        <span class="win-mult">${row.multiplier}</span>
                    </span>
                </li>
            `;
        }).join('');

        return `
            <div class="win-feed ${arrived === null ? 'is-fresh' : ''}">
                <div class="win-lead ${arrived ? 'is-new' : ''} ${leadText.length > 8 ? 'is-long' : ''}" data-win-game="${lead.gameId}">
                    ${lead.object ? `<img class="win-object" src="${lead.object}" alt="" width="88" height="88" decoding="sync">` : ''}
                    <div class="win-figure">${lead.amount}</div>
                    <div class="win-by">
                        <span class="win-game">${lead.gameName}</span>
                        <span class="win-who">${lead.who}</span>
                    </div>
                    <div class="win-note">
                        ${lead.multiplier ? `<span class="win-mult">${lead.multiplier}</span> со ставки` : 'Ставка'} ${bet}${this.currencyGlyph(lead.currency)}
                    </div>
                </div>
                ${rowsHtml ? `<ol class="win-list">${rowsHtml}</ol>` : ''}
            </div>
        `;
    }

    async _fetchRecentWins() {
        let wins = null;
        let shown = null;
        try {
            // Первая главная берёт ответ, запрошенный при запуске, следующие свежий
            const request = this._winsPrefetch || this._requestRecentWins();
            this._winsPrefetch = null;
            const data = await request;
            if (data?.success) wins = Array.isArray(data.wins) ? data.wins : [];
            shown = this._recentWins;
            if (wins) this._recentWins = wins;
        } catch (error) {
            console.error('Failed to fetch recent wins:', error);
        }

        const containerEl = document.getElementById('recent-wins-container');
        if (!containerEl) return;

        // Главная уже скрыта: список встанет при возврате, пришедшему без него появляться не для кого
        if (this._shownView && !this._shownView.contains(containerEl)) {
            this._winsStale = true;
            return;
        }

        if (wins === null) {
            // Прошлый список полезнее ошибки: возраст строк подписан, и он не обманывает
            if (this._recentWins?.length) return;
            containerEl.innerHTML = this._winsMessageHtml(
                'Не удалось загрузить',
                'Проверьте связь и повторите',
                '<button type="button" class="btn-secondary win-retry">Повторить</button>',
                4,
                'role="alert"',
            );
            containerEl.querySelector('.win-retry').addEventListener('click', () => {
                containerEl.innerHTML = this._winsSkeletonHtml();
                this._fetchRecentWins();
            });
            return;
        }

        if (wins.length === 0) {
            containerEl.innerHTML = this._winsMessageHtml(
                'Пока нет выигрышей',
                'Здесь появятся выигрыши игроков',
                `<span class="win-marks" aria-hidden="true">${CURRENCY_ORDER.map(code => this.currencyGlyph(code)).join('')}</span>`,
                2,
            );
            return;
        }

        // Новые приходят сверху: место прежней первой строки в ответе и есть их число
        let arrived = null;
        if (shown?.length) {
            const first = this._winKey(shown[0]);
            const place = wins.findIndex(win => this._winKey(win) === first);
            arrived = place === -1 ? wins.length : place;
            if (arrived === 0 && wins.length === shown.length && wins.every((win, index) => this._winKey(win) === this._winKey(shown[index]))) {
                this._refreshWinAges(containerEl);
                return;
            }
        }

        containerEl.innerHTML = this._winsHtml(wins, arrived);
    }

    _renderGames(container) {
        const html = `
            <div class="games-view">
                <div class="games-list">
                    ${GAMES_CONFIG.map(game => this._renderGameListCard(game)).join('')}
                </div>
            </div>
        `;

        container.innerHTML = html;
        this._watchWinAges();

        container.querySelector('.games-list').addEventListener('click', (event) => {
            const card = event.target.closest('[data-game]');
            if (card) this._openGameCard(card.dataset.game);
        });
    }

    _gameSkeletonHtml(gameId) {
        const block = height => `<div style="height: ${height}px"></div>`;
        const { skeleton } = GAME_MODULES[gameId];
        return `
            <div class="game-screen" aria-busy="true">
                <div class="game-body">
                    <div class="game-field game-field-fill"></div>
                </div>
                <div class="game-console">
                    ${skeleton.map(block).join('')}
                    <div class="game-dock"><div class="btn-main skeleton-btn"></div></div>
                </div>
            </div>
        `;
    }

    async _renderGame(container, gameId, token) {
        // Контейнер для игры. Пока грузятся файлы, каркас уже занимает место,
        // поэтому поле и кнопка потом не прыгают
        const wrapper = document.createElement('div');
        wrapper.className = `game-root ${gameId}-game-wrapper`;
        wrapper.id = `${gameId}-game-root`;
        wrapper.innerHTML = this._gameSkeletonHtml(gameId);
        container.appendChild(wrapper);
        this._shownView = wrapper;

        const started = performance.now();
        let GameClass = null;
        try {
            await this._loadGameAssets(gameId);
            GameClass = GAME_MODULES[gameId].getClass();
        } catch (error) {
            console.error(`[${gameId}] Не удалось загрузить игру:`, error);
        }

        // Пока грузились файлы, игрок ушёл с экрана игры
        if (token !== this._renderToken || !wrapper.isConnected) return;

        if (GameClass) {
            // Файлы шли дольше кадра, и игрок уже видит каркас: он гаснет поверх готового экрана, а не пропадает скачком.
            // Башня ещё готовит холст: каркас ждёт его, настоящий экран уже стоит под ним
            const frame = wrapper.firstElementChild;
            const late = performance.now() - started > 16;
            this.currentGame = new GameClass(this);
            this.currentGame.mount(wrapper);
            const held = this.currentGame.sceneWait;
            const skeleton = (late || held) && !this._isCalm() ? frame : null;
            if (skeleton) {
                const leave = () => {
                    wrapper.classList.remove('is-held');
                    skeleton.classList.remove('game-skeleton-held');
                    skeleton.classList.add('game-skeleton-leaving');
                    skeleton.addEventListener('animationend', () => skeleton.remove());
                };
                skeleton.setAttribute('aria-hidden', 'true');
                wrapper.appendChild(skeleton);
                if (held) {
                    wrapper.classList.add('is-held');
                    skeleton.classList.add('game-skeleton-held');
                    held.then(leave);
                } else {
                    leave();
                }
            }
            const animations = GAME_MODULES[gameId].animations;
            if (animations) {
                this._whenIdle(() => {
                    this._warmAnimations(animations);
                    this._buildResultDucks();
                });
            }
        } else {
            wrapper.innerHTML = `
                <div class="state-block" role="alert">
                    <div class="state-card">
                        <div class="state-title">Не удалось загрузить игру</div>
                        <div class="state-text">Проверьте связь и попробуйте снова</div>
                        <button type="button" class="btn-secondary">Повторить</button>
                    </div>
                </div>
            `;
            wrapper.querySelector('.btn-secondary').addEventListener('click', () => {
                if (token !== this._renderToken) return;
                wrapper.remove();
                this._renderGame(container, gameId, token);
            });
        }
    }

    // ===================================
    //  Dynamic Asset Loading
    // ===================================

    /** Стили и скрипт игры; промис общий для всех входов в игру. */
    _loadGameAssets(gameId) {
        const module = GAME_MODULES[gameId];
        if (!module) return Promise.reject(new Error(`Неизвестная игра ${gameId}`));

        let promise = this._gameAssets.get(gameId);
        if (!promise) {
            // Модули, которые игра позже возьмёт через import(): браузер начинает качать их уже сейчас, рядом со скриптами игры
            for (const url of module.preload || []) {
                const href = versioned(url);
                if ([...document.head.querySelectorAll('link[rel="modulepreload"]')].some(link => link.getAttribute('href') === href)) continue;
                const link = document.createElement('link');
                link.rel = 'modulepreload';
                // Скрипты игры важнее: без них нет панели, модуль не должен отбирать у них канал
                link.fetchPriority = 'low';
                link.href = href;
                document.head.appendChild(link);
            }
            promise = Promise.all([
                this._loadCSS(versioned(module.css)),
                this._loadJS(versioned(module.js)),
                ...(module.parts || []).map(part => this._loadJS(versioned(part))),
                // Необязательные файлы игру не держат: не пришёл, значит, игра обходится без него
                ...(module.optional || []).map(part => this._loadJS(versioned(part)).catch(() => {})),
            ]).catch((error) => {
                // Следующий вход в игру попробует снова
                this._gameAssets.delete(gameId);
                throw error;
            });
            this._gameAssets.set(gameId, promise);
        }
        return promise;
    }

    _loadCSS(url) {
        return new Promise((resolve) => {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = url;
            link.onload = resolve;
            link.onerror = resolve; // не блокируем при ошибке
            document.head.appendChild(link);
        });
    }

    _loadJS(url) {
        // У игры бывает несколько файлов: повтор после сбоя одного не выполняет уже загруженный второй раз, а идущая загрузка не начинается заново
        if (this._loadedScripts.has(url)) return Promise.resolve();
        if (this._scriptsLoading.has(url)) return this._scriptsLoading.get(url);
        const loading = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = url;
            script.onload = () => {
                this._loadedScripts.add(url);
                resolve();
            };
            script.onerror = () => {
                // Неудачный тег убирается, чтобы следующая попытка загрузила файл заново
                script.remove();
                reject(new Error(`Не загрузился ${url}`));
            };
            document.body.appendChild(script);
        }).finally(() => this._scriptsLoading.delete(url));
        this._scriptsLoading.set(url, loading);
        return loading;
    }

    // ===================================
    //  Card Renderers
    // ===================================

    _gameObjectHtml(game, className) {
        return `<img class="${className}" src="${game.object}" alt="" width="128" height="128" decoding="sync">`;
    }

    _soonStatusHtml() {
        return '<span class="game-soon"><span class="game-soon-dot" aria-hidden="true"></span>Скоро</span>';
    }

    /** Плитка на главной: быстрый вход, название и одна строка. */
    _renderGameCard(game) {
        if (game.comingSoon) {
            return `
                <div class="game-card coming-soon" data-art="${game.id}" aria-disabled="true">
                    <span class="game-card-name">${game.name}</span>
                    ${this._soonStatusHtml()}
                    ${this._gameObjectHtml(game, 'game-card-object')}
                </div>
            `;
        }
        return `
            <button type="button" class="game-card" data-game="${game.id}" data-art="${game.id}">
                <span class="game-card-name">${game.name}</span>
                <span class="game-card-desc">${game.description}</span>
                ${this._gameObjectHtml(game, 'game-card-object')}
            </button>
        `;
    }

    /** Крупная цифра в «Все игры». У Краша это последний настоящий раунд, пока его нет, прочерк и правило из конфига. */
    _gameStat(game) {
        const rounds = game.id === 'crash' ? this._sawRounds : null;
        const last = rounds?.[rounds.length - 1];
        if (!last) return game.stat;
        const value = last < 100 ? this.formatMultiplier(last) : `${this.formatAmount(Math.floor(last))}×`;
        return { value, note: 'Прошлый раунд' };
    }

    /** Подпись под цифрой: свежий выигрыш из ленты, которую уже принесла главная, иначе правило. У Краша подпись объясняет цифру раунда и остаётся. */
    _gameNote(game, stat) {
        const win = game.id === 'crash' ? null : this._recentWins?.find(item => item.game === game.id);
        if (!win) return stat.note;
        const payout = Number(win.payout) || 0;
        const amount = Math.abs(payout) < 1e6 ? this.formatFixed(payout) : this.formatCompact(payout);
        const age = this._winAge(win.timestamp);
        const when = age ? ` · <time class="win-age" datetime="${this._escapeHtml(String(win.timestamp))}Z">${age}</time>` : '';
        return `<span class="game-list-win">+${amount} ${this.currencyGlyph(win.currency)}</span>${when}`;
    }

    /** Карточка в «Все игры»: всё, что есть об игре, как сводка счёта. */
    _renderGameListCard(game) {
        if (game.comingSoon) {
            return `
                <div class="game-list-card coming-soon" data-art="${game.id}" aria-disabled="true">
                    <span class="game-list-name">${game.name}</span>
                    ${this._soonStatusHtml()}
                    ${this._gameObjectHtml(game, 'game-list-object')}
                </div>
            `;
        }
        return `
            <button type="button" class="game-list-card" data-game="${game.id}" data-art="${game.id}">
                <span class="game-list-name">${game.name}</span>
                ${this._gameListStatHtml(game)}
                ${this._gameObjectHtml(game, 'game-list-object')}
            </button>
        `;
    }

    /** Крупная строка карточки и подпись под ней. Высота обеих задана стилями, поэтому прочерк и цифра стоят на одном месте. */
    _gameListStatHtml(game) {
        const stat = this._gameStat(game);
        // Знак множителя и слова при цифре тише самой цифры, как в карточке Краша на главной
        const quiet = text => `<span class="game-list-dim">${text}</span>`;
        const figure = [
            stat.lead && quiet(stat.lead),
            stat.value.replace(/×$/, quiet('×')),
            stat.unit && quiet(stat.unit),
        ].filter(Boolean).join(' ');
        const pending = stat.pending ? 'is-pending" aria-hidden="true' : '';
        const html = `
            <span class="game-list-figure ${pending}">${figure}</span>
            <span class="game-list-note">${this._gameNote(game, stat)}</span>
        `;
        this._listStats.set(game.id, html);
        return html;
    }

    /** Раунды пришли, пока открыт список игр: цифра встаёт на место прочерка. Скрытый список обновится, когда вернётся на экран. */
    _refreshCrashListCard() {
        if (this._shownView?.dataset.view !== 'games') return;
        this._refreshGameListCard(GAMES_CONFIG.find(game => game.id === 'crash'));
    }

    _refreshGameListCard(game) {
        const card = this._views.get('games')?.querySelector(`.game-list-card[data-game="${game.id}"]`);
        if (!card) return;
        const shown = this._listStats.get(game.id);
        const html = this._gameListStatHtml(game);
        if (html === shown) return;
        const fresh = document.createElement('div');
        fresh.innerHTML = html;
        const [figure, note] = fresh.children;
        card.querySelector('.game-list-figure').replaceWith(figure);
        card.querySelector('.game-list-note').replaceWith(note);
    }

    // ===================================
    //  Конкурс
    // ===================================

    /**
     * Экран конкурса: утка и фонд, отсчёт до итогов, мои билеты, топ 10. Разметка сразу из того, что уже известно, дальше её
     * обновляет _paintContest. Обработчик один на экран: кнопки внутри перерисовываются вместе со своими частями.
     */
    _renderContest(container) {
        container.innerHTML = this._contestViewHtml();
        container.firstElementChild.addEventListener('click', (event) => {
            if (event.target.closest('.contest-play')) {
                this._hapticSelection();
                this.navigate('games');
            } else if (event.target.closest('.contest-share')) {
                this._hapticSelection();
                this._shareContestLink();
            } else if (event.target.closest('.contest-copy')) {
                this._copyContestLink();
            } else if (event.target.closest('.contest-retry')) {
                this._contest.failure = null;
                this._paintContest();
                this._fetchContest();
            }
        });
    }

    _contestViewHtml() {
        const model = this._contestModel();
        const parts = this._contestParts(model);
        Object.assign(this._contest, { phase: model.phase, parts, units: model.units });
        return `
            <div class="contest-view" data-state="${model.phase}"${model.phase === 'loading' ? ' aria-busy="true"' : ''}>
                <div class="contest-head">
                    <span class="contest-art" aria-hidden="true"></span>
                    ${parts.hero}
                </div>
                <div class="contest-body">${parts.body}</div>
            </div>
        `;
    }

    /** Вкладка снова на экране: сразу то, что известно, сразу свежий запрос, дальше опрос. Прошлый отказ без данных не висит: снова каркас и попытка. */
    _resumeContest() {
        if (!this._contest.data) this._contest.failure = null;
        this._paintContest();
        this._fetchContest();
        this._watchContest();
    }

    /** Экран собирается заранее скрытым и один раз спрашивает сервер: первое нажатие на вкладку показывает данные, а не каркас. */
    _warmContestView() {
        if (this._views.has('contest')) return;
        this._createView('contest', host => this._renderContest(host)).classList.add('view-kept');
        this._fetchContest();
    }

    /** Опрос, пока вкладка на экране. Приложение вернулось из фона: отсчёт и данные сразу, а не со следующим шагом. */
    _watchContest() {
        clearInterval(this._contest.pollTimer);
        this._contest.pollTimer = setInterval(() => {
            if (!document.hidden) this._fetchContest();
        }, CONTEST.POLL_MS);
        if (this._contestVisibility) return;
        this._contestVisibility = () => {
            if (document.hidden || !this._views.get('contest') || this._views.get('contest') !== this._shownView) return;
            this._fetchContest();
            this._tickContest();
        };
        document.addEventListener('visibilitychange', this._contestVisibility);
    }

    /**
     * Утка качает билетом, искры у него гаснут и вспыхивают без конца, кадры идут только пока она видна: за краем прокрутки и на скрытой вкладке
     * (.view-kept без высоты) она .is-away и стоит. Свёрнутое приложение кадров не рисует и так.
     */
    _watchContestDuck(duck) {
        this._contestDuckSight ??= new IntersectionObserver((entries) => {
            entries.forEach(entry => entry.target.classList.toggle('is-away', !entry.isIntersecting));
        }, { root: this.el.viewContainer });
        this._contestDuckSight.observe(duck);
    }

    _sleepContest() {
        clearInterval(this._contest.pollTimer);
        clearTimeout(this._contest.tickTimer);
        this._contest.pollTimer = 0;
        this._contest.tickTimer = 0;
    }

    /** Запрос конкурса так же, как у игр: подпись в заголовке. В пути один, повторный вызов ждёт его же. Часы сервера сверяются по середине запроса. */
    _fetchContest() {
        const state = this._contest;
        if (state.request) return state.request;
        const abort = new AbortController();
        const timer = setTimeout(() => abort.abort(), CONTEST.TIMEOUT_MS);
        const sentAt = Date.now();
        state.request = fetch(`${API_URL}${CONTEST.API}`, {
            headers: { 'Authorization': `TelegramWebApp ${this.tg.initData}` },
            signal: abort.signal,
        }).then(async (response) => {
            if (!response.ok) {
                const body = await response.json().catch(() => ({}));
                throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status, detail: body?.detail });
            }
            const data = this._readContest(await response.json());
            if (data.serverTime !== null) state.offset = data.serverTime - (sentAt + Date.now()) / 2;
            state.data = data;
            state.failure = null;
        }).catch((error) => {
            // Прежний ответ полезнее ошибки: он остаётся на экране, отсчёт идёт по своим часам
            state.failure = { status: error.status || 0, detail: typeof error.detail === 'string' ? error.detail : '' };
        }).finally(() => {
            clearTimeout(timer);
            state.request = null;
            this._paintContest();
        });
        return state.request;
    }

    /** Ответ сервера в числа: деньги приходят строками, время ISO. Незнакомое состояние считается «конкурса нет». */
    _readContest(raw) {
        const money = (value) => {
            const number = value === null || value === undefined || value === '' ? NaN : Number(value);
            return Number.isFinite(number) ? number : null;
        };
        const count = (value) => {
            const number = Number(value);
            return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
        };
        const me = raw?.me && typeof raw.me === 'object' ? raw.me : {};
        const place = Number(me.place);
        return {
            status: CONTEST.STATUSES.includes(raw?.status) ? raw.status : 'none',
            pool: money(raw?.prize_pool),
            price: money(raw?.ticket_price) || CONTEST.TICKET_PRICE,
            startsAt: this._contestTime(raw?.starts_at),
            endsAt: this._contestTime(raw?.ends_at),
            serverTime: this._contestTime(raw?.server_time),
            totalTickets: count(raw?.total_tickets),
            participants: count(raw?.participants),
            me: {
                turnover: money(me.turnover) ?? 0,
                tickets: count(me.tickets),
                toNext: money(me.to_next_ticket),
                place: Number.isInteger(place) && place > 0 ? place : null,
                estimate: money(me.estimated_prize) ?? 0,
                prize: money(me.prize),
                // Бонусные билеты за друзей уже внутри tickets, их число отдельно только для подписи. Шкала до следующего билета по-прежнему от оборота
                bonus: Math.min(count(me.bonus_tickets), count(me.tickets)),
                invited: count(me.invited),
                inviteLink: this._contestLink(me.invite_link),
            },
            top: (Array.isArray(raw?.top) ? raw.top : []).slice(0, CONTEST.TOP).map((row, index) => ({
                place: Number.isInteger(Number(row?.place)) && Number(row.place) > 0 ? Number(row.place) : index + 1,
                name: String(row?.name || 'Игрок'),
                tickets: count(row?.tickets),
                prize: money(row?.prize) ?? 0,
                isMe: row?.is_me === true,
            })),
        };
    }

    /** Ссылка-приглашение только на t.me: её открывает Telegram и копирует игрок, другой адрес здесь не к месту. */
    _contestLink(value) {
        if (typeof value !== 'string' || value.length > 256) return null;
        try {
            const url = new URL(value.trim());
            return url.protocol === 'https:' && url.hostname === 't.me' ? url.href : null;
        } catch (error) {
            return null;
        }
    }

    /** Время ISO 8601 в миллисекунды. Без пояса это UTC, как пишет сервер; лишние цифры долей секунды отбрасываются. */
    _contestTime(value) {
        const match = typeof value === 'string' && value.trim().match(/^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d(?::\d\d)?)(\.\d+)?(Z|[+-]\d\d:?\d\d)?$/i);
        if (!match) return null;
        const fraction = match[3] ? match[3].slice(0, 4) : '';
        const zone = !match[4] || /z/i.test(match[4]) ? 'Z' : match[4].replace(/^([+-]\d\d)(\d\d)$/, '$1:$2');
        const time = Date.parse(`${match[1]}T${match[2]}${fraction}${zone}`);
        return Number.isFinite(time) ? time : null;
    }

    /**
     * Всё, что рисует экран, из последнего ответа и текущего времени. phase: loading, error, none, active, counting, finished. Дата итогов прошла,
     * а сервер ещё не ответил новым состоянием: экран уже подводит итоги, отсчёт не уходит в минус. bumps: сравнить свои цифры с показанными,
     * чтобы новый билет и рост шкалы были видны движением.
     */
    _contestModel({ bumps = false } = {}) {
        const state = this._contest;
        const data = state.data;
        if (!data) return { phase: state.failure ? 'error' : 'loading', failure: state.failure, units: '' };

        const left = data.endsAt === null ? null : Math.max(0, data.endsAt - (Date.now() + state.offset));
        const phase = data.status === 'active' && left === 0 ? 'counting' : data.status;
        const { me, price } = data;
        const toNext = Math.min(price, Math.max(0, me.toNext ?? price - (me.turnover % price)));
        const progress = (price - toNext) / price;
        const shown = bumps ? state.shown : null;
        let bump = null;
        const won = phase === 'finished' && me.tickets > 0 && (me.prize ?? 0) > 0;
        // Билеты за оборот отдельно от бонусных: шкала начинается с нуля, только когда билет набран игрой
        const base = me.tickets - me.bonus;
        if (shown) {
            const more = me.tickets > shown.tickets;
            const earned = base > (shown.base ?? shown.tickets);
            // paid: игрок впервые видит свой выплаченный приз, даже если выплата прошла, пока он был на другой вкладке. bonus: друг принёс билет между опросами
            bump = {
                tickets: more,
                bonus: me.bonus > (shown.bonus ?? 0),
                from: earned ? 0 : Math.abs(shown.progress - progress) > 0.001 ? shown.progress : null,
                paid: won && shown.phase !== 'finished',
            };
        }
        return {
            phase,
            data,
            me,
            left,
            toNext,
            progress,
            bump,
            mine: { tickets: me.tickets, bonus: me.bonus, base, progress, phase },
            units: phase === 'active' && left !== null ? (left >= 86400000 ? 'dhm' : 'hms') : '',
            share: data.totalTickets > 0 ? me.tickets / data.totalTickets : 0,
            prize: phase === 'finished' ? (me.prize ?? 0) : me.estimate,
        };
    }

    /** Части экрана строками: по ним _paintContest видит, что поменялось. */
    _contestParts(model) {
        const hero = this._contestHeroHtml(model);
        if (model.phase === 'error') return { hero, body: this._contestErrorHtml(model) };
        const clock = this._contestClockHtml(model);
        const me = this._contestMeHtml(model);
        const invite = this._contestInviteHtml(model);
        const how = this._contestHowHtml(model);
        const board = this._contestBoardHtml(model);
        return { hero, clock, me, invite, how, board, body: clock + me + invite + how + board };
    }

    /**
     * Рисует последний ответ. Сменилось состояние конкурса: тело собирается заново и, если до этого стоял каркас, проявляется. Иначе заменяются
     * только части с другой разметкой: одинаковый ответ опроса ничего не трогает. Скрытый экран рисуется тихо, а свои новые
     * билеты игрок увидит движением, когда вернётся на вкладку, например из игры.
     */
    _paintContest() {
        const view = this._views.get('contest');
        if (!view) return;
        const state = this._contest;
        const visible = view === this._shownView;
        const model = this._contestModel({ bumps: visible });
        const parts = this._contestParts(model);
        // Часть может появиться и без смены состояния, например приглашение, когда пришла ссылка: тогда она встаёт после ближайшей предыдущей
        const order = ['clock', 'me', 'invite', 'how', 'board'];
        const swap = (key) => {
            if (parts[key] === state.parts[key]) return null;
            const old = view.querySelector(`[data-part="${key}"]`);
            const template = document.createElement('template');
            template.innerHTML = (parts[key] || '').trim();
            const fresh = template.content.firstElementChild;
            if (old) {
                old.replaceWith(template.content);
            } else if (fresh && order.includes(key)) {
                const body = view.querySelector('.contest-body');
                const before = order.slice(0, order.indexOf(key)).reverse().map(name => body.querySelector(`:scope > [data-part="${name}"]`)).find(Boolean);
                if (before) before.after(template.content);
                else body.prepend(template.content);
            }
            return fresh;
        };

        // Утка появляется с первым показом вкладки: экран собирается заранее скрытым, и прыжок при появлении прошёл бы невидимым.
        // Потом она живёт вместе с экраном и радуется снова, когда билетов стало больше и когда игрок впервые видит свой выплаченный приз
        const art = view.querySelector('.contest-art');
        if (visible && art && !art.firstElementChild) {
            art.innerHTML = `<span class="contest-duck">${'<span class="contest-duck-spark"></span>'.repeat(3)}</span>`;
            this._watchContestDuck(art.firstElementChild);
        } else if (visible && (model.bump?.tickets || model.bump?.paid)) {
            const duck = art?.firstElementChild;
            duck?.classList.remove('is-cheer');
            void duck?.offsetWidth;
            duck?.classList.add('is-cheer');
        }

        view.dataset.state = model.phase;
        view.toggleAttribute('aria-busy', model.phase === 'loading');
        if (model.phase !== state.phase) {
            const body = view.querySelector('.contest-body');
            body.innerHTML = parts.body;
            const fresh = [swap('hero'), ...body.children];
            if (visible && ['loading', 'error'].includes(state.phase)) fresh.forEach(element => element?.classList.add('is-fresh'));
        } else {
            ['hero', ...order].forEach(swap);
        }
        // Выплата прошла на глазах у игрока: приз уже на балансе, кошелёк в шапке узнаёт об этом сразу, а не при следующем входе
        if (model.phase === 'finished' && ['active', 'counting'].includes(state.phase) && model.me?.tickets) this._refreshWallet();
        Object.assign(state, { phase: model.phase, parts, units: model.units });
        if (visible && model.mine) state.shown = model.mine;

        if (this.currentRoute === 'contest') {
            const month = this._contestMonth();
            if (this.el.gameHeaderNote.textContent !== month) this.el.gameHeaderNote.textContent = month;
        }
        this._scheduleContestTick();
    }

    /** Мини-приложение открыто в клиенте Telegram, который сам открывает свои ссылки (с версии 6.1): иначе openTelegramLink увёл бы саму страницу на t.me. */
    _inTelegram() {
        return this.tg.platform !== 'unknown' && typeof this.tg.isVersionAtLeast === 'function' && this.tg.isVersionAtLeast('6.1');
    }

    /**
     * «Поделиться»: в Telegram его собственный выбор чата, ссылка и строка о конкурсе уже в сообщении (t.me/share/url через openTelegramLink).
     * Вне Telegram системное меню «Поделиться» браузера, а где его нет, ссылка просто копируется.
     */
    _shareContestLink() {
        const data = this._contest.data;
        const link = data?.me.inviteLink;
        if (!link) return;
        const pool = data.pool ? ` на ${this.formatAmount(data.pool)} ${this.currencySymbol('stars')}` : '';
        const text = `Конкурс${pool} в ${PRODUCT_NAME}: фонд делят между всеми по билетам. Заходи по моей ссылке`;
        if (this._inTelegram()) {
            try {
                this.tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`);
                return;
            } catch (error) {
                // Клиент не принял ссылку: дальше как в браузере
            }
        }
        if (typeof navigator.share === 'function') {
            navigator.share({ text, url: link }).catch(() => {});
            return;
        }
        this._copyContestLink();
    }

    /** «Скопировать»: ссылка в буфер обмена, кнопка две секунды говорит «Скопировано». Буфер недоступен: ссылка выделяется на месте, её можно скопировать самому. */
    async _copyContestLink() {
        const view = this._views.get('contest');
        const link = this._contest.data?.me.inviteLink;
        if (!view || !link) return;
        const copied = await this._copyText(link);
        if (!copied) {
            const url = view.querySelector('.contest-invite-url');
            if (url) window.getSelection()?.selectAllChildren(url);
            this.showNotification('Не удалось скопировать. Ссылка выделена, скопируйте её вручную', 'info');
            return;
        }
        if (this._supportsHaptics()) this.tg.HapticFeedback.notificationOccurred('success');
        const button = view.querySelector('.contest-copy');
        if (!button) return;
        clearTimeout(this._contestCopied);
        button.classList.add('is-done');
        button.querySelector('.contest-copy-text').textContent = 'Скопировано';
        this._contestCopied = setTimeout(() => {
            button.classList.remove('is-done');
            const label = button.querySelector('.contest-copy-text');
            if (label) label.textContent = 'Скопировать';
        }, CONTEST.COPIED_MS);
    }

    /** Текст в буфер обмена: Clipboard API, а в WebView без него старый способ через невидимое поле. */
    async _copyText(text) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch (error) {
            // Нет доступа к буферу: пробуем по-старому
        }
        const field = document.createElement('textarea');
        field.value = text;
        field.setAttribute('readonly', '');
        field.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;user-select:text;-webkit-user-select:text';
        document.body.appendChild(field);
        field.select();
        let done = false;
        try {
            done = document.execCommand('copy');
        } catch (error) {
            done = false;
        }
        field.remove();
        return done;
    }

    /** Балансы заново тем же входом, что при открытии: отдельного запроса баланса у API нет. Итоги закрытых игр, если они пришли вместе с ними, показываются, как при входе. */
    async _refreshWallet() {
        const result = await this.verifyAuth();
        if (result?.success) this.showClosedGames(result.closed_games, result.user?.balances);
    }

    /** Следующий шаг отсчёта ровно в момент, когда меняется показанная цифра: раз в минуту, в последние сутки раз в секунду. */
    _scheduleContestTick() {
        const state = this._contest;
        clearTimeout(state.tickTimer);
        state.tickTimer = 0;
        const view = this._views.get('contest');
        if (!view || view !== this._shownView || state.phase !== 'active' || document.hidden) return;
        const { left } = this._contestModel();
        if (!left) return;
        const step = left >= 86400000 ? 60000 : 1000;
        state.tickTimer = setTimeout(() => this._tickContest(), (left % step || step) + 20);
    }

    /** Шаг отсчёта: пишутся только цифры. Сменились единицы или наступила дата итогов: экран перерисовывается, а сервер спрашивается сразу. */
    _tickContest() {
        const state = this._contest;
        state.tickTimer = 0;
        const view = this._views.get('contest');
        if (!view || view !== this._shownView || document.hidden) return;
        const model = this._contestModel();
        const cells = view.querySelector('.contest-cells[role="timer"]');
        if (model.phase !== state.phase || model.units !== state.units || !cells) {
            if (model.phase !== state.phase) this._fetchContest();
            this._paintContest();
            return;
        }
        const time = this._contestCells(model.left);
        cells.querySelectorAll('.contest-cell-value').forEach((cell, index) => {
            if (cell.textContent !== time.items[index][0]) cell.textContent = time.items[index][0];
        });
        cells.setAttribute('aria-label', time.label);
        this._scheduleContestTick();
    }

    /** Остаток до итогов тремя ячейками: дни, часы и минуты, в последние сутки часы, минуты и секунды. Цифры вниз, как у любого отсчёта. */
    _contestCells(left) {
        const pad = value => String(value).padStart(2, '0');
        const say = (value, forms) => `${value} ${this._plural(value, forms)}`;
        const DAY = ['день', 'дня', 'дней'];
        const HOUR = ['час', 'часа', 'часов'];
        const MINUTE = ['минута', 'минуты', 'минут'];
        if (left >= 86400000) {
            const minutes = Math.floor(left / 60000);
            const [days, hours, mins] = [Math.floor(minutes / 1440), Math.floor(minutes / 60) % 24, minutes % 60];
            return {
                items: [[pad(days), 'дн'], [pad(hours), 'ч'], [pad(mins), 'мин']],
                label: `До итогов ${say(days, DAY)} ${say(hours, HOUR)} ${say(mins, MINUTE)}`,
            };
        }
        const seconds = Math.floor(left / 1000);
        const [hours, mins, secs] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
        return {
            items: [[pad(hours), 'ч'], [pad(mins), 'мин'], [pad(secs), 'с']],
            label: `До итогов ${say(hours, HOUR)} ${say(mins, MINUTE)} ${say(secs, ['секунда', 'секунды', 'секунд'])}`,
        };
    }

    /**
     * Шапка экрана рядом с уткой: фонд крупно, как баланс в финтех-приложении, под ним в две-три строки, что он общий. Фонд это не приз первому
     * месту и не каждому, а одна сумма на всех, её делят поровну на все билеты: пока конкурс идёт, здесь же живое число, сколько сейчас на билет.
     * За что дают билет, сказано у шкалы в «Мои билеты» и в «Как это работает»
     */
    _contestHeroHtml(model) {
        const { phase, data } = model;
        if (!data) {
            return `
                <div class="contest-hero" data-part="hero">
                    <div class="contest-label">Призовой фонд</div>
                    <div class="contest-fund is-ghost"><span class="skeleton-bar is-fund"></span></div>
                    <p class="contest-note is-ghost"><span class="skeleton-bar is-line"></span><span class="skeleton-bar is-line"></span><span class="skeleton-bar is-line is-short"></span></p>
                </div>
            `;
        }
        const pool = data.pool === null ? '' : this.formatAmount(data.pool);
        // До старта фонда ещё нет: на его месте состояние конкурса тем же крупным шрифтом, двумя строками на узком экране
        const fund = pool ? `${pool}${this.currencyGlyph('stars')}` : 'Скоро старт';
        const total = data.totalTickets;
        const each = this._contestEachHtml(data);
        const note = {
            none: 'Фонд будет общий: его разделят поровну на все билеты участников',
            active: each
                ? `Общий на всех: его делят поровну на <b>${this.formatAmount(total)}</b> ${this._plural(total, ['билет', 'билета', 'билетов'])}, сейчас ${each} на каждый`
                : 'Общий на всех: его делят поровну на все билеты участников',
            counting: each
                ? `Билеты больше не начисляются. Фонд разделят поровну, ${each} на билет`
                : 'Билеты больше не начисляются. Ни у кого нет билета, фонд не разыграют',
            finished: total > 0
                ? `Фонд разделён между ${this.formatAmount(data.participants)} ${this._plural(data.participants, ['участником', 'участниками', 'участниками'])} по числу билетов`
                : 'Ни у кого не было билета, фонд не разыгран',
        }[phase];
        return `
            <div class="contest-hero" data-part="hero">
                <div class="contest-label">${pool ? 'Призовой фонд' : 'Следующий конкурс'}</div>
                <div class="contest-fund${pool.length > 7 ? ' is-long' : ''}${pool ? '' : ' is-soon'}">${fund}</div>
                <p class="contest-note">${note}</p>
            </div>
        `;
    }

    /** Отсчёт до итогов, а вне его состояние конкурса: ещё не начался, подводим итоги, итоги подведены. */
    _contestClockHtml(model) {
        const { phase, data } = model;
        if (phase === 'loading') {
            return `
                <section class="contest-clock" data-part="clock">
                    <div class="contest-clock-head"><span class="contest-clock-title">До итогов</span><span class="skeleton-bar is-date"></span></div>
                    <div class="contest-cells">${'<span class="contest-cell is-ghost"><span class="skeleton-bar"></span></span>'.repeat(3)}</div>
                </section>
            `;
        }
        const date = data.endsAt === null || phase === 'none' ? '' : `<time class="contest-clock-date" datetime="${new Date(data.endsAt).toISOString()}">${this._contestDate(data.endsAt, phase === 'active')}</time>`;
        if (phase === 'active' && model.left !== null) {
            const time = this._contestCells(model.left);
            const cells = time.items.map(([value, unit]) => `<span class="contest-cell"><span class="contest-cell-value">${value}</span><span class="contest-cell-unit">${unit}</span></span>`);
            return `
                <section class="contest-clock" data-part="clock">
                    <div class="contest-clock-head"><span class="contest-clock-title">До итогов</span>${date}</div>
                    <div class="contest-cells" role="timer" aria-label="${time.label}">${cells.join('')}</div>
                </section>
            `;
        }
        // До старта на месте отсчёта те же три колодца без цифр: видно, что здесь будет, и карточка не меняет форму со стартом
        if (phase === 'none') {
            const cells = ['дн', 'ч', 'мин'].map(unit => `<span class="contest-cell"><span class="contest-cell-value">––</span><span class="contest-cell-unit">${unit}</span></span>`);
            return `
                <section class="contest-clock is-idle" data-part="clock">
                    <div class="contest-clock-head"><span class="contest-clock-title">До итогов</span><span class="contest-clock-date">отсчёт со стартом</span></div>
                    <div class="contest-cells" aria-hidden="true">${cells.join('')}</div>
                </section>
            `;
        }
        if (phase === 'active') {
            return `
                <section class="contest-clock is-status" data-part="clock">
                    <div class="contest-clock-head"><span class="contest-clock-title"><span class="contest-dot is-live"></span>Конкурс идёт</span></div>
                    <p class="contest-clock-text">Дата итогов ещё не назначена</p>
                </section>
            `;
        }

        // После отсчёта путь конкурса тремя шагами, как статус перевода в банке: старт и итоги с датами, выплата ждёт или прошла
        const paid = phase === 'finished';
        const nobody = paid && data.totalTickets === 0;
        const day = time => (time === null ? '' : this._contestDate(time));
        const stages = [
            ['Старт', day(data.startsAt), 'is-done'],
            ['Итоги', day(data.endsAt), 'is-done'],
            paid ? ['Выплата', nobody ? 'не было' : 'зачислено', nobody ? 'is-off' : 'is-paid'] : ['Выплата', 'ожидается', 'is-now'],
        ];
        // Выплата прошла: «зачислено» уже сказано шагом, строка под ним только повторила бы его
        const [title, text, tone] = paid
            ? ['Итоги подведены', nobody ? 'Билетов не было, выплат нет' : '', nobody ? 'is-off' : 'is-done']
            : ['Подводим итоги', 'Призы придут на баланс после выплаты', 'is-wait'];
        return `
            <section class="contest-clock is-status" data-part="clock">
                <div class="contest-clock-head"><span class="contest-clock-title"><span class="contest-dot ${tone}"></span>${title}</span></div>
                <ol class="contest-route${paid && !nobody ? ' is-paid' : ''}">
                    ${stages.map(([name, when, stage]) => `<li class="contest-stage ${stage}"><span class="contest-stage-name">${name}</span><span class="contest-stage-when">${when}</span></li>`).join('')}
                </ol>
                ${text ? `<p class="contest-clock-text">${text}</p>` : ''}
            </section>
        `;
    }

    /** Мои билеты и приз, шкала до следующего билета и кнопка к играм. До старта конкурса считать нечего: карточки нет, под отсчётом сразу «Как это работает». */
    _contestMeHtml(model) {
        const { phase } = model;
        if (phase === 'none') return '';
        // more: лишняя строка сразу под числом, сейчас это билеты за друзей. Ряды сетки заданы в styles.css, подпись с местом тогда спускается на ряд ниже
        const stat = (label, figure, sub, extra = '', more = '') => `
            <div class="contest-stat ${extra}">
                <div class="contest-stat-label">${label}</div>
                <div class="contest-stat-figure">${figure}</div>
                ${more}
                <div class="contest-stat-sub">${sub}</div>
            </div>
        `;
        if (phase === 'loading') {
            const ghost = name => `<span class="skeleton-bar ${name}"></span>`;
            return `
                <section class="contest-me is-ghost" data-part="me">
                    <div class="contest-stats">
                        ${stat('Мои билеты', ghost('is-tickets'), ghost('is-sub'))}
                        ${stat('Приз сейчас', ghost('is-prize'), ghost('is-sub'), 'is-end')}
                    </div>
                    <div class="contest-progress">
                        <div class="contest-progress-next">${ghost('is-next')}</div>
                        <div class="contest-track"></div>
                        <div class="contest-progress-foot">${ghost('is-sub')}${ghost('is-short')}</div>
                    </div>
                    <div class="btn-main skeleton-btn contest-play-ghost"></div>
                </section>
            `;
        }

        const { data, me, bump } = model;
        const none = '<span class="contest-none">–</span>';
        const tickets = `<span class="contest-stat-value${bump?.tickets ? ' is-up' : ''}${me.tickets ? '' : ' is-zero'}">${this.formatAmount(me.tickets)}</span>${this.ticketGlyph()}`;
        let place = phase === 'active' ? 'пока без места' : 'без билетов';
        if (me.tickets && me.place) place = `${this.formatAmount(me.place)}-е место${data.participants >= me.place && me.place < 1000 ? ` из ${this.formatAmount(data.participants)}` : ''}`;
        // Число билетов суммарное, строка под ним говорит, сколько из них за друзей. Бонусных нет: строки нет совсем
        const friends = me.bonus ? `<div class="contest-stat-sub contest-stat-bonus${bump?.bonus ? ' is-up' : ''}">из них <b>${this.formatAmount(me.bonus)}</b> за друзей</div>` : '';

        // Выплата прошла и мне есть приз: это главное событие конкурса, карточка становится чеком зачисления: сумма крупно, место и доля под ней, билеты и оборот в колодце
        if (phase === 'finished' && me.tickets > 0 && model.prize > 0) {
            return `
                <section class="contest-me is-won" data-part="me">
                    <div class="contest-won-head"><span class="contest-won-mark"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8.4l2.6 2.6L12 5.4"/></svg></span>Приз зачислен на баланс</div>
                    <div class="contest-won-sum${bump?.paid ? ' is-up' : ''}">${this._contestMoneyHtml(model.prize, '+')}</div>
                    <div class="contest-won-sub">${place} · ${this._contestShare(model.share)} фонда</div>
                    <div class="contest-progress is-closed">
                        <div class="contest-progress-foot"><span>Мои билеты</span><span class="contest-progress-total">${this.formatAmount(me.tickets)}${this.ticketGlyph()}</span></div>
                        ${me.bonus ? `<div class="contest-progress-foot"><span>Из них за друзей</span><span class="contest-progress-total">${this.formatAmount(me.bonus)}${this.ticketGlyph()}</span></div>` : ''}
                        <div class="contest-progress-foot"><span>Поставлено за конкурс</span><span class="contest-progress-total">${this.formatAmount(me.turnover)}</span></div>
                    </div>
                </section>
            `;
        }

        let prize = none;
        let prizeNote = '';
        // Число напротив билетов: приз по нынешним билетам, а без них столько, сколько сейчас дал бы первый, см. _contestGain
        let shownPrize = null;
        if (phase === 'finished') {
            prizeNote = 'в этот раз без приза';
        } else if (me.tickets > 0) {
            // Пока конкурс идёт, приз это доля на сейчас: другие ещё набирают билеты, и она меняется. «≈» говорит это и не обещает суммы
            shownPrize = model.prize;
            prize = `${phase === 'active' ? '<span class="contest-approx">≈</span>' : ''}${this._contestMoneyHtml(shownPrize)}`;
            prizeNote = `${this._contestShare(model.share)} фонда`;
        } else {
            prizeNote = phase === 'active' ? 'с первым билетом' : 'без билетов';
            shownPrize = this._contestGain(model, 1);
            if (shownPrize) prize = `<span class="contest-approx">≈</span>${this._contestMoneyHtml(shownPrize)}`;
        }
        const prizeLabel = { active: 'Приз сейчас', counting: 'Приз к выплате', finished: 'Мой приз' }[phase];

        let progress = `
            <div class="contest-progress is-closed">
                <div class="contest-progress-foot"><span>Поставлено за конкурс</span><span class="contest-progress-total">${this.formatAmount(me.turnover)}</span></div>
            </div>
        `;
        if (phase === 'active') {
            let next = me.tickets < 999 ? `${me.tickets + 1}-го билета` : 'нового билета';
            if (!me.tickets) next = 'первого билета';
            // Сколько сейчас добавит следующий билет. У первого это число уже стоит напротив билетов, дважды не пишется
            const gain = me.tickets ? this._contestGain(model, 1) : null;
            const gainLine = gain
                ? `<div class="contest-progress-gain">${me.tickets < 999 ? `${me.tickets + 1}-й билет` : 'Новый билет'} сейчас добавит к призу ${this._contestGainHtml(gain)}</div>`
                : '';
            const moving = bump && bump.from !== null ? ` is-moving" style="--progress: ${model.progress.toFixed(3)}; --from: ${bump.from.toFixed(3)}` : `" style="--progress: ${model.progress.toFixed(3)}`;
            progress = `
                <div class="contest-progress">
                    <div class="contest-progress-next">Ещё <span class="contest-progress-sum">${this.formatAmount(model.toNext)}</span> до ${next}</div>
                    <div class="contest-track"><span class="contest-fill${moving}"></span></div>
                    <div class="contest-progress-foot">
                        <span>Поставлено ${this.formatAmount(me.turnover)}</span>
                        <span>билет за каждые ${this.formatAmount(data.price)}</span>
                    </div>
                    ${gainLine}
                </div>
            `;
        }

        // Пятизначные билеты рядом с шестизначным призом на узком экране ступенью мельче, см. .contest-stats.is-tight
        const digits = this.formatAmount(me.tickets).length + (shownPrize ? this.formatFixed(shownPrize).length + (phase === 'active' ? 2 : 0) : 1);
        return `
            <section class="contest-me" data-part="me">
                <div class="contest-stats${digits >= 15 ? ' is-tight' : ''}">
                    ${stat('Мои билеты', tickets, place, 'is-tickets', friends)}
                    ${stat(prizeLabel, prize, prizeNote, 'is-end')}
                </div>
                ${progress}
                ${phase === 'active' ? '<button type="button" class="btn-main contest-play"><span class="btn-text">К играм</span></button>' : ''}
            </section>
        `;
    }

    /**
     * Приглашения, пока конкурс идёт. Сверху главное: что получишь (билет за друга и сколько он сейчас добавит к призу) и как: друг открывает
     * игры по ссылке и набирает первый билет. Потом сама ссылка с подписью, «Скопировать» и «Отправить в Telegram», потом сколько друзей
     * уже пришло, и мелко условия. До старта звать некуда, после итогов бонус уже не придёт: тогда билеты за друзей видны в карточке
     * «Мои билеты». Слово «реферал» игроку не показывается.
     */
    _contestInviteHtml(model) {
        const { phase, me, bump } = model;
        if (phase !== 'active' || !me?.inviteLink) return '';
        // Друг набрал первый билет: билетов становится на два больше, его и мой бонусный
        const gain = this._contestGain(model, 2);
        const worth = gain ? `<p class="contest-invite-worth">Сейчас такой билет добавит к вашему призу ${this._contestGainHtml(gain)}</p>` : '';
        const stats = me.invited ? `
            <dl class="contest-invite-stats">
                <div class="contest-invite-stat"><dt>Пришли по ссылке</dt><dd>${this.formatAmount(me.invited)}</dd></div>
                <div class="contest-invite-stat"><dt>Билетов за друзей</dt><dd class="${bump?.bonus ? 'is-up' : ''}${me.bonus ? '' : ' is-zero'}">${this.formatAmount(me.bonus)}${this.ticketGlyph()}</dd></div>
            </dl>
        ` : '';
        return `
            <section class="contest-invite" data-part="invite">
                <div class="contest-invite-head">
                    <span class="contest-invite-mark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M2 21a8 8 0 0 1 13.292-6"/><circle cx="10" cy="8" r="5"/><path d="M19 16v6M22 19h-6"/></svg></span>
                    <div class="contest-invite-text">
                        <h2 class="contest-invite-title">Билет за друга</h2>
                        <p class="contest-invite-note">Отправьте другу свою ссылку: по ней он откроет игры. Когда друг наберёт свой первый билет, вы тоже получите билет</p>
                        ${worth}
                    </div>
                </div>
                <div class="contest-invite-label" id="contest-invite-label">Ваша ссылка</div>
                <div class="contest-invite-link" role="group" aria-labelledby="contest-invite-label">
                    <span class="contest-invite-url">${this._escapeHtml(me.inviteLink.replace(/^https:\/\//, ''))}</span>
                    <button type="button" class="contest-copy" aria-label="Скопировать ссылку">
                        <svg class="contest-copy-icon" viewBox="0 0 24 24" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
                        <svg class="contest-copy-done" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
                        <span class="contest-copy-text" aria-live="polite">Скопировать</span>
                    </button>
                </div>
                <button type="button" class="btn-secondary contest-share"><svg class="contest-share-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M14.54 21.69a.5.5 0 0 0 .93-.03l6.5-19a.5.5 0 0 0-.63-.63l-19 6.5a.5.5 0 0 0-.03.93l7.93 3.18a2 2 0 0 1 1.11 1.11zM21.85 2.15 10.91 13.09"/></svg>Отправить в Telegram</button>
                ${stats}
                <p class="contest-invite-terms">Подойдёт друг, у которого ещё нет билетов в этом конкурсе. Билеты за друзей идут в место и приз, как свои</p>
            </section>
        `;
    }

    /** Топ 10 и моя строка под ним, если я вне десятки. Полоса в строке это билеты относительно лидера: видно, как делится фонд. */
    _contestBoardHtml(model) {
        const { phase, data, me } = model;
        if (phase === 'none') return '';
        const head = meta => `
            <div class="section-header">
                <h2 class="section-title">Топ 10</h2>
                ${meta ? `<span class="section-meta">${meta}</span>` : ''}
            </div>
        `;
        if (phase === 'loading') {
            return `
                <section class="contest-board" data-part="board">
                    ${head('')}
                    <div class="contest-top"><ol class="contest-rows contest-ghosts" aria-hidden="true">${this._contestGhostRows(4)}</ol></div>
                </section>
            `;
        }

        const meta = data.participants ? `${this.formatAmount(data.participants)} ${this._plural(data.participants, ['участник', 'участника', 'участников'])}` : '';
        if (!data.top.length) {
            const [title, text] = phase === 'active'
                ? ['Пока ни одного билета', `Первые ${this._contestStakeHtml(data.price)} ставок в играх этого приложения дадут первый билет`]
                : ['Билетов не было', 'В этом конкурсе никто не набрал билет'];
            return `
                <section class="contest-board" data-part="board">
                    ${head(meta)}
                    <div class="contest-top is-empty">
                        <div class="contest-empty">
                            <div class="contest-empty-title">${title}</div>
                            <div class="contest-empty-text">${text}</div>
                        </div>
                        <ol class="contest-rows contest-ghosts" aria-hidden="true">${this._contestGhostRows(2)}</ol>
                    </div>
                </section>
            `;
        }

        const leader = Math.max(1, ...data.top.map(row => row.tickets));
        const outside = me.tickets > 0 && me.place && !data.top.some(row => row.isMe);
        const mine = outside ? `
            <li class="contest-rows-gap" aria-hidden="true"><span></span><span></span><span></span></li>
            ${this._contestRowHtml({ place: me.place, name: this.userData?.label || 'Вы', tickets: me.tickets, prize: model.prize, isMe: true }, leader)}
        ` : '';
        // Топ не список победителей: приз у каждого с билетом, место само его не даёт. Участников больше, чем строк: это сказано под списком
        const more = data.participants > data.top.length + (outside ? 1 : 0);
        const foot = {
            active: 'Приз будет у всех с билетами, не&nbsp;только у десятки',
            counting: 'Приз получат все с билетами, не&nbsp;только десятка',
            finished: 'Приз получили все с билетами, не&nbsp;только десятка',
        }[phase];
        return `
            <section class="contest-board" data-part="board">
                ${head(meta)}
                <div class="contest-top">
                    <ol class="contest-rows">${data.top.map(row => this._contestRowHtml(row, leader)).join('')}${mine}</ol>
                    ${more && foot ? `<p class="contest-top-note">${foot}</p>` : ''}
                </div>
            </section>
        `;
    }

    _contestRowHtml(row, leader) {
        const place = this.formatAmount(row.place);
        const share = Math.min(1, row.tickets / leader);
        return `
            <li class="contest-row${row.isMe ? ' is-me' : ''}${row.place <= 3 ? ' is-podium' : ''}">
                <span class="contest-place${place.length > 3 ? ' is-long' : ''}">${place}</span>
                <span class="contest-name"><span class="contest-name-text">${this._escapeHtml(row.name) || 'Игрок'}</span>${row.isMe ? '<span class="contest-you">вы</span>' : ''}</span>
                <span class="contest-row-prize">${this._contestMoneyHtml(row.prize)}</span>
                <span class="contest-bar"><span class="contest-bar-fill" style="--share: ${share.toFixed(3)}"></span></span>
                <span class="contest-row-tickets">${this.formatAmount(row.tickets)}${this.ticketGlyph()}</span>
            </li>
        `;
    }

    /** Строки-заготовки той же сетки и высоты, что настоящие. */
    _contestGhostRows(count) {
        return `
            <li class="contest-row is-ghost">
                <span class="contest-place"></span>
                <span class="skeleton-bar is-name"></span>
                <span class="skeleton-bar is-prize"></span>
                <span class="contest-bar"></span>
                <span class="skeleton-bar is-tickets"></span>
            </li>
        `.repeat(count);
    }

    /**
     * Сумма ставок для правил, со знаком звезды. Сам оборот игрока показывается без знака. Целиком в одну строку: знак не остаётся
     * один на новой. После него ставить слово, а не знак препинания: запятая после знака переносится на новую строку
     */
    _contestStakeHtml(amount) {
        return `<span class="contest-stake">${this.formatAmount(amount)}${this.currencyGlyph('stars')}</span>`;
    }

    /**
     * Как устроен конкурс, четыре шага на таких же клавишах, как места в топе: за что билет (сумма ставок, с примером), где играть, что билет даёт и когда приз. До старта прямо под отсчётом,
     * пока конкурс идёт, между приглашением и топом: главное уже сказано на первом экране, здесь подробности. После итогов блока нет:
     * приз и топ уже на экране. В зачёт ставки только в играх мини-приложения, см. правила на доске
     */
    _contestHowHtml(model) {
        const { phase, data } = model;
        if (phase !== 'none' && phase !== 'active') return '';
        // Пример считается от цены билета: пять равных ставок дают ровно один билет. После знака валюты идёт слово, см. _contestStakeHtml
        const example = `Например, 5 ставок по ${this.formatAmount(data.price / 5)}${this.currencyGlyph('stars')} дают 1 билет`;
        const steps = [
            [`${this._contestStakeHtml(data.price)} ставок = 1 билет`, `Считается сумма ставок в сыгранных партиях: выиграли вы или проиграли, не&nbsp;важно. ${example}`],
            ['Только игры этого приложения', 'Игры в чате не&nbsp;считаются'],
            ['Фонд общий', 'Его делят поровну на все билеты. Место в топе само приза не даёт'],
            phase === 'active'
                ? ['Приз сейчас примерный', 'Меняется, пока другие набирают билеты. После итогов придёт на баланс звёздами']
                : ['Приз после итогов', 'Придёт на баланс звёздами. До итогов он меняется: билеты набирают все'],
        ];
        return `
            <section class="contest-how" data-part="how">
                <div class="section-header"><h2 class="section-title">Как это работает</h2></div>
                <div class="contest-top">
                    <ol class="contest-steps">
                        ${steps.map(([title, text], index) => `
                            <li class="contest-step">
                                <span class="contest-place">${index + 1}</span>
                                <span class="contest-step-title">${title}</span>
                                <span class="contest-step-text">${text}</span>
                            </li>
                        `).join('')}
                    </ol>
                </div>
            </section>
        `;
    }

    _contestErrorHtml(model) {
        const { status, detail } = model.failure || {};
        let text = 'Проверьте связь и повторите';
        if (status === 401) text = 'Откройте игры из бота заново';
        else if (/[а-яё]/i.test(detail || '')) text = this._escapeHtml(detail);
        return `
            <div class="state-block contest-error" role="alert">
                <div class="state-card">
                    <div class="state-title">Не удалось загрузить конкурс</div>
                    <div class="state-text">${text}</div>
                    <button type="button" class="btn-secondary contest-retry">Повторить</button>
                </div>
            </div>
        `;
    }

    /** Сумма конкурса: копейки всегда и тише, как в ленте выигрышей: цифры в столбце стоят ровно. Вниз, как все деньги в приложении. */
    _contestMoneyHtml(value, sign = '') {
        const [whole, cents] = Math.abs(value) < 1e7 ? this.formatFixed(value).split(',') : [this.formatCompact(value)];
        return `${sign}${whole}${cents ? `<span class="contest-cents">,${cents}</span>` : ''}${this.currencyGlyph('stars')}`;
    }

    /**
     * Сколько фонда приходится на один билет: фонд поровну на все билеты, вниз до копейки. Считается здесь из prize_pool и total_tickets,
     * сервер его не отдаёт. Всегда со знаком «≈»: число округлено и пока конкурс идёт, падает с каждым чужим билетом. Билетов нет: пусто
     */
    _contestEachHtml(data) {
        if (!(data.pool > 0) || !data.totalTickets) return '';
        const each = data.pool / data.totalTickets;
        return `<b>${each < 0.01 ? '&lt;&nbsp;0,01' : `≈&nbsp;${this.formatAmount(each)}`}${this.currencyGlyph('stars')}</b>`;
    }

    /**
     * Сколько звёзд на сейчас добавит к моему призу один новый мой билет. added: сколько билетов при этом прибавится всего: 1, когда билет
     * набираю я, 2, когда друг набрал свой первый и мне пришёл бонусный. Фонд делится поровну на все билеты, поэтому новый билет
     * чуть уменьшает цену каждого, и моих тоже: считается приз после минус приз сейчас, из prize_pool и total_tickets. Это оценка на миг
     * ответа: чужие билеты её уменьшают. Вне идущего конкурса и без фонда пусто
     */
    _contestGain(model, added) {
        const { phase, data, me } = model;
        if (phase !== 'active' || !(data?.pool > 0)) return null;
        const total = Math.max(data.totalTickets, me.tickets);
        const now = total > 0 ? (data.pool * me.tickets) / total : 0;
        const gain = (data.pool * (me.tickets + 1)) / (total + added) - now;
        return gain > 0 ? gain : null;
    }

    /** Оценка со знаком «≈» и звездой, вниз до копейки, целиком в одну строку. Совсем маленькая не выдаёт себя за ноль. */
    _contestGainHtml(gain) {
        return `<b class="contest-gain">${gain < 0.01 ? '&lt;&nbsp;0,01' : `≈&nbsp;${this.formatAmount(gain)}`}${this.currencyGlyph('stars')}</b>`;
    }

    /** Доля фонда в процентах, вниз: до 10 % два знака, дальше один, совсем маленькая не выдаёт себя за ноль. */
    _contestShare(share) {
        const percent = share * 100;
        if (!(percent > 0)) return '0\u00a0%';
        if (percent < 0.01) return '&lt;\u00a00,01\u00a0%';
        const shift = percent < 10 ? 100 : 10;
        return `${String(Math.floor(percent * shift + 1e-6) / shift).replace('.', ',')}\u00a0%`;
    }

    /** Дата конкурса по Москве: «30 ноября», со временем «30 ноября, 00:00 МСК». Отсчёт при этом идёт по часам сервера, см. _contestModel. */
    _contestDate(time, withTime = false) {
        const date = new Date(time + CONTEST_MSK_MS);
        return withTime ? `${CONTEST_DAY.format(date)}, ${CONTEST_TIME.format(date)} МСК` : CONTEST_DAY.format(date);
    }

    /** Месяц итогов для шапки, «Конкурс ноября». Конкурса нет или данные ещё не пришли: пусто. */
    _contestMonth() {
        const data = this._contest.data;
        if (!data || data.status === 'none' || data.endsAt === null) return '';
        return CONTEST_DAY.formatToParts(new Date(data.endsAt + CONTEST_MSK_MS)).find(part => part.type === 'month')?.value || '';
    }

    /** Форма слова при числе: [один, два, пять], «1 участник», «3 участника», «11 участников». */
    _plural(count, [one, few, many]) {
        const tens = Math.abs(count) % 100;
        const unit = tens % 10;
        if (tens > 10 && tens < 20) return many;
        if (unit === 1) return one;
        return unit > 1 && unit < 5 ? few : many;
    }

    // ===================================
    //  UI Updates
    // ===================================

    _setupTabBar() {
        this.el.tabBar.querySelectorAll('.tab-item').forEach(tab => {
            tab.addEventListener('click', () => {
                const route = tab.dataset.route;
                if (route && route !== this.currentRoute) {
                    this._hapticSelection();
                    this.navigate(route);
                }
            });
        });
    }

    _updateTabBar(route) {
        // В игре капсула уезжает за нижний край и держит выбор: вернётся с тем же, что уходила
        const isGame = !TAB_ROUTES.includes(route);
        this.el.tabBar.classList.remove('hidden');
        this.el.tabBar.classList.toggle('is-away', isGame);
        if (isGame) return;

        // Обновляем активный таб: подложка выбора одна и едет к нему сама
        const capsule = this.el.tabCapsule;
        this.el.tabBar.querySelectorAll('.tab-item').forEach((tab, index) => {
            const active = tab.dataset.route === route;
            tab.classList.toggle('active', active);
            if (active) {
                tab.setAttribute('aria-current', 'page');
                if ((capsule.style.getPropertyValue('--tab-index') || '0') !== String(index)) {
                    // Смена имени запускает растяжение плашки заново, без пересчёта раскладки
                    const selection = capsule.querySelector('.tab-selection');
                    selection.dataset.glide = selection.dataset.glide === 'a' ? 'b' : 'a';
                }
                capsule.style.setProperty('--tab-index', index);
            } else {
                tab.removeAttribute('aria-current');
            }
        });

        this._loadGlass();
    }

    /** Замер на настоящем телефоне только по разрешению сервера: обычным игрокам файл не нужен. */
    _loadPerfProbe() {
        this._loadJS(versioned('/static/assets/perf-probe.js'))
            .then(() => window.IrisPerfProbe?.start(this))
            .catch(() => {});
    }

    /**
     * Материал капсулы грузится после первого экрана и только когда капсула на экране. На
     * слабом устройстве он не нужен. Не загрузился: остаётся размытие из styles.css.
     */
    _loadGlass() {
        if (this._glassRequested || this.perfLow) return;
        this._glassRequested = true;
        this._whenIdle(() => {
            this._loadJS(versioned('/static/assets/glass.js'))
                .then(() => window.IrisGlass?.attach(this.el.tabCapsule))
                .catch(() => {});
        });
    }

    _updateHeader(route, motion = null) {
        const isGame = !TAB_ROUTES.includes(route);
        const game = GAMES_CONFIG.find(item => item.id === route);

        // Вторая часть заголовка приглушена, как год в «October 2026» у эталона. У конкурса это месяц итогов: «Конкурс ноября»
        let [title, note] = PRODUCT_NAME.split(' ');
        if (route === 'games') [title, note] = ['Все игры', GAMES_CONFIG.length];
        else if (route === 'contest') [title, note] = ['Конкурс', this._contestMonth()];
        else if (game) [title, note] = [game.name, ''];

        // Игрок подписан только @username: имена из Telegram сервер намеренно отбрасывает
        // и они не показываются нигде, см. games/common/players.py. Без username в шапке
        // одно название продукта. До ответа сервера берём тот же username из initData.
        const username = this.userData ? this.userData.username : this.tg.initDataUnsafe?.user?.username;
        const sub = route === 'home' && username ? `@${username}` : '';

        const showParts = motion && this._viewMotion ? this._swapHeaderParts(motion) : null;

        this.el.gameHeader.classList.toggle('has-back', isGame);
        // Экран уже на месте: волосок шапки по его прокрутке. Она уже известна, замер пересчитал бы раскладку в момент нажатия
        this.el.gameHeader.classList.toggle('is-scrolled', !isGame && (this._viewScroll.get(route) || 0) > 0);
        this.el.gameHeader.dataset.screen = isGame ? 'game' : route;
        this.el.gameBackBtn.classList.toggle('hidden', !isGame);
        this.el.gameHeaderTitle.textContent = title;
        this.el.gameHeaderNote.textContent = note;
        this.el.gameHeaderSub.textContent = sub;
        this.el.gameHeaderSub.classList.toggle('hidden', !sub);

        showParts?.();

        this.updateBalanceDisplay();
    }

    /**
     * Левая часть шапки сменяется без пустого кадра: копия шапки в прежнем состоянии
     * гаснет поверх неё, заголовок приходит со стороны движения, «назад» проявляется на месте.
     * Кошелёк стоит на месте, в копии он скрыт. Возвращает, что сделать после смены.
     */
    _swapHeaderParts(motion) {
        const header = this.el.gameHeader;
        const back = this.el.gameBackBtn;
        const hadBack = !back.classList.contains('hidden');
        const ghost = header.cloneNode(true);
        ghost.removeAttribute('id');
        ghost.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'));
        // Кошелёк в копии скрыт и нужен только шириной: без знаков валют не строятся их деревья <use>
        ghost.querySelectorAll('.game-header-balance .cur svg').forEach(element => element.remove());
        ghost.setAttribute('aria-hidden', 'true');
        ghost.classList.add('header-ghost');
        ghost.dataset.motion = motion;

        return () => {
            header.after(ghost);
            header.dataset.motion = motion;
            const parts = [this.el.gameHeaderTitle.closest('.game-header-titles')];
            if (!hadBack && !back.classList.contains('hidden')) parts.push(back);
            parts.forEach(part => part.classList.add('header-entering'));
            this._viewMotion.headerGhost = ghost;
            this._viewMotion.headerParts = parts;
        };
    }

    // ===================================
    //  Валюты и балансы
    // ===================================

    /** Баланс в выбранной валюте: по нему игры проверяют ставку и считают МАКС. */
    get userBalance() {
        return this.balanceOf(this.currency);
    }

    balanceOf(currency) {
        return this.balances[currency] ?? 0;
    }

    /** Правила валюты: знак, название, лимиты и быстрые суммы. */
    currencyInfo(currency = this.currency) {
        return this.currencies[currency] || DEFAULT_CURRENCIES[currency] || DEFAULT_CURRENCIES[CURRENCY_ORDER[0]];
    }

    currencySymbol(currency = this.currency) {
        return this.currencyInfo(currency).symbol;
    }

    /**
     * Знак валюты для вставки в разметку: звезда из спрайта в index.html,
     * размер от font-size рядом. Незнакомая валюта рисуется знаком первой из CURRENCY_ORDER.
     */
    currencyGlyph(currency = this.currency, extraClass = '') {
        const code = CURRENCY_ORDER.includes(currency) ? currency : CURRENCY_ORDER[0];
        return `<span class="cur cur-${code} ${extraClass}" aria-hidden="true"><svg viewBox="0 0 24 24"><use href="#mark-${code}"></use></svg></span>`;
    }

    /** Знак билета конкурса из того же спрайта: размер и посадка как у знаков валют, цвет свой. */
    ticketGlyph(extraClass = '') {
        return `<span class="cur cur-ticket ${extraClass}" aria-hidden="true"><svg viewBox="0 0 24 24"><use href="#mark-ticket"></use></svg></span>`;
    }

    /** Переключатель валюты ставки для формы игры. Валюта одна: выбирать нечего, строка заголовка держит его высоту сама, см. .form-head. */
    renderCurrencySwitch() {
        if (CURRENCY_ORDER.length < 2) return '';
        const options = CURRENCY_ORDER.map(code => {
            const info = this.currencyInfo(code);
            const active = code === this.currency;
            return `
                <button type="button" class="currency-option ${code} ${active ? 'active' : ''}"
                        data-currency-choice="${code}" role="radio" aria-checked="${active}">
                    ${this.currencyGlyph(code)}
                    <span class="currency-option-name">${this._escapeHtml(info.title)}</span>
                </button>
            `;
        }).join('');
        return `<div class="currency-switch" role="radiogroup" aria-label="Валюта ставки">${options}</div>`;
    }

    /** Ряд суммы ставки: ½, дисплей, 2×. id строятся от имени игры: mines-bet-amount, mines-btn-half. Оживляет его createAmountField. */
    renderAmountRow(game) {
        return `
            <div class="amount-row" id="${game}-amount-row">
                <button type="button" class="stepper" id="${game}-btn-half" aria-label="Половина ставки"><span>½</span></button>
                <label class="amount-field">
                    <span class="amount-line">
                        <span class="amount-sizer">
                            <span class="amount-mirror" aria-hidden="true"></span>
                            <input type="text" id="${game}-bet-amount" class="amount-input" aria-label="Сумма ставки" aria-describedby="${game}-bet-hint"
                                   inputmode="decimal" enterkeyhint="done" autocomplete="off" autocorrect="off" spellcheck="false" size="1" value="10" placeholder="0">
                        </span>
                        <span class="amount-cur" id="${game}-input-currency"></span>
                    </span>
                    <span class="amount-hint" id="${game}-bet-hint" role="status"></span>
                </label>
                <button type="button" class="stepper" id="${game}-btn-double" aria-label="Удвоить ставку"><span>2×</span></button>
            </div>
        `;
    }

    createAmountField(row, onChange) {
        return new AmountField(this, row, onChange);
    }

    /**
     * Меняет валюту ставок. Пока идёт игра с сессией, валюта закреплена
     * за ней: выигрыш придёт в той же валюте, что и ставка.
     */
    setCurrency(currency) {
        if (!this.currencies[currency] || currency === this.currency) return;
        if (this.lockedCurrency && this.lockedCurrency !== currency) {
            this.showNotification('Валюту можно сменить после окончания игры', 'info');
            return;
        }

        this.currency = currency;
        try {
            localStorage.setItem(CURRENCY_STORAGE_KEY, currency);
        } catch (error) {
            // Хранилище недоступно: выбор проживёт до закрытия приложения
        }
        this._hapticSelection();

        this._syncCurrencyControls();
        this.updateBalanceDisplay();
        if (this.currentGame && typeof this.currentGame.onCurrencyChange === 'function') {
            this.currentGame.onCurrencyChange(currency);
        }
    }

    /** Закрепляет валюту за идущей игрой и переключается на неё. */
    lockCurrency(currency) {
        this.lockedCurrency = null;
        this.setCurrency(currency);
        this.lockedCurrency = this.currencies[currency] ? currency : null;
        this._syncCurrencyControls();
    }

    unlockCurrency() {
        if (!this.lockedCurrency) return;
        this.lockedCurrency = null;
        this._syncCurrencyControls();
    }

    updateBalance(newBalance, currency = this.currency) {
        if (typeof newBalance !== 'number' || !Number.isFinite(newBalance)) return;
        if (!(currency in this.balances)) return;
        this.balances[currency] = newBalance;
        this._balanceStamp += 1;
        this.updateBalanceDisplay();
    }

    setBalances(balances) {
        CURRENCY_ORDER.forEach(code => {
            const value = Number(balances?.[code]);
            if (Number.isFinite(value)) this.balances[code] = value;
        });
        this._balanceStamp += 1;
        this._balancesReady = true;
        this.el.gameWallet.classList.add('is-ready');
        this.updateBalanceDisplay();
    }

    updateBalanceDisplay() {
        if (!this._balancesReady) return;
        CURRENCY_ORDER.forEach(code => {
            const headerAmount = this.el.gameBalances[code];
            if (!headerAmount) return;

            // В шапке мало места: выбранная валюта полностью, другие, если они есть, без копеек, вниз, а при
            // большой сумме короткой записью: рядом плюс пополнения и название игры. Полная сумма остаётся
            // в подписи для экранного диктора
            const value = this.balances[code];
            const active = code === this.currency;
            const limit = active ? 1e7 : 1e5;
            const shown = Math.abs(value) >= limit ? this.formatCompact(value) : this.formatAmount(active ? value : Math.floor(value + 1e-6));
            if (headerAmount.textContent !== shown) headerAmount.textContent = shown;
            headerAmount.parentElement?.setAttribute('aria-label', `${this.currencyInfo(code).title}: ${this.formatAmount(value)}`);
        });
    }

    /** Отмечает выбранную валюту во всех переключателях на экране. */
    _syncCurrencyControls() {
        const locked = Boolean(this.lockedCurrency);
        document.documentElement.dataset.currency = this.currency;
        document.querySelectorAll('[data-currency-choice]').forEach(control => {
            const active = control.dataset.currencyChoice === this.currency;
            control.classList.toggle('active', active);
            control.classList.toggle('locked', locked && !active);
            control.setAttribute('aria-checked', active ? 'true' : 'false');
        });
        document.querySelectorAll('.currency-switch:not(.deposit-switch)').forEach(control => {
            control.classList.toggle('is-locked', locked);
        });
        this._syncDepositButton();
    }

    _loadSavedCurrency() {
        try {
            const saved = localStorage.getItem(CURRENCY_STORAGE_KEY);
            if (CURRENCY_ORDER.includes(saved)) return saved;
        } catch (error) {
            // Хранилище недоступно: начинаем с первой валюты
        }
        return CURRENCY_ORDER[0];
    }

    /**
     * Сумма для показа, как в боте: целые без копеек, дробные с двумя знаками,
     * тысячи через пробел, десятичная запятая. Копейки отбрасываются вниз:
     * игроку никогда не показывается больше, чем у него есть.
     */
    formatAmount(value) {
        return this._formatMoney(value, false);
    }

    /** Сумма всегда с копейками: для счётчиков, чтобы цифры не прыгали. */
    formatFixed(value) {
        return this._formatMoney(value, true);
    }

    /**
     * Множитель: 1,64×. Округляется вниз, как деньги, чтобы не обещать больше
     * выплаты: при выплате 14,25 со ставки 10 это 1,42×, а не 1,43×. Запас от
     * погрешности дробных чисел тот же, что у сумм. suffix: '' даёт одно число,
     * когда знак × стоит отдельным элементом.
     */
    formatMultiplier(value, suffix = '×') {
        return this._formatMoney(value, true) + suffix;
    }

    /** Короткая сумма для тесного места: 12,3 тыс, 1,23 млн. Тоже вниз: никогда не больше, чем есть. */
    formatCompact(value) {
        const number = Number(value) || 0;
        const abs = Math.abs(number);
        const sign = number < 0 ? '-' : '';
        const tier = [[1e9, 'млрд'], [1e6, 'млн'], [1e3, 'тыс']].find(([size]) => abs >= size);
        if (!tier) return this.formatAmount(number);
        const scaled = abs / tier[0];
        const digits = scaled < 100 ? 2 : 0;
        const shift = 10 ** digits;
        const floored = Math.floor(scaled * shift + 1e-6) / shift;
        const text = String(floored).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
        return `${sign}${text} ${tier[1]}`;
    }

    _formatMoney(value, fixed) {
        const number = Number(value) || 0;
        const sign = number < 0 ? '-' : '';
        // Запас в миллионную долю не даёт 0.29 * 100 = 28.999... стать 0,28
        const cents = Math.floor(Math.abs(number) * 100 + 1e-6);
        const whole = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
        const fraction = String(cents % 100).padStart(2, '0');
        if (!fixed && fraction === '00') return sign + whole;
        return `${sign}${whole},${fraction}`;
    }

    // ===================================
    //  Пополнение
    // ===================================

    /**
     * Правила окна пополнения из ответа входа, см. webapp/backend/deposit.py: по валюте минимум, максимум (null, если его нет)
     * и быстрые суммы, всё целыми. Быстрые суммы вне пределов отбрасываются. Без правил окна нет, и плюса у кошелька тоже.
     */
    _readDepositRules(raw) {
        const currencies = {};
        CURRENCY_ORDER.forEach(code => {
            const item = raw?.currencies?.[code];
            if (!item || typeof item !== 'object') return;
            const min = Math.max(1, Math.ceil(Number(item.min) || 1));
            const top = item.max === null || item.max === undefined ? NaN : Math.floor(Number(item.max));
            const max = Number.isFinite(top) && top >= min ? top : null;
            const presets = (Array.isArray(item.presets) ? item.presets : []).map(Number)
                .filter(value => Number.isInteger(value) && value >= min && (max === null || value <= max)).slice(0, 4);
            currencies[code] = { min, max, presets };
        });
        return Object.keys(currencies).length ? { currencies } : null;
    }

    /** Плюс у кошелька: есть, если сервер прислал правила. Пока идёт партия, притих: окно оплаты закрыло бы игру, нажатие объясняет почему. */
    _syncDepositButton() {
        const button = this.el.depositBtn;
        if (!button) return;
        const busy = this._depositBlocked();
        button.classList.toggle('hidden', Boolean(this._balancesReady) && !this.depositRules);
        button.classList.toggle('is-locked', busy);
        button.setAttribute('aria-disabled', busy ? 'true' : 'false');
        // Партия началась при открытом окне, например восстановилась незаконченная: окно уходит вместе с кнопкой оплаты
        if (busy) this.closeDeposit();
    }

    _depositBlocked() {
        return Boolean(this.lockedCurrency) || this._roundLive;
    }

    /** Краш сообщает, есть ли у игрока ставка в раунде. Валюта ей не закрепляется, но пока открыто окно оплаты, ракета улетит без него. */
    setRoundLive(live) {
        if (this._roundLive === Boolean(live)) return;
        this._roundLive = Boolean(live);
        this._syncDepositButton();
    }

    /**
     * Окно пополнения: валюта ставок, в ней прежняя сумма или первая быстрая. Шапка с кошельком остаётся над затемнением, но не нажимается:
     * в ней видно, как приходят звёзды. Номер последнего зачисления берётся сразу, пока игрок выбирает сумму: всё, что после него, новое.
     */
    openDeposit() {
        const state = this._deposit;
        const rules = this.depositRules;
        if (!rules || !this._balancesReady) return;
        if (state.layer && !state.layer.classList.contains('hidden') && !state.layer.classList.contains('is-closing')) return;
        if (this._depositBlocked()) {
            this.showNotification('Пополнить баланс можно после окончания игры', 'info');
            return;
        }
        this._hapticSelection();
        if (!state.layer) this._buildDeposit();
        clearTimeout(state.closeTimer);

        state.done = null;
        state.returnFocus = document.activeElement;
        this._clearDepositSent();
        this._setDepositCurrency(rules.currencies[this.currency] ? this.currency : Object.keys(rules.currencies)[0]);
        this._paintDepositDone();
        state.layer.classList.remove('hidden', 'is-closing');
        document.getElementById('app').classList.add('has-deposit');
        this._depositInert(true);
        state.els.sheet.focus({ preventScroll: true });
        if (!state.pending) {
            state.after = null;
            this._fetchDeposit();
        }
    }

    /**
     * instant: без ухода, когда меняется экран. Ожидание зачисления идёт дальше: придёт, и об этом скажет уведомление.
     * Счёт, который ещё делает сервер, после закрытия уже не откроется.
     */
    closeDeposit(instant = false) {
        const state = this._deposit;
        const layer = state.layer;
        if (!layer || layer.classList.contains('hidden') || layer.classList.contains('is-closing')) return;
        if (document.activeElement === state.field.input) state.field.input.blur();
        state.invoiceToken += 1;
        state.invoice = null;
        this._depositInert(false);
        this._clearDepositSent();
        const done = () => {
            layer.classList.add('hidden');
            layer.classList.remove('is-closing');
            document.getElementById('app').classList.remove('has-deposit');
        };
        if (instant || this._isCalm()) {
            done();
        } else {
            // Столько длится уход окна в styles.css
            layer.classList.add('is-closing');
            state.closeTimer = setTimeout(done, DEPOSIT.OUT_MS);
        }
        if (state.returnFocus?.isConnected) state.returnFocus.focus({ preventScroll: true });
        state.returnFocus = null;
        state.done = null;
    }

    /** Под окном ничего не нажимается и не получает фокус, шапка тоже: в ней виден только баланс. */
    _depositInert(on) {
        [this.el.viewContainer, this.el.gameHeader, this.el.tabBar].forEach(element => {
            element.inert = on;
        });
    }

    _buildDeposit() {
        const state = this._deposit;
        const layer = document.createElement('div');
        layer.className = 'deposit-layer hidden';
        layer.innerHTML = `
            <div class="deposit-scrim" data-deposit-close></div>
            <div class="deposit-sheet" role="dialog" aria-modal="true" aria-labelledby="deposit-title" tabindex="-1">
                <div class="deposit-head">
                    <h2 class="deposit-title" id="deposit-title">Пополнение</h2>
                    <button type="button" class="deposit-close" data-deposit-close aria-label="Закрыть">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
                    </button>
                </div>
                <div class="amount-row deposit-amount deposit-part">
                    <label class="amount-field">
                        <span class="amount-line">
                            <span class="amount-sizer">
                                <span class="amount-mirror" aria-hidden="true"></span>
                                <input type="text" class="amount-input" aria-label="Сумма пополнения" aria-describedby="deposit-amount-hint"
                                       inputmode="numeric" enterkeyhint="done" autocomplete="off" autocorrect="off" spellcheck="false" size="1" placeholder="0">
                            </span>
                            <span class="amount-cur"></span>
                        </span>
                        <span class="amount-hint" id="deposit-amount-hint" role="status"></span>
                    </label>
                </div>
                <div class="chips deposit-presets deposit-part" role="group" aria-label="Быстрые суммы"></div>
                <div class="deposit-done hidden" role="status"></div>
                <button type="button" class="btn-main deposit-go"><span class="btn-text"></span></button>
                <p class="deposit-note is-empty" aria-live="polite"><span class="deposit-note-line"><span class="deposit-note-dot" aria-hidden="true"></span><span class="deposit-note-text"></span></span></p>
            </div>
        `;
        document.getElementById('app').appendChild(layer);
        const pick = selector => layer.querySelector(selector);
        state.layer = layer;
        state.els = {
            sheet: pick('.deposit-sheet'),
            row: pick('.deposit-amount'),
            cur: pick('.deposit-amount .amount-cur'),
            presets: pick('.deposit-presets'),
            done: pick('.deposit-done'),
            go: pick('.deposit-go'),
            goText: pick('.deposit-go .btn-text'),
            note: pick('.deposit-note'),
            noteText: pick('.deposit-note-text'),
        };
        state.field = new AmountField(this, state.els.row, () => this._syncDeposit(), { whole: true });

        layer.addEventListener('click', (event) => {
            if (event.target.closest('[data-deposit-close]')) {
                this.closeDeposit();
                return;
            }
            const chip = event.target.closest('.deposit-preset');
            if (chip) {
                this._hapticSelection();
                state.field.set(Number(chip.dataset.amount));
                this._syncDeposit();
            } else if (event.target.closest('.deposit-go')) {
                this._goDeposit();
            }
        });
        layer.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') this.closeDeposit();
        });
    }

    /** Валюта окна: свои быстрые суммы, свой знак и своя сумма. Открыл окно снова: в поле прежнее число. */
    _setDepositCurrency(code) {
        const state = this._deposit;
        const rule = this.depositRules?.currencies[code];
        if (!rule) return;
        if (state.currency && !state.field.isEmpty()) state.amounts[state.currency] = state.field.value();
        state.currency = code;

        const { sheet, cur, presets } = state.els;
        sheet.dataset.currency = code;
        cur.innerHTML = this.currencyGlyph(code, 'input-glyph');
        presets.innerHTML = rule.presets.map(amount => `<button type="button" class="chip deposit-preset" data-amount="${amount}">${this.formatAmount(amount)}</button>`).join('');
        presets.classList.toggle('hidden', rule.presets.length === 0);
        state.field.set(state.amounts[code] ?? rule.presets[0] ?? rule.min);
        this._syncDeposit();
    }

    /** Сумма из поля: целое число или NaN, если поле пустое. */
    _depositValue() {
        const value = this._deposit.field.value();
        return Number.isFinite(value) ? Math.floor(value) : NaN;
    }

    /** Что не так с суммой: разметка подсказки или пусто. Счёт вне пределов сервер не выставит. */
    _depositProblem(value, code) {
        const rule = this.depositRules?.currencies[code];
        if (!rule) return '';
        if (!Number.isFinite(value) || value < rule.min) return `Минимум ${this.formatAmount(rule.min)} ${this.currencyGlyph(code)}`;
        if (rule.max !== null && value > rule.max) return `Максимум ${this.formatAmount(rule.max)} ${this.currencyGlyph(code)}`;
        return '';
    }

    /**
     * Окно по сумме: подсказка, выбранная быстрая сумма и главная кнопка. Сумма вне пределов: кнопка выключена. Пока сервер
     * делает счёт и пока открыто окно оплаты, кнопка занята и говорит, что идёт. Пока она говорит «Оплачено», её подпись
     * не трогается: вернёт её _clearDepositSent.
     */
    _syncDeposit() {
        const state = this._deposit;
        const code = state.currency;
        const rule = this.depositRules?.currencies[code];
        if (!rule || !state.field) return;
        const { presets, go, goText } = state.els;
        const value = this._depositValue();
        const problem = this._depositProblem(value, code);
        const ok = !problem;

        // Пустое поле не ошибка, игрок ещё печатает
        state.field.setHint(state.field.isEmpty() ? '' : problem);
        presets.querySelectorAll('.deposit-preset').forEach(chip => {
            chip.classList.toggle('active', ok && Number(chip.dataset.amount) === value);
        });

        if (state.done) return;
        const busy = Boolean(state.invoice);
        go.disabled = !ok || busy;
        go.classList.toggle('is-busy', busy);
        if (state.sentTimer) return;
        if (busy) {
            goText.textContent = state.invoice === 'open' ? 'Ждём оплату' : 'Открываем оплату';
        } else {
            goText.innerHTML = ok ? `Оплатить ${this.formatAmount(value)} ${this.currencyGlyph(code)}` : 'Оплатить';
        }
    }

    /**
     * Главная кнопка окна: счёт у сервера, затем окно оплаты Telegram поверх приложения. Звёзды списывает Telegram, а зачисляет бот,
     * когда получит платёж: после оплаты окно ждёт зачисления, см. _invoiceClosed. Вне Telegram оплатить нечем, кнопка только объясняет.
     */
    async _goDeposit() {
        const state = this._deposit;
        if (state.done) {
            this.closeDeposit();
            return;
        }
        // Счёт уже в пути или открыт, или на кнопке ещё отклик прошлой оплаты: двойное касание не выставляет второй счёт
        if (state.invoice || state.sentTimer) return;
        const value = this._depositValue();
        if (this._depositProblem(value, state.currency)) return;
        if (document.activeElement === state.field.input) state.field.input.blur();
        if (!this._canOpenInvoice()) {
            this.showNotification(this.tg.platform === 'unknown' ? 'Оплатить звёздами можно только в Telegram' : 'Обновите Telegram, чтобы оплатить звёздами', 'info');
            return;
        }

        const token = ++state.invoiceToken;
        state.invoice = 'creating';
        this._syncDeposit();
        const { link, failure } = await this._createInvoice(value);
        // Окно закрыли, пока сервер делал счёт: оплата без него была бы сюрпризом, а отказ уже не нужен
        if (token !== state.invoiceToken) return;
        if (!link) {
            state.invoice = null;
            this._syncDeposit();
            this.showNotification(failure, 'error');
            return;
        }
        this._openInvoice(link, token);
    }

    /** Окно оплаты есть у клиента Telegram с версии 6.1. В браузере и в старом клиенте его нет. */
    _canOpenInvoice() {
        return this._inTelegram() && typeof this.tg.openInvoice === 'function';
    }

    /**
     * Счёт на сумму, POST /api/deposit/invoice: { link } или { failure } с объяснением для игрока. Отказ сервера приходит
     * кодом 400 с текстом в detail, его и показываем; что не по-русски, служебное, вместо него общие слова.
     */
    async _createInvoice(amount) {
        const abort = new AbortController();
        const timer = setTimeout(() => abort.abort(), DEPOSIT.INVOICE_MS);
        try {
            const response = await fetch(`${API_URL}${DEPOSIT.INVOICE_API}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `TelegramWebApp ${this.tg.initData}` },
                body: JSON.stringify({ amount }),
                signal: abort.signal,
            });
            const data = await response.json().catch(() => null);
            if (response.ok && data?.success && typeof data.link === 'string' && data.link) return { link: data.link };
            if (typeof data?.detail === 'string' && /[а-яё]/i.test(data.detail)) return { failure: data.detail };
            if (response.status === 401) return { failure: 'Откройте игры из бота заново' };
            return { failure: 'Не удалось открыть оплату, повторите' };
        } catch (error) {
            return { failure: 'Не удалось открыть оплату. Проверьте связь и повторите' };
        } finally {
            clearTimeout(timer);
        }
    }

    /** Окно оплаты Telegram, его итог придёт в _invoiceClosed. Клиент не принял ссылку: объяснение, и форма снова доступна. */
    _openInvoice(link, token) {
        const state = this._deposit;
        state.invoice = 'open';
        this._syncDeposit();
        try {
            this.tg.openInvoice(link, (status) => this._invoiceClosed(status, token));
        } catch (error) {
            state.invoice = null;
            this._syncDeposit();
            this.showNotification('Не удалось открыть оплату. Обновите Telegram и повторите', 'error');
        }
    }

    /**
     * Окно оплаты закрылось. paid: Telegram списал звёзды, бот зачислит их, когда получит платёж: окно ждёт этого. pending: платёж
     * ещё идёт, окно тоже ждёт. failed: не прошла, cancelled: игрок закрыл окно сам, форма как была. Окно пополнения могли
     * закрыть, пока шла оплата: зачисление всё равно ждём, о нём скажет уведомление.
     */
    _invoiceClosed(status, token) {
        const state = this._deposit;
        if (token === state.invoiceToken) state.invoice = null;
        const open = state.layer && !state.layer.classList.contains('hidden') && !state.layer.classList.contains('is-closing');
        if (status === 'paid' || status === 'pending') {
            this._expectDeposit(status);
            if (open && status === 'paid') this._ackDeposit('Оплачено');
        } else if (status === 'failed') {
            this.showNotification('Оплата не прошла, попробуйте ещё раз', 'error');
        }
        this._syncDeposit();
    }

    /**
     * Отклик на оплату: вибрация, галочка и слово на кнопке на SENT_MS, строка под ней о том, что звёзды уже идут.
     * Строка проявляется заново на каждую оплату, в покое ничего не движется.
     */
    _ackDeposit(text) {
        const state = this._deposit;
        const { go, goText, note } = state.els;
        if (this._supportsHaptics()) this.tg.HapticFeedback.impactOccurred('medium');
        clearTimeout(state.sentTimer);
        go.classList.add('is-sent');
        goText.innerHTML = `<svg class="deposit-check" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5"/></svg>${text}`;
        state.sentTimer = setTimeout(() => this._clearDepositSent(), DEPOSIT.SENT_MS);

        note.classList.remove('is-fresh');
        void note.offsetWidth;
        note.classList.add('is-fresh');
        clearTimeout(state.freshTimer);
        state.freshTimer = setTimeout(() => note.classList.remove('is-fresh'), DEPOSIT.NOTE_IN_MS);
    }

    /** Кнопка снова со своей подписью: срок отклика вышел, окно закрывают или открывают заново, пришёл итог. */
    _clearDepositSent() {
        const state = this._deposit;
        clearTimeout(state.sentTimer);
        state.sentTimer = 0;
        if (!state.els) return;
        state.els.go.classList.remove('is-sent');
        if (!state.done) this._syncDeposit();
    }

    /**
     * Оплата прошла или ещё идёт: с этого мига ждём зачисления, см. DEPOSIT. prompt: что сказать под кнопкой, paid или pending.
     * Игрок сворачивал приложение и вернулся: спрашиваем сразу, а не со следующим шагом.
     */
    _expectDeposit(prompt = null) {
        const state = this._deposit;
        state.pending = Date.now();
        state.wakeAt = state.pending;
        state.prompt = prompt;
        if (!state.onVisible) {
            state.onVisible = () => {
                if (document.hidden || !state.pending) return;
                state.wakeAt = Date.now();
                this._paintDepositNote();
                this._pollDeposit(0);
            };
            document.addEventListener('visibilitychange', state.onVisible);
        }
        this._paintDepositNote();
        this._pollDeposit(DEPOSIT.FAST_MS);
    }

    _pollDeposit(delay) {
        const state = this._deposit;
        clearTimeout(state.pollTimer);
        state.pollTimer = setTimeout(() => this._tickDeposit(), delay);
    }

    async _tickDeposit() {
        const state = this._deposit;
        state.pollTimer = 0;
        if (!state.pending) return;
        if (Date.now() - state.pending > DEPOSIT.WAIT_MS) {
            this._stopDeposit();
            return;
        }
        // В фоне не спрашиваем: вернётся, и вопрос уйдёт сразу
        if (document.hidden) return;
        await this._fetchDeposit();
        if (!state.pending) return;
        this._paintDepositNote();
        this._pollDeposit(Date.now() - state.wakeAt < DEPOSIT.FAST_FOR_MS ? DEPOSIT.FAST_MS : DEPOSIT.SLOW_MS);
    }

    _stopDeposit() {
        const state = this._deposit;
        state.pending = 0;
        state.prompt = null;
        clearTimeout(state.pollTimer);
        state.pollTimer = 0;
        this._paintDepositNote();
    }

    /**
     * Новые зачисления и балансы, GET /api/deposit. Первый запрос только запоминает номер последнего зачисления, дальше спрашивается
     * то, что после него: так выигрыш в игре не выдаёт себя за пополнение. Пока шёл запрос, игра могла записать
     * свой баланс: тогда балансы из ответа уже старше и не применяются. В пути один запрос.
     */
    _fetchDeposit() {
        const state = this._deposit;
        if (state.request) return state.request;
        const stamp = this._balanceStamp;
        const after = state.after;
        const abort = new AbortController();
        const timer = setTimeout(() => abort.abort(), CONTEST.TIMEOUT_MS);
        state.request = fetch(`${API_URL}/api/deposit${after === null ? '' : `?after=${after}`}`, {
            headers: { 'Authorization': `TelegramWebApp ${this.tg.initData}` },
            signal: abort.signal,
        }).then(response => (response.ok ? response.json() : null)).then((data) => {
            if (!data?.success) return;
            const last = Number(data.last_id);
            if (Number.isInteger(last) && last >= 0) state.after = Math.max(after ?? 0, last);
            if (data.balances && stamp === this._balanceStamp) this.setBalances(data.balances);
            if (after !== null && Array.isArray(data.deposits) && data.deposits.length) this._depositArrived(data.deposits);
        }).catch(() => {
            // Сеть или сервер не ответили: спросим со следующим шагом
        }).finally(() => {
            clearTimeout(timer);
            state.request = null;
        });
        return state.request;
    }

    /**
     * Звёзды зачислены: сумма в шапке на миг вспыхивает цветом валюты, отклик успеха. Окно открыто: в нём итог и «Готово».
     * Закрыто: уведомление. Балансы из того же ответа уже в шапке, а если их обогнала игра, свежие спрашиваются ещё раз.
     */
    _depositArrived(deposits) {
        const state = this._deposit;
        const sums = {};
        deposits.forEach(item => {
            const amount = Number(item?.amount);
            if (CURRENCY_ORDER.includes(item?.currency) && Number.isFinite(amount) && amount > 0) sums[item.currency] = (sums[item.currency] || 0) + amount;
        });
        const parts = CURRENCY_ORDER.filter(code => sums[code]).map(code => ({ code, amount: sums[code] }));
        if (!parts.length) return;

        this._stopDeposit();
        if (this._supportsHaptics()) this.tg.HapticFeedback.notificationOccurred('success');
        parts.forEach(part => this._bumpWallet(part.code));
        const open = state.layer && !state.layer.classList.contains('hidden') && !state.layer.classList.contains('is-closing');
        if (open) {
            state.done = parts;
            this._paintDepositDone();
        } else {
            const sums = parts.map(part => `+${this.formatAmount(part.amount)} ${this.currencySymbol(part.code)}`).join(' и ');
            this.showNotification(`Зачислено ${sums}`, 'success', 5000);
        }
    }

    /** Итог в окне: форма уходит, на её месте галочка и сумма, главная кнопка закрывает окно. Без итога форма на месте. */
    _paintDepositDone() {
        const state = this._deposit;
        const { sheet, done, go, goText } = state.els;
        const parts = state.done;
        sheet.dataset.state = parts ? 'done' : 'form';
        done.classList.toggle('hidden', !parts);
        this._paintDepositNote();
        if (parts) this._clearDepositSent();
        if (!parts) {
            done.innerHTML = '';
            this._syncDeposit();
            return;
        }
        sheet.dataset.currency = parts[0].code;
        done.innerHTML = `
            <span class="deposit-done-mark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg></span>
            <span class="deposit-done-title">Зачислено</span>
            ${parts.map(part => `<span class="deposit-done-sum">+${this.formatAmount(part.amount)}${this.currencyGlyph(part.code)}</span>`).join('')}
        `;
        goText.textContent = 'Готово';
        go.disabled = false;
    }

    /**
     * Строка под главной кнопкой только про оплату: как она прошла и что окно ждёт зачисления. Долго ничего нет: так и сказано,
     * без обещаний: paid значит, что Telegram списал звёзды, а не что бот их уже зачислил.
     * В покое строки нет (is-empty): она свёрнута и гаснет с прежним текстом, а не пустеет раньше времени.
     */
    _paintDepositNote() {
        const state = this._deposit;
        if (!state.els) return;
        const { note, noteText } = state.els;
        const waiting = Boolean(state.pending);
        const long = waiting && Date.now() - state.wakeAt >= DEPOSIT.FAST_FOR_MS;
        const prompt = waiting && !long ? state.prompt : null;
        let text = '';
        if (long) text = 'Пока не зачислено. Если оплата прошла, баланс обновится сам';
        // Два предложения на двух строках: что случилось и что дальше, перенос не рвёт ни одно из них
        else if (prompt === 'paid') text = 'Оплата прошла, зачисляем звёзды.\nБаланс обновится сам';
        else if (prompt === 'pending') text = 'Платёж обрабатывается.\nБаланс обновится сам, когда он пройдёт';
        else if (waiting) text = 'Ждём зачисление, баланс обновится сам';
        note.classList.toggle('is-prompt', Boolean(prompt));
        note.classList.toggle('is-waiting', waiting && !long && !prompt);
        note.classList.toggle('is-empty', !text);
        note.classList.toggle('hidden', Boolean(state.done));
        if (text && noteText.textContent !== text) noteText.textContent = text;
    }

    /** Сегмент валюты в шапке на миг вспыхивает её цветом. Без движения сумма просто меняется. */
    _bumpWallet(code) {
        const segment = this.el.gameBalances[code]?.closest('.balance-seg');
        if (!segment || this._isCalm()) return;
        segment.classList.remove('is-topped');
        void segment.offsetWidth;
        segment.classList.add('is-topped');
        const timers = this._deposit.bumpTimers;
        clearTimeout(timers[code]);
        timers[code] = setTimeout(() => segment.classList.remove('is-topped'), DEPOSIT.BUMP_MS);
    }

    // ===================================
    //  Вибрация
    // ===================================

    /** Отклик Telegram есть с версии клиента 6.1, в обычном браузере вызов только пишет предупреждение. */
    _supportsHaptics() {
        return Boolean(this.tg.HapticFeedback) && typeof this.tg.isVersionAtLeast === 'function' && this.tg.isVersionAtLeast('6.1');
    }

    _hapticSelection() {
        if (this._supportsHaptics()) this.tg.HapticFeedback.selectionChanged();
    }

    vibrate(type = 'light') {
        if (this._supportsHaptics()) {
            this.tg.HapticFeedback.impactOccurred(type);
        } else if ('vibrate' in navigator && navigator.userActivation?.hasBeenActive) {
            const duration = type === 'heavy' ? 100 : 50;
            navigator.vibrate(duration);
        }
    }

    // ===================================
    //  Notifications
    // ===================================

    showNotification(message, type = 'info', duration = 2750) {
        const text = String(message);

        // То же сообщение уже на экране, например при повторных нажатиях: только продлеваем его
        const same = this._toasts.find(toast => toast.text === text && toast.type === type);
        if (same) {
            clearTimeout(same.timer);
            same.timer = setTimeout(() => this._dismissToast(same), duration);
            return;
        }

        if (this._toasts.length >= 2) this._dismissToast(this._toasts[0]);

        const element = document.createElement('div');
        element.className = `notification ${type}`;
        element.setAttribute('role', type === 'error' ? 'alert' : 'status');
        element.innerHTML = `
            <span class="notification-dot"></span>
            <span class="notification-text">${this._renderNotificationText(text)}</span>
        `;
        this.el.notifications.appendChild(element);

        const toast = { text, type, element, timer: 0 };
        toast.timer = setTimeout(() => this._dismissToast(toast), duration);
        this._toasts.push(toast);
    }

    _dismissToast(toast) {
        const index = this._toasts.indexOf(toast);
        if (index === -1) return;
        this._toasts.splice(index, 1);
        clearTimeout(toast.timer);
        toast.element.classList.add('fade-out');
        setTimeout(() => toast.element.remove(), 250);
    }

    /**
     * Итоги игр, которые сервер закрыл по таймауту (выплата или возврат
     * ставки). Сервер отдаёт каждый итог один раз, вместе со свежими балансами.
     * Балансы применяются и без итогов: /active приносит их при каждом входе в игру.
     */
    showClosedGames(closed, balances = null) {
        if (balances) this.setBalances(balances);
        if (!Array.isArray(closed) || closed.length === 0) return;
        closed.forEach(notice => {
            if (notice && notice.text) this.showNotification(notice.text, 'info', 8000);
        });
    }

    // ===================================
    //  Итог партии
    // ===================================

    /**
     * Итог партии в потоке раскладки: утка, сумма и подпись. Поле остаётся
     * открытым, итог живёт до clearResult перед следующей партией.
     * @param {HTMLElement} slot - место итога в раскладке игры, содержимое заменяется
     * @param {object} result - {win, amount, currency, note}: amount положительный, note экранируется
     * @returns {HTMLElement} элемент итога
     */
    renderResult(slot, { win, amount, currency = this.currency, note = '' }) {
        this.clearResult(slot);

        // В полосу на 360 px входит сумма до десятка миллионов, дальше короткая запись
        const shown = Math.abs(amount) < 1e7 ? this.formatAmount(amount) : this.formatCompact(amount);

        const element = document.createElement('div');
        element.className = `result-inline ${win ? 'win' : 'lose'}`;
        element.setAttribute('role', 'status');
        element.innerHTML = `
            <div class="result-anim"></div>
            <div class="result-text">
                <div class="result-amount ${win ? 'win' : 'lose'}">${win ? '+' : '−'}${shown} ${this.currencyGlyph(currency)}</div>
                ${note ? `<div class="result-sub">${this._escapeHtml(String(note))}</div>` : ''}
            </div>
        `;
        slot.appendChild(element);
        this._playResultDuck(element.querySelector('.result-anim'), win);
        return element;
    }

    clearResult(slot) {
        slot.replaceChildren();
        this._sweepAnimations();
    }

    /**
     * Утка играет один раз и замирает: итог лежит на экране долго, а в покое
     * ничего не крутится. Без движения или на слабом устройстве сразу кадр из
     * середины. Lottie не загрузился: место под утку убирается.
     */
    async _playResultDuck(container, win) {
        const still = this.perfLow || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const src = win ? RESULT_ANIMATIONS[0] : RESULT_ANIMATIONS[1];
        const ready = this._resultDucks.get(src);
        const reel = ready?.anim instanceof DuckReel ? ready.anim : null;
        // Та же утка только что ушла с экрана, и её новая картинка ещё разбирается: это быстрее, чем собирать стикер
        if (reel && !still) await reel.arming.catch(() => {});
        if (ready && !ready.box.isConnected && container.isConnected && !(reel && (still || !reel.armed))) {
            container.replaceWith(ready.box);
            if (still) ready.anim.goToAndStop(Math.floor(ready.anim.totalFrames / 2), true);
            else ready.anim.goToAndPlay(0, true);
            return;
        }

        const anim = await this.playTgsAnimation(container, src, { loop: false, autoplay: !still, now: true });
        if (!anim) {
            container.classList.add('is-empty');
        } else if (still) {
            anim.goToAndStop(Math.floor(anim.totalFrames / 2), true);
        }
    }

    // ===================================
    //  TGS Animation (Lottie)
    // ===================================

    /** Загружает lottie один раз; false, если загрузить не удалось. */
    _loadLottie() {
        if (typeof lottie !== 'undefined') return Promise.resolve(true);
        if (!this._lottiePromise) {
            this._lottiePromise = this._loadJS(LOTTIE_URL)
                .then(() => typeof lottie !== 'undefined')
                .catch((error) => {
                    console.error('[TGS] lottie-web not loaded:', error);
                    this._lottiePromise = null;
                    return false;
                });
        }
        return this._lottiePromise;
    }

    /** TGS (Lottie JSON в gzip), разобранный один раз на файл. */
    _loadTgs(src) {
        let promise = this._tgsCache.get(src);
        if (!promise) {
            promise = (async () => {
                const response = await fetch(versioned(src));
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                if (typeof DecompressionStream !== 'undefined') {
                    const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
                    return new Response(stream).json();
                }
                // Fallback: попробуем как обычный JSON (если сервер сам распакует)
                return JSON.parse(await response.text());
            })();
            promise.catch(() => this._tgsCache.delete(src));
            this._tgsCache.set(src, promise);
        }
        return promise;
    }

    /** Заранее грузит lottie и файлы анимаций, которые скоро понадобятся. Утки файлами в них не нуждаются; файл не пришёл: _buildResultDucks загрузит их сам. */
    _warmAnimations(sources) {
        if (duckReelsAllowed()) return;
        this._loadLottie();
        sources.forEach(src => this._loadTgs(src).catch(() => {}));
    }

    /**
     * Утки итога собираются один раз вне страницы, по одной на исход: сборка это одна задача на сотни узлов SVG, и в итоге партии
     * она стояла бы в самый заметный момент. Каждая ждёт, когда браузер свободен и игра не идёт по кадрам. Итог забирает готовую
     * в свою разметку, _sweepAnimations возвращает обратно. Не успела: итог собирает свою, как в _playResultDuck.
     */
    async _buildResultDucks() {
        if (this._resultDucksStarted) return;
        this._resultDucksStarted = true;
        for (const src of RESULT_ANIMATIONS) {
            if (await this._buildDuckReel(src)) continue;
            // Сначала сеть: пока она шла, игра могла снова пойти по кадрам. Ошибку разберёт playTgsAnimation
            await Promise.all([this._loadLottie(), this._loadTgs(src)]).catch(() => {});
            await this._whenQuiet();
            const box = document.createElement('div');
            box.className = 'result-anim';
            const anim = await this.playTgsAnimation(box, src, { loop: false, autoplay: false, kept: true });
            if (!anim) {
                // Сеть подвела: попробуем снова при следующем входе в игру
                this._resultDucksStarted = false;
                return;
            }
            if (!anim.isLoaded) await new Promise(done => anim.addEventListener('DOMLoaded', done));
            this._resultDucks.set(src, { box, anim });
        }
    }

    /** Файл утки приходит и разбирается в паузах. Не разрешён, не пришёл или не разобрался: false, утка соберётся из стикера. */
    async _buildDuckReel(src) {
        if (!duckReelsAllowed()) return false;
        try {
            await this._whenQuiet();
            const response = await fetch(RESULT_REELS[src], { priority: 'low' });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const reel = new DuckReel(await response.blob());
            await this._whenQuiet();
            await reel.arm();
            this._resultDucks.set(src, { box: reel.box, anim: reel });
            return true;
        } catch (error) {
            return false;
        }
    }

    /**
     * Первая за сеанс сборка стикера это ещё и компиляция кода Lottie, всё одной задачей. Треть слоёв собирается отдельной задачей и сразу выбрасывается:
     * код скомпилирован, а часть данных уже дополнена на месте. Рисунок настоящей сборки тот же.
     */
    async _primeLottie(data) {
        if (this._lottiePrimed) return;
        this._lottiePrimed = true;
        await this._whenQuiet();
        try {
            lottie.loadAnimation({
                container: document.createElement('div'),
                renderer: 'svg',
                loop: false,
                autoplay: false,
                animationData: { ...data, layers: data.layers.slice(0, Math.ceil(data.layers.length / 3)) },
            }).destroy();
        } catch (error) {
            // Часть слоёв отдельно не собралась: настоящая сборка сделает всё сама
        }
        await this._whenQuiet();
    }

    /** Браузер свободен, и игра не идёт по кадрам: посреди полёта длинная задача остановила бы холст. */
    _whenQuiet() {
        return new Promise((done) => {
            const check = () => this._whenIdle(() => {
                if (this.currentGame?.framesRunning?.()) setTimeout(check, QUIET_RETRY_MS);
                else done();
            });
            check();
        });
    }

    /**
     * Загружает TGS файл (gzip'd Lottie JSON) и воспроизводит в контейнере.
     * Анимация уничтожается сама, когда её контейнер убран со страницы.
     * @param {HTMLElement} container - DOM-элемент куда рендерить
     * @param {string} src - путь к .tgs файлу
     * @param {object} options - {loop, autoplay, kept, now}; loop: true, false или число повторов; kept: живёт вне страницы и не уничтожается сам; autoplay: false значит сборку заранее, первая за сеанс ждёт паузу, см. _primeLottie; now: стикер нужен сразу
     * @returns {object|null} lottie animation instance
     */
    async playTgsAnimation(container, src, options = {}) {
        try {
            const [ready, animationData] = await Promise.all([this._loadLottie(), this._loadTgs(src)]);
            if (ready && options.autoplay === false && !options.now) await this._primeLottie(animationData);
            if (!ready || (!options.kept && !container.isConnected)) return null;

            const anim = lottie.loadAnimation({
                container: container,
                renderer: 'svg',
                loop: options.loop !== undefined ? options.loop : true,
                autoplay: options.autoplay !== undefined ? options.autoplay : true,
                animationData: animationData,
            });
            if (options.kept) return anim;
            this._animations.add(anim);

            // Контейнер убрали (оверлей итога, смена экрана): анимация больше не крутится
            const destroyIfDetached = () => {
                if (!container.isConnected) this._destroyAnimation(anim);
            };
            anim.addEventListener('loopComplete', destroyIfDetached);
            anim.addEventListener('complete', destroyIfDetached);

            return anim;
        } catch (error) {
            console.error('[TGS] Failed to load animation:', error);
            return null;
        }
    }

    _destroyAnimation(anim) {
        if (!this._animations.delete(anim)) return;
        try {
            anim.destroy();
        } catch (error) {
            // Уже уничтожена
        }
    }

    /** Уничтожает анимации, чьи контейнеры уже убраны со страницы. Утки итога не уничтожаются: встают на первый кадр и ждут следующий итог. */
    _sweepAnimations() {
        this._animations.forEach(anim => {
            if (!anim.wrapper || !anim.wrapper.isConnected) this._destroyAnimation(anim);
        });
        this._resultDucks.forEach(({ box, anim }) => {
            if (box.isConnected || !box.parentNode) return;
            box.remove();
            anim.goToAndStop(0, true);
        });
    }

    /** Выполняет работу, когда браузер свободен, но не позже чем через секунду. */
    _whenIdle(callback) {
        if (typeof window.requestIdleCallback === 'function') {
            window.requestIdleCallback(callback, { timeout: 1000 });
        } else {
            setTimeout(callback, 300);
        }
    }

    // ===================================
    //  Utilities
    // ===================================

    /**
     * Готовит текст уведомления: экранирует его целиком, затем подставляет
     * нарисованную звезду вместо ⭐, вместе с селектором эмодзи после неё, если он есть. Экранирование
     * обязательно: в уведомления приходят и ответы сервера, поэтому знаки валют игры пишут в текст как есть.
     */
    _renderNotificationText(message) {
        let html = this._escapeHtml(String(message));
        CURRENCY_ORDER.forEach(code => {
            [this.currencySymbol(code), DEFAULT_CURRENCIES[code].symbol].forEach(symbol => {
                if (symbol && html.includes(symbol)) html = html.split(`${symbol}\uFE0F`).join(symbol).split(symbol).join(this.currencyGlyph(code));
            });
        });
        return html;
    }

    _escapeHtml(text) {
        if (!text) return '';
        // Используем кэш для повторяющихся строк
        const cached = this._escapeCache.get(text);
        if (cached !== undefined) return cached;
        const result = text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
        // Ограничиваем размер кэша
        if (this._escapeCache.size > 100) this._escapeCache.clear();
        this._escapeCache.set(text, result);
        return result;
    }
}


// ===================================
//  Entry Point
// ===================================
let app;

document.addEventListener('DOMContentLoaded', () => {
    app = new AdvanceIrisApp();
    app.init();
});
