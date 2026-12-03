// =============================================
//  Озеро «Рыбалки»: всё, что не снасть и не улов. Небо, дальний берег, мостки слева, толща воды, дно, свет, пузыри.
//  Сейчас это заглушка: ровные заливки и простые формы, чтобы борьбу можно было пробовать. Лето, день, вид сбоку: зимы и льда
//  здесь быть не должно. Это часть вида 2D: «сцена» в этой шапке это рендерер FishingRender2D из fishing-scene2d.js, он рисует удилище, леску
//  и поплавок и зовёт этот модуль. Механику и шкалу ведёт ядро, fishing-scene.js, улов рисует fishing-catch.js. В виде 3D вода своя,
//  fishing-water3d.js, этот файл там не участвует.
//
//  ── Тона, на них опирается сцена: FISHING_WATER_TONES ниже, тройки [r, g, b] ──
//  air    чем рисовать тонкое над водой, на фоне неба: леску и антенну поплавка. Небо светлое, краска тёмная
//  wet    чем рисовать тонкое под водой: леску, отметку глубины, круги. Вода тёмная, краска светлая
//  Сменил небо или воду так, что линия перестала читаться: поменяй тона здесь, сцена возьмёт их сама.
//  Читать их из чужого файла через typeof FISHING_WATER_TONES !== 'undefined': файл озера мог не загрузиться.
//
//  Сцена создаёт один new FishingWater() на экран игры и зовёт его сама. Нет класса или метод бросил ошибку:
//  сцена рисует ровные небо и воду и больше этот модуль не зовёт.
//
//  ── Что зовёт сцена ──
//  resize(view)                    при входе и смене размера поля. Высота поля меняется и посреди игры: панель под полем сворачивается
//                                  на время заброса. Здесь собирается всё тяжёлое: готовые картинки. Повторный вызов с теми же
//                                  размерами ничего не пересобирает
//  paint(ctx, view)                озеро целиком на нижний холст. Зовётся редко: при смене размера и после view.redraw()
//  event(name, detail)             событие игры, см. ниже. Рисовать здесь нельзя, только запомнить
//  paintLive(ctx, view, frame)     живое на верхний холст, под снасть и улов: блики, пузыри, лучи, рябь от событий. Зовётся в каждом
//                                  кадре, пока идут кадры. Вернуть true, если своя анимация ещё не кончилась: сцена продолжит кадры.
//                                  В покое вернуть false, иначе кадры не остановятся никогда. Между забросами кадров нет
//  paintFront(ctx, view, frame)    то, что ближе к зрителю, чем леска и улов: трава на переднем плане, блик по кромке воды.
//                                  Тот же холст и те же правила. Улов и леску закрывать нельзя, см. «Что нельзя»
//  destroy()                       экран закрыт: отдать память холстов
//
//  ── view, один на оба холста и общий с FishingCatch, только читать ──
//  width, height   размер холста в точках CSS. Форма любая: от 288×200 на низком телефоне до 400×720
//  dpr             плотность холста, уже ограничена сценой
//  corner          скругление углов поля в точках CSS, обычно 23: углы срезает контейнер, важное туда не класть
//  surface         y кромки воды. Выше небо, ниже вода. 20% ширины поля, от 52 до 84
//  bed             y дна у правого края. От surface до bed толща, в которой ходит улов
//  pier            мостки: { x правый конец настила, y верх настила, thick толщина доски }. Настил идёт от левого края
//  land            { x, y } место в воде у мостков, куда игрок доводит улов и где тот показывается
//  hand, tip       удилище в покое: { x, y } комля за левым краем и кончика. Удилище рисует сцена, здесь его место, чтобы не занять
//  spots           места заброса по глубинам от мелкой к глубокой: [{ id, x, y }], y это глубина приманки. Поплавок стоит на surface над ним
//  lite            слабое устройство (html.perf-low): paintLive и paintFront ничего не рисуют
//  still           «меньше движения»: покоя и качания нет, рисовать конечный вид и вернуть false
//  colors          { win, loss, warn, text, air, wet, rod }: токены приложения и краски сцены тройками [r, g, b]
//  redraw()        позвать, если готовая картинка сменилась не в resize, например догрузился рисунок: сцена перерисует нижний холст
//
//  ── Высота поля меняется посреди игры ──
//  Панель под полем сворачивается на время заброса и возвращается с итогом: на 390×844 поле растёт с 439 до 629 точек и обратно.
//  Поэтому surface, pier, land, hand и tip зависят только от ширины поля и при смене высоты стоят на месте. От высоты зависят
//  только bed и глубина мест заброса: толща открывается и закрывается снизу. Рисунок должен вести себя так же: всё, что видно
//  в верхней части поля (небо, дальний берег, мостки, берег под ними, цвет воды у поверхности), считать от surface и ширины,
//  а не от height и bed. Иначе при забросе и при итоге картинка под взглядом игрока прыгнет.
//
//  ── Где ходит улов ──
//  Путь улова от места заброса к land: чем дальше от мостков, тем глубже. Точка на доле пути d от 0 до 1:
//  x = land.x + (0.9 * width - land.x) * d, y = land.y + (surface + 0.81 * (bed - surface) - land.y) * d ** 0.8, на рывках ещё
//  до 8% толщи вверх или вниз. Дно и берег под мостками должны оставлять этот коридор свободным: левее land.x берег,
//  ниже 90% толщи улов не опускается.
//
//  ── frame в paintLive и paintFront ──
//  now       время кадра, мс, те же часы, что performance.now()
//  dt        секунд с прошлого кадра, 0 у первого
//  phase     фаза сцены: idle, casting, waiting, bite, hooked, fighting, landed, lost, shown
//  tension   натяжение лески от 0 до 1, вне борьбы 0
//
//  ── События event(name, detail), координаты в точках CSS холста, detail.now время в мс ──
//  В detail есть и величины модели от ядра (dist, side, index, force, veer), они описаны в шапке fishing-scene.js; здесь перечислено то, что нужно озеру
//  'float'    { x, y, depth, id }            приманка упала в воду, поплавок встал в (x, y), приманка на глубине depth. Круг на воде рисует сцена
//  'bite'     {}                             клюёт: поплавок нырнул
//  'miss'     {}                             поклёвку пропустили, поплавок всплыл
//  'early'    {}                             игрок дёрнул удилище до поклёвки
//  'hooked'   { x, y, depth, id }            подсекли
//  'fight'    { grade, power }               борьба началась, power сила класса от 0 до 1
//  'warn', 'run', 'jerk', 'calm', 'spent'    { grade, power }  что делает улов: готовит рывок, бросился, ударил, затих, выдохся
//  'red', 'safe'                             { grade, power }  натяжение вошло в красную зону и вышло из неё
//  'landed'   { x, y, seconds, grade }       улов у мостков, (x, y) где он был в этот момент
//  'snap', 'escape'  { x, y, seconds, grade }  леска лопнула или улов сошёл
//  'reveal'   { catch, result }              улов показан
//  'reset'    {}                             всё в исходное или новый заброс: следы прошлого убрать
//
//  ── Что нельзя ──
//  Менять размер холста, хранить ctx между вызовами, заводить свой requestAnimationFrame и таймеры: такт один, у сцены.
//  Сцена оборачивает каждый вызов в save и restore, но clip, transform и globalCompositeOperation внутри вызова возвращай сам,
//  если рисуешь после них ещё что-то. Тени и размытия контекста (shadowBlur, filter) и новые градиенты в paintLive и paintFront
//  не использовать: на телефоне это главный расход кадра, всё такое собирай заранее в resize и клади через drawImage.
//  Улов до конца борьбы игрок видеть не должен, только тень: вода в глубине тёмная и мутная, и это держит модуль улова.
//  Не подсказывать исход: озеро не знает, что на крючке, и не должно отличаться от заброса к забросу.
//  Имена верхнего уровня только с приставкой FISHING_WATER или FishingWater: файлы игры делят одну область имён.
// =============================================

const FISHING_WATER_TONES = {
    air: [28, 38, 46],
    wet: [236, 246, 246],
};

const FISHING_WATER_LOOK = {
    skyTop: '#9fd3ea',
    skyLow: '#e6f3ea',
    woods: '#3f7d5a',
    woodsFar: '#6fa98a',
    waterTop: '#3aa0a6',
    waterMid: '#1c6f84',
    waterDeep: '#0d4257',
    bedTop: '#3a5b4a',
    bedLow: '#22382f',
    plank: '#8a5f3c',
    plankEdge: '#5e3f27',
    post: '#4c3321',
    // Блики на кромке воды: сколько их и за сколько секунд один проходит своё место
    glints: 5,
    glintSeconds: 5,
    // Всё ниже в ширинах поля, а не в долях его высоты: при смене высоты верх рисунка стоит на месте.
    // fade: на какой глубине вода и дно доходят до самого тёмного тона. slope: как полого берег уходит от мостков. posts: длина свай в воде
    fade: 1.6,
    slope: 0.3,
    posts: 0.3,
};

class FishingWater {
    constructor() {
        this.image = null;            // озеро целиком готовой картинкой
        this.key = '';
    }

    resize(view) {
        const key = `${view.width}x${view.height}@${view.dpr}`;
        if (key === this.key) return;
        this.key = key;
        if (this.image) this.image.width = this.image.height = 0;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(view.width * view.dpr);
        canvas.height = Math.round(view.height * view.dpr);
        const ctx = canvas.getContext('2d');
        ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
        this._build(ctx, view);
        this.image = canvas;
    }

    paint(ctx, view) {
        if (this.image) ctx.drawImage(this.image, 0, 0, view.width, view.height);
    }

    event() {}

    /** Блики идут вдоль кромки воды, пока идут кадры. Своих кадров заглушка не просит. */
    paintLive(ctx, view, frame) {
        if (view.lite || view.still) return false;
        const look = FISHING_WATER_LOOK;
        const from = view.pier.x + 10;
        const span = view.width - from;
        ctx.lineCap = 'round';
        ctx.lineWidth = 1.5;
        for (let i = 0; i < look.glints; i++) {
            const share = ((frame.now / 1000 / look.glintSeconds + i / look.glints) % 1 + 1) % 1;
            const x = from + span * ((i * 0.37 + share * 0.2) % 1);
            const y = view.surface + 6 + (i % 3) * 5;
            ctx.strokeStyle = `rgba(255, 255, 255, ${0.3 * Math.sin(Math.PI * share)})`;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + 14 + (i % 2) * 8, y);
            ctx.stroke();
        }
        return false;
    }

    paintFront() {
        return false;
    }

    destroy() {
        if (this.image) this.image.width = this.image.height = 0;
        this.image = null;
        this.key = '';
    }

    _build(ctx, view) {
        const look = FISHING_WATER_LOOK;
        const { width, height, surface, bed, pier, land } = view;
        const fade = surface + width * look.fade;

        const sky = ctx.createLinearGradient(0, 0, 0, surface);
        sky.addColorStop(0, look.skyTop);
        sky.addColorStop(1, look.skyLow);
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, width, surface);

        // Дальний берег: две полосы леса над водой
        const woods = (base, tall, step, ink) => {
            ctx.beginPath();
            ctx.moveTo(0, surface);
            for (let x = 0; x <= width + step; x += step) {
                const bump = tall * (0.6 + 0.4 * Math.sin(x * 0.07 + tall) * Math.sin(x * 0.023 + step));
                ctx.quadraticCurveTo(x - step / 2, surface - base - bump, x, surface - base - bump * 0.6);
            }
            ctx.lineTo(width, surface);
            ctx.closePath();
            ctx.fillStyle = ink;
            ctx.fill();
        };
        woods(3, surface * 0.2, 26, look.woodsFar);
        woods(0, surface * 0.13, 18, look.woods);

        const water = ctx.createLinearGradient(0, surface, 0, fade);
        water.addColorStop(0, look.waterTop);
        water.addColorStop(0.45, look.waterMid);
        water.addColorStop(1, look.waterDeep);
        ctx.fillStyle = water;
        ctx.fillRect(0, surface, width, height - surface);

        // Берег под мостками уходит вниз одной и той же кривой при любой высоте поля и не заходит правее места у мостков, дальше ровное дно
        const ground = ctx.createLinearGradient(0, surface, 0, fade);
        ground.addColorStop(0, look.bedTop);
        ground.addColorStop(1, look.bedLow);
        const shore = pier.x * 0.45;
        ctx.beginPath();
        ctx.moveTo(0, surface);
        ctx.lineTo(shore, surface);
        for (let y = surface + 6; y < bed; y += 6) ctx.lineTo(shore + (land.x - shore) * (1 - Math.exp(-(y - surface) / (width * look.slope))), y);
        ctx.lineTo(land.x, bed + 2);
        ctx.quadraticCurveTo(width * 0.6, bed - 5, width, bed + 3);
        ctx.lineTo(width, height);
        ctx.lineTo(0, height);
        ctx.closePath();
        ctx.fillStyle = ground;
        ctx.fill();

        // Кромка воды
        ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.fillRect(0, surface, width, 1.5);

        // Мостки: сваи в воду и настил
        ctx.fillStyle = look.post;
        for (const share of [0.3, 0.86]) ctx.fillRect(pier.x * share - 3, pier.y, 6, Math.min(bed, surface + width * look.posts) - pier.y);
        ctx.fillStyle = look.plank;
        ctx.fillRect(0, pier.y, pier.x, pier.thick);
        ctx.fillStyle = look.plankEdge;
        ctx.fillRect(0, pier.y + pier.thick - 1.5, pier.x, 1.5);
        for (let x = 14; x < pier.x; x += 14) ctx.fillRect(x, pier.y, 1, pier.thick);
    }
}
