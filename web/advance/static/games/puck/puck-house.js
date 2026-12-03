// =============================================
//  Дом «Шайбы»: круг, в котором шайба должна остановиться, нарисован как дом из кёрлинга. Цветные кольца вморожены под лёд,
//  в центре множитель раунда или, если дом для него мал, белая точка. До старта раунда это разметка выбранной сложности пунктиром,
//  в раунде покрашенный дом сервера, после броска он показывает исход: горит при попадании, затянут льдом при промахе.
//  Механику, шайбу и прицел ведёт puck-scene.js, лёд puck-ice.js.
//
//  Внешняя кромка дома это ровно круг сервера: зачёт идёт по центру шайбы без запаса, и по кромке игрок судит, попал или нет.
//  За неё выходят только свет попадания и волна по льду, когда исход уже известен.
//
//  На нижнем холсте дом всегда в своих красках. Всё, что меняет его вид во времени, лежит на верхнем: свет колец под шайбой и после
//  попадания, лёд, которым дом затягивает после промаха. Поэтому исход проявляется плавно, а царапины льда над домом остаются на месте.
//  Отсюда требование к сцене: paintLive зовётся при каждой перерисовке верхнего холста, пока зона есть, в том числе в покое и при still.
//
//  Сцена создаёт один new PuckHouse() на экран игры и зовёт его сама. Нет класса или метод бросил ошибку:
//  сцена рисует простой круг и больше этот модуль не зовёт.
//
//  ── Что зовёт сцена ──
//  resize(view)                       при входе, смене размера поля и плотности: здесь собирается всё тяжёлое
//  paint(ctx, view, zone, state)      зона в покое на нижний холст: поверх льда (PuckIce.paint), под тем, что лежит на льду (PuckIce.paintOver).
//                                     Зовётся при каждой перерисовке нижнего холста, а пока зона встаёт на место, это каждый кадр 320 мс
//  event(name, detail)                событие зоны, см. ниже. Рисовать здесь нельзя, только запомнить
//  paintLive(ctx, view, zone, frame)  живое на верхний холст, под шайбу и следы льда: отклик на шайбу над зоной, вспышка попадания.
//                                     Зовётся в каждом кадре, пока идут кадры. Вернуть true, если своя анимация ещё не кончилась:
//                                     сцена продолжит кадры. В покое вернуть false, иначе кадры не остановятся никогда
//  destroy()                          экран закрыт: отдать память
//
//  Зоны может не быть (правила ещё не пришли): тогда paint и paintLive не зовутся.
//
//  ── view, один на оба холста, только читать ──
//  side      сторона холста в точках CSS, вместе с бортом
//  rim       ширина борта в точках CSS
//  ice       сторона льда: side - 2 * rim
//  dpr       плотность холста, уже ограничена сценой
//  corner    скругление внешнего угла поля в точках CSS
//  puck      радиус шайбы в точках CSS
//  lite      слабое устройство (html.perf-low): без частиц и долгих анимаций
//  still     «меньше движения»: кадр один, вернуть false и нарисовать конечный вид
//  colors    { win, loss, text }: токены --win, --loss, --text тройками [r, g, b]
//
//  ── Координаты ──
//  Контекст приходит с масштабом dpr: рисовать в точках CSS, начало в левом верхнем углу холста.
//  Поле сервера это квадрат от 0 до 1, y вниз. Точка поля (x, y) на холсте: view.rim + x * view.ice, view.rim + y * view.ice.
//
//  ── zone ──
//  cx, cy, r     круг сервера в координатах поля, r от 0,07 до 0,16. Выигрыш: центр шайбы внутри круга. Шайба может встать где угодно,
//                в том числе на самой кромке
//  x, y, radius  тот же круг в точках CSS холста
//  solid         от 0 до 1. 0: вид сложности до старта, место условное. 1: зона раунда. Между ними 320 мс перехода, когда раунд начался:
//                круг в это время ещё и едет на своё место и меняет радиус, cx, cy, r и solid приходят уже промежуточными
//  alpha         от 0 до 1: зона проявляется или гаснет, 200–320 мс. Умножь на неё всё, что рисуешь в paint
//  multiplier    множитель этой зоны числом, например 2, или null, если puck.js его не передал
//  label         он же короткой строкой для надписи: «2×», «1,5×», «10×». null вместе с multiplier
//
//  ── state в paint ──
//  outcome       null, 'win' или 'lose': шайба лежит после броска, зона показывает исход до новой партии
//
//  ── frame в paintLive ──
//  now           время кадра, мс, те же часы, что performance.now()
//  dt            секунд с прошлого кадра, 0 у первого
//  over          от 0 до 1: шайба сейчас над зоной (центр внутри круга), значение уже сглажено сценой
//  outcome       как в state
//
//  ── События event(name, detail), координаты поля, detail.now время в мс ──
//  'appear'  { zone, now }     раунд начался: зона сервера встаёт на место (solid пойдёт от 0 к 1)
//  'hit'     { x, y, now }     шайба встала в зоне, (x, y) её центр. Кольцо вокруг шайбы и её отклик рисует сцена
//  'miss'    { x, y, now }     шайба встала мимо
//  'reset'   { now }           новая партия: исход прошлой убрать
//
//  Сцена завершает показ броска через 760 мс после 'hit' и 560 мс после 'miss': главное в отклике должно уложиться в это время,
//  дольше можно, кадры продолжатся, пока paintLive возвращает true.
//
//  ── Что нельзя ──
//  Менять размер холста, хранить ctx между вызовами, заводить свой requestAnimationFrame и таймеры: такт один, у сцены.
//  Сцена оборачивает каждый вызов в save и restore, но clip, transform и globalCompositeOperation внутри вызова возвращай сам,
//  если рисуешь после них ещё что-то. Тени и размытия контекста (shadowBlur, filter) в paintLive не использовать.
//  Надпись множителя рисуй шрифтом приложения: getComputedStyle(document.documentElement).getPropertyValue('--font'), веса 400 и 500.
//  Имена верхнего уровня только с приставкой PUCK_HOUSE или PuckHouse: файлы игры делят одну область имён.
// =============================================

const PUCK_HOUSE_LOOK = {
    // Краска подо льдом. У полосы четыре тона: mid середина, edge кромка (у края пигмент гуще) и два тона света: glow у краёв полосы, lit там, где она горит ярче всего.
    // Зелёный той же семьи, что --win, но глубже: токен подобран под тёмный стол и на светлом льду бледнеет.
    // Красного нет, хотя в кёрлинге он есть: в этой игре он значит проигрыш
    ring: { mid: [36, 174, 122], edge: [18, 142, 98], glow: [74, 228, 162], lit: [214, 255, 236] },
    core: { mid: [46, 110, 208], edge: [28, 86, 180], glow: [86, 166, 255], lit: [190, 224, 255] },
    veil: [255, 255, 255],
    // Надпись на ещё не покрашенном доме: белая на бледном пятне не читалась бы
    draft: [38, 74, 112],
    // Цвет льда, которым дом затягивает после промаха, если тона из puck-ice.js недоступны: его основной тон
    frozen: [209, 222, 232],
    // Раскладка по размеру дома, доли его радиуса: core пятно в центре, ring ширина внешнего кольца, между ними белая полоса.
    // У самого малого дома, он чуть больше шайбы, кольцо и пятно почти смыкаются, у большого белая полоса шире. Между размерами
    // доли идут ровно, r в сторонах поля; дома за этими пределами берут крайнюю раскладку
    small: { r: 0.07, core: 0.56, ring: 0.33 },
    large: { r: 0.16, core: 0.46, ring: 0.34 },
    // Кромки полос растушёваны на столько точек в каждую сторону: краска под льдом не режется по линейке
    feather: 0.7,
    // Надпись: кегль в долях радиуса пятна и какую долю пятна занимает её диагональ
    labelSize: 0.88,
    labelFit: 0.8,
    // Мельче этого кегля множитель подо льдом не читается: вместо него в центре белая точка, как у настоящего дома. Радиус точки в долях пятна
    labelMin: 11,
    button: 0.32,
    // Плитка инея, сторона в точках CSS
    frostTile: 160,
    // Шайба над домом и шайба, вставшая в нём: кольца горят на эту долю полного света. Полный свет только на вспышке попадания
    restGlow: 0.34,
    // Промах: дом затягивает льдом на эту долю. Кромка при этом остаётся чёткой, см. paintLive
    loseVeil: 0.5,
    // Ореол света попадания за кромкой, в сторонах льда: меньше зазора между зоной и бортом, на борт он не заходит
    halo: 0.028,
    // Картинка света мягкая, плотнее этой ей быть незачем
    litDensity: 2,
    // Появление дома на старте раунда: кольцо инея идёт от центра к кромке вместе с краской
    appearMs: 460,
    // Попадание: полный свет доходит от центра до кромки за frontMs, держится до holdMs и к glowMs сходит до restGlow.
    // От кромки по льду уходят волны: [задержка мс, сила], каждая живёт waveMs и проходит waveReach сторон льда
    frontMs: 260,
    holdMs: 300,
    glowMs: 780,
    waves: [[0, 0.7], [150, 0.4]],
    waveMs: 460,
    waveReach: 0.1,
    // Множитель на попадании вырастает на эту долю и возвращается за popMs
    labelPop: 0.16,
    popMs: 300,
    // Промах: лёд затягивает дом за это время. На слабом устройстве отклик на любой исход короче
    missMs: 420,
    liteMs: 300,
};

class PuckHouse {
    constructor() {
        this.font = 'sans-serif';
        this.frost = null;            // плитка инея поверх краски
        this.lit = null;              // дом раунда в свету, готовой картинкой под его место и размер
        this.appearAt = null;
        this.hitAt = null;
        this.missAt = null;
        this.over = 0;                // насколько дом подсвечен шайбой в прошлом кадре
        this.hitFrom = 0;             // и насколько был подсвечен в момент попадания
    }

    static clamp(value, low = 0, high = 1) {
        return Math.min(high, Math.max(low, value));
    }

    static smooth(value) {
        const share = PuckHouse.clamp(value);
        return share * share * (3 - 2 * share);
    }

    static ease(share) {
        return 1 - (1 - share) ** 3;
    }

    static mix(from, to, share) {
        return from.map((value, i) => value + (to[i] - value) * share);
    }

    static ink([r, g, b], alpha = 1) {
        return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${Math.round(PuckHouse.clamp(alpha) * 1000) / 1000})`;
    }

    static circle(ctx, x, y, radius) {
        ctx.beginPath();
        ctx.arc(x, y, Math.max(0, radius), 0, Math.PI * 2);
    }

    static roundRect(ctx, x, y, width, height, radius) {
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.arcTo(x + width, y, x + width, y + height, radius);
        ctx.arcTo(x + width, y + height, x, y + height, radius);
        ctx.arcTo(x, y + height, x, y, radius);
        ctx.arcTo(x, y, x + width, y, radius);
        ctx.closePath();
    }

    /** Раскладка дома по его радиусу в сторонах поля, доли радиуса: core край пятна в центре, ring начало внешнего кольца. */
    static shape(r) {
        const { small, large } = PUCK_HOUSE_LOOK;
        const size = PuckHouse.clamp((r - small.r) / (large.r - small.r));
        return {
            core: small.core + (large.core - small.core) * size,
            ring: 1 - (small.ring + (large.ring - small.ring) * size),
        };
    }

    /** Надпись в доме короче, чем в панели, как на кнопках множителя: «2,00×» это «2×», «1,50×» это «1,5×». Место в малом доме на три знака. */
    static caption(label) {
        if (typeof label !== 'string' || !label) return '';
        return label.replace(/,(\d*?)0+×$/, ',$1×').replace(',×', '×');
    }

    /** Краски дома по пути от разметки к краске, solid от 0 до 1: пятно красится раньше кольца, краска идёт от центра. */
    static tone(solid) {
        const { veil, draft } = PUCK_HOUSE_LOOK;
        const { smooth } = PuckHouse;
        const corePaint = smooth(solid / 0.65);
        const ringPaint = smooth((solid - 0.2) / 0.8);
        return {
            coreAlpha: 0.24 + 0.72 * corePaint,
            ringAlpha: 0.2 + 0.74 * ringPaint,
            veilAlpha: 0.28 + 0.38 * smooth(solid),
            frost: smooth(solid),
            scribe: 1 - smooth(solid / 0.8),
            edgeAlpha: 0.85 + 0.15 * solid,
            dash: 1 - solid,
            label: PuckHouse.mix(draft, veil, corePaint),
            labelAlpha: 0.82 + 0.18 * corePaint,
        };
    }

    /** Цвет льда, которым дом затягивает после промаха: основной тон из puck-ice.js, файл льда мог не загрузиться. */
    static iceTone() {
        const tones = typeof PUCK_ICE_TONES !== 'undefined' ? PUCK_ICE_TONES : null;
        return Array.isArray(tones?.ice) ? tones.ice : PUCK_HOUSE_LOOK.frozen;
    }

    resize(view) {
        this.font = getComputedStyle(document.documentElement).getPropertyValue('--font').trim() || 'sans-serif';
        this._drop();
        this._buildFrost(view);
    }

    /**
     * Иней: мутные пятна и пузырьки воздуха во льду над краской. На белом их не видно, на цвете они делают краску молочной и неровной,
     * как под настоящим льдом. Плитка бесшовная и привязана ко льду, а не к дому. Рисунок один и тот же при каждой сборке.
     */
    _buildFrost(view) {
        const side = PUCK_HOUSE_LOOK.frostTile;
        const canvas = this.frost ?? document.createElement('canvas');
        canvas.width = Math.round(side * view.dpr);
        canvas.height = canvas.width;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            this.frost = null;
            return;
        }
        ctx.setTransform(canvas.width / side, 0, 0, canvas.width / side, 0, 0);
        let seed = 20261112;
        const random = () => {
            seed = (seed + 0x6d2b79f5) | 0;
            let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
            mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
            return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
        };
        // То, что задевает край плитки, рисуется и с другой стороны
        const wrapped = (x, y, reach, draw) => {
            for (const dx of [-side, 0, side]) {
                for (const dy of [-side, 0, side]) {
                    if (x + dx + reach < 0 || x + dx - reach > side || y + dy + reach < 0 || y + dy - reach > side) continue;
                    draw(x + dx, y + dy);
                }
            }
        };
        for (let i = 0; i < 26; i++) {
            const radius = 10 + random() * 30;
            const alpha = 0.04 + random() * 0.07;
            wrapped(random() * side, random() * side, radius, (x, y) => {
                const cloud = ctx.createRadialGradient(x, y, 0, x, y, radius);
                cloud.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
                cloud.addColorStop(1, 'rgba(255, 255, 255, 0)');
                ctx.fillStyle = cloud;
                ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
            });
        }
        for (let i = 0; i < 90; i++) {
            const radius = 0.3 + random() * random() * 0.8;
            ctx.fillStyle = `rgba(255, 255, 255, ${0.14 + random() * 0.3})`;
            wrapped(random() * side, random() * side, radius, (x, y) => {
                PuckHouse.circle(ctx, x, y, radius);
                ctx.fill();
            });
        }
        // Шрифт надписи разбирается здесь, а не в первом кадре раскрытия дома
        ctx.font = `500 100px ${this.font}`;
        ctx.measureText('0123456789,×');
        this.frost = canvas;
    }

    _drop() {
        if (!this.lit) return;
        this.lit.canvas.width = 0;
        this.lit.canvas.height = 0;
        this.lit = null;
    }

    /**
     * Дом в свету, готовой картинкой под его место и размер: ею paintLive подсвечивает и зажигает кольца, не собирая свет заново
     * в каждом кадре. Собирается, когда свет впервые понадобился, и заново, только если дом сдвинулся или сменил размер:
     * дом мал, картинка не больше трехсот точек в стороне.
     */
    _light(view, zone) {
        const { x, y, radius } = zone;
        const key = `${x}|${y}|${radius}|${zone.r}|${view.dpr}`;
        if (this.lit?.key === key) return this.lit;
        const density = Math.min(view.dpr, PUCK_HOUSE_LOOK.litDensity);
        const halo = view.ice * PUCK_HOUSE_LOOK.halo;
        const reach = radius + halo;
        const canvas = this.lit?.canvas ?? document.createElement('canvas');
        const left = Math.floor((x - reach) * density) / density;
        const top = Math.floor((y - reach) * density) / density;
        canvas.width = Math.ceil(reach * 2 * density) + 2;
        canvas.height = canvas.width;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            this.lit = null;
            return null;
        }
        ctx.setTransform(density, 0, 0, density, -left * density, -top * density);
        this._drawLit(ctx, view, zone, halo);
        this.lit = { key, canvas, reach, left, top, side: canvas.width / density };
        return this.lit;
    }

    static stamp(ctx, sheet) {
        ctx.drawImage(sheet.canvas, sheet.left, sheet.top, sheet.side, sheet.side);
    }

    // ===================================
    //  Нижний холст: дом в своих красках
    // ===================================

    paint(ctx, view, zone) {
        ctx.globalAlpha = zone.alpha;
        this._drawHouse(ctx, zone, PuckHouse.tone(zone.solid));
    }

    /** Дом целиком: белая подложка и две полосы краски одной заливкой, центр, иней, разметка и кромка. */
    _drawHouse(ctx, zone, tone) {
        const { x, y, radius } = zone;
        const { ring, core, veil } = PUCK_HOUSE_LOOK;
        const { ink, circle } = PuckHouse;
        const shape = PuckHouse.shape(zone.r);
        const whole = ctx.globalAlpha;
        const feather = Math.min(0.03, PUCK_HOUSE_LOOK.feather / Math.max(1, radius));

        const paint = ctx.createRadialGradient(x, y, 0, x, y, radius);
        let last = 0;
        const stop = (at, color, alpha) => {
            last = PuckHouse.clamp(Math.max(last, at));
            paint.addColorStop(last, ink(color, alpha));
        };
        // Пигмент гуще только у самых краёв полосы: плавный переход через всю полосу читался бы как объём, а краска плоская
        const band = 1 - shape.ring;
        stop(0, core.mid, tone.coreAlpha);
        stop(shape.core * 0.74, core.mid, tone.coreAlpha);
        stop(shape.core - feather, core.edge, tone.coreAlpha);
        stop(shape.core + feather, veil, tone.veilAlpha);
        stop(shape.ring - feather, veil, tone.veilAlpha);
        stop(shape.ring + feather, ring.edge, tone.ringAlpha);
        stop(shape.ring + band * 0.22, ring.mid, tone.ringAlpha);
        stop(shape.ring + band * 0.8, ring.mid, tone.ringAlpha);
        stop(1, ring.edge, tone.ringAlpha);
        circle(ctx, x, y, radius);
        ctx.fillStyle = paint;
        ctx.fill();

        this._drawLabel(ctx, zone, tone.label, whole * tone.labelAlpha);
        ctx.globalAlpha = whole;

        if (tone.frost > 0.01 && this.frost) {
            const tile = PUCK_HOUSE_LOOK.frostTile;
            ctx.save();
            circle(ctx, x, y, radius);
            ctx.clip();
            ctx.globalAlpha = whole * tone.frost;
            for (let left = Math.floor((x - radius) / tile) * tile; left < x + radius; left += tile) {
                for (let top = Math.floor((y - radius) / tile) * tile; top < y + radius; top += tile) {
                    ctx.drawImage(this.frost, left, top, tile, tile);
                }
            }
            ctx.restore();
        }

        // Разметка до старта: границы полос тонкими линиями, как их размечают перед покраской
        // В малом доме линиям тесно, три окружности в полутора десятках точек сливаются в грязь: там разметка это только бледная краска и пунктир
        const scribe = tone.scribe * PuckHouse.smooth((radius - 18) / 16);
        if (scribe > 0.01) {
            ctx.lineWidth = 1.5;
            circle(ctx, x, y, radius * shape.core);
            ctx.strokeStyle = ink(core.edge, 0.45 * scribe);
            ctx.stroke();
            circle(ctx, x, y, radius * shape.ring);
            ctx.strokeStyle = ink(ring.edge, 0.45 * scribe);
            ctx.stroke();
        }

        // Кромка стоит ровно на круге сервера, изнутри: пунктир до старта, сплошная в раунде
        const width = 1.5;
        const lane = radius - width / 2;
        if (tone.dash > 0.001) {
            const length = Math.PI * 2 * lane;
            // Штрихов целое число, пунктир смыкается без шва; у малого дома штрих короче
            const period = length / Math.max(8, Math.round(length / PuckHouse.clamp(radius * 0.4, 8, 12)));
            const gap = period * 0.42 * tone.dash;
            ctx.setLineDash([period - gap, gap]);
        }
        circle(ctx, x, y, lane);
        ctx.lineWidth = width;
        ctx.strokeStyle = ink(ring.edge, tone.edgeAlpha);
        ctx.stroke();
        ctx.setLineDash([]);
    }

    /**
     * Центр дома. Множитель, если он есть и в пятне читается: вписан в пятно по диагонали и стоит по своим чернилам, а не по строке.
     * Иначе белая точка. grow растит центр на вспышке попадания.
     */
    _drawLabel(ctx, zone, color, alpha, grow = 1) {
        const { labelSize, labelFit, labelMin, button } = PUCK_HOUSE_LOOK;
        const room = zone.radius * PuckHouse.shape(zone.r).core;
        const text = PuckHouse.caption(zone.label);
        if (alpha <= 0.01 || room < 2) return;
        const probe = 100;
        let left = 0;
        let right = 0;
        let ascent = 0;
        let descent = 0;
        let size = 0;
        if (text) {
            ctx.font = `500 ${probe}px ${this.font}`;
            const box = ctx.measureText(text);
            left = box.actualBoundingBoxLeft ?? 0;
            right = box.actualBoundingBoxRight ?? box.width;
            ascent = box.actualBoundingBoxAscent ?? probe * 0.7;
            descent = box.actualBoundingBoxDescent ?? 0;
            const reach = Math.hypot(left + right, ascent + descent) / 2;
            size = reach > 0 ? Math.min(room * labelSize, (room * labelFit * probe) / reach) : 0;
        }
        if (size < labelMin) {
            // Точка есть только у покрашенного дома: на разметке тёмная точка в бледном пятне смотрелась бы зрачком
            const painted = PuckHouse.smooth(zone.solid / 0.65);
            if (painted <= 0.01) return;
            PuckHouse.circle(ctx, zone.x, zone.y, Math.max(1.5, room * button) * grow);
            ctx.globalAlpha = alpha * painted;
            ctx.fillStyle = PuckHouse.ink(PUCK_HOUSE_LOOK.veil);
            ctx.fill();
            return;
        }
        const scale = (size / probe) * grow;
        ctx.font = `500 ${probe * scale}px ${this.font}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.globalAlpha = alpha;
        ctx.fillStyle = PuckHouse.ink(color);
        ctx.fillText(text, zone.x - ((right - left) / 2) * scale, zone.y + ((ascent - descent) / 2) * scale);
    }

    /**
     * Дом в свету: полосы светятся изнутри, вокруг кромки мягкий ореол. Надписи на картинке нет: через неполный свет видна надпись основы,
     * а на вспышке множитель рисуется отдельно, он в это время движется.
     */
    _drawLit(ctx, view, zone, halo) {
        const { x, y, radius } = zone;
        const { ring, core, veil } = PUCK_HOUSE_LOOK;
        const shape = PuckHouse.shape(zone.r);
        const reach = radius + halo;
        const inside = radius / reach;
        const feather = Math.min(0.03, PUCK_HOUSE_LOOK.feather / Math.max(1, radius));

        const light = ctx.createRadialGradient(x, y, 0, x, y, reach);
        let last = 0;
        const stop = (at, color, alpha = 1) => {
            last = PuckHouse.clamp(Math.max(last, at * inside));
            light.addColorStop(last, PuckHouse.ink(color, alpha));
        };
        // Пятно светлеет к краю, а не в середине: белой надписи нужен цвет под ней
        stop(0, core.glow);
        stop(shape.core * 0.5, core.glow);
        stop(shape.core - feather, core.lit);
        stop(shape.core + feather, veil);
        stop(shape.ring - feather, veil);
        stop(shape.ring + feather, ring.glow);
        stop(shape.ring + (1 - shape.ring) * 0.5, ring.lit);
        stop(1 - feather, ring.glow);
        stop(1, view.colors.win, 0.4);
        stop(1 + (1 / inside - 1) * 0.45, view.colors.win, 0.12);
        stop(1 / inside, view.colors.win, 0);
        PuckHouse.circle(ctx, x, y, reach);
        ctx.fillStyle = light;
        ctx.fill();
    }

    // ===================================
    //  Верхний холст: свет, исход и движение
    // ===================================

    event(name, detail) {
        if (name === 'appear') {
            this.appearAt = detail.now;
            this.hitAt = null;
            this.missAt = null;
        } else if (name === 'hit') {
            this.hitAt = detail.now;
            this.hitFrom = this.over;
            this.missAt = null;
        } else if (name === 'miss') {
            this.missAt = detail.now;
            this.hitAt = null;
        } else if (name === 'reset') {
            this.appearAt = null;
            this.hitAt = null;
            this.missAt = null;
            this.over = 0;
        }
    }

    paintLive(ctx, view, zone, frame) {
        const look = PUCK_HOUSE_LOOK;
        const { now, outcome } = frame;
        // Сколько дома уже на льду: свет и лёд поверх него не обгоняют его самого, пока он появляется или уходит
        const there = zone.alpha * PuckHouse.smooth(zone.solid);
        let busy = false;
        // Без движения остаётся только конечный вид исхода
        if (view.still) {
            this.appearAt = null;
            this.hitAt = null;
            this.missAt = null;
        }

        if (this.appearAt !== null) {
            const share = (now - this.appearAt) / look.appearMs;
            if (share >= 1 || view.lite) {
                this.appearAt = null;
            } else {
                this._drawAppear(ctx, zone, Math.max(0, share));
                busy = true;
            }
        }

        if (outcome === 'lose') {
            // Промах: дом затягивает льдом, и он остаётся под ним до новой партии
            let share = 1;
            if (this.missAt !== null) {
                share = Math.max(0, now - this.missAt) / (view.lite ? look.liteMs : look.missMs);
                if (share >= 1) this.missAt = null;
                else busy = true;
            }
            this.over = 0;
            const frozen = PuckHouse.ease(Math.min(1, share)) * there;
            PuckHouse.circle(ctx, zone.x, zone.y, zone.radius);
            ctx.fillStyle = PuckHouse.ink(PuckHouse.iceTone(), look.loseVeil * frozen);
            ctx.fill();
            // Кромка остаётся чёткой и подо льдом: шайба нередко встаёт у самой границы, и по кромке видно, что она снаружи
            PuckHouse.circle(ctx, zone.x, zone.y, zone.radius - 0.75);
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = PuckHouse.ink(look.ring.edge, 0.6 * frozen);
            ctx.stroke();
            return busy;
        }

        if (outcome === 'win') {
            // Попадание: вспышка, за ней кольца горят ровным светом, пока шайба лежит в доме
            const total = view.lite ? look.liteMs : Math.max(look.glowMs, look.frontMs + look.waveMs + look.waves[look.waves.length - 1][0]);
            const passed = this.hitAt === null ? total : Math.max(0, now - this.hitAt);
            const lit = this._light(view, zone);
            this.over = 0;
            if (passed >= total) {
                this.hitAt = null;
                this._drawGlow(ctx, zone, lit, there);
                return busy;
            }
            if (view.lite) this._drawHitLite(ctx, zone, lit, passed / total, there);
            else this._drawHit(ctx, view, zone, lit, passed, there);
            return true;
        }

        // Шайба над домом: кольца подсвечиваются, ещё до остановки видно, что она в доме
        this.over = frame.over * there;
        if (this.over > 0.01) this._drawGlow(ctx, zone, this._light(view, zone), this.over);
        return busy;
    }

    /**
     * Ровный свет дома: доля полного света и яркая кромка, level от 0 до 1. Так дом горит под шайбой и после попадания.
     * Без ореола: в покое и до исхода кромка обязана оставаться точной. Множитель повторён поверх света, иначе свет его глушит;
     * на вспышке надпись рисуется отдельно, labelled тогда false.
     */
    _drawGlow(ctx, zone, lit, level, labelled = true) {
        if (level <= 0.01) return;
        const { x, y, radius } = zone;
        if (lit) {
            ctx.save();
            PuckHouse.circle(ctx, x, y, radius);
            ctx.clip();
            ctx.globalAlpha = PUCK_HOUSE_LOOK.restGlow * level;
            PuckHouse.stamp(ctx, lit);
            ctx.restore();
            if (labelled) {
                this._drawLabel(ctx, zone, PUCK_HOUSE_LOOK.veil, level);
                ctx.globalAlpha = 1;
            }
        }
        PuckHouse.circle(ctx, x, y, radius - 1);
        ctx.lineWidth = 2;
        ctx.strokeStyle = PuckHouse.ink(PUCK_HOUSE_LOOK.ring.glow, 0.9 * level);
        ctx.stroke();
    }

    /** Проявление: кольцо инея расходится от центра вместе с краской и тает у кромки. */
    _drawAppear(ctx, zone, share) {
        const { x, y, radius } = zone;
        const front = PuckHouse.ease(share);
        PuckHouse.circle(ctx, x, y, radius * front);
        ctx.lineWidth = Math.max(1.5, radius * 0.1 * (1 - share));
        ctx.strokeStyle = PuckHouse.ink(PUCK_HOUSE_LOOK.veil, 0.75 * (1 - share) ** 1.5);
        ctx.stroke();
    }

    /**
     * Вспышка попадания: полный свет загорается в центре и идёт к кромке, зажигая пятно, потом кольцо; держится и сходит до ровного
     * света, а от кромки по льду уходят две волны. Ровный свет под вспышкой начинается с того, что уже горело под шайбой:
     * первый кадр вспышки совпадает с последним кадром скольжения. there: сколько дома уже проступило, от 0 до 1.
     */
    _drawHit(ctx, view, zone, lit, passed, there) {
        const look = PUCK_HOUSE_LOOK;
        const { x, y, radius } = zone;
        const { clamp, ease, ink, circle } = PuckHouse;

        const front = ease(clamp(passed / look.frontMs));
        this._drawGlow(ctx, zone, lit, (this.hitFrom + (1 - this.hitFrom) * clamp(passed / look.frontMs)) * there, false);

        const flash = passed < look.holdMs ? 1 : (1 - clamp((passed - look.holdMs) / (look.glowMs - look.holdMs))) ** 2;
        if (lit && flash > 0.004) {
            ctx.save();
            if (front < 1) {
                circle(ctx, x, y, lit.reach * front);
                ctx.clip();
            }
            ctx.globalAlpha = flash * there;
            PuckHouse.stamp(ctx, lit);
            ctx.restore();
        }

        // Множитель отзывается первым: коротко вырастает и встаёт на место, где остаётся поверх ровного света
        const grow = passed < look.popMs ? 1 + look.labelPop * Math.sin(Math.PI * (passed / look.popMs)) : 1;
        this._drawLabel(ctx, zone, look.veil, there, grow);
        ctx.globalAlpha = 1;

        // Сам фронт: белая кромка света прячет край обрезки
        if (front < 1) {
            circle(ctx, x, y, radius * front);
            ctx.lineWidth = 1.5 + 2.5 * (1 - front);
            ctx.strokeStyle = ink(look.veil, 0.95 * (1 - front * front) * there);
            ctx.stroke();
        }

        ctx.save();
        PuckHouse.roundRect(ctx, view.rim, view.rim, view.ice, view.ice, Math.max(3, view.corner - view.rim));
        ctx.clip();
        for (const [delay, strength] of look.waves) {
            const share = (passed - look.frontMs * 0.8 - delay) / look.waveMs;
            if (share <= 0 || share >= 1) continue;
            circle(ctx, x, y, radius + view.ice * look.waveReach * ease(share));
            ctx.lineWidth = 1 + 2 * (1 - share);
            ctx.strokeStyle = ink(look.ring.mid, strength * (1 - share) ** 1.5 * there);
            ctx.stroke();
        }
        ctx.restore();
    }

    /** Попадание на слабом устройстве: дом разом загорается и сходит до ровного света, без фронта и волн. */
    _drawHitLite(ctx, zone, lit, share, there) {
        this._drawGlow(ctx, zone, lit, there, false);
        if (lit) {
            ctx.globalAlpha = (1 - share) ** 2 * there;
            PuckHouse.stamp(ctx, lit);
        }
        this._drawLabel(ctx, zone, PUCK_HOUSE_LOOK.veil, there);
        ctx.globalAlpha = 1;
    }

    destroy() {
        this._drop();
        if (this.frost) {
            this.frost.width = 0;
            this.frost.height = 0;
            this.frost = null;
        }
    }
}
