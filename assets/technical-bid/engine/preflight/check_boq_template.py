# -*- coding: utf-8 -*-
"""清单勾稽脚本模板（执行本 §十二 12.2 六组矩阵 + 12.3 三算）。
复制到项目 _build/ 后改名 check_boq.py，把 TODO 处换成当期项目的值。
只读 content.py，不读 docx —— 勾稽的是数据层，不是排版层。
判据输出 PASS/FAIL，末行打印红灯数；红灯必须为 0 才进闸门（免审通道下同样要求 0）。
"""
import io, sys, os, re, datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
import content as C

# ===== TODO 1：当期项目口径（逐项改成招标文件真值）=====
T_TOTAL = 330                 # 招标公告施工工期（日历天）
D_START = "2026-10-26"        # 计划开工日
D_END = "2027-09-20"          # 计划竣工日
PEAK_STAGE = 3                # 表2 峰值应落在的阶段下标（0 起；房建通常为主体结构）
MACH_TOTAL = 93               # 正文「N 台套」口径，须与表1 数量列求和一致
T4_SUM = 820                  # 正文临时用地口径，须与表4 逐行相加一致
BAN_NAME = ["有限公司", "集团", "我公司", "本公司", "项目经理", "安全员", "贵公司"]
BAN_STYLE = ["应当", "建议", "需注意", "必须加强", "施工单位应"]
VAGUE = ["约", "左右", "不低于", "力争", "尽可能"]

ok = []
days = [int(r[2]) for r in C.T3]
ok.append((f"表3 Σ工期={T_TOTAL}", sum(days) == T_TOTAL, sum(days)))
ok.append((f"表3 首行=开工日 {D_START}", C.T3[0][3] == D_START, C.T3[0][3]))
ok.append((f"表3 末行=竣工日 {D_END}", C.T3[-1][4] == D_END, C.T3[-1][4]))
prev, gap_ok = None, True
for r in C.T3:
    s = datetime.date.fromisoformat(r[3]); e = datetime.date.fromisoformat(r[4])
    if (e - s).days + 1 != int(r[2]): gap_ok = False
    if prev and s != prev + datetime.timedelta(days=1): gap_ok = False
    prev = e
ok.append(("表3 S(i+1)=Ei+1 且工期与日期自洽", gap_ok, "-"))
ok.append(("表2 阶段名与表3 逐字一致", C.STAGES == [r[1] for r in C.T3], C.STAGES))
sums = [sum(v[i] for _, v in C.T2) for i in range(len(C.STAGES))]
peak = max(sums); pi = sums.index(peak)
ok.append(("表2 峰值阶段正确且峰值后不反弹",
           pi == PEAK_STAGE and all(x <= peak for x in sums[pi:]), sums))
ok.append(("表2 工种数 15~20", 15 <= len(C.T2) <= 20, len(C.T2)))
ok.append((f"表4 逐行和=合计 {T4_SUM}", sum(int(r[1]) for r in C.T4) == int(C.T4_SUM), sum(int(r[1]) for r in C.T4)))
q = sum(int(r[3]) for r in C.T1)
ok.append(("表1 35~45 行", 35 <= len(C.T1) <= 45, len(C.T1)))
ok.append((f"表1 数量合计={MACH_TOTAL}（正文口径）", q == MACH_TOTAL, q))
ok.append(("表1 功率均为数值", all(r[6].replace('.', '').isdigit() for r in C.T1), "-"))
ok.append(("表1 用部位 2~4 字", all(2 <= len(r[8]) <= 4 for r in C.T1), max(len(r[8]) for r in C.T1)))
m = {r[0]: (r[3], r[4]) for r in C.T3}
inok = True
for r in C.T31:
    a = r[2].split(" ")[0]; b = r[3]
    if a not in m or "～" not in b: inok = False; continue
    st, en = m[a]
    s2, e2 = b.split("～")
    if len(s2) != 10: inok = False
    if len(e2) == 5: e2 = s2[:5] + e2
    if not (st <= s2 and e2 <= en): inok = False
ok.append(("表3-1 起止 ⊆ 锚定关键工序区间", inok, [r[3] for r in C.T31]))
txt = "".join([v for _, v in C.CH1] + [v for _, v in C.CH1_BS] + [d for _, _, d in C.CH1_BZ]
              + [v for _, rs in C.CH2 for _, v in rs] + [v for _, v in C.CH3 + C.CH4 + C.CH5 + C.CH6]
              + [v for _, v in C.SPECIAL])
ok.append(("暗标匿名：无单位名称与人名", not [w for w in BAN_NAME if w in txt],
           [w for w in BAN_NAME if w in txt]))
ok.append(("文风：无指导性禁用句式", not [w for w in BAN_STYLE if w in txt],
           [w for w in BAN_STYLE if w in txt]))
t2 = txt.replace("合同约定", "").replace("履约", "").replace("约定", "")
ok.append(("12.9 指标行无模糊量词", not [w for w in VAGUE if w in t2], [w for w in VAGUE if w in t2]))
for name, res, ev in ok:
    print(("PASS " if res else "FAIL ") + name + " | " + str(ev))
print("红灯数:", sum(1 for _, r, _ in ok if not r))
