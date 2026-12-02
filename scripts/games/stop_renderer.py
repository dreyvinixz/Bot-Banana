import json, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageFilter, ImageEnhance
state=json.load(sys.stdin)
bg=Path(__file__).resolve().parents[2]/'assets'/'games'/'stop_background.png'
im=ImageOps.fit(Image.open(bg).convert('RGB'), (1000, 560)).filter(ImageFilter.GaussianBlur(4))
im=ImageEnhance.Brightness(im).enhance(.48)
d=ImageDraw.Draw(im, 'RGBA')
d.rounded_rectangle((280,35,720,525),radius=28,fill=(13,22,42,235),outline=(255,213,113,255),width=4)
font='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def f(s):
    try: return ImageFont.truetype(font,s)
    except OSError: return ImageFont.load_default()
def center(text,y,size,color):
    ft=f(size); b=d.textbbox((0,0),text,font=ft); d.text(((1000-(b[2]-b[0]))/2,y),text,font=ft,fill=color)
center('STOP / ADEDONHA',76,30,'#f9dc97')
center('LETRA SORTEADA',140,24,'#f5f5f0')
center(state['letter'],175,205,'#ffcf59')
center('RODADA '+str(state['round'])+' / '+str(state['total']),444,25,'#f5f5f0')
im.save(sys.stdout.buffer,format='PNG',compress_level=3)
