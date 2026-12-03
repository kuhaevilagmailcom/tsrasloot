(() => {
  const button = document.createElement('button');
  button.textContent = 'Профиль';
  button.className = 'account-open';
  document.querySelector('#game-header-balance')?.before(button);
  const sheet = document.createElement('dialog');
  sheet.className = 'account-sheet';
  document.body.append(sheet);
  const style = document.createElement('style');
  style.textContent = '.account-open{font:inherit;color:inherit;background:transparent;border:1px solid #444;border-radius:20px;padding:8px 12px}.account-sheet{color:#eee;background:#171717;border:1px solid #414141;border-radius:24px;padding:20px;width:min(94vw,480px);max-height:85dvh;font:inherit}.account-sheet::backdrop{background:#000a}.account-sheet button,.account-sheet input,.account-sheet select,.account-sheet textarea{font:inherit;color:inherit;background:#262626;border:1px solid #444;border-radius:12px;padding:12px;margin:5px 0;max-width:100%;box-sizing:border-box}.account-sheet input,.account-sheet textarea,.account-sheet select{width:100%}.account-sheet button{cursor:pointer}.account-sheet progress{width:100%;accent-color:#e4c369}.account-sheet article{padding:12px;border:1px solid #333;border-radius:14px;margin:8px 0}.account-sheet pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}.account-sheet [role=status]{color:#e4c369}.account-sheet h2{margin:8px 0 16px}.account-sheet label{display:block;color:#aaa;margin-top:8px}';
  document.head.append(style);
  async function api(body) {
    const response = await fetch('/account', {method:'POST',headers:{'Content-Type':'application/json','X-Telegram-Init-Data':window.Telegram?.WebApp?.initData||''},body:JSON.stringify(body)});
    const data=await response.json();
    if (!response.ok) throw Error(data.error||'Откройте приложение через Telegram');
    return data;
  }
  function base(title) {
    sheet.replaceChildren();
    const close=document.createElement('button');close.textContent='Закрыть';close.onclick=()=>sheet.close();sheet.append(close);
    const heading=document.createElement('h2');heading.textContent=title;sheet.append(heading);
    const status=document.createElement('p');status.setAttribute('role','status');sheet.append(status);
    return status;
  }
  function btn(label, action) {
    const node=document.createElement('button');node.textContent=label;node.onclick=async()=>{node.disabled=true;try{await action()}catch(error){sheet.querySelector('[role=status]').textContent=error.message}finally{node.disabled=false}};sheet.append(node);return node;
  }
  function input(label,type='text') {
    const wrapper=document.createElement('label');wrapper.textContent=label;const field=document.createElement(type==='textarea'?'textarea':'input');if(type!=='textarea')field.type=type;wrapper.append(field);sheet.append(wrapper);return field;
  }
  async function profile() {
    base('Профиль');
    const data=await api({action:'profile'});
    const summary=document.createElement('p');summary.textContent='Баланс '+data.balance+' ★ · В резерве '+data.reserved+' ★';sheet.append(summary);
    const note=document.createElement('p');note.textContent='Осталось отыграть '+data.remaining+' ★';sheet.append(note);
    const progress=document.createElement('progress');progress.max=Math.max(1,data.total);progress.value=data.total-data.remaining;sheet.append(progress);
    btn('Промокод',promo);btn('Вывести',withdraw);btn('Поддержка',support);
    for(const [kind,label] of [['payments','Пополнения'],['games','Игры'],['withdrawals','Заявки'],['promos','Промокоды'],['support','Обращения']])btn(label,()=>history(kind,label));
  }
  async function promo() {
    const status=base('Промокод');const code=input('Введите промокод');
    btn('Проверить условия',async()=>{
      const data=await api({action:'preview',code:code.value});
      status.textContent=(data.kind==='deposit'?'Бонус '+data.value+'% к следующему пополнению, максимум '+data.cap+' ★':'Награда '+data.value+' ★')+'. Отыгрыш ×'+data.wager+'. Срок до '+new Date(data.expires*1000).toLocaleString('ru-RU');
      const confirmed=code.value;
      const activation=btn('Подтвердить активацию',async()=>{await api({action:'activate',code:confirmed});activation.remove();status.textContent='Промокод активирован';});
    });
    btn('Назад',profile);
  }
  async function withdraw() {
    const status=base('Вывод');const methods=await api({action:'methods'});
    const amount=input('Сумма','number');amount.min='1';
    const method=document.createElement('select');for(const [id,title] of Object.entries(methods)){const option=document.createElement('option');option.value=id;option.textContent=title;method.append(option)}sheet.append(method);
    const details=input('Реквизиты или способ связи','textarea');
    const key=crypto.randomUUID();
    let preview;
    btn('Показать заявку',async()=>{
      preview={action:'withdraw',amount:Number(amount.value),method:method.value,details:details.value,key};
      status.textContent='Сумма '+preview.amount+' ★. '+methods[preview.method]+'. После подтверждения сумма резервируется.';
    });
    btn('Подтвердить',async()=>{
      if(!preview||preview.amount!==Number(amount.value)||preview.details!==details.value||preview.method!==method.value)throw Error('Сначала проверьте заявку');
      const data=await api(preview);status.textContent='Заявка №'+data.id+' принята';preview=null;
    });btn('Назад',profile);
  }
  async function support() {
    const status=base('Поддержка по оплате');
    const payments=await api({action:'records',kind:'payments'});
    const select=document.createElement('select');const empty=document.createElement('option');empty.value='';empty.textContent='Без привязки к платежу';select.append(empty);
    for(const payment of payments){const option=document.createElement('option');option.value=payment.id;option.textContent=payment.amount+' ★ · '+payment.status;select.append(option)}sheet.append(select);
    const text=input('Опишите проблему','textarea');
    btn('Отправить обращение',async()=>{const result=await api({action:'ticket',text:text.value,payment:select.value||null});status.textContent='Обращение №'+result.id;text.value='';});
    btn('Мои обращения',()=>history('support','Обращения'));btn('Назад',profile);
  }
  async function history(kind,title,page=0) {
    base(title);const rows=await api({action:'records',kind,page});
    for(const row of rows){const article=document.createElement('article');const pre=document.createElement('pre');pre.textContent=Object.entries(row).map(([key,value])=>key+': '+value).join('\n');article.append(pre);sheet.append(article)}
    if(!rows.length)sheet.querySelector('[role=status]').textContent='Записей пока нет';
    if(page)btn('Предыдущие',()=>history(kind,title,page-1));
    if(rows.length===15)btn('Следующие',()=>history(kind,title,page+1));
    btn('Назад',profile);
  }
  button.onclick=async()=>{sheet.showModal();try{await profile()}catch(error){base('Профиль').textContent=error.message}};
})();
