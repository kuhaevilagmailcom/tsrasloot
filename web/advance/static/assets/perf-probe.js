/**
 * Замер на настоящем телефоне. Грузится только по разрешению сервера, см. perf_probe в /api/auth/verify: обычным игрокам файл не нужен.
 * Считает интервалы кадров и причины долгих кадров по сценам и раз в 10 с отправляет сводку на /api/perf/report, в журнале это строка PERF.
 * Главный поток объясняют Long Animation Frames и время от кадра до первой задачи после него. Видеочипа страница не видит: опоздавший кадр при свободном
 * главном потоке значит компоновку или видеочип.
 * Цикл кадров сам будит главный поток каждый кадр: это чуть хуже настоящего покоя, зато интервалы видны и в анимациях на компоновщике.
 * Рыбалка называет сцену сама: fishing:<3d|2d>:<фаза ядра FishingScene>, начало борьбы и вылет улова отдельно. Её числа (время кадра ядра, кадры покоя, время
 * видеочипа, вода и холст) сцена копит у себя и отдаёт готовым объектом из scene.meter(): счётчик зовёт его при смене сцены и перед отправкой, а не
 * в кадре. Замер у сцены включается первым вызовом, поэтому без счётчика его нет вовсе.
 */
(() => {
    const FLUSH_MS = 10000;
    const SCENE_EVERY_MS = 100;
    const SAMPLE_EVERY_MS = 1000;
    const GAP_MS = 50;              // короче Long Animation Frames не сообщает, причину такого кадра даёт замер главного потока
    const STEP_WINDOW = 120;        // за сколько кадров обновляется оценка периода экрана
    const LATE_SHARE = 1.5;         // кадр опоздал, если интервал больше периода экрана во столько раз
    const MAX_INTERVAL_MS = 250;
    const MAX_GAP_MS = 2000;        // дольше это пауза приложения, а не кадр
    const MAX_SCENES = 16;          // у партии рыбалки десять своих сцен; строка журнала и при шестнадцати полных сценах короче 16 КБ
    const TOP_SCRIPTS = 5;
    const MAJOR_EVENT_MS = 900;     // столько длится сам взрыв: дальше на экране уже итог партии
    const FINALE_EVENT_MS = 3000;
    const PHASE_EVENT_MS = 1000;    // первая секунда фазы Башни: смена размера поля и панелей отдельно от покоя
    const STRIKE_EVENT_MS = 1500;   // начало борьбы в рыбалке: рыба и натянутая снасть в кадре впервые
    const REVEAL_EVENT_MS = 1500;   // вылет улова в рыбалке: после него на панель встаёт итог и возвращается форма ставки, это уже сцена shown
    const VERSION = new URL(document.currentScript.src).searchParams.get('v');

    let app = null;
    let scenes = new Map();
    let gaps = [];
    let spans = [];
    let sceneLog = [];
    let current = 'старт';
    let sceneAt = 0;
    let sampleAt = 0;
    let last = null;
    let seq = 0;
    let device = null;
    let eventKey = '';
    let eventAt = 0;
    let step = 0;
    let stepSeen = 0;
    const stepHist = new Uint16Array(MAX_INTERVAL_MS + 1);
    let frameAt = 0;
    let mainMs = 0;
    let lake = null;                // сцена рыбалки, у которой включён замер
    let lakeFits = [];              // смены размера поля рыбалки за сводку
    let longs = [];                 // долгие кадры рыбалки за сводку, см. keepLong
    let lakeNow = null;             // вид, вода и холст рыбалки на последнем чтении: уходят в сводку один раз на все сцены

    function newScene() {
        return {
            ms: 0,
            frames: 0,
            hist: new Uint16Array(MAX_INTERVAL_MS + 1),
            main: [0, 0],
            free: [0, 0],
            work: 0,
            loaf: { n: 0, ms: 0, block: 0, script: 0, style: 0, forced: 0, wait: 0 },
            scripts: new Map(),
            tap: [0, 0],
            dom: 0,
            anims: 0,
            fish: null,
        };
    }

    function sceneData(name) {
        let scene = scenes.get(name);
        if (!scene) {
            if (scenes.size >= MAX_SCENES && !scenes.has('другое')) name = 'другое';
            scene = scenes.get(name) || newScene();
            scenes.set(name, scene);
        }
        return scene;
    }

    /** Момент внутри экрана держится своё время, потом сцена говорит, что он прошёл. */
    function moment(key, now, lasts) {
        if (eventKey !== key) {
            eventKey = key;
            eventAt = now;
        }
        return now - eventAt < lasts;
    }

    function readScene(now) {
        const route = app.currentRoute || 'старт';
        const game = app.currentGame;
        const parts = [route];
        // Рыбалка: вид и фаза ядра сцены, а не панели. Сцена отвечает полями, страница для этого не читается
        const water = route === 'fishing' ? game?.scene : null;
        if (water?.phase) {
            if (water !== lake) {
                lake = water;
                takeLake();
            }
            parts.push(water.kind || 'нет', water.phase);
            if (water.phase === 'fighting') {
                if (moment('strike', now, STRIKE_EVENT_MS)) parts.push('подсечка');
            } else if (water.phase === 'shown') {
                if (moment('reveal', now, REVEAL_EVENT_MS)) parts.push('вылет');
            } else {
                eventKey = '';
            }
            return parts.join(':');
        }
        lake = null;
        // Башня у админа идёт на холсте, а до его готовности и при отказе на DOM: журнал разделяет варианты
        const render = route === 'tower' && document.querySelector('[data-render]')?.dataset.render;
        if (render) parts.push(render);
        const phase = game?.phase ?? game?.state?.phase ?? game?.gameState?.phase ?? document.querySelector('[data-phase]')?.dataset.phase;
        if (phase) parts.push(phase);

        if (route === 'mines' && document.querySelector('.mines-grid-section.is-blast')) {
            const how = game?._blastBook ? 'кадры' : game?._blastAnim ? 'стикер' : 'без-стикера';
            parts.push(moment('blast', now, MAJOR_EVENT_MS) ? `взрыв-${how}` : 'после-взрыва');
            return parts.join(':');
        }
        const finale = route === 'tower' && document.querySelector('[data-finale]')?.dataset;
        if (finale) {
            parts.push(moment('finale', now, FINALE_EVENT_MS) ? `финал-${finale.finale}` : 'после-финала');
            return parts.join(':');
        }
        if (route === 'tower' && phase) {
            if (moment(phase, now, PHASE_EVENT_MS)) parts.push('переход');
            return parts.join(':');
        }
        eventKey = '';
        return parts.join(':');
    }

    /**
     * Числа рыбалки за время с прошлого чтения уходят сцене журнала, которая шла до сих пор. Первое чтение включает замер у сцены.
     * Зовётся при смене сцены и перед отправкой, объект сцена отдаёт один и тот же: в кадре ничего не читается и не создаётся.
     */
    function takeLake() {
        if (!lake || !lake.mounted || typeof lake.meter !== 'function') return;
        let read = null;
        try {
            read = lake.meter();
        } catch (error) {
            return;
        }
        const view = read.view;
        const timed = Array.isArray(view?.gpu);
        lakeNow = { kind: read.kind, falls: read.falls };
        if (read.fell) lakeNow.fell = read.fell;
        if (view) {
            lakeNow.ratio = view.ratio;
            lakeNow.canvas = `${view.canvas[0]}x${view.canvas[1]}`;
            if (view.lite !== undefined) lakeNow.lite = view.lite;
            if (view.water !== undefined) {
                lakeNow.water = view.water;
                lakeNow.drops = view.drops;
                lakeNow.frugal = view.frugal;
                lakeNow.smooth = view.smooth;
                lakeNow.gpu = timed ? 'есть' : 'нет';
            }
            // Вход в игру и смены размера поля за сводку, как их отдал рендерер: см. meter в fishing-scene3d.js
            if (view.start) lakeNow.start = view.start.slice();
            if (view.fits) lakeFits = lakeFits.concat(view.fits).slice(-12);
        }
        if (!read.frames && !read.fit?.[0]) return;
        const scene = sceneData(current);
        const fish = scene.fish || (scene.fish = { n: 0, idle: 0, sum: 0, worst: 0, gpu: [0, 0, 0], draw: null, fit: null });
        // Смены размера поля: счёт и самая долгая по шагам, как их отдала сцена
        if (read.fit?.[0]) {
            const count = (fish.fit ? fish.fit[0] : 0) + read.fit[0];
            if (!fish.fit || read.fit[1] >= fish.fit[1]) fish.fit = read.fit.slice();
            fish.fit[0] = count;
        }
        if (!read.frames) return;
        fish.n += read.frames;
        fish.idle += read.idle;
        fish.sum += read.paint[0] * read.frames;
        fish.worst = Math.max(fish.worst, read.paint[1]);
        if (timed) {
            fish.gpu[0] += view.gpu[0] * view.gpu[2];
            fish.gpu[1] = Math.max(fish.gpu[1], view.gpu[1]);
            fish.gpu[2] += view.gpu[2];
        }
        if (view?.calls) fish.draw = [view.calls, view.tris];
    }

    function sceneOf(time) {
        for (let i = sceneLog.length - 1; i >= 0; i--) {
            if (sceneLog[i].at <= time) return sceneLog[i].name;
        }
        return current;
    }

    function tick(now) {
        requestAnimationFrame(tick);
        if (now - sceneAt >= SCENE_EVERY_MS) {
            sceneAt = now;
            const name = readScene(now);
            if (name !== current) {
                takeLake();
                current = name;
                sceneLog.push({ at: now, name });
            }
        }
        if (last !== null) {
            const passed = now - last;
            if (!document.hidden && passed < MAX_GAP_MS) {
                const scene = sceneData(current);
                scene.ms += passed;
                scene.frames += 1;
                scene.work += mainMs;
                scene.hist[Math.min(MAX_INTERVAL_MS, Math.round(passed))] += 1;

                // Период экрана это самый частый интервал, а не самый короткий: отметки кадров дрожат
                stepHist[Math.min(MAX_INTERVAL_MS, Math.round(passed))] += 1;
                stepSeen += 1;
                if (stepSeen >= STEP_WINDOW) {
                    step = stepHist.indexOf(Math.max(...stepHist));
                    stepHist.fill(0);
                    stepSeen = 0;
                }

                if (step && passed < GAP_MS && passed > step * LATE_SHARE) {
                    const kind = mainMs >= passed / 2 ? 'main' : 'free';
                    scene[kind][0] += 1;
                    scene[kind][1] += passed;
                }
                if (passed >= GAP_MS) {
                    gaps.push({ from: last, to: now, scene: current, mainMs });
                    // Кадр уже закончен, стили чистые: подсчёт ничего не пересчитывает
                    if (now - sampleAt >= SAMPLE_EVERY_MS) {
                        sampleAt = now;
                        scene.dom = Math.max(scene.dom, document.getElementsByTagName('*').length);
                        scene.anims = Math.max(scene.anims, document.getAnimations().length);
                    }
                }
            }
        }
        last = now;
        // Задача из очереди выполнится после отрисовки этого кадра: время до неё и есть работа главного потока над кадром
        frameAt = performance.now();
        clock.port2.postMessage(0);
    }

    /** Долгий кадр рыбалки целиком: сцена, длина, когда началась отрисовка и раскладка, скрипты «кто:длина:принудительная раскладка@начало». Всё в мс от начала кадра. */
    function keepLong(entry, name) {
        if (longs.length >= 24) return;
        const at = value => (value ? round(value - entry.startTime) : -1);
        const scripts = (entry.scripts || []).map((script) => {
            const file = (script.sourceURL || '').split('?')[0].split('/').pop() || 'страница';
            const who = `${file}:${script.sourceFunctionName || script.invoker || '?'}`.slice(0, 48);
            return `${who}:${round(script.duration)}:${round(script.forcedStyleAndLayoutDuration || 0)}@${at(script.startTime)}`;
        });
        longs.push([name, round(entry.duration), at(entry.renderStart), at(entry.styleAndLayoutStart), scripts.slice(0, 5)]);
    }

    function onLongFrames(entries) {
        for (const entry of entries) {
            const end = entry.startTime + entry.duration;
            const name = sceneOf(entry.startTime);
            if (name.startsWith('fishing') && entry.entryType !== 'longtask') keepLong(entry, name);
            const scene = sceneData(name);
            const { loaf } = scene;
            const blocked = entry.blockingDuration || 0;
            const styled = entry.styleAndLayoutStart ? end - entry.styleAndLayoutStart : 0;
            let scripted = 0;
            loaf.n += 1;
            loaf.ms += entry.duration;
            loaf.block += blocked;
            loaf.style += styled;
            for (const script of entry.scripts || []) {
                scripted += script.duration;
                loaf.script += script.duration;
                loaf.forced += script.forcedStyleAndLayoutDuration || 0;
                const file = (script.sourceURL || '').split('?')[0].split('/').pop() || 'страница';
                const key = `${file}:${script.sourceFunctionName || script.invoker || '?'}`.slice(0, 80);
                scene.scripts.set(key, (scene.scripts.get(key) || 0) + script.duration);
            }
            // Долгий кадр без работы внутри: главный поток свободен и ждёт новый кадр от компоновщика, эта пауза не его вина
            const busy = entry.entryType === 'longtask' ? entry.duration : Math.max(blocked, scripted, styled);
            loaf.wait += Math.max(0, entry.duration - busy);
            if (busy >= entry.duration / 2) spans.push([entry.startTime, end]);
        }
    }

    function onEvents(entries) {
        for (const entry of entries) {
            if (entry.name !== 'click' && entry.name !== 'pointerdown') continue;
            const { tap } = sceneData(sceneOf(entry.startTime));
            tap[0] += 1;
            tap[1] = Math.max(tap[1], entry.duration);
        }
    }

    /** Кадр опоздал: занят был главный поток, если большую часть паузы шёл долгий кадр или работа над прошлым кадром. Иначе ждали компоновку или видеочип. */
    function sortGaps() {
        for (const { from, to, scene, mainMs: work } of gaps) {
            const shared = spans.reduce((sum, [start, end]) => sum + Math.max(0, Math.min(end, to) - Math.max(start, from)), 0);
            const kind = Math.max(shared, work) >= (to - from) / 2 ? 'main' : 'free';
            const data = sceneData(scene);
            data[kind][0] += 1;
            data[kind][1] += to - from;
        }
        gaps = [];
        spans = [];
    }

    function percentile(hist, frames, share) {
        const need = frames * share;
        let seen = 0;
        for (let i = 0; i < hist.length; i++) {
            seen += hist[i];
            if (seen >= need) return i;
        }
        return hist.length - 1;
    }

    const round = (value) => Math.round(value);

    function summarize(scene) {
        const { hist, frames } = scene;
        let step = 0;
        let late33 = 0;
        for (let i = 1; i < hist.length; i++) {
            if (hist[i] > hist[step]) step = i;
            if (i > 33) late33 += hist[i];
        }
        let late = 0;
        for (let i = Math.ceil(step * 1.5) + 1; i < hist.length; i++) late += hist[i];
        const top = [...scene.scripts.entries()]
            .sort((a, b) => b[1] - a[1])
            .slice(0, TOP_SCRIPTS)
            .map(([name, ms]) => [name, round(ms)]);
        const { fish } = scene;
        const tenths = (value) => Math.round(value * 10) / 10;
        const fine = (value) => Math.round(value * 100) / 100;
        return {
            ms: round(scene.ms),
            fps: scene.ms ? round(frames / scene.ms * 1000) : 0,
            step,
            p50: percentile(hist, frames, 0.5),
            p95: percentile(hist, frames, 0.95),
            p99: percentile(hist, frames, 0.99),
            late,
            over33: late33,
            main: [scene.main[0], round(scene.main[1])],
            free: [scene.free[0], round(scene.free[1])],
            work: frames ? Number((scene.work / frames).toFixed(1)) : 0,
            loaf: Object.fromEntries(Object.entries(scene.loaf).map(([key, value]) => [key, round(value)])),
            top,
            tap: [scene.tap[0], round(scene.tap[1])],
            dom: scene.dom,
            anims: scene.anims,
            // Рыбалка: кадры ядра сцены и сколько из них редкие кадры покоя, время кадра ядра [среднее, худшее], время видеочипа на кадр
            // [среднее, худшее, замеров], вызовы отрисовки и треугольники последнего кадра. Без данных полей нет
            fish: fish ? {
                n: fish.n,
                idle: fish.idle,
                paint: [fish.n ? fine(fish.sum / fish.n) : 0, tenths(fish.worst)],
                gpu: fish.gpu[2] ? [fine(fish.gpu[0] / fish.gpu[2]), tenths(fish.gpu[1]), fish.gpu[2]] : undefined,
                draw: fish.draw || undefined,
                // Смены размера поля: [сколько, самая долгая целиком, из неё чтение размеров, resize рендерера, кадр в том же шаге], мс
                fit: fish.fit || undefined,
            } : undefined,
        };
    }

    function readRenderer() {
        try {
            const gl = document.createElement('canvas').getContext('webgl');
            const info = gl?.getExtension('WEBGL_debug_renderer_info');
            const renderer = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER);
            gl?.getExtension('WEBGL_lose_context')?.loseContext();
            return String(renderer ?? 'нет WebGL').slice(0, 120);
        } catch (error) {
            return 'ошибка';
        }
    }

    function readDevice() {
        const agent = navigator.userAgent;
        return {
            renderer: readRenderer(),
            agent: agent.slice(0, 220),
            perfClass: agent.match(/\b(LOW|AVERAGE|HIGH)\)/)?.[1] || null,
            perfLow: Boolean(app.perfLow),
            dpr: window.devicePixelRatio,
            screen: `${screen.width}x${screen.height}`,
            view: `${window.innerWidth}x${window.innerHeight}`,
            cores: navigator.hardwareConcurrency || null,
            memory: navigator.deviceMemory || null,
            telegram: app.tg?.version || null,
            platform: app.tg?.platform || null,
            refraction: Boolean(document.querySelector('.has-refraction')),
        };
    }

    function flush(keepalive = false) {
        if (!scenes.size) return;
        takeLake();
        sortGaps();
        const report = { v: VERSION, seq, scenes: {} };
        scenes.forEach((scene, name) => {
            if (scene.frames || scene.loaf.n) report.scenes[name] = summarize(scene);
        });
        scenes = new Map();
        sceneLog = sceneLog.slice(-1);
        if (!Object.keys(report.scenes).length) return;
        if (!seq) report.device = device;
        if (lakeNow) report.fishing = lakeNow;
        if (lakeNow && lakeFits.length) lakeNow.fits = lakeFits;
        lakeNow = null;
        lakeFits = [];
        // Четыре самых долгих кадра рыбалки за сводку, см. keepLong
        if (longs.length) report.long = longs.sort((a, b) => b[1] - a[1]).slice(0, 4);
        longs = [];
        const heap = performance.memory?.usedJSHeapSize;
        if (heap) report.heapMb = round(heap / 1048576);
        seq += 1;
        fetch('/api/perf/report', {
            method: 'POST',
            keepalive,
            headers: { 'Content-Type': 'application/json', Authorization: `TelegramWebApp ${app.tg.initData}` },
            body: JSON.stringify({ data: report }),
        }).catch(() => {});
    }

    function observe(type, options, handle) {
        if (!PerformanceObserver.supportedEntryTypes?.includes(type)) return null;
        const observer = new PerformanceObserver(list => handle(list.getEntries()));
        observer.observe({ type, ...options });
        return observer;
    }

    const clock = new MessageChannel();
    clock.port1.onmessage = () => {
        mainMs = performance.now() - frameAt;
    };

    function start(target) {
        if (app) return;
        app = target;
        device = readDevice();
        const frames = observe('long-animation-frame', { buffered: true }, onLongFrames);
        observe('event', { durationThreshold: 40 }, onEvents);
        // Без Long Animation Frames, например в WebKit: остаются только причины короче, но хоть долгие задачи видны
        if (!frames) observe('longtask', { buffered: true }, onLongFrames);

        setInterval(() => flush(), FLUSH_MS);
        document.addEventListener('visibilitychange', () => {
            last = null;
            if (document.hidden) flush(true);
        });
        window.addEventListener('pagehide', () => flush(true));
        requestAnimationFrame(tick);
    }

    window.IrisPerfProbe = { start };
})();
