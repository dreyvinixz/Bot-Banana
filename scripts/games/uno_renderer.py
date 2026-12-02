"""Mesa pública do UNO: recebe somente cartas descartadas e contagem das mãos."""
import json
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps

state = json.load(sys.stdin)
background = Path(__file__).resolve().parents[2] / 'assets' / 'games' / 'uno_table.png'
image = ImageOps.fit(Image.open(background).convert('RGB'), (1200, 675)).filter(ImageFilter.GaussianBlur(5))
image = ImageEnhance.Brightness(image).enhance(0.38)
overlay = Image.new('RGBA', image.size, (0, 0, 0, 0))
draw = ImageDraw.Draw(overlay)
font_path = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def font(size):
    try:
        return ImageFont.truetype(font_path, size)
    except OSError:
        return ImageFont.load_default()
f18, f24, f32, f70 = (font(s) for s in (18, 24, 32, 70))
palette = {'r': '#d94343', 'y': '#eab525', 'g': '#29965a', 'b': '#3385c9'}
def center(text, x, y, text_font, fill):
    box = draw.textbbox((0, 0), text, font=text_font)
    draw.text((x - (box[2] - box[0]) / 2, y), text, font=text_font, fill=fill)
def card(x, y, value=None, faded=False):
    w, h = 120, 170
    draw.rounded_rectangle((x+5, y+6, x+w+5, y+h+6), radius=14, fill=(0, 0, 0, 120))
    draw.rounded_rectangle((x, y, x+w, y+h), radius=14, fill='#f5f2e9', outline='#e1d8c6', width=2)
    color = palette[value[0]] if value else '#26334a'
    draw.rounded_rectangle((x+7, y+7, x+w-7, y+h-7), radius=10, fill=color)
    if value:
        draw.ellipse((x+18, y+30, x+102, y+140), fill='#f8f6ec')
        center(value[1:], x+60, y+39, f70, color)
        draw.text((x+13,y+4),value[1:],font=f18,fill='white')
    else:
        center('UNO', x+60, y+66, f24, '#f6d365')

draw.rounded_rectangle((330, 15, 870, 72), radius=16, fill=(8, 16, 34, 230), outline=(235, 205, 116, 255), width=2)
center('UNO', 600, 24, f32, '#f7e0a1')
draw.rounded_rectangle((42, 90, 1158, 495), radius=24, fill=(8, 16, 34, 215), outline=(149, 168, 197, 180), width=2)
center('MONTE', 202, 148, f24, '#e9e8e1')
card(142, 195)
center(str(state['deck_count']) + ' cartas', 202, 385, f18, '#d4dbe2')
center('CARTAS NA MESA', 710, 140, f24, '#e9e8e1')
discard = state['discard'][-5:]
start = 710 - (len(discard)*128 - 8)/2
for i, value in enumerate(discard):
    card(int(start+i*128), 195, value, faded=i != len(discard)-1)
center('ULTIMA CARTA', int(start+(len(discard)-1)*128+60), 385, f18, '#f6d365')
for i, player in enumerate(state['players']):
    x = 42 + i * 280
    highlight = i == state['turn']
    draw.rounded_rectangle((x, 525, x+264, 615), radius=14, fill=(8,16,34,225), outline=(246,211,101,255) if highlight else (100,118,150,255), width=3 if highlight else 2)
    center('JOGADOR '+str(i+1), x+132, 538, f18, '#f4dfab')
    center(str(player['count'])+' cartas', x+132, 570, f18, '#ffffff')
Image.alpha_composite(image.convert('RGBA'), overlay).convert('RGB').save(sys.stdout.buffer, format='PNG', compress_level=3)
