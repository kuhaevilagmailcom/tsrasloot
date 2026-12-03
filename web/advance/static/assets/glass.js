/*
 * Материал капсулы навигации: физика кромки из glass.html, но без WebGL.
 *
 * Шейдер в glass.html преломляет собственную текстуру страницы, а настоящий DOM в
 * WebGL не попадает. Поэтому здесь те же формулы считаются один раз под размер капсулы:
 * блик и затенение кромки ложатся картинкой поверх капсулы и работают на всех платформах,
 * а преломление ложится картой смещения в backdrop-filter, это умеет только Chromium.
 * В WKWebView (iOS, macOS) остаётся размытие из styles.css с этой же кромкой.
 *
 * Считается только при появлении капсулы и смене её размера, в покое кадров нет. Считает Worker: на главном
 * потоке это одна задача на сотни миллисекунд в первые секунды после открытия. Готовые картинки хранятся
 * в localStorage: при следующем открытии расчёта нет совсем.
 * На слабых устройствах файл не загружается, см. _loadGlass в app.js.
 */
(() => {
    'use strict';

    // Значения те же, что у шейдера в glass.html: стекло кронглас, свет сверху слева
    const IOR = 1.52;
    const BEVEL = 16;
    const SPECULAR = 0.85;
    const LIGHT_ANGLE = -2.25;
    const FROST = 6;
    const VIBRANCY = 1.5;

    // Кромка стягивает то, что лежит снаружи капсулы: слой фильтра шире неё на этот запас
    const REACH = 20;

    /*
     * Карта смещения уходит из страницы в компоновщик заново с каждым кадром, пиксель за пикселем, а затем снова в GPU.
     * Поэтому она лежит только на капсуле, без кольца запаса, и считается по одному пикселю на CSS-пиксель: поле
     * плавное, и по сравнению с плотной картой картинка не меняется на глаз. Поле снаружи нужно сглаживанию на краю.
     */
    const MAP_DENSITY = 1;
    const MAP_MARGIN = 2;

    const clamp01 = (value) => Math.min(1, Math.max(0, value));
    const smoothstep = (from, to, value) => {
        const t = clamp01((value - from) / (to - from));
        return t * t * (3 - 2 * t);
    };

    /** Расстояние до края капсулы, внутри отрицательное. */
    function capsuleDistance(x, y, width, height) {
        const radius = height / 2;
        const qx = Math.abs(x - width / 2) - (width / 2 - radius);
        const qy = Math.abs(y - height / 2) - (height / 2 - radius);
        return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
    }

    /** Поверхность стекла в точке: направление наружу, выпуклый скос и нормаль. */
    function surfaceAt(x, y, width, height, distance) {
        const step = 0.5;
        const gradX = capsuleDistance(x + step, y, width, height) - capsuleDistance(x - step, y, width, height);
        const gradY = capsuleDistance(x, y + step, width, height) - capsuleDistance(x, y - step, width, height);
        const gradLength = Math.hypot(gradX, gradY);
        const outX = gradLength > 1e-5 ? gradX / gradLength : 0;
        const outY = gradLength > 1e-5 ? gradY / gradLength : 0;
        const depth = Math.max(-distance, 0);
        const s = 1 - clamp01(depth / BEVEL);
        const slope = (s * s * s) / Math.pow(Math.max(1 - s * s * s * s, 1e-4), 0.75);
        const normalLength = Math.hypot(outX * slope, outY * slope, 1);
        return {
            outX,
            outY,
            depth,
            normalX: (outX * slope) / normalLength,
            normalY: (outY * slope) / normalLength,
            normalZ: 1 / normalLength,
        };
    }

    /** Блик и тень кромки: линия по краю, блеск на скосе, френель и затенение дальней стороны. */
    function bakeSpecular(width, height, density) {
        const pixelWidth = Math.round(width * density);
        const pixelHeight = Math.round(height * density);
        const image = new ImageData(pixelWidth, pixelHeight);
        const lightX = Math.cos(LIGHT_ANGLE);
        const lightY = Math.sin(LIGHT_ANGLE);
        const halfLength = Math.hypot(lightX * 0.8, lightY * 0.8, 1.6);
        const halfX = (lightX * 0.8) / halfLength;
        const halfY = (lightY * 0.8) / halfLength;
        const halfZ = 1.6 / halfLength;

        for (let py = 0; py < pixelHeight; py++) {
            const y = (py + 0.5) / density;
            for (let px = 0; px < pixelWidth; px++) {
                const x = (px + 0.5) / density;
                const distance = capsuleDistance(x, y, width, height);
                const cover = clamp01(0.5 - distance * density);
                // Глубже скоса блика и тени нет: пиксель остаётся пустым, середина капсулы это половина работы
                if (cover <= 0 || -distance >= BEVEL * 0.75) continue;

                const { outX, outY, depth, normalX, normalY, normalZ } = surfaceAt(x, y, width, height, distance);
                const facing = outX * lightX + outY * lightY;
                const lit = Math.pow(Math.max(facing, 0), 1.6);
                const back = Math.pow(Math.max(-facing, 0), 1.6);
                const bevelLight = 1 - smoothstep(0, BEVEL * 0.75, depth);
                const rim = 1 - smoothstep(0, 1.6, depth);
                const rimWide = 1 - smoothstep(0, 5.5, depth);
                const gloss = Math.pow(Math.max(normalX * halfX + normalY * halfY + normalZ * halfZ, 0), 40) * bevelLight;
                const fresnel = Math.pow(1 - normalZ, 3);
                const light = clamp01((rim * (0.3 + 0.85 * lit + 0.5 * back)
                    + rimWide * (0.16 * lit + 0.08 * back)
                    + gloss * 0.3
                    + fresnel * 0.08) * SPECULAR) * cover;
                const shade = bevelLight * Math.max(-facing, 0) * 0.12 * cover;

                // Блик поверх тени одним пикселем. Кайма спектра запечена здесь же: с освещённой
                // стороны кромка чуть холоднее, с дальней чуть теплее. Честное разложение по
                // каналам в фильтре стоит кадров при прокрутке, а на тёмном почти не видно
                const alpha = light + shade * (1 - light);
                const tone = alpha > 0 ? (light / alpha) * 255 : 0;
                const spectrum = rimWide * (lit - back) * 0.14;
                const offset = (py * pixelWidth + px) * 4;
                image.data[offset] = tone * (1 - Math.max(spectrum, 0));
                image.data[offset + 1] = tone * (1 - Math.abs(spectrum) * 0.4);
                image.data[offset + 2] = tone * (1 + Math.min(spectrum, 0));
                image.data[offset + 3] = alpha * 255;
            }
        }
        return image;
    }

    /**
     * Карта смещения на капсулу с малым полем: закон Снеллиуса для луча, падающего на стекло
     * сверху. В каналах R и G смещение, 0,5 это ноль; альфа полная, иначе цвет исказит
     * предумножение. Снаружи капсулы смещения нет.
     */
    function bakeDisplacement(width, height, density) {
        const fullWidth = width + MAP_MARGIN * 2;
        const fullHeight = height + MAP_MARGIN * 2;
        const pixelWidth = Math.round(fullWidth * density);
        const pixelHeight = Math.round(fullHeight * density);
        const eta = 1 / IOR;
        const offsets = new Float32Array(pixelWidth * pixelHeight * 2);
        let reach = 0;

        for (let py = 0; py < pixelHeight; py++) {
            const y = (py + 0.5) / density - MAP_MARGIN;
            for (let px = 0; px < pixelWidth; px++) {
                const x = (px + 0.5) / density - MAP_MARGIN;
                const distance = capsuleDistance(x, y, width, height);
                if (distance > 1 || -distance >= BEVEL) continue;

                const { normalX, normalY, normalZ } = surfaceAt(x, y, width, height, distance);
                const k = 1 - eta * eta * (1 - normalZ * normalZ);
                const term = eta * normalZ - Math.sqrt(Math.max(k, 0));
                const rayZ = -eta + term * normalZ;
                const offsetX = (-(term * normalX) / Math.max(-rayZ, 0.2)) * BEVEL;
                const offsetY = (-(term * normalY) / Math.max(-rayZ, 0.2)) * BEVEL;
                const index = py * pixelWidth + px;
                offsets[index * 2] = offsetX;
                offsets[index * 2 + 1] = offsetY;
                reach = Math.max(reach, Math.abs(offsetX), Math.abs(offsetY));
            }
        }

        const scale = Math.ceil(reach * 2) || 1;
        const image = new ImageData(pixelWidth, pixelHeight);
        for (let index = 0; index < pixelWidth * pixelHeight; index++) {
            const offset = index * 4;
            image.data[offset] = 127.5 + (offsets[index * 2] / scale) * 255;
            image.data[offset + 1] = 127.5 + (offsets[index * 2 + 1] / scale) * 255;
            image.data[offset + 2] = 128;
            image.data[offset + 3] = 255;
        }
        return { image, scale };
    }

    function imageUrl(imageData) {
        const canvas = document.createElement('canvas');
        canvas.width = imageData.width;
        canvas.height = imageData.height;
        canvas.getContext('2d').putImageData(imageData, 0, 0);
        return canvas.toDataURL('image/png');
    }

    /** Тот же PNG в Worker. Нет OffscreenCanvas: картинка уходит как есть, её сожмёт главный поток. */
    async function workerImageUrl(imageData) {
        if (typeof OffscreenCanvas !== 'function') return imageData;
        const canvas = new OffscreenCanvas(imageData.width, imageData.height);
        canvas.getContext('2d').putImageData(imageData, 0, 0);
        const blob = await canvas.convertToBlob({ type: 'image/png' });
        return new FileReaderSync().readAsDataURL(blob);
    }

    function listenInWorker() {
        self.onmessage = async ({ data: { width, height, specularDensity, mapDensity } }) => {
            try {
                const baked = { specular: await workerImageUrl(bakeSpecular(width, height, specularDensity)) };
                if (mapDensity) {
                    const { image, scale } = bakeDisplacement(width, height, mapDensity);
                    baked.map = await workerImageUrl(image);
                    baked.scale = scale;
                }
                self.postMessage(baked);
            } catch (error) {
                self.postMessage({ failed: true });
            }
        };
    }

    /** Код Worker это текст функций выше: формулы живут в одном месте, отдельный файл не нужен. */
    let workerUrl = null;
    function bakerUrl() {
        if (!workerUrl) {
            const source = `'use strict';
                const IOR = ${IOR};
                const BEVEL = ${BEVEL};
                const SPECULAR = ${SPECULAR};
                const LIGHT_ANGLE = ${LIGHT_ANGLE};
                const MAP_MARGIN = ${MAP_MARGIN};
                const clamp01 = ${clamp01};
                const smoothstep = ${smoothstep};
                ${capsuleDistance}
                ${surfaceAt}
                ${bakeSpecular}
                ${bakeDisplacement}
                ${workerImageUrl}
                (${listenInWorker})();`;
            workerUrl = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
        }
        return workerUrl;
    }

    /** То же на главном потоке, если Worker не запустился. */
    function bakeHere({ width, height, specularDensity, mapDensity }) {
        const baked = { specular: bakeSpecular(width, height, specularDensity) };
        if (mapDensity) {
            const { image, scale } = bakeDisplacement(width, height, mapDensity);
            baked.map = image;
            baked.scale = scale;
        }
        return baked;
    }

    /** Считает обе картинки и отдаёт их адресами в done. */
    function bake(job, done) {
        const finish = ({ specular, map, scale }) => done({
            specular: typeof specular === 'string' ? specular : imageUrl(specular),
            map: map && typeof map !== 'string' ? imageUrl(map) : map,
            scale,
        });
        let worker = null;
        const fallback = () => {
            worker?.terminate();
            finish(bakeHere(job));
        };
        try {
            worker = new Worker(bakerUrl());
        } catch (error) {
            fallback();
            return;
        }
        worker.onmessage = ({ data }) => {
            if (data.failed) {
                fallback();
                return;
            }
            worker.terminate();
            finish(data);
        };
        worker.onerror = fallback;
        worker.postMessage(job);
    }

    const STORAGE_KEY = 'advance-iris.glass';

    /** Картинка зависит только от размера, плотности, констант и самих формул: это и есть её ключ. */
    function bakeId({ width, height, specularDensity, mapDensity }) {
        let formulas = 0;
        for (const char of `${capsuleDistance}${surfaceAt}${bakeSpecular}${bakeDisplacement}`) {
            formulas = (formulas * 31 + char.charCodeAt(0)) | 0;
        }
        return [width, height, specularDensity, mapDensity, IOR, BEVEL, SPECULAR, LIGHT_ANGLE, MAP_MARGIN, formulas].join();
    }

    function loadBaked(id) {
        try {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
            return saved?.id === id ? saved : null;
        } catch (error) {
            return null;
        }
    }

    function saveBaked(id, baked) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({ id, ...baked }));
        } catch (error) {
            // Хранилище недоступно: при следующем открытии посчитается заново
        }
    }

    /** Движок определяется по адресу, а не по CSS.supports: WebKit отвечает так же, но ведёт себя иначе. */
    function isChromium() {
        const agent = navigator.userAgent;
        return /Chrome\/\d+/.test(agent) && !/CriOS|FxiOS|Firefox/.test(agent);
    }

    /**
     * backdrop-filter с SVG-фильтром работает только в Chromium, в WebKit он ломает и обычное размытие.
     * На телефонах только для сильных устройств: фильтр считается на каждый кадр прокрутки.
     */
    function canRefract() {
        if (!isChromium()) return false;
        const agent = navigator.userAgent;
        const reported = agent.match(/Telegram-Android\/[^(]*\([^)]*;\s*(LOW|AVERAGE|HIGH)\)/i);
        if (reported) return reported[1].toUpperCase() === 'HIGH';
        if (/Android/i.test(agent)) {
            return (navigator.deviceMemory || 4) >= 4 && (navigator.hardwareConcurrency || 4) >= 6;
        }
        return true;
    }

    /**
     * Адрес блика лежит отдельным правилом, а не переменной на капсуле: переменная наследуется, и каждый пересчёт
     * стиля при нажатии разбирал бы строку на десятки килобайт и перерисовывал кромку заново.
     */
    function applySpecular(url) {
        let rule = document.getElementById('tab-glass-specular');
        if (!rule) {
            rule = document.createElement('style');
            rule.id = 'tab-glass-specular';
            document.head.appendChild(rule);
        }
        rule.textContent = `.tab-capsule.has-glass::after { background-image: url("${url}"); }`;
    }

    /**
     * В Chromium фильтр лежит на отдельном пустом слое, а не на капсуле: всё, что рисует сам элемент с фильтром,
     * входит в его проход рендера. С тенью капсулы проход втрое больше по площади, подложка лишний
     * рисунок в нём же. Поэтому тень остаётся у капсулы, а подложка ложится отдельно, над фильтром.
     */
    function addFilterLayer(capsule) {
        if (capsule.classList.contains('has-filter-layer')) return;
        const part = (name) => {
            const element = document.createElement('span');
            element.className = name;
            element.setAttribute('aria-hidden', 'true');
            return element;
        };
        capsule.prepend(part('tab-glass-layer'), part('tab-glass-tint'));
        capsule.classList.add('has-filter-layer');
    }

    /**
     * Фильтр в том же порядке, что шейдер: матовое размытие, смещение кромки и насыщенность.
     * Слой шире капсулы: backdrop-filter видит только то, что под его элементом, а кромке нужно и то,
     * что снаружи. Смещение и насыщенность нужны только на самой капсуле: остальное всё равно обрежет clip-path.
     */
    function applyRefraction(capsule, width, height, map, scale) {
        const fullWidth = width + REACH * 2;
        const fullHeight = height + REACH * 2;
        const onCapsule = `x="${REACH}" y="${REACH}" width="${width}" height="${height}"`;

        let holder = document.getElementById('tab-glass-holder');
        if (!holder) {
            holder = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            holder.id = 'tab-glass-holder';
            holder.setAttribute('class', 'svg-sprite');
            holder.setAttribute('aria-hidden', 'true');
            document.body.appendChild(holder);
        }
        holder.innerHTML = `
            <filter id="tab-glass" x="0" y="0" width="${fullWidth}" height="${fullHeight}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
                <feImage href="${map}" x="${REACH - MAP_MARGIN}" y="${REACH - MAP_MARGIN}" width="${width + MAP_MARGIN * 2}" height="${height + MAP_MARGIN * 2}" preserveAspectRatio="none" result="map"/>
                <feGaussianBlur in="SourceGraphic" stdDeviation="${FROST}" result="frost"/>
                <feDisplacementMap ${onCapsule} in="frost" in2="map" scale="${scale}" xChannelSelector="R" yChannelSelector="G" result="bent"/>
                <feColorMatrix ${onCapsule} in="bent" type="saturate" values="${VIBRANCY}"/>
            </filter>
        `;

        const layer = capsule.querySelector('.tab-glass-layer');
        capsule.style.setProperty('--glass-reach', `${REACH}px`);
        layer.style.setProperty('backdrop-filter', 'url(#tab-glass)');
        layer.style.setProperty('-webkit-backdrop-filter', 'url(#tab-glass)');
        capsule.classList.add('has-refraction');
    }

    /**
     * Под пальцем капсула чуть набухает и светлеет, как стекло в glass.html. Закончившаяся анимация появления
     * остаётся на элементе, и из-за неё переход того же transform идёт на главном потоке, поэтому она снимается.
     */
    function attachPress(capsule) {
        Promise.allSettled((capsule.getAnimations?.() ?? []).map((item) => item.finished))
            .then(() => capsule.classList.add('is-settled'));
        const release = () => capsule.classList.remove('is-pressed');
        capsule.addEventListener('pointerdown', (event) => {
            const box = capsule.getBoundingClientRect();
            capsule.style.setProperty('--press-x', `${event.clientX - box.left}px`);
            capsule.style.setProperty('--press-y', `${event.clientY - box.top}px`);
            capsule.classList.add('is-pressed');
        }, { passive: true });
        window.addEventListener('pointerup', release, { passive: true });
        window.addEventListener('pointercancel', release, { passive: true });
    }

    window.IrisGlass = {
        attach(capsule) {
            if (!capsule || window.matchMedia('(prefers-reduced-transparency: reduce)').matches) return;
            const refract = canRefract();
            let bakedWidth = 0;
            let bakedHeight = 0;
            let lastJob = 0;

            const render = () => {
                const width = capsule.offsetWidth;
                const height = capsule.offsetHeight;
                if (!width || !height || (width === bakedWidth && height === bakedHeight)) return;
                bakedWidth = width;
                bakedHeight = height;

                const pixels = window.devicePixelRatio || 1;
                const job = ++lastJob;
                const settings = { width, height, specularDensity: Math.min(pixels, 3), mapDensity: refract ? MAP_DENSITY : 0 };
                const apply = ({ specular, map, scale }) => {
                    // Пока шёл расчёт, капсула сменила размер: нужен уже следующий
                    if (job !== lastJob) return;
                    applySpecular(specular);
                    capsule.classList.add('has-glass');
                    if (isChromium()) addFilterLayer(capsule);
                    if (map) applyRefraction(capsule, width, height, map, scale);
                };

                const id = bakeId(settings);
                const saved = loadBaked(id);
                if (saved) {
                    apply(saved);
                    return;
                }
                bake(settings, (baked) => {
                    saveBaked(id, baked);
                    apply(baked);
                });
            };

            render();
            if (typeof ResizeObserver === 'function') new ResizeObserver(render).observe(capsule);
            attachPress(capsule);
        },
    };
})();
