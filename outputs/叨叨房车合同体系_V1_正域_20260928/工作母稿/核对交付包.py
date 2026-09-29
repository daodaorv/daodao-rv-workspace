"""对主合同、附件及 Word 导出作不修改文件的结构核对。"""
from pathlib import Path
from zipfile import ZipFile
import json
from docx import Document
from pypdf import PdfReader

root = Path(__file__).resolve().parent.parent
source = root / "工作母稿"
annexes = json.loads((source / "附件定义.json").read_text(encoding="utf-8"))
contracts = {
    "04_托管": (source / "04_房车托管协议.md").read_text(encoding="utf-8"),
    "05_新车": (source / "05_新车买卖合同.md").read_text(encoding="utf-8"),
    "06_二手买卖": (source / "06_二手房车买卖合同.md").read_text(encoding="utf-8"),
    "07_寄售": (source / "07_二手寄售协议.md").read_text(encoding="utf-8"),
}
errors = []
required = [f"{i:02}_" for i in range(0, 12)]
for prefix in required:
    if not list(root.glob(prefix + "*")):
        errors.append(f"缺少主交付编号 {prefix}")
files = list(root.glob("*.docx")) + list((root / "附件").rglob("*.docx"))
if len(files) != 30:
    errors.append(f"DOCX数量错误 {len(files)}，预期30")
for group, items in annexes.items():
    for item in items:
        name = item["title"]
        path = root / "附件" / group / f"{item['n']}_{name}.docx"
        if not path.exists():
            errors.append(f"缺附件 {path}")
        if f"《{name}》" not in contracts[group]:
            errors.append(f"主合同未引用 {group}/{name}")
for docx in files:
    with ZipFile(docx) as z:
        if z.testzip() is not None:
            errors.append(f"Word压缩结构损坏 {docx.name}")
    doc = Document(docx)
    text = "\n".join(p.text for p in doc.paragraphs)
    if "{{" in text or "cite" in text or "http://" in text or "https://" in text:
        errors.append(f"Word存在未清理变量或来源链接 {docx.name}")
    pdf = root / "_QA" / (docx.stem + ".pdf")
    if not pdf.exists():
        errors.append(f"未见Word渲染PDF {docx.name}")
    else:
        read = PdfReader(str(pdf))
        for i, page in enumerate(read.pages, 1):
            body = page.extract_text() or ""
            if len(body) < 250:
                errors.append(f"疑似孤页或空白页 {pdf.name} P{i} {len(body)}字")
            if "�" in body:
                errors.append(f"PDF乱码 {pdf.name} P{i}")
if errors:
    for error in errors:
        print("FAIL", error)
    raise SystemExit(1)
print(f"PASS：{len(files)}份DOCX（5主合同、25附件），引用、ZIP结构、Word导出及逐页文本检查通过。")
