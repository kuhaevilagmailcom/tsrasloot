// =============================================
//  «Рыбалка» в 3D, часть FishingWater3D: всё у ног игрока: дно и свет на нём, мостки, столбы, камни, кувшинки, камыш, их расстановка,
//  их тени на дне и отражения в воде и карта глубины и близости предметов для шейдера воды.
//  Зона «мелководье» волны шлифовки, см. «Карта файлов» в devtools/FISHING-POLISH.md.
//  Методы этого класса один раз переносятся в прототип FishingWater3D (FishingWater3D.assemble в fishing-water3d.js) и работают так, будто
//  написаны в нём самом: this это FishingWater3D, имена и поля общие. Устройство целого описано в шапке fishing-water3d.js.
//
//  ── Что здесь рисуется ──
//  Три сетки, каждая один вызов отрисовки:
//  terrain  дно и всё, что у камней под водой (есть только на полном качестве: сквозь упрощённую воду дна не видно). Дно гладкое, без граней, краска уходит
//           с глубиной из песка в тёмный песок (_bedSand). Камни гранёные, у каждого своя форма (_rockForm). Тени камней, столбов и настила лежат
//           на дне отдельными гранями: свет под водой идёт круче, чем в воздухе (_shadeFall). Свет ряби на дне считает шейдер по текстуре
//           ряби воды (_glslBedLight). Краска песка, ровный свет на нём и свет ряби перенесены вместе с поверхностью воды из соседней ветки
//           шлифовки, см. шапку fishing-water3d-surface.js; камни, тени и всё остальное здесь свои
//  props    настил, столбы с верёвкой, надводная часть валунов, кувшинки, камыш: всё, что видно и на упрощённом качестве. Круглое
//           (столб, верёвка, початок) получает гладкие нормали (_softNormals), остальное гранёное. В вершинном шейдере кувшинки и камыш
//           качаются, а подводная часть столбов медленно ходит волной, как всё, что видно сквозь рябь
//  mirror   отражения столбов, камней и камыша и тени листьев кувшинок на воде. Это те же предметы, перевёрнутые и положенные на воду
//           по лучу взгляда прямо в вершинном шейдере: отражение стоит точно под предметом при любом взгляде. Рябь рвёт его на полоски
//  Пену у предметов и толщу воды над дном рисует шейдер воды по карте _shoreMapSteps. В ней у столбов, валунов и камыша точные контуры
//  по линии воды, а глубина над камнями меньше, чем над дном вокруг: валун у самой воды виден ясно и уходит в цвет воды к подошве.
//  Кувшинок в карте нет: лист лежит на воде, пены и колец вокруг него не бывает.
//
//  ── Что видит камера ──
//  Глаза стоят в точке (0, eye, 0) и смотрят вдоль −Z; даже при взгляде под ноги в кадр не попадает ничего с z больше нуля.
//  Поэтому настил собран только до z = 1, а берега позади и дальних столбов под настилом нет вовсе.
//  На то, что глаза не сдвигаются, опираются ещё три вещи: глубина над камнями в карте записана для взгляда из этой точки, кувшинки
//  расставлены так, чтобы с неё их не закрывали столбы и камыш, и высота дна, каким оно видно сквозь воду (_groundSeen, её берёт сцена),
//  посчитана для неё же. Сдвинется камера сцены (chase.strafe): пересмотреть эти места.
//  Под водой дно, камни на нём и тени видны выше, чем лежат: преломление считает вершинный шейдер дна (fwShoalBend). Столбы стоят
//  отвесно и входят в приподнятое дно там же, где входили бы в настоящее, поэтому их преломлять не нужно.
//
//  ── Случайные числа ──
//  У каждой группы предметов свой ряд (_dice): правка камней не переставляет камыш. Общий ряд воды (this.random) здесь не читается,
//  а только сдвигается в _placeDecor на столько, сколько тратила прежняя расстановка: от него считается рябь воды, и она должна остаться прежней.
// =============================================
class FishingWater3DShallows {
    // ===================================
    //  Берег и дно: одна формула для дна, карты глубины и шейдера
    // ===================================

    /** Высота земли: ниже нуля дно, выше берег позади мостков. */
    _ground(x, z) {
        const look = this.look;
        const d = look.shoreZ - look.shoreCurve * x * x - z;
        if (d >= 0) return -Math.min(look.depthMax + 1, look.bedSlope * d + look.bedBend * d * d);
        return Math.min(0.6, -d * 0.3);
    }

    /**
     * Преломление для глаз в точке (0, eye, 0): на какой дальности от них луч взгляда входит в воду, если он пришёл в точку на глубине
     * depth в far метрах от глаз по воде. Те же шаги, что у fwShoalBend в шейдере дна (_glslShoalBend): по этой дальности карта глубины
     * кладёт камни на воду там же, где их видит глаз
     */
    _bedEntry(far, depth) {
        const high = Math.max(this.look.world.eye, 0.1);
        let entry = far * high / (high + depth * 0.75);
        for (let i = 0; i < 3; i++) {
            const slant = entry / high;
            const sine = 0.75 * slant / Math.sqrt(1 + slant * slant);
            entry = Math.max(far - depth * sine / Math.sqrt(1 - sine * sine), 0);
        }
        return entry;
    }

    /**
     * Высота дна в точке, как оно видно глазам сквозь воду: выше настоящего (преломление), на берегу та же. На этой высоте шейдер рисует дно
     * в кадре, поэтому сцена кладёт на неё тень улова и не пускает его ниже (under.ground в fishing-water3d-wake.js)
     */
    _groundSeen(x, z) {
        const y = this._ground(x, z);
        if (y >= 0) return y;
        const far = Math.hypot(x, z), entry = this._bedEntry(far, -y);
        return entry > 0.0001 ? -(far - entry) * Math.max(this.look.world.eye, 0.1) / entry : y * 0.75;
    }

    /** Свой ряд случайных чисел для группы предметов. */
    _dice(salt) {
        return FishingWater3D.rng((this.seed ^ Math.imul(salt, 0x9E3779B1)) >>> 0);
    }

    _placeDecor() {
        const { pier, world } = this.look;
        const half = pier.width / 2;
        // Расстановка ниже сделана для запасных чисел ядра. Сдвинуло ядро берег или расширило коридор улова: предметы едут вместе с ними
        const dz = world.shore - FISHING_WATER3D_LOOK.world.shore;
        const wider = Math.max(0, world.veer - FISHING_WATER3D_LOOK.world.veer);
        const place = (x, z) => [x + Math.sign(x) * wider * Math.abs(z + dz), z + dz];
        // Коридор, где ходит улов: |x| < veer |z| + 0,35. В нём над водой ничего не стоит
        const lane = z => world.veer * Math.abs(z) + 0.35;
        // Рябь воды считается из общего ряда сразу после расстановки. Прежняя расстановка брала из него 553 числа на зелень
        if (this.decor) this.random.skip(553);
        // Столбы под передними углами настила. lean: наклон, метров вбок на метр высоты; rope: сколько витков верёвки
        this.posts = [
            { x: -half + 0.1, z: pier.end + 0.12, r: 0.085, top: pier.top + 0.3, rope: 3, lean: [0, 0], old: false },
            { x: half - 0.1, z: pier.end + 0.12, r: 0.08, top: pier.top + 0.14, rope: 0, lean: [0, 0], old: false },
        ];
        this.pads = [];
        this.reeds = [];
        this.stones = [];
        // Всё, что ниже, стоит в поле зрения камеры сцены (|x| < 0,47 |z|) и вне коридора улова
        if (this.decor) {
            // Старые причальные столбы слева: высокий с верёвкой и пенёк подальше. С глаз они стоят рядом, а не друг за другом
            const [ax, az] = place(-1.06, -2.45), [bx, bz] = place(-1.34, -3.9);
            this.posts.push({ x: ax, z: az, r: 0.075, top: 0.74, rope: 4, lean: [-0.03, 0.02], old: true }, { x: bx, z: bz, r: 0.064, top: 0.4, rope: 0, lean: [0.055, -0.02], old: true });
        }
        for (const post of this.posts) this.objects.push({ x: post.x, z: post.z, r: post.r * 1.04 });
        if (!this.decor) return;

        // Камыш: куртины справа у мостков, слева подальше и вдали. Растение это пучок листьев из одного корня, у части стебель с початком
        let rnd = this._dice(3);
        const clump = (px, pz, r, count, tall) => {
            const [cx, cz] = place(px, pz);
            for (let i = 0; i < count; i++) {
                // По спирали с золотым углом: растения не встают в ряд и не слипаются
                const a = i * 2.39996 + rnd() * 0.6, d = r * Math.sqrt((i + 0.5) / count);
                const plant = { x: cx + Math.cos(a) * d, z: cz + Math.sin(a) * d, tall: tall * (0.78 + rnd() * 0.44), turn: rnd() * Math.PI * 2, phase: cx * 0.6 + rnd() * 1.3, head: rnd() < 0.64, leaves: 3 + Math.floor(rnd() * 2.5), seed: Math.floor(rnd() * 1e9) };
                this.reeds.push(plant);
                this.objects.push({ x: plant.x, z: plant.z, r: 0.04 });
            }
        };
        clump(2.5, -5.9, 0.3, 5, 1.3);
        clump(2.98, -6.55, 0.22, 3, 1.1);
        clump(-2.75, -7.8, 0.32, 5, 1.4);
        clump(-3.25, -7.05, 0.22, 3, 1.1);
        clump(4.6, -11.8, 0.4, 4, 1.5);

        // Кувшинки. Ближние стайки расставлены по листу: между коридором улова и краем кадра остаётся полоса шириной в метр, и лист, брошенный
        // наугад, прячется за столб или камыш либо режется краем. Слева стайка лежит за столбами и видна между ними и над ними, справа между валуном
        // и камышом. В стайке три-четыре листа разного размера и один цветок, на крупном: больше в этой полосе тесно. Лист: x, z, радиус, цветок.
        // Дальняя стайка слева мелкая на экране, она брошена наугад
        rnd = this._dice(2);
        const lay = (px, pz, r, flower = null) => {
            const [x, z] = place(px, pz);
            const pad = { x, z, r, turn: rnd() * Math.PI * 2, phase: rnd() * 6.28, flower, near: Math.hypot(x, z) < 6.8 };
            if (Math.abs(x) - r < lane(z)) return false;
            if (this.pads.some(other => Math.hypot(other.x - x, other.z - z) < other.r + r + 0.02)) return false;
            if (this.reeds.some(plant => Math.hypot(plant.x - x, plant.z - z) < r + 0.14)) return false;
            this.pads.push(pad);
            return true;
        };
        for (const [x, z, r, flower] of [
            [-2.06, -5.5, 0.26, 'white'], [-2.5, -5.25, 0.2], [-2.46, -5.98, 0.22], [-2.1, -6.2, 0.15],
            [1.92, -4.6, 0.26, 'pink'], [2.2, -5.15, 0.2], [1.82, -5.2, 0.14],
        ]) lay(x, z, r, flower);
        for (let i = 0, placed = 0; i < 16 && placed < 3; i++) {
            const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd());
            if (lay(-3.5 + Math.cos(a) * d * 0.65, -10.6 + Math.sin(a) * d * 1.2, (0.3 - 0.04 * placed) * (0.86 + rnd() * 0.28))) placed += 1;
        }

        // Камни. Справа из воды выглядывает один валун (второй камень рядом с глаз сливался с ним в один ком с шишкой),
        // остальные лежат на дне кучками, а не ровной россыпью
        const crag = (x, z, r, top, sides) => ({ x, z, r, top, sides, kind: 'crag' });
        const sunk = (x, z, r, tall, kind, sides) => ({ x, z, r, tall, kind, sides });
        this.stones = [
            crag(1.36, -3.08, 0.2, 0.21, 8),
            sunk(-0.62, -2.05, 0.25, 0.13, 'slab', 7),
            sunk(-0.27, -1.93, 0.1, 0.075, 'pebble', 5),
            sunk(0.55, -2.25, 0.2, 0.19, 'boulder', 7),
            sunk(0.83, -2.07, 0.09, 0.07, 'pebble', 5),
            sunk(-0.22, -3.35, 0.27, 0.15, 'slab', 8),
            sunk(-0.52, -3.12, 0.11, 0.09, 'pebble', 6),
            sunk(0.38, -4.5, 0.3, 0.22, 'boulder', 7),
            sunk(0.95, -2.75, 0.14, 0.11, 'boulder', 6),
        ];
        this.stones.forEach((stone, index) => {
            // Камни на дне лежат и в коридоре улова, вбок уходят только те, что выглядывают из воды
            [stone.x, stone.z] = stone.kind === 'crag' ? place(stone.x, stone.z) : [stone.x, stone.z + dz];
            // У каждого камня свой ряд чисел: убрали или добавили камень, форма остальных не меняется
            this._rockForm(stone, this._dice(40 + (stone.form ?? index)));
            if (stone.foot) this.objects.push({ x: stone.x, z: stone.z, ring: stone.foot });
        });
    }

    /**
     * Форма камня: кольца точек от подошвы до макушки, по точке на ребро. У каждого ребра свой угол и свой вылет, срезы наклонены,
     * камень вытянут и повёрнут: двух одинаковых нет. Грани между кольцами плоские, свет у каждой свой.
     * crag: валун стоит на дне и выглядывает из воды, кольцо с индексом water лежит точно на линии воды (stone.foot, по нему пена).
     */
    _rockForm(stone, rnd) {
        const bed = this._ground(stone.x, stone.z);
        const crag = stone.kind === 'crag';
        // Уровень: высота (null: по дну), доля радиуса, наклон среза, краска пояса над уровнем
        let levels;
        if (crag) {
            // Под водой валун расходится к дну пологим бугром: у крутой стенки теневая сторона встаёт тёмным бруском, пологий склон освещён весь
            levels = [[null, 2.5, 0, 'under'], [bed * 0.6, 1.7, 0.1, 'under'], [-0.17, 1.25, 0.1, 'under'], [0, 1, 0, 'wet'], [0.035, 0.95, 0.12, 'dry'], [stone.top * 0.62, 0.76, 0.5, 'dry'], [stone.top * 0.95, 0.4, 1, 'lit']];
        } else {
            const shape = { slab: [[0.5, 1.05, 0.2], [0.93, 0.8, 0.5]], boulder: [[0.36, 1.08, 0.2], [0.74, 0.8, 0.4], [0.96, 0.42, 0.5]], pebble: [[0.58, 0.9, 0.4]] }[stone.kind];
            levels = [[null, 1, 0, 'under'], ...shape.map(([high, wide, slant], i) => [bed + stone.tall * high, wide, slant, i === shape.length - 1 ? 'lit' : 'under'])];
        }
        const spokes = [];
        for (let i = 0; i < stone.sides; i++) spokes.push({ a: (i + (rnd() - 0.5) * 0.6) / stone.sides * Math.PI * 2, out: 1 + (rnd() - 0.5) * 0.3 });
        const turn = rnd() * Math.PI * 2, wide = 1 + rnd() * 0.3, slope = rnd() * Math.PI * 2;
        const cos = Math.cos(turn), sin = Math.sin(turn);
        const span = crag ? stone.top : stone.tall;
        stone.rings = levels.map(([high, share, slant]) => spokes.map((spoke) => {
            const r = stone.r * share * spoke.out * (1 + (rnd() - 0.5) * 0.12);
            const lx = Math.cos(spoke.a) * r * wide, lz = Math.sin(spoke.a) * r / wide;
            const x = stone.x + lx * cos + lz * sin, z = stone.z - lx * sin + lz * cos;
            return [x, high === null ? this._ground(x, z) - 0.04 : high + slant * span * 0.22 * Math.cos(spoke.a - slope), z];
        }));
        const last = stone.rings[stone.rings.length - 1];
        stone.apex = [last.reduce((sum, p) => sum + p[0], 0) / last.length, crag ? stone.top : bed + stone.tall, last.reduce((sum, p) => sum + p[2], 0) / last.length];
        stone.bands = levels.map(level => level[3]);
        stone.water = crag ? 3 : -1;
        stone.foot = crag ? stone.rings[3].map(p => [p[0], p[2]]) : null;
    }

    /**
     * Куда на дно ложится тень точки. Свет идёт по воздуху под своим углом, а в воде круче: луч преломляется.
     * Поэтому тень подводной части короче, чем была бы на суше.
     */
    _shadeFall(x, y, z) {
        const key = this.look.keyDir;
        const flat = Math.hypot(key[0], key[2]);
        const dx = -key[0] / flat, dz = -key[2] / flat;
        const air = flat / key[1];
        const sine = flat / Math.hypot(key[0], key[1], key[2]) / 1.33;
        const wet = sine / Math.sqrt(1 - sine * sine);
        const over = Math.max(y, 0) * air;
        let run = over;
        for (let i = 0; i < 4; i++) {
            const depth = -Math.min(0, this._ground(x + dx * run, z + dz * run));
            run = over + Math.max(0, depth + Math.min(y, 0)) * wet;
        }
        return [x + dx * run, z + dz * run];
    }

    /** Выпуклый контур точек [x, z], обход от +X к +Z. */
    _hull(points) {
        const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
        const half = (list) => {
            const out = [];
            for (const p of list) {
                while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
                out.push(p);
            }
            out.pop();
            return out;
        };
        return [...half(sorted), ...half(sorted.reverse())];
    }

    /** Грани с краской и покачиванием по вершинам: у сборщика ядра краска одна на грань. */
    _forms(shapes) {
        const none = [0, 0, 0];
        const tri = (a, b, c, ca, cb = ca, cc = ca, sa = none, sb = sa, sc = sa) => {
            shapes.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
            shapes.col.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
            shapes.sway.push(sa[0], sa[1], sa[2], sb[0], sb[1], sb[2], sc[0], sc[1], sc[2]);
        };
        // Четырёхугольник по кругу a, b, c, d. Краски: ca у a и d, cb у b и c, если не названы все четыре
        const quad = (a, b, c, d, ca, cb = ca, cc = cb, cd = ca, sa = none, sb = sa, sc = sb, sd = sa) => {
            tri(a, b, c, ca, cb, cc, sa, sb, sc);
            tri(a, c, d, ca, cc, cd, sa, sc, sd);
        };
        const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
        return { tri, quad, mix, count: () => shapes.pos.length / 3 };
    }

    /**
     * Гладкие нормали там, где форма круглая. ranges: [от, до) в вершинах; вершины диапазона, стоящие в одной точке, получают общую
     * нормаль: сумму нормалей своих граней с весом площади. Остальная сетка остаётся гранёной.
     */
    _softNormals(geometry, ranges) {
        const pos = geometry.attributes.position.array, normal = geometry.attributes.normal.array;
        for (const [from, to] of ranges) {
            const sums = new Map();
            const keys = [];
            for (let v = from; v < to; v += 3) {
                const o = v * 3;
                const ux = pos[o + 3] - pos[o], uy = pos[o + 4] - pos[o + 1], uz = pos[o + 5] - pos[o + 2];
                const vx = pos[o + 6] - pos[o], vy = pos[o + 7] - pos[o + 1], vz = pos[o + 8] - pos[o + 2];
                const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
                for (let k = 0; k < 9; k += 3) {
                    const key = `${Math.round(pos[o + k] * 5000)},${Math.round(pos[o + k + 1] * 5000)},${Math.round(pos[o + k + 2] * 5000)}`;
                    let sum = sums.get(key);
                    if (!sum) {
                        sum = [0, 0, 0];
                        sums.set(key, sum);
                    }
                    sum[0] += nx;
                    sum[1] += ny;
                    sum[2] += nz;
                    keys.push(sum);
                }
            }
            for (let v = from; v < to; v++) {
                const sum = keys[v - from];
                const size = Math.hypot(sum[0], sum[1], sum[2]) || 1;
                normal[v * 3] = sum[0] / size;
                normal[v * 3 + 1] = sum[1] / size;
                normal[v * 3 + 2] = sum[2] / size;
            }
        }
        geometry.attributes.normal.needsUpdate = true;
    }

    /**
     * Карта у мостков: R близость предмета в воде (1 у самого края, 0 на расстоянии foamReach), G глубина в долях depthMax.
     * Предмет в списке objects это круг { x, z, r } или контур по линии воды { x, z, ring: [[x, z], ...] }.
     * Шаги сборки воды, см. _raise в fishing-water3d.js: счёт идёт полосами строк и по предмету, ответ генератора готовая текстура
     */
    *_shoreMapSteps() {
        const { THREE } = this;
        const look = this.look;
        const { x: x0, z: z0, size, cells } = look.map;
        const data = new Uint8Array(cells * cells * 4);
        // Точек четверть миллиона, и считаются они при входе в игру: формула дна (та же, что в _ground) развёрнута на месте, всё, что зависит
        // только от столбца, посчитано заранее
        const { depthMax, bedSlope, bedBend } = look;
        const shoreAt = new Float32Array(cells), rimAt = new Float32Array(cells);
        for (let i = 0; i < cells; i++) {
            const x = x0 + (i + 0.5) / cells * size;
            shoreAt[i] = look.shoreZ - look.shoreCurve * x * x;
            rimAt[i] = Math.min(i, cells - 1 - i);
        }
        for (let j = 0; j < cells; j++) {
            if ((j & 31) === 0) yield;
            const z = z0 + (j + 0.5) / cells * size;
            for (let i = 0; i < cells; i++) {
                const off = shoreAt[i] - z;
                let depth = 0, near = 0;
                if (off > 0) {
                    const down = bedSlope * off + bedBend * off * off;
                    depth = down < depthMax ? down / depthMax : 1;
                    near = down < 0.22 ? 1 - down / 0.22 : 0;
                }
                // К левому, правому и дальнему краю карты вода становится глубокой: за картой дна нет
                const rim = (rimAt[i] < j ? rimAt[i] : j) / cells * size;
                if (rim < 2 && 1 - rim / 2 > depth) depth = 1 - rim / 2;
                const o = (j * cells + i) * 4;
                data[o] = 255 * near + 0.5;
                data[o + 1] = 255 * depth + 0.5;
                data[o + 2] = 0;
                data[o + 3] = 255;
            }
        }
        // Предмет правит только точки вокруг себя. gap: расстояние от точки до его края, внутри меньше нуля
        const perMetre = cells / size;
        const reach = look.foamReach;
        const stamp = (x, z, span, gap) => {
            const i0 = Math.max(0, Math.floor((x - span - x0) * perMetre)), i1 = Math.min(cells - 1, Math.ceil((x + span - x0) * perMetre));
            const j0 = Math.max(0, Math.floor((z - span - z0) * perMetre)), j1 = Math.min(cells - 1, Math.ceil((z + span - z0) * perMetre));
            for (let j = j0; j <= j1; j++) {
                for (let i = i0; i <= i1; i++) {
                    const d = gap(x0 + (i + 0.5) / perMetre, z0 + (j + 0.5) / perMetre);
                    if (d >= reach) continue;
                    const o = (j * cells + i) * 4;
                    data[o] = Math.max(data[o], Math.round(255 * (1 - Math.max(0, d) / reach)));
                }
            }
        };
        for (const object of this.objects) {
            yield;
            const ring = object.ring;
            if (!ring) {
                stamp(object.x, object.z, object.r + reach, (px, pz) => Math.hypot(px - object.x, pz - object.z) - object.r);
                continue;
            }
            const far = Math.max(...ring.map(p => Math.hypot(p[0] - object.x, p[1] - object.z)));
            stamp(object.x, object.z, far + reach, (px, pz) => {
                let best = Infinity, inside = false;
                for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
                    const ax = ring[j][0], az = ring[j][1], ex = ring[i][0] - ax, ez = ring[i][1] - az;
                    const along = FishingWater3D.clamp(((px - ax) * ex + (pz - az) * ez) / (ex * ex + ez * ez || 1), 0, 1);
                    best = Math.min(best, Math.hypot(px - ax - ex * along, pz - az - ez * along));
                    if ((az > pz) !== (az + ez > pz) && px < ax + (pz - az) / ez * ex) inside = !inside;
                }
                return inside ? -best : best;
            });
        }
        // Над камнем вода тоньше, чем над дном вокруг, и шейдер воды должен красить его слабее: без этого подводная часть валуна залита
        // одним цветом до самой линии воды. Шейдер читает глубину в точке воды, сквозь которую идёт взгляд, а глаза игрока стоят на месте:
        // каждая грань камня кладётся на воду по лучу взгляда и пишет туда свою глубину. Берётся ближняя к глазам грань, она же самая мелкая.
        // Луч в воде ломается, как и в шейдере дна (fwShoalBend): пятно тонкой воды ложится туда же, где камень стоит в кадре
        const fall = (p) => {
            const depth = Math.max(0, -p[1]), far = Math.hypot(p[0], p[2]);
            const k = far > 0.0001 ? this._bedEntry(far, depth) / far : 1;
            return [p[0] * k, depth, p[2] * k];
        };
        yield;
        const faces = [];
        let west = Infinity, east = -Infinity, north = Infinity, south = -Infinity;
        for (const stone of this.stones) {
            const rings = stone.rings.map(ring => ring.map(fall)), apex = fall(stone.apex), sides = stone.sides;
            for (let k = 0; k + 1 < rings.length; k++) {
                for (let i = 0; i < sides; i++) {
                    const j = (i + 1) % sides;
                    faces.push([rings[k][i], rings[k + 1][i], rings[k + 1][j]], [rings[k][i], rings[k + 1][j], rings[k][j]]);
                }
            }
            const top = rings[rings.length - 1];
            for (let i = 0; i < sides; i++) faces.push([apex, top[(i + 1) % sides], top[i]]);
            for (const p of [...rings.flat(), apex]) {
                west = Math.min(west, p[0]); east = Math.max(east, p[0]); north = Math.min(north, p[2]); south = Math.max(south, p[2]);
            }
        }
        if (faces.length) {
            // Счёт идёт только в прямоугольнике карты, куда ложатся камни, с полями в три точки
            const i0 = Math.max(0, Math.floor((west - x0) * perMetre) - 3), i1 = Math.min(cells - 1, Math.ceil((east - x0) * perMetre) + 3);
            const j0 = Math.max(0, Math.floor((north - z0) * perMetre) - 3), j1 = Math.min(cells - 1, Math.ceil((south - z0) * perMetre) + 3);
            const wide = i1 - i0 + 1, tall = j1 - j0 + 1;
            const lifted = new Float32Array(wide * tall).fill(Infinity);
            let turn = 0;
            for (const [a, b, c] of faces) {
                if ((turn++ & 15) === 0) yield;
                const area = (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]);
                if (Math.abs(area) < 1e-9) continue;
                const ia = Math.max(i0, Math.floor((Math.min(a[0], b[0], c[0]) - x0) * perMetre)), ib = Math.min(i1, Math.ceil((Math.max(a[0], b[0], c[0]) - x0) * perMetre));
                const ja = Math.max(j0, Math.floor((Math.min(a[2], b[2], c[2]) - z0) * perMetre)), jb = Math.min(j1, Math.ceil((Math.max(a[2], b[2], c[2]) - z0) * perMetre));
                for (let j = ja; j <= jb; j++) {
                    for (let i = ia; i <= ib; i++) {
                        const px = x0 + (i + 0.5) / perMetre, pz = z0 + (j + 0.5) / perMetre;
                        const wb = ((px - a[0]) * (c[2] - a[2]) - (pz - a[2]) * (c[0] - a[0])) / area, wc = ((b[0] - a[0]) * (pz - a[2]) - (b[2] - a[2]) * (px - a[0])) / area;
                        if (wb < -0.02 || wc < -0.02 || wb + wc > 1.02) continue;
                        const depth = a[1] + (b[1] - a[1]) * wb + (c[1] - a[1]) * wc, o = (j - j0) * wide + i - i0;
                        if (depth < lifted[o]) lifted[o] = depth;
                    }
                }
            }
            // На сколько метров вода над камнем тоньше, чем над дном. У края силуэта ноль (две точки карты от края не правятся), дальше размыто
            // на те же две точки: переход остаётся внутри камня и идёт плавно. Без этого край прозрачной воды идёт лесенкой по точкам карты,
            // а вокруг камня на дне встаёт светлая кайма. Оба прохода идут сначала по строкам, потом по столбцам
            yield;
            const gain = new Float32Array(wide * tall), pass = new Float32Array(wide * tall);
            for (let j = 0; j < tall; j++) {
                for (let i = 2; i < wide - 2; i++) {
                    const o = j * wide + i;
                    pass[o] = lifted[o - 2] < Infinity && lifted[o - 1] < Infinity && lifted[o] < Infinity && lifted[o + 1] < Infinity && lifted[o + 2] < Infinity ? 1 : 0;
                }
            }
            for (let j = 2; j < tall - 2; j++) {
                for (let i = 0; i < wide; i++) {
                    const o = j * wide + i;
                    if (pass[o - 2 * wide] + pass[o - wide] + pass[o] + pass[o + wide] + pass[o + 2 * wide] < 5) continue;
                    gain[o] = Math.max(0, data[((j0 + j) * cells + i0 + i) * 4 + 1] / 255 * depthMax - lifted[o]);
                }
            }
            yield;
            for (let j = 0; j < tall; j++) {
                for (let i = 0; i < wide; i++) {
                    const o = j * wide + i;
                    pass[o] = i < 2 || i >= wide - 2 ? 0 : (gain[o - 2] + 2 * gain[o - 1] + 3 * gain[o] + 2 * gain[o + 1] + gain[o + 2]) / 9;
                }
            }
            for (let j = 2; j < tall - 2; j++) {
                for (let i = 0; i < wide; i++) {
                    const o = j * wide + i;
                    const less = (pass[o - 2 * wide] + 2 * pass[o - wide] + 3 * pass[o] + 2 * pass[o + wide] + pass[o + 2 * wide]) / 9;
                    if (less <= 0) continue;
                    const at = ((j0 + j) * cells + i0 + i) * 4 + 1;
                    data[at] = Math.max(0, data[at] - 255 * less / depthMax) + 0.5;
                }
            }
        }
        const texture = new THREE.DataTexture(data, cells, cells, THREE.RGBAFormat);
        texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
        texture.magFilter = texture.minFilter = THREE.LinearFilter;
        return this._keep(texture);
    }

    // ===================================
    //  Материалы
    // ===================================

    /** Свет предметов: две ступени. В тени та же краска, темнее и холоднее; то, что смотрит вверх, светлее того, что смотрит вниз. */
    _glslPropLight() {
        return `
vec3 fwPropLight(vec3 n, vec3 key) {
    float lit = smoothstep(-0.02, 0.05, dot(n, key));
    return mix(vec3(0.42, 0.5, 0.6), vec3(0.6, 0.68, 0.78), n.y * 0.5 + 0.5) + T_lightKey * (0.43 * lit);
}`;
    }

    /**
     * Краска песка на дне в точке (x, z) на высоте y: с глубиной темнее, большими мягкими пятнами. По ней красятся дно, тени на нём
     * и подошвы камней; тень улова берёт её же (under.shade в fishing-water3d-wake.js)
     */
    _bedSand(x, y, z) {
        const t = this.tones;
        const deep = FishingWater3D.clamp((-y - 0.25) / 1.4, 0, 1);
        const patch = 1 + 0.03 * Math.sin(x * 1.37 + z * 0.53 + 0.4) * Math.sin(z * 1.11 - x * 0.71);
        return [0, 1, 2].map(k => (t.sand[k] + (t.sandDeep[k] - t.sand[k]) * deep) * patch);
    }

    /**
     * Свет ряби на дне, текст GLSL для шейдера дна: сетка светлых прожилок (границы ячеек из синего канала текстуры ряби uNoise),
     * которую медленно гнёт крупная рябь. Две выборки ряби на точку дна. Перенесён как есть вместе с поверхностью воды, см. шапку.
     * На упрощённом качестве дна нет, и свой свет на песке шейдер воды считает сам (fishing-water3d-surface.js).
     * Свет на дне в краску тени улова (under.shade в fishing-water3d-wake.js) не входит: в тени его нет
     */
    _glslBedLight() {
        return `
// Свет ряби в точке дна p (x и z мира), от 0 до 1; край прожилки не уже точки экрана
float fwBedGlow(vec2 p, float time) {
    vec2 warp = fwNoise(uNoise, p * 0.13 + time * vec2(0.011, 0.007)).rg - 0.5;
    float veins = fwNoise(uNoise, p * 0.42 + warp * 0.08 + time * vec2(0.004, 0.003)).b;
    return fwEdge(0.62, 0.8, veins, fwidth(veins));
}`;
    }

    /**
     * Преломление для вершинного шейдера дна. Точка под водой видна выше, чем лежит: луч от неё выходит из воды ближе к глазам
     * и ломается. На экране она стоит там же, где точка на её отвесе на глубине d · tg(угла в воде) / tg(угла в воздухе); где луч
     * выходит из воды, ищется тремя шагами. Над водой точка не меняется. Без этого взгляд сквозь прозрачную воду в трёх метрах от игрока
     * уже не находит дна под собой (оно уходит вниз быстрее прямого луча), и на воде встаёт край. Перенесено вместе с поверхностью
     * воды, см. шапку. То же на JS для карты глубины и сцены: _bedEntry и _groundSeen
     */
    _glslShoalBend() {
        return `
vec3 fwShoalBend(vec3 p) {
    float d = -p.y;
    if (d <= 0.0) return p;
    float h = max(cameraPosition.y, 0.1);
    float far = length(p.xz - cameraPosition.xz);
    float s = far * h / (h + d * 0.75);
    for (int i = 0; i < 3; i++) {
        float ta = s / h;
        float sw = 0.75 * ta * inversesqrt(1.0 + ta * ta);
        s = max(far - d * sw * inversesqrt(1.0 - sw * sw), 0.0);
    }
    p.y = -(s > 0.0001 ? (far - s) * h / s : d * 0.75);
    return p;
}`;
    }

    /**
     * Покачивание, общий кусок для предметов и их отражений. aSway у вершины: x на сколько её водит вбок, z фаза.
     * Среднее число к движению не относится: у предметов 1 значит «свет нарисован краской», см. _propMaterial.
     */
    _glslSway() {
        return `
vec3 fwSway(vec3 at, vec3 sway, float time) {
    float beat = time * 1.25 + sway.z;
    at.x += (sin(beat) * 0.06 + sin(beat * 2.3 + 1.0) * 0.018) * sway.x;
    at.z += cos(beat * 0.8) * 0.035 * sway.x;
    return at;
}`;
    }

    /**
     * Материал предметов: цвет вершины, свет в две ступени, покачивание. У вершины со вторым числом покачивания 1 свет нарисован
     * краской (лепестки цветка): она всегда освещена как смотрящая вверх, куда бы грань ни была повёрнута. bed: дно и камни: стоят
     * на месте, под водой на них лежит свет ряби (_glslBedLight), а третье число покачивания у них значит «сколько здесь тени»:
     * 1 света ряби нет вовсе (тень на дне), 0,6 он слабее в два с половиной раза (грани камней). Первое число у них: 1 камень, 0 песок
     * и тени на нём. Песок освещён ровно, его краска по глубине уже лежит в вершинах (_bedSand); у камней свет в две ступени, как у предметов
     */
    _propMaterial(bed) {
        const { THREE } = this;
        const u = this.uniforms;
        return this._material({
            uniforms: { uTime: u.uTime, uKeyDir: u.uKeyDir, ...(bed ? { uNoise: u.uNoise } : {}) },
            defines: bed ? { FW_BED: 1 } : {},
            vertexShader: `
attribute vec3 aColor;
attribute vec3 aSway;
uniform float uTime;
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vWorld;
${this._glslSway()}
${this._glslShoalBend()}
// У дна: здесь тень. У предметов: свет нарисован краской
varying float vShade;
// У дна: 1 камень, 0 песок и тени на нём
varying float vSolid;
void main() {
#ifdef FW_BED
    vec3 at = position;
    vShade = aSway.z;
    vSolid = aSway.x;
#else
    vec3 at = fwSway(position, aSway, uTime);
    vShade = aSway.y;
    vSolid = 0.0;
#endif
    vec4 world = modelMatrix * vec4(at, 1.0);
    vWorld = world.xyz;
#ifdef FW_BED
    // Дно, камни на нём и тени видны сквозь воду выше, чем лежат; свет и краска считаются по настоящему месту (vWorld)
    world.xyz = fwShoalBend(world.xyz);
#else
    // Рябь ломает то, что видно сквозь воду: подводная часть столба медленно ходит волной, чем глубже, тем заметнее
    world.x += sin(world.y * 8.0 + world.z * 1.3 + uTime * 1.6) * 0.014 * clamp(-world.y, 0.0, 1.0);
#endif
    vColor = aColor;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
}`,
            fragmentShader: `
${this._glslTones()}
${this._glslEdges()}
${this._glslPropLight()}
uniform vec3 uKeyDir;
uniform float uTime;
#ifdef FW_BED
uniform sampler2D uNoise;
${this._glslBedLight()}
#endif
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vWorld;
varying float vShade;
varying float vSolid;
void main() {
    vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
#ifndef FW_BED
    n = mix(n, vec3(0.0, 1.0, 0.0), step(0.5, vShade));
#endif
    vec3 col = vColor * fwPropLight(n, uKeyDir);
    // Чем глубже, тем темнее и синее: подводная часть столба и валуна уходит вниз, а не висит плоской тенью
    float deep = -vWorld.y;
    col *= mix(vec3(1.0), vec3(0.7, 0.86, 0.9), smoothstep(0.1, 1.6, deep));
#ifdef FW_BED
    // Песок и тени на нём освещены ровно: их краска по глубине уже лежит в вершинах. У камней свет свой, в две ступени
    col = mix(vColor * (1.0 + 0.05 * n.y), col, vSolid);
    // Свет ряби: сетка светлых прожилок на том, что смотрит вверх; у самой кромки воды и глубже трёх метров её нет, в тени тоже,
    // на камнях она слабее
    float wet = smoothstep(-0.02, 0.25, deep) * (1.0 - smoothstep(1.2, 3.2, deep));
    col += vColor * T_glintSun * (fwBedGlow(vWorld.xz, uTime) * 0.42 * wet * max(n.y, 0.0) * (1.0 - vShade));
#endif
    gl_FragColor = vec4(col, 1.0);
}`,
            side: THREE.DoubleSide,
        });
    }

    /**
     * Отражения предметов и тени листьев на воде. Сетка хранит сами предметы (их надводную часть попроще), а вершинный шейдер
     * переворачивает точку под воду и кладёт её на воду по лучу взгляда: на экране она стоит там же, где стояло бы отражение, при любой
     * камере. Перевёрнутые грани обходятся по часовой, поэтому рисуются «задние»: это как раз те, что обращены к глазам.
     * Краска с красным меньше нуля это тень на воде, а не отражение: точка остаётся на месте, сила тени в −r.
     */
    _mirrorMaterial() {
        const { THREE } = this;
        const u = this.uniforms;
        return this._material({
            uniforms: { uTime: u.uTime, uKeyDir: u.uKeyDir, uNoise: u.uNoise },
            vertexShader: `
attribute vec3 aColor;
attribute vec3 aSway;
uniform float uTime;
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vWorld;
varying float vHigh;
${this._glslSway()}
void main() {
    vec3 p = (modelMatrix * vec4(fwSway(position, aSway, uTime), 1.0)).xyz;
    vHigh = p.y;
    if (aColor.r >= 0.0) {
        vec3 twin = vec3(p.x, -p.y, p.z);
        // Рябь водит отражение из стороны в сторону тем сильнее, чем выше отражённая точка
        twin.x += sin(p.y * 7.0 + p.z * 2.3 + uTime * 1.9) * 0.02 * min(p.y, 1.0);
        p = mix(cameraPosition, twin, (cameraPosition.y - 0.004) / max(cameraPosition.y - twin.y, 0.001));
    } else {
        p.y = 0.004;
    }
    vWorld = p;
    vColor = aColor;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
            fragmentShader: `
${this._glslTones()}
${this._glslEdges()}
${this._glslPropLight()}
uniform vec3 uKeyDir;
uniform sampler2D uNoise;
uniform float uTime;
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vWorld;
varying float vHigh;
void main() {
    if (vColor.r < 0.0) {
        gl_FragColor = vec4(T_waterDeep * 0.45, -vColor.r);
        return;
    }
    // В отражении предмет темнее и холоднее: часть света уходит в воду
    vec3 col = vColor * fwPropLight(normalize(vNormal), uKeyDir) * vec3(0.62, 0.8, 0.88);
    // Чем положе взгляд, тем сильнее вода отражает: у мостков сквозь неё видно дно, и отражение едва заметно, вдали оно в полную силу
    float glance = 1.0 - normalize(cameraPosition - vWorld).y;
    float power = clamp(0.02 + 1.2 * pow(glance, 3.4), 0.0, 0.7);
    // Рябь рвёт отражение на полоски, дальше от предмета сильнее, а к вершине оно тает. Вблизи, где взгляд крутой, полосок нет:
    // отражение там слабое, и рваные куски читались бы плавающим мусором
    float streak = fwNoise(uNoise, vWorld.xz * vec2(0.9, 1.7) + uTime * vec2(0.03, 0.045)).a;
    float gate = mix(0.97, mix(0.74, 0.47, clamp(vHigh / 0.9, 0.0, 1.0)), smoothstep(0.56, 0.8, glance));
    float torn = fwEdge(gate - 0.02, gate + 0.02, streak, fwidth(streak));
    float fade = smoothstep(0.0, 0.04, vHigh) * (1.0 - 0.92 * smoothstep(0.4, 1.3, vHigh));
    gl_FragColor = vec4(col, power * (1.0 - torn) * fade);
}`,
            side: THREE.BackSide,
            transparent: true,
            depthWrite: false,
        });
    }

    // ===================================
    //  Дно и камни
    // ===================================

    /** Дно у мостков: видно сквозь воду там, где она прозрачная. На нём камни и тени. Шаги сборки воды, см. _raise в fishing-water3d.js. */
    *_terrainSteps() {
        const { THREE } = this;
        const look = this.look;
        const t = this.tones;
        const rnd = this._dice(5);
        const shade = FishingWater3D.shade;
        const shapes = new FishingWater3DShapes();
        const form = this._forms(shapes);

        // Дно под всей картой глубины и на метр за её край, ближний край у кромки воды. Сетка гуще у мостков, дальше вода непрозрачна
        // и хватает крупных клеток. Нормали гладкие, краска по глубине
        const west = look.map.x - 1, east = look.map.x + look.map.size + 1, north = look.map.z - 1, south = look.shoreZ + 0.1;
        const xs = [west, ...[-9.5, -7, -5.2, -4, -3, -2.2, -1.5, -0.75, 0, 0.75, 1.5, 2.2, 3, 4, 5.2, 7, 9.5].filter(x => x > west + 1 && x < east - 1), east];
        const zs = [north, ...[-16.5, -13, -10.5, -8.5, -7, -6, -5, -4.2, -3.4, -2.6, -1.8, -1, -0.2, 0.6].filter(z => z > north + 1 && z < south - 0.4), south];
        const node = (x, z) => {
            const y = this._ground(x, z);
            return { at: [x, y, z], tone: this._bedSand(x, y, z) };
        };
        for (let j = 0; j + 1 < zs.length; j++) {
            if ((j & 3) === 0) yield;
            for (let i = 0; i + 1 < xs.length; i++) {
                const a = node(xs[i], zs[j]), b = node(xs[i + 1], zs[j]), c = node(xs[i + 1], zs[j + 1]), d = node(xs[i], zs[j + 1]);
                form.tri(a.at, d.at, c.at, a.tone, d.tone, c.tone);
                form.tri(a.at, c.at, b.at, a.tone, c.tone, b.tone);
            }
        }
        const soft = [[0, form.count()]];

        // Тень на дне: выпуклый контур упавших точек, чуть выше дна. Третье число покачивания: какую долю света ряби здесь убрать,
        // в тени всю. Первое число: 1 у граней камня, им шейдер даёт свой свет, см. _propMaterial
        const dark = [0, 0, 1], dim = [1, 0, 0.6];
        const shadow = (points, k = 1) => {
            const outline = this._hull(points.map(p => this._shadeFall(p[0], p[1], p[2])));
            if (outline.length < 3) return;
            const spot = (p) => {
                const y = this._ground(p[0], p[1]);
                return { at: [p[0], y + 0.014, p[1]], tone: this._bedSand(p[0], y, p[1]).map((v, i) => v * (1 - k * [0.3, 0.2, 0.15][i])) };
            };
            const middle = spot([outline.reduce((sum, p) => sum + p[0], 0) / outline.length, outline.reduce((sum, p) => sum + p[1], 0) / outline.length]);
            for (let i = 0; i < outline.length; i++) {
                const a = spot(outline[i]), b = spot(outline[(i + 1) % outline.length]);
                form.tri(middle.at, b.at, a.at, middle.tone, b.tone, a.tone, dark);
            }
        };

        // Камни: грани плоские, у каждой чуть своя краска. Под водой камень темнее и зеленее, над водой сухой, у самой воды мокрая кромка
        const paints = {
            under: form.mix(shade(t.stone, 0.92), [0.32, 0.5, 0.46], 0.3),
            wet: form.mix(shade(t.stone, 0.7), [0.16, 0.24, 0.3], 0.25),
            dry: t.stone,
            lit: t.stoneLit,
        };
        // То, что у валуна над водой, уходит в сетку предметов (см. _propSteps): она видна и на упрощённом качестве, где дна нет
        this.stoneCaps = [];
        for (const stone of this.stones) {
            yield;
            const { rings, sides, apex } = stone;
            const sunk = stone.water < 0;
            const cap = sunk ? form.mix(paints.under, t.stoneLit, 0.55) : paints.lit;
            // К подошве камень уходит в цвет песка, как занесённый: он стоит в дне, а не лежит на нём отдельным бруском. Доля песка по кольцам снизу вверх:
            // у валуна подводная часть высокая, и переход длинный
            const silt = new Map();
            rings.forEach((ring, k) => ring.forEach(p => silt.set(p, (sunk ? [0.5] : [0.85, 0.5, 0.15])[k] ?? 0)));
            const paint = (p, tone) => (silt.get(p) ? form.mix(tone, this._bedSand(p[0], p[1], p[2]), silt.get(p)) : tone);
            // Свет ряби на камне слабее, чем на песке: в полную силу прожилки спорят со светом граней, и камень теряет объём
            const face = (seen, a, b, c, tone) => {
                if (!seen) form.tri(a, b, c, paint(a, tone), paint(b, tone), paint(c, tone), dim);
                else this.stoneCaps.push([a, b, c, tone]);
            };
            for (let k = 0; k + 1 < rings.length; k++) {
                const tone = paints[stone.bands[k]];
                const seen = !sunk && k >= stone.water;
                for (let i = 0; i < sides; i++) {
                    const j = (i + 1) % sides;
                    const a0 = rings[k][i], a1 = rings[k + 1][i], b1 = rings[k + 1][j], b0 = rings[k][j];
                    // Диагональ через раз: грани не закручиваются в одну сторону
                    const faces = (i + k) % 2 ? [[a0, a1, b1], [a0, b1, b0]] : [[a0, a1, b0], [a1, b1, b0]];
                    face(seen, ...faces[0], shade(tone, 0.95 + rnd() * 0.1));
                    face(seen, ...faces[1], shade(tone, 0.95 + rnd() * 0.1));
                }
            }
            const top = rings[rings.length - 1];
            for (let i = 0; i < sides; i++) face(!sunk, apex, top[(i + 1) % sides], top[i], shade(cap, 0.96 + rnd() * 0.08));
            shadow([...rings.flat(), apex]);
        }

        // Тени старых столбов. Тени настила и столбов под ним на дне нет: она ложится вперёд на треть метра, и с глаз игрока эту полосу дна
        // закрывает сам настил
        for (const post of this.posts) {
            if (!post.old) continue;
            const ring = [];
            // К вершине тень сужается и сама она светлее тени камня: длинная тёмная полоса читалась бы бревном на дне
            for (let i = 0; i < 6; i++) {
                const a = i / 6 * Math.PI * 2, x = Math.cos(a) * post.r, z = Math.sin(a) * post.r;
                ring.push([post.x + x, this._ground(post.x, post.z), post.z + z], [post.x + x * 0.9, 0, post.z + z * 0.9], [post.x + post.lean[0] * post.top + x * 0.45, post.top, post.z + post.lean[1] * post.top + z * 0.45]);
            }
            shadow(ring, 0.6);
        }

        yield;
        const geometry = shapes.build(THREE);
        yield;
        this._softNormals(geometry, soft);
        yield;
        this.terrain = new THREE.Mesh(this._geometry(geometry), this._propMaterial(true));
        this.group.add(this.terrain);
    }

    // ===================================
    //  Мостки, столбы, кувшинки, камыш и их отражения
    // ===================================

    /**
     * Мостки, столбы, кувшинки и камыш одной сеткой и их отражения второй. Шаги сборки воды, см. _raise в fishing-water3d.js: yield перед каждым
     * предметом, ряды случайных чисел и порядок граней те же, что у сборки одним куском
     */
    *_propSteps() {
        const { THREE } = this;
        const { pier } = this.look;
        const t = this.tones;
        const shapes = new FishingWater3DShapes();
        const form = this._forms(shapes);
        // Отражения и тени на воде собираются рядом с самими предметами, в свою сетку
        const twin = new FishingWater3DShapes();
        const mirror = this._forms(twin);
        const shade = FishingWater3D.shade;
        const mix = form.mix;
        const soft = [];
        const turnOf = (x, z) => Math.atan2(z, x);

        // Надводная часть валунов и её отражение, грани собраны в _terrainSteps
        for (const [a, b, c, tone] of this.stoneCaps) {
            form.tri(a, b, c, tone);
            mirror.tri(a, b, c, tone);
        }
        this.stoneCaps = null;

        // Настил: доски поперёк, каждая чуть своя: тон, ширина, перекос, высота. Ближняя к игроку кромка доски светлая (свет идёт из-за
        // спины), дальняя темнее, в щели тень. Рисуется только то, что может попасть в кадр, см. шапку
        let rnd = this._dice(4);
        const thick = 0.05, bevel = 0.012;
        const back = Math.min(pier.back, 1);
        const gapTone = shade(t.plankEdge, 0.5);
        let row = 0;
        for (let z = pier.end + pier.plank / 2; z < back; z += pier.plank, row++) {
            if ((row & 3) === 0) yield;
            const tone = shade(row % 3 === 1 ? t.plankAlt : t.plank, 0.95 + rnd() * 0.1);
            const off = (rnd() - 0.5) * 0.03, wide = pier.width + (rnd() - 0.5) * 0.06, deep = pier.plank - 0.013 - rnd() * 0.007;
            const skew = (rnd() - 0.5) * 0.007, y = pier.top - rnd() * 0.004;
            const x0 = off - wide / 2;
            // Точка доски: u от 0 у левого торца до 1 у правого, v от 0 у дальней кромки до deep у ближней
            const at = (u, v, lift = 0) => [x0 + wide * u, y + lift, z - deep / 2 + v + skew * (u - 0.5)];
            const face = (v0, v1, paint, lift = 0) => form.quad(at(0, v0, lift), at(0, v1, lift), at(1, v1, lift), at(1, v0, lift), paint);
            face(0, bevel, shade(tone, 0.9));
            face(bevel, deep - bevel, tone);
            face(deep - bevel, deep, shade(tone, 1.1));
            // Ближняя стенка доски видна в щели, торцы у первых досок могут попасть в край кадра
            form.quad(at(0, deep, -thick), at(1, deep, -thick), at(1, deep), at(0, deep), gapTone);
            if (row < 5) {
                form.quad(at(0, 0, -thick), at(0, deep, -thick), at(0, deep), at(0, 0), t.plankEdge);
                form.quad(at(1, deep, -thick), at(1, 0, -thick), at(1, 0), at(1, deep), t.plankEdge);
            }
            if (row > 5) continue;
            // Волокна: длинные тонкие линзы вдоль доски, по одной на дорожку, чтобы не слипались. Изредка сучок
            const grain = shade(tone, 0.9);
            // Сучок на второй и четвёртой доске. На первой его нет: в покое её дальняя половина лежит по самому низу кадра, и сучок резался бы краем
            const knot = row === 1 || row === 3 ? Math.floor(rnd() * 3) : -1;
            for (let lane = 0; lane < 3; lane++) {
                const v = bevel + (lane + 0.3 + rnd() * 0.4) / 3 * (deep - 2 * bevel);
                const u = 0.18 + rnd() * 0.64, long = (0.14 + rnd() * 0.3) / wide, fat = 0.0028 + rnd() * 0.0022, drift = (rnd() - 0.5) * 0.008;
                if (lane === knot) {
                    const ring = [], big = 0.7 + rnd() * 0.5;
                    for (let i = 0; i < 7; i++) ring.push(at(u + Math.cos(i / 7 * Math.PI * 2) * 0.02 * big / wide, v + Math.sin(i / 7 * Math.PI * 2) * 0.009 * big, 0.0009));
                    for (let i = 0; i < 7; i++) form.tri(at(u, v, 0.0009), ring[(i + 1) % 7], ring[i], shade(tone, 0.78));
                    form.quad(at(u - 0.02 / wide - long * 0.7, v, 0.0006), at(u, v + 0.013 * big, 0.0006), at(u + 0.02 / wide + long * 0.7, v, 0.0006), at(u, v + 0.0085 * big, 0.0006), grain);
                    continue;
                }
                if (rnd() < 0.2) continue;
                form.quad(at(u - long, v - drift, 0.0006), at(u, v + fat, 0.0006), at(u + long, v + drift, 0.0006), at(u, v - fat, 0.0006), grain);
            }
        }
        // Под настилом темно: сквозь щели не должно светить дно
        const under = pier.top - thick - 0.004, edge = pier.width / 2 + 0.02;
        form.quad([-edge, under, pier.end + 0.012], [-edge, under, back], [edge, under, back], [edge, under, pier.end + 0.012], shade(t.plankEdge, 0.36));

        // Столбы уходят в дно. Круглые, с гладкими нормалями: граница света идёт ровной линией. У воды тёмная мокрая кромка,
        // под водой ствол зеленеет, верх светлее. У старых столбов спил с годовым кольцом и трещины
        rnd = this._dice(6);
        const posts = [];
        for (const post of this.posts) {
            yield;
            const bed = this._ground(post.x, post.z);
            const sides = post.old ? 10 : 8;
            const turn = rnd() * Math.PI * 2, slant = rnd() * Math.PI * 2;
            const bumps = [];
            const damp = [];
            for (let i = 0; i < sides; i++) {
                bumps.push(1 + (rnd() - 0.5) * 0.05);
                damp.push(0.046 + 0.009 * Math.sin(i * 2.4 + turn) + rnd() * 0.006);
            }
            const at = (i, y, share) => {
                const k = ((i % sides) + sides) % sides, a = turn + k / sides * Math.PI * 2, r = post.r * share * bumps[k];
                return [post.x + post.lean[0] * y + Math.cos(a) * r, y, post.z + post.lean[1] * y + Math.sin(a) * r];
            };
            // Спил чуть наклонён
            const cut = i => post.top + (post.old ? 0.011 * Math.cos(turn + i / sides * Math.PI * 2 - slant) : 0);
            const wood = t.post, pale = mix(t.post, t.postTop, 0.24), wet = shade(mix(t.post, [0.14, 0.18, 0.2], 0.25), 0.7), weed = mix(shade(t.post, 0.8), [0.24, 0.5, 0.36], 0.42);
            // Вода красит подводную часть ствола ровно, по глубине дна рядом. Чтобы у самой воды ствол всё же был рыжим, а в глубине уходил
            // в зелень, верх подводной части красится с запасом: красного больше, зелёного и синего нет
            const dunk = [wet[0] * 1.9, wet[1] * 0.5, 0];
            // Уровень: высота, доля радиуса, краска; четвёртое true: следующий уровень стоит на той же высоте (резкая смена краски), пояса между ними нет.
            // Под водой кольца идут часто: рябь водит подводную часть волной (см. вершинный шейдер), и волне нужны точки
            const levels = [[() => bed - 0.3, 1.12, weed]];
            const rings = post.old ? Math.max(2, Math.ceil(-bed / 0.14)) : 1;
            for (let s = rings; s >= 1; s--) {
                const y = bed * s / rings;
                levels.push([() => y, 1.05 + 0.06 * s / rings, mix(dunk, weed, Math.min(1, -y / 0.32))]);
            }
            levels.push(
                [() => 0, 1.05, dunk, true],
                [() => 0, 1.05, wet],
                [i => damp[i % sides], 1.045, wet, true],
                [i => damp[i % sides], 1.045, wood],
                [() => post.top * 0.6, 1, wood],
                [i => cut(i) - 0.028, 0.985, pale],
                [i => cut(i), 0.9, pale],
            );
            const from = form.count();
            for (let k = 0; k + 1 < levels.length; k++) {
                if (levels[k][3]) continue;
                const [y0, r0, c0] = levels[k], [y1, r1, c1] = levels[k + 1];
                for (let i = 0; i < sides; i++) form.quad(at(i, y0(i), r0), at(i, y1(i), r1), at(i + 1, y1(i + 1), r1), at(i + 1, y0(i + 1), r0), c0, c1);
            }
            soft.push([from, form.count()]);
            // Спил: край, годовое кольцо, сердцевина
            const middle = [post.x + post.lean[0] * post.top, post.top, post.z + post.lean[1] * post.top];
            const ringAt = (i, share) => {
                const p = at(i, cut(i), 0.9);
                return [middle[0] + (p[0] - middle[0]) * share, middle[1] + (p[1] - middle[1]) * share, middle[2] + (p[2] - middle[2]) * share];
            };
            const cuts = post.old ? [[1, 0.66, t.postTop], [0.66, 0.5, shade(t.postTop, 0.82)], [0.5, 0.14, shade(t.postTop, 1.03)], [0.14, 0, shade(t.postTop, 0.8)]] : [[1, 0, t.postTop]];
            for (const [outer, inner, tone] of cuts) {
                for (let i = 0; i < sides; i++) {
                    if (inner > 0) form.quad(ringAt(i, outer), ringAt(i, inner), ringAt(i + 1, inner), ringAt(i + 1, outer), tone);
                    else form.tri(middle, ringAt(i + 1, outer), ringAt(i, outer), tone);
                }
            }
            const eye = turnOf(-post.x, -post.z) - turn;
            let ropeLow = 0, ropeHigh = 0;
            if (post.rope) {
                // Верёвка: витки один над другим, каждый чуть перекошен. Виток это круглый валик, прижатый к столбу, с гладкими нормалями
                const thick = 0.019, pitch = thick * 1.92;
                ropeLow = post.top - 0.1 - post.rope * pitch;
                ropeHigh = ropeLow + post.rope * pitch;
                const profile = [[-90, 0.78], [-30, 0.94], [30, 1], [90, 0.96]].map(([degrees, k]) => [Math.cos(degrees * Math.PI / 180) * thick - 0.002, Math.sin(degrees * Math.PI / 180) * thick, shade(t.rope, k)]);
                for (let c = 0; c < post.rope; c++) {
                    const start = form.count();
                    const mid = ropeLow + pitch * (c + 0.5), tiltAt = rnd() * Math.PI * 2, tilt = 0.003 + rnd() * 0.005;
                    const ring = (i, [out, lift]) => {
                        const p = at(i, mid + lift, 1);
                        const a = turn + (i % sides) / sides * Math.PI * 2;
                        return [p[0] + Math.cos(a) * out, p[1] + tilt * Math.cos(a - tiltAt), p[2] + Math.sin(a) * out];
                    };
                    for (let k = 0; k + 1 < profile.length; k++) {
                        for (let i = 0; i < sides; i++) form.quad(ring(i, profile[k]), ring(i, profile[k + 1]), ring(i + 1, profile[k + 1]), ring(i + 1, profile[k]), profile[k][2], profile[k + 1][2]);
                    }
                    soft.push([start, form.count()]);
                }
            }
            if (post.rope && post.old) {
                // Свободный конец свисает из-под нижнего витка на стороне, обращённой к игроку, на конце узел. Уровень: высота, отступ от столба, радиус.
                // У столба под углом настила конца нет: верёвка там над самыми досками, и конец уходил бы в доску
                const a = turn + eye - 0.5, strand = shade(t.rope, 0.9);
                const hang = [[ropeLow + 0.012, 0.004, 0.01, strand], [ropeLow - 0.05, 0.016, 0.01, strand], [ropeLow - 0.108, 0.013, 0.01, strand], [ropeLow - 0.114, 0.013, 0.018, t.rope], [ropeLow - 0.136, 0.013, 0.018, t.rope], [ropeLow - 0.15, 0.013, 0.005, shade(t.rope, 0.85)]];
                const loop = ([y, out, r], i) => {
                    const b = a + i / 5 * Math.PI * 2, far = post.r + out + r;
                    return [post.x + post.lean[0] * y + Math.cos(a) * far + Math.cos(b) * r, y, post.z + post.lean[1] * y + Math.sin(a) * far + Math.sin(b) * r];
                };
                const start = form.count();
                for (let k = 0; k + 1 < hang.length; k++) {
                    for (let i = 0; i < 5; i++) form.quad(loop(hang[k + 1], i), loop(hang[k], i), loop(hang[k], (i + 1) % 5), loop(hang[k + 1], (i + 1) % 5), hang[k + 1][3], hang[k][3]);
                }
                soft.push([start, form.count()]);
            }
            if (post.old) {
                // Трещины на стороне, обращённой к игроку: короткие от спила и длинные ниже верёвки. Метка: угол от взгляда, верх, длина, увод вбок
                const below = post.rope ? ropeLow - 0.035 : post.top - 0.034;
                const marks = post.rope ? [[-0.8, post.top - 0.034, 0.05, 0.02], [0.45, post.top - 0.034, 0.045, -0.02], [-0.25, below, 0.2, 0.04], [1.05, below - 0.04, 0.13, -0.03]] : [[-0.6, below, 0.17, 0.04], [0.75, below, 0.1, -0.03]];
                for (const [aside, y, long, drift] of marks) {
                    const k = (eye + aside) / (Math.PI * 2) * sides, wide = 0.07;
                    const point = (shift, high) => {
                        const a = turn + (k + shift) / sides * Math.PI * 2, r = post.r * 1.0 + 0.0025;
                        return [post.x + post.lean[0] * high + Math.cos(a) * r, high, post.z + post.lean[1] * high + Math.sin(a) * r];
                    };
                    form.tri(point(-wide, y), point(wide, y), point(drift * 4, y - long), shade(wood, 0.55));
                }
            }
            posts.push({ post, ropeLow, ropeHigh, wood });
        }
        // Отражения старых столбов: тот же столб попроще, с частыми кольцами, чтобы рябь могла вести его из стороны в сторону
        yield;
        for (const { post, ropeLow, ropeHigh, wood } of posts) {
            if (!post.old) continue;
            const sides = 6;
            const heights = [0];
            for (let y = 0.09; y < post.top - 0.03; y += 0.09) heights.push(y);
            if (post.rope) heights.push(ropeLow, ropeHigh);
            heights.push(post.top);
            heights.sort((a, b) => a - b);
            const at = (i, y, r) => {
                const a = i / sides * Math.PI * 2;
                return [post.x + post.lean[0] * y + Math.cos(a) * r, y, post.z + post.lean[1] * y + Math.sin(a) * r];
            };
            for (let k = 0; k + 1 < heights.length; k++) {
                const y0 = heights[k], y1 = heights[k + 1];
                if (y1 - y0 < 0.001) continue;
                const rope = post.rope && y0 >= ropeLow - 0.001 && y1 <= ropeHigh + 0.001;
                const tone = rope ? mix(wood, t.rope, 0.3) : wood, r = post.r * 1.03 + (rope ? 0.017 : 0);
                for (let i = 0; i < sides; i++) mirror.quad(at(i, y0, r), at(i, y1, r), at(i + 1, y1, r), at(i + 1, y0, r), tone);
            }
        }

        // Кувшинки: лист с вырезом лежит на самой воде, середина светлее, край темнее со стороны, дальней от света. Лист водит на стебле.
        // Под листом на воде тень: без неё он не лежит на воде, а нарисован поверх
        rnd = this._dice(7);
        const light = turnOf(this.look.keyDir[0], this.look.keyDir[2]);
        for (const pad of this.pads) {
            yield;
            const cuts = pad.near ? 16 : 10, gap = 0.36, y = 0.006;
            const sway = [0.2, 0, pad.phase];
            const tone = shade(t.pad, 0.95 + rnd() * 0.1), heart = shade(t.padLit, 0.96 + rnd() * 0.08);
            const rim = [], mid = [], cast = [];
            const lean = 0.022 + pad.r * 0.06;
            for (let i = 0; i <= cuts; i++) {
                const a = pad.turn + gap / 2 + (i / cuts) * (Math.PI * 2 - gap);
                const r = pad.r * (1 + 0.035 * Math.sin(a * 3 + pad.phase) + 0.02 * Math.sin(a * 5 + pad.phase * 2));
                rim.push([pad.x + Math.cos(a) * r, y, pad.z + Math.sin(a) * r, a]);
                mid.push([pad.x + Math.cos(a) * r * 0.58, y + 0.002, pad.z + Math.sin(a) * r * 0.58]);
                cast.push([pad.x + Math.cos(a) * r * 1.05 - Math.cos(light) * lean, 0, pad.z + Math.sin(a) * r * 1.05 - Math.sin(light) * lean]);
            }
            const centre = [pad.x, y + 0.003, pad.z], under = [pad.x - Math.cos(light) * lean, 0, pad.z - Math.sin(light) * lean];
            for (let i = 0; i < cuts; i++) {
                const side = shade(tone, 1 + 0.09 * Math.cos((rim[i][3] + rim[i + 1][3]) / 2 - light));
                form.tri(centre, mid[i + 1], mid[i], i % 2 ? heart : shade(heart, 0.94), undefined, undefined, sway);
                form.quad(mid[i], mid[i + 1], rim[i + 1], rim[i], side, undefined, undefined, undefined, sway);
                mirror.tri(under, cast[i], cast[i + 1], [-0.3, 0, 0], undefined, undefined, sway);
            }
            if (!pad.flower) continue;
            // Цветок: два венца лепестков, внешний лежит, внутренний стоит, в середине жёлтая шапочка. Свет у цветка нарисован краской:
            // теневая половинка лепестка своего тона, а нормали смотрят вверх, иначе белый лепесток в тени становится серым
            const pink = pad.flower === 'pink';
            const outer = pink ? [t.petalPink, shade(t.petalPink, 0.82)] : [shade(t.petal, 0.97), [0.8, 0.85, 0.97]];
            const inner = pink ? [mix(t.petalPink, t.petal, 0.4), t.petalPink] : [t.petal, [0.88, 0.91, 1]];
            const size = 0.085 + 0.14 * Math.min(0.25, pad.r);
            const fx = pad.x + Math.cos(pad.turn + Math.PI) * pad.r * 0.2, fz = pad.z + Math.sin(pad.turn + Math.PI) * pad.r * 0.2, fy = y + 0.004;
            const spin = rnd() * Math.PI * 2;
            const own = [sway[0], 1, sway[2]];
            for (const [count, base, reach, lift, fat, turn, tones] of [[8, 0.16, 1, 0.24, 0.33, 0, outer], [6, 0.08, 0.64, 0.56, 0.4, 0.39, inner]]) {
                for (let i = 0; i < count; i++) {
                    const a = spin + turn + i / count * Math.PI * 2;
                    const point = (angle, r, high) => [fx + Math.cos(angle) * r * size, fy + high * size, fz + Math.sin(angle) * r * size];
                    const root = point(a, base, lift * 0.3), tip = point(a, reach, lift), left = point(a - fat, (base + reach) * 0.58, lift * 0.66), right = point(a + fat, (base + reach) * 0.58, lift * 0.66);
                    // Светлая половинка та, что повёрнута к свету
                    const turned = Math.sin(a - light) > 0 ? 0 : 1;
                    form.tri(root, left, tip, tones[turned], undefined, undefined, own);
                    form.tri(root, tip, right, tones[1 - turned], undefined, undefined, own);
                }
            }
            const start = shapes.sway.length;
            shapes.prism(fx, fz, fy + 0.14 * size, fy + 0.42 * size, 0.18 * size, 0.11 * size, 6, mix(t.pollen, [0.98, 0.56, 0.09], 0.45), t.pollen, spin);
            for (let k = start; k < shapes.sway.length; k += 3) {
                shapes.sway[k] = own[0];
                shapes.sway[k + 1] = own[1];
                shapes.sway[k + 2] = own[2];
            }
        }

        // Камыш: у растения несколько лент-листьев и, у части, стебель с початком. Лист смотрит на игрока широкой стороной, гнётся
        // наружу и качается тем сильнее, чем выше точка. Свет у листа нарисован краской: от корня к кончику он светлеет, листья со стороны солнца
        // светлее остальных. По настоящему наклону граней гнутая лента делилась бы на светлые и тёмные куски с резкой границей поперёк
        const bend = y => (y > 0 ? y * y * 0.5 : 0);
        for (const plant of this.reeds) {
            yield;
            rnd = FishingWater3D.rng(plant.seed);
            const toEye = turnOf(-plant.x, -plant.z);
            // Второе число 1: свет нарисован краской, так у листьев; у стебля и початка свет настоящий, початок от него круглый
            const swayAt = y => [bend(y), 0, plant.phase], leafAt = y => [bend(y), 1, plant.phase];
            for (let l = 0; l < plant.leaves; l++) {
                const out = plant.turn + (l + rnd() * 0.5) / plant.leaves * Math.PI * 2;
                const tall = plant.tall * (0.6 + rnd() * 0.42), lean = tall * (0.1 + rnd() * 0.2), wide = 0.014 + rnd() * 0.006;
                const face = toEye + Math.PI / 2 + (rnd() - 0.5);
                const wx = Math.cos(face), wz = Math.sin(face), ox = Math.cos(out), oz = Math.sin(out);
                const tone = mix(t.reedDark, t.reed, FishingWater3D.clamp(0.5 + 0.3 * Math.cos(out - light) + (rnd() - 0.5) * 0.6, 0, 1)), low = shade(tone, 0.72), high = shade(tone, 1.04);
                const spine = (share) => {
                    const y = -0.06 + (tall + 0.06) * share, up = Math.max(0, y) / tall;
                    return [plant.x + ox * (0.012 + lean * up * up), y, plant.z + oz * (0.012 + lean * up * up)];
                };
                const stops = [[0, 0.86], [0.4, 1], [0.74, 0.62]].map(([share, fat]) => {
                    const p = spine(share), w = wide * fat;
                    return { left: [p[0] - wx * w, p[1], p[2] - wz * w], right: [p[0] + wx * w, p[1], p[2] + wz * w], tone: mix(low, high, share), sway: leafAt(p[1]) };
                });
                const tip = spine(1);
                for (let k = 0; k + 1 < stops.length; k++) {
                    const a = stops[k], b = stops[k + 1];
                    form.quad(a.left, b.left, b.right, a.right, a.tone, b.tone, b.tone, a.tone, a.sway, b.sway, b.sway, a.sway);
                }
                const top = stops[stops.length - 1];
                form.tri(top.left, tip, top.right, top.tone, high, top.tone, top.sway, leafAt(tip[1]), top.sway);
                // Отражение листа: один треугольник от воды до кончика, с обеих сторон
                const a = [stops[0].left[0], 0, stops[0].left[2]], b = [stops[0].right[0], 0, stops[0].right[2]];
                mirror.tri(a, tip, b, tone, undefined, undefined, undefined, swayAt(tip[1]), [0, 0, 0]);
                mirror.tri(a, b, tip, tone, undefined, undefined, undefined, [0, 0, 0], swayAt(tip[1]));
            }
            if (!plant.head) continue;
            // Стебель с початком: стебель тонкий трёхгранный, початок круглый с гладкими нормалями и шипом сверху
            const tall = plant.tall * (0.9 + rnd() * 0.28), lean = tall * (rnd() - 0.5) * 0.14, way = rnd() * Math.PI * 2;
            const long = 0.16 + rnd() * 0.06, headLow = tall - long - 0.07, headHigh = tall - 0.07;
            const axis = (y) => {
                const up = Math.max(0, y) / tall;
                return [plant.x + Math.cos(way) * lean * up * up, y, plant.z + Math.sin(way) * lean * up * up];
            };
            const ring = (y, r, sides, turn = 0) => {
                const c = axis(y), list = [];
                for (let i = 0; i <= sides; i++) list.push([c[0] + Math.cos(turn + i / sides * Math.PI * 2) * r, y, c[2] + Math.sin(turn + i / sides * Math.PI * 2) * r]);
                return list;
            };
            const tube = (to, levels, sides, tones, turn = 0) => {
                for (let k = 0; k + 1 < levels.length; k++) {
                    const low = ring(levels[k][0], levels[k][1], sides, turn), high = ring(levels[k + 1][0], levels[k + 1][1], sides, turn);
                    const s0 = swayAt(levels[k][0]), s1 = swayAt(levels[k + 1][0]);
                    for (let i = 0; i < sides; i++) to.quad(low[i], high[i], high[i + 1], low[i + 1], tones[k], tones[k + 1], tones[k + 1], tones[k], s0, s1, s1, s0);
                }
            };
            const stem = mix(t.reedDark, t.reed, 0.35);
            tube(form, [[-0.06, 0.009], [headLow - 0.02, 0.006]], 3, [shade(stem, 0.8), stem], toEye);
            const start = form.count();
            const cob = t.cattail;
            tube(form, [[headLow - 0.02, 0.006], [headLow, 0.027], [headLow + long * 0.5, 0.031], [headHigh - 0.014, 0.026], [headHigh, 0.006]], 5, [shade(cob, 0.8), shade(cob, 0.92), cob, shade(cob, 1.08), shade(cob, 0.95)], toEye);
            soft.push([start, form.count()]);
            tube(form, [[headHigh, 0.006], [headHigh + 0.085, 0.001]], 3, [stem, shade(stem, 1.1)], toEye);
            // Отражение: стебель лентой с обеих сторон, початок трёхгранный
            const wx = Math.cos(toEye + Math.PI / 2) * 0.008, wz = Math.sin(toEye + Math.PI / 2) * 0.008;
            const foot = axis(0), neck = axis(headLow);
            const s0 = [0, 0, 0], s1 = swayAt(headLow);
            mirror.quad([foot[0] - wx, 0, foot[2] - wz], [neck[0] - wx, headLow, neck[2] - wz], [neck[0] + wx, headLow, neck[2] + wz], [foot[0] + wx, 0, foot[2] + wz], stem, stem, stem, stem, s0, s1, s1, s0);
            mirror.quad([foot[0] + wx, 0, foot[2] + wz], [neck[0] + wx, headLow, neck[2] + wz], [neck[0] - wx, headLow, neck[2] - wz], [foot[0] - wx, 0, foot[2] - wz], stem, stem, stem, stem, s0, s1, s1, s0);
            tube(mirror, [[headLow, 0.024], [headHigh, 0.022]], 3, [cob, cob], toEye);
        }

        yield;
        const geometry = shapes.build(THREE);
        yield;
        this._softNormals(geometry, soft);
        yield;
        this.props = new THREE.Mesh(this._geometry(geometry), this._propMaterial(false));
        this.group.add(this.props);
        yield;

        // Отражения и тени на воде: один вызов, рисуется после воды и до тела улова (у него renderOrder 6), кругов и пены
        this.mirror = null;
        if (twin.pos.length) {
            this.mirror = new THREE.Mesh(this._geometry(twin.build(THREE)), this._mirrorMaterial());
            this.mirror.frustumCulled = false;
            this.mirror.renderOrder = 5.8;
            this.group.add(this.mirror);
        }
    }
}
