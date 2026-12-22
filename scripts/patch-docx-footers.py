#!/usr/bin/env python3
"""Пост-обработка docx (toc.md § Multi-Section Page Numbering):
1) убрать пустые <w:pgNumType/> (секция обложки);
2) в футере секции оглавления PAGE -> PAGE \\* ROMAN \\* MERGEFORMAT,
   в футере тела PAGE -> PAGE \\* arabic \\* MERGEFORMAT (WPS-совместимость).
Футеры сопоставляются секциям через r:id -> footerN.xml по порядку секций."""
import re, shutil, sys, zipfile, tempfile, os

path = sys.argv[1]
tmp = tempfile.mkdtemp()
with zipfile.ZipFile(path) as z:
    z.extractall(tmp)

doc_path = os.path.join(tmp, "word", "document.xml")
xml = open(doc_path, encoding="utf-8").read()
xml = xml.replace("<w:pgNumType/>", "")

# порядок секций: r:id футеров в порядке появления sectPr
footer_rids = re.findall(r'<w:footerReference w:type="default" r:id="(rId\d+)"/>', xml)
open(doc_path, "w", encoding="utf-8").write(xml)
if not footer_rids:
    print("NO_FOOTERS"); sys.exit(0)

rels = open(os.path.join(tmp, "word", "_rels", "document.xml.rels"), encoding="utf-8").read()
rid2file = dict(re.findall(r'Id="(rId\d+)"[^>]*Target="(footer\d+\.xml)"', rels))

# ожидаем 2 секции с футерами: оглавление (Roman) и тело (arabic)
fmts = ["ROMAN", "arabic"]
for i, rid in enumerate(footer_rids[:2]):
    f = rid2file.get(rid)
    if not f:
        continue
    fp = os.path.join(tmp, "word", f)
    fx = open(fp, encoding="utf-8").read()
    fx2 = re.sub(r"(<w:instrText[^>]*>)\s*PAGE\s*(</w:instrText>)",
                 r"\1 PAGE \\* " + fmts[i] + r" \\* MERGEFORMAT \2", fx)
    open(fp, "w", encoding="utf-8").write(fx2)
    print(f"{f}: PAGE -> {fmts[i]}")

out = path + ".new"
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for root, _, files in os.walk(tmp):
        for name in files:
            fp = os.path.join(root, name)
            z.write(fp, os.path.relpath(fp, tmp))
shutil.move(out, path)
shutil.rmtree(tmp)
print("FOOTERS_PATCHED " + path)
