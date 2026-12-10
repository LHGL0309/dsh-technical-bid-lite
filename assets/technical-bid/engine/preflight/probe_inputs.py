# -*- coding: utf-8 -*-
"""判卷探针：一句话出件的第一步——扫目录找招标文件与工程量清单，把关键字段打出来。

用法：
    python probe_inputs.py "D:\\uploads"            # 目录（递归一层）
    python probe_inputs.py a.pdf b.pdf               # 指定文件

输出：每个 PDF 的页数/角色判断（招标文件 or 工程量清单），再给一张判卷摘要：
工程名称、工期、页数上限、暗标/明标、评标办法、四附表表式名、开标线索。
只读，不改任何文件；识别不出的字段写"未识别"，由人回原件确认，不猜。
"""
import sys, io, os, re, glob
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
try:
    import pymupdf
except ImportError:
    import fitz as pymupdf


def collect(args):
    out = []
    for a in args:
        if os.path.isdir(a):
            out += glob.glob(os.path.join(a, "*.pdf")) + glob.glob(os.path.join(a, "*", "*.pdf"))
        elif os.path.isfile(a) and a.lower().endswith(".pdf"):
            out.append(a)
    seen, uniq = set(), []
    for p in sorted(out, key=lambda x: -os.path.getmtime(x)):
        k = os.path.abspath(p).lower()
        if k not in seen:
            seen.add(k)
            uniq.append(p)
    return uniq


def text_of(path, pages=None):
    d = pymupdf.open(path)
    n = d.page_count
    t = []
    for i, pg in enumerate(d):
        if pages and i >= pages:
            break
        t.append(pg.get_text())
    return n, "\n".join(t)


def first(pattern, txt, flags=0):
    m = re.search(pattern, txt, flags)
    return m.group(1).strip() if m else None


def main():
    args = sys.argv[1:] or ["."]
    files = collect(args)
    if not files:
        print("没找到 PDF。把招标文件与工程量清单放到一个目录，再把目录路径传给我。")
        return
    print("候选 PDF：%d 个" % len(files))
    rows, full = [], ""
    for p in files:
        n, head = text_of(p, pages=6)
        role = "工程量清单" if ("分部分项工程清单与计价表" in head or "工程量清单" in head and "招标公告" not in head) else "招标文件"
        name = first(r"工程名称[:：]?\s*([^\n]{4,60})", head) or first(r"项目名称[:：]?\s*([^\n]{4,60})", head) or "未识别"
        rows.append((os.path.basename(p), n, role, name))
        if role == "招标文件":
            full += "\n" + text_of(p)[1]   # 判卷字段散落在前附表(P15)、10.1(P26)、第八章(P141)，只读前 6 页会漏
    print()
    print("%-46s %6s  %-10s %s" % ("文件", "页数", "角色", "工程名称线索"))
    for name, n, role, nm in rows:
        print("%-46s %6d  %-10s %s" % (name[:46], n, role, nm[:40]))

    if not full.strip():
        full = "".join(text_of(p, pages=6)[1] for p in files)
    limit = first(r"技术标文件不超过\s*(\d+)\s*页", full)
    span = first(r"施工工期[：:\s]*([0-9]{2,4})\s*日历天", full)
    style = "暗标" if "暗标" in full else ("明标" if "明标" in full else "未识别")
    method = "通过制" if "技术标通过制" in full else ("打分制" if "技术标打分制" in full else "未识别")
    open_dt = first(r"(?:投标截止时间|开标时间)[^0-9]{0,20}(\d{4}[-年]\d{1,2}[-月]\d{1,2})", full)
    online = "详见网上招标公告" in full or "详见招标公告" in full
    tables = [re.sub(r"\s+", " ", t).strip() for t in re.findall(r"表\s*\d+\s+[^\n；;，]{4,32}[表图]", full)]
    print()
    print("=== 判卷摘要（识别不出＝回原件，不猜）===")
    nm = first(r"工程名称[\s:：]*([\s\S]{4,80}?)\s*标段名称", full) or first(r"工程名称[\s:：]*([^\n]{4,60})", full) or "未识别"
    print("工程名称：", re.sub(r"\s+", "", nm))
    print("施工工期：", (span + " 日历天") if span else "未识别")
    print("页数上限：", ("技术标文件不超过 %s 页" % limit) if limit else "未识别（第 3.7.3、10.1(3) 款常写）")
    print("标书类型：", style)
    print("评标办法：", method)
    print("开标线索：", open_dt or ("正文写'详见网上招标公告'→ 去 ztb.zj.gov.cn 查公告" if online else "未识别"))
    print("四附表表名线索：", "；".join(dict.fromkeys(tables))[:220] or "未识别（查第八章「应附下列图表」）")
    print()
    print("下一步：① 台账.md 填「一、招标文件事实」；② 按页数上限算成果页数＝上限−2；③ 写 content.py；")
    print("        ④ convert_batch.ps1 转 PDF 取 PAGES；⑤ check_all.py 三条判据。详见 preflight/README.md。")
    print("缺项处理：开标日期线上查不到才问用户（K3）；桩长/桩径等图纸参数清单未给的，正文写「按施工图」，不编。")


if __name__ == "__main__":
    main()
