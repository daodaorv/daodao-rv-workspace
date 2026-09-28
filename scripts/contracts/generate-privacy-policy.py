import re
from pathlib import Path
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'docs' / '叨叨房车隐私政策.md'
OUTPUT = ROOT / 'outputs' / '叨叨房车隐私政策.pdf'

pdfmetrics.registerFont(TTFont('Deng', r'C:\Windows\Fonts\Deng.ttf'))
pdfmetrics.registerFont(TTFont('DengBold', r'C:\Windows\Fonts\Dengb.ttf'))
styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name='BodyCN', fontName='Deng', fontSize=9.2, leading=14.5, spaceAfter=4, textColor=colors.HexColor('#20242a')))
styles.add(ParagraphStyle(name='TitleCN', fontName='DengBold', fontSize=18, leading=26, alignment=TA_CENTER, spaceAfter=8, textColor=colors.HexColor('#172b4d')))
styles.add(ParagraphStyle(name='H2CN', fontName='DengBold', fontSize=12, leading=18, spaceBefore=9, spaceAfter=5, textColor=colors.HexColor('#172b4d')))
styles.add(ParagraphStyle(name='H3CN', fontName='DengBold', fontSize=10.2, leading=16, spaceBefore=6, spaceAfter=3, textColor=colors.HexColor('#344054')))
styles.add(ParagraphStyle(name='MetaCN', fontName='Deng', fontSize=8.6, leading=13, spaceAfter=3, textColor=colors.HexColor('#667085')))

def inline(text):
    text = text.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
    text = re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', text)
    text = re.sub(r'`(.+?)`', r'<font name="Deng">\1</font>', text)
    return text

def p(text, style='BodyCN'):
    return Paragraph(inline(text), styles[style])

def footer(canvas, doc):
    canvas.saveState()
    canvas.setFont('Deng', 8)
    canvas.setFillColor(colors.HexColor('#667085'))
    canvas.drawString(20 * mm, 10 * mm, '叨叨房车隐私政策')
    canvas.drawRightString(190 * mm, 10 * mm, f'第 {doc.page} 页')
    canvas.restoreState()

lines = SOURCE.read_text(encoding='utf-8').splitlines()
story = []
i = 0
while i < len(lines):
    line = lines[i].strip()
    if not line or line == '---':
        i += 1
        continue
    if line.startswith('# '):
        story.append(p(line[2:], 'TitleCN'))
    elif line.startswith('## '):
        story.append(p(line[3:], 'H2CN'))
    elif line.startswith('### '):
        story.append(p(line[4:], 'H3CN'))
    elif line.startswith('|') and i + 1 < len(lines) and lines[i + 1].strip().startswith('|'):
        table_lines = []
        while i < len(lines) and lines[i].strip().startswith('|'):
            raw = [x.strip() for x in lines[i].strip().strip('|').split('|')]
            if not all(re.fullmatch(r':?-{2,}:?', x) for x in raw):
                table_lines.append(raw)
            i += 1
        if table_lines:
            cols = max(len(r) for r in table_lines)
            data = [[Paragraph(inline(x), styles['BodyCN']) for x in row] + [''] * (cols - len(row)) for row in table_lines]
            widths = [170 * mm / cols] * cols
            t = Table(data, colWidths=widths, repeatRows=1)
            t.setStyle(TableStyle([
                ('FONTNAME', (0, 0), (-1, -1), 'Deng'), ('FONTSIZE', (0, 0), (-1, -1), 7.2),
                ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#f2f4f7')),
                ('GRID', (0, 0), (-1, -1), 0.3, colors.HexColor('#d0d5dd')),
                ('VALIGN', (0, 0), (-1, -1), 'TOP'), ('LEFTPADDING', (0, 0), (-1, -1), 4),
                ('RIGHTPADDING', (0, 0), (-1, -1), 4), ('TOPPADDING', (0, 0), (-1, -1), 4),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
            ]))
            story.extend([t, Spacer(1, 5)])
            continue
    elif re.match(r'^[-*] ', line):
        story.append(p('• ' + line[2:]))
    elif re.match(r'^\d+\. ', line):
        story.append(p(line))
    else:
        story.append(p(line, 'MetaCN' if line.startswith('**版本') or line.startswith('**更新') or line.startswith('**生效') else 'BodyCN'))
    i += 1

doc = SimpleDocTemplate(str(OUTPUT), pagesize=A4, rightMargin=20*mm, leftMargin=20*mm, topMargin=16*mm, bottomMargin=17*mm, title='叨叨房车隐私政策', author='深圳市叨叨网络科技有限公司')
doc.build(story, onFirstPage=footer, onLaterPages=footer)
print(OUTPUT)
