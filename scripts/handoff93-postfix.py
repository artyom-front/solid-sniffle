#!/usr/bin/env python3
"""Пост-фикс docx: PAGE -> PAGE \\* arabic в футерах, удалить пустые <w:pgNumType/>."""
import sys, zipfile, shutil, re, os

path = sys.argv[1]
tmp = path + ".tmp"
shutil.copy(path, tmp)

with zipfile.ZipFile(tmp, "r") as zin:
    names = zin.namelist()
    contents = {n: zin.read(n) for n in names}

changed = []
for n in list(contents.keys()):
    if re.match(r"word/footer\d+\.xml$", n):
        xml = contents[n].decode("utf-8")
        new = re.sub(
            r"(<w:instrText[^>]*>)\s*PAGE\s*(</w:instrText>)",
            r"\1 PAGE \\* arabic \\* MERGEFORMAT \2",
            xml,
        )
        if new != xml:
            contents[n] = new.encode("utf-8")
            changed.append(n + ": PAGE -> arabic")
doc = contents["word/document.xml"].decode("utf-8")
n_pg = doc.count("<w:pgNumType/>")
doc = doc.replace("<w:pgNumType/>", "")
changed.append(f"document.xml: removed {n_pg} empty pgNumType")

# ── Дедуп первого пункта TOC ──
# 1) в hyperlink-записи первого пункта заполнить результат PAGEREF номером страницы
marker = '<w:fldChar w:fldCharType="separate"/><w:fldChar w:fldCharType="end"/></w:r></w:hyperlink>'
if marker in doc:
    doc = doc.replace(marker,
        '<w:fldChar w:fldCharType="separate"/><w:r><w:t>1</w:t></w:r>'
        '<w:fldChar w:fldCharType="end"/></w:r></w:hyperlink>', 1)
    changed.append("TOC: filled PAGEREF result for entry 1")
# 2) удалить обычный абзац-дубль первого пункта (второе вхождение текста)
first = doc.find("1. Резюме")
second = doc.find("1. Резюме", first + 10) if first != -1 else -1
if first != -1 and second != -1:
    bstart = doc.rfind("<w:p>", 0, second)
    bend = doc.find("</w:p>", second) + len("</w:p>")
    block = doc[bstart:bend]
    if 'w:val="TOC1"' in block and "<w:hyperlink" not in block:
        doc = doc[:bstart] + doc[bend:]
        changed.append("TOC: removed duplicate entry 1 paragraph")

contents["word/document.xml"] = doc.encode("utf-8")

with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as zout:
    for n in names:
        zout.writestr(n, contents[n])
os.remove(tmp)
print("POSTFIX OK:", "; ".join(changed))
