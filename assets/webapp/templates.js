const standardFormat = {
  font: '宋体', size: 12, headingFont: '黑体', headingSize: 16, subheadingSize: 14,
  line: 1.5, before: 0, after: 6, firstLine: 24, align: 'both',
  width: 210, height: 297, top: 25.4, bottom: 25.4, left: 25.4, right: 25.4
};
let presets = [];
let editingTemplate;
let templateDirty = false;

function templateSnapshot(value) {
  const {source, previewPdf, ...settings} = value;
  return structuredClone(settings);
}

async function initTemplates() {
  presets = (await store('getAll', undefined, 'templates')).sort((a, b) =>
    a.name.localeCompare(b.name, 'zh-CN', {numeric: true}));
  if (!presets.length) {
    const first = {...template, id: crypto.randomUUID(), name: '模板一', kind: 'word',
      format: {...standardFormat}, updated: Date.now()};
    const second = {...defaultTemplate, id: crypto.randomUUID(), name: '模板二', kind: 'word',
      format: {...standardFormat, font: '仿宋', size: 14, line: 1.75}, updated: Date.now()};
    await store('put', first, 'templates');
    await store('put', second, 'templates');
    presets = [first, second];
  }
  template = presets.find(p => p.id === localStorage.getItem('bid-active-template')) || presets[0];
  editingTemplate = structuredClone(template);
  updateTemplateChoice();
  $('project-template').onchange = event => {
    template = presets.find(p => p.id === event.target.value);
    localStorage.setItem('bid-active-template', template.id);
  };
  $('import-config').onclick = () => {
    if (leaveTemplate()) $('template-config').click();
  };
  $('template-config').onchange = event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    run('正在读取模板配置…', async () => {
      if (file.size > 400 * 1024 * 1024) throw Error('模板配置不能超过 400 MB。');
      const data = JSON.parse(await file.text());
      if (typeof data.name !== 'string' || !Array.isArray(data.headings) ||
          !data.headings.length || data.headings.some(h => typeof h !== 'string' || !h.trim()) ||
          typeof data.instructions !== 'string') throw Error('模板配置缺少有效名称、章节或正文要求。');
      const format = {...standardFormat};
      for (const key of Object.keys(format)) {
        if (data.format?.[key] === undefined) continue;
        if (typeof data.format[key] !== typeof format[key] ||
            (typeof format[key] === 'number' && !Number.isFinite(data.format[key]))) {
          throw Error('模板排版参数无效。');
        }
        format[key] = data.format[key];
      }
      editingTemplate = {id: crypto.randomUUID(), name: data.name, headings: data.headings,
        instructions: data.instructions, format, kind: 'word',
        warnings: ['已载入章节与 Word 排版配置，保存前请核对参数。原始成果与 PPT 页面资料可通过上传成果单独导入。']};
      if (data.sourceBase64) {
        if (typeof data.sourceBase64 !== 'string') throw Error('模板原文件数据无效。');
        const bytes = Uint8Array.from(atob(data.sourceBase64), char => char.charCodeAt(0));
        if (bytes.length > 400 * 1024 * 1024) throw Error('模板原文件超过 400 MB。');
        const source = new File([bytes], data.sourceName || '模板原文件.docx');
        const parsed = await post('template', source);
        editingTemplate = {...editingTemplate, ...parsed, name: data.name, headings: data.headings,
          instructions: data.instructions, format, source, sourceName: source.name};
      }
      templateDirty = true;
      renderTemplates();
      report('配置已载入，请核对后保存预设。');
    });
  };
  $('new-template').onclick = () => {
    if (!leaveTemplate()) return;
    editingTemplate = {id: crypto.randomUUID(), name: '模板' + (presets.length + 1),
      kind: 'word', headings: [...defaultTemplate.headings], instructions: defaultTemplate.instructions,
      format: {...standardFormat}};
    templateDirty = true;
    renderTemplates();
  };
  $('import-template').onclick = () => {
    if (leaveTemplate()) $('template-file').click();
  };
  $('template-file').onchange = event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    run('正在解析成果的章节、字体和页面布局…', async () => {
      if (!/\.(docx|pptx)$/i.test(file.name) || file.size > 400 * 1024 * 1024) {
        throw Error('请选择不超过 400 MB 的 DOCX 或 PPTX 文件。');
      }
      const parsed = await post('template', file);
      editingTemplate = {...parsed, id: crypto.randomUUID(), name: file.name.replace(/\.[^.]+$/, ''),
        instructions: defaultTemplate.instructions, sourceName: file.name, source: file};
      templateDirty = true;
      renderTemplates();
      report('成果解析完成，请核对章节与排版参数后保存预设。');
    });
  };
  window.addEventListener('beforeunload', event => {
    if (templateDirty) { event.preventDefault(); event.returnValue = ''; }
  });
}

function updateTemplateChoice() {
  $('project-template').innerHTML = presets.map(p => `<option value="${p.id}">${html(p.name)} · ${p.kind === 'ppt' ? 'PPT 结构' : 'Word'}</option>`).join('');
  $('project-template').value = template.id;
}

function leaveTemplate() {
  return !templateDirty || window.confirm('当前模板有未保存的编辑，放弃这些编辑并继续吗？');
}

function renderTemplates() {
  const value = editingTemplate;
  $('template-list').innerHTML = presets.map(p => `
    <button class="template-card ${p.id === value.id ? 'selected' : ''}" data-preset="${p.id}">
      <span class="file-type ${p.kind}">${p.kind === 'ppt' ? 'PPT' : 'W'}</span>
      <span><strong>${html(p.name)}</strong><small>${p.headings.length} 个章节 · ${p.sourceName ? '成果导入' : '自定义预设'}</small>
      ${p.id === template.id ? '<small class="default-label">当前选用</small>' : ''}</span>
    </button>`).join('');
  for (const button of $('template-list').querySelectorAll('[data-preset]')) {
    button.onclick = () => {
      if (!leaveTemplate()) return;
      editingTemplate = structuredClone(presets.find(p => p.id === button.dataset.preset));
      templateDirty = false;
      renderTemplates();
    };
  }
  const format = {...standardFormat, ...value.format};
  const numeric = [
    ['size','正文字号（pt）',6,72], ['headingSize','一级标题（pt）',6,72],
    ['subheadingSize','二级标题（pt）',6,72], ['line','行距倍数',.5,5],
    ['before','段前（pt）',0,100], ['after','段后（pt）',0,100],
    ['firstLine','首行缩进（pt）',0,100], ['width','页面宽（mm）',100,600],
    ['height','页面高（mm）',100,600], ['top','上边距（mm）',0,80],
    ['bottom','下边距（mm）',0,80], ['left','左边距（mm）',0,80], ['right','右边距（mm）',0,80]
  ];
  $('template-editor').innerHTML = `
    <form id="preset-form">
      <div class="title-row"><h3>${value.sourceName ? '解析结果与模板设置' : '模板设置'}</h3>
        <span class="save-state">${templateDirty ? '待保存' : '已保存'}</span></div>
      <label>模板名称<input name="name" required maxlength="80" value="${html(value.name)}"></label>
      ${value.sourceName ? `<div class="source-info"><strong>${html(value.sourceName)}</strong>
        <p>${value.kind === 'ppt' ? `${value.stats.slides} 张幻灯片 · ${value.presentation.width} × ${value.presentation.height} cm` :
          `${value.stats.paragraphs} 个段落 · ${value.stats.tables} 个表格 · ${value.stats.images} 个图片对象`}</p>
        <button type="button" id="download-source" class="text-button">下载原始成果</button></div>` : ''}
      ${(value.warnings || []).map(w => `<p class="parse-note">${html(w)}</p>`).join('')}
      ${wordPreviewMarkup(value)}
      <div class="editor-columns"><div>
        <h3>章节结构</h3>
        <label>一级标题（每行一个）<textarea name="headings" rows="8" required>${html(value.headings.join('\n'))}</textarea></label>
        ${value.outline?.length ? `<details><summary>查看解析的原始标题层级（${value.outline.length} 项）</summary><ul class="outline-tree">${value.outline.map(row =>
          `<li style="margin-left:${Math.min(row.level - 1, 5) * 16}px">${row.level} 级 · ${html(row.title)}</li>`).join('')}</ul></details>` : ''}
        <label>正文编写要求<textarea name="instructions" rows="4">${html(value.instructions)}</textarea></label>
      </div><div><h3>Word 排版设置</h3>
        <div class="format-grid">
          <label>正文字体<input name="font" required maxlength="80" value="${html(format.font)}"></label>
          <label>标题字体<input name="headingFont" required maxlength="80" value="${html(format.headingFont)}"></label>
          ${numeric.map(([key, label, min, max]) => `<label>${label}<input name="${key}" type="number" min="${min}" max="${max}" step="0.01" required value="${format[key]}"></label>`).join('')}
          <label>正文对齐<select name="align">${[['both','两端对齐'],['left','左对齐'],['center','居中'],['right','右对齐']].map(([key,label]) =>
            `<option value="${key}" ${format.align === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
        </div>
      </div></div>
      <details ${value.source ? '' : 'open'}><summary>新初稿统一排版示意</summary><div id="format-preview"></div></details>
      ${value.presentation ? `<details open><summary>PPT 主题与页面结构</summary>
        <p class="hint">主题字体 · ${html(value.presentation.fonts.join('、') || '未识别')}</p>
        <div class="swatches">${value.presentation.colors.filter(c => /^[0-9a-f]{6}$/i.test(c)).map(c =>
          `<span style="background:#${c}" title="#${c}"></span>`).join('')}</div>
        <div class="slide-list">${value.presentation.slides.map((s, i) =>
          `<details><summary>${i + 1}. ${html(s.title)}</summary><div class="slide-layout">${s.shapes.map(shape =>
            `<p><strong>${html(shape.role)}</strong> ${html(shape.text || '空占位符')}<small>${Object.keys(shape.box).length ? html(JSON.stringify(shape.box)) + ' cm' : '位置继承自母版或布局'}</small></p>`).join('')}</div></details>`).join('')}</div></details>` : ''}
      <div class="editor-actions">
        <button type="submit">保存预设</button><button type="button" id="use-template" class="secondary">保存并用于新项目</button>
        <button type="button" id="copy-template" class="text-button">另存为新模板</button>
        <button type="button" id="export-template" class="text-button">导出模板配置</button>
      </div>
    </form>`;
  const form = $('preset-form');
  form.oninput = () => {
    templateDirty = true;
    $('template-editor').querySelector('.save-state').textContent = '待保存';
    previewFormat();
  };
  form.onsubmit = event => {event.preventDefault(); persistTemplate(false);};
  $('use-template').onclick = () => persistTemplate(true);
  $('copy-template').onclick = () => {
    if (!form.reportValidity()) return;
    const copy = readTemplate();
    editingTemplate = {...copy, id: crypto.randomUUID(), name: copy.name + ' 副本'};
    templateDirty = true;
    renderTemplates();
  };
  $('export-template').onclick = () => run('正在打包模板配置与原文件…', async () => {
    if (!form.reportValidity()) return;
    const value = readTemplate();
    const configuration = templateSnapshot(value);
    if (value.source) {
      const bytes = new Uint8Array(await value.source.arrayBuffer());
      const chunks = [];
      for (let i = 0; i < bytes.length; i += 8192) chunks.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
      configuration.sourceBase64 = btoa(chunks.join(''));
      delete configuration.document;
    }
    download(new Blob([JSON.stringify(configuration, null, 2)], {type:'application/json'}),
      value.name + '.template.json');
    report('模板配置已导出，包含原始成果，可再次导入。');
  });
  if ($('download-source')) $('download-source').onclick = () => download(value.source, value.sourceName);
  previewFormat();
  bindWordPreview(value);
}

function readTemplate() {
  const data = new FormData($('preset-form'));
  const format = {...standardFormat};
  for (const key of Object.keys(format)) {
    format[key] = typeof format[key] === 'number' ? Number(data.get(key)) : data.get(key).trim();
  }
  return {...editingTemplate, name: data.get('name').trim(), headings: lines(data.get('headings')),
    instructions: data.get('instructions').trim(), format, updated: Date.now()};
}

function previewFormat() {
  const value = readTemplate();
  const format = value.format;
  const blocks = value.document?.blocks || [];
  const outline = value.outline || [];
  const levelOf = text => outline.find(row => row.title === text)?.level;
  const items = blocks.slice(0, 24).map(block => {
    if (block.type === 'table') return {type: 'table', table: block};
    if (!block.text) return {type: 'spacer', style: block.style || {}};
    const level = levelOf(block.text);
    return {type: level === 1 ? 'h4' : level === 2 ? 'h5' : 'p', text: block.text,
      style: block.style || {}, level};
  });
  if (!items.length) {
    items.push({type: 'h4', text: value.headings[0] || '第一章 施工部署', style: {align: 'center'}, level: 1},
      {type: 'h5', text: '1.1 施工准备', style: {align: 'center'}, level: 2},
      {type: 'p', text: '本工程按照已确认的施工计划开展各项工作，统筹人员、材料与设备配置，落实质量检查和安全管理要求。', style: {}});
  }
  const tableInfo = {};
  const parts = items.map((item, index) => {
    if (item.type === 'table') {
      const table = item.table;
      const widths = table.columns?.length ? table.columns
        : table.rows[0]?.cells.map(cell => cell.colSpan) || [];
      const total = widths.reduce((sum, width) => sum + width, 0) || 1;
      const colgroup = `<colgroup>${widths.map(width => `<col style="width:${(width / total * 100).toFixed(2)}%">`).join('')}</colgroup>`;
      const styles = [];
      const rows = table.rows.map(row => `<tr>${row.cells.map(cell => {
        const sample = cell.blocks.find(b => b.type === 'paragraph' && b.text) || cell.blocks[0];
        styles.push({...sample?.style,
          bold: sample?.runs?.some(run => run.style?.b || run.style?.bold),
          vAlign: cell.properties?.children?.find(node => node.tag === 'vAlign')?.attrs?.val});
        const text = cell.blocks.filter(b => b.type === 'paragraph').map(b => b.text).join(' ').trim();
        const colSpan = cell.colSpan > 1 ? ` colspan="${cell.colSpan}"` : '';
        const rowSpan = cell.rowSpan > 1 ? ` rowspan="${cell.rowSpan}"` : '';
        return `<td${colSpan}${rowSpan}>${html(text || '　')}</td>`;
      }).join('')}</tr>`).join('');
      tableInfo[index] = {styles, total};
      return `<table class="preview-table" data-index="${index}">${colgroup}${rows}</table>`;
    }
    if (item.type === 'spacer') return `<p class="preview-spacer" data-index="${index}"></p>`;
    return `<${item.type} class="preview-text" data-index="${index}">${html(item.text)}</${item.type}>`;
  });
  $('format-preview').innerHTML = `<div class="paper-preview">${parts.join('')}</div>`;
  const paper = $('format-preview').firstElementChild;
  paper.style.fontFamily = format.font;
  paper.style.aspectRatio = format.width / format.height;
  paper.style.padding = `${format.top / format.width * 100}% ${format.right / format.width * 100}% ${format.bottom / format.width * 100}% ${format.left / format.width * 100}%`;
  const pxPerMm = paper.getBoundingClientRect().width / format.width;
  const pt = size => (Number(size) || 0) * 25.4 / 72 * pxPerMm;
  const alignment = align => align === 'both' ? 'justify' : align || 'left';
  const contentWidth = format.width - format.left - format.right;
  for (const element of paper.querySelectorAll('[data-index]')) {
    const item = items[Number(element.dataset.index)];
    if (item.type === 'table') {
      const info = tableInfo[Number(element.dataset.index)];
      element.style.width = Math.min(100, info.total / contentWidth * 100).toFixed(2) + '%';
      for (const [index, cell] of [...element.querySelectorAll('td')].entries()) {
        const style = info.styles[index] || {};
        cell.style.fontFamily = style.font || format.font;
        cell.style.fontSize = pt(style.size || format.size) + 'px';
        cell.style.lineHeight = style.line || format.line;
        cell.style.textAlign = alignment(style.align || format.align);
        cell.style.textIndent = pt(style.firstLine || 0) + 'px';
        cell.style.fontWeight = style.bold ? 'bold' : 'normal';
        cell.style.verticalAlign = style.vAlign === 'center' ? 'middle' : style.vAlign || 'top';
      }
    } else if (item.type === 'spacer') {
      element.style.height = pt(item.style.line || 3) + 'px';
      element.style.margin = '0';
    } else {
      const heading = item.level === 1 || item.level === 2;
      element.style.fontFamily = heading ? format.headingFont : format.font;
      element.style.fontSize = pt(heading ? (item.level === 1 ? format.headingSize : format.subheadingSize) : format.size) + 'px';
      element.style.fontWeight = heading || item.style.b ? 'bold' : 'normal';
      element.style.textAlign = alignment(item.style.align || (heading ? 'center' : format.align));
      element.style.lineHeight = item.style.line || format.line;
      element.style.textIndent = pt(item.style.firstLine || (heading ? 0 : format.firstLine)) + 'px';
      element.style.margin = `${pt(item.style.before ?? format.before)}px 0 ${pt(item.style.after ?? format.after)}px`;
    }
  }
}

function persistTemplate(use) {
  if (!$('preset-form').reportValidity()) return;
  const value = readTemplate();
  if (!value.name || !value.headings.length || !value.format.font || !value.format.headingFont) {
    return report('请填写模板名称、字体和至少一个一级标题。', true);
  }
  if (value.format.left + value.format.right >= value.format.width ||
      value.format.top + value.format.bottom >= value.format.height) {
    return report('页边距总和须小于页面尺寸。', true);
  }
  run('正在保存模板…', async () => {
    await store('put', value, 'templates');
    const index = presets.findIndex(p => p.id === value.id);
    if (index < 0) presets.push(value);
    else presets[index] = value;
    if (use || template.id === value.id) {
      template = value;
      localStorage.setItem('bid-active-template', value.id);
    }
    editingTemplate = structuredClone(value);
    templateDirty = false;
    updateTemplateChoice();
    renderTemplates();
    report(use ? '预设已保存并选用，下一次上传项目将使用此模板。' : '模板预设已保存。');
  });
}
