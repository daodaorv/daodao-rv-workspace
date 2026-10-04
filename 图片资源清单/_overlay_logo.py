from PIL import Image, ImageDraw, ImageFont

src = r'E:\codex-xm\daodaorv\图片资源清单\Brand_emblem_icon_for_a_Chines_2026-10-03T06-17-45.png'
dst = r'E:\codex-xm\daodaorv\图片资源清单\logo.png'
text = '叨叨房车'
font_path = r'C:\Windows\Fonts\msyhbd.ttc'
final_size = (512, 512)
font_size = 130
fill = (255, 159, 41, 255)

img = Image.open(src).convert('RGBA')
w, h = img.size
font = ImageFont.truetype(font_path, font_size)
draw = ImageDraw.Draw(img)
bbox = draw.textbbox((0, 0), text, font=font)
tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
x = (w - tw) // 2
y = int(h * 0.73) - th // 2
draw.text((x, y), text, font=font, fill=fill)
final = img.resize(final_size, Image.LANCZOS)
final.save(dst)
print('saved', dst, final.size)
