// =============================================
//  «Рыбалка» в 3D, часть FishingRender3D: снасть: удилище с изгибом, катушка, рукоять, леска и поплавок как предметы, их материалы и движение.
//  Зона «снасть» волны шлифовки, см. «Карта файлов» в devtools/FISHING-POLISH.md.
//  Методы этого класса один раз переносятся в прототип FishingRender3D (FishingRender3D.assemble в fishing-scene3d.js) и работают так, будто
//  написаны в нём самом: this это FishingRender3D, имена и поля общие. Устройство целого описано в шапке fishing-scene3d.js.
// =============================================
class FishingRender3DRod {
    /**
     * Удилище: трубка из колец, которая каждый кадр ложится на изогнутую ось. Комель жёсткий, гнётся верх. От руки к кончику:
     * пробковая рукоять с поясками, золотое кольцо, тёмное гнездо катушки с конусом, ещё кольцо, яркий бланк с двумя светлыми
     * обмотками и шарик на кончике: по нему читается кивок.
     * Столбцы вершин трубки стоят не по кругу поровну, а от глаза: два на краях силуэта, остальные там, где по трубке идут полосы
     * света, см. _bendRod. Краска меняется жёстко: на стыке два кольца в одном месте, поэтому градиента между частями нет.
     */
    _buildRod() {
        const { T } = this;
        const look = FISHING_3D.rod;
        const tones = FISHING_3D.tones;
        const { mix } = FishingRender3D;
        const stuffs = FishingRender3DRod.stuffs;
        const long = look.length;
        const rings = [];
        // Кольцо: место от торца в метрах, радиус, материал. Материал сменился в том же месте: уступ между радиусами достаётся
        // той части, что толще, и красится целиком в её цвет
        const ring = (at, radius, stuff) => {
            const last = rings[rings.length - 1];
            const push = (r, name) => {
                // wide: полуширина блика в радианах по порогу шейдера; spare: сколько нормали двух столбцов блика отступают за его края
                const wide = Math.acos(mix(0.992, 0.9, stuffs[name].gloss));
                rings.push({ at: at / long, radius: r, stuff: name, kind: stuffs[name].gloss > 0 ? 1 : 0, wide, spare: wide * (1 / (stuffs[name].streak ?? 1) - 1), glow: Boolean(stuffs[name].glow), lift: 0, lat: 0, mount: false });
            };
            if (last && last.stuff !== stuff && last.at === at / long && last.radius !== radius) push(Math.min(last.radius, radius), radius > last.radius ? stuff : last.stuff);
            push(radius, stuff);
            return rings[rings.length - 1];
        };
        // Торец рукояти всегда за правым краем кадра (в нём рука), поэтому он просто закрыт
        ring(0, 0.001, 'cork');
        ring(0, 0.0226, 'cork');
        // Пояски пробки: узкая тёмная полоса с мягким краем
        for (const at of [0.115, 0.18, 0.245, 0.305]) {
            ring(at - 0.004, 0.0224, 'cork');
            ring(at, 0.0216, 'groove');
            ring(at + 0.004, 0.0224, 'cork');
        }
        ring(0.338, 0.022, 'cork');
        ring(0.338, 0.0248, 'trim');
        ring(0.35, 0.0248, 'trim');
        ring(0.35, 0.0264, 'seat');
        ring(0.404, 0.0264, 'seat').mount = true;
        ring(0.458, 0.0264, 'seat');
        ring(0.482, 0.0192, 'seat');
        ring(0.482, 0.0174, 'trim');
        ring(0.493, 0.0174, 'trim');
        // Бланк сходит к кончику, чаще колец там, где он гнётся. Шарик садится на бланк там, где их радиусы равны
        const bead = 0.024;
        const thin = 0.0062;
        const neck = Math.asin(thin / bead);
        const end = long - 0.02 - bead * Math.cos(neck);
        const blank = at => mix(0.0128, thin, (at - 0.493) / (end - 0.493));
        const cuts = [0.493, 1.56, 1.635, 2.4, 2.46, end];
        cuts.slice(0, -1).forEach((from, i) => {
            const to = cuts[i + 1];
            const steps = Math.max(1, Math.round((to - from) / (from < 1.4 ? 0.18 : 0.105)));
            for (let step = 0; step <= steps; step++) {
                const at = mix(from, to, step / steps);
                ring(at, blank(at), i % 2 ? 'band' : 'blank');
            }
        });
        // У самого шарика контур бланка сходит на нет: иначе его оболочка вылезает из шарика тёмным воротником
        const tipRing = rings.pop();
        ring(end - 0.012, blank(end - 0.012), 'blank');
        tipRing.bare = true;
        rings.push(tipRing);
        // Шарик жёсткий: его кольца стоят вдоль последней касательной бланка и не гнутся
        for (let lat = neck; lat < Math.PI + 0.01; lat += (Math.PI - neck) / 5) {
            const turn = Math.min(Math.PI, lat);
            rings.push({ at: 1, radius: bead * Math.sin(turn), stuff: 'bead', kind: 2, wide: 0, lift: bead * (Math.cos(neck) - Math.cos(turn)), lat: turn, mount: false });
        }

        // Столбцы: угол от глаза, градусы. 0 правый край силуэта, 90 лицом к глазу, 180 левый край; два задних не видны
        const cols = new Float64Array(FishingRender3DRod.columns.length * 2);
        FishingRender3DRod.columns.forEach((angle, i) => {
            cols[i * 2] = Math.cos((angle * Math.PI) / 180);
            cols[i * 2 + 1] = Math.sin((angle * Math.PI) / 180);
        });
        const sides = cols.length / 2;
        const count = rings.length * sides;
        const tints = new Float32Array(count * 4);
        const shades = new Float32Array(count * 3);
        const inks = new Float32Array(count * 4);
        const tone = new T.Color();
        const dim = new T.Color();
        const dark = new T.Color(tones.gear);
        rings.forEach((item, i) => {
            const stuff = stuffs[item.stuff];
            tone.set(tones[stuff.tone] ?? stuff.tone);
            dim.set(stuff.shade);
            for (let side = 0; side < sides; side++) {
                const at = i * sides + side;
                tints.set([tone.r, tone.g, tone.b, stuff.gloss], at * 4);
                shades.set([dim.r, dim.g, dim.b], at * 3);
                inks.set([dark.r, dark.g, dark.b, item.bare ? 0 : 1], at * 4);
            }
        });
        const order = [];
        for (let i = 0; i < rings.length - 1; i++) {
            for (let side = 0; side < sides; side++) {
                const a = i * sides + side;
                const b = i * sides + ((side + 1) % sides);
                order.push(a, a + sides, b, b, a + sides, b + sides);
            }
        }
        const geometry = this._keep(new T.BufferGeometry());
        const places = new T.BufferAttribute(new Float32Array(count * 3), 3);
        const normals = new T.BufferAttribute(new Float32Array(count * 3), 3);
        const smooths = new T.BufferAttribute(new Float32Array(count * 3), 3);
        places.setUsage(T.DynamicDrawUsage);
        normals.setUsage(T.DynamicDrawUsage);
        smooths.setUsage(T.DynamicDrawUsage);
        geometry.setAttribute('position', places);
        geometry.setAttribute('normal', normals);
        geometry.setAttribute('aSmooth', smooths);
        geometry.setAttribute('aTint', new T.BufferAttribute(tints, 4));
        geometry.setAttribute('aShade', new T.BufferAttribute(shades, 3));
        geometry.setAttribute('aInk', new T.BufferAttribute(inks, 4));
        geometry.setIndex(order);
        this._pair(geometry, this.gear, this.scene);

        // Катушка под гнездом, безынерционная: ножка, корпус-шайба, тёмная шейка, впереди ротор, шпуля с намотанной леской и борт.
        // Оси катушки: X вправо, Y к удилищу, Z к руке. Глаз всегда смотрит сверху, сзади и слева: правую половину закрывает
        // рукоять, поэтому всё, по чему катушка узнаётся, стоит слева, а сама она довёрнута влево (reelRoll). Правый бок корпуса
        // и передок борта просто закрыты. Ручка крутится, пока игрок выбирает леску. Части точёные, с фасками: тела вращения из spin
        const reel = new T.Group();
        const { spin } = FishingRender3DRod;
        // Жёлтое матовое: на плоских и цилиндрических гранях блик шейдера вспыхивает целым прямоугольником
        const yellow = { color: tones.reel, shade: stuffs.trim.shade, gloss: 0 };
        const steel = { color: tones.seat, shade: stuffs.seat.shade, gloss: 0.2 };
        const red = { color: tones.knob, shade: FishingRender3DRod.bobber.shades.top, gloss: 0.65 };
        // Ось тела вращения Y: поворот кладёт её верхом назад, к руке (alongZ), или верхом влево (alongX)
        const alongZ = [Math.PI / 2, 0, 0];
        const alongX = [0, 0, Math.PI / 2];
        const hub = [0, -0.1, 0.008];
        const nose = { at: [0, hub[1], 0], turn: alongZ };
        const around = 18;
        // Ровная заливка цветом тени: все нормали части смотрят вправо по оси катушки, от солнца и от контрового света. Ось ручки
        // идёт так же, поэтому вращение ручки эти нормали не меняет. Нормаль задана до поворота части: у лежащей вдоль X это −Y
        const unlit = (geometry, along = false) => {
            const { normal } = geometry.attributes;
            for (let i = 0; i < normal.count; i++) normal.setXYZ(i, along ? 0 : 1, along ? -1 : 0, 0);
            return geometry;
        };
        // У корпуса и у носа (ротор, шпуля, борт) свои надувные нормали контура, см. kit: у них фаски
        const body = FishingRender3DRod.kit(T, tones.gear)
            // Ножка от гнезда к корпусу: тёмная, без контура и без света (нормали смотрят вправо, от солнца). Она стоит между двумя
            // обведёнными частями и читается продолжением их линий; свой контур и светлая кромка давали на жёлтом трещины и серые штрихи
            .add(unlit(new T.CylinderGeometry(0.012, 0.017, 0.06, 10, 1, true)), { at: [0, -0.05, 0.006], scale: [0.6, 1, 1.35], ...steel, ink: 'none' })
            // Корпус редуктора: шайба осью поперёк удилища, слева торец с фаской. Обод идёт вправо до самой рукояти: сверху видно
            // только его, освещённый, а не тёмный правый бок
            .add(spin(T, [[0, 0.026, 0, 1], [0.028, 0.026, 0, 1], [0.028, 0.026, 0.87, 0.5], [0.035, 0.017, 0.87, 0.5], [0.035, 0.017, 1, 0], [0.035, -0.026, 1, 0],
                [0.035, -0.026, 0, -1], [0, -0.026, 0, -1]], around), { at: hub, turn: alongX, ...yellow }, 0)
            // Тёмная шейка между корпусом и ротором: ротор стоит отдельно, и контур корпуса перед ним рисуется целиком, а не обрывками
            .add(new T.CylinderGeometry(0.02, 0.02, 0.022, 12, 1, true), { at: [0, hub[1], -0.024], turn: alongZ, ...steel, ink: 'none' })
            // Ротор впереди корпуса
            .add(spin(T, [[0, -0.032, 0, 1], [0.031, -0.032, 0, 1], [0.031, -0.032, 0.7, 0.7], [0.037, -0.038, 0.7, 0.7], [0.037, -0.038, 1, 0], [0.037, -0.058, 1, 0],
                [0.037, -0.058, 0, -1], [0.03, -0.058, 0, -1]], around), { ...nose, ...yellow }, 1)
            // Шпуля с намотанной леской
            .add(spin(T, [[0.03, -0.058, 1, 0], [0.03, -0.09, 1, 0]], around), { ...nose, color: tones.band, shade: stuffs.band.shade, gloss: 0 }, 1)
            // Передний борт шпули
            .add(spin(T, [[0.03, -0.09, 0, 1], [0.038, -0.09, 0, 1], [0.038, -0.09, 1, 0], [0.038, -0.096, 1, 0], [0.038, -0.096, 0.3, -0.95], [0, -0.104, 0.3, -0.95]], around), { ...nose, ...yellow }, 1)
            .build();
        // Ручка: ось из корпуса, плечо со скруглёнными концами, палец и красный шарик. Начало координат на оси вращения, плечо вдоль Y
        // Ось и палец без контура: его оболочка вплотную к корпусу и шарику режется об них и ложится волосяными штрихами.
        // Плечо обведено целиком, одной группой контура. Тёмные части ручки залиты ровно, без света: на их плоских гранях светлая кромка
        // шейдера вспыхивает серой плашкой на каждом обороте. Объём ручке дают контур и красный шарик с бликом
        const arm = 0.056;
        const bar = { color: tones.seat, shade: tones.seat, gloss: 0 };
        const crank = FishingRender3DRod.kit(T, tones.gear)
            .add(unlit(new T.CylinderGeometry(0.0095, 0.0095, 0.03, 8, 1, true), true), { at: [-0.021, 0, 0], turn: alongX, ...steel, ink: 'none' })
            .add(unlit(new T.BoxGeometry(0.008, arm, 0.018)), { at: [-0.037, arm / 2, 0], ...bar }, 0)
            .add(unlit(new T.CylinderGeometry(0.013, 0.013, 0.008, 12), true), { at: [-0.037, 0, 0], turn: alongX, ...bar }, 0)
            .add(unlit(new T.CylinderGeometry(0.0115, 0.0115, 0.008, 12), true), { at: [-0.037, arm, 0], turn: alongX, ...bar }, 0)
            .add(unlit(new T.CylinderGeometry(0.0055, 0.0055, 0.014, 6, 1, true), true), { at: [-0.046, arm, 0], turn: alongX, ...steel, ink: 'none' })
            .add(new T.SphereGeometry(0.02, 14, 9), { at: [-0.066, arm, 0], ...red })
            .build();
        this._keep(body);
        this._keep(crank);
        this._pair(body, this.gear, reel);
        const handle = new T.Group();
        handle.position.fromArray(hub);
        this._pair(crank, this.gear, handle);
        reel.add(handle);
        this.scene.add(reel);

        this.rod = {
            rings, places, normals, smooths, cols, reel, handle,
            // Шарик на кончике: на сколько его центр дальше последнего кольца бланка
            beadAt: bead * Math.cos(neck),
            // Рабочие векторы и углы света по столбцам одного кольца, см. _bendRod
            spares: Object.fromEntries(['centre', 'tangent', 'toEye', 'across', 'facing', 'lean', 'side', 'top', 'back'].map(name => [name, new T.Vector3()])), tilt: new Float64Array(sides),
            // Вес кончика, см. _stepRod: куда он смотрит, его скорость и прибавка к изгибу от отставания
            lead: new T.Vector3(), leadSpeed: new T.Vector3(), whip: new T.Vector3(), led: false,
            // phase и seen: фаза и подъём прошлого кадра, castFrom: с какого подъёма начался заброс
            phase: null, seen: look.lift, castFrom: look.lift,
            lift: look.lift, liftSpeed: 0, yaw: look.yaw, yawSpeed: 0,
            grip: new T.Vector3(...look.grip), hand: new T.Vector3(...look.grip), aim: new T.Vector3(0, 0, -1), tip: new T.Vector3(), straight: new T.Vector3(),
            // crank: угол ручки катушки от «плечо к удилищу» в сторону руки, радианы
            pull: new T.Vector3(), crank: FishingRender3DRod.crankRest, crankSpeed: 0,
            // Поза, для которой трубка уже посчитана: рука, направление, куда гнётся и насколько, см. _bendRod
            pose: new Float64Array(13).fill(Number.NaN),
        };
    }

    /**
     * Леска: лента лицом к камере. Край сглаживает сам шейдер по расстоянию от оси в точках экрана, поэтому лента прозрачная
     * и шире лески на точку с каждой стороны: тонкая линия остаётся ровной и без сглаживания холста (слабое устройство). Глубину она пишет:
     * отметка заброса, круги и капли рисуются позже и не должны ложиться поверх неё. Рисуется после лучей и звёзд показа и до кругов воды.
     */
    _buildLine() {
        const { T } = this;
        const tones = FISHING_3D.tones;
        const points = 32;
        const places = new T.BufferAttribute(new Float32Array(points * 2 * 3), 3);
        places.setUsage(T.DynamicDrawUsage);
        // На вершину: смещение от оси лески и её полуширина в этом месте, точки CSS
        const sides = new T.BufferAttribute(new Float32Array(points * 2 * 2), 2);
        sides.setUsage(T.DynamicDrawUsage);
        const alongs = new Float32Array(points * 2);
        const order = [];
        for (let i = 0; i < points; i++) {
            alongs.set([i / (points - 1), i / (points - 1)], i * 2);
            if (i < points - 1) order.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
        }
        const geometry = this._keep(new T.BufferGeometry());
        geometry.setAttribute('position', places);
        geometry.setAttribute('aSide', sides);
        geometry.setAttribute('aAlong', new T.BufferAttribute(alongs, 1));
        geometry.setIndex(order);
        const material = this._keep(new T.ShaderMaterial({
            uniforms: { uCore: { value: new T.Color(tones.line) }, uRim: { value: new T.Color(tones.lineEdge) }, uRatio: { value: 1 }, uTail: { value: 0 } },
            vertexShader: FISHING_3D_GLSL.lineVertex,
            fragmentShader: FISHING_3D_GLSL.lineFragment,
            side: T.DoubleSide,
            transparent: true,
        }));
        const mesh = new T.Mesh(geometry, material);
        mesh.frustumCulled = false;
        mesh.renderOrder = 6.5;
        this.scene.add(mesh);
        const colors = this.view.colors ?? {};
        const tone = (triple, fallback) => (Array.isArray(triple) ? new T.Color(`rgb(${triple.join(',')})`) : new T.Color(fallback));
        this.line = {
            mesh, places, sides, points, material, sag: 0, cut: false, thick: FishingRender3DRod.thread.calm,
            calm: new T.Color(tones.line), warn: tone(colors.warn, '#e0a23b'), loss: tone(colors.loss, '#e5484d'),
            path: Array.from({ length: points }, () => new T.Vector3()),
        };
    }

    /**
     * Тело вращения вокруг оси Y с точными нормалями. rows: кольца сверху вниз, у каждого [радиус, высота, нормаль наружу, нормаль вверх].
     * Сборщик форм красит часть одним цветом, поэтому полосатое тело складывается из нескольких таких поясов встык: граница краски
     * получается жёсткой, а свет через неё идёт без излома, потому что нормали соседних поясов на стыке одни и те же.
     */
    static spin(T, rows, around = 20) {
        const places = [];
        const normals = [];
        const order = [];
        rows.forEach(([radius, tall, out, up], row) => {
            const size = Math.hypot(out, up) || 1;
            for (let step = 0; step < around; step++) {
                const turn = (step / around) * Math.PI * 2;
                places.push(radius * Math.cos(turn), tall, radius * Math.sin(turn));
                normals.push((out / size) * Math.cos(turn), up / size, (out / size) * Math.sin(turn));
                // Два кольца в одном месте это жёсткое ребро: нормали разные, грани между ними нет
                const next = rows[row + 1];
                if (!next || (next[0] === radius && next[1] === tall)) continue;
                const a = row * around + step;
                const b = row * around + ((step + 1) % around);
                order.push(a, b, a + around, b, b + around, a + around);
            }
        });
        const geometry = new T.BufferGeometry();
        geometry.setAttribute('position', new T.Float32BufferAttribute(places, 3));
        geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
        geometry.setIndex(order);
        return geometry;
    }

    /**
     * Сборщик форм ядра с группами контура. Контур общего материала это оболочка, раздвинутая на экране по нормалям вершин
     * на постоянное число точек. У точёной детали с фаской соседние вершины смотрят в разные стороны, узкая грань фаски при
     * раздвижке выворачивается и ложится поверх заливки волосяной тёмной линией. Части, названные одной группой (номер третьим
     * аргументом add), получают нормали контура от общего центра группы: оболочка надувается ровно и нигде не выворачивается.
     * Свету эти нормали не нужны, он считается по настоящим, фаски остаются гранёными.
     */
    static kit(T, ink) {
        const builder = FishingRender3D.shape(T, { ink });
        const groups = [];
        let count = 0;
        const kit = {
            add(geometry, options, group = null) {
                const from = count;
                count += geometry.attributes.position.count;
                builder.add(geometry, options);
                if (group !== null) (groups[group] ?? (groups[group] = [])).push([from, count]);
                return kit;
            },
            build() {
                const geometry = builder.build();
                const places = geometry.attributes.position;
                const smooth = geometry.attributes.aSmooth;
                for (const spans of groups) {
                    if (!spans) continue;
                    const low = [Infinity, Infinity, Infinity];
                    const high = [-Infinity, -Infinity, -Infinity];
                    const each = (visit) => {
                        for (const [from, to] of spans) for (let i = from; i < to; i++) visit(i, [places.getX(i), places.getY(i), places.getZ(i)]);
                    };
                    each((_, point) => point.forEach((value, axis) => {
                        low[axis] = Math.min(low[axis], value);
                        high[axis] = Math.max(high[axis], value);
                    }));
                    each((i, point) => {
                        // Направление от центра группы в долях её полуразмеров: у плоской шайбы и у длинного цилиндра кромка смотрит под 45°
                        const way = point.map((value, axis) => (value - (low[axis] + high[axis]) / 2) / Math.max(1e-4, (high[axis] - low[axis]) / 2));
                        const size = Math.hypot(...way);
                        if (size > 1e-6) smooth.setXYZ(i, way[0] / size, way[1] / size, way[2] / size);
                    });
                }
                return geometry;
            },
        };
        return kit;
    }

    /**
     * Поплавок со значка игры (assets/icons/fishing.svg): пузатое тело, красный верх, тёмный поясок над серединой, светлый низ,
     * тёмная муфта на макушке, короткая жёлтая антенна с красной бусиной. Пропорции сняты с генератора значка
     * (.shots/menu/рисунки/src/gen-float.mjs): тело 138 на 163, поясок 18,5, бусина 20,5, вода на 85 ниже середины тела; антенна чуть
     * длиннее, по ней видно нырок. Контур в тон краске, как на значке. Начало координат на кромке воды; под водой киль с грузиком,
     * его видно, пока поплавок висит на леске и летит.
     */
    _buildFloat() {
        const { T } = this;
        const tones = FISHING_3D.tones;
        const { spin } = FishingRender3DRod;
        const look = FishingRender3DRod.bobber;
        const [wide, tall] = look.body;
        const centre = look.afloat;
        // Пояс эллипсоида между двумя углами от макушки
        const belt = (from, to, steps) => Array.from({ length: steps + 1 }, (_, i) => {
            const turn = from + ((to - from) * i) / steps;
            return [wide * Math.sin(turn), centre + tall * Math.cos(turn), Math.sin(turn) / wide, Math.cos(turn) / tall];
        });
        const band = Math.acos(look.band / tall);
        const cone = (low, high, from, to) => [[to, high, high - low, from - to], [from, low, high - low, from - to]];
        const neck = centre + tall - 0.004;
        const [stemLow, stemHigh, stemTall] = look.stem;
        const top = neck + look.collar[2] + stemTall;
        const keel = centre - tall + 0.006;
        const geometry = this._keep(FishingRender3D.shape(T)
            .add(spin(T, belt(0, band, 7), 16), { color: tones.floatTop, shade: look.shades.top, ink: look.inks.top, gloss: 0.7 })
            .add(spin(T, belt(band, Math.PI / 2, 1), 16), { color: tones.gear, shade: look.shades.band, ink: look.inks.band, gloss: 0.25 })
            .add(spin(T, belt(Math.PI / 2, Math.PI, 6), 16), { color: tones.floatLow, shade: look.shades.low, ink: look.inks.low, gloss: 0.4 })
            .add(spin(T, cone(neck, neck + look.collar[2], look.collar[0], look.collar[1]), 10), { color: look.shades.collar, shade: look.shades.band, ink: look.inks.band, gloss: 0.25 })
            .add(spin(T, cone(neck + look.collar[2] - 0.002, top, stemLow, stemHigh), 8), { color: tones.floatStem, shade: look.shades.stem, ink: look.inks.stem, gloss: 0.3 })
            .add(new T.SphereGeometry(look.bead, 10, 7), { at: [0, top + look.bead * 0.45, 0], color: tones.floatTop, shade: look.shades.top, ink: look.inks.top, gloss: 0.55 })
            .add(spin(T, cone(keel - look.keel[2], keel, look.keel[1], look.keel[0]), 8), { color: tones.floatKeel, shade: look.shades.keel, ink: look.inks.low, gloss: 0 })
            .add(new T.SphereGeometry(look.keel[1] * 1.5, 8, 6), { at: [0, keel - look.keel[2], 0], color: tones.floatKeel, shade: look.shades.keel, ink: look.inks.low, gloss: 0.3 })
            .build());
        const float = new T.Group();
        this._pair(geometry, this.gear, float);
        this.scene.add(float);
        this.float = float;
        // Высоты над водой для зоны заброса (_stepEnd): центр бусины, сюда приходит леска, и макушка тела, по ней считается нырок
        this.floatTop = top + look.bead * 0.45;
        this.floatDome = centre + tall;
    }

    /**
     * Подъём удилища на забросе по доле полёта приманки: короткий замах назад от того подъёма, с которого начали, хлёст вперёд и возврат.
     * Каждый участок трогается и останавливается плавно, поэтому в движении нет ни скачка позы, ни скачка скорости.
     */
    static swing(share, from) {
        // Зовётся каждый кадр заброса: без списков и функций на месте
        const cast = FishingRender3DRod.motion.cast;
        const back = cast[3];
        const fore = cast[4];
        const begin = share < back ? from : share < fore ? cast[0] : cast[1];
        const finish = share < back ? cast[0] : share < fore ? cast[1] : cast[2];
        const part = share < back ? share / back : share < fore ? (share - back) / (fore - back) : Math.min(1, (share - fore) / (1 - fore));
        return begin + (finish - begin) * part * part * (3 - 2 * part);
    }

    /**
     * Поза удилища. Подъём и поворот идут пружиной за целью фазы, изгиб под нагрузкой приходит от ядра уже с пружиной. Своё здесь:
     * взмах на забросе (swing), мягкий подход к пределу подъёма, лёгкое покачивание в руке, разгон и выбег ручки катушки и вес кончика:
     * он идёт за комлем своей пружиной, отстаёт на быстром движении и качается после остановки (rod.whip, прибавка к изгибу в _bendRod).
     */
    _stepRod(frame, dt, still) {
        const { rod, show } = this;
        const look = FISHING_3D.rod;
        const move = FishingRender3DRod.motion;
        const rad = Math.PI / 180;
        const { phase } = frame;
        const alive = !still && !frame.lite;
        let lift = look.lift;
        let yaw = look.yaw;
        if (phase === 'casting') lift = 6;
        else if (phase === 'waiting') lift = 11;
        else if (phase === 'bite') lift = 10;
        else if (phase === 'hooked') lift = 22;
        else if (phase === 'fighting') {
            lift = frame.held ? 26 : 17;
            yaw = (Math.atan2(-(this.fish.at.x - rod.grip.x), -(this.fish.at.z - rod.grip.z)) / rad) * 0.7;
        } else if (phase === 'landed') lift = 34;
        else if (phase === 'shown' && show) {
            lift = show.lift;
            yaw = show.yaw;
        } else if (phase === 'lost') lift = 18;
        // На показе рука уходит за кадр. В борьбе у берега она отходит вправо и вниз, чтобы катушка не закрывала улов и бурун
        const chase = FISHING_3D.chase;
        const watched = phase === 'waiting' || phase === 'bite' || phase === 'hooked' || phase === 'fighting' || phase === 'landed';
        const close = !still && (phase === 'fighting' || phase === 'landed') ? FishingRender3D.clamp((0.3 - this.fish.dist) / 0.25) : 0;
        rod.hand.fromArray(phase === 'shown' && show ? show.grip : look.grip);
        rod.hand.x += this.strafe + chase.hand[0] * close;
        rod.hand.y += chase.hand[1] * close;
        // Кончик не заходит под шкалу натяжения: подъём удилища ограничен тем, что сейчас помещается в кадре под ней
        const room = watched ? this._liftRoom() : 90;
        // В покое и в ожидании удилище чуть дышит в руке: цель медленно ходит на доли градуса, кончик на пару точек. Это медленнее
        // порогов «ещё движется» ниже, поэтому редкие кадры покоя остаются редкими
        if (alive && (phase === 'idle' || phase === 'waiting' || phase === 'bite')) {
            lift += move.sway[0] * Math.sin(this.time * move.sway[2]);
            yaw += move.sway[1] * Math.sin(this.time * move.sway[3] + 1.3);
        }
        lift = Math.min(lift, room);
        // Ядро на событии заброса ставит удилище сразу в верхнюю точку замаха. Взмах ведётся отсюда, поэтому прыжок откатывается
        // к подъёму прошлого кадра до любого рисунка, в том числе до кадра без времени после смены размера поля
        const casting = phase === 'casting' && !still;
        if (casting && rod.phase !== 'casting') {
            rod.castFrom = rod.seen;
            rod.lift = rod.seen;
            rod.liftSpeed = 0;
        }
        if (still || !dt) {
            if (still) {
                rod.lift = lift;
                rod.yaw = yaw;
                rod.liftSpeed = 0;
                rod.yawSpeed = 0;
                rod.grip.copy(rod.hand);
                rod.crankSpeed = 0;
            }
        } else {
            rod.grip.lerp(rod.hand, Math.min(1, dt * 7));
            if (casting) {
                const next = FishingRender3DRod.swing(FishingRender3D.clamp(frame.flight ?? 1), rod.castFrom);
                rod.liftSpeed = (next - rod.lift) / dt;
                rod.lift = next;
                lift = next;
            }
            for (let left = dt; left > 0; left -= 1 / 120) {
                const step = Math.min(left, 1 / 120);
                if (!casting) {
                    rod.liftSpeed += (look.spring * (lift - rod.lift) - look.damping * rod.liftSpeed) * step;
                    // К пределу подъёма (подсечка, пустой рывок) удилище подходит тормозя, а не бьётся в него: чем ближе, тем меньше скорость вверх
                    const brake = (room - rod.lift) * move.ceil;
                    if (rod.liftSpeed > brake) rod.liftSpeed = Math.max(0, brake);
                    rod.lift += rod.liftSpeed * step;
                }
                rod.yawSpeed += (look.spring * (yaw - rod.yaw) - look.damping * rod.yawSpeed) * step;
                rod.yaw += rod.yawSpeed * step;
            }
            // Предел сам опустился ниже удилища (камера наехала): он держит и сам подъём, не только цель
            if (rod.lift > room) {
                rod.lift = room;
                rod.liftSpeed = Math.min(0, rod.liftSpeed);
            }
            // Ручка катушки набирает ход и останавливается с выбегом; вне борьбы доходит до своего места покоя кратчайшей дугой
            const reeling = phase === 'fighting' && frame.held;
            rod.crankSpeed += ((reeling ? move.crank : 0) - rod.crankSpeed) * (1 - Math.exp(-dt * (reeling ? 18 : 8)));
            let astray = 0;
            if (phase === 'fighting' || rod.crankSpeed > 0.4) rod.crank -= rod.crankSpeed * dt;
            else {
                const turn = Math.PI * 2;
                astray = ((((rod.crank - FishingRender3DRod.crankRest) % turn) + turn * 1.5) % turn) - Math.PI;
                rod.crank -= astray * (1 - Math.exp(-dt * 5));
                rod.crankSpeed = 0;
            }
            // Удилище, рука или ручка ещё идут к своему месту: кадры нужны подряд, см. _next
            if (Math.abs(lift - rod.lift) > 0.05 || Math.abs(rod.liftSpeed) > 0.5 || Math.abs(yaw - rod.yaw) > 0.05 || Math.abs(rod.yawSpeed) > 0.5
                || rod.grip.distanceToSquared(rod.hand) > 1e-6 || rod.crankSpeed > 0.05 || Math.abs(astray) > 0.02) this.moving = true;
        }
        rod.phase = phase;
        rod.seen = rod.lift;
        const up = Math.sin(rod.lift * rad);
        const flat = Math.cos(rod.lift * rad);
        rod.aim.set(-Math.sin(rod.yaw * rad) * flat, up, -Math.cos(rod.yaw * rad) * flat);
        rod.straight.copy(rod.grip).addScaledVector(rod.aim, look.length);

        // Вес кончика: он смотрит туда же, куда комель, но догоняет его пружиной. Разница и есть прибавка к изгибу
        const { whip, lead, leadSpeed } = rod;
        if (!alive || !rod.led) {
            lead.copy(rod.aim);
            leadSpeed.set(0, 0, 0);
            whip.set(0, 0, 0);
            rod.led = true;
            return;
        }
        const stiff = move.lag[0];
        const damp = move.lag[1];
        for (let left = dt; left > 0; left -= 1 / 120) {
            const step = Math.min(left, 1 / 120);
            leadSpeed.x += (stiff * (rod.aim.x - lead.x) - damp * leadSpeed.x) * step;
            leadSpeed.y += (stiff * (rod.aim.y - lead.y) - damp * leadSpeed.y) * step;
            leadSpeed.z += (stiff * (rod.aim.z - lead.z) - damp * leadSpeed.z) * step;
            lead.addScaledVector(leadSpeed, step);
        }
        whip.copy(lead).sub(rod.aim);
        whip.addScaledVector(rod.aim, -whip.dot(rod.aim)).multiplyScalar(move.lag[2]);
        // Меньше миллиметра на кончике не видно: такая отмашка (её даёт и медленное покачивание в покое) кадров подряд не просит
        if (whip.lengthSq() < 1e-6 && leadSpeed.lengthSq() < 1e-4) whip.set(0, 0, 0);
        else this.moving = true;
        // Под шкалой натяжения кончик не отмахивает выше предела подъёма: вверх ему можно ровно столько, сколько удилищу осталось до
        // предела (отмашка двигает кончик втрое слабее, чем такой же подъём всего удилища)
        if (watched) {
            const raise = this.spare.set(-rod.aim.x * rod.aim.y, 1 - rod.aim.y * rod.aim.y, -rod.aim.z * rod.aim.y).normalize();
            const over = whip.dot(raise) - Math.max(0, room - rod.lift) * rad * 3;
            if (over > 0) whip.addScaledVector(raise, -over);
        }
    }

    /**
     * Самый большой подъём удилища, градусы, при котором его кончик ещё не под шкалой натяжения и не за верхним краем поля.
     * Считается для прямого удилища по камере прошлого кадра: изгиб в борьбе тянет кончик к улову, то есть только вниз.
     * Шкала занимает правую половину поля вверху; левее неё, с запасом в 30 точек, кончику хватает остаться в кадре.
     */
    _liftRoom() {
        const { rod, view, camera, spare } = this;
        const look = FISHING_3D.rod;
        const rad = Math.PI / 180;
        const side = Math.sin(rod.yaw * rad);
        const ahead = Math.cos(rod.yaw * rad);
        const fits = (lift) => {
            const flat = Math.cos(lift * rad) * look.length;
            spare.set(rod.grip.x - side * flat, rod.grip.y + Math.sin(lift * rad) * look.length, rod.grip.z - ahead * flat).applyMatrix4(camera.matrixWorldInverse);
            const scale = (this.focal * camera.zoom) / Math.max(0.01, -spare.z);
            const x = view.width / 2 + spare.x * scale;
            const y = this.axis - spare.y * scale;
            return y >= (x > view.width * 0.5 - 34 ? FISHING_3D.chase.tip : 10);
        };
        let low = 0;
        let high = 40;
        if (fits(high)) return high;
        for (let i = 0; i < 10; i++) {
            const middle = (low + high) / 2;
            if (fits(middle)) low = middle;
            else high = middle;
        }
        return low;
    }

    /**
     * Ось удилища под изгибом flex и кольца трубки вокруг неё. Заодно катушка встаёт на своё место под гнездом.
     * Свет на трубке поставлен нормалями. На удилище смотрят почти вдоль него, и с настоящими нормалями кромка общего шейдера
     * заливает дальнюю половину бланка целиком, блик рвётся, а тень прячется под трубкой. Поэтому каждое кольцо повёрнуто к глазу
     * (столбцы вершин стоят на постоянных углах от него, два из них ровно на краях силуэта), а нормаль столбца лежит в плоскости
     * солнца и взгляда под своим углом к солнцу. Углы подобраны по порогам шейдера (fillFragment в ядре): слева направо по трубке
     * идут светлая кромка (только у матового), заливка, узкий блик (только у глянцевого), заливка и тень на правой пятой части,
     * одинаково от рукояти до кончика и при любом наклоне удилища. Контуру уходят настоящие нормали (aSmooth), шарику тоже.
     */
    _bendRod(bend) {
        const { rod, spare } = this;
        const look = FISHING_3D.rod;
        const { clamp, mix } = FishingRender3D;
        const { rings, places, normals, smooths, cols, tilt, whip } = rod;
        const sides = tilt.length;
        // Куда гнётся: к цели лески, поперёк оси. Без натяжения кончик чуть провисает под своим весом
        const way = spare.copy(rod.pull).sub(rod.straight);
        way.addScaledVector(rod.aim, -way.dot(rod.aim));
        if (way.lengthSq() < 0.0001) way.set(0, -1, 0);
        way.normalize();
        const flex = clamp(bend, -0.4, 1.5) * look.flex;
        rod.handle.rotation.x = rod.crank;
        // Поза та же, что в прошлом кадре: трубка, кончик и катушка уже стоят как надо, считать их заново и слать видеочипу нечего.
        // Глаз для нормалей берётся без покачивания камеры (оно в миллиметрах), поэтому от камеры поза не зависит
        const { pose, grip, aim } = rod;
        if (pose[0] === grip.x && pose[1] === grip.y && pose[2] === grip.z && pose[3] === aim.x && pose[4] === aim.y && pose[5] === aim.z
            && pose[6] === way.x && pose[7] === way.y && pose[8] === way.z && pose[9] === flex && pose[10] === whip.x && pose[11] === whip.y && pose[12] === whip.z) return;
        pose[0] = grip.x;
        pose[1] = grip.y;
        pose[2] = grip.z;
        pose[3] = aim.x;
        pose[4] = aim.y;
        pose[5] = aim.z;
        pose[6] = way.x;
        pose[7] = way.y;
        pose[8] = way.z;
        pose[9] = flex;
        pose[10] = whip.x;
        pose[11] = whip.y;
        pose[12] = whip.z;
        const droop = 0.05;
        // Столько первых столбцов видно глазу, у них свои углы света; остальные замыкают трубку сзади и лежат в тени
        const facing7 = 7;
        const curve = FishingRender3DRod.motion.curve;
        const sun = this.sun;
        const { centre, tangent, toEye, across, facing, lean, side, top, back } = rod.spares;
        const eyeX = this.strafe;
        const eyeY = this.world.eye;
        centre.copy(grip);
        let before = 0;
        for (let i = 0; i < rings.length; i++) {
            const ring = rings[i];
            const ball = ring.kind === 2;
            if (!ball) {
                const middle = (before + ring.at) / 2;
                const power = middle * middle;
                tangent.copy(aim).addScaledVector(way, flex * middle ** curve).addScaledVector(whip, power);
                tangent.y -= droop * power;
                tangent.normalize();
                centre.addScaledVector(tangent, (ring.at - before) * look.length);
                before = ring.at;
                // Кольцо повёрнуто к глазу: across смотрит на правый край силуэта, facing на глаз поперёк оси
                toEye.set(eyeX - centre.x, eyeY - centre.y, -centre.z).normalize();
                across.crossVectors(tangent, toEye).normalize();
                facing.crossVectors(across, tangent);
                // Углы нормалей к солнцу по столбцам, радианы. Шейдер: тень дальше 97° от солнца; блик вокруг биссектрисы солнца
                // и взгляда (half) на полуширину wide; кромка там, где нормаль ушла от взгляда дальше 65° в сторону солнца (левее rim)
                const lit = clamp(sun.dot(toEye), -0.99, 0.99);
                const half = Math.acos(lit) / 2;
                const rim = 2 * half - 1.138;
                lean.copy(toEye).addScaledVector(sun, -lit).normalize();
                // Правый край тени: у тёмного гнезда нормаль уходит до голубого отсвета воды (шейдер кладёт его на то, что смотрит вниз
                // круче 0,68), у остальных останавливается раньше: на оранжевом и на пробке отсвет даёт грязно-розовую полоску
                const reach = Math.hypot(sun.y, lean.y);
                tilt[0] = ring.glow || reach <= 0.62 ? 2.65 : Math.max(2.1, Math.min(2.65, Math.atan2(lean.y, sun.y) + Math.acos(-0.62 / reach)));
                tilt[1] = 1.9;
                tilt[2] = 1.48;
                if (ring.kind === 1) {
                    const from = Math.max(half - ring.wide - ring.spare, rim + 0.06);
                    tilt[3] = half + ring.wide + ring.spare;
                    tilt[4] = from;
                    tilt[5] = mix(rim + 0.04, from, 0.7);
                    tilt[6] = mix(rim + 0.04, from, 0.3);
                } else {
                    tilt[6] = rim - 0.25;
                    tilt[5] = rim + 0.17;
                    tilt[4] = mix(tilt[5], 1.48, 0.27);
                    tilt[3] = mix(tilt[5], 1.48, 0.45);
                }
            }
            const ringX = centre.x + (ball ? tangent.x * ring.lift : 0);
            const ringY = centre.y + (ball ? tangent.y * ring.lift : 0);
            const ringZ = centre.z + (ball ? tangent.z * ring.lift : 0);
            const out = ball ? Math.sin(ring.lat) : 1;
            const fore = ball ? -Math.cos(ring.lat) : 0;
            for (let step = 0; step < sides; step++) {
                const nx = across.x * cols[step * 2] + facing.x * cols[step * 2 + 1];
                const ny = across.y * cols[step * 2] + facing.y * cols[step * 2 + 1];
                const nz = across.z * cols[step * 2] + facing.z * cols[step * 2 + 1];
                const at = i * sides + step;
                places.setXYZ(at, ringX + nx * ring.radius, ringY + ny * ring.radius, ringZ + nz * ring.radius);
                if (ball) {
                    const bx = nx * out + tangent.x * fore;
                    const by = ny * out + tangent.y * fore;
                    const bz = nz * out + tangent.z * fore;
                    smooths.setXYZ(at, bx, by, bz);
                    normals.setXYZ(at, bx, by, bz);
                    continue;
                }
                smooths.setXYZ(at, nx, ny, nz);
                if (step >= facing7) {
                    normals.setXYZ(at, -sun.x, -sun.y, -sun.z);
                    continue;
                }
                const toSun = Math.cos(tilt[step]);
                const aside = Math.sin(tilt[step]);
                normals.setXYZ(at, sun.x * toSun + lean.x * aside, sun.y * toSun + lean.y * aside, sun.z * toSun + lean.z * aside);
            }
            if (ring.mount) {
                // Катушка висит под серединой гнезда, а не от глаза. Удилище в руке чуть довёрнуто катушкой наружу, влево: из-под
                // гнезда тогда видны ротор и шпуля, а не один край корпуса
                side.set(-tangent.z, 0, tangent.x).normalize();
                top.crossVectors(side, tangent);
                const roll = FishingRender3DRod.reelRoll;
                back.copy(side);
                side.multiplyScalar(Math.cos(roll)).addScaledVector(top, -Math.sin(roll));
                top.multiplyScalar(Math.cos(roll)).addScaledVector(back, Math.sin(roll));
                rod.reel.position.copy(centre);
                this.matrix.makeBasis(side, top, back.copy(tangent).negate());
                rod.reel.quaternion.setFromRotationMatrix(this.matrix);
            }
        }
        rod.tip.copy(centre).addScaledVector(tangent, rod.beadAt);
        places.needsUpdate = true;
        normals.needsUpdate = true;
        smooths.needsUpdate = true;
    }

    /**
     * Леска: дуга от кончика к своему концу тонкой лентой. Толщина задана в точках экрана и не растёт с наездом камеры; вдали
     * леска чуть тоньше, чем у кончика. Цвет и толщина идут за натяжением плавно, на пределе леска дрожит. У воды, где она уходит
     * к улову, конец не обрублен, а тает.
     */
    _stepLine(frame, still) {
        const { line, rod, end, camera, spare, spare2, spare3 } = this;
        const { clamp, mix } = FishingRender3D;
        const { path, points, places, sides } = line;
        const look = FishingRender3DRod.thread;
        const tension = frame.phase === 'fighting' ? frame.tension ?? 0 : 0;
        const length = rod.tip.distanceTo(end);
        const over = clamp((tension - 0.8) / 0.2);
        const shake = !still && !frame.lite && frame.phase === 'fighting' ? (0.012 * clamp((tension - 0.5) / 0.3) + 0.05 * over) * Math.sin(this.time * 77) : 0;
        // Середина дуги уходит вниз на провис и вбок на дрожь. Над водой провисшая леска ложится к поверхности, но не под неё
        const middle = spare.copy(rod.tip).lerp(end, line.wet ? 0.62 : 0.5);
        if (line.wet) middle.y = FishingRender3D.mix(middle.y, Math.min(end.y, 0.06), 0.9 * line.sag);
        else middle.y -= line.sag * Math.min(length * 0.5, 2.4);
        middle.x += shake * 2;
        const floor = line.wet ? 0.02 : -Infinity;
        for (let i = 0; i < points; i++) {
            const share = i / (points - 1);
            const rest = 1 - share;
            const point = path[i];
            point.set(
                rest * rest * rod.tip.x + 2 * rest * share * middle.x + share * share * end.x,
                rest * rest * rod.tip.y + 2 * rest * share * middle.y + share * share * end.y,
                rest * rest * rod.tip.z + 2 * rest * share * middle.z + share * share * end.z,
            );
            if (point.y < floor && i < points - 1) point.y = floor;
        }
        // Цвет и толщина догоняют натяжение за десятую долю секунды: на границе зон леска не мигает
        const { uniforms } = line.material;
        const pace = still ? 1 : 1 - Math.exp(-Math.min(0.1, frame.dt || 0) * 16);
        uniforms.uCore.value.lerp(tension > 0.8 ? line.loss : tension > 0.66 ? line.warn : line.calm, pace);
        line.thick += ((tension > 0.8 ? look.tight : look.calm) - line.thick) * pace;
        uniforms.uRatio.value = this.ratio;
        // Конец тает там, где леска уходит под воду: к улову и после схода; у оборванной короче. У поплавка и у улова на показе
        // он спрятан в бусине и во рту
        uniforms.uTail.value = line.wet && frame.phase !== 'waiting' && frame.phase !== 'bite' ? look.tail : line.cut ? look.tail / 2 : 0;
        // Лента: каждая точка раздвигается поперёк лески и взгляда на половину толщины и ещё на точку под сглаженный край
        const reach = this.focal * camera.zoom;
        for (let i = 0; i < points; i++) {
            const point = path[i];
            const along = spare2.copy(path[Math.min(points - 1, i + 1)]).sub(path[Math.max(0, i - 1)]);
            const toEye = spare3.copy(camera.position).sub(point);
            const depth = toEye.length();
            const half = line.thick * mix(look.near, look.far, clamp((depth / camera.zoom - 2.5) / 5.5));
            along.cross(toEye).normalize().multiplyScalar(((half + 1) * depth) / reach);
            places.setXYZ(i * 2, point.x - along.x, point.y - along.y, point.z - along.z);
            places.setXYZ(i * 2 + 1, point.x + along.x, point.y + along.y, point.z + along.z);
            sides.setXY(i * 2, -half - 1, half);
            sides.setXY(i * 2 + 1, half + 1, half);
        }
        places.needsUpdate = true;
        sides.needsUpdate = true;
    }
}

// Материалы трубки удилища. tone: ключ краски в FISHING_3D.tones или сам цвет; shade: цвет в тени, подобран рукой (выводной
// из заливки бурый и грязнит светлое); gloss: глянец для шейдера от 0 до 1, с 0 материал матовый: без блика, зато со светлой
// кромкой; streak: какую долю своей грани занимает полоска блика (вся грань это восьмая часть ширины трубки); glow: по правому краю
// тени идёт голубой отсвет воды
FishingRender3DRod.stuffs = {
    cork: { tone: 'cork', shade: '#d59a5d', gloss: 0 },
    groove: { tone: '#dba769', shade: '#b98250', gloss: 0 },
    trim: { tone: 'bead', shade: '#f39b14', gloss: 0.4, streak: 0.8 },
    seat: { tone: 'seat', shade: '#152935', gloss: 0.2, streak: 0.36, glow: true },
    blank: { tone: 'blank', shade: '#d4380f', gloss: 0.35, streak: 0.8 },
    band: { tone: 'band', shade: '#f0cfa6', gloss: 0.35, streak: 0.8 },
    bead: { tone: 'bead', shade: '#f39b14', gloss: 0.3 },
};
// Поплавок, метры. body: полуоси тела вширь и вверх; afloat: на сколько середина тела выше воды; band: высота пояска над
// серединой тела; collar: муфта на макушке [радиус внизу, вверху, высота]; stem: антенна [радиус внизу, вверху, длина]; bead: радиус бусины;
// keel: киль под телом [радиус у тела, внизу, длина]. shades: цвета в тени (у белого холодная, как на значке), inks: контуры со значка
FishingRender3DRod.bobber = {
    body: [0.09, 0.106], afloat: 0.064, band: 0.012, collar: [0.0165, 0.0115, 0.013], stem: [0.0102, 0.0084, 0.044], bead: 0.0135, keel: [0.011, 0.0065, 0.06],
    shades: { top: '#c2262d', band: '#0a131a', low: '#c7d6e8', collar: '#22343f', stem: '#d8921d', keel: '#5f6c79' },
    inks: { top: '#3a0710', band: '#05090c', low: '#12283b', stem: '#3d2503' },
};
// Движение удилища, см. _stepRod.
// cast   взмах на забросе: подъём в верхней точке замаха, в нижней точке хлёста и к концу полёта, градусы; доля полёта, к которой
//        кончается замах, и доля, к которой кончается хлёст
// ceil   мягкий предел подъёма: скорость вверх не больше стольких градусов в секунду на градус до предела
// lag    пружина кончика: жёсткость, затухание и во сколько раз его отставание усилено в изгибе
// sway   покачивание в руке: размах подъёма и поворота в градусах и их темп, радианы в секунду. Размах на темп держать ниже
//        0,25 градуса в секунду: отставание пружины позы тогда меньше порога «ещё движется», и кадры покоя остаются редкими
// crank  скорость ручки катушки на подмотке, радианы в секунду
// curve  как изгиб под нагрузкой распределён по длине: степень доли длины. С 2 гнётся почти один кончик и на пределе сворачивается
//        крюком, с меньшей в дугу включается середина бланка
FishingRender3DRod.motion = { cast: [50, 3, 6, 0.15, 0.55], ceil: 22, lag: [640, 17, 1.4], sway: [0.32, 0.28, 0.7, 0.5], crank: 11, curve: 1.6 };
// На сколько радиан катушка довёрнута вокруг удилища влево от отвеса
FishingRender3DRod.reelRoll = 0.42;
// Угол ручки катушки в покое: плечо смотрит от удилища вниз и чуть к руке, шарик в стороне от шпули
FishingRender3DRod.crankRest = 2.6;
// Леска. calm и tight: полуширина в точках CSS в покое и в красной зоне (жила занимает половину, остальное тёмный край);
// near и far: во сколько раз она толще у кончика удилища и тоньше вдали; tail: на какой доле длины конец тает у воды
FishingRender3DRod.thread = { calm: 1.15, tight: 1.5, near: 1.1, far: 0.85, tail: 0.08 };
// Столбцы вершин трубки: угол от глаза в градусах, по возрастанию. Первые семь видны: между 112 и 128 лежит блик, между 44 и 64
// граница тени, между 152 и 180 светлая кромка. Последние два замыкают трубку сзади. Углы света под них считает _bendRod,
// он знает этот порядок: меняешь список, меняй и углы там
FishingRender3DRod.columns = [0, 44, 64, 112, 128, 152, 180, 240, 300];

// Шейдеры этой части: при сборке ложатся в FISHING_3D_GLSL под своими именами
FishingRender3DRod.glsl = {
    // Леска: лента лицом к камере, светлая жила и тёмные края. aSide: смещение от оси и полуширина лески в точках CSS, uRatio: плотность
    // холста: край лески и граница жилы сглажены на одну точку холста. uTail: на какой доле длины конец тает (0: не тает)
    lineVertex: `
        attribute vec2 aSide;
        attribute float aAlong;
        varying vec2 vSide;
        varying float vAlong;
        void main() {
            vSide = aSide;
            vAlong = aAlong;
            gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
        }`,
    lineFragment: `
        uniform vec3 uCore;
        uniform vec3 uRim;
        uniform float uRatio;
        uniform float uTail;
        varying vec2 vSide;
        varying float vAlong;
        void main() {
            float away = abs(vSide.x);
            float cover = clamp((vSide.y - away) * uRatio + 0.5, 0.0, 1.0);
            float rim = clamp((away - vSide.y * 0.5) * uRatio + 0.5, 0.0, 1.0);
            float tail = uTail > 0.0 ? clamp((1.0 - vAlong) / uTail, 0.0, 1.0) : 1.0;
            float alpha = cover * tail * tail;
            if (alpha < 0.03) discard;
            gl_FragColor = vec4(mix(uCore, uRim, rim), alpha);
            #include <colorspace_fragment>
        }`,
};
