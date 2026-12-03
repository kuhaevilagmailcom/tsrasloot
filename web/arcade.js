const games = {
  orbit: ['Орбита', 'Забери звёзды до потери сигнала', '◉', '#a8d7ff'],
  vault: ['Сейф', 'Открой сектора без ловушек', '▧', '#dcff69'],
  summit: ['Вершина', 'Выбирай маршрут на каждом ярусе', '▲', '#ffbc91'],
  pressure: ['Давление', 'Повышай давление и успей остановиться', '◌', '#fea7e1'],
  curling: ['Кёрлинг', 'Выбери мишень и запусти камень', '◎', '#a8f4dc'],
  tide: ['Прилив', 'Выбери глубину сигнала', '≈', '#c4afff']
};
const tg = window.Telegram?.WebApp;
const content = document.querySelector('#content');
const modal = document.querySelector('#deposit');
const alertBox = document.querySelector('#alert');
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

function lobby() {
  content.innerHTML = '<div class="hero"><p>Клуб LOOT STARS</p><h1>Звёздная<br>аркада</h1></div><div class="grid">' +
    Object.entries(games).map(([id,[name, desc, mark, color]]) =>
      '<button class="tile" data-game="' + id + '" style="--color:' + color + '"><span aria-hidden="true">' +
      mark + '</span><b>' + name + '</b><small>' + desc + '</small></button>').join('') + '</div>';
  if (round?.payout === null) {
    content.insertAdjacentHTML('afterbegin', '<button class="primary" data-game="' + round.game + '">Продолжить раунд</button>');
  }
}

function gameView() {
  const game = selected;
  const [name, desc, mark, color] = games[game];
  const current = round?.game === game ? round : null;
  const active = current?.payout === null;
  let board = '<div class="meter" style="color:' + color + '">' + mark + '</div>';
  if (game === 'vault') {
    board = '<div class="board">' + Array.from({length:25}, (_, i) => {
      const open = current?.opened.includes(i);
      return '<button aria-label="Сектор ' + (i + 1) + '" data-play="' + i + '" ' +
        (open || !active ? 'disabled' : '') + (open ? ' class="open">◆' : '>·') + '</button>';
    }).join('') + '</div>';
  }
  if (game === 'orbit' && active) board = '<div class="meter" id="multiplier">1,00×</div>';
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
