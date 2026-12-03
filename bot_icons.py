"""Use actual custom emoji identifiers from the configured Telegram set."""
import logging
from telegram import InlineKeyboardButton
from telegram.error import BadRequest
ICONS={}
EMOJI_IDS={}
DEFAULT_ICON=None
ENABLED=True
FALLBACK={'profile':'👤','history':'📋','support':'💬','withdraw':'↗️','admin':'⚙️','promo':'🎟','back':'‹','game':'🎮','balance':'⭐','search':'🔎','confirm':'✅'}
MATCH={'profile':['👤','👥'],'history':['📋','📄','📊'],'support':['💬','✉','📩'],'withdraw':['↗','📤'],'admin':['⚙','🛠'],'promo':['🎟','🎁'],'game':['🎮','🎲'],'balance':['⭐','🌟'],'search':['🔎','🔍'],'confirm':['✅','✔'],'back':['⬅','◀']}
async def load(bot):
    global DEFAULT_ICON
    try:
        stickers=(await bot.get_sticker_set('TgAndroidIcons')).stickers
        for sticker in stickers:
            if sticker.custom_emoji_id and sticker.emoji:
                EMOJI_IDS[sticker.emoji.replace('\ufe0f','')]=sticker.custom_emoji_id
        DEFAULT_ICON=next((x.custom_emoji_id for x in stickers if x.custom_emoji_id),None)
        for key,candidates in MATCH.items():
            found=next((x for x in stickers if x.custom_emoji_id and any(c in (x.emoji or '') for c in candidates)),None)
            if found:ICONS[key]=found.custom_emoji_id
            elif DEFAULT_ICON and key!='balance':ICONS[key]=DEFAULT_ICON
    except Exception:
        logging.getLogger(__name__).warning('Custom emoji set unavailable; premium decorations omitted')

def button(label,data=None,key='back',url=None):
    icon=ICONS.get(key) if ENABLED and key!='balance' else None
    kwargs={'icon_custom_emoji_id':icon} if icon else {}
    return InlineKeyboardButton(label if icon else FALLBACK.get(key,'')+' '+label,callback_data=data,url=url,**kwargs)
