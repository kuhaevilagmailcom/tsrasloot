"""Central outgoing-message decoration for premium emoji and keyboard icons."""
import copy
import html
from html.parser import HTMLParser
import regex
from telegram.ext import ExtBot
from telegram.error import BadRequest
import bot_icons

EMOJI=regex.compile(r"(?:[0-9#*]\uFE0F?\u20E3)|(?:\p{Regional_Indicator}{2})|(?:\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)*)")
STARS={'⭐','🌟','★','☆'}
GAME_EMOJI={'🎲','🎯','🏀','⚽','🎳','🎰'}
PRESERVED_EMOJI=STARS | GAME_EMOJI
TEXT_METHODS={'sendMessage','editMessageText','sendPhoto','sendVideo','sendAnimation','sendDocument','sendAudio','editMessageCaption','sendVoice'}

def icon_for(emoji):
    if not bot_icons.ENABLED:return None
    normalized=emoji.replace('\ufe0f','')
    return bot_icons.EMOJI_IDS.get(normalized) or bot_icons.DEFAULT_ICON

def replace_text(text):
    def replace(match):
        glyph=match.group()
        if glyph.replace('\ufe0f','') in PRESERVED_EMOJI:return glyph
        icon=icon_for(glyph)
        return f'<tg-emoji emoji-id="{icon}">{glyph}</tg-emoji>' if icon else ''
    return EMOJI.sub(replace,text)

class Decorator(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.parts=[]
        self.protected=0
    def handle_starttag(self,tag,attrs):
        self.parts.append(self.get_starttag_text())
        if tag in ('code','pre','tg-emoji'):self.protected+=1
    def handle_endtag(self,tag):
        self.parts.append('</'+tag+'>')
        if tag in ('code','pre','tg-emoji'):self.protected=max(0,self.protected-1)
    def handle_data(self,data):
        self.parts.append(data if self.protected else replace_text(data))
    def handle_entityref(self,name):self.parts.append('&'+name+';')
    def handle_charref(self,name):self.parts.append('&#'+name+';')

def decorate_html(text):
    parser=Decorator();parser.feed(text);parser.close()
    return ''.join(parser.parts)

def strip_icons(text):
    return EMOJI.sub(lambda m:m.group() if m.group().replace('\ufe0f','') in PRESERVED_EMOJI else '',text).strip()

def keyboard(markup):
    value=markup.to_dict() if hasattr(markup,'to_dict') else copy.deepcopy(markup)
    if not isinstance(value,dict):return value
    for row in value.get('inline_keyboard',value.get('keyboard',[])):
        for index,button in enumerate(row):
            if isinstance(button,str):
                row[index]=strip_icons(button)
                continue
            if not isinstance(button,dict):continue
            label=button.get('text','')
            glyphs=[m.group() for m in EMOJI.finditer(label)]
            if any(g.replace('\ufe0f','') in GAME_EMOJI for g in glyphs):
                button.pop('icon_custom_emoji_id',None)
                button['text']=strip_icons(label)
                continue
            symbols=[g for g in glyphs if g.replace('\ufe0f','') not in PRESERVED_EMOJI]
            if symbols:
                icon=icon_for(symbols[0])
                if icon:button.setdefault('icon_custom_emoji_id',icon)
                button['text']=strip_icons(label) or 'Открыть'
            if not bot_icons.ENABLED:button.pop('icon_custom_emoji_id',None)
    return value

def decorate(endpoint,data):
    result=dict(data)
    if endpoint in TEXT_METHODS:
        for field,entities,mode in [('text','entities','parse_mode'),('caption','caption_entities','parse_mode')]:
            value=result.get(field)
            if not isinstance(value,str) or result.get(entities):continue
            parse=result.get(mode)
            if parse and parse!='HTML':continue
            if not parse:value=html.escape(value)
            result[field]=decorate_html(value) or '·'
            result[mode]='HTML'
        if 'reply_markup' in result:result['reply_markup']=keyboard(result['reply_markup'])
    elif endpoint=='setMyCommands':
        result['commands']=[{**(x.to_dict() if hasattr(x,'to_dict') else x),'description':strip_icons(x.description if hasattr(x,'description') else x['description'])} for x in result.get('commands',[])]
    return result

class PremiumBot(ExtBot):
    async def _do_post(self,endpoint,data,**kwargs):
        decorated=decorate(endpoint,data)
        try:
            return await super()._do_post(endpoint,decorated,**kwargs)
        except BadRequest as error:
            text=str(error).lower()
            # Retry only a definite server rejection of custom emoji, never an ambiguous network error.
            if bot_icons.ENABLED and ('emoji' in text or 'premium' in text) and decorated!=data:
                bot_icons.ENABLED=False
                return await super()._do_post(endpoint,decorate(endpoint,data),**kwargs)
            raise
