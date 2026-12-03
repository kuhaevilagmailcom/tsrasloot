// =============================================
//  «Рыбалка» в 3D, часть FishingRender3D: заброс и ожидание: отметка места заброса, знак «клюёт» и _stepEnd, который ведёт конец лески с поплавком (полёт, падение, покачивание, ныряние; он же ставит конец лески в борьбе, на показе и при срыве).
//  Зона «заброс» волны шлифовки, см. «Карта файлов» в devtools/FISHING-POLISH.md.
//  Методы этого класса один раз переносятся в прототип FishingRender3D (FishingRender3D.assemble в fishing-scene3d.js) и работают так, будто
//  написаны в нём самом: this это FishingRender3D, имена и поля общие. Устройство целого описано в шапке fishing-scene3d.js.
// =============================================
class FishingRender3DCast {
    /** Отметка места заброса на воде, знак «клюёт» над поплавком и то, что нужно помнить о поплавке от заброса до подсечки. */
    _buildMarks() {
        const { T } = this;
        const tones = FISHING_3D.tones;
        const flat = (geometry) => {
            geometry.rotateX(-Math.PI / 2);
            return this._keep(geometry);
        };
        // Отметка: жёлтое кольцо из четырёх дуг с оранжевым краем и точка в середине, одним листом на воде: рисунок ведёт шейдер
        // (markFragment). Белое на воде с бликами теряется. uLive: поворот дуг, ход круга от середины (1: круга нет), видимость, плотность холста
        const mark = new T.Mesh(flat(new T.PlaneGeometry(2, 2)), this._keep(new T.ShaderMaterial({
            uniforms: { uCore: { value: new T.Color(tones.mark) }, uEdge: { value: new T.Color(tones.markEdge) }, uLive: { value: new T.Vector4(0, 1, 1, 1) } },
            vertexShader: FISHING_3D_GLSL.markVertex,
            fragmentShader: FISHING_3D_GLSL.markFragment,
            transparent: true,
            depthWrite: false,
        })));
        mark.renderOrder = 7;
        mark.visible = false;
        this.scene.add(mark);
        this.mark = mark;
        // Где отметка сейчас (дальность в долях, как spot), насколько она проявилась, угол дуг и ход круга от середины
        this.markLive = { at: this.spot, show: 0, turn: 0, pulse: 0, clock: this.time, slid: false };

        // Знак «клюёт»: жёлтый значок с восклицательным знаком и хвостиком к поплавку. Лист всегда лицом к экрану и одного размера
        // на нём при любом наезде камеры: углы раздвигаются в точках экрана (biteVertex). Рисунок ведёт шейдер (biteFragment), текстуры нет:
        // край чистый на любой плотности холста. uPose: половина стороны листа и зазор над поплавком в точках CSS, наклон в радианах, видимость
        const bite = new T.Mesh(this._keep(new T.PlaneGeometry(2, 2)), this._keep(new T.ShaderMaterial({
            uniforms: {
                uPixel: this.shared.uPixel,
                uPose: { value: new T.Vector4(26, 9, 0, 1) },
                uFill: { value: new T.Color(tones.mark) },
                uRim: { value: new T.Color(tones.markEdge) },
                uInk: { value: new T.Color(tones.gear) },
            },
            vertexShader: FISHING_3D_GLSL.biteVertex,
            fragmentShader: FISHING_3D_GLSL.biteFragment,
            transparent: true,
            depthTest: false,
            depthWrite: false,
        })));
        bite.frustumCulled = false;
        bite.renderOrder = 9;
        bite.visible = false;
        this.scene.add(bite);
        this.bite = bite;
        // Знак: когда появился и когда поклёвка кончилась, по часам рендерера
        this.biteLive = { on: false, born: -10, left: -10 };
        // Поплавок от заброса до подсечки, см. _stepEnd. was: фаза прошлого кадра; landed, dived, rose: когда он сел на воду, нырнул и всплыл после
        // пропущенной поклёвки, по часам рендерера; rings и tugs: сколько кругов уже пущено после падения и рывков после нырка; ringAt: когда пустить
        // следующий тихий круг ожидания; lean и roll: наклон макушки к игроку и вбок, радианы; sag: провис лески сейчас
        this.castLive = { was: null, landed: -10, dived: -10, rose: -10, rings: 0, tugs: 0, ringAt: 0, lean: 0, roll: 0, sag: 0 };
    }

    /**
     * Куда уходит леска в этот кадр: поплавок в полёте и на воде, место входа в воду над уловом, улов на показе
     * или короткий конец у кончика удилища. Здесь же гнётся удилище: кончик тянется туда, куда тянет леска.
     */
    _stepEnd(frame, dt, still) {
        const { rod, end, float, spare, entry, show, castLive: live } = this;
        const { clamp, ease, mix } = FishingRender3D;
        const { phase } = frame;
        const moves = !still;
        const { time } = this;
        const hooked = phase === 'hooked' || phase === 'fighting' || phase === 'landed';
        let afloat = false;
        let hanging = false;
        this.line.cut = false;
        this.line.wet = false;
        this.line.sag = frame.sag ?? 0;

        // Сначала то, что не зависит от кончика: цель на воде. По ней гнётся удилище
        if (phase === 'casting' || phase === 'waiting' || phase === 'bite') {
            this._surface(frame.spot ?? this.spot, 0, rod.pull);
        } else if (hooked && frame.fish) {
            rod.pull.copy(this.fish.at);
        } else if (phase === 'shown' && show) {
            rod.pull.copy(show.at);
        } else {
            rod.pull.copy(rod.straight).y -= 1;
        }
        this._bendRod(frame.bend ?? 0);

        if (phase !== live.was) {
            if (phase === 'waiting' && live.was === 'casting') {
                live.landed = time;
                live.rings = 0;
            }
            if (phase === 'waiting' && live.was === 'bite') {
                live.rose = time;
                if (moves) this.water.ripple(rod.pull, 0.5);
            }
            if (phase === 'waiting') live.ringAt = time + 2.6;
            if (phase === 'bite') {
                live.dived = time;
                live.tugs = 0;
            }
            live.was = phase;
        }
        live.lean = 0;
        live.roll = 0;

        if (phase === 'casting') {
            // Поплавок летит на конце лески дугой к месту заброса, приподнятому на его рост: садится на воду ватерлинией, а не уходит
            // под неё по макушку. У воды ещё идёт вперёд и круто вниз. Леска тянется за ним по его же дуге, макушка откинута назад, к удилищу
            const share = clamp(frame.flight ?? 1);
            const along = share * (1.6 - 0.6 * share);
            const tall = this.floatTop * clamp(-rod.pull.z / 4.5, 1, 2);
            spare.copy(rod.pull);
            spare.y += tall * Math.cos(0.3);
            spare.z += tall * Math.sin(0.3);
            end.lerpVectors(rod.tip, spare, along);
            end.y += 1.25 * Math.sin(Math.PI * share) * (1 - 0.45 * share) - 0.42 * (1 - along) ** 2;
            live.lean = 0.72 * Math.sin(Math.PI * share ** 0.8) + 0.3 * share;
            live.roll = 0.22 * Math.sin(time * 9) * (1 - share);
            live.sag = -0.2 * Math.sin(Math.PI * share);
            this.line.sag = live.sag;
            afloat = true;
        } else if (phase === 'waiting' || phase === 'bite') {
            end.copy(rod.pull);
            const size = clamp(-end.z / 4.5, 1, 2);
            // Макушка тела над водой, глубина нырка (тело под водой целиком) и сколько антенны с бусиной остаётся над водой после нырка, метры
            const dome = (this.floatDome ?? FISHING_3D_CAST.dome * this.floatTop) * size;
            const deep = FISHING_3D_CAST.sink * dome;
            const stick = this.floatTop * size - deep;
            const sways = moves && !frame.lite;
            let high = this._swell(end);
            let sag = FISHING_3D_CAST.slack;
            if (sways) {
                // Живёт на волне: ходит вместе с ней вверх и вниз и чуть клонится. Размах растёт вместе с поплавком: на дальнем месте он крупнее
                high = size * (high + 0.008 * Math.sin(time * 2.2));
                live.lean = 0.05 * Math.sin(time * 1.6);
                live.roll = 0.07 * Math.sin(time * 2.1 + 1);
                // Пустое подёргивание: быстро вниз, медленнее обратно
                const nibble = clamp((time - this.nibbled) / 0.34);
                if (nibble < 1) {
                    high -= 0.05 * size * Math.sin(Math.PI * nibble ** 0.6) * (1 - 0.3 * nibble);
                    live.roll += 0.1 * Math.sin(Math.PI * nibble);
                }
                // Редкий тихий круг от поплавка, раз в три-четыре секунды и не следом за подёргиванием: у того круг свой
                if (phase === 'waiting' && time >= live.ringAt) {
                    const quiet = time - this.nibbled > 1.2;
                    live.ringAt = time + (quiet ? 2.8 + 1.3 * ((time * 0.618) % 1) : 1.2);
                    if (quiet) this.water.ripple(rod.pull, 0.3, 'soft');
                }
            }
            if (moves) {
                // Падение: с разгона уходит под воду почти по макушку тела, выныривает выше покоя и встаёт, качнувшись. От второго
                // нырка идёт свой мягкий круг
                const fell = time - live.landed;
                if (fell < 1.6) {
                    const fade = Math.exp(-4.2 * fell);
                    high -= 1.2 * dome * fade * Math.sin(11.5 * fell);
                    live.lean += 0.3 * fade * Math.cos(9 * fell);
                    if (live.rings === 0 && fell > 0.52) {
                        live.rings = 1;
                        this.water.ripple(rod.pull, 0.4);
                    }
                }
                // Поклёвку пропустили: всплывает с глубины нырка и встаёт, качнувшись
                const rose = time - live.rose;
                if (rose < 0.8) high -= deep * Math.exp(-9 * rose) * Math.cos(13 * rose);
            }
            if (phase === 'bite') {
                sag = 0.08;
                if (moves) {
                    // Нырок рывком и глубже, чем стоит потом. Дальше его дёргает вниз раз в tug секунд, от каждого рывка круг с воронкой;
                    // в том же такте вздрагивает знак, см. _stepMarks. Размах рывков считается от высоты антенны над водой: бусина всегда
                    // остаётся на виду, по ней игрок видит, где поплавок
                    const dived = time - live.dived;
                    high = mix(high, -deep, 1 - Math.exp(-dived * 28)) - 0.7 * stick * Math.exp(-dived * 7) * Math.sin(Math.PI * clamp(dived / 0.24));
                    const beat = (dived - FISHING_3D_CAST.tugFrom) / FISHING_3D_CAST.tug;
                    if (beat >= 0) {
                        const part = beat % 1;
                        high -= 0.5 * stick * Math.exp(-5 * part) * Math.sin(Math.PI * clamp(part * 5));
                        if (beat >= live.tugs) {
                            live.tugs = Math.floor(beat) + 1;
                            this.water.ripple(rod.pull, 0.7, 'dive');
                        }
                    }
                    high += 0.04 * stick * Math.sin(time * 41);
                    live.lean = 0.07 * Math.sin(dived * 8.3);
                    live.roll = 0.16 * Math.exp(-dived * 2.5) * Math.sin(dived * 13) + 0.05 * Math.sin(dived * 9.7);
                } else {
                    high = -deep;
                }
            }
            end.y = high;
            // Леска слабнеет не сразу: после падения она ещё прямая и провисает за полсекунды, на поклёвке натягивается рывком
            live.sag = moves ? live.sag + (sag - live.sag) * (1 - Math.exp(-dt * (phase === 'bite' ? 26 : 5))) : sag;
            this.line.sag = live.sag;
            afloat = true;
            this.line.wet = true;
        } else if (hooked && frame.fish) {
            // Леска кончается на воде там, где глаз видит рот улова: в точке, где луч взгляда к нему пересекает поверхность. Так она
            // на экране приходит точно к телу, а не обрывается в стороне от него
            const eye = this.camera.position;
            const drop = eye.y / Math.max(0.01, eye.y - this.fish.at.y);
            entry.lerpVectors(eye, this.fish.at, drop);
            entry.y = 0;
            end.copy(entry);
            this.line.wet = true;
        } else if (phase === 'shown' && show) {
            end.copy(show.at);
        } else if (phase === 'lost' || (phase === 'shown' && frame.reveal?.result !== 'landed')) {
            const snapped = frame.reason === 'snap' || this.line.wasCut;
            if (phase === 'lost') this.line.wasCut = frame.reason === 'snap';
            if (snapped) {
                // Обрыв: конец лески хлещет назад к кончику и повисает коротким обрывком
                spare.copy(rod.tip);
                spare.y -= 0.4;
                const share = this.whip > 0 ? 1 - this.whip / 0.55 : 1;
                end.lerpVectors(this.lastEnd, spare, ease(share));
                end.y += 0.9 * Math.sin(Math.PI * share);
                end.x += 0.25 * Math.sin(share * 14) * (1 - share);
                this.line.cut = true;
                this.line.sag = 0.3 * (1 - share);
                if (this.whip > 0) this.whip = Math.max(0, this.whip - dt);
            } else {
                end.copy(this.lastEnd);
                this.line.sag = 1;
                this.line.wet = true;
            }
        } else {
            hanging = true;
            afloat = true;
            this.line.wasCut = false;
        }

        if (hanging) {
            // Поплавок висит у кончика на коротком конце лески и чуть качается, продолжая её линию
            const swing = moves && !frame.lite ? 0.06 + 0.05 * Math.sin(this.time * 1.7) : 0.06;
            end.set(rod.tip.x + Math.sin(swing) * 0.42, rod.tip.y - Math.cos(swing) * 0.42, rod.tip.z);
            live.roll = swing;
            live.sag = 0;
        }
        float.visible = afloat;
        if (afloat) {
            // Далёкий поплавок крупнее настоящего: на дальнем месте заброса он иначе в несколько точек
            const size = clamp(-end.z / 4.5, 1, 2);
            const tall = this.floatTop * size;
            float.scale.setScalar(size);
            float.rotation.set(live.lean, 0, live.roll);
            if (hanging || phase === 'casting') {
                // Висит и летит на конце лески: макушка в её конце, тело под ней вдоль своей оси
                const up = Math.cos(live.roll);
                float.position.set(end.x + tall * Math.sin(live.roll), end.y - tall * up * Math.cos(live.lean), end.z - tall * up * Math.sin(live.lean));
            } else {
                // На воде поплавок стоит на своём месте, леска приходит в бусину на макушке и идёт за ней, как бы он ни клонился и ни нырял
                float.position.copy(end);
                const up = Math.cos(live.roll);
                end.set(end.x - tall * Math.sin(live.roll), end.y + tall * up * Math.cos(live.lean), end.z + tall * up * Math.sin(live.lean));
            }
        }
        if (phase !== 'lost' && !(phase === 'shown' && !show)) this.lastEnd.copy(hooked ? entry : end);
    }

    /**
     * Отметка места заброса: лежит на воде до заброса, при смене глубины переезжает по воде на новое место, на забросе сжимается и гаснет.
     * Вода плоская (длинная волна живёт только в её шейдере), поэтому отметка держит постоянную высоту: с высотой по волне она уходила под воду
     * и пропадала. Размер на экране один на всех трёх местах; на дальнем она чуть вытянута вдоль взгляда, иначе кольцо слипается в черту.
     */
    _stepMark(frame, still) {
        const { mark, markLive: live, spare } = this;
        const { clamp, ease } = FishingRender3D;
        const dt = still ? 0 : clamp(this.time - live.clock, 0, 0.1);
        live.clock = this.time;
        const wanted = frame.phase === 'idle' && Boolean(frame.marked);
        const goal = frame.spot ?? this.spot;
        if (still) {
            live.show = wanted ? 1 : 0;
            live.at = goal;
            live.pulse = 1;
        } else {
            // Появляется сразу на своём месте, а не приезжает со старого
            if (live.show <= 0 && wanted) {
                live.at = goal;
                live.pulse = 0;
            }
            const shown = clamp(live.show + (wanted ? dt / 0.26 : -dt / 0.16));
            if (shown !== live.show) this.moving = true;
            live.show = shown;
            if (wanted) {
                const gap = goal - live.at;
                if (Math.abs(gap) > 0.002) {
                    live.at += gap * (1 - Math.exp(-dt * 12));
                    live.slid = true;
                    this.moving = true;
                } else {
                    // Приехала: от середины идёт круг, как от капли
                    if (live.slid) live.pulse = 0;
                    live.slid = false;
                    live.at = goal;
                }
            }
            live.turn = (live.turn + dt * 0.3) % (Math.PI * 2);
            // Круг от середины идёт 1,1 с, потом пауза: всего 3,2 с
            live.pulse = live.pulse >= 2.9 ? 0 : live.pulse + dt / 1.1;
        }
        mark.visible = live.show > 0.001;
        if (!mark.visible) return;
        this._surface(live.at, 0, spare);
        const far = Math.abs(spare.z);
        // Проявление с небольшим перелётом размера; уходит сжимаясь
        const grown = wanted ? 0.55 + 0.45 * ease(live.show) + 0.1 * Math.sin(Math.PI * live.show) : 0.6 + 0.4 * live.show;
        const size = far * 0.079 * grown;
        mark.position.set(spare.x, 0.02, spare.z);
        mark.scale.set(size, 1, size * clamp(0.21 * far / this.world.eye, 1, 1.4));
        mark.material.uniforms.uLive.value.set(live.turn, live.pulse, clamp(live.show * 1.6), this.ratio);
    }

    /** Отметка места заброса до заброса и знак над нырнувшим поплавком. */
    _stepMarks(frame, still) {
        const { bite, biteLive: live, spare } = this;
        const { clamp } = FishingRender3D;
        this._stepMark(frame, still);
        // Знак выскакивает пружиной (перелёт на пятую долю за 0,1 с), качнувшись на хвостике, дальше вздрагивает в такт рывкам поплавка;
        // после подсечки или пропуска сжимается за десятую долю секунды. Без движения стоит в полный размер и пропадает сразу
        const on = frame.phase === 'bite';
        if (on && !live.on) live.born = this.time;
        if (!on && live.on) live.left = this.time;
        live.on = on;
        const out = on ? 0 : still || frame.lite ? 1 : clamp((this.time - live.left) / 0.1);
        bite.visible = out < 1;
        if (!bite.visible) return;
        if (!on) this.moving = true;
        this._surface(frame.spot ?? this.spot, 0, spare);
        const t = still ? 10 : this.time - live.born;
        const pop = still ? 1 : 1 - Math.exp(-t * 16) * Math.cos(t * 30);
        const beat = still || frame.lite || t < FISHING_3D_CAST.tugFrom ? 0 : 0.07 * Math.exp(-5 * (((t - FISHING_3D_CAST.tugFrom) / FISHING_3D_CAST.tug) % 1));
        const half = clamp(this.view.width * 0.076, 22, 30);
        bite.position.set(spare.x, this.floatTop * clamp(-spare.z / 4.5, 1, 2), spare.z);
        bite.material.uniforms.uPose.value.set(half * pop * (1 + beat) * (1 - out * out), 9, still ? 0 : 0.24 * Math.exp(-t * 9) * Math.sin(t * 26), 1 - out);
    }
}

// Шейдеры этой части: при сборке ложатся в FISHING_3D_GLSL под своими именами
FishingRender3DCast.glsl = {
    // Отметка места заброса: лист на воде, рисунок считается в его плоскости. Линия кольца имеет толщину в метрах (по бокам она шире:
    // кольцо лежит), но не тоньше заданного числа точек экрана: дальняя и ближняя дуги не распадаются в пунктир и не мерцают
    markVertex: `
        varying vec2 vAt;
        void main() {
            vAt = position.xz;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
    markFragment: `
        uniform vec3 uCore;
        uniform vec3 uEdge;
        uniform vec4 uLive;
        varying vec2 vAt;
        float fishingBand(float off, float wide) {
            return 1.0 - smoothstep(wide - 0.6, wide + 0.6, off);
        }
        void main() {
            float r = max(length(vAt), 0.0001);
            vec2 nrm = vAt / r;
            vec2 tng = vec2(-nrm.y, nrm.x);
            vec2 dx = dFdx(vAt);
            vec2 dy = dFdy(vAt);
            // Сколько единиц листа в одной точке экрана: поперёк линии кольца и вдоль неё
            float across = max(length(vec2(dot(dx, nrm), dot(dy, nrm))), 0.00001);
            float along = max(length(vec2(dot(dx, tng), dot(dy, tng))), 0.00001);
            float px = uLive.w;
            // Четыре дуги: угол до ближайшего разрыва и на сколько точек экрана точка зашла в разрыв: концы дуг скруглены
            float gap = abs(fract((atan(vAt.y, vAt.x) + uLive.x) * 0.63661977 + 0.5) - 0.5) * 1.57079633;
            float into = max(0.0, 0.2 - gap) * r / along;
            float off = length(vec2(abs(r - 0.8) / across, into));
            float edge = fishingBand(off, max(0.085 / across, 1.05 * px));
            float core = fishingBand(off, max(0.042 / across, 0.5 * px));
            // Точка в середине
            float mid = r / across;
            edge = max(edge, fishingBand(mid, max(0.17 / across, 1.5 * px)));
            core = max(core, fishingBand(mid, max(0.1 / across, 0.8 * px)));
            // Светлое пятно внутри кольца и круг, который идёт от середины к кольцу и гаснет
            float fill = 1.0 - smoothstep(-0.5, 0.5, (r - 0.7) / across);
            float gone = clamp(uLive.y, 0.0, 1.0);
            float wave = fishingBand(abs(r - mix(0.2, 0.8, gone * (2.0 - gone))) / across, max(0.035 / across, 0.6 * px)) * (1.0 - gone) * step(uLive.y, 0.999);
            float soft = max(0.1 * fill, 0.75 * wave);
            float alpha = edge + soft * (1.0 - edge);
            vec3 tone = mix(mix(uCore, vec3(1.0), 0.6), mix(uEdge, uCore, core), edge / max(alpha, 0.0001));
            gl_FragColor = vec4(tone, alpha * uLive.z);
            #include <colorspace_fragment>
        }`,
    // Знак «клюёт»: лист стоит на точке над поплавком, растёт и качается от кончика хвостика. Размеры в точках экрана, наезд камеры их не меняет
    biteVertex: `
        uniform vec2 uPixel;
        uniform vec4 uPose;
        varying vec2 vAt;
        void main() {
            vAt = position.xy;
            vec4 clip = projectionMatrix * viewMatrix * vec4(modelMatrix[3].xyz, 1.0);
            vec2 from = vec2(position.x, position.y + 1.0);
            float c = cos(uPose.z);
            float s = sin(uPose.z);
            vec2 corner = vec2(from.x * c - from.y * s, from.x * s + from.y * c) * uPose.x + vec2(0.0, uPose.y);
            clip.xy += corner * uPixel * clip.w;
            gl_Position = clip;
        }`,
    // Рисунок знака в координатах листа от −1 до 1, кончик хвостика внизу посередине. Снаружи внутрь: тёмная обводка, оранжевый край,
    // жёлтое поле с тенью серпом справа снизу и бликом слева сверху (свет там же, где у снасти), тёмный восклицательный знак
    biteFragment: `
        uniform vec3 uFill;
        uniform vec3 uRim;
        uniform vec3 uInk;
        uniform vec4 uPose;
        varying vec2 vAt;
        float fishingCover(float d, float aa) {
            return 1.0 - smoothstep(-aa, aa, d);
        }
        void main() {
            vec2 q = vAt;
            float aa = 0.75 * length(vec2(dFdx(q.x), dFdy(q.x)));
            vec2 c = vec2(0.0, 0.2);
            float disc = length(q - c) - 0.74;
            vec2 t = vec2(abs(q.x), q.y + 0.985);
            float tail = max(dot(t, vec2(0.875, -0.485)), q.y - c.y);
            float body = min(disc, tail);
            float whole = fishingCover(body, aa);
            float inRim = fishingCover(body + 0.035, aa);
            float inFill = fishingCover(body + 0.15, aa);
            vec2 lit = vec2(-0.5, 0.866);
            float shade = fishingCover(0.5 - length(q - c - lit * 0.1), aa);
            vec2 g = q - c - lit * 0.37;
            float glint = fishingCover(length(vec2(dot(g, lit) / 0.065, dot(g, vec2(lit.y, -lit.x)) / 0.17)) - 1.0, aa / 0.1);
            float tall = clamp((q.y - c.y + 0.06) / 0.44, 0.0, 1.0);
            float bar = length(vec2(q.x, q.y - clamp(q.y, c.y - 0.06, c.y + 0.38))) - mix(0.07, 0.105, tall);
            float glyph = fishingCover(min(bar, length(q - vec2(0.0, c.y - 0.33)) - 0.1), aa);
            vec3 fill = mix(uFill, mix(uFill, uRim, 0.5), shade);
            fill = mix(fill, vec3(1.0), 0.9 * glint);
            fill = mix(fill, uInk, glyph);
            vec3 tone = mix(mix(uInk, uRim, inRim), fill, inFill);
            gl_FragColor = vec4(tone, whole * uPose.w);
            #include <colorspace_fragment>
        }`,
};

// Числа заброса и поклёвки, общие для поплавка и знака. tug: раз в столько секунд нырнувший поплавок дёргает вниз, от него идёт круг
// и вздрагивает знак; tugFrom: первый такой рывок через столько секунд после нырка. Ныряет поплавок на глубину sink высот
// макушки своего тела над водой (на волос ниже макушки, чтобы красный верх не мигал у воды): над водой остаётся антенна с бусиной.
// Высоту макушки называет снасть (floatDome); dome: запасная доля от роста поплавка до бусины (floatTop), если этого поля нет.
// slack: провис лески в ожидании: свободная дуга, которая приходит в бусину сверху. На воду леска не кладётся: от первого
// лица лежащий участок сжат в короткую петлю под поплавком и читается крюком
const FISHING_3D_CAST = { tug: 0.34, tugFrom: 0.3, dome: 0.73, sink: 1.03, slack: 0.5 };
