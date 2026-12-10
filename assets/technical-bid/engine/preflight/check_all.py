# -*- coding: utf-8 -*-
"""一条命令出全量自检结论：版式 + 页数填充 + 清单勾稽。
用法（在项目 _build 目录下执行）：python <本文件> _c0.docx _c0.pdf
脚本查找顺序：当前目录 -> 本文件所在目录。
"""
import sys, io, os, subprocess
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
here = os.path.dirname(os.path.abspath(__file__))
docx, pdf = sys.argv[1], sys.argv[2]

def locate(name):
    for d in (os.getcwd(), here):
        p = os.path.join(d, name)
        if os.path.exists(p):
            return p
    return None

bad = 0
# 第 4 项 check_len.py 可选：项目里没放就跳过，不算异常
for title, name, arg, optional in (("=== 版式 ===", "verify.py", docx, False),
                                   ("=== 页数填充 ===", "measure.py", pdf, False),
                                   ("=== 清单勾稽 ===", "check_boq.py", None, False),
                                   ("=== 正文字数（第二章施工技术要点 150~200）===", "check_len.py", None, True)):
    print(title)
    p = locate(name)
    if p is None:
        print("-- 跳过（未放置）" if optional else "!! 未找到")
        if not optional:
            bad += 1
        continue
    cmd = [sys.executable, p] + ([arg] if arg else [])
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    print((r.stdout or "").rstrip())
    err = (r.stderr or "").strip().splitlines()
    if r.returncode != 0:
        # check_len.py 用退出码 1 表示字数越界：那是结论（红灯已在其小节末行打印），不是脚本崩溃
        if name == "check_len.py" and "红灯数" in (r.stdout or ""):
            pass
        else:
            print("!! 脚本异常:", name, "|", err[-1] if err else "")
            bad += 1
print("=== 结论 ===")
print("脚本异常数:", bad)
print("仍需人工确认四项：页数=招标上限；正文末页与拟分包页填充≥80%；特殊要求页≥50%；勾稽与字数红灯=0、表题无括号说明。")
