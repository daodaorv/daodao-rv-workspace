"""从工作母稿构建五份主合同和二十五份实际附件。仅负责排版，不改写正文。"""
from __future__ import annotations

import json
import re
from pathlib import Path

from docx import Document
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "工作母稿"
ANNEX_ROOT = ROOT / "附件"

CONTRACTS = [
    ("03_用户协议.md", "03_叨叨房车用户协议_V1.docx"),
    ("04_房车托管协议.md", "04_叨叨房车房车托管协议_V1.docx"),
    ("05_新车买卖合同.md", "05_叨叨房车新车买卖合同_V1.docx"),
    ("06_二手房车买卖合同.md", "06_叨叨房车二手房车买卖合同_V1.docx"),
    ("07_二手寄售协议.md", "07_叨叨房车二手房车委托寄售协议_V1.docx"),
]


def font(run, name="微软雅黑", size=10.5, bold=None, color=None):
    run.font.name = name
    run.font.size = Pt(size)
    if bold is not None:
        run.bold = bold
    if color is not None:
        run.font.color.rgb = RGBColor(*color)
    rpr = run._element.get_or_add_rPr()
    rfonts = rpr.rFonts
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.insert(0, rfonts)
    for attr in ("ascii", "hAnsi", "eastAsia", "cs"):
        rfonts.set(qn(f"w:{attr}"), name)


def setup(doc):
    section = doc.sections[0]
    section.page_width = Inches(8.5)
    section.page_height = Inches(11)
    section.top_margin = Inches(0.75)
    section.bottom_margin = Inches(0.7)
    section.left_margin = Inches(0.78)
    section.right_margin = Inches(0.78)
    styles = doc.styles
    for name, size, before, after in [
        ("Normal", 11.2, 0, 8),
        ("Title", 16, 0, 14),
        ("Heading 1", 12.5, 13, 6),
        ("Heading 2", 11, 9, 4),
    ]:
        style = styles[name]
        style.font.name = "微软雅黑"
        style.font.size = Pt(size)
        style.font.color.rgb = RGBColor(0, 0, 0)
        style.font.bold = name != "Normal"
        pf = style.paragraph_format
        pf.space_before = Pt(before)
        pf.space_after = Pt(after)
        pf.line_spacing = 1.35 if name == "Normal" else 1.12
        if name.startswith("Heading"):
            pf.keep_with_next = True
    doc.core_properties.author = "深圳市叨叨网络科技有限公司"
    doc.core_properties.subject = "叨叨房车合同体系 V1"
    title_ppr = styles["Title"]._element.get_or_add_pPr()
    title_border = title_ppr.find(qn("w:pBdr"))
    if title_border is not None:
        title_ppr.remove(title_border)
    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = footer.add_run("叨叨房车合同体系 V1  ·  第 ")
    font(run, size=8, color=(90, 90, 90))
    fld = OxmlElement("w:fldSimple")
    fld.set(qn("w:instr"), "PAGE")
    footer._p.append(fld)
    run = footer.add_run(" 页")
    font(run, size=8, color=(90, 90, 90))


def add_markup(p, value):
    parts = re.split(r"(【经营待确认[^】]*】)", value)
    for part in parts:
        if not part:
            continue
        r = p.add_run(part)
        if part.startswith("【经营待确认"):
            font(r, bold=True, color=(135, 45, 37))
        else:
            font(r)


def build_contract(source, target):
    lines = source.read_text(encoding="utf-8").splitlines()
    doc = Document()
    setup(doc)
    for line in lines:
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith("# "):
            p = doc.add_paragraph(style="Title")
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            r = p.add_run(stripped[2:])
            font(r, size=16, bold=True)
            ppr = p._p.get_or_add_pPr()
            pborder = ppr.find(qn("w:pBdr"))
            if pborder is not None:
                ppr.remove(pborder)
        elif stripped.startswith("## "):
            p = doc.add_paragraph(style="Heading 1")
            r = p.add_run(stripped[3:])
            font(r, size=12.5, bold=True)
        else:
            p = doc.add_paragraph(style="Normal")
            p.paragraph_format.widow_control = True
            if re.match(r"^\d+\.", stripped):
                p.paragraph_format.first_line_indent = Inches(-0.17)
                p.paragraph_format.left_indent = Inches(0.17)
            add_markup(p, stripped)
    target.parent.mkdir(parents=True, exist_ok=True)
    doc.save(target)


def set_cell_borders(cell):
    tcpr = cell._tc.get_or_add_tcPr()
    borders = tcpr.first_child_found_in("w:tcBorders")
    if borders is None:
        borders = OxmlElement("w:tcBorders")
        tcpr.append(borders)
    for edge in ("top", "left", "bottom", "right"):
        tag = OxmlElement(f"w:{edge}")
        tag.set(qn("w:val"), "single")
        tag.set(qn("w:sz"), "4")
        tag.set(qn("w:color"), "D9D9D9")
        borders.append(tag)


def shade(cell, fill):
    tcpr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), fill)
    tcpr.append(shd)


def set_cell_margin(cell, top=75, start=90, bottom=75, end=90):
    tcpr = cell._tc.get_or_add_tcPr()
    m = OxmlElement("w:tcMar")
    for edge, val in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        item = OxmlElement(f"w:{edge}")
        item.set(qn("w:w"), str(val))
        item.set(qn("w:type"), "dxa")
        m.append(item)
    tcpr.append(m)


def build_annex(group_name, info):
    outdir = ANNEX_ROOT / group_name
    outdir.mkdir(parents=True, exist_ok=True)
    doc = Document()
    setup(doc)
    compact = True  # 单页优先；较长的车况和授权单自然续页，避免签名孤页。
    tight = info["n"] in {"H01", "H02", "H04", "H07", "H08", "N01", "N02", "U03"}
    doc.sections[0].top_margin = Inches(0.43 if compact else 0.55)
    doc.sections[0].bottom_margin = Inches(0.43 if compact else 0.55)
    doc.styles["Normal"].font.size = Pt(9.5)
    doc.styles["Heading 1"].paragraph_format.space_before = Pt(4 if compact else 6)
    doc.styles["Heading 1"].paragraph_format.space_after = Pt(2 if compact else 3)
    title = doc.add_paragraph(style="Title")
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = title.add_run(info["title"])
    font(r, size=15, bold=True)
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    r = p.add_run(f"附件编号：{info['n']}　　填写日期：____年__月__日")
    font(r, size=9)
    for heading, raw_fields in info["groups"]:
        p = doc.add_paragraph(style="Heading 1")
        r = p.add_run(heading)
        font(r, size=11.5, bold=True)
        fields = [f.strip() for f in raw_fields.split("；") if f.strip()]
        rows = (len(fields) + 1) // 2
        table = doc.add_table(rows=rows, cols=2)
        table.autofit = False
        table.columns[0].width = Inches(3.42)
        table.columns[1].width = Inches(3.42)
        for i, field in enumerate(fields):
            c = table.cell(i // 2, i % 2)
            c.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            set_cell_borders(c)
            set_cell_margin(c, 35 if compact else 75, 70 if compact else 90, 35 if compact else 75, 70 if compact else 90)
            if i // 2 % 2:
                shade(c, "F7F9FA")
            para = c.paragraphs[0]
            para.paragraph_format.space_after = Pt(0)
            para.paragraph_format.line_spacing = 1.12
            fill = "：________________________" if tight else "：\n________________________________"
            run = para.add_run(field + fill)
            font(run, size=8.6 if compact else 8.9)
        if len(fields) % 2:
            c = table.cell(rows - 1, 1)
            set_cell_borders(c)
            set_cell_margin(c, 35 if compact else 75, 70 if compact else 90, 35 if compact else 75, 70 if compact else 90)
            if rows - 1 % 2:
                shade(c, "F7F9FA")
    p = doc.add_paragraph()
    r = p.add_run("填写与使用：" + info["note"])
    font(r, size=9)
    p.paragraph_format.space_before = Pt(5)
    p = doc.add_paragraph()
    r = p.add_run("甲方/车主/卖方签认：____________　乙方/服务方签认：____________　买方签认（适用时）：____________")
    font(r, size=9)
    p = doc.add_paragraph()
    r = p.add_run("签认时间：____年__月__日__时__分　　照片/视频/报告附件索引：____________________________")
    font(r, size=9)
    doc.save(outdir / f"{info['n']}_{info['title']}.docx")


def main():
    for src, dst in CONTRACTS:
        build_contract(SOURCE / src, ROOT / dst)
    annexes = json.loads((SOURCE / "附件定义.json").read_text(encoding="utf-8"))
    for group, items in annexes.items():
        for info in items:
            build_annex(group, info)
    print(f"已生成 {len(CONTRACTS)} 份主合同和 {sum(len(x) for x in annexes.values())} 份独立附件。")


if __name__ == "__main__":
    main()
