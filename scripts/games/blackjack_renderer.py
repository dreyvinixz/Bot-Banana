"""Renderiza a mesa de blackjack a partir do estado validado pelo bot."""
import json
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageFilter, ImageEnhance

state = json.load(sys.stdin)
background = Path(__file__).resolve().parents[2] / 'assets' / 'games' / 'blackjack_table.png'
if not background.exists():
    sys.exit('Arte da mesa indisponível')
im = ImageOps.fit(Image.open(background).convert('RGB'), (1280, 800)).filter(ImageFilter.GaussianBlur(3))
im = ImageEnhance.Brightness(im).enhance(0.45)
overlay = Image.new('RGBA', im.size, (0, 0, 0, 0))
d = ImageDraw.Draw(overlay)
font_path = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def font(size):
    try:
        return ImageFont.truetype(font_path, size)
    except OSError:
        return ImageFont.load_default()
f16, f22, f28, f46 = (font(x) for x in (16, 22, 28, 46))
def card(x, y, value):
    d.rounded_rectangle((x+4, y+5, x+83, y+117), radius=9, fill=(0, 0, 0, 100))
    d.rounded_rectangle((x, y, x+79, y+112), radius=9, fill=(247, 243, 226, 255), outline=(199, 178, 129, 255), width=2)
    if value is None:
        d.rounded_rectangle((x+6, y+6, x+73, y+106), radius=6, fill=(26, 54, 57, 255), outline=(215, 180, 97, 255), width=2)
        d.text((x+24, y+34), '◆', font=f28, fill=(220, 183, 93, 255))
    else:
        label = {1: 'A', 11: 'J', 12: 'Q', 13: 'K'}.get(value, str(value))
        box = d.textbbox((0, 0), label, font=f46)
        d.text((x+(79-(box[2]-box[0]))/2, y+25), label, font=f46, fill=(26, 37, 35, 255))
def panel(x, y, title, hand, score=None, highlight=False):
    d.rounded_rectangle((x, y, x+570, y+178), radius=18, fill=(5, 20, 19, 215), outline=(227, 188, 99, 255) if highlight else (105, 136, 117, 190), width=3 if highlight else 2)
    d.text((x+18, y+10), title, font=f22, fill=(239, 219, 167, 255))
    if score is not None:
        d.text((x+465, y+12), str(score)+' pts', font=f16, fill=(238, 236, 223, 255))
    visible = hand[-6:]
    for i, value in enumerate(visible):
        card(x+18+i*88, y+48, value)
    if len(hand)>6:
        d.text((x+480,y+145), '+'+str(len(hand)-6), font=f16, fill=(255,255,255,255))
d.rounded_rectangle((320, 16, 960, 76), radius=17, fill=(5, 20, 19, 225), outline=(220, 178, 88, 255), width=2)
d.text((465, 28), 'BLACKJACK', font=f28, fill=(246, 222, 159, 255))
panel(355, 91, 'BANCA', state['dealer'], state.get('dealerScore'))
for index, player in enumerate(state['players']):
    x = 35 if index % 2 == 0 else 675
    y = 290 + (index // 2) * 205
    panel(x, y, 'JOGADOR '+str(index+1), player['hand'], player['score'], index == state.get('turn'))
im = Image.alpha_composite(im.convert('RGBA'), overlay).convert('RGB')
im.save(sys.stdout.buffer, format='PNG', compress_level=3)
