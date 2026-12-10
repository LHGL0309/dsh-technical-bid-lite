"""Extract reusable layout metadata from Office Open XML files."""
import io
import posixpath
import re
import zipfile
from collections import Counter
from xml.etree import ElementTree as ET

W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
NS = {'w': W, 'a': 'http://schemas.openxmlformats.org/drawingml/2006/main',
      'p': 'http://schemas.openxmlformats.org/presentationml/2006/main',
      'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}

DEFAULT_FORMAT = dict(font='宋体', size=12, headingFont='黑体', headingSize=16,
                      subheadingSize=14, line=1.5, before=0, after=6, firstLine=24,
                      align='both', width=210, height=297,
                      top=25.4, bottom=25.4, left=25.4, right=25.4)


def val(node, path, attr='val', default=None):
    found = node.find(path, NS) if node is not None else None
    return found.get('{%s}%s' % (W, attr), default) if found is not None else default


def xml(package, name):
    return ET.fromstring(package.read(name))


def word_template(package):
    document = xml(package, 'word/document.xml')
    styles = xml(package, 'word/styles.xml') if 'word/styles.xml' in package.namelist() else ET.Element('styles')
    style_map = {s.get('{%s}styleId' % W): s for s in styles.findall('w:style', NS)}
    defaults = styles.find('w:docDefaults', NS)

    def properties(node):
        result = {}
        for key, path, attr, factor in [
            ('font', 'w:rPr/w:rFonts', 'eastAsia', None),
            ('size', 'w:rPr/w:sz', 'val', .5),
            ('line', 'w:pPr/w:spacing', 'line', 1 / 240),
            ('before', 'w:pPr/w:spacing', 'before', .05),
            ('after', 'w:pPr/w:spacing', 'after', .05),
            ('firstLine', 'w:pPr/w:ind', 'firstLine', .05),
            ('align', 'w:pPr/w:jc', 'val', None),
            ('level', 'w:pPr/w:outlineLvl', 'val', 1)]:
            value = val(node, path, attr)
            if value is not None:
                try:
                    result[key] = round(float(value) * factor, 2) if factor else value
                except ValueError:
                    pass
        if 'font' not in result:
            font = val(node, 'w:rPr/w:rFonts', 'ascii')
            if font:
                result['font'] = font
        if val(node, 'w:pPr/w:spacing', 'lineRule', 'auto') != 'auto':
            result.pop('line', None)
        return result

    def resolve(style_id, visited=None):
        visited = set() if visited is None else visited
        if style_id in visited or style_id not in style_map:
            return {}
        visited.add(style_id)
        style = style_map[style_id]
        result = resolve(val(style, 'w:basedOn'), visited)
        result.update(properties(style))
        name = val(style, 'w:name', default='')
        match = re.search(r'(?:heading|标题)\s*([1-9])', name, re.I)
        if match and 'level' not in result:
            result['level'] = int(match.group(1)) - 1
        return result

    normal = next((sid for sid, s in style_map.items()
                   if s.get('{%s}default' % W) == '1' and s.get('{%s}type' % W) == 'paragraph'), 'Normal')
    base = {}
    if defaults is not None:
        for child in defaults:
            base.update(properties(child))
    base.update(resolve(normal))
    records, outline, tables, heading_candidates = [], [], [], []

    def paragraph_block(paragraph):
        text = ''.join(t.text or '' for t in paragraph.findall('.//w:t', NS)).strip()
        props = dict(base)
        props.update(resolve(val(paragraph, 'w:pPr/w:pStyle', default=normal)))
        props.update(properties(paragraph))
        run = paragraph.find('w:r', NS)
        if run is not None:
            props.update(properties(run))
        level = int(props.get('level', 9))
        if level < 9 and text:
            outline.append(dict(title=text[:300], level=level + 1))
        if text:
            records.append((text, props, level))
        runs = []
        for run in paragraph.findall('.//w:r', NS):
            run_style = dict(props)
            run_style.update(resolve(val(run, 'w:rPr/w:rStyle')))
            run_style.update(properties(run))
            for key in ('b', 'i', 'u', 'color', 'highlight'):
                node = run.find('w:rPr/w:' + key, NS)
                if node is not None:
                    run_style[key] = node.get('{%s}val' % W, '1')
            content = ''
            for child in run:
                if child.tag == '{%s}t' % W:
                    content += child.text or ''
                elif child.tag == '{%s}tab' % W:
                    content += '\t'
                elif child.tag in ('{%s}br' % W, '{%s}cr' % W):
                    content += '\n'
            runs.append(dict(text=content, style=run_style))
        return dict(type='paragraph', text=text, style=props, runs=runs)

    def property_tree(node):
        if node is None:
            return {}
        return dict(tag=node.tag.rsplit('}', 1)[-1],
                    attrs={key.rsplit('}', 1)[-1]: value for key, value in node.attrib.items()},
                    children=[property_tree(child) for child in node])

    def blocks(parent, inside_table=False):
        result = []
        for child in parent:
            if child.tag == '{%s}p' % W:
                parsed = paragraph_block(child)
                result.append(parsed)
                if not inside_table and parsed['text']:
                    heading_candidates.append(parsed)
            elif child.tag == '{%s}tbl' % W:
                result.append(table_block(child))
            elif child.tag in ('{%s}sdt' % W, '{%s}sdtContent' % W, '{%s}customXml' % W):
                result.extend(blocks(child, inside_table))
        return result

    def table_block(table):
        table_id = len(tables) + 1
        result = dict(type='table', id=table_id,
                      columns=[round(float(col.get('{%s}w' % W, 0)) * 25.4 / 1440, 2)
                               for col in table.findall('w:tblGrid/w:gridCol', NS)],
                      properties=property_tree(table.find('w:tblPr', NS)), rows=[])
        tables.append(result)
        active = {}
        for row in table.findall('w:tr', NS):
            column = int(val(row, 'w:trPr/w:gridBefore', default=0))
            cells, next_active = [], {}
            for cell in row.findall('w:tc', NS):
                span = int(val(cell, 'w:tcPr/w:gridSpan', default=1))
                merge = cell.find('w:tcPr/w:vMerge', NS)
                merge_type = merge.get('{%s}val' % W, 'continue') if merge is not None else None
                content = blocks(cell, True)
                key = (column, span)
                if merge_type == 'continue' and key in active:
                    anchor = active[key]
                    anchor['rowSpan'] += 1
                    next_active[key] = anchor
                    if any(block.get('text') or block['type'] == 'table' for block in content):
                        anchor['blocks'].extend(content)
                else:
                    parsed = dict(column=column, colSpan=span, rowSpan=1, blocks=content,
                                  properties=property_tree(cell.find('w:tcPr', NS)))
                    cells.append(parsed)
                    if merge_type is not None:
                        next_active[key] = parsed
                column += span
            active = next_active
            result['rows'].append(dict(cells=cells, properties=property_tree(row.find('w:trPr', NS))))
        return result

    document_blocks = blocks(document.find('w:body', NS))
    format_info = dict(DEFAULT_FORMAT)
    body = [p for _, p, level in records if level >= 9]
    for key in ('font', 'size', 'line', 'before', 'after', 'firstLine', 'align'):
        values = [p[key] for p in body if key in p]
        if values:
            format_info[key] = Counter(values).most_common(1)[0][0]
    headings = [p for _, p, level in records if level == 0]
    if headings:
        format_info['headingFont'] = headings[0].get('font', '黑体')
        format_info['headingSize'] = headings[0].get('size', 16)
    second = [p for _, p, level in records if level == 1]
    if second:
        format_info['subheadingSize'] = second[0].get('size', 14)
    section = document.find('.//w:sectPr', NS)
    for key, path, attr in [('width', 'w:pgSz', 'w'), ('height', 'w:pgSz', 'h')] + [
            (side, 'w:pgMar', side) for side in ('top', 'bottom', 'left', 'right')]:
        value = val(section, path, attr)
        if value:
            format_info[key] = round(float(value) * 25.4 / 1440, 2)
    warnings = ['原文预览默认由本机 Word 生成原版分页，完整保留正文、表格与页码；若本机不可用，回退到浏览器渲染，表格位置可能有差异。',
                '下方统一排版参数用于新初稿。导入的表格内容属于原项目，已随模板保存供核对；新项目正文生成目前仍采用章节段落结构。']
    if not outline:
        for candidate in heading_candidates:
            text = candidate['text']
            if len(text) > 80:
                continue
            level = None
            if re.match(r'^第[一二三四五六七八九十百\d]+章', text):
                level = 1
            elif re.match(r'^第[一二三四五六七八九十百\d]+节', text):
                level = 2
            else:
                match = re.match(r'^(\d+(?:\.\d+)*)(?:[、．]|\.(?=\s)|\s+)(?=\S)', text)
                if match:
                    level = min(9, len(match.group(1).split('.')))
                elif re.match(r'^[一二三四五六七八九十]+[、．.]', text):
                    level = 1
            if level:
                outline.append(dict(title=text, level=level))
        warnings.append('缺少规范标题样式，已尝试按编号识别，请人工核对目录。')
    return dict(kind='word', format=format_info, outline=outline[:300],
                headings=[r['title'] for r in outline if r['level'] == 1][:80],
                stats=dict(paragraphs=len(records), tables=len(document.findall('.//w:tbl', NS)),
                           images=len(document.findall('.//w:drawing', NS))),
                document=dict(version=2, blocks=document_blocks),
                warnings=warnings)


def ppt_template(package):
    presentation = xml(package, 'ppt/presentation.xml')
    size = presentation.find('p:sldSz', NS)
    rels = xml(package, 'ppt/_rels/presentation.xml.rels')
    targets = {r.get('Id'): posixpath.normpath(posixpath.join('ppt', r.get('Target', '')))
               for r in rels if r.get('TargetMode') != 'External'}
    slides, fonts, colors, sizes = [], [], [], []
    for theme_name in package.namelist():
        if re.fullmatch(r'ppt/theme/theme\d+\.xml', theme_name):
            theme = xml(package, theme_name)
            fonts.extend(n.get('typeface') for n in theme.findall('.//a:fontScheme//a:latin', NS) if n.get('typeface'))
            colors.extend(n.get('val') for n in theme.findall('.//a:clrScheme//a:srgbClr', NS))
    for index, sid in enumerate(presentation.findall('p:sldIdLst/p:sldId', NS), 1):
        name = targets.get(sid.get('{%s}id' % NS['r']), '').lstrip('/')
        slide = xml(package, name)
        shapes, title = [], ''
        for shape in slide.findall('.//p:spTree/p:sp', NS):
            text = '\n'.join(''.join(t.text or '' for t in p.findall('.//a:t', NS))
                             for p in shape.findall('.//a:p', NS)).strip()
            placeholder = shape.find('p:nvSpPr/p:nvPr/p:ph', NS)
            role = placeholder.get('type', 'body') if placeholder is not None else 'text'
            if role in ('title', 'ctrTitle') and text:
                title = text
            transform = shape.find('p:spPr/a:xfrm', NS)
            box = {}
            if transform is not None:
                for tag, attrs in [('off', ('x', 'y')), ('ext', ('cx', 'cy'))]:
                    node = transform.find('a:' + tag, NS)
                    if node is not None:
                        box.update({attr: round(int(node.get(attr, 0)) / 360000, 2) for attr in attrs})
            for run in shape.findall('.//a:rPr', NS):
                if run.get('sz'):
                    sizes.append(int(run.get('sz')) / 100)
                fonts.extend(n.get('typeface') for n in run.findall('a:latin', NS) if n.get('typeface'))
                colors.extend(n.get('val') for n in run.findall('a:solidFill/a:srgbClr', NS))
            shapes.append(dict(role=role, text=text[:1500], box=box))
        title = title or next((s['text'].split('\n')[0] for s in shapes if s['text']), '第 {} 页'.format(index))
        slides.append(dict(title=title[:300], shapes=shapes[:60]))
    return dict(kind='ppt', format=dict(DEFAULT_FORMAT),
                headings=list(dict.fromkeys(s['title'] for s in slides))[:80],
                outline=[dict(title=s['title'], level=1) for s in slides][:300],
                presentation=dict(width=round(int(size.get('cx')) / 360000, 2),
                                  height=round(int(size.get('cy')) / 360000, 2),
                                  fonts=list(dict.fromkeys(fonts))[:20],
                                  colors=list(dict.fromkeys(colors))[:20],
                                  sizes=sorted(set(sizes))[:30], slides=slides[:100]),
                stats=dict(slides=len(slides)),
                warnings=['已提取幻灯片标题、主题色、字体及显式文本框位置。母版继承位置、图表、动画和媒体保存在原 PPTX 中；下方是结构示意。',
                          '用于技术标时采用提取的章节结构与下方 Word 排版设置。PPT 页面版式作为预设资料保存。'])


def parse_template(data):
    with zipfile.ZipFile(io.BytesIO(data)) as package:
        if len(package.infolist()) > 4000 or sum(i.file_size for i in package.infolist()) > 400 * 1024 * 1024:
            raise ValueError('模板文件解压后过大')
        if 'word/document.xml' in package.namelist():
            return word_template(package)
        if 'ppt/presentation.xml' in package.namelist():
            return ppt_template(package)
        raise ValueError('请选择 DOCX 或 PPTX 成果文件，旧版 DOC/PPT 请先另存为新格式')
