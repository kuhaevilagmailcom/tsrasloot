// =============================================
//  «Рыбалка» в 3D, часть FishingRender3D: улов под водой в борьбе: силуэт, его шейдеры и движение, выход спины и плавника из воды,
//  тень на дне у мостков, уход сорвавшегося улова.
//  Зона «борьба» волны шлифовки, см. «Карта файлов» в devtools/FISHING-POLISH.md.
//  Методы этого класса один раз переносятся в прототип FishingRender3D (FishingRender3D.assemble в fishing-scene3d.js) и работают так, будто
//  написаны в нём самом: this это FishingRender3D, имена и поля общие. Устройство целого описано в шапке fishing-scene3d.js.
//
//  ── Силуэт и вода ──
//  Силуэт улова рисуется штатным способом воды, её полем under (шапка fishing-water3d-wake.js): перенос подводной части на поверхность
//  и преломление контура (under.glsl), цвет и плотность по глубине, блики и штрихи самой воды поверх тела (under.marks). Тело рисуется
//  в два шага, глубина и цвет, с renderOrder чуть ниже 6 и ровно 6: в каждой точке экрана остаётся один ближний слой, пена воды
//  ложится поверх. Своё здесь: ступени света, ватерлиния и мокрый блик над водой. Свой шейдер с тем же переносом (bodyVertex)
//  остался запасным для простого пруда, FISHING_3D.body.kit = 'own'.
//
//  ── Где тело стоит ──
//  Ядро даёт место улова на воде (дальность и боковой увод), это механика, и на экране рот улова всегда над этим местом:
//  там же нырнул поплавок, туда приходит леска, туда смотрит камера и там расходятся круги от событий. Глубина только
//  на показ (FISHING_3D.body.sink): тело стоит на луче взгляда сквозь своё место на воде, чем глубже, тем дальше от глаз
//  и во столько же раз крупнее, так что всплытие на рывке меняет его вид, а не место и размер на экране.
//
//  ── Что делает глубину ──
//  1) блики и штрихи воды идут поверх тела, а не гаснут под ним, круги от лески тоже расходятся над ним; 2) чем глубже
//  точка тела, тем она прозрачнее и синее, а вдали, где вода больше отражает, ещё и бледнее; 3) рябь гнёт контур; 4) тело
//  повёрнуто спиной к зрителю, как видно сверху сквозь воду; 5) у мостков, где видно дно, тело плотное, как камни на дне,
//  и под ним лежит его тень, сдвинутая от солнца; 6) где тело режет поверхность, идёт пенная ватерлиния, а всё, что выше,
//  плотное и с мокрым бликом.
//
//  ── Интрига ──
//  Тело не должно выдавать улов: одна рыба на все классы и ком у хлама, от класса зависят только размер и сила движений. Рисунка
//  на теле нет и быть не должно: сетка света ряби, пробованная на спине, читалась полосами окуня и была убрана.
// =============================================
class FishingRender3DFight {
    /**
     * Силуэт улова в борьбе: объёмное тело под водой вместо плоской тени. Улов оно не выдаёт: рыба одна на все классы,
     * меняется только размер и поведение; у хлама вместо рыбы бесформенный ком. Модель: silhouette.glb, узлы fish и lump, начало
     * координат в передней точке, тело тянется в −X. Пока файл в пути или если его нет, стоят тела из простых форм.
     */
    _buildBody() {
        const { T } = this;
        const tones = FISHING_3D.tones;
        const look = FISHING_3D.body;
        const tone = hex => ({ value: new T.Color(hex) });
        const glsl = FISHING_3D_GLSL;
        // Штатный способ воды: её кусок шейдера и часы волн, тело ложится под её круги и пену. Свой способ: в один шаг, без записи
        // глубины и поверх пены, без света воды на теле и без ватерлинии: он для простого пруда, у которого under нет
        const under = look.kit === 'water' && typeof this.water.under?.glsl === 'string' ? this.water.under : null;
        const marks = under && typeof under.marks === 'string' ? under.marks : '';
        const shaders = {
            uniforms: {
                uBend: { value: new T.Vector3(0, 0, 1) }, uCurl: { value: 0 }, uSurface: { value: 0 }, uClock: { value: 0 }, uWobble: { value: look.wobble },
                uFade: { value: 1 }, uLine: { value: 0.015 }, uPx: { value: 1 },
                uSun: this.shared.uSun, uBack: tone(tones.bodyBack), uSide: tone(tones.bodySide), uBelly: tone(tones.bodyBelly), uMurk: tone(tones.bodyMurk),
                uFoam: tone(tones.bodyFoam),
                uSee: { value: new T.Vector2(under ? look.dim : look.see, look.murk) },
                ...(under ? under.uniforms : {}),
            },
            defines: marks ? { FISHING_MARKS: 1 } : {},
            vertexShader: under ? under.glsl + glsl.bodyVertexKit : glsl.bodyVertex,
            fragmentShader: under ? under.glsl + marks + glsl.bodyFragmentKit : glsl.bodyFragment,
            transparent: true,
        };
        // Штатный способ рисует тело в два шага одной программой: сначала только глубина, затем цвет там, где глубина совпала. Так в каждой точке
        // экрана остаётся один ближний слой тела: плавник поверх бока не делает его плотнее пятном. Рисуются только грани, обращённые
        // к глазу (тело замкнутое): две стороны тонкого плавника иначе спорят за одну глубину, и его край идёт пилой. Цена: два
        // вызова отрисовки на тело вместо одного (552 треугольника каждый), третий это тень на дне, и он есть только у мостков
        const first = under ? this._keep(new T.ShaderMaterial({ ...shaders, colorWrite: false, side: T.FrontSide })) : null;
        const material = this._keep(new T.ShaderMaterial(under ? { ...shaders, depthWrite: false, depthFunc: T.EqualDepth, side: T.FrontSide } : { ...shaders, depthWrite: false, side: T.FrontSide }));
        const order = under ? Math.min(6, under.renderOrder ?? 6) : 7.5;
        const ball = () => new T.SphereGeometry(1, 18, 10);
        const shapes = {
            fish: FishingRender3D.shape(T)
                .add(ball(), { at: [-0.44, 0, 0], scale: [0.44, 0.11, 0.07] })
                .add(ball(), { at: [-0.93, 0, 0], scale: [0.09, 0.15, 0.01] })
                .add(ball(), { at: [-0.4, 0.14, 0], scale: [0.15, 0.1, 0.012] })
                .build(),
            lump: FishingRender3D.shape(T)
                .add(ball(), { at: [-0.2, 0, 0], scale: [0.2, 0.13, 0.17] })
                .add(ball(), { at: [-0.34, 0.05, 0.08], scale: [0.12, 0.09, 0.1] })
                .add(ball(), { at: [-0.1, -0.04, -0.09], scale: [0.1, 0.08, 0.09] })
                .build(),
        };
        // group: всё, что относится к телу (по ней ядро прогревает шейдеры), стоит в начале координат; rig: само тело, его место, поворот и размер
        const group = new T.Group();
        const rig = new T.Group();
        group.add(rig);
        // Тень тела на дне: то же тело с тем же изгибом, положенное вдоль света на дно. Свет под водой идёт круче, чем в воздухе (преломление),
        // так же лежат тени камней и столбов у воды. Рисуется до воды и смешивается по наименьшему: на холсте остаётся то, что темнее,
        // дно или краска дна в тени (её даёт вода, under.shade). Свет ряби внутри тени от этого гаснет, как в тени столба, а слои тела друг на
        // друге (плавник над боком) не делают её темнее пятнами. Видна только там, где вода прозрачна и дно нарисовано: у мостков на полном качестве
        const flat = Math.hypot(this.sun.x, this.sun.z) || 1;
        const sine = Math.min(0.99, flat / Math.hypot(flat, this.sun.y)) / 1.33;
        const cast = this._keep(new T.ShaderMaterial({
            uniforms: {
                uBend: shaders.uniforms.uBend, uCurl: shaders.uniforms.uCurl, uBed: { value: new T.Vector4(0, 1, 0, 0) },
                uRay: { value: new T.Vector3(-this.sun.x / flat * sine, -Math.sqrt(1 - sine * sine), -this.sun.z / flat * sine) },
                uShade: { value: new T.Vector3(1, 1, 1) },
            },
            vertexShader: glsl.shadeVertex,
            fragmentShader: glsl.shadeFragment,
            blending: T.CustomBlending,
            blendEquation: T.MinEquation,
            blendSrc: T.OneFactor,
            blendDst: T.OneFactor,
            depthWrite: false,
            side: T.DoubleSide,
        }));
        const twin = (geometry, stuff, at) => {
            const item = new T.Mesh(geometry, stuff);
            item.frustumCulled = false;
            item.renderOrder = at;
            rig.add(item);
            return item;
        };
        // У рыбы и у кома по три сетки на одной геометрии: тело (глубина и цвет) и его тень на дне
        const mesh = (geometry) => {
            const item = twin(geometry, material, order);
            item.name = 'fishing-body';
            item.depth = first ? twin(geometry, first, order - 0.01) : null;
            item.shade = twin(geometry, cast, 2);
            return item;
        };
        this.body = {
            group, rig, cast: cast.uniforms, tone: [1, 1, 1], material, fish: mesh(shapes.fish), lump: mesh(shapes.lump), model: false, kit: under ? 'water' : 'own',
            // size длина тела в мире, метры, span длина, какой оно видно (разница от глубины, см. _stepFish); rise насколько оно
            // поднято к поверхности, out насколько спина вышла из воды, fade насколько тело проступило, все три от 0 до 1;
            // lumpy: сейчас показан ком, а не рыба
            size: 0.7, span: 0.7, rise: 0, out: 0, fade: 1, lumpy: false,
            // Поворот: скорость рысканья, изгиб тела вслед за ней, удар хвостом ждёт выхода к поверхности
            spin: 0, curl: 0, struck: false, slap: false,
            // Наклон носа и высота тела в прошлом кадре: по ней считается скорость подъёма
            pitch: 0, level: 0,
            // Боковой увод в прошлом кадре и его скорость: куда тело ведёт вбок, туда оно и смотрит
            side: 0, drift: 0, lean: 1,
            // «Меньше движения»: в каком состоянии борьба была в прошлом кадре, см. _stillMarks
            stage: null,
            // Уход сорвавшегося: { time, life, ... } или null, см. _fleeStart
            flee: null,
            at: new T.Vector3(), mid: new T.Vector3(), way: new T.Vector3(), spot: new T.Vector3(),
        };
        group.visible = false;
        this.scene.add(group);

        const path = `${FISHING_3D.models}silhouette.glb`;
        new T.GLTFLoader().loadAsync(typeof versioned === 'function' ? versioned(path) : path).then((gltf) => {
            if (this.dead || !this.renderer) return;
            gltf.scene.updateMatrixWorld(true);
            for (const name of ['fish', 'lump']) {
                const builder = FishingRender3D.shape(T);
                let parts = 0;
                gltf.scene.getObjectByName(name)?.traverse((node) => {
                    if (!node.isMesh || !node.geometry?.attributes.position) return;
                    builder.add(node.geometry, { matrix: node.matrixWorld, keep: true });
                    parts += 1;
                });
                if (!parts) continue;
                const item = this.body[name];
                item.geometry.dispose();
                item.geometry = builder.build();
                item.shade.geometry = item.geometry;
                if (item.depth) item.depth.geometry = item.geometry;
            }
            gltf.scene.traverse((node) => {
                node.geometry?.dispose();
            });
            this.body.model = true;
            this.host?.redraw();
        }).catch(() => {
            // Файла нет или он не разобрался: остаются тела из простых форм
        });
    }

    /**
     * Где улов и как идёт его тело под водой. Место и глубину даёт ядро; на броске и у берега тело поднимается к поверхности,
     * плавник и спина выходят из воды, и бурун со следом идут уже от тела, а не от места, где леска входит в воду.
     * Всё, что здесь сверх места, только картинка: сжатая глубина, размер вдали, разворот, изгиб и крен тела.
     */
    _stepFish(frame, dt) {
        const { fish, body } = this;
        const { clamp, ease, mix } = FishingRender3D;
        const look = FISHING_3D.body;
        const still = Boolean(frame.still);
        const { phase } = frame;
        const hooked = Boolean(frame.fish) && (phase === 'hooked' || phase === 'fighting' || phase === 'landed');
        if (still) this._stillMarks(frame, hooked);
        else body.stage = null;
        if (!hooked) {
            // Сорвалось: тело уходит в глубину само и доигрывает уход уже на показе плашки «Сорвалось», где улова в кадре ядра нет
            const lost = !still && (phase === 'lost' || (phase === 'shown' && Boolean(frame.reveal) && frame.reveal.result !== 'landed'));
            if (lost && !body.flee && fish.seen && frame.fish) this._fleeStart(frame);
            if (!lost) body.flee = null;
            else if (body.flee && this._fleeStep(dt)) return;
            body.group.visible = false;
            body.rise = 0;
            body.out = 0;
            body.spin = 0;
            body.curl = 0;
            body.pitch = 0;
            body.slap = false;
            fish.seen = false;
            return;
        }
        body.flee = null;
        const state = frame.fish;
        const fresh = !fish.seen || !dt;
        fish.dist = state.dist;
        fish.side = state.side ?? 0;
        this._world(fish.dist, fish.side, fish.at);
        fish.at.z = Math.min(fish.at.z, this.shore);

        // Класс улова задаёт только размер тела и то, рыба это или ком. До ответа сервера класса нет: стоит средняя рыба
        const junk = state.grade === 'junk' || state.mode === 'dead';
        const fleeing = state.mode === 'run' || (state.mode === 'jerk' && state.pulse);
        const activity = state.activity ?? 0;
        const away = ease(state.away ?? 0);
        const hand = (state.veer ?? 1) >= 0 ? 1 : -1;
        const far = clamp((-fish.at.z - 2.5) / 6);
        const span = (junk ? look.lump : mix(look.least, look.most, state.power ?? 0.45)) * (1 + look.far * far);
        body.span = fresh ? span : body.span + (span - body.span) * Math.min(1, dt * 6);
        // К поверхности: на броске, у берега и когда улов довели. Ком хлама поднимается только у берега и из воды не выходит
        const close = clamp((0.22 - fish.dist) / 0.16);
        const lift = phase === 'landed' ? 1 : junk ? close : Math.max(fleeing ? 1 : 0, close);
        body.rise = fresh ? lift : body.rise + (lift - body.rise) * Math.min(1, dt * (lift > body.rise ? 5 : 1.8));
        // На подсечке тело проступает из глубины, а не возникает разом; класс пришёл и вместо рыбы ком: он проступает заново
        if (!fish.seen) body.fade = phase === 'hooked' && !still ? 0 : 1;
        else if (junk !== body.lumpy && !still) body.fade = Math.min(body.fade, 0.15);
        body.lumpy = junk;
        body.fade = still ? 1 : body.fade + ((phase === 'hooked' ? 0.8 : 1) - body.fade) * Math.min(1, dt * 4);

        // Куда смотрит тело. Леска держит его за рот и тянет к удилищу, а оно упирается боком: идёт галсами, носом в ту сторону,
        // куда его сейчас ведёт вбок (side ядра), и в крайней точке разворачивается на другой галс. На броске разворачивается не строго
        // от берега, а боком в сторону броска. И там, и там дело в одном: с высоты глаз рыба, идущая прямо на зрителя или от него,
        // сжимается в щепку, а бок показывает длину. Поворот идёт на пружине: голова уходит первой, тело гнётся за ней и хвост
        // доворачивает с перелётом, это и даёт вес
        const home = Math.atan2(-(this.rod.grip.z - fish.at.z), this.rod.grip.x - fish.at.x);
        const beat = phase === 'fighting' ? state.wiggle ?? 0 : this.time * 5;
        const drift = fresh ? 0 : (fish.side - body.side) / dt;
        body.side = fish.side;
        body.drift = fresh ? 0 : body.drift + (drift - body.drift) * Math.min(1, dt * 5);
        // Галс меняется, только когда тело уверенно пошло в другую сторону: носом на зрителя оно бывает лишь миг разворота. На подсечке
        // и при «меньше движения», где вбок его не ведёт, оно стоит на своём первом галсе, боком к зрителю
        if (!fish.seen) body.lean = Math.random() < 0.5 ? -1 : 1;
        else if (Math.abs(body.drift) > 0.05) body.lean = Math.sign(body.drift);
        const swing = junk ? 0 : (1 - away) * ((0.7 + 0.1 * close) * body.lean + (still ? 0 : 0.12 * Math.sin(beat * 0.35)));
        const goal = home + 0.62 * Math.PI * away * hand + swing;
        if (fresh) {
            fish.turn = goal;
            body.spin = 0;
        } else {
            let gap = goal - fish.turn;
            gap -= 2 * Math.PI * Math.round(gap / (2 * Math.PI));
            const stiff = junk ? 18 : 64, damp = junk ? 8.5 : 12.5;
            for (let left = dt; left > 0; left -= 1 / 120) {
                const step = Math.min(left, 1 / 120);
                body.spin += (stiff * gap - damp * body.spin) * step;
                fish.turn += body.spin * step;
                gap -= body.spin * step;
            }
        }
        const curl = still || junk ? 0 : clamp(-body.spin * 0.1, -0.42, 0.42);
        body.curl = fresh ? curl : body.curl + (curl - body.curl) * Math.min(1, dt * 14);
        fish.seen = true;

        const swell = this._swell(fish.at);
        const top = swell - (junk ? look.lumpBack : look.back) * body.span;
        const sunk = -(look.sink[0] + look.sink[1] * -fish.at.y);
        const level = Math.min(top, mix(Math.min(sunk, top), top, ease(body.rise)));
        // Глубокое с высоты глаз видно ближе, чем оно есть: тело, опущенное отвесно под своё место, на экране стояло бы ниже точки,
        // где нырнул поплавок, а всплывая на рывке и опускаясь обратно, ездило бы по экрану вверх и вниз. Поэтому оно ставится на луч
        // взгляда сквозь своё место на воде: чем глубже, тем дальше и во столько же раз крупнее. На экране рот улова всегда над своим
        // местом (туда же приходит леска и смотрит камера), размер от глубины не зависит, а глубину показывает вода: цвет, плотность, рябь
        const eye = this.camera.position;
        const reach = (eye.y - level) / Math.max(0.5, eye.y);
        fish.at.set(eye.x + (fish.at.x - eye.x) * reach, level, eye.z + (fish.at.z - eye.z) * reach);
        body.size = body.span * reach;
        // Нос вверх, пока тело всплывает, и чуть вниз, пока уходит обратно: наклон идёт за скоростью подъёма, а не за его целью. Цель
        // меняется скачком (удар серии начался, кончился), и тело от неё дёргалось бы хвостом из воды
        const climb = fresh ? 0 : (fish.at.y - body.level) / dt;
        body.level = fish.at.y;
        const pitch = still || junk ? 0 : clamp(0.3 * climb, -0.07, 0.35);
        body.pitch = fresh ? 0 : body.pitch + (pitch - body.pitch) * Math.min(1, dt * 9);

        // Крен. В глубине тело повёрнуто спиной к зрителю: так рыбу и видно сверху сквозь воду, а изгиб и взмахи хвоста идут на экране
        // вверх и вниз, а не прячутся в глубину кадра. У поверхности оно выпрямляется, и плавник встаёт над водой. В повороте тело
        // ложится внутрь дуги
        const way = body.way.set(Math.cos(fish.turn), 0, -Math.sin(fish.turn));
        const flank = (Math.sin(fish.turn) * (eye.x - fish.at.x) + Math.cos(fish.turn) * (eye.z - fish.at.z)) / Math.max(0.5, Math.hypot(eye.x - fish.at.x, eye.z - fish.at.z));
        const tilt = (look.tilt?.[0] ?? 0.5) + ((look.tilt?.[1] ?? 0.3) - (look.tilt?.[0] ?? 0.5)) * ease(body.rise);
        const roll = junk ? 0 : tilt * flank - clamp(body.spin * 0.035, -0.25, 0.25);
        const uniforms = body.material.uniforms;
        body.group.visible = true;
        this._bodyKind(junk);
        body.rig.position.copy(fish.at);
        body.rig.rotation.set(roll, fish.turn, body.pitch, 'YXZ');
        body.rig.scale.setScalar(body.size);
        uniforms.uSurface.value = swell;
        uniforms.uClock.value = this.time;
        uniforms.uWobble.value = still || frame.lite ? 0 : look.wobble;
        // Хвост бьёт тем шире, чем сильнее улов тянет сейчас и чем туже леска
        uniforms.uBend.value.set(still || junk ? 0 : 0.03 + 0.04 * (frame.tension ?? 0) + 0.1 * activity, beat, 1);
        uniforms.uCurl.value = body.curl;
        uniforms.uFade.value = body.fade;
        uniforms.uLine.value = 0.01 * body.size;
        uniforms.uPx.value = this.ratio;

        // След на воде. Спина над водой: след от самого тела, от места, где спина режет воду. Тело в глубине: редкие круги там, где
        // леска режет воду, пока её выбирают. Удар хвостом: один на бросок и на каждый удар серии, когда тело уже у поверхности
        const above = junk ? 0 : clamp((fish.at.y + 0.12 * body.size - swell) / (0.07 * body.size));
        const strike = !junk && (state.mode === 'run' || Boolean(state.pulse));
        if (strike && !body.struck) body.slap = true;
        if (!strike) body.slap = false;
        body.struck = strike;
        if (phase === 'fighting' && dt && !still) {
            const spot = body.spot;
            if (body.slap && body.rise > 0.3) {
                body.slap = false;
                spot.copy(fish.at).addScaledVector(way, -0.9 * body.size).y = 0;
                // Бросок: удар в полную силу, с кругом. Удары серии идут чаще и легче, иначе круги от них ложатся один на другой.
                // У простого пруда удара хвостом нет: там на его месте обычный всплеск
                const hard = state.mode === 'run' ? 1 : 0.6;
                if (this.water.under) this.water.wake(spot, way.multiplyScalar(body.size), 1.5, hard);
                else this.water.splash(spot, 0.35 + 0.35 * hard);
            } else if (above > 0) {
                spot.copy(fish.at).addScaledVector(way, -0.3 * body.size).y = 0;
                this.water.wake(spot, way.multiplyScalar(body.size), Math.min(1, (frame.held ? 0.3 : 0.12) + 0.6 * activity), above);
            } else if (frame.held && !fleeing && state.mode !== 'warn') {
                // На знаке перед рывком и в первый миг рывка своих кругов нет: на воде остаётся один знак, а за ним удар хвостом
                this.water.wake(this.entry, way.multiplyScalar(body.size), 0.3, 0);
            }
        }
        body.out = above;
        this._bodyShade(fish.at, fish.turn, junk, body.fade);
    }

    /**
     * «Меньше движения»: часы пятен у воды стоят, и круг, поставленный на воду, сам не гаснет. Знак перед рывком (круг от события
     * игры) остаётся на воде, пока рывок идёт, и стирается, когда он кончился; к мигу, когда улов довели или упустили, вода чистая,
     * и улов с подписью на показе стоят не на старых кругах. Стирается всё разом, только на смене состояния, не каждый кадр.
     */
    _stillMarks(frame, hooked) {
        const { body } = this;
        const mode = frame.fish?.mode;
        const stage = !hooked ? 'off' : frame.phase !== 'fighting' ? frame.phase : mode === 'warn' || mode === 'run' || mode === 'jerk' ? 'strike' : 'calm';
        const before = body.stage;
        if (stage === before) return;
        body.stage = stage;
        const wipe = (stage === 'calm' && before === 'strike') || (stage === 'landed' && before) || (stage === 'off' && before && before !== 'landed');
        if (wipe && this.water.under) this.water.wake(this.entry, null, -1);
    }

    /** Что показано: рыба или ком. У каждого две сетки, глубина и цвет. */
    _bodyKind(junk) {
        const { fish, lump } = this.body;
        fish.visible = !junk;
        lump.visible = junk;
        if (fish.depth) fish.depth.visible = !junk;
        if (lump.depth) lump.depth.visible = junk;
    }

    /**
     * Тень тела на дне: нужна ли она в этом кадре, и плоскость дна под ней. Сдвиг тени от тела показывает, что оно в толще,
     * а не на дне и не на поверхности. Где дно сквозь воду уже не видно (та же мера, что у шейдера воды), тени нет и она не рисуется.
     */
    _bodyShade(at, turn, junk, fade) {
        const { body } = this;
        const { clamp } = FishingRender3D;
        const cast = body.cast;
        const ground = this.water.under?.ground;
        const shade = this.water.under?.shade;
        let ink = 0;
        if (typeof ground === 'function' && typeof shade === 'function' && this.water.quality === 'full' && fade > 0.02) {
            const ray = cast.uRay.value;
            const mid = (junk ? 0.2 : 0.46) * body.size;
            const cx = at.x - Math.cos(turn) * mid, cz = at.z + Math.sin(turn) * mid;
            // Куда на дно падает тень середины тела: дно идёт под уклон, поэтому в два шага
            let sx = cx, sz = cz, bed = ground(cx, cz);
            for (let i = 0; i < 2; i++) {
                const fall = Math.max(0, at.y - bed) / -ray.y;
                sx = cx + ray.x * fall;
                sz = cz + ray.z * fall;
                bed = ground(sx, sz);
            }
            const eye = this.camera.position;
            const far = Math.hypot(eye.x - sx, eye.z - sz);
            const near = clamp((4.5 - far) / 1.9);
            const seen = Math.exp(bed / Math.max(0.12, eye.y / Math.hypot(far, eye.y)) * 0.6) * near * near * (3 - 2 * near);
            if (bed < -0.05) ink = clamp(seen * 2.4) * clamp((at.y - bed) / 0.1) * fade;
            if (ink >= 0.04) {
                const gx = (ground(sx + 0.25, sz) - ground(sx - 0.25, sz)) / 0.5, gz = (ground(sx, sz + 0.25) - ground(sx, sz - 0.25)) / 0.5;
                const unit = 1 / Math.hypot(gx, 1, gz);
                cast.uBed.value.set(-gx * unit, unit, -gz * unit, (gx * sx + gz * sz - bed) * unit);
                // Слабая тень светлее: краска уходит к белому, и наименьшее всё чаще остаётся за дном
                const tone = shade(sx, sz, body.tone);
                cast.uShade.value.set(1 + (tone[0] - 1) * ink, 1 + (tone[1] - 1) * ink, 1 + (tone[2] - 1) * ink);
            }
        }
        body.fish.shade.visible = ink >= 0.04 && body.fish.visible;
        body.lump.shade.visible = ink >= 0.04 && body.lump.visible;
    }

    /**
     * Улов сорвался: с этого кадра тело идёт само. Оно разворачивается от берега и на развороте всплывает к самой поверхности:
     * спина и хвост на миг показываются из воды, и упущенное видно плотнее, чем всю борьбу. Затем шлёпает хвостом и уходит вглубь
     * и вдаль, оставляя на воде круг от удара и расходящийся след. Ком хлама просто тонет. На это уходит полторы секунды: дольше
     * фазы lost у ядра, поэтому уход не привязан к ней и доигрывается на показе плашки «Сорвалось».
     */
    _fleeStart(frame) {
        const { fish, body } = this;
        const state = frame.fish;
        const eye = this.camera.position;
        // Уходит не прямо от зрителя (со спины тело сжимается в комок), а наискосок, боком к нему. На экране в сторону от удилища,
        // чтобы оно не закрывало уход, а у самого края кадра к его середине. hand: 1 влево на экране, -1 вправо
        const seenAt = body.spot.copy(fish.at).project(this.camera).x;
        const tipAt = body.spot.copy(this.rod.tip).project(this.camera).x;
        const hand = Math.abs(seenAt) > 0.6 ? Math.sign(seenAt) : seenAt < tipAt ? 1 : -1;
        const away = Math.atan2(-(fish.at.z - eye.z), fish.at.x - eye.x);
        // Дальше ведётся не рот, а середина тела: леска его больше не держит, и разворачивается оно вокруг себя, а не вокруг крючка.
        // В body.at лежит место на воде, где середину тела видит глаз: уходит оно, а само тело ставится под него на луч взгляда, как
        // в борьбе, см. _stepFish
        const mid = body.lumpy ? 0 : 0.45 * body.size;
        const seen = eye.y / Math.max(0.5, eye.y - fish.at.y);
        body.at.set(eye.x + (fish.at.x - Math.cos(fish.turn) * mid - eye.x) * seen, 0, eye.z + (fish.at.z + Math.sin(fish.turn) * mid - eye.z) * seen);
        // lift: на сколько телу всплыть, чтобы спина встала вровень с водой, а плавник и перо хвоста вышли из неё; high: как высоко
        // хвост поднимался над водой, slapped: удар хвостом уже был
        body.flee = {
            time: 0, life: body.lumpy ? 1.1 : 1.6, junk: body.lumpy, goal: away + 0.6 * hand, depth: fish.at.y, beat: state.wiggle ?? 0,
            lift: body.lumpy ? 0 : Math.max(0, -0.12 * body.size - fish.at.y), high: 0, slapped: false, fade: body.fade, pitch: body.pitch,
        };
        body.slap = false;
        body.struck = false;
    }

    /** Кадр ухода сорвавшегося. Ответ false: тело скрылось. */
    _fleeStep(dt) {
        const { fish, body } = this;
        const { clamp, ease } = FishingRender3D;
        const flee = body.flee;
        flee.time += dt;
        const share = clamp(flee.time / flee.life);
        if (share >= 1) return false;
        this.moving = true;
        const size = body.size;
        const at = body.at;
        if (!flee.junk) {
            // Разворот прочь на той же пружине, только резче: тело складывается дугой и распрямляется уже на ходу
            let gap = flee.goal - fish.turn;
            gap -= 2 * Math.PI * Math.round(gap / (2 * Math.PI));
            for (let left = dt; left > 0; left -= 1 / 120) {
                const step = Math.min(left, 1 / 120);
                body.spin += (90 * gap - 13 * body.spin) * step;
                fish.turn += body.spin * step;
                gap -= body.spin * step;
            }
            const curl = clamp(-body.spin * 0.1, -0.5, 0.5);
            body.curl += (curl - body.curl) * Math.min(1, dt * 14);
            // Ход сразу от берега, а не по носу: иначе тело, пока разворачивается, заходит петлёй к мосткам и уходит из кадра вниз
            const speed = 2.9 * ease(clamp((flee.time - 0.05) / 0.4)) * Math.sqrt(size);
            at.x += Math.cos(flee.goal) * speed * dt;
            at.z -= Math.sin(flee.goal) * speed * dt;
            flee.beat += dt * 27;
        }
        // Сначала вверх: тело из глубины за треть секунды подходит к поверхности (на экране остаётся на месте, только проступает
        // и темнеет). Потом вглубь: синеет, бледнеет и мельчает (стоит на луче взгляда сквозь своё место на воде: чем глубже, тем дальше
        // от глаз, а размер здесь уже не подгоняется). Вглубь сначала медленно, чтобы разворот и удар хвостом были видны полной краской,
        // к концу быстрее. На мелком месте тело идёт над самым дном, а не сквозь него
        const eye = this.camera.position;
        const mid = body.mid;
        const ground = this.water.under?.ground;
        const up = clamp(flee.time / 0.3);
        const down = clamp((flee.time - (flee.junk ? 0 : 0.25)) / (flee.life - (flee.junk ? 0 : 0.25)));
        let level = flee.depth + flee.lift * up * up * (3 - 2 * up) - ((flee.junk ? 0.7 : 1.1) + flee.lift) * down * down * (3 - 2 * down);
        for (let pass = 0; pass < 2; pass++) {
            const reach = (eye.y - level) / Math.max(0.5, eye.y);
            mid.set(eye.x + (at.x - eye.x) * reach, level, eye.z + (at.z - eye.z) * reach);
            const floor = typeof ground === 'function' ? Math.min(flee.depth, ground(mid.x, mid.z) + 0.16 * size) : level;
            if (level >= floor) break;
            level = floor;
        }
        // Тело ныряет носом вниз: хвост встаёт над водой и шлёпает по ней, уходя под воду
        const nose = flee.junk ? 0 : flee.pitch * (1 - clamp(flee.time / 0.25)) - 0.32 * Math.sin(Math.PI * clamp(flee.time / 0.75));
        const late = clamp((share - 0.5) / 0.5);
        const fade = flee.fade * (1 - late * late * (3 - 2 * late));
        const way = body.way.set(Math.cos(fish.turn), 0, -Math.sin(fish.turn));
        const flank = (Math.sin(fish.turn) * (eye.x - mid.x) + Math.cos(fish.turn) * (eye.z - mid.z)) / Math.max(0.5, Math.hypot(eye.x - mid.x, eye.z - mid.z));
        const roll = flee.junk ? 0 : 0.5 * flank - clamp(body.spin * 0.035, -0.25, 0.25);
        // Верх хвостового пера над водой. Хвост стоит в длине тела от рта, перо на 0,16 длины выше оси тела; изгиб вбок при крене
        // поднимает хвост или топит его (те же повороты, что у rig ниже)
        const fin = flee.junk ? -1 : level + size * ((0.45 - Math.cos(roll)) * Math.sin(nose) + 0.16 * Math.cos(nose) * Math.cos(roll) - body.curl * Math.sin(roll));
        const uniforms = body.material.uniforms;
        body.group.visible = true;
        // Рот стоит впереди середины и ниже её, пока нос опущен: тело качается вокруг своей середины, голова уходит под воду, хвост встаёт
        body.rig.position.copy(mid).addScaledVector(way, flee.junk ? 0 : 0.45 * size * Math.cos(nose));
        body.rig.position.y += flee.junk ? 0 : 0.45 * size * Math.sin(nose);
        body.rig.rotation.set(roll, fish.turn, nose, 'YXZ');
        body.rig.scale.setScalar(size);
        uniforms.uClock.value = this.time;
        uniforms.uBend.value.set(flee.junk ? 0 : 0.15, flee.beat, 1);
        uniforms.uCurl.value = flee.junk ? 0 : body.curl;
        uniforms.uFade.value = fade;
        uniforms.uPx.value = this.ratio;
        const spot = body.spot;
        if (fin > 0.02 && !flee.slapped) {
            flee.high = Math.max(flee.high, fin);
        } else if (!flee.slapped && !flee.junk && flee.time > (flee.high > 0 ? 0.3 : 0.5)) {
            // Напоследок хвостом по воде, один раз: когда хвост после разворота ушёл под воду, а если он так и не показался, то в миг,
            // когда тело пошло вглубь. Брызги летят к берегу, тем выше, чем выше хвост поднимался
            flee.slapped = true;
            spot.copy(mid).addScaledVector(way, -0.55 * size).y = 0;
            this.water.wake(spot, way.multiplyScalar(size), 1.5, clamp(0.75 + 1.2 * flee.high / size, 0.75, 1));
        } else if (dt && !flee.junk) {
            // След на воде над уходящим телом, там, где его видит глаз: клин показывает, куда оно ушло, и слабеет вместе с глубиной
            this.water.wake(at, way.multiplyScalar(size), 0.6 * (1 - share), 0.03 + 0.1 * (1 - share));
        }
        body.out = 0;
        body.rise = 0;
        this._bodyShade(body.rig.position, fish.turn, flee.junk, fade);
        return true;
    }
}

// Шейдеры этой части: при сборке ложатся в FISHING_3D_GLSL под своими именами
FishingRender3DFight.glsl = {
    // Силуэт улова в борьбе: настоящее тело под водой. Вода на глубине мест заброса непрозрачна и пишет глубину, поэтому каждая
    // точка ниже поверхности переносится вдоль луча взгляда на плоскость чуть выше воды: на экране она остаётся на своём месте,
    // проверку глубины против воды проходит, а удилище и столбы перед ней её закрывают как обычно. Насколько точка видна, считается
    // по её настоящей глубине: у поверхности тело плотное, глубже уходит в цвет воды. Всё, что выше поверхности (плавник, спина),
    // рисуется на своём месте плотно и с мокрым бликом. uBend как у улова, uCurl: изгиб дугой вслед за поворотом, в длинах тела
    // у хвоста; uSee: видимость у поверхности и плотность воды на метр
    bodyVertex: `
        uniform vec3 uBend;
        uniform float uCurl;
        uniform float uSurface;
        uniform float uClock;
        uniform float uWobble;
        varying float vDeep;
        varying vec3 vNormal;
        varying vec3 vWorld;
        void main() {
            vec3 p = position;
            float w = clamp(-p.x * uBend.z, 0.0, 1.0);
            p.z += w * w * (uBend.x * sin(uBend.y - w * 3.6) + uCurl);
            vec4 world = modelMatrix * vec4(p, 1.0);
            vNormal = normalize(mat3(modelMatrix) * normal);
            vWorld = world.xyz;
            vDeep = uSurface - world.y;
            if (vDeep > 0.0) {
                float sway = min(vDeep, 1.0) * uWobble;
                world.x += sway * sin(uClock * 2.3 + world.z * 7.0 + world.x * 3.0);
                world.z += sway * cos(uClock * 1.9 + world.x * 6.0);
                float share = (cameraPosition.y - uSurface - 0.03) / max(cameraPosition.y - world.y, 0.001);
                world.xyz = cameraPosition + (world.xyz - cameraPosition) * share;
            }
            gl_Position = projectionMatrix * viewMatrix * world;
        }`,
    bodyFragment: `
        uniform vec3 uSun;
        uniform vec3 uBack;
        uniform vec3 uSide;
        uniform vec3 uBelly;
        uniform vec3 uMurk;
        uniform vec2 uSee;
        uniform float uFade;
        varying float vDeep;
        varying vec3 vNormal;
        varying vec3 vWorld;
        float fishingStep(float value) {
            return smoothstep(-0.5, 0.5, value / max(fwidth(value), 0.0001));
        }
        void main() {
            vec3 n = normalize(vNormal);
            vec3 tone = mix(uBelly, uSide, fishingStep(n.y + 0.3));
            tone = mix(tone, uBack, fishingStep(dot(n, uSun) - 0.5));
            vec3 v = normalize(cameraPosition - vWorld);
            float glint = fishingStep(dot(n, normalize(uSun + v)) - 0.992);
            // Под водой тело уходит в цвет воды тем сильнее, чем глубже точка; рисунка по нему нет, он читался бы полосами самой рыбы
            float see = uFade * uSee.x * exp(-max(vDeep, 0.0) * uSee.y);
            vec4 wet = vec4(mix(uMurk, tone, clamp(see * 1.6, 0.0, 1.0)), see);
            vec4 dry = vec4(mix(tone, vec3(1.0), glint * 0.7), uFade);
            gl_FragColor = mix(wet, dry, step(vDeep, 0.0));
            #include <colorspace_fragment>
        }`,
    // То же тело штатным способом воды (water.under, см. «Тело под водой» в шапке fishing-water3d-wake.js): перенос на поверхность
    // с преломлением контура, цвет и доля видимости по глубине, блики и штрихи воды поверх тела: всё её функции, перед этими
    // строками ставится under.glsl, во фрагментном ещё и under.marks. Выбор: FISHING_3D.body.kit
    bodyVertexKit: `
        uniform vec3 uBend;
        uniform float uCurl;
        varying float vDeep;
        varying vec3 vNormal;
        varying vec3 vWorld;
        varying vec2 vTop;
        void main() {
            vec3 p = position;
            float w = clamp(-p.x * uBend.z, 0.0, 1.0);
            p.z += w * w * (uBend.x * sin(uBend.y - w * 3.6) + uCurl);
            vec4 world = modelMatrix * vec4(p, 1.0);
            vNormal = normalize(mat3(modelMatrix) * normal);
            vWorld = world.xyz;
            float depth;
            vec3 at = fishingWaterLift(world.xyz, cameraPosition, depth);
            // Под водой ближнее к глазу лежит поверх дальнего: слой по расстоянию от глаз, считая от рта тела, в его длинах
            if (depth > 0.0) {
                float nearer = distance(world.xyz, cameraPosition) - distance(modelMatrix[3].xyz, cameraPosition);
                at = fishingWaterLayer(at, cameraPosition, 0.5 + nearer / (2.4 * length(modelMatrix[0].xyz)));
            }
            vDeep = depth;
            vTop = fishingWaterSpot(at, cameraPosition);
            gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
        }`,
    // uLine: половина толщины ватерлинии в метрах глубины, uPx: точек холста в точке CSS; uSee.x: во сколько раз подводная часть
    // прозрачнее, чем даёт вода
    bodyFragmentKit: `
        uniform vec3 uSun;
        uniform vec3 uBack;
        uniform vec3 uSide;
        uniform vec3 uBelly;
        uniform vec3 uFoam;
        uniform float uFade;
        uniform float uLine;
        uniform float uPx;
        uniform vec2 uSee;
        varying float vDeep;
        varying vec3 vNormal;
        varying vec3 vWorld;
        varying vec2 vTop;
        float fishingStep(float value) {
            return smoothstep(-0.5, 0.5, value / max(fwidth(value), 0.0001));
        }
        void main() {
            vec3 n = normalize(vNormal);
            if (!gl_FrontFacing) n = -n;
            vec3 v = normalize(cameraPosition - vWorld);
            vec3 tone = mix(uBelly, uSide, fishingStep(n.y + 0.3));
            tone = mix(tone, uBack, fishingStep(dot(n, uSun) - 0.5));
            // Над водой тело мокрое: узкий жёсткий блик
            float above = step(vDeep, 0.0);
            // На острой кромке плавника нормаль пробегает полоборота за пару точек экрана, и блик там идёт пунктиром: там его нет
            float flatness = 1.0 - smoothstep(0.2, 0.5, length(fwidth(n)));
            tone = mix(tone, vec3(1.0), 0.7 * above * flatness * fishingStep(dot(n, normalize(uSun + v)) - 0.992));
            vec4 seen = fishingWaterBody(tone, vDeep, vTop, cameraPosition);
            seen.a *= mix(uSee.x, 1.0, above);
            // Ватерлиния: пенная кромка там, где тело режет поверхность, чуть гуляет вместе с рябью. Линия не тоньше точки и не толще
            // почти двух точек CSS: на пологой спине у самой поверхности полоса по глубине иначе расплывается в белое пятно
            float level = vDeep + uLine * 0.35 * sin(dot(vWorld.xz, vec2(9.0, 7.0)) + uWaterTime * 4.0);
            float unit = max(fwidth(level), 0.000001);
            // Пена вдоль линии то гуще, то тоньше, четыре волны на длину тела: ровная белая полоса читалась бы полосой на самой рыбе
            float lumpy = 0.4 + 0.6 * smoothstep(-0.5, 0.6, sin(dot(vWorld.xz, vec2(1.0, 0.8)) * (0.22 / uLine) + uWaterTime * 1.7));
            float thick = clamp(uLine / unit, 0.5 * uPx, 0.9 * uPx) * lumpy;
            float foam = 1.0 - smoothstep(thick - 0.6, thick + 0.6, abs(level) / unit);
            gl_FragColor = vec4(mix(seen.rgb, uFoam, foam), max(seen.a, foam) * uFade);
            #include <colorspace_fragment>
            #ifdef FISHING_MARKS
                // Блики и штрихи самой воды идут поверх подводной части: по ним глаз понимает, что тело под поверхностью, а не лежит на ней
                float under = step(uLine, vDeep) * (1.0 - foam);
                vec3 marked = fishingWaterMarks(gl_FragColor.rgb, vTop, cameraPosition);
                gl_FragColor.rgb = mix(gl_FragColor.rgb, marked, under);
            #endif
        }`,
    // Тень тела на дне: каждая точка тела идёт вдоль света uRay до плоскости дна uBed (нормаль и сдвиг) и встаёт чуть над ним,
    // выше его собственных теней от камней и столбов. uShade: краска дна в тени, как она выходит на холсте; смешивание по наименьшему
    shadeVertex: `
        uniform vec3 uBend;
        uniform float uCurl;
        uniform vec4 uBed;
        uniform vec3 uRay;
        void main() {
            vec3 p = position;
            float w = clamp(-p.x * uBend.z, 0.0, 1.0);
            p.z += w * w * (uBend.x * sin(uBend.y - w * 3.6) + uCurl);
            vec3 world = (modelMatrix * vec4(p, 1.0)).xyz;
            float high = dot(uBed.xyz, world) + uBed.w;
            vec3 at = world - uRay * (high / dot(uBed.xyz, uRay)) + uBed.xyz * 0.03;
            gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
        }`,
    shadeFragment: `
        uniform vec3 uShade;
        void main() {
            gl_FragColor = vec4(uShade, 1.0);
        }`,
};
