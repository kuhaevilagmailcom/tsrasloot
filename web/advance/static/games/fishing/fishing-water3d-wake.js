// =============================================
//  «Рыбалка» в 3D, часть FishingWater3D: след за уловом, удар хвостом и выход спины из воды (wake из интерфейса воды) и кусок шейдера для тела под водой (under).
//  Зона «борьба» волны шлифовки, см. «Карта файлов» в devtools/FISHING-POLISH.md.
//  Методы этого класса один раз переносятся в прототип FishingWater3D (FishingWater3D.assemble в fishing-water3d.js) и работают так, будто
//  написаны в нём самом: this это FishingWater3D, имена и поля общие. Устройство целого описано в шапке fishing-water3d.js.
//
//  ── Тело под водой: для сцены ──
//  Вода пишет глубину и дальше мелководья непрозрачна, поэтому предмет ниже y = 0 сам по себе не виден. Чтобы показать
//  тело улова под водой в любом месте озера и на любом качестве, его материал берёт кусок шейдера у воды, water.under:
//  under.glsl         строка GLSL, поставить в начало вершинного и фрагментного шейдера тела. В ней функции:
//     vec3 fishingWaterLift(vec3 world, vec3 eye, out float depth)   в вершинном: world точка тела в мире, eye это cameraPosition.
//        Вершина ниже воды переносится вдоль луча взгляда на слой между водой и её пеной (y от 0,0015 до 0,011, глубокое ниже):
//        на экране она стоит там же, но рисуется поверх воды. Рябь гнёт изображение подводной части волной в координатах экрана
//        (до 3 см глубже 45 см, у ватерлинии ноль). Вершина над водой не меняется. depth: глубина точки в метрах (над водой
//        меньше нуля), передать во фрагментный
//     vec3 fishingWaterLayer(vec3 at, vec3 eye, float order)   в вершинном, по желанию: порядок слоёв внутри подводной части. at точка
//        после fishingWaterLift, order от 0 (ближе всех к глазу) до 1 (дальше всех). Без неё глубокое лежит под мелким, с ней ближнее
//        поверх дальнего, как видит глаз
//     vec2 fishingWaterSpot(vec3 at, vec3 eye)   в вершинном: точка воды (x, z), которую глаз видит на месте перенесённой вершины at;
//        передать во фрагментный, по ней считаются плотность тела и свет воды над ним
//     vec4 fishingWaterUnder(vec3 color, float depth)   во фрагментном: color краска тела в рабочем (линейном) пространстве three,
//        до colorspace_fragment. Ответ: rgb краска сквозь воду (с глубиной уходит в тёмно-синий силуэт), a доля, с которой тело
//        закрывает воду: 0,92 у самой поверхности, 0,54 на 0,35 м, 0,26 на 1 м, глубже не меньше 0,16. Над водой краска и доля 1
//     vec4 fishingWaterBody(vec3 color, float depth, vec2 p, vec3 eye)   то же с учётом места, p из fishingWaterSpot. У мостков, где
//        сквозь воду видно дно, тело плотное, как камни на дне, и красится толщей над ним; вдали бледнеет, потому что вода там
//        больше отражает, чем пропускает
//  under.marks        строка GLSL только для фрагментного шейдера, ставится после under.glsl. В ней:
//     vec3 fishingWaterMarks(vec3 color, vec2 p, vec3 eye)   свет самой воды (штрихи, солнечная дорожка) поверх краски тела, точка
//        в точку с водой вокруг: без него тело гасит рисунок воды и читается лежащим на ней. color уже как на холсте, после
//        colorspace_fragment; звать вне ветвлений (внутри производные), применять только к подводной части. Света ряби
//        на самом теле (сетки прожилок, как на дне) нарочно нет: на спине она читается полосами рыбы, а рисунок выдаёт улов
//  under.uniforms     добавить в uniforms материала как есть: часы волн самой воды, солнце, текстура ряби и качество воды числом
//  under.renderOrder  6: с таким renderOrder (или меньше) тело ложится под круги и пену воды
//  under.ground(x, z) высота дна в точке, метры (ниже нуля), каким оно стоит в кадре: сквозь воду дно видно выше настоящего (преломление),
//                     и шейдер дна рисует его на этой высоте; under.shade(x, z, out) краска дна в тени в этой точке, как на холсте:
//                     по ним сцена кладёт на дно тень тела и не пускает тело ниже дна
//  Материал тела: transparent: true (рисуется после воды и смешивается с ней по доле a). Чтобы полупрозрачное тело не
//  складывалось само с собой (плавник поверх бока, дальняя стенка), оно рисуется в два шага одной программой: сначала только
//  глубина, затем цвет там, где глубина совпала. Пена воды ложится поверх подводной части, вышедшая из воды спина закрывает пену
//  за собой. Рабочий пример: bodyVertexKit и bodyFragmentKit в fishing-scene3d-fight.js.
//
//  ── След на воде ──
//  wake зовётся каждый кадр борьбы и сам решает, что поставить: тело в глубине: редкие круги там, где леска режет воду; спина
//  вышла из воды: круг и венец капель, дальше по пройденному пути два ряда тонких дуг клином позади тела; удар хвостом: пена, круг
//  и веер брызг назад, по нему видно, куда рвануло тело. Белого нарочно мало: рыба не должна тонуть в пене. Всё из общего запаса
//  пятен и капель (fishing-water3d-fx.js), новых вызовов отрисовки нет.
// =============================================
class FishingWater3DWake {
    /**
     * Бурун и след за уловом. position: где тело режет воду, а пока оно в глубине, где в воду входит леска. direction: куда тело плывёт;
     * длина вектора от 0,2 до 4 читается как длина тела в метрах, по ней меряются след и пена (иначе тело считается метровым).
     * strength от 0 до 1: сила хода; выше 1,2 это удар хвостом в точке position, один на вызов: пена, круг и веер брызг назад; out
     * у удара это его сила (0 читается как 1; слабый, меньше 0,75, идёт без круга и с половиной брызг). В остальном out от 0 до 1: насколько
     * тело вышло из воды. Спина показалась: круг и венец капель, если только что не было удара хвостом. След ставится не по часам,
     * а по пройденному пути: два ряда тонких дуг расходятся клином позади тела, и по клину видно, куда оно идёт. Тело бьётся на месте:
     * от него идут редкие круги. Тело в глубине: круги идут от лески там, где она режет воду.
     * «Меньше движения»: на воду ничего не ставится: часы пятен там стоят, пятно не погасло бы и осталось висеть там, откуда тело уже
     * ушло. Знак перед рывком (круг от события игры) остаётся, а strength меньше нуля стирает с воды всё поставленное: так борьба
     * убирает его, когда рывок кончился, и оставляет чистую воду к показу улова.
     */
    wake(position, direction, strength = 1, out = 0) {
        if (Number(strength) < 0) {
            this._wipe();
            return;
        }
        if (!position || this.still) return;
        const { clamp } = FishingWater3D;
        const s = clamp(Number(strength) || 0, 0, 1.5);
        const o = clamp(Number(out) || 0, 0, 1);
        const x = position.x, z = position.z;
        let dx = direction ? direction.x : 0, dz = direction ? direction.z : 1;
        const len = Math.hypot(dx, dz) || 1;
        dx /= len; dz /= len;
        const size = len > 0.2 && len < 4 ? len : 1;
        const now = this.fx;
        const trail = this.trail ?? (this.trail = { x, z, out: 0, ring: -1, foam: -1, burst: -1, slap: -1 });
        if (s > 1.2) {
            trail.slap = now;
            this._slap(x, z, dx, dz, size, o > 0 ? o : 1);
            return;
        }
        // Спина вышла из воды: один раз на выход идёт круг и разлетается венец капель. Сразу после удара хвостом их нет: один всплеск читается
        // лучше двух, легших друг на друга
        if (o > 0.15 && trail.out <= 0.15 && now - trail.burst > 0.5 && now - trail.slap > 1) {
            trail.burst = now;
            this._burst(x, z, size, 0.5 + 0.5 * s);
        }
        trail.out = o;
        let moved = Math.hypot(x - trail.x, z - trail.z);
        if (moved > 3) {
            // След начат в другом месте (новая борьба): отсчёт пути заново
            trail.x = x;
            trail.z = z;
            moved = 0;
        }
        if (s <= 0.02) return;
        const calm = Math.min(1, s);
        if (o <= 0.02) {
            // Тело в глубине: на воде только круги от лески, которая её режет. Они идут поверх тела, и по ним видно, что оно под водой
            trail.x = x;
            trail.z = z;
            if (now - trail.ring > 0.8 - 0.3 * calm) {
                trail.ring = now;
                this._decal(x, z, 0, 0.85, 0.03, (0.13 + 0.12 * calm) * (0.6 + 0.4 * size), 0, 0.35 + 0.3 * calm);
            }
            return;
        }
        // Усы идут от боков тела назад и в стороны: чем сильнее ход, тем дуга крупнее, ярче и быстрее расходится
        // Шаг по пути, но не чаще семи пар в секунду: на быстром ходу у мостков дуги иначе ложатся ёлочкой во всю воду
        const gap = 0.17 * size;
        if (moved >= gap && now - (trail.arc ?? -1) > 0.15) {
            trail.x = x;
            trail.z = z;
            trail.ring = now;
            trail.arc = now;
            const reach = (0.1 + 0.08 * calm) * size * (0.6 + 0.4 * o);
            const ink = (0.5 + 0.4 * calm) * (0.5 + 0.5 * o);
            const drift = 0.12 + 0.2 * calm;
            for (let hand = -1; hand <= 1; hand += 2) {
                const wx = -dz * hand * 0.75 - dx * 0.65, wz = dx * hand * 0.75 - dz * 0.65;
                this._arc(x - dz * hand * 0.07 * size, z + dx * hand * 0.07 * size, wx, wz, 0, 0.6 + 0.25 * calm, reach * 0.35, reach, ink, wx * drift, wz * drift);
            }
        } else if (moved < gap && calm > 0.33 && now - trail.ring > 0.95 - 0.45 * calm && now - trail.slap > 1.2) {
            // Хода нет, а тело бьётся: круг от него, тем чаще, чем сильнее бьётся
            trail.ring = now;
            this._decal(x, z, 0, 1, 0.05 * size, (0.3 + 0.3 * calm) * (0.5 + 0.5 * size), 0, 0.22 + 0.2 * calm);
            this._bend(x, z, 0, 0.3 * calm);
        }
        // Хвост взбивает пену и кидает брызги, пока спина над водой и рывок сильный
        if (o > 0.3 && calm > 0.45 && now - trail.foam > 0.13) {
            trail.foam = now;
            const rnd = Math.random;
            const tx = x - dx * 0.55 * size + (rnd() - 0.5) * 0.12 * size, tz = z - dz * 0.55 * size + (rnd() - 0.5) * 0.12 * size;
            this._decal(tx, tz, 0, 0.45, 0.02 * size, (0.05 + 0.05 * calm) * size, 1, 0.75, -dx * 0.15, -dz * 0.15);
            if (calm > 0.6 && this.quality === 'full') {
                this._drop(tx, tz, (rnd() - 0.5) * 0.9 - dx * 0.5, 1 + rnd() * 1.3 * calm, (rnd() - 0.5) * 0.9 - dz * 0.5, 0, 0.012 + rnd() * 0.012);
            }
        }
    }

    /** Спина показалась из воды: круг от места выхода и венец капель. Пенную кромку по самому телу рисует его шейдер. force от 0 до 1. */
    _burst(x, z, size, force) {
        this._decal(x, z, 0, 0.9, 0.12 * size, (0.4 + 0.2 * force) * size, 0, 0.8);
        this._bend(x, z, 0, 0.5 * force);
        const rnd = Math.random, root = Math.sqrt(size);
        const count = Math.round((this.quality === 'full' ? 8 : 4) * (0.6 + 0.4 * force));
        for (let i = 0; i < count; i++) {
            const a = (i + rnd()) / count * Math.PI * 2, far = (0.35 + rnd() * 0.5) * root;
            this._drop(x + Math.cos(a) * 0.1 * size, z + Math.sin(a) * 0.1 * size, Math.cos(a) * far, (1 + rnd() * 1.2 * force) * root, Math.sin(a) * far, rnd() * 0.05, (0.012 + rnd() * 0.014) * root);
        }
    }

    /** Удар хвостом по воде: пятно пены, круг и веер брызг в сторону, обратную ходу (dx, dz). power от 0 до 1: слабый без круга. */
    _slap(x, z, dx, dz, size, power) {
        const full = power >= 0.75;
        this._decal(x, z, 0, 0.5, 0.06 * size, (0.14 + 0.1 * power) * size, 1, 0.95, -dx * 0.2, -dz * 0.2);
        if (full) this._decal(x, z, 0.05, 1.1, 0.1 * size, 0.7 * size, 0, 0.75);
        this._bend(x, z, 0, 0.7 * power);
        const rnd = Math.random, root = Math.sqrt(size) * (0.7 + 0.3 * power);
        const count = Math.round((this.quality === 'full' ? 12 : 6) * (full ? 1 : 0.5));
        for (let i = 0; i < count; i++) {
            // Веер назад: ближе к середине капли летят выше и дальше
            const a = ((i + rnd()) / count - 0.5) * 2.2, far = (0.7 + rnd() * 1.1) * root * Math.cos(a * 0.6);
            const wx = -dx * Math.cos(a) + dz * Math.sin(a), wz = -dz * Math.cos(a) - dx * Math.sin(a);
            this._drop(x + wx * 0.08 * size, z + wz * 0.08 * size, wx * far, (1.4 + rnd() * 1.6) * root * Math.cos(a * 0.6), wz * far, rnd() * 0.06, (0.014 + rnd() * 0.018) * root);
        }
    }

    /**
     * Для сцены: как показать своё тело под водой в любом месте озера, см. «Тело под водой» в шапке. Краски в куске переведены
     * в рабочее (линейное) пространство three: материалы сцены считают в нём и выводят через colorspace_fragment
     */
    _underKit() {
        // Подводная часть тела ложится между водой (y = 0) и её кругами с пеной (y = 0,012): слой от lift вниз на span
        const lift = 0.011, span = 0.0095;
        const u = this.uniforms;
        const f = value => Number(value).toFixed(4);
        const look = this.look;
        const linear = hex => FishingWater3D.rgb(hex).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        const deep = linear(FISHING_WATER3D_TONES.waterDeep).map(v => v * 0.55);
        const vec = list => `vec3(${list.map(f).join(', ')})`;
        // Для краски дна в тени, см. shade ниже: доля тени вместе с ровным светом песка (у грани, смотрящей вверх, 1,05)
        const shadeDim = [0.7, 0.8, 0.85].map(v => v * 1.05);
        const glsl = `
uniform float uWaterTime;
vec3 fishingWaterLift(vec3 world, vec3 eye, out float depth) {
    depth = -world.y;
    if (depth <= 0.0) return world;
    float layer = ${f(lift)} - ${f(span)} * min(depth * 0.5, 1.0);
    vec3 at = mix(eye, world, (eye.y - layer) / max(eye.y - world.y, 0.001));
    // Рябь гнёт изображение тела: волна идёт по нему в координатах экрана (вбок и вверх, метры на дальности тела), у ватерлинии её нет
    vec2 rel = at.xz - eye.xz;
    float r = max(length(rel), 0.05);
    vec2 radial = rel / r;
    float side = atan(rel.x, -rel.y) * r;
    float up = eye.y * log(r);
    float bend = 0.03 * smoothstep(0.0, 0.45, depth);
    at.xz += vec2(-radial.y, radial.x) * (bend * sin(side * 10.0 + up * 6.0 + uWaterTime * 2.7))
        + radial * (bend * 0.6 * r / eye.y * sin(up * 12.0 - side * 4.5 + uWaterTime * 2.2));
    return at;
}
// Порядок слоёв внутри подводной части. fishingWaterLift кладёт глубокое ниже мелкого, а глазу нужно другое: ближнее поверх дальнего,
// иначе грудной плавник прячется под боком, а две стороны тонкого плавника спорят за одну глубину и идут пилой. at: точка после
// fishingWaterLift (под водой), order от 0 (ближе всех к глазу) до 1: точка едет вдоль луча взгляда на свой слой, на экране стоит там же
vec3 fishingWaterLayer(vec3 at, vec3 eye, float order) {
    float layer = ${f(lift)} - ${f(span)} * clamp(order, 0.0, 1.0);
    return mix(eye, at, (eye.y - layer) / max(eye.y - at.y, 0.001));
}
// Точка воды, которую глаз видит на месте перенесённой вершины: по ней fishingWaterMarks читает рисунок поверхности
vec2 fishingWaterSpot(vec3 at, vec3 eye) {
    return eye.xz + (at.xz - eye.xz) * (eye.y / max(eye.y - at.y, 0.001));
}
vec4 fishingWaterUnder(vec3 color, float depth) {
    if (depth <= 0.0) return vec4(color, 1.0);
    float murk = 1.0 - exp(-depth * 1.5);
    vec3 seen = mix(color * vec3(0.6, 0.9, 0.95), ${vec(deep)}, murk * 0.85);
    return vec4(seen, 0.16 + 0.76 * exp(-depth * 2.0));
}
// То же с учётом места: p точка воды над телом (из fishingWaterSpot), eye камера. В густой воде озера тело полупрозрачно и тает
// с глубиной, как у fishingWaterUnder. У мостков, где сквозь воду видно дно, оно плотное, как камни на дне: закрывает то, что под
// ним, а толща над ним красит его в цвет здешней воды (те же формулы дна и толщи, что в шейдере поверхности). При взгляде
// вскользь вода больше отражает, чем пропускает: вдали тело бледнее, чем у мостков, где в воду смотрят сверху
vec4 fishingWaterBody(vec3 color, float depth, vec2 p, vec3 eye) {
    if (depth <= 0.0) return vec4(color, 1.0);
    vec2 rel = p - eye.xz;
    float away = dot(rel, rel);
    float down = eye.y * inversesqrt(away + eye.y * eye.y);
    float slant = max(down, 0.12);
    float off = ${f(look.shoreZ)} - ${f(look.shoreCurve)} * p.x * p.x - p.y;
    float bed = clamp(${f(look.bedSlope)} * off + ${f(look.bedBend)} * off * off, 0.0, ${f(look.depthMax)});
    float clear = smoothstep(0.0, 0.3, exp(-bed / slant * 0.6) * (1.0 - smoothstep(2.6, 4.5, sqrt(away))));
    vec4 seen = fishingWaterUnder(color, depth);
    vec3 water = mix(${vec(linear(FISHING_WATER3D_TONES.waterShallow))}, ${vec(linear(FISHING_WATER3D_TONES.waterMid))}, 1.0 - exp(-bed / slant * 0.42));
    vec3 lucid = mix(water, color * vec3(0.7, 0.92, 0.95), 0.3 + 0.62 * exp(-depth * 1.5));
    seen = mix(seen, vec4(lucid, 1.0), clear);
    seen.a *= 1.0 - 0.3 * (0.03 + 0.97 * pow(clamp(1.0 - down, 0.0, 1.0), 3.6));
    return seen;
}
`;
        // Свет воды над телом: штрихи и солнечная дорожка. Тело рисуется после воды и без них гасило бы её рисунок, как предмет, лежащий
        // сверху. Рисунок должен совпадать с водой точка в точку, поэтому берётся у неё самой: часть поверхности отдаёт его методом
        // _glslMarks() (fishing-water3d-surface.js): текст GLSL с функцией vec3 fwMarks(vec3 col, vec2 p, vec3 eye): col цвет под светом,
        // p точка воды, eye камера, ответ: цвет со светом поверх. Внутри она читает uTime, uSunFlat, uSunDir, uNoise, uMarksFull, краски T_,
        // fwEdge и fwNoise: их объявляет marks ниже. Нет метода или функции с такими аргументами: тело рисуется без света воды поверх
        const theirs = typeof this._glslMarks === 'function' ? String(this._glslMarks()) : '';
        const light = /vec3\s+fwMarks\s*\(\s*vec3\s+\w+\s*,\s*vec2\s+\w+\s*,\s*vec3\s+\w+\s*\)/.test(theirs) ? theirs : `
vec3 fwMarks(vec3 col, vec2 p, vec3 eye) {
    return col;
}
`;
        const marks = `
uniform float uTime;
uniform vec2 uSunFlat;
uniform vec3 uSunDir;
uniform sampler2D uNoise;
uniform float uMarksFull;
${this._glslTones()}
${this._glslEdges()}
${light}
// color: краска тела, уже как на холсте (после colorspace_fragment); p: точка воды из fishingWaterSpot. Ответ: краска со светом воды поверх
vec3 fishingWaterMarks(vec3 color, vec2 p, vec3 eye) {
    return fwMarks(color, p, eye);
}
`;
        return {
            lift,
            renderOrder: 6,
            // uTime, uSunFlat, uSunDir, uNoise и uMarksFull нужны свету воды (marks) под теми же именами, что в шейдере поверхности. uMarksFull:
            // качество воды числом (1 полное, 0 упрощённое), объект общий с водой и ведёт его она (_marksQuality в fishing-water3d-surface.js)
            uniforms: { uWaterTime: u.uTime, uTime: u.uTime, uSunFlat: u.uSunFlat, uSunDir: u.uSunDir, uNoise: u.uNoise, uMarksFull: typeof this._marksQuality === 'function' ? this._marksQuality() : { value: 1 } },
            glsl,
            marks,
            // Дно здесь такое, каким оно стоит в кадре: сквозь воду оно видно выше настоящего (_groundSeen в fishing-water3d-shallows.js)
            ground: (x, z) => this._groundSeen(x, z),
            // Краска дна в тени в точке (x, z), как она выходит на холсте, в out [r, g, b]: тень улова ложится на дно той же краской, что тени камней
            // и столбов. Повторяет fishing-water3d-shallows.js: краска песка берётся там же (_bedSand), доля тени как у теней камней
            // (_terrainSteps: shadow), свет песка ровный (шейдер дна в _propMaterial). Сменились там доля тени или свет: повторить здесь
            shade: (x, z, out) => {
                const sand = this._bedSand(x, this._ground(x, z), z);
                for (let i = 0; i < 3; i++) out[i] = sand[i] * shadeDim[i];
                return out;
            },
        };
    }
}
