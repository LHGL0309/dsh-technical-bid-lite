# -*- coding: utf-8 -*-
import sys, io, pymupdf
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
pdf = sys.argv[1]
d = pymupdf.open(pdf)
PT = 72 / 2.54
top = 1.27 * PT
usable = 27.16 * PT
print("pages", d.page_count)
for i, p in enumerate(d):
    blocks = [b for b in p.get_text("blocks") if b[4].strip()]
    if not blocks:
        print(i + 1, "EMPTY"); continue
    ymax = max(b[3] for b in blocks)
    ymin = min(b[1] for b in blocks)
    fill = (ymax - top) / usable * 100
    print("p%-2d fill=%.1f%%  ymax=%.0f  chars=%d" % (i + 1, fill, ymax, len(p.get_text())))
