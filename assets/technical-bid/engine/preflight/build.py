# -*- coding: utf-8 -*-
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import engine as E
from docx.shared import Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH as AL
import content as C


def build(out_path):
    doc = E.new_doc()
    cp = doc.core_properties
    cp.author = ""
    cp.last_modified_by = ""
    cp.title = ""
    cp.comments = ""
    cp.category = ""
    cp.subject = ""

    # 第一章
    E.chapter(doc, "第一章、总体施工部署及人员配置说明")
    E.section(doc, "1.1、项目概况")
    E.kv_table(doc, C.CH1)
    E.gap(doc)
    E.section(doc, "1.2、总体施工部署")
    E.kv_table(doc, C.CH1_BS)
    E.gap(doc)
    E.section(doc, "1.3、项目管理班子配备职责")
    E.three_col(doc, (2.16, 1.00, 15.62), C.CH1_BZ)
    E.gap(doc)

    # 第二章
    E.chapter(doc, "第二章、主要施工方案")
    for title, rows in C.CH2:
        E.section(doc, title)
        E.kv_table(doc, rows)
        E.gap(doc)

    # 第三章
    E.chapter(doc, "第三章、工程建设重难点解决方案")
    E.kv_table(doc, C.CH3)
    E.gap(doc)

    # 第四章
    E.chapter(doc, "第四章、工程质量保障措施")
    E.section(doc, "4.1、质量管理目标")
    E.kv_table(doc, C.CH4)
    E.gap(doc)

    # 第五章
    E.chapter(doc, "第五章、施工进度计划和保障措施")
    E.kv_table(doc, C.CH5)
    E.gap(doc)

    # 第六章
    E.chapter(doc, "第六章、安全生产、文明施工、环境保护措施")
    E.kv_table(doc, C.CH6)
    E.gap(doc)

    # 表1
    E.caption(doc, "表1  拟投入的主要施工机械设备表")
    E.grid_table(doc, (1.00, 3.31, 4.31, 1.10, 1.71, 1.50, 2.11, 1.50, 1.91),
                 [("序号", "机械或设备名称", "型号规格", "数量", "国别产地", "制造年份",
                   "额定功率(kW)", "生产能力", "用于施工部位")],
                 C.T1)
    E.gap(doc)

    # 表2
    E.caption(doc, "表2  劳动力计划表")
    E.note_para(doc, "单位：人")
    widths2 = [2.8] + [1.56] * 10
    t2 = E._table(doc, widths2)
    r = E._row(t2, header=True)
    E._cell(r.cells[0], "工种", widths2[0], bold=True)
    m = r.cells[1].merge(r.cells[10])
    E._cell(m, "按工程施工阶段投入劳动力情况", sum(widths2[1:]), bold=True)
    r = E._row(t2, header=True)
    E._cell(r.cells[0], "", widths2[0], bold=True)
    for j, st in enumerate(C.STAGES):
        E._cell(r.cells[j + 1], st, widths2[j + 1], bold=True)
    for name, vals in C.T2:
        r = E._row(t2)
        E._cell(r.cells[0], name, widths2[0], bold=True)
        for j, v in enumerate(vals):
            E._cell(r.cells[j + 1], str(v), widths2[j + 1])
    sums = [sum(v[i] for _, v in C.T2) for i in range(10)]
    r = E._row(t2)
    E._cell(r.cells[0], "合计", widths2[0], bold=True)
    for j, v in enumerate(sums):
        E._cell(r.cells[j + 1], str(v), widths2[j + 1], bold=True)
    E.gap(doc)

    # 表3（表题逐字取招标文件表式名；content.py 可设 T3_TITLE 覆盖）
    E.caption(doc, getattr(C, "T3_TITLE", "表3  计划开、竣工日期和施工进度网络图"))
    E.grid_table(doc, (1.07, 4.55, 1.60, 2.40, 2.40, 6.44),
                 [("序号", "关键工序名称", "工期(天)", "开始时间", "结束时间", "紧前任务")],
                 C.T3)
    E.gap(doc)

    # 表3-1
    E.caption(doc, "表3-1  并行工序穿插安排表")
    E.grid_table(doc, (1.02, 6.22, 3.81, 3.81, 3.80),
                 [("序号", "并行工序名称", "锚定关键工序", "起止时间", "备注")],
                 C.T31)
    E.gap(doc)

    # 表4（同理，T4_TITLE 覆盖；免审通道下只出临时用地表，图不生成）
    E.caption(doc, getattr(C, "T4_TITLE", "表4  施工总平面布置图及临时用地表"))
    rows4 = list(C.T4) + [("临时用地合计", C.T4_SUM, "—", "—")]
    E.grid_table(doc, (5.0, 2.6, 5.0, 5.86),
                 [("用途", "面积（平方米）", "位置", "需用时间")],
                 rows4, body_align=[AL.CENTER, AL.CENTER, AL.CENTER, AL.CENTER],
                 last_row_bold=True)
    E.gap(doc)

    # 页① 针对本工程招标人特殊要求的技术措施（逐条响应）
    E.para(doc, "针对本工程招标人特殊要求的技术措施", size=14, bold=True,
           align=AL.CENTER, before=7, after=3, keep_next=True, page_break_before=True)
    E.kv_table(doc, C.SPECIAL)

    # 页② 拟分包
    E.para(doc, "拟分包项目名称和分包商情况(若有)", size=14, bold=True,
           align=AL.CENTER, before=7, after=3, keep_next=True, page_break_before=True)
    w = (3.10, 3.06, 3.06, 3.06, 1.51, 0.91, 3.75)
    t = E._table(doc, w)
    r = E._row(t, heights=1.70)
    E._cell(r.cells[0], "分包人名称", w[0], bold=True)
    m = r.cells[1].merge(r.cells[2]); E._cell(m, "/", w[1] + w[2])
    E._cell(r.cells[3], "地址", w[3], bold=True)
    m = r.cells[4].merge(r.cells[6]); E._cell(m, "/", w[4] + w[5] + w[6])
    r = E._row(t, heights=1.70)
    E._cell(r.cells[0], "法定代表人", w[0], bold=True)
    E._cell(r.cells[1], "/", w[1])
    E._cell(r.cells[2], "营业执照号码", w[2], bold=True)
    E._cell(r.cells[3], "/", w[3])
    m = r.cells[4].merge(r.cells[5]); E._cell(m, "资质等级\n证书号码", w[4] + w[5], bold=True)
    E._cell(r.cells[6], "/", w[6])
    r = E._row(t, heights=1.70)
    E._cell(r.cells[0], "拟分包的工程项目", w[0], bold=True)
    m = r.cells[1].merge(r.cells[2]); E._cell(m, "主要内容", w[1] + w[2], bold=True)
    m = r.cells[3].merge(r.cells[5]); E._cell(m, "造价（万元）", w[3] + w[4] + w[5], bold=True)
    E._cell(r.cells[6], "已经做过的类似工程", w[6], bold=True)
    for i in range(12):
        r = E._row(t, heights=1.52)
        E._cell(r.cells[0], "/", w[0])
        m = r.cells[1].merge(r.cells[2]); E._cell(m, "/", w[1] + w[2])
        m = r.cells[3].merge(r.cells[5]); E._cell(m, "/", w[3] + w[4] + w[5])
        c6 = r.cells[6]
        c6.width = Cm(w[6])
        if i == 0:
            E.vmerge(c6, restart=True)
            E._cell(c6, "/", w[6])
        else:
            E.vmerge(c6)
            E._cell(c6, "", w[6])

    # 页③ 其他资料
    E.para(doc, "招标人要求提交的其他资料", size=14, bold=True,
           align=AL.CENTER, before=7, after=3, keep_next=True, page_break_before=True)
    E.para(doc, "无。", size=10.5, align=AL.JUSTIFY)

    doc.save(out_path)
    return out_path


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "技术标.docx"
    print("saved:", build(out))
