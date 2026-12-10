const $ = id => document.getElementById(id);
const status = $('status');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const inline = text => esc(text).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
const report = (message, error = false) => {
  status.textContent = message;
  status.hidden = !message;
  status.style.borderColor = error ? '#e2a3a3' : '#9dc4f5';
  status.style.background = error ? '#fff0f0' : '#edf5ff';
};
async function get(path) {
  const response = await fetch(path);
  if (!response.ok) throw Error((await response.json()).error || '请求失败');
  return response.json();
}
async function post(path, data) {
  const response = await fetch(path, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)});
  if (!response.ok) throw Error((await response.json()).error || '请求失败');
  return response.json();
}

const STEPS = [
  ['Step0','判卷：定暗标/明标、页数上限、评标办法'],
  ['Step1','信息提取：字段表，开标日查不到必须问用户'],
  ['Step2','红线校验：暗标匿名、页数、字数、附表'],
  ['Step3','版式定型：A4 四边 1.27cm、宋体 10.5pt、两列表'],
  ['Step4','正文生成：六章骨架 + 文风三原则'],
  ['Step5','附表生成：表3 → 表2 → 表1，表4 末行合计'],
  ['Step6','自检：页数以 PDF 实测复核'],
  ['Step7','清单勾稽：台账 → 六组矩阵 → 三算，红灯 0'],
  ['Step8','审查闸门：初稿先出，派生会话审查'],
  ['Step9','自修复：新错法按五步回写规则']
];
const RULES = [
  '总页数＝招标公告限制页数−2；正文＝限制页数−5；末三块各 1 页',
  '暗标匿名：无单位名、人名、获奖、企业标准编号、徽标',
  '正文全部装两列表格；表格外非空段落必须为 0',
  '字号基线 10.5pt 不得再降；不许加大行距/空段落凑页',
  '技术参数必须落数字；取不到写“按设计要求”',
  '清单勾稽先于审查；红灯为 0 才进审查闸门',
  '初稿先出、审查派生；未解决项 0 且建议提交才写审查记录',
  '规则自修复：只许加严不许放宽，三处同步并留版本'
];
const SCRIPTS = [
  ['plan_dates.py','计划开工日、竣工日与节点日推算（K3）','python plan_dates.py --open 2026-10-21 --days 330'],
  ['probe_inputs.py','从目录识别招标文件、清单与关键字段','python probe_inputs.py <目录>'],
  ['build.py','按 content.py 装配六章与表1~表4为 docx','python build.py _c0.docx'],
  ['convert_batch.ps1','一个 Word 实例批量转 PDF，打印 PAGES=','convert_batch.ps1 -Build <项目>\\_build'],
  ['verify.py','版式自检：页面、表外段落、字号、列宽、匿名','python verify.py _c0.docx'],
  ['measure.py','逐页填充率量测','python measure.py _c0.pdf'],
  ['check_len.py','第二章“施工技术要点”200~250 字硬判据','python check_len.py'],
  ['check_all.py','一条命令串起版式、填充、勾稽、字数自检','python check_all.py _c0.docx _c0.pdf']
];

function renderMarkdown(text) {
  const lines = esc(text).split(/\r?\n/);
  const parts = [];
  let inCode = false, code = [], paragraph = [], list = [];
  const flushParagraph = () => {
    if (paragraph.length) { parts.push('<p>' + inline(paragraph.join(' ')) + '</p>'); paragraph = []; }
  };
  const flushList = () => {
    if (list.length) { parts.push('<ul>' + list.map(item => '<li>' + inline(item) + '</li>').join('') + '</ul>'); list = []; }
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('```')) {
      flushParagraph(); flushList();
      if (inCode) { parts.push('<pre>' + code.join('\n') + '</pre>'); code = []; }
      inCode = !inCode;
      continue;
    }
    if (inCode) { code.push(line); continue; }
    if (/^\|.*\|$/.test(line) && /^\|?[-: |]+\|?$/.test(lines[i + 1] || '')) {
      flushParagraph(); flushList();
      const head = line.trim('|').split('|').map(cell => cell.trim());
      i += 2;
      const rows = [];
      while (i < lines.length && /^\|.*\|$/.test(lines[i])) {
        rows.push(lines[i].trim('|').split('|').map(cell => cell.trim()));
        i++;
      }
      i--;
      parts.push('<table><thead><tr>' + head.map(cell => '<th>' + inline(cell) + '</th>').join('') + '</tr></thead><tbody>' +
        rows.map(row => '<tr>' + row.map(cell => '<td>' + inline(cell) + '</td>').join('') + '</tr>').join('') + '</tbody></table>');
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      flushParagraph(); flushList();
      const level = Math.min(heading[1].length + 1, 6);
      parts.push('<h' + level + '>' + inline(heading[2]) + '</h' + level + '>');
      continue;
    }
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    if (bullet) { flushParagraph(); list.push(bullet[1]); continue; }
    const ordered = line.match(/^\s*\d+\.\s+(.*)$/);
    if (ordered) { flushParagraph(); list.push(ordered[1]); continue; }
    if (!line.trim()) { flushParagraph(); flushList(); continue; }
    paragraph.push(line.trim());
  }
  flushParagraph(); flushList();
  if (inCode && code.length) parts.push('<pre>' + code.join('\n') + '</pre>');
  return parts.join('');
}

function setupStatic() {
  $('step-list').innerHTML = STEPS.map(([name, desc]) => `<li><b>${name}</b> ${esc(desc)}</li>`).join('');
  $('rule-list').innerHTML = RULES.map((rule, i) => `<li><b>${i + 1}.</b> ${esc(rule)}</li>`).join('');
  $('script-grid').innerHTML = SCRIPTS.map(([name, desc, cmd]) =>
    `<div class="script"><h3>${esc(name)}</h3><p class="hint">${esc(desc)}</p><code>${esc(cmd)}</code></div>`).join('');
}

async function loadTree() {
  try {
    const data = await get('/api/plugin/tree');
    const groups = {};
    for (const file of data.files) {
      const folder = file.path.includes('/') ? file.path.slice(0, file.path.lastIndexOf('/')) : '根目录';
      (groups[folder] = groups[folder] || []).push(file);
    }
    $('file-tree').innerHTML = Object.entries(groups).map(([folder, files]) =>
      `<div class="folder">${esc(folder)}</div>` + files.map(file =>
        `<button type="button" data-path="${esc(file.path)}" data-text="${file.text ? '1' : '0'}">${esc(file.name)}${file.text ? '' : ' ↓'}</button>`).join('')).join('');
    for (const button of $('file-tree').querySelectorAll('button[data-path]')) {
      button.onclick = () => button.dataset.text === '1'
        ? openFile(button.dataset.path)
        : window.open('/api/plugin/download?path=' + encodeURIComponent(button.dataset.path));
    }
    const skill = data.files.find(file => file.path.endsWith('SKILL.md'));
    if (skill) openFile(skill.path);
  } catch (error) { report(error.message, true); }
}

async function openFile(path) {
  try {
    const data = await get('/api/plugin/file?path=' + encodeURIComponent(path));
    $('file-view').innerHTML = renderMarkdown(data.content) + (data.truncated ? '<p class="hint">内容过长，已截断。</p>' : '');
    $('file-view').scrollTop = 0;
  } catch (error) { report(error.message, true); }
}

async function loadEvidence() {
  try {
    const data = await get('/api/plugin/evidence');
    if (data.error) throw Error(data.error);
    $('evidence-view').innerHTML = data.tables.map(table => `
      <details><summary>${esc(table.name)} · ${table.count} 条</summary>
      <table class="evidence-table"><thead><tr>${table.columns.map(c => '<th>' + esc(c) + '</th>').join('')}</tr></thead>
      <tbody>${table.sample.map(row => '<tr>' + row.map(cell => '<td>' + esc(cell) + '</td>').join('') + '</tr>').join('')}</tbody></table>
      </details>`).join('') || '<p class="hint">证据库暂无可读表。</p>';
  } catch (error) {
    $('evidence-view').innerHTML = '<p class="hint">' + esc(error.message) + '</p>';
  }
}

$('date-form').onsubmit = async event => {
  event.preventDefault();
  const form = new FormData(event.target);
  const output = $('date-output');
  output.hidden = false;
  output.textContent = '正在推算…';
  try {
    const result = await post('/api/plugin/plan', {
      open: form.get('open'), days: form.get('days'), nodes: form.get('nodes')
    });
    output.textContent = result.output;
    report(result.code ? '脚本返回非零，请检查输入。' : '日期推算完成。', !!result.code);
  } catch (error) { output.textContent = error.message; report(error.message, true); }
};

setupStatic();
loadTree();
loadEvidence();
