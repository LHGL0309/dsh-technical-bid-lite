# -*- coding: utf-8 -*-
"""版式引擎：A4/四边1.27cm/宋体10.5pt/两列表格（四之三实测定稿）。"""
from docx import Document
from docx.shared import Cm, Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

FONT = "宋体"


def _el(tag, **attrs):
    e = OxmlElement(tag)
    for k, v in attrs.items():
        e.set(qn(k), str(v))
    return e


def new_doc():
    doc = Document()
    s = doc.sections[0]
    s.page_width, s.page_height = Cm(21.0), Cm(29.7)
    s.top_margin = s.bottom_margin = s.left_margin = s.right_margin = Cm(1.27)
    s.header_distance = s.footer_distance = Cm(1.27)
    st = doc.styles["Normal"]
    st.font.name = FONT
    st.font.size = Pt(10.5)
    rPr = st.element.get_or_add_rPr()
    rFonts = rPr.find(qn("w:rFonts"))
    if rFonts is None:
        rFonts = OxmlElement("w:rFonts")
        rPr.insert(0, rFonts)
    for a in ("w:ascii", "w:eastAsia", "w:hAnsi", "w:cs"):
        rFonts.set(qn(a), FONT)
    pf = st.paragraph_format
    pf.space_before = Pt(0)
    pf.space_after = Pt(0)
    pf.line_spacing = 1.0
    return doc


def set_run(run, size=10.5, bold=False, sup=False):
    run.font.name = FONT
    run.font.size = Pt(size)
    run.font.bold = bold
    rPr = run._element.get_or_add_rPr()
    rFonts = rPr.find(qn("w:rFonts"))
    if rFonts is None:
        rFonts = OxmlElement("w:rFonts")
        rPr.insert(0, rFonts)
    for a in ("w:ascii", "w:eastAsia", "w:hAnsi", "w:cs"):
        rFonts.set(qn(a), FONT)
    return run


def para(container, text="", size=10.5, bold=False, align=None, before=0, after=0,
         line=1.0, keep_next=False, indent_chars=0, page_break_before=False):
    p = container.add_paragraph() if hasattr(container, "add_paragraph") else container
    if text:
        set_run(p.add_run(text), size=size, bold=bold)
    pf = p.paragraph_format
    pf.space_before = Pt(before)
    pf.space_after = Pt(after)
    pf.line_spacing = line
    if align is not None:
        p.alignment = align
    pf.keep_with_next = bool(keep_next)
    pf.page_break_before = bool(page_break_before)
    if indent_chars:
        ind = p._p.get_or_add_pPr().get_or_add_ind()
        ind.set(qn("w:firstLineChars"), str(indent_chars * 100))
        ind.set(qn("w:firstLine"), str(int(indent_chars * 210)))
    return p


def chapter(doc, text, first=False):
    p = para(doc, text, size=14, bold=True, align=WD_ALIGN_PARAGRAPH.CENTER,
             before=7, after=3, keep_next=True)
    return p


def section(doc, text):
    return para(doc, text, size=12, bold=True, align=WD_ALIGN_PARAGRAPH.CENTER,
                before=0, after=0, keep_next=True)


def caption(doc, text):
    return para(doc, text, size=12, bold=True, align=WD_ALIGN_PARAGRAPH.CENTER,
                before=0, after=0, keep_next=True)


def note_para(doc, text):
    return para(doc, text, size=12, bold=True, align=WD_ALIGN_PARAGRAPH.RIGHT,
                before=0, after=0, keep_next=True)


def gap(doc):
    """表格之间的 1 个无文字空段落（段记 6pt，仅承载表格间隔）。"""
    p = doc.add_paragraph()
    pPr = p._p.get_or_add_pPr()
    rPr = OxmlElement("w:rPr")
    rPr.append(_el("w:sz", **{"w:val": "4"}))
    rPr.append(_el("w:szCs", **{"w:val": "4"}))
    pPr.append(rPr)
    return p


def _table(doc, widths):
    n = len(widths)
    t = doc.add_table(rows=0, cols=n)
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    tblPr = t._tbl.tblPr
    tblPr.append(_el("w:tblW", **{"w:w": "0", "w:type": "auto"}))
    b = OxmlElement("w:tblBorders")
    for e in ("top", "left", "bottom", "right", "insideH", "insideV"):
        b.append(_el("w:" + e, **{"w:val": "single", "w:sz": "6", "w:space": "0", "w:color": "000000"}))
    tblPr.append(b)
    tblPr.append(_el("w:tblLayout", **{"w:type": "fixed"}))
    mar = OxmlElement("w:tblCellMar")
    for e, w in (("top", 6), ("left", 57), ("bottom", 6), ("right", 57)):
        mar.append(_el("w:" + e, **{"w:w": str(w), "w:type": "dxa"}))
    tblPr.append(mar)
    grid = t._tbl.find(qn("w:tblGrid"))
    for i, gc in enumerate(grid.findall(qn("w:gridCol"))):
        gc.set(qn("w:w"), str(int(round(widths[i] * 567))))
    return t


def _row(t, heights=None, header=False, cant_split=True):
    row = t.add_row()
    trPr = row._tr.get_or_add_trPr()
    if cant_split:
        trPr.append(_el("w:cantSplit"))
    if header:
        trPr.append(_el("w:tblHeader"))
    if heights:
        trPr.append(_el("w:trHeight", **{"w:val": str(int(heights * 567)), "w:hRule": "atLeast"}))
    return row


def _cell(cell, text, width, bold=False, align=WD_ALIGN_PARAGRAPH.CENTER,
          indent=0, size=10.5, vcenter=True):
    cell.width = Cm(width)
    tcPr = cell._tc.get_or_add_tcPr()
    if vcenter and tcPr.find(qn("w:vAlign")) is None:
        tcPr.append(_el("w:vAlign", **{"w:val": "center"}))
    p = cell.paragraphs[0]
    p.alignment = align
    pf = p.paragraph_format
    pf.space_before = Pt(0)
    pf.space_after = Pt(0)
    pf.line_spacing = 1.0
    if indent:
        ind = p._p.get_or_add_pPr().get_or_add_ind()
        ind.set(qn("w:firstLineChars"), str(indent * 100))
        ind.set(qn("w:firstLine"), str(int(indent * 210)))
    first = True
    for line in str(text).split("\n"):
        if not first:
            p = cell.add_paragraph()
            p.alignment = align
            pf = p.paragraph_format
            pf.space_before = Pt(0)
            pf.space_after = Pt(0)
            pf.line_spacing = 1.0
            if indent:
                ind = p._p.get_or_add_pPr().get_or_add_ind()
                ind.set(qn("w:firstLineChars"), str(indent * 100))
                ind.set(qn("w:firstLine"), str(int(indent * 210)))
        set_run(p.add_run(line), size=size, bold=bold)
        first = False


def vmerge(cell, restart=False):
    """同一列相邻单元格的竖合并：restart 写值，其余写空。"""
    tcPr = cell._tc.get_or_add_tcPr()
    old = tcPr.find(qn("w:vMerge"))
    if old is not None:
        tcPr.remove(old)
    if restart:
        tcPr.append(_el("w:vMerge", **{"w:val": "restart"}))
    else:
        tcPr.append(_el("w:vMerge"))


def kv_table(doc, rows, widths=(1.9, 16.5)):
    """两列表：左列小标题（居中、加粗、垂直居中），右列正文（两端对齐、首行缩进2字符）。"""
    t = _table(doc, widths)
    for label, body in rows:
        r = _row(t)
        _cell(r.cells[0], label, widths[0], bold=True)
        _cell(r.cells[1], body, widths[1], align=WD_ALIGN_PARAGRAPH.JUSTIFY, indent=2)
    return t


def grid_table(doc, widths, header_rows, body_rows, header_bold=True, body_align=None,
               body_indent=0, header_heights=None, body_heights=None, last_row_bold=False):
    t = _table(doc, widths)
    for i, hr in enumerate(header_rows):
        r = _row(t, heights=(header_heights[i] if header_heights else None), header=(i == header_rows.__len__() - 1))
        for j, txt in enumerate(hr):
            _cell(r.cells[j], txt, widths[j], bold=header_bold)
    n = len(body_rows)
    for k, br in enumerate(body_rows):
        r = _row(t, heights=body_heights)
        bold_row = last_row_bold and k == n - 1
        for j, txt in enumerate(br):
            al = (body_align[j] if body_align else WD_ALIGN_PARAGRAPH.CENTER)
            _cell(r.cells[j], txt, widths[j], bold=bold_row, align=al, indent=(body_indent if al == WD_ALIGN_PARAGRAPH.JUSTIFY else 0))
    return t


def three_col(doc, widths, rows):
    t = _table(doc, widths)
    for label, num, duty in rows:
        r = _row(t)
        _cell(r.cells[0], label, widths[0], bold=True)
        _cell(r.cells[1], num, widths[1], bold=True)
        _cell(r.cells[2], duty, widths[2], align=WD_ALIGN_PARAGRAPH.JUSTIFY, indent=2)
    return t


def page_break(doc):
    """强制分页：在新段落上设 pageBreakBefore 由调用方处理。"""
    pass