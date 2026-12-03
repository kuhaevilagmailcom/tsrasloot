// =============================================
//  «Рыбалка» в 3D, часть FishingWater3D: дальний берег: расстановка, настоящий берег из набора shore.glb, его материал и шаги появления, рисованный берег (картина на холсте и её шейдер).
//  Зона «берег» волны шлифовки, см. «Карта файлов» в devtools/FISHING-POLISH.md.
//  Методы этого класса один раз переносятся в прототип FishingWater3D (FishingWater3D.assemble в fishing-water3d.js) и работают так, будто
//  написаны в нём самом: this это FishingWater3D, имена и поля общие. Устройство целого описано в шапке fishing-water3d.js.
//
//  ── Берег: настоящий и рисованный ──
//  Расстановка одна (_shorePlan): кромка воды идёт не по кругу, справа в озеро выходит мыс (58 м от игрока), по центру берег
//  в 95 м, слева в 75–85 м. На берегу четыре плана: кусты у воды, два ряда деревьев и подлесок между ними; четыре ряда повыше
//  и погуще за ними; три ряда на склоне; гряды леса на холмах. Ельник и лиственный лес стоят массивами на всю глубину: силуэт на небе
//  то зубчатый, то округлый. Под солнцем лес расступается чашей, холмы там ниже: в этом просвете оно и стоит. Стволы соседних рядов
//  не встают вплотную, два одинаковых лиственных дерева не стоят рядом, у каждого дерева свои рост и пропорции. Берег задуман
//  для солнца справа и при отрицательном sunAzimuth ставится зеркально целиком: те же деревья, земля и просвет, см. _shoreRadius.
//  Расставлено только там, куда камера может посмотреть, с запасом: она видит не дальше 35° в стороны.
//  Настоящий берег (только полное качество): набор /static/assets/fishing/models/shore.glb грузится загрузчиком из сборки three
//  (THREE.GLTFLoader), сетки каждого предмета сливаются в одну геометрию, краски fill и shade из extras уходят в вершины, и предметы
//  встают экземплярами (InstancedMesh, один вызов на вид дерева) в секторе ±49° перед игроком (look.shoreSector). Земля и холмы
//  одной своей сеткой: пляж переменной ширины (_beach), за ним полоса луга, под лесом трава в тени, на холмах склон (_groundPaint).
//  Свет в манере улова: две ступени с жёсткой границей, светлая сторона краской fill, теневая цветной тенью shade; обводки нет.
//  Воздух: чем дальше точка, тем она светлее и голубее (мыс на 15%, дальний берег на 23%, холмы на 45%), в стороне солнца теплее;
//  сверх расстояния каждый план леса светлее предыдущего (FISHING_WATER3D_PLAN_AIR), как на рисованном заднике.
//  Отражение: берег неподвижен, камера стоит на месте, поэтому он один раз снимается в текстуру из точки под глазами, зеркальной
//  относительно воды, и шейдер воды читает её по отражённому лучу вместо рисованного берега: отражение совпадает с тем, что стоит
//  на берегу. Сам снимок (его окно, размер и сглаживание) ведёт вода: _bakeShore в fishing-water3d-surface.js; здесь он только зовётся.
//  Шаги (shoreState): loading набор в пути, built собран и скрыт, warming шейдеры собираются вне кадра (compileAsync), warm ждёт
//  кадра, в нём снимается отражение, shown берег стоит. На место рисованного он проявляется за 0,7 с россыпью точек, которая
//  сдвигается с каждым кадром; рисованный и его отражение в это же время гаснут. Очертания и краски у них общие, поэтому смена
//  почти не видна. При «меньше движения» встаёт сразу.
//  Рисованный берег: картина настоящего, написанная на холсте в первом кадре (_paintShoreSteps): та же земля и те же деревья расстановки
//  из тех же частей (FISHING_WATER3D_KIT повторяет устройство моделей набора), с тем же светом, воздухом и поворотом каждого дерева,
//  как они видны от глаз. Шейдеры неба, облаков и воды читают её одной выборкой (fwShore). Она остаётся на упрощённом качестве, пока
//  набор грузится, если набор не пришёл (shoreState none) и вне сектора, куда камера не смотрит. Камера сцены только поворачивается
//  и наезжает, с места не сходит: смещения планов берега друг относительно друга нет, поэтому картина с места глаз неотличима
//  от объёма, а глубину дают размер, свет и воздух. Снимок отражения верен для глаз в (0, eyeY, 0); сдвиг камеры на десятки
//  сантиметров его не ломает, берег далеко.
// =============================================
/**
 * Набор берега shore.glb, по записи на вид предмета: tall и wide высота и ширина в метрах, fir ель, low куст или гряда. Остальное нужно
 * рисованному берегу, который пишет те же предметы на холсте, пока набора нет (_paintShoreSteps): это их устройство из
 * devtools/blender/fishing/shore.py в его же осях (x вправо, y от зрителя, z вверх, метры). Поменял модель в shore.py: поправь и здесь,
 * иначе рисованный берег разойдётся с настоящим.
 *   spruce  ель из ярусов: [рост, радиус нижнего яруса, сколько ярусов, голый ствол, с какого яруса хвоя светлая, увод макушки x, y]
 *   stem    ствол: [высота, радиус внизу, радиус вверху, краска, увод верха x, y]
 *   limbs   сучья: [x, y, z начала, середины и конца], радиус от 0,33 до 0,16
 *   balls   шары кроны: [x, y, z центра, радиусы x, y, z, краска, с какой доли радиуса вниз от центра идёт тёмный низ (0: его нет)]
 *   domes   комья от земли: [x, y, радиусы x, y, высота, краска, есть ли тёмное подножие]
 *   tiers   отдельные еловые ярусы: [x, y, низ, верх, радиус]
 */
const FISHING_WATER3D_KIT = {
    spruce_a: { tall: 13.6, wide: 5.2, fir: true, spruce: [13.6, 2.7, 5, 1.5, 9, 0, 0] },
    spruce_b: { tall: 10.6, wide: 6.2, fir: true, spruce: [10.6, 3.1, 4, 1.1, 3, 0, 0] },
    spruce_c: { tall: 9, wide: 4.8, fir: true, spruce: [9, 2.3, 4, 1.4, 2, 0.55, 0.2] },
    tree_a: {
        tall: 7.85, wide: 6.6, stem: [3.7, 0.38, 0.25, 'trunk', 0, 0],
        balls: [[0, 0, 4.85, 2.9, 2.8, 2.6, 'leaf', 0.81], [1.755, 0.959, 4.1, 1.5, 1.5, 1.35, 'leaf', 0.71], [-1.876, 1.149, 4.75, 1.6, 1.6, 1.44, 'leaf', 0.71],
            [-0.044, -1.9, 4.4, 1.4, 1.4, 1.26, 'leaf', 0.71], [0.7, 0.4, 6.6, 1.7, 1.6, 1.25, 'lit', 0], [-1.1, -0.7, 6.1, 1.4, 1.4, 1.1, 'lit', 0]],
    },
    tree_b: {
        tall: 9.3, wide: 10.9, stem: [3, 0.5, 0.36, 'trunk', 0, 0],
        limbs: [[0, 0, 2.5, -1.2, 0.15, 4.2, -2.4, 0.3, 5.4], [0, 0, 2.5, 1.15, -0.25, 4.2, 2.3, -0.5, 5.7]],
        balls: [[-2.7, 0.3, 6.2, 2.9, 2.5, 1.9, 'leaf', 0.71], [2.5, -0.6, 6.5, 2.8, 2.5, 2, 'leaf', 0.71], [0, 1, 7.1, 2.6, 2.4, 1.9, 'leaf', 0.71],
            [-1.6, -0.9, 8, 1.9, 1.7, 1.2, 'lit', 0], [1.9, 0.6, 8.2, 1.7, 1.6, 1.1, 'lit', 0]],
    },
    tree_c: {
        tall: 11.3, wide: 3.9, stem: [6.6, 0.27, 0.15, 'birch', 0.35, 0.1],
        balls: [[0.25, 0, 6.3, 1.9, 1.8, 2, 'leaf', 0.71], [0.5, 0.15, 8.4, 1.7, 1.6, 2, 'lit', 0], [0.3, -0.1, 10, 1.15, 1.1, 1.3, 'lit', 0]],
    },
    bush_a: { tall: 1.45, wide: 4.2, low: true, domes: [[0, 0, 1.5, 1.35, 1.45, 'leaf', 1], [1.2, 0.45, 1, 0.95, 1, 'lit', 1], [-1.1, -0.5, 0.95, 0.85, 0.8, 'leaf', 1]] },
    bush_b: {
        tall: 2.05, wide: 5.2, low: true,
        domes: [[0, 0, 1.65, 1.5, 2.05, 'leaf', 1], [1.55, -0.3, 1.15, 1.05, 1.4, 'lit', 1], [-1.45, 0.5, 1.25, 1.1, 1.5, 'leaf', 1], [0.25, 1.2, 0.95, 0.9, 1, 'spruce', 1]],
    },
    grove: {
        tall: 13, wide: 30.6, low: true,
        domes: [[-11.5, 1.3, 3.6, 2.7, 9, 'leaf', 0], [-7, 1.3, 3.9, 2.7, 10.4, 'lit', 0], [-2.5, 1.3, 3.5, 2.7, 8.6, 'leaf', 0], [2, 1.3, 3.8, 2.7, 10, 'leaf', 0],
            [6.5, 1.3, 3.6, 2.7, 8.8, 'lit', 0], [11, 1.3, 3.7, 2.7, 9.6, 'leaf', 0], [-9.4, -1.5, 3.2, 2.5, 6.4, 'leaf', 1], [-4.7, -1.5, 3.3, 2.5, 7.4, 'leaf', 1],
            [0, -1.5, 3.1, 2.5, 6, 'lit', 1], [4.6, -1.5, 3.3, 2.5, 7.2, 'leaf', 1], [9.3, -1.5, 3.2, 2.5, 6.2, 'leaf', 1], [-13.6, 0, 1.9, 2.3, 5, 'leaf', 0], [13.4, 0, 1.9, 2.3, 5, 'leaf', 0]],
        tiers: [[-12.2, 2, 5.6, 9.4, 2.2], [-12.2, 2, 7.8, 11.6, 1.364], [-4.6, 2.2, 7, 10.8, 2.4], [-4.6, 2.2, 9.2, 13, 1.488],
            [3.9, 1.8, 5.4, 9.2, 2.1], [3.9, 1.8, 7.6, 11.4, 1.302], [9.6, 2.1, 6.6, 10.4, 2.3], [9.6, 2.1, 8.8, 12.6, 1.426]],
    },
};
// Краски набора, те же, что в shore.py: заливка и цветная тень. Настоящий берег читает их из файла набора, рисованный отсюда
const FISHING_WATER3D_PAINTS = {
    spruce: ['#1f9c58', '#0f6b52'], leaf: ['#3dbb4e', '#1b8552'], lit: ['#8be05a', '#3fae52'],
    under: ['#0f7a52', '#0a5a48'], trunk: ['#a8693a', '#74432c'], birch: ['#f6ecd0', '#c2c2a6'],
};
// Рисованный берег это картина настоящего на холсте. span: на сколько радиан в каждую сторону от −Z она написана: камера видит не дальше
// 35° (0,61 радиана), за краем картина повторяется зеркально. size: холст на полном качестве, где картина живёт около секунды, пока
// не встал настоящий берег: точка холста на точку экрана плотности 3 в покое. sizeLite: на упрощённом, где плотность холста игры 1:
// две точки холста на точку экрана в покое и чуть больше одной на полном наезде. Стороны подобраны так, чтобы точка холста была почти
// квадратной (высота картины look.silMax метров на круге far). Холст пишется один раз на страницу, в первом кадре, и чем он крупнее,
// тем дольше
const FISHING_WATER3D_PAINT = { span: 0.72, size: [1536, 288], sizeLite: [1024, 192] };
// Воздух по планам берега, от ближнего к грядам на холмах: на сколько дымка гуще той, что положена по расстоянию. Планы расходятся
// по тону сильнее, чем в жизни, как на рисованном заднике: опушка сочная, лес за ней светлее
const FISHING_WATER3D_PLAN_AIR = [0, 0.07, 0.14, 0.17];

class FishingWater3DShore {
    /**
     * Рисованный берег для шейдеров неба, облаков и воды (uSil). В конструкторе качество ещё не известно, а от него зависит размер
     * картины: здесь отдаётся пустой прозрачный рисунок, а сама картина пишется и встаёт на его место в первом кадре, см. _hangShore
     */
    _silhouetteTexture() {
        return this._blankTexture();
    }

    /**
     * Картина берега встаёт на место пустого рисунка. Зовётся из первого кадра перед отрисовкой воды, небо и облака рисуются после неё.
     * Холст пишется один раз на страницу: при повторном входе в игру берётся готовый. Картина своя у каждого качества (размер
     * и посадка кромки, см. _paintShoreSteps): сменилось качество воды, в ближайшем кадре она пишется заново, а прежняя отдаётся
     */
    _hangShore() {
        const steps = this._hangShoreSteps();
        while (!steps.next().done);
    }

    /**
     * То же по шагам: картина пишется по предмету, см. _paintShoreSteps. Так её ведёт прогрев перед первым кадром (settle): на телефоне
     * картина стоит десятки миллисекунд и раньше целиком приходилась на первый кадр озера
     */
    *_hangShoreSteps() {
        this.shorePainted = this.quality;
        const { THREE } = this;
        const look = this.look;
        const full = this.quality === 'full';
        const [wide, high] = full ? FISHING_WATER3D_PAINT.size : FISHING_WATER3D_PAINT.sizeLite;
        const key = [look.shoreSeed, look.sunAzimuth, look.world.eye, look.silMax, wide, high].join('|');
        try {
            let kept = FishingWater3D.shoreKept;
            if (!kept || kept.key !== key) {
                const from = performance.now();
                const canvas = document.createElement('canvas');
                canvas.width = wide;
                canvas.height = high;
                yield* this._paintShoreSteps(canvas, full);
                if (this.dead) return;
                kept = { key, canvas };
                FishingWater3D.shoreKept = kept;
                this.shoreMs.paint = performance.now() - from;
            }
            const texture = new THREE.CanvasTexture(kept.canvas);
            texture.wrapS = THREE.MirroredRepeatWrapping;
            texture.wrapT = THREE.ClampToEdgeWrapping;
            // Краски холста уже умножены на непрозрачность, такими и уходят в шейдер: у края крон нет тёмной каймы
            texture.premultiplyAlpha = true;
            texture.magFilter = THREE.LinearFilter;
            texture.minFilter = THREE.LinearMipmapLinearFilter;
            const before = this.shoreArt;
            this.shoreArt = this._keep(texture);
            this.uniforms.uSil.value = texture;
            if (before) {
                const at = this.textures.indexOf(before);
                if (at >= 0) this.textures.splice(at, 1);
                before.dispose();
            }
        } catch (error) {
            console.warn('[FishingWater3D] рисованный берег не написан:', error);
        }
    }

    /**
     * Картина настоящего берега на холсте: та же земля и те же предметы расстановки (_shorePlan) на тех же местах, как они видны от глаз:
     * по ширине азимут, по высоте высота над водой на круге радиусом far. Камера с места не сходит, поэтому картина совпадает
     * с настоящим берегом очертаниями и он проявляется на её месте. Предметы пишутся от дальних к ближним из своих частей
     * (FISHING_WATER3D_KIT), повёрнутых так же, как стоит экземпляр. Свет, воздух и тепло у солнца считаются теми же формулами, что
     * в материале настоящего берега (_shoreMaterial): две ступени, граница света на шаре идёт по тому же кругу.
     * Вода в сцене круг радиусом far, а настоящий берег везде ближе: его кромка на вид ниже края воды, и низ картины
     * вода закрывает. exact (полное качество, картина живёт, пока грузится набор): всё стоит точно на своих местах, низ пляжа
     * скрыт, зато настоящий берег проявляется без сдвига. Иначе (упрощённое качество, картина навсегда) берег поднят так, чтобы
     * кромка легла ровно на край воды: пляж виден целиком по всему берегу.
     * Генератор: yield после каждой полосы земли и каждого предмета, картина от этого не меняется
     */
    *_paintShoreSteps(canvas, exact) {
        const look = this.look, t = this.tones, clamp = FishingWater3D.clamp;
        const W = canvas.width, H = canvas.height, whole = Math.PI * 2;
        // Тысячи мелких многоугольников быстрее пишутся на процессоре, чем видеочипом: холст просится в памяти, а не на видеочипе
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const { span } = FISHING_WATER3D_PAINT;
        const eye = look.world.eye, far = look.far, top = look.silMax;
        const light = this.uniforms.uShoreLight.value, sun = this.sunDir;
        const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
        const css = c => `rgb(${Math.round(255 * Math.min(1, c[0]))},${Math.round(255 * Math.min(1, c[1]))},${Math.round(255 * Math.min(1, c[2]))})`;
        // Цвет точки берега, каким его даёт материал настоящего: воздух по расстоянию и плану, тепло в стороне солнца
        const seen = (colour, az, r, y, clear) => {
            const dist = Math.hypot(r, y - eye);
            const aired = mix(colour, t.air, 1 - Math.exp(-dist * look.air) * clear);
            const glow = Math.max(0, (Math.sin(az) * r * sun.x + (y - eye) * sun.y - Math.cos(az) * r * sun.z) / dist);
            return mix(aired, t.sunHalo, 0.36 * glow ** 70 + 0.07 * glow ** 9);
        };
        const px = az => (az / (2 * span) + 0.5) * W;
        const lift = az => (exact ? 0 : eye * (far / this._shoreRadius(az) - 1));
        const py = (y, r, az) => H * (1 - (eye + (y - eye) * far / r + lift(az)) / top);
        const fill = (points, ink) => {
            if (points.length < 6) return;
            ctx.fillStyle = ink;
            ctx.beginPath();
            ctx.moveTo(points[0], points[1]);
            for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
            ctx.closePath();
            ctx.fill();
        };

        // Земля: полосы от гребня холмов к воде, ближняя ложится поверх дальней. Полоса закрашивает место от своего верхнего края
        // до верхнего края полосы через одну: с запасом под соседнюю, швов между ними нет, а всю картину до низа каждая не красит.
        // Краска полосы меняется по азимуту (воздух, солнце, поляна под ним). Меньше нуля в списке: край пляжа
        const columns = W >> 4;
        const inlands = [150, 128, 108, 90, 73, 58, 45, 34, 25, 17, 11, 6.5, 3.4, -1];
        const inlandAt = (k, beach) => (k >= inlands.length ? 0 : inlands[k] < 0 ? beach : inlands[k]);
        const edges = [];
        for (let k = 0; k < inlands.length; k++) {
            const line = [];
            for (let i = 0; i <= columns; i++) {
                const az = (i / columns - 0.5) * 2 * span;
                const r = this._shoreRadius(az) + inlandAt(k, this._beach(az));
                line.push(px(az), py(this._land(az, r), r, az));
            }
            edges.push(line);
            yield;
        }
        for (let k = 0; k < inlands.length; k++) {
            const paint = ctx.createLinearGradient(0, 0, W, 0);
            for (let i = 0; i <= columns; i += 4) {
                const az = (i / columns - 0.5) * 2 * span;
                const beach = this._beach(az), mid = (inlandAt(k, beach) + inlandAt(k + 1, beach)) / 2, r = this._shoreRadius(az) + mid;
                paint.addColorStop(i / columns, css(seen(this._groundPaint(mid, this._sunGap(az), k === inlands.length - 1)[0], az, r, this._land(az, r), 1)));
            }
            const line = edges[k].slice(), below = edges[k + 2];
            if (below) for (let i = below.length - 2; i >= 0; i -= 2) line.push(below[i], below[i + 1] + 1);
            else line.push(W, H, 0, H);
            fill(line, paint);
            yield;
        }

        // Кроны и комья пишутся многоугольниками: у настоящих грани, а не гладкий шар. Формы в единичном круге, y вверх
        const SIDES = 9, step = whole / SIDES;
        const rim = (phase) => {
            const out = [];
            for (let k = 0; k < SIDES; k++) out.push(Math.cos(phase + k * step), Math.sin(phase + k * step));
            return out;
        };
        // Где край многоугольника в направлении a, в долях радиуса
        const reach = (a, phase) => Math.cos(step / 2) / Math.cos((((a - phase) % step) + step) % step - step / 2);
        // Отсечь многоугольник прямой: остаётся часть, где nx * x + ny * y не меньше level
        const cut = (points, nx, ny, level) => {
            const out = [], count = points.length / 2;
            for (let i = 0; i < count; i++) {
                const j = (i + 1) % count;
                const ax = points[i * 2], ay = points[i * 2 + 1], bx = points[j * 2], by = points[j * 2 + 1];
                const da = nx * ax + ny * ay - level, db = nx * bx + ny * by - level;
                if (da >= 0) out.push(ax, ay);
                if ((da >= 0) !== (db >= 0)) out.push(ax + (bx - ax) * da / (da - db), ay + (by - ay) * da / (da - db));
            }
            return out;
        };
        // Освещённая часть шара, как её видно: граница света это круг на шаре (тот же порог, что в шейдере), с места зрителя дуга эллипса;
        // от её концов контур идёт по краю многоугольника через сторону света. lu, lv, ld: свет вправо, вверх и к зрителю. По краю светлая
        // часть чуть шире контура (over): иначе из-под её сглаженного края выглядывает тёмная кайма теневой заливки под ней
        const over = 1.04;
        const bright = (phase, lu, lv, ld) => {
            const flat = Math.hypot(lu, lv) || 1e-6, edge = -0.08, wide = Math.sqrt(1 - edge * edge);
            const ux = lv / flat, uy = -lu / flat, bx = -ld * lu / flat, by = -ld * lv / flat;
            const out = [];
            for (let k = 0; k <= 4; k++) {
                const a = Math.PI * k / 4;
                let x = edge * lu + wide * (Math.cos(a) * ux + Math.sin(a) * bx), y = edge * lv + wide * (Math.cos(a) * uy + Math.sin(a) * by);
                if (k === 0 || k === 4) {
                    const size = over * reach(Math.atan2(y, x), phase) / Math.hypot(x, y);
                    x *= size;
                    y *= size;
                }
                out.push(x, y);
            }
            const from = Math.atan2(out[9], out[8]), sweep = (((from - Math.atan2(out[1], out[0])) % whole) + whole) % whole;
            const corners = [];
            for (let k = 0; k < SIDES; k++) {
                const a = phase + k * step, off = (((from - a) % whole) + whole) % whole;
                if (off > 0.001 && off < sweep - 0.001) corners.push([off, a]);
            }
            corners.sort((a, b) => a[0] - b[0]);
            for (const corner of corners) out.push(over * Math.cos(corner[1]), over * Math.sin(corner[1]));
            return out;
        };

        const inks = {};
        for (const [name, pair] of Object.entries(FISHING_WATER3D_PAINTS)) inks[name] = pair.map(FishingWater3D.rgb);
        // Во сколько раз метр по высоте на холсте длиннее метра по ширине
        const squash = (H * far / top) / (W / (2 * span));
        const order = this._shorePlan().slice().sort((a, b) => b.r - a.r);
        for (const item of order) {
            const kit = FISHING_WATER3D_KIT[item.kind];
            const { az, r } = item;
            // За краем холста предмет не пишется
            if (Math.abs(az) - kit.wide * item.scale * 0.7 / r > span) continue;
            const grow = item.scale, sx = W / (2 * span) / r * grow, sy = H * far / r / top * grow * item.tall;
            const x0 = px(az), y0 = py(item.y, r, az), ground = py(item.y + item.sink, r, az);
            // Поворот экземпляра и азимут, под которым он виден, складываются: across вправо на холсте, toward к зрителю
            const turn = item.turn + az, cos = Math.cos(turn), sin = Math.sin(turn);
            const across = (x, y) => x * cos - y * sin, toward = (x, y) => -(x * sin + y * cos);
            const lu = light.x * Math.cos(az) + light.z * Math.sin(az), lv = light.y, ld = light.z * Math.cos(az) - light.x * Math.sin(az);
            const clear = 1 - FISHING_WATER3D_PLAN_AIR[item.plan];
            // Краска части на высоте high метров модели: [на свету, в тени]
            const ink = (name, high) => inks[name].map(c => css(seen([c[0] * item.tint[0], c[1] * item.tint[1], c[2] * item.tint[2]], az, r, item.y + high * grow * item.tall, clear)));
            const draw = (shape, cx, cy, rx, ry, colour) => {
                const points = [];
                for (let i = 0; i < shape.length; i += 2) points.push(cx + shape[i] * rx, cy - shape[i + 1] * ry);
                fill(points, colour);
            };
            // С какой стороны тень на стволе и ярусе и где на ярусе её граница, в долях полуширины от оси: скат яруса наклонён примерно на 30°
            const dark = lu < 0 ? 1 : -1;
            let facing = Math.atan2(ld, -Math.abs(lu));
            if (facing < 0) facing += whole;
            const lit = Math.acos(clamp((-0.08 - 0.5 * lv) / (0.87 * (Math.hypot(lu, ld) || 1e-6)), -1, 1));
            const border = facing - lit > 0 ? Math.cos(Math.min(Math.PI, facing - lit)) : 1;

            const stem = (tall, low, high, name, lx, ly) => {
                const lean = across(lx, ly) * sx, head = y0 - tall * sy, a = low * sx, b = high * sx;
                const [sunny, shady] = ink(name, tall * 0.4);
                fill([x0 - a, ground, x0 + a, ground, x0 + lean + b, head, x0 + lean - b, head], sunny);
                fill([x0 + dark * a * 0.15, ground, x0 + dark * a, ground, x0 + lean + dark * b, head, x0 + lean + dark * b * 0.15, head], shady);
            };
            const limb = (p) => {
                const xs = [x0 + across(p[0], p[1]) * sx, x0 + across(p[3], p[4]) * sx, x0 + across(p[6], p[7]) * sx];
                const ys = [y0 - p[2] * sy, y0 - p[5] * sy, y0 - p[8] * sy], w = [0.33 * sx, 0.245 * sx, 0.16 * sx];
                const [sunny, shady] = ink('trunk', p[5]);
                fill([xs[0] - w[0], ys[0], xs[1] - w[1], ys[1], xs[2] - w[2], ys[2], xs[2] + w[2], ys[2], xs[1] + w[1], ys[1], xs[0] + w[0], ys[0]], sunny);
                const e = dark * 0.15, f = dark;
                fill([xs[0] + w[0] * e, ys[0], xs[1] + w[1] * e, ys[1], xs[2] + w[2] * e, ys[2], xs[2] + w[2] * f, ys[2], xs[1] + w[1] * f, ys[1], xs[0] + w[0] * f, ys[0]], shady);
            };
            const ball = (x, y, z, rx, ry, rz, name, foot, phase) => {
                const cx = x0 + across(x, y) * sx, cy = y0 - z * sy, wide = Math.hypot(rx * cos, ry * sin) * sx, high = rz * sy;
                const [sunny, shady] = ink(name, z);
                const outline = rim(phase);
                draw(outline, cx, cy, wide, high, shady);
                draw(bright(phase, lu, lv, ld), cx, cy, wide, high, sunny);
                if (foot) draw(cut(outline, 0, -1, foot), cx, cy, wide, high, ink('under', z - rz)[1]);
            };
            const dome = (x, y, rx, ry, tall, name, foot, phase) => {
                const cx = x0 + across(x, y) * sx, wide = Math.hypot(rx * cos, ry * sin) * sx, high = tall * sy, floor = (y0 - ground) / high;
                const [sunny, shady] = ink(name, tall * 0.5);
                const outline = cut(rim(phase), 0, 1, floor), sunlit = cut(bright(phase, lu, lv, ld), 0, 1, floor);
                draw(outline, cx, y0, wide, high, shady);
                draw(sunlit, cx, y0, wide, high, sunny);
                if (!foot) return;
                const [low, lowShady] = ink('under', 0);
                draw(cut(outline, 0, -1, -floor - 0.16), cx, y0, wide, high, lowShady);
                draw(cut(sunlit, 0, -1, -floor - 0.16), cx, y0, wide, high, low);
            };
            const tier = (xa, ya, xb, yb, z0, z1, radius, name) => {
                const ca = x0 + across(xa, ya) * sx, cb = x0 + across(xb, yb) * sx, cm = (ca + cb) / 2;
                const low = y0 - z0 * sy, high = y0 - z1 * sy, waist = low + (high - low) * 0.42, half = radius * sx;
                const [sunny, shady] = ink(name, (z0 + z1) / 2);
                // Ярус выше глаз: снизу видно его тёмное дно
                const drop = half * squash * (item.y + z0 * grow * item.tall - eye) / r;
                if (drop > 0) fill([ca - half, low, ca - half * 0.7, low + drop * 0.7, ca, low + drop, ca + half * 0.7, low + drop * 0.7, ca + half, low], ink('under', z0)[1]);
                fill([cb, high, cm + half * 0.5, waist, ca + half, low, ca - half, low, cm - half * 0.5, waist], sunny);
                if (border < 0.98) fill([cb, high, cm + dark * half * 0.5, waist, ca + dark * half, low, ca + dark * half * Math.min(1, border + 0.1), low, cm + dark * half * 0.5 * (border - 0.08), waist], shady);
            };

            if (kit.spruce) {
                const [tall, radius, tiers, trunk, young, lx, ly] = kit.spruce;
                const each = (tall - trunk) / tiers;
                stem(trunk + each * 0.7, radius * 0.12, radius * 0.085, 'trunk', 0, 0);
                for (let i = 0; i < tiers; i++) {
                    const f = i / tiers, z0 = trunk + each * i, z1 = i === tiers - 1 ? tall : z0 + each * 1.75, g = Math.min(1, (z1 - trunk) / (tall - trunk));
                    tier(lx * f * f, ly * f * f, lx * g * g, ly * g * g, z0, z1, radius * (1 - 0.72 * f), i >= young ? 'leaf' : 'spruce');
                }
            }
            if (kit.stem) stem(...kit.stem);
            if (kit.limbs) for (const part of kit.limbs) limb(part);
            // Шары, комья и ярусы предмета от дальних к ближним
            const solid = [];
            if (kit.tiers) for (const p of kit.tiers) solid.push([toward(p[0], p[1]), () => tier(p[0], p[1], p[0], p[1], p[2], p[3], p[4], 'spruce')]);
            if (kit.balls) kit.balls.forEach((p, i) => solid.push([toward(p[0], p[1]), () => ball(p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7], item.tone * 6 + i * 1.7)]));
            if (kit.domes) kit.domes.forEach((p, i) => solid.push([toward(p[0], p[1]), () => dome(p[0], p[1], p[2], p[3], p[4], p[5], p[6], item.tone * 6 + i * 1.7)]));
            solid.sort((a, b) => a[0] - b[0]);
            for (const part of solid) part[1]();
            yield;
        }
        // Верхняя строка пустая: выше картины шейдер читает её, и там должно быть небо
        ctx.clearRect(0, 0, W, 2);
    }

    /** Краски земли берега: inland метров вглубь от кромки воды, gap насколько место под солнцем (_sunGap), beach это пляж. Ответ [на свету, в тени]. */
    _groundPaint(inland, gap, beach) {
        const t = this.tones;
        if (beach) return [t.beach, t.beachShade];
        const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
        const ease = (from, to) => {
            const k = FishingWater3D.clamp((inland - from) / (to - from), 0, 1);
            return k * k * (3 - 2 * k);
        };
        const far = FishingWater3D.clamp((inland - 8) / 80, 0, 1);
        // Под пологом леса трава в тени: стволы вырастают из тёмной полосы, а не стоят на ярком газоне. Под солнцем поляна светлая
        const under = ease(3.4, 8) * (1 - ease(40, 62)) * (1 - 0.75 * gap);
        return [mix(mix(t.meadow, t.slope, far), t.meadowShade, under), mix(mix(t.meadowShade, t.slopeShade, far), t.slopeShade, under)];
    }

    /**
     * Кромка воды дальнего берега: расстояние от начала координат по азимуту az (радианы от −Z к +X). Со стороны, дальней
     * от солнца, в озеро выходит мыс (до 58 м), по центру берег далеко (около 95 м), за солнцем снова ближе: кромка уходит вдаль
     * наискосок, и деревья на ней разного роста на экране. Формулы берега написаны для солнца справа (мыс слева); когда оно слева,
     * знак азимута в них меняется (this.flip), и весь берег вместе с расстановкой встаёт зеркально
     */
    _shoreRadius(az) {
        const side = az * this.flip;
        const bump = x => Math.exp(-x * x);
        return 95 - 37 * bump((side + 0.42) / 0.27) - 21 * bump((side - 0.64) / 0.3) + 2.5 * Math.sin(side * 7 + 1) + 1.5 * Math.sin(side * 13 + 2);
    }

    /** Насколько азимут попадает в просвет под солнцем, от 0 до 1: там лес и холмы ниже, чтобы низкое солнце было видно. */
    _sunGap(az) {
        const off = (az - this.look.sunAzimuth * Math.PI / 180) / 0.13;
        return Math.exp(-off * off);
    }

    /** Высота земли дальнего берега в точке (азимут, расстояние): до кромки дно, за ней пляж, пологий луг и холмы. */
    _land(az, r) {
        const d = r - this._shoreRadius(az);
        if (d < 0) return Math.max(-1.5, d * 0.3);
        const ease = (from, to) => {
            const t = FishingWater3D.clamp((d - from) / (to - from), 0, 1);
            return t * t * (3 - 2 * t);
        };
        const side = az * this.flip;
        const ridge = (6.5 + 3 * Math.sin(side * 3 + 0.6) + 1.5 * Math.sin(side * 8 + 2.1)) * (1 - 0.62 * this._sunGap(az));
        return 0.55 * ease(0, 3) + 0.018 * Math.max(0, d - 3) + ridge * ease(30, 125);
    }

    /** Ширина пляжа, метры от кромки воды: местами песок широкий, местами трава подходит к самой воде. */
    _beach(az) {
        const side = az * this.flip;
        return FishingWater3D.clamp(1.9 + 1.1 * Math.sin(side * 11 + 0.7) + 0.6 * Math.sin(side * 27 + 2.4), 0.3, 2.9);
    }

    /**
     * Расстановка берега: что, где, какого роста. Планы: 0 ближний (кусты у воды, два ряда деревьев и подлесок между ними),
     * 1 средний (четыре ряда, больше елей), 2 дальний на склоне, 3 гряды леса на холмах. По этому списку ставятся экземпляры
     * набора и по нему же рисуется рисованный берег, поэтому они совпадают. Расставлено только там, куда камера может посмотреть:
     * сектор настоящего берега и запас по сторонам для рисованного.
     * У предмета: kind вид из набора, scale размер, tall во сколько раз он вытянут вверх (у каждого дерева свои пропорции),
     * side азимут в осях берега (солнце справа), остальное место и оттенок
     */
    _shorePlan() {
        if (this.plan) return this.plan;
        const look = this.look;
        const clamp = FishingWater3D.clamp;
        const rnd = FishingWater3D.rng(look.shoreSeed + 3);
        const eye = look.world.eye, sun = look.sunAzimuth * Math.PI / 180;
        const reach = look.shoreSector + 0.26;
        const items = [], rows = [];
        const ease = (from, to, x) => {
            const t = clamp((x - from) / (to - from), 0, 1);
            return t * t * (3 - 2 * t);
        };
        // Где ельник, а где лиственный лес: больше нуля ельник
        const mood = side => Math.sin(side * 9 + 1.3) + 0.6 * Math.sin(side * 17 + 0.4);
        // Поляны: там средние ряды редеют, и за опушкой видно склон холма и дальний лес
        const glade = side => Math.sin(side * 6.3 + 2.1) + 0.5 * Math.sin(side * 14.1 + 0.3) > 0.95;
        const pick = list => list[Math.floor(rnd() * list.length)];
        const size = (from, to) => from + rnd() * (to - from);
        // Под солнцем лес расступается чашей: чем ближе азимут к солнцу, тем ниже макушка, диск с лучами виден целиком
        const room = (az, r) => eye + r * (0.064 + 0.15 * ease(0.05, 0.19, Math.abs(az - sun)));
        // Ствол не встаёт вплотную к стволу соседнего ряда: издалека два ствола рядом читаются как один толстый
        const crowded = (lists, side, r) => lists.some(list => list.some(item => Math.abs(item.side - side) * r < 2.2 && Math.abs(item.r - r) < 22));
        // Два одинаковых лиственных дерева рядом выдают набор: такой же вид ближе семи метров вбок не ставится. Елям можно: ельник из них и состоит
        const twin = (lists, side, r, kind) => !FISHING_WATER3D_KIT[kind].fir && !FISHING_WATER3D_KIT[kind].low && lists.some(list => list.some(item => item.kind === kind && Math.abs(item.side - side) * r < 7));
        const row = (inland, spread, gapMin, gapMax, plan, choose, sink = 0.3) => {
            // Ряд идёт в ту же сторону, что и формулы берега: зеркальный берег получает те же деревья на тех же местах
            const placed = [], before = plan < 3 && sink > 0.2 ? rows.slice(-3) : [];
            let side = -reach + rnd() * 0.02, last = '';
            while (side < reach) {
                const shift = (rnd() - 0.5) * 2 * spread;
                let az = side * this.flip, edge = this._shoreRadius(az), r = edge + inland + shift;
                if (crowded(before, side, r)) {
                    side += 2.4 / edge;
                    az = side * this.flip;
                    edge = this._shoreRadius(az);
                    r = edge + inland + shift;
                }
                let made = choose(side, this._sunGap(az), last);
                // Рядом уже стоит такое же дерево: на этом месте другой вид того же роста
                if (made && twin([placed, ...before], side, r, made[0])) {
                    const other = ['tree_a', 'tree_c', 'spruce_c', 'tree_b', 'spruce_b'].filter(kind => !twin([placed, ...before], side, r, kind));
                    made[1] *= FISHING_WATER3D_KIT[made[0]].tall / FISHING_WATER3D_KIT[other[0]].tall;
                    made[0] = other[0];
                }
                const tone = 0.93 + rnd() * 0.14;
                const item = { plan, side, az, r, sink, x: Math.sin(az) * r, z: -Math.cos(az) * r, y: this._land(az, r) - sink, turn: rnd() * Math.PI * 2, tint: [tone * (0.96 + rnd() * 0.08), tone, tone * (0.95 + rnd() * 0.1)], tone: rnd() };
                if (made) {
                    let [kind, scale, tall] = made;
                    const most = (room(az, r) - item.y) / FISHING_WATER3D_KIT[kind].tall;
                    // Не помещается под солнцем: дерево ниже, а совсем не помещается, так на его месте куст
                    if (scale * tall > most) {
                        tall = Math.max(0.86, most / scale);
                        scale = Math.min(scale, most / tall);
                    }
                    if (scale < 0.56 && kind !== 'bush_a' && kind !== 'bush_b') {
                        kind = 'bush_b';
                        scale = size(0.75, 1.05);
                        tall = size(0.85, 1.1);
                        item.y += sink - 0.1;
                        item.sink = 0.1;
                    }
                    last = kind;
                    placed.push(item);
                    items.push(Object.assign(item, { kind, scale, tall }));
                }
                side += (gapMin + rnd() * (gapMax - gapMin)) / edge;
            }
            if (plan < 3 && sink > 0.2) rows.push(placed);
        };
        // Кусты у воды: гуще там, где пляж узкий и трава подходит к воде
        const bush = (side) => (rnd() < 0.92 - 0.22 * this._beach(side * this.flip) ? [pick(['bush_a', 'bush_b', 'bush_a']), size(0.75, 1.12), size(0.85, 1.2)] : null);
        row(2.6, 0.8, 4.5, 9, 0, bush, 0.1);
        const leafy = ['tree_a', 'tree_b', 'tree_a', 'tree_a', 'tree_c', 'spruce_c', 'tree_a'];
        const again = (kind, last, list) => (kind === last && !FISHING_WATER3D_KIT[kind].fir ? pick(list) : kind);
        const near = (side, gap, last) => {
            if (rnd() < 0.06) return null;
            if (gap > 0.5) return rnd() < 0.8 ? [pick(['tree_a', 'tree_a', 'spruce_c', 'bush_b']), size(0.64, 0.86), size(0.9, 1.12)] : null;
            const firs = ['spruce_c', 'spruce_b', 'spruce_c', 'spruce_a', 'tree_a'];
            const list = mood(side) > 0.45 ? firs : leafy;
            const kind = again(pick(list), last, list);
            return [kind, FISHING_WATER3D_KIT[kind].fir ? size(0.66, 1) : size(0.8, 1.04), size(0.9, 1.14)];
        };
        row(5.5, 1.5, 5, 8, 0, near);
        // Подлесок: кусты между первым и вторым рядом закрывают подножия стволов
        row(8.2, 1.4, 5.5, 11, 0, () => (rnd() < 0.6 ? [pick(['bush_b', 'bush_a', 'bush_b']), size(0.9, 1.18), size(0.85, 1.1)] : null), 0.1);
        row(11, 2.5, 5, 8, 0, near);
        const mid = (side, gap, last) => {
            if (glade(side) && gap < 0.3 && rnd() < 0.85) return null;
            if (gap > 0.5) return [pick(['tree_a', 'tree_b', 'spruce_c', 'tree_a']), size(0.72, 0.92), size(0.9, 1.12)];
            const firs = ['spruce_a', 'spruce_b', 'spruce_a', 'spruce_c', 'spruce_a', 'tree_c'];
            const list = mood(side) > 0.1 ? firs : ['tree_a', 'tree_b', 'tree_a', 'tree_c', 'spruce_b', 'spruce_a'];
            const kind = again(pick(list), last, list);
            return [kind, FISHING_WATER3D_KIT[kind].fir ? size(0.85, 1.3) : size(1, 1.28), FISHING_WATER3D_KIT[kind].fir ? size(0.92, 1.22) : size(0.92, 1.12)];
        };
        row(18, 2.5, 6, 9, 1, mid);
        row(25, 3, 6, 9, 1, mid);
        row(32.5, 3, 6.5, 9.5, 1, mid);
        row(41, 3.5, 7, 10, 1, mid);
        const far = (side, gap) => {
            if (glade(side) && gap < 0.3 && rnd() < 0.45) return null;
            if (gap > 0.5) return [pick(['tree_a', 'spruce_c']), size(0.8, 0.95), size(0.9, 1.1)];
            // Массив один на всю глубину: над ельником силуэт зубчатый, над лиственным лесом округлый, и они чередуются
            const kind = pick(mood(side) > -0.1 ? ['spruce_a', 'spruce_b', 'spruce_a', 'spruce_c', 'spruce_a', 'tree_a'] : ['tree_a', 'tree_b', 'tree_a', 'tree_a', 'spruce_a', 'tree_b']);
            return [kind, FISHING_WATER3D_KIT[kind].fir ? size(1, 1.3) : size(1.15, 1.45), size(0.92, 1.2)];
        };
        row(51, 4, 8, 12, 2, far);
        row(62, 4, 8, 12, 2, far);
        row(74, 5, 8, 12, 2, far);
        const ridge = (_side, gap) => (gap > 0.45 ? null : ['grove', size(0.9, 1.15), size(0.9, 1.15)]);
        row(92, 4, 22, 26, 3, ridge, 0.6);
        row(114, 4, 22, 26, 3, ridge, 0.6);
        // Гряда стоит длиной поперёк взгляда
        for (const item of items) if (item.kind === 'grove') item.turn = -item.az + (item.tone - 0.5) * 0.3;
        // Берёза прямо за кроной ближнего лиственного дерева видна одним белым стволом, как шест: на её месте встаёт ель того же роста
        for (const item of items) {
            if (item.kind !== 'tree_c') continue;
            const behind = items.some(other => (other.kind === 'tree_a' || other.kind === 'tree_b') && other.r < item.r && item.r - other.r < 14
                && Math.abs(other.side - item.side) * item.r < FISHING_WATER3D_KIT[other.kind].wide * other.scale * 0.5);
            if (!behind) continue;
            item.scale *= FISHING_WATER3D_KIT.tree_c.tall / FISHING_WATER3D_KIT.spruce_c.tall;
            item.kind = 'spruce_c';
        }
        this.plan = items;
        return items;
    }

    /**
     * Набор берега из разобранного glb: у каждого предмета все его сетки слиты в одну геометрию, а краски материалов (fill и shade
     * из extras) ушли в атрибуты вершин. На вид дерева выходит один вызов отрисовки с одним материалом.
     * Генератор: шаг на сетку предмета, ответ готовый набор, см. _shoreSteps
     */
    *_kitSteps(root) {
        const { THREE } = this;
        const kit = new Map();
        const point = new THREE.Vector3(), matrix = new THREE.Matrix4(), turn = new THREE.Matrix3();
        const hex = /^#[0-9a-f]{6}$/i;
        root.updateMatrixWorld(true);
        for (const name of Object.keys(FISHING_WATER3D_KIT)) {
            const node = root.getObjectByName(name);
            if (!node) continue;
            const back = node.matrixWorld.clone().invert();
            const position = [], normal = [], fill = [], shade = [], index = [];
            const meshes = [];
            node.traverse((mesh) => {
                if (mesh.isMesh && mesh.geometry?.attributes.position) meshes.push(mesh);
            });
            for (const mesh of meshes) {
                yield;
                const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
                const hints = material?.userData ?? {};
                const paint = FishingWater3D.rgb(hex.test(hints.fill) ? hints.fill : `#${material?.color?.getHexString?.() ?? '4cc24a'}`);
                const dark = hex.test(hints.shade) ? FishingWater3D.rgb(hints.shade) : [paint[0] * 0.6, paint[1] * 0.68, paint[2] * 0.78];
                matrix.multiplyMatrices(back, mesh.matrixWorld);
                turn.getNormalMatrix(matrix);
                const from = position.length / 3;
                const places = mesh.geometry.attributes.position, normals = mesh.geometry.attributes.normal;
                for (let i = 0; i < places.count; i++) {
                    point.fromBufferAttribute(places, i).applyMatrix4(matrix);
                    position.push(point.x, point.y, point.z);
                    if (normals) point.fromBufferAttribute(normals, i).applyMatrix3(turn).normalize();
                    else point.set(0, 1, 0);
                    normal.push(point.x, point.y, point.z);
                    fill.push(paint[0], paint[1], paint[2]);
                    shade.push(dark[0], dark[1], dark[2]);
                }
                const order = mesh.geometry.index;
                const count = order ? order.count : places.count;
                for (let i = 0; i < count; i++) index.push(from + (order ? order.getX(i) : i));
            }
            if (!index.length) continue;
            yield;
            const geometry = this._geometry(new THREE.BufferGeometry());
            geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
            geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
            geometry.setAttribute('aFill', new THREE.Float32BufferAttribute(fill, 3));
            geometry.setAttribute('aShade', new THREE.Float32BufferAttribute(shade, 3));
            geometry.setIndex(index);
            kit.set(name, geometry);
        }
        return kit;
    }

    /**
     * Материал берега, в манере улова: две ступени света с жёсткой границей, светлая сторона краской fill, теневая цветной
     * тенью shade. Поверх воздух: чем дальше точка, тем она светлее и голубее, а в стороне солнца ещё и теплее.
     * uShoreIn: проявление на месте рисованного берега россыпью точек. uBake: идёт снимок отражения, подводное в него не идёт
     */
    _shoreMaterial(tinted) {
        const u = this.uniforms;
        return this._material({
            uniforms: { uShoreLight: u.uShoreLight, uSunDir: u.uSunDir, uShoreIn: u.uShoreIn, uBake: u.uBake },
            defines: tinted ? { FW_TINT: 1 } : {},
            vertexShader: `
attribute vec3 aFill;
attribute vec3 aShade;
#ifdef FW_TINT
attribute vec4 aTint;
#endif
varying vec3 vFill;
varying vec3 vShade;
varying vec3 vNormal;
varying vec3 vWorld;
varying float vClear;
void main() {
    vec4 local = vec4(position, 1.0);
    vec3 n = normal;
#ifdef USE_INSTANCING
    local = instanceMatrix * local;
    // Дерево вытянуто вверх по-своему: нормаль делится на квадраты растяжения по осям, иначе свет на нём плывёт
    mat3 grow = mat3(instanceMatrix);
    n = grow * (n / vec3(dot(grow[0], grow[0]), dot(grow[1], grow[1]), dot(grow[2], grow[2])));
#endif
    vec4 world = modelMatrix * local;
    vWorld = world.xyz;
    vNormal = mat3(modelMatrix) * n;
    vFill = aFill;
    vShade = aShade;
    vClear = 1.0;
#ifdef FW_TINT
    vFill *= aTint.rgb;
    vShade *= aTint.rgb;
    vClear -= aTint.a;
#endif
    gl_Position = projectionMatrix * viewMatrix * world;
}`,
            fragmentShader: `
${this._glslTones()}
${this._glslNumbers()}
uniform vec3 uShoreLight;
uniform vec3 uSunDir;
uniform float uShoreIn;
uniform float uBake;
varying vec3 vFill;
varying vec3 vShade;
varying vec3 vNormal;
varying vec3 vWorld;
varying float vClear;
void main() {
    float d = dot(normalize(vNormal), uShoreLight) + 0.08;
    float lit = smoothstep(-0.5, 0.5, d / max(fwidth(d), 0.0001));
    if (uBake > 0.5) {
        if (vWorld.y < 0.0) discard;
    } else if (uShoreIn < 0.999) {
        // Россыпь сдвигается с каждым кадром проявления: глаз складывает кадры в ровное проявление, а стоячая штриховка не видна
        float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uShoreIn * 617.0, vec2(0.06711056, 0.00583715))));
        if (grain >= uShoreIn) discard;
    }
    vec3 col = mix(vShade, vFill, lit);
    vec3 ray = vWorld - cameraPosition;
    float far = length(ray);
    col = mix(col, T_air, 1.0 - exp(-far * FW_AIR) * vClear);
    float glow = max(dot(ray / far, uSunDir), 0.0);
    col = mix(col, T_sunHalo, 0.36 * pow(glow, 70.0) + 0.07 * pow(glow, 9.0));
    gl_FragColor = vec4(col, 1.0);
}`,
        });
    }

    /**
     * Берег из набора: земля одной сеткой и по одному InstancedMesh на вид дерева. Стоит скрытым, пока не собраны шейдеры.
     * Генератор: сетка земли полосами, дальше шаг на вид дерева, см. _shoreSteps. Ряд случайных чисел тот же, берег выходит прежним
     */
    *_shoreBuildSteps(kit) {
        const { THREE } = this;
        const look = this.look;
        const rnd = FishingWater3D.rng(look.shoreSeed + 5);
        const shore = new THREE.Group();
        shore.name = 'shore';
        shore.visible = false;

        // Земля: полосы по азимуту от дна перед кромкой до гребня холмов. Грани плоские, у каждой своя краска по тому, что на ней.
        // Кольца считаются от кромки воды вглубь берега, метры; четвёртое и пятое идут по ширине пляжа (его середина и край):
        // граница песка и травы лежит на рёбрах сетки и выходит ровной линией
        const sector = look.shoreSector + 0.14;
        const steps = Math.round(sector * 105);
        const rings = [-5, -1.5, 0, 0, 0, 3.4, 6.5, 11, 17, 25, 34, 45, 58, 73, 90, 108, 128, 150];
        const sand = 4;
        const grid = [];
        for (let i = 0; i <= steps; i++) {
            if ((i & 7) === 0) yield;
            const line = [];
            for (let j = 0; j < rings.length; j++) {
                const inner = i > 0 && i < steps && j > sand + 1 && j < rings.length - 1;
                const az = this.flip * (-sector + (i + (inner ? (rnd() - 0.5) * 0.6 : 0)) / steps * sector * 2);
                const beach = this._beach(az);
                const inland = j === sand ? beach : j === sand - 1 ? beach * 0.45 : rings[j] + (inner ? (rnd() - 0.5) * 0.3 * (rings[j + 1] - rings[j]) : 0);
                const r = this._shoreRadius(az) + inland;
                line.push([Math.sin(az) * r, this._land(az, r) + (inner ? (rnd() - 0.5) * 0.4 : 0), -Math.cos(az) * r, inland, this._sunGap(az)]);
            }
            grid.push(line);
        }
        const position = [], normal = [], fill = [], shade = [];
        const face = (a, b, c, beach) => {
            const tone = 0.975 + rnd() * 0.05;
            const [paint, dark] = this._groundPaint((a[3] + b[3] + c[3]) / 3, (a[4] + b[4] + c[4]) / 3, beach);
            const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
            let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
            const size = Math.hypot(nx, ny, nz) || 1;
            if (ny < 0) {
                nx = -nx; ny = -ny; nz = -nz;
            }
            for (const corner of [a, b, c]) {
                position.push(corner[0], corner[1], corner[2]);
                normal.push(nx / size, ny / size, nz / size);
                fill.push(paint[0] * tone, paint[1] * tone, paint[2] * tone);
                shade.push(dark[0] * tone, dark[1] * tone, dark[2] * tone);
            }
        };
        for (let i = 0; i < steps; i++) {
            if ((i & 7) === 0) yield;
            for (let j = 0; j < rings.length - 1; j++) {
                const a = grid[i][j], b = grid[i + 1][j], c = grid[i + 1][j + 1], d = grid[i][j + 1];
                face(a, b, c, j < sand);
                face(a, c, d, j < sand);
            }
        }
        yield;
        const ground = this._geometry(new THREE.BufferGeometry());
        ground.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
        ground.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
        ground.setAttribute('aFill', new THREE.Float32BufferAttribute(fill, 3));
        ground.setAttribute('aShade', new THREE.Float32BufferAttribute(shade, 3));
        const land = new THREE.Mesh(ground, this._shoreMaterial(false));
        land.material.side = THREE.DoubleSide;
        shore.add(land);
        yield;

        // Деревья: экземпляры по расстановке, только в секторе перед игроком. У каждого свой поворот, рост и оттенок
        const material = this._shoreMaterial(true);
        const groups = new Map();
        yield;
        for (const item of this._shorePlan()) {
            if (Math.abs(item.az) > look.shoreSector || !kit.has(item.kind)) continue;
            if (!groups.has(item.kind)) groups.set(item.kind, []);
            groups.get(item.kind).push(item);
        }
        const at = new THREE.Vector3(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), grow = new THREE.Vector3(), matrix = new THREE.Matrix4();
        let count = 0;
        for (const [kind, list] of groups) {
            yield;
            const geometry = kit.get(kind);
            const tints = new Float32Array(list.length * 4);
            const mesh = new THREE.InstancedMesh(geometry, material, list.length);
            list.forEach((item, i) => {
                matrix.compose(at.set(item.x, item.y, item.z), turn.setFromAxisAngle(up, item.turn), grow.set(item.scale, item.scale * item.tall, item.scale));
                mesh.setMatrixAt(i, matrix);
                tints.set(item.tint, i * 4);
                tints[i * 4 + 3] = FISHING_WATER3D_PLAN_AIR[item.plan];
            });
            geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(tints, 4));
            mesh.instanceMatrix.needsUpdate = true;
            mesh.computeBoundingSphere();
            shore.add(mesh);
            this.shoreMeshes.push(mesh);
            count += list.length;
        }
        this.shore = shore;
        this.shoreCount = count;
        this.group.add(shore);
    }

    /** Набор берега нужен только полному качеству и запрашивается один раз. Не пришёл или не разобрался: остаётся рисованный. */
    _wantShore() {
        if (this.shoreState !== 'idle' || this.dead) return;
        const option = this.shoreOption;
        if (option === false) {
            this.shoreState = 'off';
            return;
        }
        const fail = (error) => {
            if (this.dead) return;
            this.shoreState = 'none';
            console.warn('[FishingWater3D] берег остаётся рисованным:', error);
        };
        // Набор пришёл: берег собирается по шагам. Сборка одним куском на телефоне стоила десятки миллисекунд и приходилась на первые кадры озера.
        // Шаги ведёт сцена кусками между кадрами (options.chore), без неё они идут сразу. after: отдать разобранный файл набора
        const ready = (root, after = null) => {
            if (this.dead) return;
            const steps = this._shoreSteps(root, after);
            if (this.chore) {
                this.chore(steps, fail);
                return;
            }
            try {
                while (!steps.next().done);
            } catch (error) {
                fail(error);
            }
        };
        this.shoreState = 'loading';
        if (option && option.isObject3D) {
            // Готовый набор (стенд): не внутри конструктора, вода ещё не отдана сцене
            Promise.resolve().then(() => ready(option));
            return;
        }
        const Loader = this.THREE.GLTFLoader;
        if (typeof Loader !== 'function') {
            this.shoreState = 'none';
            return;
        }
        const path = typeof option === 'string' ? option : this.look.shoreFile;
        new Loader().loadAsync(typeof versioned === 'function' ? versioned(path) : path).then((gltf) => {
            ready(gltf.scene, () => gltf.scene.traverse((node) => {
                node.geometry?.dispose();
            }));
        }, fail);
    }

    /** Сборка берега из набора по шагам: разбор набора, земля, деревья. В конце берег стоит скрытым и ждёт кадра, см. _shoreFrame. */
    *_shoreSteps(root, after) {
        try {
            const from = performance.now();
            const kit = yield* this._kitSteps(root);
            if (this.dead) return;
            if (!kit.size) throw new Error('в наборе нет знакомых предметов');
            yield* this._shoreBuildSteps(kit);
            if (this.dead) return;
            this.shoreMs.build = performance.now() - from;
            this.shoreState = 'built';
            this.redraw?.();
        } finally {
            after?.();
        }
    }

    /** Шаги берега, которым нужен рендерер: сборка шейдеров вне кадра, затем снимок отражения и показ. */
    _shoreFrame(renderer, camera) {
        if (this.dead) return;
        if (this.shorePainted !== this.quality) this._hangShore();
        if (this.quality !== 'full') return;
        if (this.shoreState === 'built') {
            this.shoreState = 'warming';
            // Из середины кадра рендерер собирать шейдеры не умеет: откладываем до конца кадра
            Promise.resolve().then(() => this._warmShore(renderer, camera));
        } else if (this.shoreState === 'warm') {
            const from = performance.now();
            this._bakeShore(renderer);
            this.shoreMs.bake = performance.now() - from;
            // В этом кадре берег ещё не рисуется: проявляться он начнёт со следующего, и этот кадр нужно попросить
            this.shore.visible = true;
            this.shoreState = 'shown';
            this.uniforms.uShoreIn.value = 0;
            this.redraw?.();
        }
    }

    /**
     * Прогрев берега перед показом, вне кадра и по шагам (их ведёт сцена кусками, options.chore; без неё идут сразу): окно снимка отражения,
     * программы для снимка и для кадра, буферы предметов. Кадру со снимком остаётся два рисунка в текстуру, см. _bakeShore.
     */
    _warmShore(renderer, camera) {
        if (this.dead || this.shoreState !== 'warming') return;
        const done = () => {
            if (this.dead || this.shoreState !== 'warming') return;
            this.shoreState = 'warm';
            this.redraw?.();
        };
        const steps = this._warmShoreSteps(renderer, camera, done);
        if (this.chore) {
            this.chore(steps, done);
            return;
        }
        try {
            while (!steps.next().done);
        } catch (error) {
            done();
        }
    }

    *_warmShoreSteps(renderer, camera, done) {
        // Окно снимка считается по деревьям и земле, которые стоят на берегу: тысячи точек, по предмету на шаг
        if (!this.bakeTarget) yield* this._bakeTopSteps();
        if (this.dead || this.shoreState !== 'warming') return;
        yield;
        this._bakeSetup(renderer);
        yield;
        // Корень сцены, в которой берег будет показан: программа предмета зависит от света сцены, и собранная без него кадру не подошла бы
        let root = this.group;
        while (root.parent) root = root.parent;
        for (const child of this.shore.children) {
            if (this.dead || this.shoreState !== 'warming') return;
            // Для снимка в текстуру у рендерера свой вариант тех же программ: собирается при цели снимка, цель возвращается в том же шаге
            const before = renderer.getRenderTarget();
            renderer.setRenderTarget(this.bakeTarget);
            try {
                renderer.compile(child, this.bakeCamera, this.shore);
            } finally {
                renderer.setRenderTarget(before);
            }
            yield;
            renderer.compile(child, camera, root);
            yield;
        }
        let linked = false;
        const mark = () => {
            linked = true;
        };
        const from = performance.now();
        renderer.compileAsync(this.shore, camera, root).then(mark, mark);
        // Программы собирает видеочип, главный поток свободен. Три секунды без ответа: берег встаёт как есть
        while (!linked && performance.now() - from < 3000) {
            if (this.dead || this.shoreState !== 'warming') return;
            yield 8;
        }
        // Буферы предметов берега заливает пробный рисунок сцены, по предмету на шаг: кадру со снимком они уже готовы
        if (this.proof) {
            for (const child of this.shore.children) {
                if (this.dead || this.shoreState !== 'warming') return;
                this.proof(child);
                yield;
            }
        }
        done();
    }

    /** Рисованный дальний берег: кусок общего текста шейдера для неба, облаков и отражения в воде, см. _glslBackdrop. */
    _glslFarShore() {
        return `// Берег стоит на круге радиусом FW_FAR: az азимут точки на нём, y её высота над водой в метрах. uSil это картина берега
// в этих же координатах (_paintShore), её краски уже умножены на непрозрачность. Края в картине сглажены, aa остался для тех, кто зовёт
vec3 fwShore(vec3 c, float az, float y, float aa) {
    vec4 s = texture2D(uSil, vec2(az * ${(0.5 / FISHING_WATER3D_PAINT.span).toFixed(6)} + 0.5, y / FW_SIL_MAX));
    return c * (1.0 - s.a) + s.rgb;
}
`;
    }
}
