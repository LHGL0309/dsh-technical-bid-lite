# -*- coding: utf-8 -*-
import sys, io, re, datetime
import docx
from docx.oxml.ns import qn
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")

path = sys.argv[1]
d = docx.Document(path)
sec = d.sections[0]
print("[页面] %.2f x %.2f cm 边距 %.2f/%.2f/%.2f/%.2f 页眉页脚距 %.2f/%.2f" % (
    sec.page_width.cm, sec.page_height.cm, sec.top_margin.cm, sec.bottom_margin.cm,
    sec.left_margin.cm, sec.right_margin.cm, sec.header_distance.cm, sec.footer_distance.cm))
print("[Normal] %s %.1fpt" % (d.styles["Normal"].font.name, d.styles["Normal"].font.size.pt))

# 表外段落
allowed_titles = set()
nonempty = []
for p in d.paragraphs:
    t = p.text.strip()
    if not t:
        continue
    size = p.runs[0].font.size.pt if p.runs and p.runs[0].font.size else None
    nonempty.append((t, size))
print("[表外非空段落] %d" % len(nonempty))
for t, s in nonempty:
    print("   %.1f | %s" % (s or -1, t))

# 表内字号
bad = set()
for t in d.tables:
    for row in t.rows:
        for c in row.cells:
            for p in c.paragraphs:
                for r in p.runs:
                    if r.font.size is None or abs(r.font.size.pt - 10.5) > 0.01:
                        bad.add((r.text[:8], r.font.size.pt if r.font.size else None))
print("[表内非10.5pt] %s" % (list(bad)[:5] if bad else "无"))

# 表格几何
def tw(t):
    tr = t._tbl
    grid = tr.find(qn("w:tblGrid"))
    ws = [int(g.get(qn("w:w"))) / 567 for g in grid.findall(qn("w:gridCol"))]
    return len(ws), [round(w, 2) for w in ws], round(sum(ws), 2)
print("[表格数] %d" % len(d.tables))
for i, t in enumerate(d.tables):
    n, ws, s = tw(t)
    hdr = len(t.rows[0].cells[0].paragraphs[0].text) > 0
    print("  T%d %d列 行%d 宽%.2f %s" % (i + 1, n, len(t.rows), s, ws))

# 表3 校验
t3 = None
for t in d.tables:
    if t.rows[0].cells[1].text.strip() == "关键工序名称":
        t3 = t
rows = [[c.text.strip() for c in r.cells] for r in t3.rows[1:]]
print("[表3] 工序数 %d" % len(rows))
tot = 0
prev_end = None
ok = True
for r in rows:
    s = datetime.date.fromisoformat(r[3]); e = datetime.date.fromisoformat(r[4])
    dd = (e - s).days + 1
    tot += dd
    if str(dd) != r[2]:
        print("   !! 工期不符", r); ok = False
    if prev_end and (s - prev_end).days != 1:
        print("   !! 不连续", r); ok = False
    prev_end = e
print("   Σ工期=%d 首日=%s 末日=%s 连续=%s" % (tot, rows[0][3], rows[-1][4], ok))

# 表2 校验
for t in d.tables:
    if t.rows[0].cells[0].text.strip() == "工种":
        stages = [c.text.strip() for c in t.rows[1].cells[1:]]
        names3 = [r[1] for r in rows]
        print("[表2] 阶段名一致=%s  顺序一致=%s" % (stages == names3, stages == names3))
        sums = [int(c.text.strip()) for c in t.rows[-1].cells[1:]]
        calc = [sum(int(t.rows[i].cells[j + 1].text.strip()) for i in range(2, len(t.rows) - 1)) for j in range(10)]
        print("   合计行=%s 逐列求和=%s 一致=%s" % (sums, calc, sums == calc))
        print("   峰值=%d 位置=%s 反弹超峰值=%s" % (max(sums), names3[sums.index(max(sums))],
              any(s > max(sums) for s in sums[sums.index(max(sums)) + 1:])))

# 表4 校验
for t in d.tables:
    if t.rows[0].cells[0].text.strip() == "用途":
        body = [[c.text.strip() for c in r.cells] for r in t.rows[1:]]
        s = sum(int(r[1]) for r in body[:-1])
        print("[表4] 行数=%d 逐行和=%d 合计行=%s 一致=%s 用途行数(6~10)=%s" % (
            len(body), s, body[-1][1], str(s) == body[-1][1], 6 <= len(body) - 1 <= 10))
        bad4 = [r for r in body[:-1] if not re.match(r"^\d{4}-\d{2}-\d{2}~\d{4}-\d{2}-\d{2}$", r[3])]
        print("   日期格式不合格行=%s" % (bad4 if bad4 else "无"))

# 匿名与禁用句
texts = []
for p in d.paragraphs:
    texts.append(p.text)
for t in d.tables:
    for r in t.rows:
        for c in r.cells:
            texts.append(c.text)
full = "\n".join(texts)
for kw in ["有限公司", "集团", "我公司", "本公司", "项目经理", "安全员", "贵公司"]:
    if kw in full:
        print("[匿名违规] %s 出现 %d 次" % (kw, full.count(kw)))
for kw in ["应当", "必须加强", "建议", "需注意", "要高度重视", "施工单位应"]:
    if kw in full:
        print("[指导性句式] %s 出现 %d 次" % (kw, full.count(kw)))
print("[表题括号] %s" % [t for t in texts if re.match(r"^表\d", t.strip()) and re.search(r"[（(]", t.strip())])
print("[总字数] %d" % len(re.sub(r"\s", "", full)))
