// =============================================
//  «Рыбалка» в 3D, часть FishingWater3D: круги, всплески, пятна пены и капли: ripple и splash из интерфейса воды и общий запас пятен и капель под ними. Общий файл двух зон: круг и всплеск зовут и заброс, и борьба.
//  Зона «заброс» и «борьба» волны шлифовки, см. «Карта файлов» в devtools/FISHING-POLISH.md.
//  Методы этого класса один раз переносятся в прототип FishingWater3D (FishingWater3D.assemble в fishing-water3d.js) и работают так, будто
//  написаны в нём самом: this это FishingWater3D, имена и поля общие. Устройство целого описано в шапке fishing-water3d.js.
// =============================================
class FishingWater3DFx {
    /**
     * Круг на воде. kind необязателен. 'dive': под кругом ещё и воронка, так ныряет поплавок на поклёвке. 'soft': тихий круг от стоящего
     * поплавка: бледнее и отражение не гнёт, поэтому шейдеру воды ничего не стоит и может идти всё ожидание.
     */
    ripple(position, strength = 1, kind = null) {
        if (!position) return;
        const s = FishingWater3D.clamp(Number(strength) || 0, 0.2, 2);
        const x = position.x, z = position.z;
        const reach = 0.35 + 0.45 * s, life = 0.9 + 0.5 * s, ink = Math.min(1, 0.55 + 0.3 * s);
        if (this.still) {
            this._decal(x, z, 0, 0.6, reach * 0.62, reach * 0.66, 0, ink);
            return;
        }
        if (kind === 'dive') this._decal(x, z, 0, 0.75, 0.3 + 0.2 * s, 0.14 + 0.1 * s, 6, 0.9);
        this._decal(x, z, 0, life, 0.08, reach, 0, kind === 'soft' ? ink * 0.7 : ink);
        if (s > 0.75 && this.quality === 'full') this._decal(x, z, 0.3, life, 0.08, reach * 0.8, 0, ink * 0.55);
        if (kind !== 'soft') this._bend(x, z, 0, 0.5 * s);
    }

    splash(position, size = 1) {
        if (!position) return;
        const s = FishingWater3D.clamp(Number(size) || 0, 0.3, 2.5);
        const x = position.x, z = position.z, root = Math.sqrt(s);
        if (this.still) {
            this._decal(x, z, 0, 0.7, 0.3 * s, 0.32 * s, 1, 0.9);
            this._decal(x, z, 0, 0.7, 0.62 * s, 0.66 * s, 0, 0.8);
            return;
        }
        const full = this.quality === 'full';
        const rnd = Math.random;
        const seed = rnd();
        // Венец: пенное кольцо на воде и два ряда языков над ним: дальний повыше, ближний пониже и сдвинут к камере. От размера он
        // растёт как корень: бросок поплавка и вылет сома отличаются вдвое, а не вчетверо
        this._decal(x, z, 0, 0.55, 0.16 * root, 0.48 * root, 7, 0.95);
        this._decal(x, z, 0, 0.44, 0.34 * root, 0.49 * root, 5, seed, -0.08 * root);
        this._decal(x, z, 0.03, 0.37, 0.27 * root, 0.38 * root, 5, seed + 0.37, 0.3 * root);
        // Круги расходятся один за другим, каждый следующий шире и слабее
        this._decal(x, z, 0.06, 1.05, 0.2 * s, 0.85 * s, 0, 0.95);
        this._decal(x, z, 0.4, 1.4, 0.2 * s, 1.35 * s, 0, 0.6);
        if (full && s > 0.6) this._decal(x, z, 0.75, 1.6, 0.2 * s, 1.75 * s, 0, 0.4);
        this._bend(x, z, 0, s);
        // Капель немного, зато крупные: ровным веером от края венца (по одной на свой сектор, без куч и пробелов) и две высокие из середины
        const big = Math.min(1.15, Math.max(0.85, root));
        const count = Math.min(14, Math.round((full ? 8 : 4) * s));
        const turn = rnd() * Math.PI * 2;
        for (let i = 0; i < count; i++) {
            const a = turn + ((i + 0.2 + 0.6 * rnd()) / count) * Math.PI * 2, out = (0.55 + rnd() * 0.85) * root, up = (1.9 + rnd() * 1.9) * root;
            this._drop(x + Math.cos(a) * 0.2 * root, z + Math.sin(a) * 0.2 * root, Math.cos(a) * out, up, Math.sin(a) * out, 0.06 + rnd() * 0.08, (0.026 + rnd() * 0.026) * big);
        }
        for (let i = 0; i < 2; i++) this._drop(x, z, (rnd() - 0.5) * 0.4, (3.1 + rnd() * 1.1) * root, (rnd() - 0.5) * 0.4, 0.04 + i * 0.05, 0.05 * big);
    }

    /**
     * Пятно на воде: kind 0 кольцо, 1 пена, 2 пенный воротник, от 3 до 4 дуга (её ставит _arc). Растёт от r0 до r1 за life секунд,
     * центр плывёт со скоростью (vx, vz). Всплеск и нырок поплавка: kind 5 стоячий венец языков (лист стоит на воде лицом к камере;
     * в ink у него зерно, в vx сдвиг к камере в метрах), 6 воронка, 7 пенное кольцо с раскрывающейся серединой.
     */
    _decal(x, z, delay, life, r0, r1, kind, ink, vx = 0, vz = 0) {
        const { center, shape, move } = this.decalData;
        const birth = this.fx + delay;
        const slot = this.decalNext;
        this.decalNext = (slot + 1) % this.look.decals;
        for (let v = slot * 4; v < slot * 4 + 4; v++) {
            center.setXYZ(v, x, z, birth);
            shape.setXYZW(v, r0, r1, life, kind);
            move.setXYZ(v, vx, vz, ink);
        }
        // Видеочипу уходит только эта ячейка (четыре вершины), а не все три буфера целиком
        center.addUpdateRange(slot * 12, 12);
        shape.addUpdateRange(slot * 16, 16);
        move.addUpdateRange(slot * 12, 12);
        center.needsUpdate = shape.needsUpdate = move.needsUpdate = true;
        this._busy(birth + life);
    }

    /**
     * Стереть с воды все пятна разом. Нужно только при «меньше движения»: часы пятен там стоят, и поставленное кольцо само не гаснет.
     * Зовёт борьба, когда рывок кончился и когда улов довели или упустили, см. wake в fishing-water3d-wake.js.
     */
    _wipe() {
        const { center } = this.decalData;
        for (let v = 0; v < center.count; v++) center.setZ(v, -1000);
        // Весь буфер целиком: в этом же кадре в него могли записать ячейку, и без этого видеочипу ушла бы только она
        center.addUpdateRange(0, center.array.length);
        center.needsUpdate = true;
    }

    /** Дуга на воде: серп, выпуклый в сторону (wx, wz), длина любая. Остальное как у _decal. */
    _arc(x, z, wx, wz, delay, life, r0, r1, ink, vx = 0, vz = 0) {
        const turn = Math.atan2(wz, wx) / (Math.PI * 2);
        this._decal(x, z, delay, life, r0, r1, 3 + Math.min(0.999, turn - Math.floor(turn)), ink, vx, vz);
    }

    _drop(x, z, vx, vy, vz, delay, size) {
        const { origin, speed, spawn } = this.dropData;
        const slot = this.dropNext;
        this.dropNext = (slot + 1) % this.look.drops;
        const birth = this.fx + delay;
        origin.setXYZ(slot, x, 0.02, z);
        speed.setXYZ(slot, vx, vy, vz);
        spawn.setXY(slot, birth, size);
        origin.addUpdateRange(slot * 3, 3);
        speed.addUpdateRange(slot * 3, 3);
        spawn.addUpdateRange(slot * 2, 2);
        origin.needsUpdate = speed.needsUpdate = spawn.needsUpdate = true;
        this._busy(birth + 2 * vy / this.look.gravity + 0.05);
    }

    /** Круг, который гнёт отражение: шейдер воды помнит четыре последних. */
    _bend(x, z, delay, force) {
        const ripples = this.uniforms.uRipples.value;
        ripples[this.rippleNext].set(x, z, this.fx + delay, force);
        this.rippleNext = (this.rippleNext + 1) % ripples.length;
        // Сила круга в шейдере воды падает до нуля за две секунды от его начала
        this.rippleUntil = Math.max(this.rippleUntil, this.fx + delay + 2);
        this._busy(this.fx + delay + 2.2);
    }

    _buildDecals() {
        const { THREE } = this;
        const u = this.uniforms;
        const count = this.look.decals;
        const corner = new Float32Array(count * 12);
        const index = [];
        for (let i = 0; i < count; i++) {
            const quad = [[-1, -1], [-1, 1], [1, 1], [1, -1]];
            for (let k = 0; k < 4; k++) {
                corner[(i * 4 + k) * 3] = quad[k][0];
                corner[(i * 4 + k) * 3 + 2] = quad[k][1];
            }
            index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
        }
        const center = new THREE.BufferAttribute(new Float32Array(count * 12), 3);
        const shape = new THREE.BufferAttribute(new Float32Array(count * 16), 4);
        const move = new THREE.BufferAttribute(new Float32Array(count * 12), 3);
        for (let v = 0; v < count * 4; v++) {
            center.setXYZ(v, 0, 0, -1000);
            shape.setXYZW(v, 0, 0, 1, 0);
        }
        for (const attribute of [center, shape, move]) attribute.setUsage(THREE.DynamicDrawUsage);
        const geometry = this._geometry(new THREE.BufferGeometry());
        geometry.setAttribute('position', new THREE.BufferAttribute(corner, 3));
        geometry.setAttribute('aCenter', center);
        geometry.setAttribute('aShape', shape);
        geometry.setAttribute('aMove', move);
        geometry.setIndex(index);
        this.decalData = { center, shape, move };
        const material = this._material({
            // uPx: сколько точек холста в одной точке CSS: наименьшая толщина линий задана в точках CSS, см. onBeforeRender ниже
            uniforms: { uFx: u.uFx, uPx: { value: 1 } },
            vertexShader: `
attribute vec3 aCenter;
attribute vec4 aShape;
attribute vec3 aMove;
uniform float uFx;
varying vec2 vAt;
// Возраст от 0 до 1, kind, ink и радиус пятна в метрах в этот миг
varying vec4 vInfo;
void main() {
    float age = uFx - aCenter.z;
    float t = age / aShape.z;
    float live = step(0.0, t) * step(t, 1.0);
    float grown = 1.0 - (1.0 - t) * (1.0 - t);
    float radius = mix(aShape.x, aShape.y, grown) * live;
    vec2 centre = aCenter.xy + aMove.xy * (age * (1.0 - 0.5 * clamp(t, 0.0, 1.0)));
    vAt = position.xz;
    vInfo = vec4(t, aShape.w, aMove.z, radius);
    // Кольцо рисуется на 0,82 радиуса своего листа (запас на толщину линии): лист шире, чтобы само кольцо шло по радиусу пятна
    float sheet = radius * (aShape.w < 0.5 ? 1.2195 : 1.0);
    vec3 at = vec3(centre.x + position.x * sheet, 0.012, centre.y + position.z * sheet);
    if (aShape.w > 4.5 && aShape.w < 5.5) {
        // Стоячий всплеск: лист не лежит, а стоит на воде лицом к камере, в два радиуса шириной и высотой. В aMove.x у него не ход,
        // а сдвиг к камере в метрах: ближний ряд языков встаёт перед поплавком и спиной улова, дальний за ними
        vec3 side = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
        vec3 front = normalize(vec3(viewMatrix[0][2], 0.0, viewMatrix[2][2]));
        // У самых мостков венец вдвое меньше, чем вдали: стоячий лист в полутора метрах от глаз иначе закрывает треть кадра и сам улов
        float close = clamp(distance(cameraPosition.xz, aCenter.xy) / 4.0, 0.5, 1.0);
        float tall = radius * close;
        at = vec3(aCenter.x, 0.012 + (1.0 - position.z) * tall, aCenter.y) + side * (position.x * tall) + front * (aMove.x * close);
    }
    gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
}`,
            fragmentShader: `
${this._glslTones()}
uniform float uPx;
varying vec2 vAt;
varying vec4 vInfo;
// Венец всплеска, вид сбоку: расстояние до пяти толстых языков с круглыми концами и пенного бугра под ними, в радиусах пятна (меньше
// нуля внутри). rise: насколько языки выросли, open: насколько венец раскрылся в стороны, thin: толщина языков, seed: зерно, по нему
// они разной длины и наклона. У основания языки сливаются плавно, как перепонка
float fwCrown(vec2 p, float rise, float open, float thin, float seed) {
    // Бугор и корни языков стоят чуть выше нижнего края листа: снизу венец закруглён, а не обрезан по прямой (сверху, у мостков,
    // этот срез был виден)
    float best = (length((p - vec2(0.0, 0.22)) / vec2(0.62, 0.19)) - thin) * 0.19;
    float lift = max(p.y - 0.22, 0.0);
    for (int i = 0; i < 5; i++) {
        float c = float(i) * 0.5 - 1.0;
        float rnd = fract(sin(float(i) * 12.9898 + seed * 78.233) * 43758.5453);
        float lean = (c * 0.5 + (rnd - 0.5) * 0.14) * open;
        vec2 way = vec2(sin(lean), cos(lean)) * ((1.12 - 0.26 * abs(c) + 0.34 * (rnd - 0.5)) * rise);
        // Язык отгибается наружу тем сильнее, чем выше: венец раскрывается чашей, а не торчит прямыми пальцами
        vec2 pa = p - vec2(c * 0.25 + c * 0.3 * open * lift * lift, 0.22);
        float h = clamp(dot(pa, way) / max(dot(way, way), 0.0001), 0.0, 1.0);
        float dist = length(pa - way * h) - mix(0.19, 0.065, h * h) * thin;
        float m = clamp(0.5 + 5.0 * (dist - best), 0.0, 1.0);
        best = mix(dist, best, m) - 0.1 * m * (1.0 - m);
    }
    return best;
}
void main() {
    float d = length(vAt);
    float t = vInfo.x;
    float aa = fwidth(d) * 1.2 + 0.0005;
    // На сколько единиц листа уходит точка за одну точку холста вправо и вверх. Считается здесь, до ветвления по виду пятна:
    // внутри ветки производные на части телефонов не определены
    vec2 gx = dFdx(vAt);
    vec2 gy = dFdy(vAt);
    float ink;
    vec3 tone = T_foam;
    float fade = vInfo.z * (1.0 - smoothstep(0.45, 1.0, t));
    if (vInfo.y < 0.5) {
        // Кольцо: гребень волны одной линией. Толщина задана в метрах и тает с возрастом, но линия не тоньше точки экрана: вдоль взгляда
        // круг сжат в несколько раз, и дальняя с ближней дугой иначе выходят волосяными и рвутся в пунктир. across: единиц листа на точку
        // холста поперёк линии
        vec2 nrm = vAt / max(d, 0.0001);
        float across = max(length(vec2(dot(gx, nrm), dot(gy, nrm))), 0.00001);
        // Маленькое кольцо тоньше: линия не шире шестой доли радиуса в метрах и четверти радиуса на экране, иначе оно слипается в белый блин
        float wide = min(mix(0.03, 0.01, t), 0.16 * vInfo.w) / max(vInfo.w * 1.2195, 0.001) / across;
        wide = max(wide, min(mix(0.9, 0.5, t) * uPx, 0.2 / across));
        ink = 1.0 - smoothstep(wide - 0.6, wide + 0.6, abs(d - 0.82) / across);
    } else if (vInfo.y < 1.5) {
        float wave = 0.07 * sin(atan(vAt.y, vAt.x) * 5.0 + vInfo.z * 40.0);
        ink = 1.0 - smoothstep(0.8 + wave - aa, 0.8 + wave, d);
    } else if (vInfo.y < 2.5) {
        // Воротник: широкое кольцо пены с рваными краями, в середине вода
        float turn = atan(vAt.y, vAt.x);
        float outer = 0.86 + 0.09 * sin(turn * 7.0 + vInfo.z * 31.0);
        float inner = 0.5 + 0.08 * sin(turn * 5.0 - vInfo.z * 17.0);
        ink = smoothstep(inner - aa, inner, d) * (1.0 - smoothstep(outer - aa, outer, d));
    } else if (vInfo.y < 4.5) {
        // Дуга (ус следа за уловом): отрезок такого же гребня, как у кольца, выпуклый в сторону своего хода и сходящий на нет
        // к концам; с возрастом тоньше. Куда он выпуклый, лежит в дробной части kind долей оборота, см. _arc
        float turn = fract(vInfo.y) * 6.28318;
        vec2 nrm = vAt / max(d, 0.0001);
        float across = max(length(vec2(dot(gx, nrm), dot(gy, nrm))), 0.00001);
        float taper = smoothstep(0.35, 0.9, dot(nrm, vec2(cos(turn), sin(turn))));
        float wide = max(min(mix(0.03, 0.009, t) / max(vInfo.w, 0.001), 0.16) * taper / across, mix(0.9, 0.5, t) * uPx * taper);
        ink = (1.0 - smoothstep(wide - 0.6, wide + 0.6, abs(d - 0.9) / across)) * smoothstep(0.0, 0.25, taper);
    } else if (vInfo.y < 5.5) {
        // Стоячий всплеск: венец языков над местом входа. Языки вылетают рывком за треть жизни, венец раскрывается в стороны,
        // а потом опадает обратно в пену: языки короче и чуть тоньше, в самом конце он гаснет. Белая пена с голубой тенью справа снизу
        // (свет слева сверху, как на снасти) и тонкой обводкой в цвет воды: на воде она не видна, а на бликах и отражении неба держит край.
        // В ink у венца лежит зерно
        vec2 p = vec2(vAt.x, 1.0 - vAt.y) * 1.12;
        float fall = smoothstep(0.42, 1.0, t);
        float rise = (1.0 - pow(1.0 - min(1.0, t * 2.6), 3.0)) * (1.0 - 0.72 * fall);
        float open = 0.75 + 0.4 * t;
        float thin = 1.0 - 0.3 * fall;
        float unit = 1.12 * length(vec2(gx.x, gy.x));
        float body = fwCrown(p, rise, open, thin, vInfo.z);
        float shade = smoothstep(-unit, unit, fwCrown(p + vec2(0.07, -0.07), rise, open, thin, vInfo.z));
        float rim = max(0.02, 0.9 * uPx * unit);
        tone = mix(mix(T_waterMid, T_waterDeep, 0.25), mix(T_foam, mix(T_foam, T_drop, 0.7), shade), 1.0 - smoothstep(-unit, unit, body));
        ink = 1.0 - smoothstep(-unit, unit, body - rim);
        fade = 1.0 - smoothstep(0.8, 1.0, t);
    } else if (vInfo.y < 6.5) {
        // Воронка над нырнувшим поплавком: тёмное пятно втянутой воды и два пенных витка, которые закручиваются к середине
        vec2 nrm = vAt / max(d, 0.0001);
        vec2 tng = vec2(-nrm.y, nrm.x);
        float across = length(vec2(dot(gx, nrm), dot(gy, nrm)));
        float along = length(vec2(dot(gx, tng), dot(gy, tng)));
        float arm = abs(fract((atan(vAt.y, vAt.x) + 7.0 * d - 9.0 * t) * 0.31831) - 0.5) * 2.0;
        float soft = 0.75 * length(vec2(along / max(d, 0.05), 7.0 * across)) * 0.63662 + 0.0005;
        float foam = (1.0 - smoothstep(0.34 - soft, 0.34 + soft, arm)) * smoothstep(0.2, 0.3, d) * (1.0 - smoothstep(0.82, 0.95, d));
        tone = mix(T_waterDeep, T_foam, foam);
        ink = max(foam, 0.5 * (1.0 - smoothstep(0.3, 0.75, d)));
        fade = vInfo.z * smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.55, 1.0, t));
    } else {
        // Пенное кольцо под венцом: рваный край снаружи, середина раскрывается, пока от пены не останется тонкий обод
        float turn = atan(vAt.y, vAt.x);
        float outer = 0.88 + 0.08 * sin(turn * 6.0 + vInfo.z * 23.0);
        float inner = mix(0.3, 0.8, smoothstep(0.0, 0.7, t)) + 0.05 * sin(turn * 4.0 - vInfo.z * 11.0);
        ink = smoothstep(inner - aa, inner, d) * (1.0 - smoothstep(outer - aa, outer, d));
    }
    gl_FragColor = vec4(tone, ink * fade);
}`,
            transparent: true,
            depthWrite: false,
        });
        this.decals = new THREE.Mesh(geometry, material);
        this.decals.frustumCulled = false;
        this.decals.renderOrder = 7;
        this.decals.onBeforeRender = (renderer) => {
            material.uniforms.uPx.value = renderer.getPixelRatio();
        };
        this.group.add(this.decals);
    }

    _buildDrops() {
        const { THREE } = this;
        const u = this.uniforms;
        const count = this.look.drops;
        const origin = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
        const speed = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
        const spawn = new THREE.BufferAttribute(new Float32Array(count * 2), 2);
        for (let i = 0; i < count; i++) spawn.setXY(i, -1000, 0);
        for (const attribute of [origin, speed, spawn]) attribute.setUsage(THREE.DynamicDrawUsage);
        const geometry = this._geometry(new THREE.BufferGeometry());
        geometry.setAttribute('position', origin);
        geometry.setAttribute('aSpeed', speed);
        geometry.setAttribute('aSpawn', spawn);
        this.dropData = { origin, speed, spawn };
        const material = this._material({
            // uPx: точек холста в точке CSS, см. onBeforeRender ниже
            uniforms: { uFx: u.uFx, uDropScale: u.uDropScale, uPx: { value: 1 } },
            // Капля летит по дуге и вытянута вдоль своего хода тем сильнее, чем быстрее летит: на вершине дуги она круглая, на взлёте
            // и у воды с хвостиком. Размер в метрах, но не больше 15 точек CSS поперёк: у самых мостков капли иначе с монету
            vertexShader: `
${this._glslNumbers()}
attribute vec3 aSpeed;
attribute vec2 aSpawn;
uniform float uFx;
uniform float uDropScale;
uniform float uPx;
// Куда капля летит на экране (единичный вектор), насколько вытянута (от 0 до 1) и радиус её головы в точках холста
varying vec4 vFly;
varying float vSide;
void main() {
    float age = uFx - aSpawn.x;
    vec3 at = position + aSpeed * age;
    at.y -= 0.5 * FW_GRAVITY * age * age;
    float live = step(0.0, age) * step(0.0, at.y);
    vec4 seen = viewMatrix * vec4(at, 1.0);
    vec2 way = (viewMatrix * vec4(aSpeed.x, aSpeed.y - FW_GRAVITY * age, aSpeed.z, 0.0)).xy;
    float fast = length(way);
    float stretch = clamp(fast / 3.5, 0.0, 1.0);
    float head = 0.5 * min(aSpawn.y * uDropScale / max(-seen.z, 0.1), 15.0 * uPx);
    vFly = vec4(fast > 0.001 ? way / fast : vec2(0.0, 1.0), stretch, head);
    vSide = live * (2.0 * head * (1.0 + 0.8 * stretch) + 3.0 * uPx);
    gl_Position = live > 0.5 ? projectionMatrix * seen : vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = vSide;
}`,
            // Белая капля с голубой тенью справа снизу и тонкой синей обводкой, как у венца всплеска: без обводки на бликах и на небе её не видно
            fragmentShader: `
${this._glslTones()}
uniform float uPx;
varying vec4 vFly;
varying float vSide;
// Расстояние до капли в точках холста: голова впереди по ходу, хвост сужается назад
float fwDrop(vec2 c) {
    float head = vFly.w * (1.0 - 0.12 * vFly.z);
    float tail = vFly.w * mix(1.0, 0.28, vFly.z);
    float reach = vFly.w * (1.0 + 0.8 * vFly.z);
    float from = tail - reach;
    float to = reach - head;
    float u = dot(c, vFly.xy);
    float on = clamp(u, from, to);
    return length(vec2(u - on, dot(c, vec2(-vFly.y, vFly.x)))) - mix(tail, head, (on - from) / max(to - from, 0.0001));
}
void main() {
    vec2 c = (gl_PointCoord - 0.5) * vSide;
    c.y = -c.y;
    float d = fwDrop(c);
    float rim = min(uPx, 0.3 * vFly.w);
    float shade = smoothstep(-0.6, 0.6, fwDrop(c + vec2(0.34, -0.34) * vFly.w) + rim);
    vec3 tone = mix(mix(T_waterMid, T_waterDeep, 0.25), mix(T_foam, mix(T_foam, T_drop, 0.7), shade), 1.0 - smoothstep(-0.6, 0.6, d + rim));
    gl_FragColor = vec4(tone, 1.0 - smoothstep(-0.6, 0.6, d));
}`,
            transparent: true,
            depthWrite: false,
        });
        this.drops = new THREE.Points(geometry, material);
        this.drops.frustumCulled = false;
        this.drops.renderOrder = 8;
        const size = new THREE.Vector2();
        // Размер капли в точках экрана зависит от высоты холста и угла камеры
        this.drops.onBeforeRender = (renderer, _scene, camera) => {
            renderer.getDrawingBufferSize(size);
            u.uDropScale.value = size.y * camera.projectionMatrix.elements[5];
            material.uniforms.uPx.value = renderer.getPixelRatio();
        };
        this.group.add(this.drops);
    }
}
