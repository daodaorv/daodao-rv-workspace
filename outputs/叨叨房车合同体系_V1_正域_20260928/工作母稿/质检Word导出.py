"""将 Word 导出的质检 PDF 渲染成页面图，并生成可目视检查的缩略总览。"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from pypdf import PdfReader
import pypdfium2 as pdfium

root = Path(__file__).resolve().parent.parent
qa = root / "_QA"
pngdir = qa / "pages"
pngdir.mkdir(exist_ok=True)
entries = []
for pdf in sorted(qa.glob("*.pdf")):
    read = PdfReader(str(pdf))
    doc = pdfium.PdfDocument(str(pdf))
    for i, page in enumerate(doc):
        img = page.render(scale=1.25).to_pil().convert("RGB")
        out = pngdir / f"{pdf.stem}_p{i+1:02}.png"
        img.save(out)
        text = read.pages[i].extract_text() or ""
        entries.append((pdf.stem, i+1, len(read.pages), out, len(text)))
fontpath = Path(r"C:\Windows\Fonts\msyh.ttc")
font = ImageFont.truetype(str(fontpath), 17) if fontpath.exists() else ImageFont.load_default()
for start in range(0, len(entries), 8):
    block = entries[start:start+8]
    sheet = Image.new("RGB", (1800, 2680), "#e9ecef")
    draw = ImageDraw.Draw(sheet)
    for j, (name, pnum, total, path, chars) in enumerate(block):
        x = (j % 4) * 450
        y = (j // 4) * 1340
        pic = Image.open(path)
        pic.thumbnail((420, 1250))
        sheet.paste(pic, (x+15, y+54))
        label = f"{name}  {pnum}/{total}  {chars}字"
        draw.text((x+15, y+12), label[:30], fill="#111111", font=font)
    sheet.save(qa / f"contact_{start//8+1:02}.png")
for name in sorted(set(x[0] for x in entries)):
    vals = [x for x in entries if x[0] == name]
    print(f"{name}\t{len(vals)}页\t最少页字数{min(x[4] for x in vals)}")
print("总页数", len(entries), "总览图", (len(entries)+7)//8)
