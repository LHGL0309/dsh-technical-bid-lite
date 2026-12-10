let wordPreviewVersion = 0;
let wordPdfUrl;

function collectTables(blocks) {
  const tables = [];
  for (const block of blocks || []) {
    if (block.type !== 'table') continue;
    tables.push(block);
    for (const row of block.rows) for (const cell of row.cells) tables.push(...collectTables(cell.blocks));
  }
  return tables;
}

function wordPreviewMarkup(value) {
  if (value.kind !== 'word' || !value.source) return '';
  const tables = collectTables(value.document?.blocks);
  return `<section class="word-original">
    <div class="title-row"><h3>原成果预览</h3><div class="actions">
      <button type="button" id="view-original" class="secondary">原文预览</button>
      <button type="button" id="view-word-pdf" class="secondary">Word 原版分页</button>
      <button type="button" id="reparse-word" class="text-button">重新解析结构</button></div></div>
    <p class="hint" id="word-preview-status">正在生成原版分页预览…</p>
    <div id="word-preview-host"></div>
    ${tables.length ? `<details class="table-inspector"><summary>已解析 ${tables.length} 张表格，查看单元格结构</summary>
      <label>选择表格<select id="inspect-table">${tables.map((table, i) =>
        `<option value="${i}">表格 ${i + 1} · ${table.rows.length} 行 · ${table.columns.length} 列</option>`).join('')}</select></label>
      <div id="table-structure"></div></details>` :
      '<p class="hint">旧版预设可点击“重新解析结构”补充表格数据，再保存。</p>'}
    </section>`;
}

function showTableStructure(tables, index) {
  const table = tables[index];
  if (!table) return;
  const target = $('table-structure');
  target.replaceChildren();
  const element = document.createElement('table');
  const grid = document.createElement('colgroup');
  const total = table.columns.reduce((sum, width) => sum + width, 0);
  for (const width of table.columns) {
    const col = document.createElement('col');
    if (total) col.style.width = width / total * 100 + '%';
    grid.append(col);
  }
  element.append(grid);
  for (const row of table.rows) {
    const tr = document.createElement('tr');
    for (const cell of row.cells) {
      const td = document.createElement('td');
      td.colSpan = cell.colSpan;
      td.rowSpan = cell.rowSpan;
      for (const block of cell.blocks) {
        const paragraph = document.createElement('p');
        paragraph.textContent = block.type === 'paragraph' ? block.text : '（嵌套表格，见原文预览）';
        td.append(paragraph);
      }
      tr.append(td);
    }
    element.append(tr);
  }
  target.append(element);
}

function showWordPdf(value) {
  const host = $('word-preview-host');
  if (!host || !host.isConnected) return false;
  if (wordPdfUrl) { URL.revokeObjectURL(wordPdfUrl); wordPdfUrl = undefined; }
  wordPdfUrl = URL.createObjectURL(value.previewPdf);
  const frame = document.createElement('iframe');
  frame.title = 'Microsoft Word 原版分页预览';
  frame.src = wordPdfUrl;
  host.replaceChildren(frame);
  $('word-preview-status').textContent = '由本机 Microsoft Word 排版，原表格、合并单元格与页码均与成果文件一致。';
  return true;
}

async function renderOriginalWord(value, preferHtml = false) {
  const version = ++wordPreviewVersion;
  const host = $('word-preview-host');
  const label = $('word-preview-status');
  if (!host || value.kind !== 'word') return;
  if (!preferHtml) {
    if (value.previewPdf) {
      showWordPdf(value);
      return;
    }
    label.textContent = '正在使用本机 Word 生成原版分页预览…';
    try {
      const pdf = await post('word-preview', value.source);
      if (version !== wordPreviewVersion || !host.isConnected) return;
      value.previewPdf = pdf;
      editingTemplate.previewPdf = pdf;
      if (showWordPdf(value)) report('原版分页预览已生成，表格与原文一致。');
      return;
    } catch (error) {
      if (version !== wordPreviewVersion || !host.isConnected) return;
      label.textContent = 'Word 原版预览不可用，已切换为浏览器渲染，表格位置可能有差异。';
    }
  }
  if (wordPdfUrl) { URL.revokeObjectURL(wordPdfUrl); wordPdfUrl = undefined; }
  const frame = document.createElement('iframe');
  frame.title = '原 Word 正文与表格预览';
  frame.setAttribute('sandbox', 'allow-same-origin');
  const loaded = new Promise(resolve => frame.onload = resolve);
  frame.srcdoc = '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data: blob:"><style>body{margin:0;background:#e9edf3}.docx-wrapper{padding:16px!important}section.docx{margin-bottom:16px!important}</style></head><body><div id="styles"></div><div id="document"></div></body></html>';
  host.replaceChildren(frame);
  try {
    await loaded;
    if (version !== wordPreviewVersion || !frame.isConnected) return;
    await docx.renderAsync(await value.source.arrayBuffer(),
      frame.contentDocument.getElementById('document'), frame.contentDocument.getElementById('styles'),
      {useBase64URL: true, renderAltChunks: false, ignoreLastRenderedPageBreak: false,
        renderHeaders: true, renderFooters: true, breakPages: true});
    if (version !== wordPreviewVersion || !frame.isConnected) return;
    for (const link of frame.contentDocument.querySelectorAll('a')) link.removeAttribute('href');
    const count = frame.contentDocument.querySelectorAll('table').length;
    label.textContent = `浏览器渲染已显示原文件正文和 ${count} 张表格；表格排版可能与 Word 不同，请切换“Word 原版分页”核对。`;
  } catch (error) {
    if (version === wordPreviewVersion) label.textContent = '原文预览失败，可尝试 Word 原版分页或下载原始成果。';
  }
}

function bindWordPreview(value) {
  if (!$('word-preview-host')) return;
  $('view-original').onclick = () => renderOriginalWord(value, true);
  $('view-word-pdf').onclick = () => run('正在使用本机 Word 生成原版分页预览…', async () => {
    const version = ++wordPreviewVersion;
    value.previewPdf = value.previewPdf || await post('word-preview', value.source);
    editingTemplate.previewPdf = value.previewPdf;
    if (version !== wordPreviewVersion) return;
    showWordPdf(value);
    report('原版分页预览已生成，表格与原文一致。');
  });
  $('reparse-word').onclick = () => run('正在补充表格与段落结构…', async () => {
    const existing = readTemplate();
    const result = await post('template', existing.source);
    editingTemplate = {...existing, document: result.document, outline: result.outline,
      stats: result.stats, warnings: result.warnings};
    templateDirty = true;
    renderTemplates();
    report('表格与原文结构已更新，请保存预设。');
  });
  const tables = collectTables(value.document?.blocks);
  if ($('inspect-table')) {
    $('inspect-table').onchange = event => showTableStructure(tables, Number(event.target.value));
    showTableStructure(tables, 0);
  }
  renderOriginalWord(value);
}
