// =============================================
//  Улов «Рыбалки»: то, что на крючке, и то, что игрок видит в конце. Пока идёт борьба, это только тень в мутной воде:
//  игрок узнаёт, что поймал, лишь когда довёл улов до мостков и сервер назвал его. В конце улов показан целиком, с именем и множителем.
//  Сейчас это заглушка: тёмное пятно с хвостом и простые силуэты. Это часть вида 2D: «сцена» в этой шапке это рендерер
//  FishingRender2D из fishing-scene2d.js, он рисует удилище и леску и зовёт этот модуль. Механику и шкалу ведёт ядро, fishing-scene.js,
//  озеро рисует fishing-water.js. В виде 3D улов показывает сам рендерер 3D, этот файл там не участвует. Уточка, главный приз, это фирменная утка продукта: стикеры Telegram в assets/tgs, см. devtools/TASTE.md.
//
//  Сцена создаёт один new FishingCatch() на экран игры и зовёт его сама. Нет класса или метод бросил ошибку:
//  сцена рисует простое пятно и подпись и больше этот модуль не зовёт.
//
//  ── Что зовёт сцена ──
//  resize(view)                      при входе и смене размера поля, высота поля меняется и посреди игры. Здесь собирается всё тяжёлое.
//                                    Повторный вызов с теми же размерами ничего не пересобирает
//  event(name, detail)               событие игры, тот же список, что в шапке fishing-water.js. Рисовать здесь нельзя, только запомнить
//  paintHooked(ctx, view, hooked)    то, что на крючке, на верхний холст: под леску и удилище, над живым слоем озера. Зовётся в каждом
//                                    кадре с подсечки и до показа улова, а после обрыва ещё полсекунды, пока тень уходит.
//                                    Вернуть true, если своя анимация ещё не кончилась
//  paintReveal(ctx, view, reveal)    улов в конце на верхний холст, поверх всего, кроме шкалы. Зовётся в каждом кадре показа и потом
//                                    при каждой перерисовке: улов лежит на поле, пока игрок не начал новый заброс.
//                                    Вернуть true, если своя анимация ещё не кончилась; в покое false, иначе кадры не остановятся
//  destroy()                         экран закрыт: отдать память
//
//  ── view ──
//  Тот же объект, что получает FishingWater, описан в шапке fishing-water.js: width, height, dpr, corner, surface, bed, pier, land,
//  spots, lite, still, colors, redraw().
//
//  ── hooked в paintHooked ──
//  x, y        точка крючка в точках CSS холста: сюда приходит леска, это рот рыбы или место, за которое зацеплен предмет
//  line        угол от крючка к кончику удилища, радианы, оси холста (y вниз)
//  heading     куда смотрит улов, радианы: в покое к удилищу, его тянут за губу; на рывке разворачивается от берега
//  away        от 0 до 1: насколько улов сейчас развёрнут от берега, уже сглажено
//  wiggle      фаза хвоста, радианы: растёт тем быстрее, чем сильнее улов бьётся
//  phase       'hooked' подсекли, ответа сервера ещё нет; 'fighting' борьба; 'landed' улов у мостков, ждёт показа; 'lost' сорвался
//  grade       класс улова ключом FISHING_GRADES ('small', 'medium', 'large', 'trophy'; в запасе 'junk' и 'legend'), до ответа сервера null
//  power       сила класса от 0 до 1, до ответа сервера null
//  mode        что улов делает: 'open' первые полсекунды, 'calm' отдыхает, 'warn' готовит рывок, 'run' бросок, 'jerk' серия ударов,
//              'spent' выдохся, 'dead' не сопротивляется
//  activity    от 0 до 1: с какой долей своей силы тянет сейчас
//  stamina     от 1 до 0: сколько сил осталось
//  tension     натяжение лески от 0 до 1
//  dist        сколько лески до мостков, от 1 до 0
//  murk        от 0 до 1: насколько улов скрыт водой. У мостков около 0,3, на глубине 1. Чем больше, тем меньше должно быть видно
//  gone        от 0 до 1: улов сорвался и уходит, на 1 его не видно. В борьбе 0
//  now, dt     время кадра в мс и секунд с прошлого кадра
//
//  ── reveal в paintReveal ──
//  catch       улов с сервера как есть: { id, name, multiplier, class }. id: boot, gudgeon, perch, crucian, bream, pike, catfish, duck,
//              список может вырасти, незнакомый id должен получить общий рисунок. Сам список в config.depths[].catches
//  result      'landed' вытащил или 'lost' сорвалось: catch приходит в обоих случаях, во втором это то, что ушло
//  share       от 0 до 1: показ идёт 900 мс, дальше всегда 1. При still и после скрытия вкладки сразу 1
//  x, y        место у мостков на кромке воды, откуда улов появляется
//  box         { x, y, width, height }: место под карточку улова, под кромкой воды правее мостков. Считается от ширины поля
//              и привязано к его верху: посреди показа поле становится ниже, панель возвращает форму ставки, а карточка стоит.
//              На 390×844 это 221×141 точек, на 320×568 177×113. За box вниз не выходить: после итога под ним может быть дно
//  now, dt     время кадра в мс и секунд с прошлого кадра
//  Панель под полем показывает сумму, когда share дошёл до 0,45: к этому моменту улов должен быть узнаваем.
//
//  ── Что нельзя ──
//  До показа улова выдавать, что на крючке: тень одна и та же для любого улова одного класса, а лучше для любого вообще.
//  По руке класс понятен и так, это требование пользователя: «Сам улов игрок видит только в конце».
//  Менять размер холста, хранить ctx между вызовами, заводить свой requestAnimationFrame и таймеры: такт один, у сцены.
//  Сцена оборачивает каждый вызов в save и restore. Тени и размытия контекста (shadowBlur, filter) и новые градиенты в paintHooked
//  не использовать: он идёт в каждом кадре борьбы. Подписи рисуй шрифтом приложения:
//  getComputedStyle(document.documentElement).getPropertyValue('--font'), веса 400 и 500, множитель через app.formatMultiplier.
//  Имена верхнего уровня только с приставкой FISHING_CATCH или FishingCatch: файлы игры делят одну область имён.
// =============================================

const FISHING_CATCH_LOOK = {
    shadow: '#082530',
    plate: 'rgba(8, 24, 32, 0.82)',
    plateEdge: 'rgba(255, 255, 255, 0.14)',
    // Краски силуэтов заглушки по id улова, прочее рисуется краской other
    inks: { boot: '#7a5a3c', duck: '#f6c42c', gudgeon: '#9fb3a6', perch: '#8fb46a', crucian: '#d2a04a', bream: '#b9c4cc', pike: '#6f9a5a', catfish: '#56636d' },
    other: '#9ab7c4',
};

class FishingCatch {
    constructor() {
        this.font = '';
    }

    resize() {
        this.font = getComputedStyle(document.documentElement).getPropertyValue('--font').trim() || 'sans-serif';
    }

    event() {}

    /** Тень на крючке: пятно с хвостом, одно и то же для любого улова. */
    paintHooked(ctx, view, hooked) {
        const size = Math.min(22, Math.max(13, view.width * 0.05));
        const surfaced = hooked.phase === 'landed';
        ctx.translate(hooked.x, hooked.y);
        ctx.rotate(hooked.heading);
        ctx.globalAlpha = (surfaced ? 0.85 : 0.8 - 0.45 * hooked.murk) * (1 - hooked.gone);
        ctx.fillStyle = FISHING_CATCH_LOOK.shadow;
        ctx.beginPath();
        ctx.ellipse(-size * 1.05, 0, size * 1.15, size * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        const wag = view.still ? 0 : Math.sin(hooked.wiggle) * (0.25 + 0.5 * hooked.activity);
        ctx.beginPath();
        ctx.moveTo(-size * 2, 0);
        ctx.lineTo(-size * 2.8, -size * 0.55 + size * wag);
        ctx.lineTo(-size * 2.8, size * 0.55 + size * wag);
        ctx.closePath();
        ctx.fill();
        return false;
    }

    /** Улов в конце: плашка посреди воды, на ней силуэт, имя и множитель. Сорвавшийся улов заглушка не рисует, о нём говорит панель. */
    paintReveal(ctx, view, reveal) {
        if (reveal.result !== 'landed') return false;
        const look = FISHING_CATCH_LOOK;
        const { box } = reveal;
        const prize = reveal.catch ?? {};
        const rise = 1 - (1 - Math.min(1, reveal.share / 0.6)) ** 3;
        const centre = { x: box.x + box.width / 2, y: box.y + box.height * 0.4 };
        const at = { x: reveal.x + (centre.x - reveal.x) * rise, y: reveal.y + (centre.y - reveal.y) * rise };
        const scale = 0.4 + 0.6 * rise;

        ctx.globalAlpha = rise;
        ctx.fillStyle = look.plate;
        ctx.strokeStyle = look.plateEdge;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect?.(box.x, box.y, box.width, box.height, 12);
        if (!ctx.roundRect) ctx.rect(box.x, box.y, box.width, box.height);
        ctx.fill();
        ctx.stroke();
        ctx.globalAlpha = 1;

        ctx.save();
        ctx.translate(at.x, at.y);
        ctx.scale(scale, scale);
        this._figure(ctx, prize, Math.min(box.width * 0.28, box.height * 0.3));
        ctx.restore();

        const shown = Math.max(0, Math.min(1, (reveal.share - 0.35) / 0.3));
        if (shown <= 0) return false;
        const host = typeof app !== 'undefined' ? app : null;
        const factor = Number(prize.multiplier);
        ctx.globalAlpha = shown;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = `rgb(${view.colors.text.join(', ')})`;
        ctx.font = `500 17px ${this.font}`;
        ctx.fillText(String(prize.name ?? 'Улов'), centre.x, box.y + box.height * 0.78);
        if (Number.isFinite(factor)) {
            ctx.font = `400 13px ${this.font}`;
            ctx.fillStyle = `rgba(${view.colors.text.join(', ')}, 0.7)`;
            ctx.fillText(factor > 0 ? String(host?.formatMultiplier?.(factor) ?? `${factor}×`) : 'без выплаты', centre.x, box.y + box.height * 0.78 + 19);
        }
        return false;
    }

    destroy() {}

    /** Силуэт заглушки вокруг начала координат: башмак, уточка или рыба своего цвета. */
    _figure(ctx, prize, size) {
        const look = FISHING_CATCH_LOOK;
        ctx.fillStyle = look.inks[prize.id] ?? look.other;
        ctx.beginPath();
        if (prize.id === 'boot') {
            ctx.moveTo(-size * 0.5, -size);
            ctx.lineTo(size * 0.1, -size);
            ctx.lineTo(size * 0.1, size * 0.2);
            ctx.quadraticCurveTo(size, size * 0.2, size, size * 0.8);
            ctx.lineTo(-size * 0.5, size * 0.8);
            ctx.closePath();
            ctx.fill();
            return;
        }
        if (prize.id === 'duck') {
            ctx.ellipse(0, size * 0.25, size, size * 0.62, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(size * 0.55, -size * 0.45, size * 0.45, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#fa9016';
            ctx.beginPath();
            ctx.ellipse(size * 1.05, -size * 0.38, size * 0.26, size * 0.13, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#111111';
            ctx.beginPath();
            ctx.arc(size * 0.66, -size * 0.55, size * 0.08, 0, Math.PI * 2);
            ctx.fill();
            return;
        }
        ctx.ellipse(size * 0.15, 0, size, size * 0.46, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-size * 0.7, 0);
        ctx.lineTo(-size * 1.4, -size * 0.5);
        ctx.lineTo(-size * 1.4, size * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#111111';
        ctx.beginPath();
        ctx.arc(size * 0.75, -size * 0.1, size * 0.07, 0, Math.PI * 2);
        ctx.fill();
    }
}
