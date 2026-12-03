// =============================================
//  «Рыбалка» в 3D, часть FishingWater3D: поверхность воды: её шейдер (цвет, рябь, блики, штрихи, пена у предметов, отражение неба, облаков и берега), текстура ряби и снимок отражения берега.
//  Зона «вода» волны шлифовки, см. «Карта файлов» в devtools/FISHING-POLISH.md.
//  Методы этого класса один раз переносятся в прототип FishingWater3D (FishingWater3D.assemble в fishing-water3d.js) и работают так, будто
//  написаны в нём самом: this это FishingWater3D, имена и поля общие. Устройство целого описано в шапке fishing-water3d.js.
//
//  ── Откуда эта вода ──
//  Вид поверхности перенесён один в один из соседней ветки шлифовки (.runs/wave-c): пользователь сравнил две воды и выбрал ту.
//  Формулы цвета, ряби, бликов, штрихов, дорожки, пены и изгиба отражения здесь её, числа менять только по его слову. Своё у этой
//  ветки то, чем вода стыкуется с остальным: картина рисованного берега (fwShore, одна выборка), окно и съёмка снимка отражения
//  (_bakeSetup, _bakeShore), рисунок облаков нынешнего неба (fwCloud), карта у мостков на 512 точек и метод _glslMarks для тела улова.
//
//  ── Как устроена вода ──
//  Один проход, без отражений в текстуру каждый кадр и без карты глубины. Небо в отражении вода считает функцией по отражённому
//  лучу (fwSkyMirror): три тона по высоте те же, что у неба над водой, а сияние вокруг солнца своё, тёплое белое, как в перенесённой воде:
//  у нынешнего неба воздух у солнца желтее, и вода под ним выходила желтоватой, пользователь выбрал белое. Облака вода берёт
//  из их рисунка, берег из снимка (см. ниже).
//  Отражение гнёт только плавная часть волнения: длинная волна, круги от поплавка и ряды волн поперёк взгляда. Ряды качают его вбок
//  и приподнимают: у горизонта едва, к игроку сильнее, вниз никогда, поэтому у кромки берега отражение стыкуется с ним без зазора.
//  Мелкая рябь (карта наклонов 256×256 в координатах озера) работает у мостков: свет и прозрачность, штрихи, пена у предметов.
//  Отражение, прочитанное по ней, рассыпалось бы на крошки: соседние точки экрана читали бы далёкие друг от друга места снимка.
//  Блики это узкие штрихи с острыми концами в сетке «азимут и 1/√дальность» от камеры: ряды сходятся к горизонту,
//  а там, где ряд уже шести точек экрана, блики гаснут, а не рябят. Под солнцем дорожка: узкая у горизонта и шире к игроку,
//  штрихи там гуще, длиннее и теплее, а вода под отражением солнца светлеет. Каждый штрих растёт и гаснет по своим часам.
//  У мостков вода прозрачная: под ней настоящее дно со светом ряби, столбы и стебли уходят под воду. Дальше
//  примерно 10 метров вода непрозрачна.
//  Дымка дали ложится на свой цвет воды, а не на отражение: в снимке берег уже с тем же воздухом, что над водой, и второй слой
//  дымки давал светлую нитку под кромкой. Выборок текстур на точку воды: 5 на полном качестве (две ряби, облака,
//  снимок берега, карта глубины; пока настоящий берег проявляется, ещё картина рисованного), 3 на упрощённом
//  (две ряби и картина рисованного берега). Дно под прозрачной водой берёт ещё две выборки ряби на свой свет
//  (fishing-water3d-shallows.js).
//
//  ── Снимок отражения берега ──
//  Настоящий берег неподвижен и один раз снимается в текстуру (look.bake) из точки под глазами, зеркальной относительно
//  воды: отражённый луч смотрит в неё как в окно. Окно снимка (uBakeWin) встаёт по лесу, который стоит на берегу сейчас, см. _bakeSetup.
//  У снимка есть уменьшенные копии: там, где круг или волна гнёт отражение круче точки на строку, оно смазывается вдоль волны,
//  а не рассыпается на крошки и не мерцает.
// =============================================
class FishingWater3DSurface {
    /**
     * Рябь 256×256, повторяется без шва. R и G наклон по x и y, B сетка световых прожилок, A высота. Шаги сборки воды, см. _raise:
     * расчёт идёт полосами строк, ответ генератора готовая текстура
     */
    *_noiseSteps() {
        const size = 256, total = size * size;
        // Рябь зависит только от зерна и от того, стоят ли в воде предметы (они берут случайные числа раньше её). При повторном входе
        // в игру берётся готовая, а ряд случайных чисел сдвигается на столько же, сколько ушло на её расчёт: дно, мостки и зелень выходят прежними
        const kept = FishingWater3D.noiseKept;
        const key = `${this.seed}|${this.decor}`;
        if (kept && kept.key === key) {
            this.random.skip(kept.drawn);
            return this._noiseOf(kept.data, size);
        }
        let drawn = 0;
        const rnd = () => {
            drawn += 1;
            return this.random();
        };
        const height = new Float32Array(total);
        const colT = new Float64Array(size), colS = new Float64Array(size), col0 = new Int32Array(size), col1 = new Int32Array(size);
        let amp = 1;
        for (const period of [4, 8, 16, 32]) {
            const gx = new Float32Array(period * period), gy = new Float32Array(period * period);
            for (let i = 0; i < gx.length; i++) {
                const a = rnd() * Math.PI * 2;
                gx[i] = Math.cos(a);
                gy[i] = Math.sin(a);
            }
            const cell = size / period;
            // То, что зависит только от столбца, считается один раз на период, а не в каждой из 256 строк: числа выходят те же
            for (let x = 0; x < size; x++) {
                const fx = x / cell, x0 = Math.floor(fx), tx = fx - x0;
                colT[x] = tx;
                colS[x] = tx * tx * tx * (tx * (tx * 6 - 15) + 10);
                col0[x] = x0 % period;
                col1[x] = (x0 + 1) % period;
            }
            for (let y = 0; y < size; y++) {
                if ((y & 31) === 0) yield;
                const fy = y / cell, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
                const r0 = (y0 % period) * period, r1 = ((y0 + 1) % period) * period;
                for (let x = 0; x < size; x++) {
                    const tx = colT[x], sx = colS[x];
                    const c0 = col0[x], c1 = col1[x];
                    const a = gx[r0 + c0] * tx + gy[r0 + c0] * ty;
                    const b = gx[r0 + c1] * (tx - 1) + gy[r0 + c1] * ty;
                    const c = gx[r1 + c0] * tx + gy[r1 + c0] * (ty - 1);
                    const d = gx[r1 + c1] * (tx - 1) + gy[r1 + c1] * (ty - 1);
                    const top = a + (b - a) * sx, low = c + (d - c) * sx;
                    height[y * size + x] += amp * (top + (low - top) * sy);
                }
            }
            amp *= 0.55;
        }
        yield;
        let min = Infinity, max = -Infinity;
        for (let i = 0; i < total; i++) {
            if (height[i] < min) min = height[i];
            if (height[i] > max) max = height[i];
        }
        yield;
        for (let i = 0; i < total; i++) height[i] = (height[i] - min) / (max - min);
        yield;

        // Прожилки: границы ячеек, где второе ближайшее зерно почти так же близко, как первое
        const cells = 7;
        const seedX = new Float32Array(cells * cells), seedY = new Float32Array(cells * cells);
        for (let i = 0; i < seedX.length; i++) {
            seedX[i] = rnd();
            seedY[i] = rnd();
        }
        const data = new Uint8Array(total * 4);
        let steep = 0;
        const slopeX = new Float32Array(total), slopeY = new Float32Array(total);
        for (let y = 0; y < size; y++) {
            if ((y & 31) === 0) yield;
            for (let x = 0; x < size; x++) {
                const i = y * size + x;
                slopeX[i] = height[y * size + (x + 1) % size] - height[y * size + (x + size - 1) % size];
                slopeY[i] = height[((y + 1) % size) * size + x] - height[((y + size - 1) % size) * size + x];
                steep = Math.max(steep, Math.abs(slopeX[i]), Math.abs(slopeY[i]));
            }
        }
        for (let y = 0; y < size; y++) {
            if ((y & 15) === 0) yield;
            for (let x = 0; x < size; x++) {
                const i = y * size + x;
                // Точка сдвинута по ряби, иначе прожилки выходят прямыми, как трещины на льду
                const px = x / size * cells + (height[i] - 0.5) * 1.5, py = y / size * cells + (height[((y + 91) % size) * size + (x + 37) % size] - 0.5) * 1.5;
                const cx = Math.floor(px), cy = Math.floor(py);
                let first = 9, second = 9;
                for (let oy = -1; oy <= 1; oy++) {
                    for (let ox = -1; ox <= 1; ox++) {
                        const k = ((cy + oy + 2 * cells) % cells) * cells + (cx + ox + 2 * cells) % cells;
                        const dx = cx + ox + seedX[k] - px, dy = cy + oy + seedY[k] - py;
                        const dist = dx * dx + dy * dy;
                        if (dist < first) {
                            second = first;
                            first = dist;
                        } else if (dist < second) {
                            second = dist;
                        }
                    }
                }
                const edge = Math.sqrt(second) - Math.sqrt(first);
                data[i * 4] = Math.round(255 * (0.5 + 0.48 * slopeX[i] / steep));
                data[i * 4 + 1] = Math.round(255 * (0.5 + 0.48 * slopeY[i] / steep));
                data[i * 4 + 2] = Math.round(255 * (1 - FishingWater3D.clamp(edge / 0.3, 0, 1)));
                data[i * 4 + 3] = Math.round(255 * height[i]);
            }
        }
        FishingWater3D.noiseKept = { key, data, drawn };
        return this._noiseOf(data, size);
    }

    /** Текстура ряби из готовых точек: у каждой воды своя, точки общие. */
    _noiseOf(data, size) {
        const { THREE } = this;
        const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.magFilter = THREE.LinearFilter;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.generateMipmaps = true;
        return this._keep(texture);
    }

    /**
     * Свет на воде, текст GLSL: блики, штрихи и солнечная дорожка. Стоит в шейдере поверхности и отдаётся тем, кто рисует поверх воды
     * и должен нести тот же свет точка в точку: тело улова под водой берёт его в _underKit (fishing-water3d-wake.js) и зовёт
     * fwMarks(col, p, eye): col цвет под светом, p точка воды (x и z мира), eye это cameraPosition, ответ: цвет со светом поверх. Имя и три
     * аргумента этой функции не менять. Внутри читаются uTime, uSunDir, текстура ряби uNoise, качество числом uMarksFull (_marksQuality),
     * краски T_, fwEdge и fwNoise: их объявляет тот, кто вставляет текст, здесь uniform не объявляются. Выборок ряби у fwMarks две
     * на полном качестве и одна на упрощённом; сама вода зовёт fwMarksAt со своими выборками и лишних не делает
     */
    _glslMarks() {
        return `
const float FW_LANE_AZ = ${(this.look.sunAzimuth * Math.PI / 180).toFixed(5)};

// Четыре случайных числа от 0 до 1 на ячейку сетки бликов
vec4 fwHash(vec2 p) {
    vec4 q = fract(vec4(p.xyxy) * vec4(0.1031, 0.1030, 0.0973, 0.1099));
    q += dot(q, q.wzxy + 33.33);
    return fract((q.xxyz + q.yzzw) * q.zywx);
}

// Солнечная дорожка по азимуту az и тангенсу угла под горизонт dip, от 0 до 1: под солнцем, узкая у горизонта и шире
// к игроку, но и на наезде не шире трети воды; на середине пути к мосткам гаснет: у ног крупных бликов нет
float fwLane(float az, float dip) {
    float off = (az - FW_LANE_AZ) / (0.02 + 0.35 * dip);
    return exp(-off * off) * (1.0 - smoothstep(0.1, 0.25, dip));
}

// Вода под отражением солнца светлеет и теплеет: col цвет воды, lane дорожка в точке (fwLane), dip тангенс угла под горизонт
vec3 fwLaneGlow(vec3 col, float lane, float dip) {
    float sunDip = uSunDir.y / max(length(uSunDir.xz), 0.0001) - dip;
    return mix(col, T_glintSun, lane * 0.2 * exp(-sunDip * sunDip * 250.0));
}

// Слой бликов: в ячейке сетки не больше одного узкого штриха с острыми концами, он не выходит за её край. grid координаты
// в ячейках, gw сколько ячеек на точку экрана, back как из них вернуться к азимуту и рядам: az = (x − back.x) / back.y,
// rows = (y − back.z) / back.w; eyeY высота глаз. Есть ли в ячейке штрих, решает дорожка у её середины, одна на всю ячейку:
// иначе край дорожки резал бы штрих поперёк. base доля ячеек со штрихом вне дорожки, most на ней, thick половина
// толщины в долях ячейки. Штрих растёт из точки и гаснет по своим часам. Покрытие точки считается по её площади:
// короткий и тонкий штрих бледнеет, а не мерцает. Где ряд ячеек ниже шести точек, блики гаснут
float fwGlint(vec2 grid, vec2 gw, vec4 back, float eyeY, float base, float most, float thick, float seed) {
    float shift = fract(floor(grid.y) * 0.618 + seed);
    grid.x += shift;
    vec2 cell = floor(grid);
    vec2 at = grid - cell - 0.5;
    vec4 h = fwHash(cell + seed * 61.0);
    float rows = (cell.y + 0.5 - back.z) / back.w;
    float lane = fwLane((cell.x + 0.5 - shift - back.x) / back.y, eyeY * rows * rows / 49.0);
    float grow = step(h.x, mix(base, most, lane)) * smoothstep(0.05, 0.45, 0.5 + 0.5 * sin(uTime * (0.7 + h.w) + h.w * 37.0));
    float len = (0.15 + 0.32 * h.y) * grow;
    vec2 px = vec2(at.x - (fract(h.z * 7.31) - 0.5) * (0.9 - 2.0 * len), at.y - (h.z - 0.5) * 0.3) / gw;
    float reach = len / gw.x;
    float wide = thick * grow / gw.y * max(0.0, 1.0 - px.x * px.x / max(reach * reach, 0.000001));
    float ay = abs(px.y);
    return clamp(min(ay + 0.5, wide) - max(ay - 0.5, -wide), 0.0, 1.0) * min(1.0, 2.0 * reach) * smoothstep(3.0, 6.0, 1.0 / gw.y);
}

// Блики и штрихи в точке at на воде для глаз eye. n1 крупная рябь и n2a высота мелкой, как их берёт вода (на упрощённом
// качестве мелкой нет, n2a не читается), full 1 или 0. Ответ: краска и доля, как класть поверх; glint доля одних бликов.
// Блики редкие белые по всей воде, на дорожке два слоя тёплых, чтобы штрихи не стояли ровными рядами; плывут к игроку.
// Штрихи у мостков: обрывки линий равной высоты ряби, кривые и разной толщины, поверх бликов
vec4 fwMarksAt(vec3 at, vec3 eye, vec4 n1, float n2a, float full, out float glint) {
    vec2 rel = at.xz - eye.xz;
    float r = max(length(rel), 0.05);
    float az = atan(rel.x, -rel.y);
    float rows = 7.0 * inversesqrt(r);
    float lane = fwLane(az, eye.y / r);
    vec2 drift = vec2(uTime * 0.04, -uTime * 0.35);
    vec2 grid = vec2(az * 12.0, rows * 9.0) + drift;
    vec2 gw = max(fwidth(grid), vec2(0.00001));
    glint = fwGlint(grid, gw, vec4(drift.x, 12.0, drift.y, 9.0), eye.y, 0.03, 1.0, 0.08 + 0.07 * lane, 0.0);
    vec2 shift = drift * 1.3 + 0.37;
    glint = max(glint, fwGlint(vec2(az * 19.2, rows * 13.05) + shift, gw * vec2(1.6, 1.45), vec4(shift.x, 19.2, shift.y, 13.05), eye.y, 0.0, 0.6, 0.07 + 0.05 * lane, 0.5));
    glint *= smoothstep(1.5, 7.0, r) * 0.95;
    float lines = (n1.a + (n2a - 0.5) * 0.22 * full) * 3.0;
    float level = abs(fract(lines) - 0.5);
    float gate = mix(1.0 - smoothstep(0.55, 0.75, n1.b), smoothstep(0.5, 0.57, n2a), full);
    float stroke = (1.0 - fwEdge(0.018, 0.04, level, fwidth(lines))) * gate * (1.0 - smoothstep(4.0, 14.0, r)) * mix(0.45, 0.5, full);
    float a = 1.0 - (1.0 - glint) * (1.0 - stroke);
    return vec4((mix(T_glint, T_glintSun, lane) * (glint * (1.0 - stroke)) + T_foam * stroke) / max(a, 0.0001), a);
}

// То же по точке воды p (x и z мира) и месту камеры eye, для тех, кто рисует поверх воды: рябь берётся здесь же, так же,
// как её берёт вода, свет дорожки и блики со штрихами ложатся в том же порядке
vec3 fwMarks(vec3 col, vec2 p, vec3 eye) {
    vec4 n1 = fwNoise(uNoise, p * 0.23 + uTime * vec2(0.011, 0.019));
    float n2a = 0.5;
    if (uMarksFull > 0.5) n2a = fwNoise(uNoise, p * 0.71 + uTime * vec2(-0.024, 0.013) + 0.31).a;
    vec2 rel = p - eye.xz;
    float dip = eye.y / max(length(rel), 0.05);
    col = fwLaneGlow(col, fwLane(atan(rel.x, -rel.y), dip), dip);
    float glint;
    vec4 marks = fwMarksAt(vec3(p.x, 0.0, p.y), eye, n1, n2a, uMarksFull, glint);
    return mix(col, marks.rgb, marks.a);
}
`;
    }

    /**
     * Качество числом для света воды, uniform uMarksFull: 1 полное, 0 упрощённое. На упрощённом мелкой ряби нет, и штрихи идут по одной
     * крупной: телу улова нужно знать это, не пересобирая свой материал при смене качества. Объект один на воду и на всех, кто берёт
     * её свет себе (under.uniforms в fishing-water3d-wake.js); значение вода поддерживает сама перед своей отрисовкой
     */
    _marksQuality() {
        if (!this.marksFull) this.marksFull = { value: this.quality === 'simple' ? 0 : 1 };
        return this.marksFull;
    }

    _buildWater() {
        const { THREE } = this;
        const u = this.uniforms;
        const look = this.look;
        const swell = look.swell.map(([kx, kz, high, speed]) => `
    calm += vec2(${kx.toFixed(3)}, ${kz.toFixed(3)}) * (cos(dot(p, vec2(${kx.toFixed(3)}, ${kz.toFixed(3)})) + uTime * ${speed.toFixed(3)}) * ${high.toFixed(4)} * swellFade);`).join('');
        // Окно снимка отражения: нижний левый угол в тангенсах и множители до координат текстуры; верх окна встаёт по лесу в _bakeSetup
        this.bakeWin = new THREE.Vector4(-look.bake.side, look.bake.low, 0.5 / look.bake.side, 1 / (look.bake.high - look.bake.low));
        // Сияние вокруг солнца в отражении, тёплое белое: свой тон воды, среди красок неба его нет, см. fwSkyMirror
        const glow = FishingWater3D.rgb('#fff8e6');
        const material = this._material({
            uniforms: { uNoise: u.uNoise, uShore: u.uShore, uSil: u.uSil, uCloud: u.uCloud, uSunDir: u.uSunDir, uCloudShift: u.uCloudShift, uTime: u.uTime, uFx: u.uFx, uRipples: u.uRipples, uShoreIn: u.uShoreIn, uBakeMap: u.uBakeMap, uBakeWin: { value: this.bakeWin }, uRippleOn: u.uRippleOn, uMarksFull: this._marksQuality() },
            vertexShader: `
varying vec3 vWorld;
void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
}`,
            fragmentShader: `
${this._glslTones()}
${this._glslNumbers()}
${this._glslBackdrop()}
${this._glslEdges()}
uniform sampler2D uNoise;
uniform sampler2D uShore;
uniform sampler2D uBakeMap;
uniform vec4 uBakeWin;
uniform float uShoreIn;
uniform float uTime;
uniform float uFx;
uniform vec4 uRipples[4];
uniform float uRippleOn;
uniform float uMarksFull;
varying vec3 vWorld;
${this._glslMarks()}
// Небо в отражении. Три тона по высоте те же, что у неба над водой (fwSky в fishing-water3d-sky.js; сменились там, сменить и здесь).
// Сияние вокруг солнца своё, как в перенесённой воде: небо светлеет до тёплого белого и только у самого солнца желтеет.
// Степени умножением, без pow: wide это glow^6, mid ^30, tight ^180, core ^900
vec3 fwSkyMirror(vec3 d) {
    float e = max(d.y, 0.0);
    vec3 c = mix(T_skyLow, T_skyMid, smoothstep(0.0, 0.2, e));
    c = mix(c, T_skyTop, smoothstep(0.14, 0.62, e));
    float glow = max(dot(d, uSunDir), 0.0);
    float wide = glow * glow * glow;
    wide *= wide;
    float mid = wide * wide;
    mid *= mid * wide;
    float tight = mid * mid * mid;
    tight *= tight;
    float core = tight * tight;
    core *= core * tight;
    c = mix(c, vec3(${glow.map(v => v.toFixed(4)).join(', ')}), 0.75 * tight + 0.22 * mid + 0.08 * wide);
    return mix(c, T_sunHalo, 0.45 * core);
}

// Картина рисованного берега в отражении: раскладка та же, что у fwShore (fishing-water3d-shore.js; сменилась там, сменить и здесь),
// но без уменьшенных копий, как снимок настоящего берега. Ряды волн качают отражённый луч, шаг выборки от точки к точке экрана
// большой, и по нему видеочип берёт мелкую копию: лес в воде расплывается в мутную полосу у кромки. Выборка одна, как у fwShore
vec3 fwShoreMirror(vec3 c, float az, float y) {
    vec4 s = textureLod(uSil, vec2(az * ${(0.5 / FISHING_WATER3D_PAINT.span).toFixed(6)} + 0.5, y / FW_SIL_MAX), 0.0);
    return c * (1.0 - s.a) + s.rgb;
}

void main() {
    vec3 ray = vWorld - cameraPosition;
    vec3 V = -normalize(ray);
    vec2 p = vWorld.xz;
    vec2 rel = p - cameraPosition.xz;
    float r = max(length(rel), 0.05);
    vec2 radial = rel / r;
    vec2 across = vec2(-radial.y, radial.x);
    float nearW = 1.0 - smoothstep(4.0, 14.0, r);
    float swellFade = 1.0 - smoothstep(12.0, 45.0, r);
    // Тангенс угла под горизонт: на ровной воде под таким же углом над горизонтом уходит отражённый луч
    float dip = V.y / max(length(V.xz), 0.0001);
    // Азимут от −Z к +X и ряды «1/√дальность»: к горизонту они сходятся, но мельче точки экрана не становятся
    float az = atan(rel.x, -rel.y);
    float rows = 7.0 * inversesqrt(r);

    // Мелкая рябь у мостков, в координатах озера: по ней свет и прозрачность, штрихи и пена
    vec4 n1 = fwNoise(uNoise, p * 0.23 + uTime * vec2(0.011, 0.019));
    vec2 slope = (n1.xy - 0.5) * (0.09 * nearW);
#ifdef FW_FULL
    vec4 n2 = fwNoise(uNoise, p * 0.71 + uTime * vec2(-0.024, 0.013) + 0.31);
    slope += (n2.xy - 0.5) * (0.06 * nearW);
#endif
    // Плавная часть наклона, она и гнёт отражение: длинная волна, круги и ряды волн поперёк взгляда
    vec2 calm = vec2(0.0);${swell}
#ifdef FW_FULL
    // Пока ни один круг не жив, сила у всех четырёх ровно ноль и наклон они не меняют: цикл тогда не считается
    if (uRippleOn > 0.5) {
        for (int i = 0; i < 4; i++) {
            vec4 ring = uRipples[i];
            float age = uFx - ring.z;
            vec2 away = p - ring.xy;
            float span = length(away);
            float front = span - age * 0.85;
            float force = exp(-front * front * 9.0) * ring.w * clamp(1.0 - age * 0.5, 0.0, 1.0) * step(0.0, age);
            calm += away / max(span, 0.02) * (sin(front * 20.0) * force * 0.3);
        }
    }
#endif
    // Ряды волн качают отражение вбок и приподнимают его на долю угла под горизонт. Вбок отражение уходит
    // на 2 · sway · dip: у берега на точку, к игроку на десяток. sway спадает как 1/√dip, и сдвиг соседних строк экрана
    // друг относительно друга везде около точки: чаще или сильнее волны, и края стволов и облаков в отражении
    // пошли бы лесенкой. Приподнимает почти ровно, без складок. Вниз не опускает: у кромки берега луч ушёл бы
    // под неё, и под пляжем встала бы нитка неба
    float sway = 0.012 * inversesqrt(max(dip, 0.004)) * smoothstep(0.008, 0.05, dip);
    float wave = sin(rows * 9.0 + az * 3.0 - uTime * 0.7 + 0.6 * sin(az * 5.0 + rows * 3.0 + uTime * 0.25));
    float wave2 = sin(rows * 14.0 - az * 6.0 + uTime * 0.9 + 2.0);
    calm += across * ((wave + 0.5 * wave2) * sway) + radial * ((0.5 + 0.15 * wave) * 0.12 * dip);

    // Свет и прозрачность чувствуют всю рябь, отражённый луч всего седьмую часть мелкой
    vec3 N = normalize(vec3(-calm.x - slope.x, 1.0, -calm.y - slope.y));
    float facing = max(dot(N, V), 0.0);
    float fres = 0.03 + 0.97 * pow(clamp(1.0 - facing, 0.0, 1.0), 3.6);
    vec3 R = reflect(-V, normalize(vec3(-calm.x - slope.x * 0.15, 1.0, -calm.y - slope.y * 0.15)));
    R.y = abs(R.y);
    R = normalize(R);

    // Отражение: небо, солнце, облака и берег на том месте, куда уходит отражённый луч
    vec3 mirror = fwSkyMirror(R);
    float sd = dot(R, uSunDir);
    float disc = fwEdge(FW_SUN_DISC - 0.0005, FW_SUN_DISC + 0.0005, sd, fwidth(sd));
#ifdef FW_FULL
    // Рисунок облаков занимает полосу высот. Луч, ушедший выше или ниже неё (вода у мостков и у самого горизонта), облаков не задевает:
    // там рисунок пуст и в отражение не входит, поэтому и не читается
    float cloudAt = (R.y / max(length(R.xz), 0.0001) - FW_CLOUD_LOW) * FW_CLOUD_SPAN;
    // Край облака в отражении шириной около точки экрана: сколько точек рисунка проходит точка экрана, столько и размытия.
    // Рисунок растянут вчетверо-впятеро, с постоянным краем он шёл бы ступеньками в его точку
    vec2 cloudStep = fwidth(vec2(atan(R.x, -R.z) * FW_CLOUD_K, cloudAt)) * vec2(${look.cloudMap[0].toFixed(1)}, ${look.cloudMap[1].toFixed(1)});
    float cloudAa = clamp(0.28 * max(cloudStep.x, cloudStep.y), 0.03, 0.4);
    if (cloudAt > FW_CLOUD_BAND.x && cloudAt < FW_CLOUD_BAND.y) {
        // Облако солнце не гасит: диск светит сквозь него, как и на небе
        vec4 cloud = fwCloud(R, mirror, cloudAa);
        mirror = mix(mirror, cloud.rgb, cloud.a);
        disc *= 1.0 - 0.2 * cloud.a;
    }
#endif
    mirror = mix(mirror, T_sun, disc);
    // Рисованный берег стоит на круге радиусом FW_FAR: отражённый луч доходит до него на высоте high
    float flatLen = max(length(R.xz), 0.001);
    vec2 heading = R.xz / flatLen;
    float along = dot(p, heading);
    float reach = -along + sqrt(max(along * along - dot(p, p) + FW_FAR * FW_FAR, 0.0));
    float high = R.y / flatLen * reach;
    vec2 hit = p + heading * reach;
#ifdef FW_FULL
    vec3 land = mirror;
    // Картина рисованного берега отражается, пока настоящий проявляется: условие одно на весь кадр
    if (uShoreIn < 0.999) land = fwShoreMirror(mirror, atan(hit.x, -hit.y), high);
    if (uShoreIn > 0.001) {
        // Настоящий берег снят в текстуру из точки под глазами, зеркальной относительно воды: отражённый луч
        // смотрит в неё как в окно. В снимке цвет уже умножен на покрытие: на краю дерева небо просвечивает на его долю
        vec2 seen = (R.xy / max(-R.z, 0.05) - uBakeWin.xy) * uBakeWin.zw;
        vec2 within = step(abs(seen - 0.5), vec2(0.5));
        float got = within.x * within.y * step(0.05, -R.z);
        // Снимок читается не в каждой точке, поэтому его уменьшенная копия выбирается по шагу, посчитанному до ветвления
        vec2 seenX = dFdx(seen), seenY = dFdy(seen);
        // Луч мимо окна снимка (вода у самых мостков): снимок в отражение не входит и не читается
        vec3 back = mirror;
        if (got > 0.5) {
            vec4 baked = textureGrad(uBakeMap, seen, seenX, seenY);
            back = mirror * (1.0 - baked.a) + baked.rgb;
        }
        land = mix(land, back, uShoreIn);
    }
    mirror = land;
#else
    // На упрощённом качестве в воде отражается картина рисованного берега, та же, что стоит на небе
    mirror = fwShoreMirror(mirror, atan(hit.x, -hit.y), high);
#endif
    mirror = mix(mirror, mirror * vec3(0.72, 0.9, 1.0), 0.45);

    // Толща: чем длиннее путь взгляда в воде, тем гуще цвет и тем меньше видно дно
#ifdef FW_FULL
    vec2 mapAt = (p - FW_MAP_AT) * FW_MAP_SCALE;
    vec4 shore = texture2D(uShore, mapAt);
    float depth = shore.g * FW_DEPTH_MAX;
#else
    float off = FW_SHORE_Z - FW_SHORE_CURVE * p.x * p.x - p.y;
    float depth = clamp(FW_BED_SLOPE * off + FW_BED_BEND * off * off, 0.0, FW_DEPTH_MAX);
#endif
    float path = depth / max(V.y, 0.12);
    vec3 body = mix(T_waterShallow, T_waterMid, 1.0 - exp(-path * 0.42));
    body = mix(body, T_waterDeep, smoothstep(6.0, 48.0, r));
    float solid = 1.0 - exp(-path * 0.6);
#ifndef FW_FULL
    // Дна на этом качестве нет: песок и свет ряби на нём подмешаны прямо в цвет воды
    float veins = fwNoise(uNoise, p * 0.5 + uTime * vec2(0.021, 0.013)).b * n1.b;
    float net = fwEdge(0.3, 0.46, veins, fwidth(veins));
    body = mix(T_sand + T_glintSun * (net * 0.4), body, 0.5 + 0.5 * solid);
#endif
    // Дымка дали только на своём цвете воды: на отражённом берегу воздух уже есть, второй слой высветлил бы его
    body = mix(body, T_haze, smoothstep(55.0, FW_FAR, r) * 0.5);
    vec3 col = mix(body, mirror, fres);

    // Солнечная дорожка: вода там, где отражается само солнце, светлеет и теплеет
    col = fwLaneGlow(col, fwLane(az, dip), dip);
    // Блики и штрихи, см. _glslMarks
    float glint;
#ifdef FW_FULL
    vec4 marks = fwMarksAt(vWorld, cameraPosition, n1, n2.a, 1.0, glint);
#else
    vec4 marks = fwMarksAt(vWorld, cameraPosition, n1, 0.5, 0.0, glint);
#endif
    col = mix(col, marks.rgb, marks.a);
    float alpha = 1.0;
#ifdef FW_FULL
    // Пена: кромка у самого предмета и кольцо, которое от него отходит и гаснет
    float wobble = (n2.a - 0.5) * 0.14;
    float close = shore.r + wobble * 0.4;
    float edge = fwEdge(0.93, 0.955, close, fwidth(close));
    float beat = fract(uTime * 0.22 + n1.a * 1.3);
    float ringAt = 0.84 - beat * 0.5;
    // Ширина края кольца считается по близости к предмету, без beat: он меняется скачком, и на скачке ширина вышла бы огромной
    float around = shore.r + wobble * 0.6;
    float ring = (1.0 - fwEdge(0.012, 0.035, abs(around - ringAt), fwidth(around))) * (1.0 - beat) * 0.6 * smoothstep(0.24, 0.26, shore.r);
    float foam = max(edge, ring);
    col = mix(col, T_foam, foam);
    alpha = 1.0 - (1.0 - solid) * (1.0 - fres);
    alpha = max(alpha, max(foam, glint));
    vec2 inside = step(abs(mapAt - 0.5), vec2(0.5));
    alpha = mix(1.0, alpha, inside.x * inside.y);
#endif
    // Тень настила на воде: свет идёт слева из-за спины, тень ложится вперёд и вправо
    vec2 fromPier = abs(p - FW_PIER_SHADE.xy) - FW_PIER_SHADE.zw;
    col *= 1.0 - 0.2 * (1.0 - smoothstep(-0.06, 0.02, max(fromPier.x, fromPier.y)));
    gl_FragColor = vec4(col, alpha);
}`,
            blending: THREE.CustomBlending,
            blendSrc: THREE.SrcAlphaFactor,
            blendDst: THREE.OneMinusSrcAlphaFactor,
            blendSrcAlpha: THREE.OneFactor,
            blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
        });
        // Круг веером: положение точки воды меняется по грани линейно, мелкая сетка не нужна
        const sides = 72;
        const position = new Float32Array((sides + 2) * 3);
        const index = [];
        for (let i = 0; i <= sides; i++) {
            const a = i / sides * Math.PI * 2;
            position[(i + 1) * 3] = Math.cos(a) * look.far;
            position[(i + 1) * 3 + 2] = Math.sin(a) * look.far;
            if (i < sides) index.push(0, i + 2, i + 1);
        }
        const geometry = this._geometry(new THREE.BufferGeometry());
        geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
        geometry.setIndex(index);
        geometry.computeBoundingSphere();
        this.water = new THREE.Mesh(geometry, material);
        this.water.renderOrder = 5;
        // Рендерер вода видит только в кадре: здесь берег проходит свои шаги от загрузки до показа, а свет воды на теле улова узнаёт качество
        this.water.onBeforeRender = (renderer, _scene, camera) => {
            this.marksFull.value = this.quality === 'full' ? 1 : 0;
            this._shoreFrame(renderer, camera);
        };
        this.group.add(this.water);
    }

    /**
     * Снимок отражения: цель и точка съёмки. Окно снимка по ширине ±bake.side (тангенсы), по высоте от bake.low до макушки самого высокого
     * на вид предмета берега (_bakeTopSteps): вырос лес, окно вырастает с ним, а пока он низкий, точки снимка не уходят на пустое небо.
     * Стороны снимка подобраны под окно так, чтобы его точка была квадратной, а точек всего bake.points: на полном наезде при плотности 3
     * точка снимка ложится почти в точку экрана. У цели нет буфера глубины (берег снимается в черновик, см. _bakeShore) и есть уменьшенные
     * копии: на холсте плотности 2 без наезда снимок сжат вдвое, и без них тонкие стволы в отражении мерцали бы на волне.
     * Снимок с копиями занимает 6,3 МБ памяти видеочипа, столько же, сколько прежний 2048×768 без копий
     */
    _bakeSetup(renderer) {
        if (this.bakeTarget) return this.bakeTarget;
        const { THREE } = this;
        const { bake, world } = this.look;
        // Верх окна для этого берега мог посчитать прогрев по шагам (_warmShoreSteps); нет: считается здесь
        if (this.bakeTopOf !== this.shore) {
            const steps = this._bakeTopSteps();
            while (!steps.next().done);
        }
        const wide = 2 * bake.side, tall = this.bakeTop - bake.low;
        const most = Math.min(renderer.capabilities?.maxTextureSize ?? 2048, 4096);
        const width = Math.min(most, Math.round(Math.sqrt(bake.points * wide / tall)));
        const height = Math.min(most, Math.max(64, Math.round(bake.points / width)));
        const target = new THREE.WebGLRenderTarget(width, height, { depthBuffer: false, stencilBuffer: false });
        target.texture.generateMipmaps = true;
        target.texture.minFilter = THREE.LinearMipmapLinearFilter;
        target.texture.magFilter = THREE.LinearFilter;
        // Точка снимка лежит под глазами на такой же глубине, как глаза над водой, и смотрит вдоль −Z
        const camera = new THREE.PerspectiveCamera();
        camera.position.set(0, -world.eye, 0);
        camera.updateMatrixWorld(true);
        this.bakeCamera = camera;
        this.bakeTarget = target;
        this.bakeWin.set(-bake.side, bake.low, 1 / wide, 1 / tall);
        // Доля высоты снимка, выше которой кромки воды нет, с запасом в три строки
        this.bakeSea = Number.isFinite(this.bakeNear) ? (world.eye / this.bakeNear - bake.low) / tall + 3 / height : 0;
        camera.projectionMatrix.makePerspective(-bake.side, bake.side, this.bakeTop, bake.low, 1, 800);
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        // Перенос черновика в снимок, см. _bakeShore. Шейдер переноса собирается здесь: первым _bakeSetup зовёт прогрев берега (_warmShore), вне кадра,
        // вместе с шейдерами самого берега, и кадр со снимком сборки уже не ждёт
        const copy = new THREE.Mesh(this._geometry(new THREE.PlaneGeometry(2, 2)), this._material({
            uniforms: { uDraft: { value: null }, uRow: { value: 1 / height }, uSea: { value: this.bakeSea } },
            vertexShader: `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}`,
            fragmentShader: `
uniform sampler2D uDraft;
uniform float uRow;
uniform float uSea;
varying vec2 vUv;
void main() {
    vec4 c = texture2D(uDraft, vUv);
    // Ниже uSea незакрытая точка может лежать только под кромкой берега: выше этой доли высоты снимка кромка воды не поднимается.
    // Точка на самой кромке закрыта берегом на часть: остаток добирается из точек над ней
    if (c.a < 0.999 && vUv.y < uSea) {
        for (int i = 1; i <= 24; i++) {
            c += (1.0 - c.a) * textureLod(uDraft, vUv + vec2(0.0, uRow * float(i)), 0.0);
            if (c.a > 0.999) break;
        }
    }
    gl_FragColor = c;
}`,
            depthTest: false,
            depthWrite: false,
            blending: THREE.NoBlending,
        }));
        copy.frustumCulled = false;
        this.bakeCopy = copy;
        const before = renderer.getRenderTarget();
        renderer.setRenderTarget(target);
        renderer.compile(copy, camera);
        renderer.setRenderTarget(before);
        return target;
    }

    /**
     * Тангенс высоты, выше которой из точки снимка берега не видно: по деревьям и земле, которые стоят на нём сейчас, с запасом.
     * Заодно в bakeNear ложится расстояние до ближайшей надводной точки земли: выше eye / bakeNear кромка воды в снимке не поднимается.
     * Генератор: шаг на предмет берега. Ответ ложится в bakeTop, а bakeTopOf помнит, для какого берега он посчитан
     */
    *_bakeTopSteps() {
        const { THREE } = this;
        const { bake, world } = this.look;
        const shore = this.shore;
        let top = 0;
        this.bakeNear = Infinity;
        const matrix = new THREE.Matrix4(), at = new THREE.Vector3(), turn = new THREE.Quaternion(), grow = new THREE.Vector3();
        for (const mesh of shore?.children ?? []) {
            yield;
            const geometry = mesh.geometry;
            if (!geometry?.attributes.position) continue;
            if (mesh.isInstancedMesh) {
                // Дерево: макушка на высоте своего набора, до игрока не ближе своего края
                if (!geometry.boundingBox) geometry.computeBoundingBox();
                const box = geometry.boundingBox;
                const reach = Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z);
                for (let i = 0; i < mesh.count; i++) {
                    mesh.getMatrixAt(i, matrix);
                    matrix.decompose(at, turn, grow);
                    const flat = Math.hypot(at.x, at.z) - reach * grow.x;
                    if (flat > 1) top = Math.max(top, (at.y + box.max.y * grow.y + world.eye) / flat);
                }
            } else {
                const places = geometry.attributes.position;
                for (let i = 0; i < places.count; i++) {
                    const flat = Math.hypot(places.getX(i), places.getZ(i));
                    if (flat > 1) top = Math.max(top, (places.getY(i) + world.eye) / flat);
                    if (flat > 1 && places.getY(i) > -0.05) this.bakeNear = Math.min(this.bakeNear, flat);
                }
            }
        }
        this.bakeTop = FishingWater3D.clamp(top * 1.04 + 0.012, 0.12, bake.high);
        this.bakeTopOf = shore;
        return this.bakeTop;
    }

    /**
     * Снимок отражения: берег неподвижен, поэтому один раз за жизнь воды. Зовётся из кадра перед отрисовкой воды, как зеркала three.
     * Берег снимается один раз в черновик со сглаживанием краёв (четыре пробы на точку) и одним проходом переносится в итог. Без сглаживания
     * край кроны в снимке идёт лесенкой, а на наезде вода показывает его крупнее, чем он снят. В итоге цвет уже умножен на покрытие
     * (пустое небо это нули), шейдер воды кладёт его поверх неба как есть. Черновик со своими буферами живёт только здесь и отдаётся сразу.
     * Под кромкой берега в снимке пусто (подводное в него не идёт), и сглаженная выборка у самой кромки подмешивала бы туда небо:
     * на стыке воды с пляжем вышла бы голубая нитка, на уменьшенных копиях снимка шире. Поэтому пустые точки под кромкой берут цвет
     * ближайшей непустой над собой, на 24 строки вниз: пляж в снимке продолжен под воду
     */
    _bakeShore(renderer) {
        const { THREE } = this;
        const u = this.uniforms;
        const target = this._bakeSetup(renderer);
        const copy = this.bakeCopy;
        // Переноса уже нет: снимок сделан раньше и остаётся в силе
        if (!copy) return;
        const draft = new THREE.WebGLRenderTarget(target.width, target.height, { depthBuffer: true, stencilBuffer: false, samples: Math.min(4, renderer.capabilities?.maxSamples ?? 0) });
        draft.texture.generateMipmaps = false;
        draft.texture.minFilter = draft.texture.magFilter = THREE.NearestFilter;
        copy.material.uniforms.uDraft.value = draft.texture;
        const before = renderer.getRenderTarget();
        const tone = renderer.getClearColor(new THREE.Color());
        const alpha = renderer.getClearAlpha();
        const xr = renderer.xr.enabled;
        const auto = renderer.autoClear;
        u.uBake.value = 1;
        this.shore.visible = true;
        renderer.xr.enabled = false;
        renderer.autoClear = false;
        renderer.setClearColor(0x000000, 0);
        renderer.setRenderTarget(draft);
        renderer.clear();
        renderer.render(this.shore, this.bakeCamera);
        renderer.setRenderTarget(target);
        renderer.render(copy, this.bakeCamera);
        renderer.setRenderTarget(before);
        renderer.setClearColor(tone, alpha);
        renderer.xr.enabled = xr;
        renderer.autoClear = auto;
        draft.dispose();
        copy.geometry.dispose();
        copy.material.dispose();
        this.bakeCopy = null;
        u.uBake.value = 0;
        u.uBakeMap.value = target.texture;
    }
}
