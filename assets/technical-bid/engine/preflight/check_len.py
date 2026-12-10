# -*- coding: utf-8 -*-
"""正文字数机检：第二章「施工技术要点」单行 200~250 字，2.1~2.4 四行合计 850~950 字（落点约 900）。

用法（在项目 _build 目录下，与 content.py 同级）：
    python check_len.py            # 只读 content.py
口径：
    字数 = 去掉空白后的字符数（中文、数字、字母、标点各计 1），与执行本「字符数」一致。
    硬判据（K9）：三行制小节「施工技术要点」行 200~250 字；2.1~2.4 四行合计 850~950 字。
    参考项：施工准备／质量控制各行报数（100~200 为建议区间），正文合计报数。
"""
import sys, io, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
import content as C

LO, HI = 200, 250          # 单行：施工技术要点（K9，v1.5.0）
SUM_LO, SUM_HI = 850, 950  # 四行合计（2.1~2.4），落点约 900
SUB_LO, SUB_HI = 100, 200  # 施工准备／质量控制措施每行
KEY = "施工技术要点"


def n(s):
    return len("".join(str(s).split()))


fails = 0
tech_sum = 0
tech_cnt = 0
print("[第二章 逐节字数]  硬判据：「%s」行 %d~%d 字，四行合计 %d~%d 字；施工准备／质量控制各 %d~%d 字（2.5 五段制不判）"
      % (KEY, LO, HI, SUM_LO, SUM_HI, SUB_LO, SUB_HI))
for title, rows in C.CH2:
    labels = [l for l, _ in rows]
    hit = None
    parts = []
    for label, body in rows:
        c = n(body)
        if label == KEY:
            hit = c
            parts.append("%s=%d  <=" % (label, c))
        else:
            parts.append("%s=%d" % (label, c))
    three_row = KEY in labels
    twoline = "减量化" in title or (not three_row and "技术要点" not in "".join(labels))
    if not three_row:
        print("  SKIP %-22s 五段制/非三行制，不判 | %s" % (title, "；".join(parts)))
        continue
    tech_sum += hit
    tech_cnt += 1
    ok = LO <= hit <= HI   # 施工准备／质量控制只报数，不判（100~200 为建议区间）
    if not ok:
        print("  FAIL %-22s %s | 越界 %+d" % (title, "；".join(parts), hit - (LO if hit < LO else HI)))
        fails += 1
    else:
        print("  PASS %-22s %s" % (title, "；".join(parts)))

def raw(s):
    return len(str(s))

print()
avg = tech_sum / tech_cnt if tech_cnt else 0
ok_sum = SUM_LO <= tech_sum <= SUM_HI
if not ok_sum:
    print("  FAIL 四行合计 %d 字（均值 %.0f），越界 %+d / 目标 %d~%d"
          % (tech_sum, avg, tech_sum - (SUM_LO if tech_sum < SUM_LO else SUM_HI), SUM_LO, SUM_HI))
    fails += 1
else:
    print("  PASS 四行合计 %d 字（均值 %.0f），落点 %d~%d" % (tech_sum, avg, SUM_LO, SUM_HI))

body_ws = (sum(n(v) for _, v in C.CH1) + sum(n(v) for _, v in C.CH1_BS)
           + sum(n(d) for _, _, d in C.CH1_BZ)
           + sum(n(v) for _, rs in C.CH2 for _, v in rs)
           + sum(n(v) for _, v in C.CH3) + sum(n(v) for _, v in C.CH4)
           + sum(n(v) for _, v in C.CH5) + sum(n(v) for _, v in C.CH6))
body_raw = (sum(raw(v) for _, v in C.CH1) + sum(raw(v) for _, v in C.CH1_BS)
            + sum(raw(d) for _, _, d in C.CH1_BZ)
            + sum(raw(v) for _, rs in C.CH2 for _, v in rs)
            + sum(raw(v) for _, v in C.CH3) + sum(raw(v) for _, v in C.CH4)
            + sum(raw(v) for _, v in C.CH5) + sum(raw(v) for _, v in C.CH6))
ch2_ws = sum(n(v) for _, rs in C.CH2 for _, v in rs)
print()
print("[正文合计] 去空白 %d 字 / 含空白 %d 字（8 页配额按含空白 6,200~6,500 判；第二章去空白 %d 字）"
      % (body_ws, body_raw, ch2_ws))
print("[特殊要求页] 去空白 %d 字（两列表 4 条，目标 ≥1,050）" % sum(n(v) for _, v in C.SPECIAL))
if body_raw < 6200:
    print("  提示：正文偏薄（含空白 %d），从「施工准备」「质量控制措施」两行与第三章补足，不压缩%s行" % (body_raw, KEY))
elif body_raw > 6500:
    print("  提示：正文偏厚（含空白 %d），先削第三章与 2.5 各行，不动%s行" % (body_raw, KEY))
print()
print("红灯数:", fails)
sys.exit(1 if fails else 0)