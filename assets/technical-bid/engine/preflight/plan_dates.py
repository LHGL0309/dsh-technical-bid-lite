# -*- coding: utf-8 -*-
"""计划日期推算（K3／v1.6.0 口径）。

规则：
  1. 招标公告或投标人须知前附表明确给出计划开工日期的 → 照抄，本脚本不参与；
  2. 未给出的 → 计划开工日 = 开标日 + 15 个日历天后的**第一个工作日**（跳周六周日）；
  3. 计划竣工日 = 计划开工日 + （工期日历天 − 1）（含首尾）；
  4. 开标日本身查不到（公告也只写"详见网上招标公告"）→ 停下来问用户，不推定。

用法：
    python plan_dates.py --open 2026-10-21 --days 330
    python plan_dates.py --open 2026-10-21 --days 330 --nodes 90,90,60,90
输出开工日、竣工日；给 --nodes 时按节点累计天数输出各节点完成日，并核对 Σ节点 = 工期。

注意：脚本只跳周六周日，**不识别法定节假日与调休**；跨春节、国庆的开工日由人工回历核一次再定。
"""
import sys, io, datetime
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")

OFFSET = 15  # 开标日 → 开工日：+15 个日历天后取第一个工作日（客户 2026-12-08 定稿）


def parse(argv):
    kw = {"open": None, "days": None, "nodes": None}
    for i, a in enumerate(argv):
        if a.startswith("--"):
            k = a[2:]
            if k in kw and i + 1 < len(argv):
                kw[k] = argv[i + 1]
    return kw


def d(s):
    return datetime.date.fromisoformat(s)


def next_workday(x):
    while x.weekday() >= 5:      # 5=周六 6=周日
        x += datetime.timedelta(days=1)
    return x


def main():
    kw = parse(sys.argv[1:])
    if not kw["open"]:
        print("用法：python plan_dates.py --open <开标日 YYYY-MM-DD> [--days <工期>] [--nodes 90,90,60,90]")
        sys.exit(2)
    op = d(kw["open"])
    base = op + datetime.timedelta(days=OFFSET)
    start = next_workday(base)
    print("开标日        %s（周%s）" % (op, "一二三四五六日"[op.weekday()]))
    print("＋%d 日历天  %s（周%s）%s" % (OFFSET, base, "一二三四五六日"[base.weekday()],
          "" if base == start else " → 非工作日，顺延"))
    print("计划开工日    %s（周%s）" % (start, "一二三四五六日"[start.weekday()]))
    if kw["days"]:
        n = int(kw["days"])
        end = start + datetime.timedelta(days=n - 1)
        print("计划竣工日    %s（周%s）  ⟨工期 %d 日历天，含首尾⟩" % (end, "一二三四五六日"[end.weekday()], n))
        if kw["nodes"]:
            segs = [int(x) for x in kw["nodes"].split(",") if x.strip()]
            cur = start
            names = ["节点%d" % (i + 1) for i in range(len(segs))]
            print("节点核对（Σ=%d，%s工期 %d）" % (sum(segs), "等于" if sum(segs) == n else "不等于", n))
            for nm, s in zip(names, segs):
                cur = cur + datetime.timedelta(days=s - 1)
                print("  %-6s %s（周%s）  本段 %d 天" % (nm, cur, "一二三四五六日"[cur.weekday()], s))
                cur += datetime.timedelta(days=1)
            print("  末节点＝计划竣工日：%s" % ("是" if cur - datetime.timedelta(days=1) == end else "否"))
    print()
    print("口径留痕：1.1「计划工期」行写明「招标文件未明确计划开工日期，按开标日＋15 个日历天后的第一个工作日计」，")
    print("          并在交付摘要声明法定节假日未自动识别；跨节假日由人工回历核一次。")


if __name__ == "__main__":
    main()
