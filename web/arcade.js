const games = {
  orbit: ['Орбита', 'Забери звёзды до потери сигнала', '#a8d7ff'],
  vault: ['Сейф', 'Открой сектора без ловушек', '#dcff69'],
  summit: ['Вершина', 'Выбирай маршрут на каждом ярусе', '#ffbc91'],
  pressure: ['Давление', 'Повышай давление и успей остановиться', '#fea7e1'],
  curling: ['Кёрлинг', 'Выбери мишень и запусти камень', '#a8f4dc'],
  tide: ['Прилив', 'Выбери глубину сигнала', '#c4afff']
};
const tg = window.Telegram?.WebApp;
const content = document.querySelector('#content');
const modal = document.querySelector('#deposit');
const alertBox = document.querySelector('#alert');
const number = new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 2});
let page = 'lobby', selected, round, busy = false, timerBusy = false;
tg?.ready();
tg?.expand();

async function api(url, body) {
  const options = {headers: {'X-Telegram-Init-Data': tg?.initData || ''}};
  if (body) {
    options.method = 'POST';
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.error || (response.status === 401 ? 'Откройте LOOT STARS из Telegram.' : 'Сервис временно недоступен.'));
  return data;
}

function balance(value) {
  document.querySelector('#balance').textContent = value;
}

function artwork(game) {
  return '<canvas class="art" width="360" height="270" data-art="' + game + '" aria-hidden="true"></canvas>';
}

function drawArt(container) {
  for (const canvas of container.querySelectorAll('canvas[data-art]')) {
    const game = canvas.dataset.art;
    const ctx = canvas.getContext('2d');
    const tint = games[game][2];
    ctx.scale(2, 2);
    ctx.translate(90, 68);
    const metal = ctx.createLinearGradient(-40, -42, 44, 58);
    metal.addColorStop(0, '#fff3ff');
    metal.addColorStop(.24, tint);
    metal.addColorStop(.62, '#59508a');
    metal.addColorStop(1, '#1b1934');
    function ellipse(x, y, rx, ry, fill, angle = 0) {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
    }
    function polygon(points, fill) {
      ctx.beginPath();
      points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ellipse(4, 44, 56, 12, '#100b2b70');
    const sparks = [[-53,-28,3],[-37,-52,2],[49,-37,4],[62,17,2],[-61,19,2]];
    for (const [x, y, size] of sparks) {
      polygon([[x,y-size*2],[x+size,y],[x,y+size*2],[x-size,y]], tint);
    }
    if (game === 'orbit') {
      ctx.rotate(-.43);
      const trail = ctx.createLinearGradient(-69, 0, 0, 0);
      trail.addColorStop(0, '#ad79ff00');
      trail.addColorStop(1, '#e1aeff');
      polygon([[-82,18],[-13,-11],[13,13],[-73,27]], trail);
      ellipse(12, 4, 48, 10, '#c392ff', -.2);
      ellipse(12, -9, 22, 16, '#9deaff');
      ellipse(12, -11, 16, 11, '#ddf7ff');
      ellipse(10, 4, 48, 7, metal, -.2);
      for (let x = -17; x <= 34; x += 16) ellipse(x, 8, 3, 2, '#fffccc');
    } else if (game === 'vault') {
      polygon([[-43,-20],[-11,-47],[46,-36],[49,23],[16,47],[-43,34]], metal);
      polygon([[-43,-20],[14,-12],[49,-36],[46,-36],[-11,-47]], '#defd9d');
      polygon([[14,-12],[49,-36],[49,23],[16,47]], '#50436c');
      ellipse(-12, 9, 18, 19, '#302747');
      ellipse(-12, 9, 12, 13, tint);
      ellipse(-12, 9, 4, 4, '#362749');
    } else if (game === 'summit') {
      polygon([[-60,43],[-17,-36],[3,-12],[23,-55],[59,42]], metal);
      polygon([[-17,-36],[-32,-9],[-18,-14],[-9,-7],[3,-12]], '#ffdede');
      polygon([[23,-55],[9,-26],[22,-33],[29,-18],[37,-18]], '#fff1d2');
      polygon([[23,-55],[35,43],[59,42]], '#b27289');
    } else if (game === 'pressure') {
      ellipse(0, 0, 41, 43, metal);
      ellipse(0, 0, 32, 34, '#272047');
      ctx.strokeStyle = '#ffc3ec';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(0, 0, 24, .82 * Math.PI, 2.15 * Math.PI); ctx.stroke();
      polygon([[-5,4],[16,-20],[4,7]], '#ffe8f9');
      ellipse(0, 3, 6, 6, tint);
    } else if (game === 'curling') {
      ellipse(4, 33, 59, 21, '#85daca', -.12);
      ellipse(5, 33, 43, 14, '#323d70', -.12);
      ellipse(5, 33, 27, 8, '#b8ffed', -.12);
      ellipse(-4, 4, 30, 21, metal, -.17);
      ellipse(-6, -6, 28, 12, '#b89fff', -.17);
      polygon([[-17,-12],[-4,-27],[12,-24],[10,-17],[-2,-16],[-8,-7]], '#f9fffd');
    } else {
      for (let i = 3; i >= 0; i--) {
        ellipse(0, 26 + i * 5, 53 - i * 6, 13 - i * 2, i % 2 ? '#725fe8' : '#89aaff');
      }
      polygon([[0,-47],[-24,-11],[-20,14],[1,24],[25,8],[21,-16]], metal);
      polygon([[0,-47],[1,24],[25,8],[21,-16]], '#8771dc');
      polygon([[0,-32],[-12,-11],[0,-4],[11,-12]], '#f5edff');
    }
  }
}

async function showWins(section) {
  if (!tg?.initData) return;
  try {
    const [hero, ...rows] = await api('/api/recent-wins');
    if (!hero || !section.isConnected) return;
    section.innerHTML = '<div class="win-feature"><div><strong>+' + number.format(hero.payout) +
      ' ★</strong><small>' + games[hero.game][0] + ' · ставка ' + number.format(hero.bet) + ' ★</small></div>' +
      artwork(hero.game) + '</div><ul class="history">' + rows.map(row =>
        '<li><b>' + games[row.game][0] + '</b><strong>+' + number.format(row.payout) +
        ' ★</strong></li>').join('') + '</ul>';
    drawArt(section);
  } catch {
    section.textContent = 'Лента выигрышей временно недоступна.';
  }
}

function lobby() {
  content.innerHTML = '<div class="hero"><p>Главная игра</p><h1>Выход на орбиту</h1>' +
    '<button class="primary" data-game="orbit">Открыть игру</button>' + artwork('orbit') +
    '</div><h2 class="lobby-heading">Игровой зал</h2><div class="grid">' +
    Object.entries(games).map(([id,[name, desc, color]]) =>
      '<button class="tile" data-game="' + id + '" style="--color:' + color + '">' + artwork(id) +
      '<b>' + name + '</b><small>' + desc + '</small></button>').join('') +
    '</div><h2 class="lobby-heading">Последние выигрыши</h2><div id="wins" class="panel wins">Здесь появятся выигрыши игроков.</div>';
  drawArt(content);
  showWins(content.querySelector('#wins'));
  if (round?.payout === null) {
    content.insertAdjacentHTML('afterbegin', '<button class="primary" data-game="' + round.game + '">Продолжить раунд</button>');
  }
}

function gameView() {
  const game = selected;
  const [name, desc] = games[game];
  const current = round?.game === game ? round : null;
  const active = current?.payout === null;
  let board = '<div class="game-art">' + artwork(game) + '</div>';
  if (game === 'vault') {
    board = '<div class="board">' + Array.from({length:25}, (_, i) => {
      const open = current?.opened.includes(i);
      return '<button aria-label="Сектор ' + (i + 1) + '" data-play="' + i + '" ' +
        (open || !active ? 'disabled' : '') + (open ? ' class="open">◆' : '>·') + '</button>';
    }).join('') + '</div>';
  }
  if (game === 'orbit' && active) {
    board = '<div class="meter" id="multiplier">Старт…</div>' + board;
  }
  let controls = '';
  if (active) {
    if (game === 'summit') controls = '<p>Ярус ' + (current.opened.length + 1) + ' / 10</p><div class="row">' +
      [0,1,2].map((i) => '<button data-play="' + i + '">Маршрут ' + (i + 1) + '</button>').join('') + '</div>';
    const action = {pressure:'Повысить давление', curling:'Запустить', tide:'Погрузиться'}[game];
    if (action) controls += '<button data-play="0">' + action + '</button>';
    if (game === 'orbit' || (['vault','summit','pressure'].includes(game) && current.opened.length)) {
      controls += '<button class="primary" id="collect">' + (game === 'orbit' ? 'Забрать' :
        'Забрать ' + Math.floor(current.bet * current.multiplier) + ' ★') + '</button>';
    }
  } else {
    const choices = {vault:[[3,'3 ловушки'],[5,'5 ловушек'],[8,'8 ловушек'],[12,'12 ловушек']],
      curling:[[0,'2×'],[1,'3×'],[2,'5×'],[3,'8×'],[4,'10×']], tide:[[0,'Мелко · 2×'],[1,'Средне · 4×'],[2,'Глубоко · 8×']]}[game];
    if (current) controls += '<p role="status">' + (current.payout ? 'Зачислено ' + current.payout + ' ★' : 'Раунд завершён без выигрыша') + '</p>';
    controls += '<form class="row" id="bet"><label>Ставка <input id="stake" type="number" min="1" max="10000" required value="' +
      (current?.bet || 1) + '"></label>' + (choices ? '<select aria-label="Сложность" id="option">' +
      choices.map(([v,label]) => '<option value="' + v + '">' + label + '</option>').join('') + '</select>' : '') +
      '<button class="primary">Начать раунд</button></form>';
  }
  content.innerHTML = '<button data-page="lobby">‹ Аркада</button><h1 class="game-title">' + name +
    '</h1><p class="muted">' + desc + '</p><div class="panel">' + board + '</div><div class="panel">' + controls + '</div>';
  drawArt(content);
}

async function action(body) {
  if (busy) return;
  busy = true;
  alertBox.textContent = '';
  try {
    const data = await api('/api/game', body);
    round = data.round;
    balance(data.balance);
    if (page === 'game') gameView();
  } catch (error) {
    alertBox.textContent = error.message;
  } finally { busy = false; }
}

document.addEventListener('click', async (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const {game, page: next, play} = button.dataset;
  if (game) { selected = game; page = 'game'; alertBox.textContent = ''; gameView(); }
  if (next === 'lobby') { page = next; alertBox.textContent = ''; lobby(); }
  if (next === 'history') {
    page = next;
    content.innerHTML = '<h1>История раундов</h1><p>Загрузка…</p>';
    try {
      const rows = await api('/api/history');
      if (page === next) content.innerHTML = '<h1>История раундов</h1>' + (rows.length ?
        '<ul class="history">' + rows.map(row => '<li><b>' + games[row.game][0] + '</b><span>' +
        row.bet + ' ★ → ' + row.payout + ' ★</span></li>').join('') + '</ul>' : '<p>Завершённых раундов пока нет.</p>');
    } catch (error) {
      if (page === next) content.textContent = error.message;
    }
  }
  if (play !== undefined || button.id === 'collect') {
    action({action: button.id === 'collect' ? 'collect' : 'play', pick: Number(play), id: round.id, step: round.opened.length});
  }
});

document.addEventListener('submit', event => {
  if (event.target.id !== 'bet') return;
  event.preventDefault();
  action({action:'start', game:selected, bet:Number(document.querySelector('#stake').value),
    option:Number(document.querySelector('#option')?.value || 0)});
});

async function refresh() {
  const profile = await api('/api/profile');
  balance(profile.balance);
}

document.querySelector('#wallet').onclick = () => modal.showModal();
document.querySelector('#close').onclick = () => modal.close();
document.querySelector('#invoice').onsubmit = async event => {
  event.preventDefault();
  const button = event.submitter;
  const errorBox = document.querySelector('#invoice-error');
  button.disabled = true;
  errorBox.textContent = '';
  try {
    if (!tg?.openInvoice) throw Error('Откройте LOOT STARS из Telegram.');
    const {url} = await api('/api/invoice', {amount:Number(document.querySelector('#amount').value)});
    tg.openInvoice(url, async status => {
      button.disabled = false;
      if (status !== 'paid' && status !== 'pending') return;
      modal.close();
      for (let attempt = 0; attempt < 6; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 900));
        try { await refresh(); } catch {}
      }
    });
  } catch (error) {
    errorBox.textContent = error.message;
    button.disabled = false;
  }
};

setInterval(async () => {
  if (round?.game !== 'orbit' || round.payout !== null || busy || timerBusy) return;
  const meter = document.querySelector('#multiplier');
  const elapsed = Date.now() / 1000 - round.launch;
  if (meter) meter.textContent = elapsed < 0 ? 'Старт…' : Math.exp(Math.min(18, elapsed) * .18).toFixed(2) + '×';
  timerBusy = true;
  const requestedRound = round;
  try {
    const data = await api('/api/game');
    if (!busy && round === requestedRound && data.round?.payout !== null && data.round?.id === round.id) {
      round = data.round;
      if (page === 'game' && selected === 'orbit') gameView();
      if (page === 'lobby') lobby();
    }
  } catch {} finally { timerBusy = false; }
}, 700);

lobby();
(async () => {
  try {
    await refresh();
    round = (await api('/api/game')).round;
    if (page === 'lobby') lobby();
  } catch (error) { alertBox.textContent = error.message; }
})();
