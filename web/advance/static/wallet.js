(() => {
    'use strict';
    const tg = window.Telegram?.WebApp;
    const bar = document.createElement('section');
    bar.setAttribute('aria-label','Реальный баланс бота');
    Object.assign(bar.style,{background:'#202024',color:'#f5f5f5',padding:'8px 12px',font:'12px system-ui',display:'flex',gap:'8px',alignItems:'center',justifyContent:'space-between',position:'relative',zIndex:'101'});
    const title=document.createElement('span');
    title.textContent='Баланс бота: —';
    const btn=document.createElement('button');
    btn.type='button';
    btn.textContent='Пополнить';
    btn.hidden=true;
    Object.assign(btn.style,{background:'#ffd52e',color:'#181818',border:'0',borderRadius:'8px',padding:'7px 10px',font:'600 12px system-ui'});
    bar.append(title,btn);
    const banner=document.body.firstElementChild;
    if (banner) banner.after(bar); else document.body.prepend(bar);
    let enabled=false;
    const headers=()=>({'Authorization':'TelegramWebApp '+(tg?.initData||''),'Content-Type':'application/json'});
    async function refresh(){
        if(!tg?.initData)return;
        try{
            const r=await fetch('/api/wallet',{headers:headers(),cache:'no-store'});
            if(!r.ok)return;
            const data=await r.json();
            if(!data.success)return;
            title.textContent='Баланс бота: '+Number(data.balance).toLocaleString('ru-RU')+' ★';
            enabled=data.deposit_enabled===true;
            btn.hidden=!enabled;
            title.title='Отдельный существующий счёт. Игровые очки с ним не смешиваются.';
        }catch{}
    }
    btn.addEventListener('click',async()=>{
        if(!enabled || !tg?.initData || typeof tg.openInvoice!=='function')return;
        const raw=window.prompt('Пополнение отдельного баланса бота (не для тренировочных игр). Введите количество Telegram Stars от 1 до 10 000.','100');
        if(raw===null||!/^\d+$/.test(raw))return;
        const amount=Number(raw);
        if(!Number.isSafeInteger(amount)||amount<1||amount>10000)return;
        if(!window.confirm('Оплатить '+amount+' Telegram Stars в существующий кошелёк бота? Тренировочные очки не изменятся.'))return;
        btn.disabled=true;
        try{
            const r=await fetch('/api/wallet/invoice',{method:'POST',headers:headers(),body:JSON.stringify({amount,confirm:'LEGACY_WALLET'})});
            const data=await r.json();
            if(!r.ok||!data.success||typeof data.link!=='string')throw new Error('invoice');
            tg.openInvoice(data.link,status=>{
                btn.disabled=false;
                if(status==='paid'||status==='pending'){
                    refresh();
                    setTimeout(refresh,1500);
                    setTimeout(refresh,4000);
                }
            });
        }catch{btn.disabled=false;window.alert('Не удалось создать счёт. Попробуйте позже.');}
    });
    refresh();
    setInterval(refresh,15000);
    window.addEventListener('focus',refresh);
})();