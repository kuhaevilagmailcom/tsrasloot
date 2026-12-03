// =============================================
//  «Рыбалка» в 3D, часть FishingRender3D: вылет и показ улова: движение улова на леске, лучи, капли, звёзды, подпись с именем и множителем, плашка «Сорвалось».
//  Зона «показ» волны шлифовки, см. «Карта файлов» в devtools/FISHING-POLISH.md.
//  Методы этого класса один раз переносятся в прототип FishingRender3D (FishingRender3D.assemble в fishing-scene3d.js) и работают так, будто
//  написаны в нём самом: this это FishingRender3D, имена и поля общие. Устройство целого описано в шапке fishing-scene3d.js.
//
//  ── Как улов подаётся на показе ──
//  Размер на показе не честный, а читаемый: от 0,4 м у пескаря до 0,95 м у сома,
//  считается по длине тела, а не по габаритам с усами, узкая рыба показана длиннее высокой; уточка всегда 0,5 м. Рыба любого
//  вида успокаивается боком к зрителю с лёгким разворотом и покачивается; удилище на показе уходит выше кадра, видна
//  только леска.
//  Место улова считается сразу под низкое поле (с открытой формой ставки, каким оно было перед забросом): форма возвращается
//  посреди показа, и улов с подписью при этом стоят на месте. Сверху над уловом остаётся кусок лески, снизу место под подпись.
//  Поле всё же сменило высоту по-другому: улов доезжает на новое место и меняет размер плавно, подпись переезжает за ним.
//
//  ── Порядок показа ──
//  Всплеск, улов выходит из воды вытянутым и бьётся, с него стекает вода; у своего места он встаёт (в этот миг раскрываются лучи
//  и разлетаются звёзды), качается и затихает; когда он на месте, под ним встаёт подпись. Цель полёта привязана к взгляду:
//  камера в это время возвращается от воды у мостков к виду прямо, и улов на экране идёт к своему месту, а не улетает за верх.
//
//  ── Ступени подачи ──
//  0  без выплаты (башмак): медленно, мутные капли, серая плашка, ни лучей, ни звёзд
//  1  дешевле ставки (пескарь, окунь): скромно, только капли и блики на мокром боку, бледная плашка
//  2  от 1× (карась, лещ): короткие лучи и несколько звёзд, жёлтая плашка
//  3  от 5× (щука, сом): лучи шире и ярче, звёзд больше, вокруг ещё несколько секунд вспыхивают искры
//  4  уточка и от 30×: два встречных ряда лучей, полный разлёт звёзд, искры дольше всех, толчок камеры
// =============================================
class FishingRender3DShow {
    /** Всё для показа улова: место под модель, запас значков (капли, звёзды, искры) и лучи. */
    _buildShow() {
        const { T } = this;
        const tones = FISHING_3D.tones;
        this.prizeToon = this._toon('catch');
        const prize = new T.Group();          // точка крючка: качание и поворот
        const hang = new T.Group();           // как улов висит и какого он размера
        prize.add(hang);
        prize.visible = false;
        this.scene.add(prize);
        this.prize = { group: prize, hang, pair: null };
        this.showGoal = new T.Vector3();      // куда улов летит в этом кадре
        this.showDrift = new T.Vector3();     // на сколько эта цель уехала за кадр вместе со взглядом
        this.showTail = new T.Vector3();      // низ улова в мире: отсюда капает

        // Капли, звёзды и искры: один запас плоских значков лицом к камере и один вызов отрисовки. Форму, краски и ровный край значка
        // рисует шейдер, в ячейке лежат место с размером (aAt) и поворот, вытянутость, вид и доля жизни (aLook)
        const count = 64;
        const quad = this._keep(new T.PlaneGeometry(2, 2));
        const at = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4);
        const look = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4);
        at.setUsage(T.DynamicDrawUsage);
        look.setUsage(T.DynamicDrawUsage);
        quad.setAttribute('aAt', at);
        quad.setAttribute('aLook', look);
        const tone = hex => ({ value: new T.Color(hex) });
        const mesh = new T.InstancedMesh(quad, this._keep(new T.ShaderMaterial({
            uniforms: {
                uDrop: tone(tones.drop), uDropIn: tone(tones.dropIn), uDropLow: tone(tones.dropLow),
                uMud: tone(tones.mud), uMudIn: tone(tones.mudIn), uMudLow: tone(tones.mudLow),
                uStar: tone(tones.star), uStarIn: tone(tones.starIn), uStarEdge: tone(tones.starEdge), uSpark: tone(tones.spark),
            },
            vertexShader: FISHING_3D_GLSL.bitsVertex,
            fragmentShader: FISHING_3D_GLSL.bitsFragment,
            transparent: true,
            depthWrite: false,
        })), count);
        mesh.frustumCulled = false;
        mesh.count = 0;
        mesh.renderOrder = 4;
        this.scene.add(mesh);
        this.trash.push(mesh);
        this.bits = {
            mesh, at, look, next: 0,
            items: Array.from({ length: count }, () => ({ kind: 0, age: 1, life: 0, size: 0, spin: 0, turn: 0, fall: 0, drag: 0, at: new T.Vector3(), speed: new T.Vector3() })),
        };
        // Под этими именами запас знает прогрев ядра (_prime): он один раз рисует его заранее, чтобы первый показ не ждал видеочип
        this.drops = this.bits;
        this.stars = this.bits;

        // Лучи: свет, а не краска. Смешение «экран» только осветляет то, что за ними: жёлтое поверх бирюзовой воды не даёт зелёной мути
        const rays = new T.Mesh(this._keep(new T.PlaneGeometry(1, 1)), this._keep(new T.ShaderMaterial({
            uniforms: { uIn: tone(tones.glowIn), uOut: tone(tones.glowOut), uGlow: { value: 0 }, uTurn: { value: 0 }, uOpen: { value: 1 }, uTwin: { value: 0 }, uPop: { value: 1 } },
            vertexShader: FISHING_3D_GLSL.raysVertex,
            fragmentShader: FISHING_3D_GLSL.raysFragment,
            transparent: true,
            depthWrite: false,
            blending: T.CustomBlending,
            blendEquation: T.AddEquation,
            blendSrc: T.OneFactor,
            blendDst: T.OneMinusSrcColorFactor,
            blendSrcAlpha: T.ZeroFactor,
            blendDstAlpha: T.OneFactor,
        })));
        rays.renderOrder = 3;
        rays.visible = false;
        this.scene.add(rays);
        this.rays = rays;
    }

    /** Подпись к улову: имя и множитель. Обычная разметка поверх холста: шрифт приложения, чёткий текст при любой плотности. */
    _buildLabel() {
        const label = document.createElement('div');
        const font = getComputedStyle(document.documentElement).getPropertyValue('--font').trim() || 'sans-serif';
        Object.assign(label.style, {
            position: 'absolute', left: '0', right: '0', top: '0', display: 'flex', flexDirection: 'column', alignItems: 'center',
            fontFamily: font, pointerEvents: 'none', opacity: '0', transformOrigin: '50% 0', willChange: 'transform, opacity',
        });
        // Контур тенями по кругу: обводка текста с paint-order есть не во всех встроенных браузерах. Двенадцать теней дают ровный
        // круглый контур, ещё одна вниз даёт толщину наклейки
        const edge = (wide, drop) => [...Array.from({ length: 12 }, (_, i) => {
            const turn = (i / 12) * Math.PI * 2;
            return `${(Math.cos(turn) * wide).toFixed(2)}px ${(Math.sin(turn) * wide).toFixed(2)}px 0 #16323f`;
        }), `0 ${drop}px 0 #16323f`].join(', ');
        // Строка над именем: у сорвавшегося улова «Сорвалось», у пойманного её нет
        const note = document.createElement('div');
        Object.assign(note.style, { fontSize: '14px', lineHeight: '18px', fontWeight: '500', letterSpacing: '0.3px', color: '#e4eef2', textShadow: edge(1.6, 2.6), marginBottom: '1px' });
        const name = document.createElement('div');
        Object.assign(name.style, { fontSize: '22px', lineHeight: '26px', fontWeight: '600', color: '#ffffff', letterSpacing: '0.2px', textShadow: edge(2, 3.5), whiteSpace: 'nowrap' });
        const factor = document.createElement('div');
        Object.assign(factor.style, {
            marginTop: '6px', lineHeight: '20px', fontWeight: '600', borderRadius: '999px', borderStyle: 'solid', whiteSpace: 'nowrap',
            fontVariantNumeric: 'tabular-nums', transformOrigin: '50% 50%', willChange: 'transform',
        });
        label.append(note, name, factor);
        label.setAttribute('aria-hidden', 'true');
        this.host.layer.appendChild(label);
        this.label = label;
        this.labelParts = { note, name, factor, shown: -1 };
    }

    _clearShow() {
        const { prize } = this;
        if (!prize) return;
        if (prize.pair) prize.hang.remove(prize.pair.fill, prize.pair.edge);
        prize.pair = null;
        prize.group.visible = false;
        this.rays.visible = false;
        this.bits.items.forEach((item) => {
            item.age = item.life;
        });
        this.show = null;
        if (this.label) this.label.style.opacity = '0';
        if (this.labelParts) this.labelParts.shown = -1;
    }

    /** Начало показа: улов вылетает из воды у берега к месту перед камерой. Для башмака, рыбы и уточки подача разная. */
    _startShow(prize, still) {
        const { T } = this;
        this._clearShow();
        const id = String(prize?.id ?? 'other');
        const record = this._model(id);
        const dress = this._dress(record.ready ?? this._stand(id), prize);
        const { kind, glow, tune } = dress;
        // Улов выходит из воды на треть метра дальше места, где повиснет: крупные капли всплеска взлетают за ним, а не перед его мордой
        const from = this._surface(0, this.fish.side * 0.5, new T.Vector3());
        from.z -= 0.32;
        const splash = this.spare.copy(from);
        from.y = -0.35;
        this.show = {
            ...dress, id, prize,
            time: 0, life: tune.life,
            at: from, speed: new T.Vector3(0, tune.rise, 0), last: from.clone(), was: new T.Vector3(), wasFor: null, sized: dress.scale,
            // Леска тянет улов вверх и к рыбаку: низ тела отстаёт и выходит из воды позади венца всплеска, потом качается маятником
            swing: 0, swingSpeed: tune.swing * (Math.random() < 0.5 ? 3 : -3), nod: 0.8, nodSpeed: 1.5,
            drip: 0, wet: 0, spark: 0, mud: kind === 'boot', arrived: -1, seated: -1, burst: false, name: String(prize?.name ?? ''), factor: Number(prize?.multiplier) || 0,
        };
        // Без движения кадр один: всплеск застыл бы на воде до следующего заброса
        if (still) return;
        this.water.splash(splash, kind === 'boot' ? 0.9 : 1.1 + 0.5 * glow);
        // Толчок взгляда: полный у главного приза, едва заметный у крупной рыбы
        if (dress.tier === 4) this._kick(1.5, 0, 5);
        else if (dress.tier === 3) this._kick(0.5, 0, 2);
    }

    /** Ступень подачи по множителю и виду улова, от 0 (без выплаты) до 4 (главный приз), см. шапку файла. */
    _showTier(kind, factor) {
        if (kind === 'duck') return 4;
        return !(factor > 0) ? 0 : factor < 1 ? 1 : factor < 5 ? 2 : factor < 30 ? 3 : 4;
    }

    /** Модель на крючке: размер, поворот, место перед камерой и поза удилища под неё. */
    _dress(model, prize) {
        const { T } = this;
        const look = FISHING_3D.show;
        const { clamp } = FishingRender3D;
        const { kind } = model;
        const factor = Number(prize?.multiplier) || 0;
        const tier = this._showTier(kind, factor);
        // Сила праздника: у хлама и мелочи его нет, дальше растёт с множителем, у главного приза полная
        const glow = tier < 2 ? 0 : tier === 4 ? 1 : clamp(0.24 + 0.76 * clamp(Math.log(factor) / Math.log(50)) ** 1.2);
        let long = kind === 'duck' ? 0.5 : clamp(0.36 + 0.2 * Math.log2(model.length / 0.2), look.least, look.most);
        // Узкая рыба (пескарь, щука, сом) сбоку читается полоской: она показана длиннее, чтобы бок был не меньше, чем у высокой
        if (model.bends) long *= clamp(1.5 - 0.9 * (model.slim ?? 0.6), 1, 1.3);
        let scale = long / model.length;
        // Поворот в покое: рыба любого вида боком к зрителю с лёгким разворотом (видны силуэт, рисунок на боку и глаз), уточка клювом
        // к зрителю и чуть вправо. Бьётся и крутится улов по дороге, успокаивается всегда в этом повороте
        const turn = kind === 'duck' ? -1.05 : kind === 'boot' ? -0.45 : 0.18;
        const rest = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), turn).multiply(model.hang);
        // Место центра улова задано в координатах камеры без толчков: взгляд на показе стоит прямо
        const eye = new T.Object3D();
        eye.position.set(0, this.world.eye, 0);
        eye.rotation.set((-FISHING_3D.pitch * Math.PI) / 180, 0, 0);
        eye.updateMatrixWorld();
        const back = eye.matrixWorld.clone().invert();
        const box = model.geometry.boundingBox;
        const corner = new T.Vector3();
        const centre = new T.Vector3();
        const home = new T.Vector3();
        const placed = new T.Matrix4();
        const points = model.geometry.attributes.position.array;
        // Верх и низ улова на экране в долях фокуса ниже оси взгляда при таком размере и таком подъёме центра. Считается
        // по вершинам модели, а не по углам её габаритов: усы сома раздвигают габариты втрое шире тела, и по ним он выходил мельче, чем мог
        const seat = (lift) => {
            centre.set(look.at[0], look.at[1] + lift, look.at[2]).applyMatrix4(eye.matrixWorld);
            home.copy(centre).sub(corner.copy(model.centre).multiplyScalar(scale).applyQuaternion(rest));
            const m = placed.compose(home, rest, corner.setScalar(scale)).premultiply(back).elements;
            let top = Infinity;
            let low = -Infinity;
            for (let i = 0; i < points.length; i += 3) {
                const down = (m[1] * points[i] + m[5] * points[i + 1] + m[9] * points[i + 2] + m[13]) / (m[2] * points[i] + m[6] * points[i + 1] + m[10] * points[i + 2] + m[14]);
                if (down < top) top = down;
                if (down > low) low = down;
            }
            return { top, low };
        };
        let span = seat(0);
        // Улов с подписью должен поместиться в поле с открытой формой ставки (restTall): она возвращается посреди показа, и улов,
        // посаженный сразу под неё, остаётся на месте. Меньше 55% нынешней высоты запомненному не верим: поле могла сжать клавиатура.
        // Сверху над уловом виден кусок лески (roof точек), снизу место под подпись (room точек). Не входит: улов уменьшается, потом
        // встаёт так, чтобы низ пришёлся над подписью
        const { view, focal } = this;
        const tall = this.restWide === view.width ? Math.min(view.height, Math.max(this.restTall, 0.55 * view.height)) : view.height;
        const axis = FISHING_3D.centre * view.width;
        const roof = Math.min(look.roof, tall * 0.08);
        const floor = tall - look.room;
        if (axis + span.low * focal > floor || axis + span.top * focal < roof) {
            const shrink = clamp((floor - roof) / ((span.low - span.top) * focal), 0.5, 1);
            scale *= shrink;
            long *= shrink;
            span = seat(0);
            const high = (span.low - span.top) * focal;
            const middle = axis + ((span.low + span.top) / 2) * focal;
            // Низ улова встаёт над подписью, но верх не выше roof точек от края поля; запас высоты делится так, чтобы улов не уходил
            // от своего обычного места без нужды
            const wanted = clamp(middle, roof + high / 2, Math.max(roof + high / 2, floor - high / 2));
            span = seat(((middle - wanted) / focal) * -look.at[2]);
        }

        const { prize: rig } = this;
        if (rig.pair) rig.hang.remove(rig.pair.fill, rig.pair.edge);
        rig.pair = this._pair(model.geometry, this.prizeToon, rig.hang);
        rig.hang.quaternion.copy(model.hang);
        rig.hang.scale.setScalar(scale);
        rig.group.visible = true;
        this.prizeToon.uBend.value.set(0, 0, 1 / Math.max(0.01, model.reach || model.length));

        // Рука на показе стоит на одном и том же месте от точки крючка, а не от центра поля: у башмака крючок смещён влево,
        // и удилище иначе пересекало кадр. Так оно на показе любого улова целиком выше кадра, видна только леска
        const grip = this.spare3.set(look.grip[0] + home.x, look.grip[1], look.grip[2]);
        const flat = Math.hypot(home.x - grip.x, home.z - grip.z);
        const lift = (Math.acos(clamp(flat / FISHING_3D.rod.length, 0.2, 1)) * 180) / Math.PI;
        // Пружина полёта (spring, damping), сколько секунд улов бьётся (life), скорость выхода из воды (rise), размах качания (swing)
        // и его маятник (sway: жёсткость и затухание), насколько тело тянется по ходу (stretch), через сколько секунд после прихода
        // улова встаёт подпись (note). Башмак тяжёлый: выходит нехотя, долго качается медленным маятником, и подпись к нему
        // приходит после паузы, когда он качнулся подошвой к зрителю и вернулся
        const tune = {
            fish: { spring: 62, damping: 10.5, life: 2.6, rise: 4.2, swing: 1.4, sway: [28, 2.2], stretch: 0.05, note: 0.06 },
            boot: { spring: 36, damping: 9.5, life: 3.2, rise: 2, swing: 0.75, sway: [11, 1], stretch: 0.03, note: 0.3 },
            duck: { spring: 70, damping: 9.5, life: 4.2, rise: 6.5, swing: 0.8, sway: [28, 2.2], stretch: 0.07, note: 0.06 },
        }[kind];
        // Низ улова в координатах модели: у рыбы хвост, у предмета середина подошвы. С него капает
        const tail = model.bends ? new T.Vector3(box.min.x, model.centre.y, model.centre.z) : new T.Vector3(model.centre.x, box.min.y, model.centre.z);
        // Под низом улова (low) встанет подпись. Удилище на показе поднято так, чтобы кончик встал над уловом. seen: место крючка
        // в координатах взгляда: по нему цель полёта идёт за камерой, пока та возвращается к виду прямо
        return {
            kind, model, tier, glow, long, scale, tune, turn, tail, home: home.clone(), seen: home.clone().applyMatrix4(back), centre: centre.clone(), offset: centre.clone().sub(home),
            low: span.low, lift, grip: grip.toArray(), yaw: (Math.atan2(-(home.x - grip.x), -(home.z - grip.z)) * 180) / Math.PI,
        };
    }

    /** Новый значок из запаса: капля (kind 0), мутная капля (1), звезда (2) или искра (3). Самый старый уступает место. */
    _bit(kind, life, size) {
        const { bits } = this;
        const item = bits.items[bits.next++ % bits.items.length];
        item.kind = kind;
        item.age = 0;
        item.life = life;
        item.size = size;
        item.spin = 0;
        item.turn = 0;
        item.fall = kind < 2 ? 7 : kind === 2 ? 1.6 : 0;
        item.drag = kind === 2 ? 2.4 : 0;
        // Ячейка досталась от прошлого значка: искра без своей скорости иначе уплывала бы со скоростью упавшей капли
        item.speed.set(0, 0, 0);
        return item;
    }

    _stepShow(frame, dt, still) {
        const { clamp, ease } = FishingRender3D;
        const { view } = this;
        const reveal = frame.phase === 'shown' ? frame.reveal : null;
        // Поле между партиями, когда форма ставки открыта: каким оно было в последнем кадре покоя или после прошлого показа. К забросу
        // панель форму убирает, к концу показа возвращает: под эту высоту улов сажается заранее, см. _dress
        if (frame.phase === 'idle' || (reveal && reveal.share >= 1 && this.shownFor === reveal.catch)) {
            this.restWide = view.width;
            this.restTall = view.height;
        }
        if (!reveal || reveal.result !== 'landed') {
            this.showDrift.set(0, 0, 0);
            if (this.show || (!reveal && this.labelParts.shown >= 0)) this._clearShow();
            if (!reveal) this.shownFor = null;
            // Сорвалось: модели и лучей нет, на свободной воде подпись с тем, что ушло, и приглушённым множителем
            else if (reveal.catch) this._stepLabel({ name: String(reveal.catch.name ?? ''), factor: Number(reveal.catch.multiplier) || 0, lost: true }, still ? 1 : clamp((reveal.share - 0.16) * 4));
            return;
        }
        if (this.shownFor !== reveal.catch || !this.show) {
            this.shownFor = reveal.catch;
            this._startShow(reveal.catch, still);
        }
        const show = this.show;
        const { tune, kind, glow } = show;
        // Показ без движения и показ, заставший конец (сцену собрали заново): сразу конечный вид
        const jump = still || (reveal.share >= 1 && show.time === 0 && !dt);
        // Цель полёта: место улова, привязанное к взгляду без толчков и дрожи. Пока камера возвращается от воды у мостков, цель
        // идёт вместе с ней и на экране стоит там, где улов повиснет; когда взгляд встал прямо, она совпадает с home
        const goal = this.showGoal;
        const tilt = (-this.pitch * Math.PI) / 180;
        const high = show.seen.y * Math.cos(tilt) - show.seen.z * Math.sin(tilt);
        const deep = show.seen.y * Math.sin(tilt) + show.seen.z * Math.cos(tilt);
        goal.set(show.seen.x * Math.cos(this.look) + deep * Math.sin(this.look) + this.strafe, high + this.world.eye, -show.seen.x * Math.sin(this.look) + deep * Math.cos(this.look));
        // На сколько цель уехала за кадр вместе со взглядом: улов, звёзды и искры едут с ней, и полёт на экране один и тот же, куда бы камера
        // ни смотрела в миг вылета. Место посчитано заново (поле сменило высоту): сдвига нет, к новому месту улов доводит пружина
        const drift = this.showDrift;
        if (show.wasFor !== show.seen || jump) {
            show.wasFor = show.seen;
            drift.set(0, 0, 0);
        } else {
            drift.copy(goal).sub(show.was);
        }
        show.was.copy(goal);
        if (jump) {
            show.time = show.life;
            show.at.copy(show.home);
            show.speed.set(0, 0, 0);
            show.swing = 0;
            show.swingSpeed = 0;
            show.nod = 0;
            show.nodSpeed = 0;
            show.sized = show.scale;
            show.arrived = 0;
            show.seated = 0;
        } else {
            // Место улова между кадрами двигает только пружина: поле сменило высоту (ядро ставит улов сразу на новое место), и он
            // доезжает туда плавно, а не прыгает
            show.at.copy(show.last).add(drift);
        }
        for (let left = jump ? 0 : dt; left > 0; left -= 1 / 120) {
            const step = Math.min(left, 1 / 120);
            show.time += step;
            show.speed.addScaledVector(this.spare.copy(goal).sub(show.at), tune.spring * step).multiplyScalar(1 - tune.damping * step);
            show.at.addScaledVector(show.speed, step);
            show.swingSpeed += (-tune.sway[0] * show.swing - tune.sway[1] * show.swingSpeed) * step;
            show.swing += show.swingSpeed * step;
            show.nodSpeed += (-34 * show.nod - 2.6 * show.nodSpeed) * step;
            show.nod += show.nodSpeed * step;
        }
        show.last.copy(show.at);
        const time = show.time;
        // Улов дошёл до своего места: с этого мига лучи, звёзды и подпись
        if (show.arrived < 0 && (show.at.distanceTo(goal) < 0.07 + 0.1 * show.long || show.speed.y <= 0 || time > 0.8)) show.arrived = time;
        // Улов встал на свою высоту: под ним можно ставить подпись. Тяжёлый башмак добирается дольше рыбы
        if (show.seated < 0 && (show.at.y >= goal.y - 0.03 || show.speed.y <= 0 || time > 1.2)) show.seated = time;
        const since = show.arrived < 0 ? -1 : time - show.arrived;
        const left = clamp(1 - time / show.life);
        const rig = this.prize;
        // Улов бьётся, докручивается и качается на пружинах до life и ещё немного после, лучи за редким уловом вращаются всё время:
        // эти кадры идут подряд, см. _next. Через двенадцать секунд показа и лучам хватает темпа покоя
        const away = show.at.distanceToSquared(goal) > 4e-6 || Math.abs(show.sized - show.scale) > show.scale * 0.002;
        if (!jump && (time < (glow > 0.02 ? 12 : show.life + 1.5) || away)) this.moving = true;
        rig.group.position.copy(show.at);

        // Поворот: рыба бьётся и докручивается до своего бока, башмак медленно вращается, уточка влетает волчком
        let turn = show.turn;
        let bend = 0;
        if (kind === 'fish') {
            // Бьётся и гнётся только то, что висит за рот: незнакомый предмет с крючком наверху просто докручивается
            const flap = (show.model.bends ? left : 0) * (0.3 + 0.7 * Math.max(0, Math.sin(time * 5.4)) ** 2);
            turn += 0.5 * flap * Math.sin(time * 23) + 2.4 * Math.exp(-time * 3.2);
            bend = flap * 0.17 * (show.model.reach || show.model.length);
            this.prizeToon.uBend.value.y = time * 23;
        } else if (kind === 'boot') {
            turn += -2.6 * Math.exp(-time * 1.5);
        } else {
            turn += 4 * Math.PI * Math.exp(-time * 3.4);
        }
        this.prizeToon.uBend.value.x = bend;
        // Когда улов успокоился, он чуть покачивается на леске на редких кадрах покоя, оставаясь боком к зрителю
        const calm = still ? 0 : clamp((time - 1.4) / 1.2);
        rig.group.rotation.set(show.nod * 0.35, turn + 0.06 * calm * Math.sin(time * 0.8), show.swing * 0.35 + 0.05 * calm * Math.sin(time * 1.3), 'YXZ');
        // Размер: из воды улов выходит мельче и дорастает; по ходу тело тянется вдоль пути и садится, когда леска его останавливает.
        // Смена размера под новое поле идёт плавно
        show.sized += (show.scale - show.sized) * (jump ? 1 : 1 - Math.exp(-dt * 9));
        const grow = show.sized * (jump ? 1 : 0.55 + 0.45 * ease(clamp(time / 0.25)));
        const stretch = jump ? 1 : 1 + clamp(show.speed.y * tune.stretch, -0.2, 0.3) + (kind === 'duck' ? 0.04 * left * Math.sin(time * 7) : 0);
        const wide = 1 / Math.sqrt(stretch);
        if (show.model.bends) rig.hang.scale.set(grow * stretch, grow * wide, grow * wide);
        else rig.hang.scale.set(grow * wide, grow * stretch, grow * wide);

        // Центр улова в мире: от него летят звёзды, на его боку вспыхивают блики; с низа улова капает
        const centre = this.spare2.copy(show.model.centre).multiplyScalar(show.sized).applyQuaternion(rig.hang.quaternion).applyEuler(rig.group.rotation).add(show.at);
        if (!jump && !frame.lite && dt) this._stepSpray(show, centre, time, since, dt);

        const rays = this.rays;
        rays.visible = glow > 0.02 && (jump || since >= 0);
        if (rays.visible) {
            // Лучи стоят за местом улова, а не за самим уловом: он качается на их фоне. Раскрываются с перелётом и дальше
            // вращаются всё медленнее: к редким кадрам покоя это уже тихий ход
            const open = jump ? 1 : clamp(since / 0.5);
            const pop = jump ? 1 : 1 + 2.2 * (open - 1) ** 3 + 1.2 * (open - 1) ** 2;
            const spot = this.spare.copy(goal).add(show.offset);
            rays.position.copy(spot).addScaledVector(spot.sub(this.camera.position).normalize(), 0.45);
            rays.quaternion.copy(this.camera.quaternion);
            rays.scale.setScalar(2 * (0.4 + 0.5 * glow + 0.3 * show.long) * (0.5 + 0.5 * pop));
            const uniforms = rays.material.uniforms;
            uniforms.uGlow.value = glow * Math.min(1, open * 3);
            uniforms.uOpen.value = ease(open);
            uniforms.uTwin.value = show.tier === 4 ? 1 : 0;
            uniforms.uTurn.value = jump ? 0.3 : 0.1 * since + 1.5 * (1 - Math.exp(-since / 2.5));
            // Кольцо света расходится от улова в миг, когда он встал на место
            uniforms.uPop.value = jump ? 1 : 1 - (1 - clamp(since / 0.45)) ** 2;
        }
        // Подпись встаёт, когда улов уже на месте, но не раньше полусекунды: к этому времени панель показывает сумму
        this._stepLabel(show, jump ? 1 : show.seated < 0 ? 0 : clamp((time - Math.max(0.5, show.seated + tune.note)) / 0.32));
    }

    /** Всё, что летит от улова: вода стекает с хвоста, на мокром боку вспыхивают блики, от дорогого улова разлетаются звёзды и искры. */
    _stepSpray(show, centre, time, since, dt) {
        const { clamp } = FishingRender3D;
        const { kind, glow, tier, long } = show;
        const rig = this.prize;
        const tail = this.showTail.copy(show.tail).multiplyScalar(show.sized).applyQuaternion(rig.hang.quaternion).applyEuler(rig.group.rotation).add(show.at);
        // Капли: на взлёте вода срывается со всего тела, дальше стекает с хвоста и редеет. С башмака льёт дольше и мутным.
        // Когда поток сошёл, с хвоста ещё пару секунд падают редкие последние капли
        const flow = kind === 'boot' ? 24 * clamp(1.15 - time / 2.6) : kind === 'duck' ? 14 * clamp(1 - time / 1.1) : 20 * clamp(1 - time / 1.6);
        const rate = Math.max(flow, 2.4 * clamp(1 - (time - 1.2) / 2.6));
        show.drip += rate * dt;
        while (show.drip >= 1) {
            show.drip -= 1;
            const flying = since < 0;
            const drop = this._bit(show.mud ? 1 : 0, 1.3, (0.011 + 0.011 * Math.random()) * (flying ? 1.15 : 1));
            // В полёте капля срывается с любой точки тела и летит вбок, в покое падает с низа
            const up = flying ? Math.random() : Math.random() * 0.12;
            drop.at.copy(tail).lerp(centre, up * 1.6);
            drop.at.x += (Math.random() - 0.5) * long * (flying ? 0.22 : 0.08);
            drop.at.z += 0.06 + Math.random() * 0.08;
            drop.speed.set((Math.random() - 0.5) * (flying ? 1.5 : 0.35), show.speed.y * 0.35 + (flying ? 0.4 * Math.random() : 0), (Math.random() - 0.5) * 0.3);
        }
        // Блики на мокром боку: короткие искры на теле, пока вода не сошла. У хлама их нет
        if (kind !== 'boot' && time > 0.2 && time < 1.5) {
            show.wet -= dt;
            // В миг разлёта звёзд блик подождёт: кадр и так полон
            if (show.wet <= 0 && !(glow > 0.02 && since >= 0 && since < 0.4)) {
                show.wet = 0.2 + 0.16 * Math.random();
                const spark = this._bit(3, 0.36, 0.014 + long * (0.024 + 0.02 * Math.random()));
                // На боку ниже головы: искра у глаза читается крестиком на нём
                spark.at.copy(tail).lerp(centre, 0.45 + 0.75 * Math.random());
                spark.at.x += (Math.random() - 0.5) * long * 0.12;
                spark.at.addScaledVector(this.spare.copy(this.camera.position).sub(spark.at).normalize(), 0.16 * long + 0.05);
                spark.speed.copy(show.speed).multiplyScalar(0.6);
                spark.turn = (Math.random() - 0.5) * 0.3;
            }
        }
        if (since < 0 || glow < 0.02) return;
        if (!show.burst) {
            // Звёзды разлетаются от улова в миг, когда он встал на место
            show.burst = true;
            // Число звёзд по ценности: три у карася, семь у щуки, девять у сома, шестнадцать у главного приза
            const count = tier === 4 ? 16 : Math.round(1 + 12 * glow ** 1.5);
            const lead = Math.random() * Math.PI * 2;
            for (let i = 0; i < count; i++) {
                const star = this._bit(2, 0.9 + 0.7 * Math.random(), 0.026 + 0.03 * Math.random() + 0.012 * glow);
                const way = lead + (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
                const speed = (0.9 + 1.3 * Math.random()) * (0.75 + 0.35 * glow);
                star.spin = (Math.random() - 0.5) * 7;
                star.turn = Math.random() * Math.PI;
                star.at.copy(centre);
                star.speed.set(Math.cos(way) * speed, Math.sin(way) * speed + 0.5, 0.25 * Math.random());
            }
        }
        // Искры вокруг дорогого улова: вспыхивают всё реже и через несколько секунд сходят на нет
        const twinkle = tier < 3 ? 0 : clamp(1 - since / (1.5 + 5 * glow));
        if (twinkle > 0) {
            show.spark -= dt * twinkle;
            if (show.spark <= 0) {
                show.spark = 0.16 + 0.2 * Math.random();
                const spark = this._bit(3, 0.5 + 0.3 * Math.random(), 0.022 + 0.026 * Math.random());
                // По бокам и над уловом, на фоне лучей: ниже стоит подпись, а искра на пустой воде читается соринкой
                const way = (-0.12 + 1.24 * Math.random()) * Math.PI;
                const far = (0.26 + 0.3 * Math.random()) * (0.5 + 0.5 * long + 0.3 * glow);
                spark.at.copy(this.showGoal).add(show.offset);
                spark.at.x += Math.cos(way) * far;
                spark.at.y += Math.sin(way) * far * 0.8;
                spark.at.z -= 0.2;
                spark.turn = (Math.random() - 0.5) * 0.3;
            }
        }
    }

    /**
     * Подпись. У пойманного улова встаёт под ним, когда он уже на месте: имя и множитель плашкой, цвет и размер плашки по
     * ступени подачи. У сорвавшегося (what.lost) стоит на свободной воде левее удилища: «Сорвалось», имя и множитель серой
     * плашкой. Считается от верха поля.
     */
    _stepLabel(what, share) {
        const { label, labelParts, view } = this;
        // Размер поля одним числом: ядро сбрасывает shownFit, когда поле меняется, и подпись встаёт заново
        const fit = view.width * 8192 + view.height;
        if (labelParts.shown === share && this.shownFit === fit) return;
        const { note, name, factor } = labelParts;
        if (labelParts.shown < 0) {
            const host = this.host?.app ?? (typeof app !== 'undefined' ? app : null);
            const paid = what.factor > 0;
            const tier = what.lost ? -1 : what.tier ?? 0;
            note.textContent = what.lost ? 'Сорвалось' : '';
            note.style.display = what.lost ? '' : 'none';
            name.textContent = what.name;
            name.style.display = what.name ? '' : 'none';
            name.style.color = what.lost ? '#dbe6eb' : '#ffffff';
            factor.textContent = paid ? String(host?.formatMultiplier?.(what.factor) ?? `${what.factor}×`) : 'без выплаты';
            // Плашка по ступени: серая без выплаты и у сорвавшегося, бледная у мелочи, жёлтая у хорошей рыбы, золотая и крупнее у дорогой
            const pill = [
                { fontSize: '15px', padding: '2px 11px', borderWidth: '2px', background: '#dde6ea', borderColor: '#8796a0', color: '#465661', boxShadow: '0 2px 0 rgba(22, 50, 63, 0.3)' },
                { fontSize: '15px', padding: '2px 11px', borderWidth: '2px', background: '#e9eff2', borderColor: '#8d9aa3', color: '#34424b', boxShadow: '0 2px 0 rgba(22, 50, 63, 0.3)' },
                { fontSize: '15px', padding: '2px 11px', borderWidth: '2px', background: '#fff1c2', borderColor: '#e2a93b', color: '#62430a', boxShadow: '0 2px 0 rgba(22, 50, 63, 0.3)' },
                { fontSize: '16px', padding: '3px 12px', borderWidth: '2.5px', background: '#ffd527', borderColor: '#fa9016', color: '#4a2c00', boxShadow: '0 2px 0 rgba(22, 50, 63, 0.32)' },
                { fontSize: '17px', padding: '3px 13px', borderWidth: '2.5px', background: 'linear-gradient(#ffe65c 12%, #ffc61a 88%)', borderColor: '#f57e10', color: '#4a2400', boxShadow: '0 2.5px 0 rgba(22, 50, 63, 0.36), inset 0 1.5px 0 rgba(255, 255, 255, 0.5)' },
                { fontSize: '18px', padding: '4px 14px', borderWidth: '3px', background: 'linear-gradient(#fff07a 10%, #ffbe0f 90%)', borderColor: '#f26a0c', color: '#4a2000', boxShadow: '0 3px 0 rgba(22, 50, 63, 0.4), inset 0 2px 0 rgba(255, 255, 255, 0.65)' },
            ][tier + 1];
            Object.assign(factor.style, pill);
            labelParts.lost = Boolean(what.lost);
            labelParts.tier = tier;
        }
        labelParts.shown = share;
        this.shownFit = fit;
        const look = FISHING_3D;
        const lost = labelParts.lost;
        // Сорвавшийся: подпись на свободной воде ниже кончика удилища и левее его комля
        const below = lost ? view.width * 0.53 : look.centre * view.width + what.low * this.focal + 9;
        const top = Math.max(8, Math.min(below, view.height - (lost ? 96 : 76)));
        const aside = lost ? -Math.round(view.width * 0.07) : 0;
        label.style.opacity = String(Math.min(1, share * 2.5));
        // Поле сменило высоту, когда подпись уже стоит: она переезжает плавно
        label.style.transition = share >= 1 && !view.still ? 'transform 260ms cubic-bezier(0.2, 0.8, 0.2, 1)' : 'none';
        if (lost) {
            // Потеря подаётся тихо: подпись проявляется и чуть оседает, без подскока
            label.style.transform = `translate(${aside}px, ${(top - 7 * (1 - FishingRender3D.ease(share))).toFixed(1)}px)`;
            factor.style.transform = 'none';
            return;
        }
        // Имя выскакивает с небольшим перелётом, плашка множителя догоняет его и ставит точку
        const back = t => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;
        const bounce = labelParts.tier > 0 ? 1 : 0.4;
        label.style.transform = `translate(${aside}px, ${Math.round(top)}px) scale(${(0.72 + 0.28 * (bounce * back(share) + (1 - bounce) * FishingRender3D.ease(share))).toFixed(3)})`;
        const late = FishingRender3D.clamp((share - 0.3) / 0.7);
        factor.style.transform = late >= 1 ? 'none' : `scale(${(0.5 + 0.5 * back(late)).toFixed(3)})`;
    }

    /** Капли, звёзды и искры: летят, падают и уменьшаются до нуля. Ответ true, пока хоть что-то в воздухе. */
    _stepBits(dt) {
        const { bits } = this;
        const { items, at, look } = bits;
        const eye = this.camera.matrixWorldInverse.elements;
        let count = 0;
        for (let i = 0; i < items.length; i++) {
            const item = items[i];
            if (item.age >= item.life) continue;
            item.age += dt;
            const speed = item.speed;
            speed.y -= item.fall * dt;
            if (item.drag) speed.multiplyScalar(Math.max(0, 1 - item.drag * dt));
            item.at.addScaledVector(speed, dt);
            const share = Math.min(1, item.age / item.life);
            let size = item.size;
            let turn = 0;
            let tall = 1;
            if (item.kind < 2) {
                // Капля упала в воду: от части капель остаётся кружок
                if (item.at.y < 0.01) {
                    item.age = item.life;
                    if (Math.random() < 0.3) this.water.ripple(item.at, 0.2);
                    continue;
                }
                // Капля вытянута вдоль своего пути на экране, и тем сильнее, чем быстрее летит
                const sx = eye[0] * speed.x + eye[4] * speed.y + eye[8] * speed.z;
                const sy = eye[1] * speed.x + eye[5] * speed.y + eye[9] * speed.z;
                const pace = Math.hypot(sx, sy);
                if (pace > 0.05) turn = Math.atan2(sx, -sy);
                tall = 1 + Math.min(0.8, pace * 0.2);
                size *= Math.min(1, 0.4 + share * 10) * (1 - Math.max(0, share - 0.85) / 0.15);
            } else {
                // Звёзды и искры держатся у улова, пока взгляд ещё возвращается к виду прямо
                item.at.add(this.showDrift);
                size *= Math.sin(Math.PI * (item.kind === 2 ? Math.min(1, 0.12 + share) : share));
                turn = item.turn + item.spin * item.age;
            }
            if (size <= 0) continue;
            at.setXYZW(count, item.at.x, item.at.y, item.at.z, size);
            look.setXYZW(count, turn, tall, item.kind, share);
            count += 1;
        }
        if (count) {
            at.needsUpdate = true;
            look.needsUpdate = true;
        }
        bits.mesh.count = count;
        return count > 0;
    }
}

// Шейдеры этой части: при сборке ложатся в FISHING_3D_GLSL под своими именами
FishingRender3DShow.glsl = {
    // Лучи за дорогим уловом: клинья света вокруг центра через один длинные и короткие, медленно вращаются. Края клиньев ровные
    // (сглажены на ширину точки экрана), к концам свет плавно сходит на нет. uOpen раскрывает клинья от нитей до полной ширины,
    // uTwin добавляет второй ряд узких встречных лучей главному призу. Цвет идёт в смешение «экран»: альфа не нужна
    raysVertex: `
        varying vec2 vAt;
        void main() {
            vAt = position.xy * 2.0;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
    raysFragment: `
        uniform vec3 uIn;
        uniform vec3 uOut;
        uniform float uGlow;
        uniform float uTurn;
        uniform float uOpen;
        uniform float uTwin;
        uniform float uPop;
        varying vec2 vAt;
        void main() {
            float r = length(vAt);
            float a = atan(vAt.y, vAt.x);
            float edge = fwidth(r);
            float soft = 3.8197186 * edge / max(r, 0.01);
            float turn = (a + uTurn) * 1.9098593;
            float wedge = abs(fract(turn) - 0.5) * 2.0;
            float reach = mix(0.72, 1.0, mod(floor(turn), 2.0));
            float ray = (1.0 - smoothstep(0.5 * uOpen - soft, 0.5 * uOpen + soft, wedge)) * (1.0 - smoothstep(reach * 0.28, reach, r));
            float turn2 = (a - uTurn * 0.6) * 1.9098593 + 0.5;
            float wedge2 = abs(fract(turn2) - 0.5) * 2.0;
            float ray2 = (1.0 - smoothstep(0.17 * uOpen - soft, 0.17 * uOpen + soft, wedge2)) * (1.0 - smoothstep(0.16, 0.62, r));
            float halo = 1.0 - smoothstep(0.0, 0.5, r);
            float at = 0.1 + 0.8 * uPop;
            float wide = 0.045 * (1.0 - uPop);
            float ring = smoothstep(at - wide - edge, at - wide, r) * (1.0 - smoothstep(at + wide, at + wide + edge, r)) * (1.0 - uPop);
            float light = uGlow * (0.34 * ray + 0.26 * uTwin * ray2 + 0.2 * halo * halo) + min(1.0, uGlow * 1.6) * 0.5 * ring;
            gl_FragColor = vec4(mix(uOut, uIn, 1.0 - smoothstep(0.1, 0.7, r)) * light, 0.0);
            #include <colorspace_fragment>
        }`,
    // Значки лицом к камере: место и размер в aAt, поворот, вытянутость, вид и доля жизни в aLook. Виды: 0 капля, 1 мутная капля,
    // 2 звезда, 3 искра. Форма задана расстоянием до края, поэтому край ровный при любой плотности и размере
    bitsVertex: `
        attribute vec4 aAt;
        attribute vec4 aLook;
        varying vec2 vAt;
        varying vec3 vLook;
        void main() {
            vec4 seen = viewMatrix * vec4(aAt.xyz, 1.0);
            vec2 corner = position.xy * vec2(1.0, aLook.y);
            float c = cos(aLook.x);
            float s = sin(aLook.x);
            seen.xy += vec2(corner.x * c - corner.y * s, corner.x * s + corner.y * c) * aAt.w;
            vAt = corner;
            vLook = aLook.yzw;
            gl_Position = projectionMatrix * seen;
        }`,
    bitsFragment: `
        uniform vec3 uDrop;
        uniform vec3 uDropIn;
        uniform vec3 uDropLow;
        uniform vec3 uMud;
        uniform vec3 uMudIn;
        uniform vec3 uMudLow;
        uniform vec3 uStar;
        uniform vec3 uStarIn;
        uniform vec3 uStarEdge;
        uniform vec3 uSpark;
        varying vec2 vAt;
        varying vec3 vLook;
        // Капля: круглая голова внизу и острый хвост вверху на расстоянии h
        float showDrop(vec2 p, float h) {
            p.x = abs(p.x);
            float b = 0.56 / h;
            float a = sqrt(1.0 - b * b);
            float k = dot(p, vec2(-b, a));
            if (k < 0.0) return length(p) - 0.62;
            if (k > a * h) return length(p - vec2(0.0, h)) - 0.06;
            return dot(p, vec2(a, b)) - 0.62;
        }
        // Четырёхлучевая звезда: лучи по осям до 1, впадины на диагоналях на расстоянии inner
        float showStar(vec2 p, float inner) {
            p = abs(p);
            p = p.y > p.x ? p.yx : p;
            vec2 e = vec2(inner * 0.70710678 - 1.0, inner * 0.70710678);
            vec2 w = p - vec2(1.0, 0.0);
            vec2 off = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
            return length(off) * (e.x * w.y - e.y * w.x > 0.0 ? -1.0 : 1.0);
        }
        void main() {
            float kind = vLook.y;
            float d;
            // Ширина обводки в долях значка, у искры её нет; у капли она не тоньше точки экрана (thin)
            float wide;
            float thin = 0.0;
            float spot = 1.0;
            vec3 rim;
            vec3 body;
            vec3 mark;
            if (kind < 1.5) {
                // Капля как у всплеска воды: белая, с тенью справа снизу и тонкой обводкой, без неё на бликах и на небе капли не видно
                float h = 2.0 * vLook.x - 1.3;
                vec2 p = vAt + vec2(0.0, vLook.x - 0.66);
                d = showDrop(p, h);
                wide = 0.15;
                thin = 1.2;
                spot = -0.14 - showDrop(p - vec2(-0.2, 0.2), h);
                rim = kind < 0.5 ? uDrop : uMud;
                body = kind < 0.5 ? uDropIn : uMudIn;
                mark = kind < 0.5 ? uDropLow : uMudLow;
            } else if (kind < 2.5) {
                d = showStar(vAt / 0.86, 0.38) * 0.86 - 0.09;
                wide = 0.13;
                spot = showStar((vAt - vec2(-0.05, 0.07)) / 0.36, 0.36) * 0.36;
                rim = uStarEdge;
                body = uStar;
                mark = uStarIn;
            } else {
                d = showStar(vAt * vec2(1.45, 1.0) / 0.94, 0.2) * 0.94 - 0.05;
                wide = -1.0;
                rim = uSpark;
                body = uSpark;
                mark = uSpark;
            }
            float aa = max(fwidth(d), 0.0001);
            float core = wide < 0.0 ? -1.0 : d + max(wide, thin * aa);
            float ink = clamp(0.5 - d / aa, 0.0, 1.0);
            vec3 tone = mix(body, mark, clamp(0.5 - spot / aa, 0.0, 1.0));
            gl_FragColor = vec4(mix(tone, rim, clamp(0.5 + core / aa, 0.0, 1.0)), ink);
            #include <colorspace_fragment>
        }`,
};
