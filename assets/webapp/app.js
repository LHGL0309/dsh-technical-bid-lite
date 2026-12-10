const $ = id => document.getElementById(id);
const status = $('status');
const defaultTemplate = {
  headings: ['工程概况', '施工部署与进度计划', '主要施工方法', '质量保证措施', '安全文明施工与环境保护', '资源配置与应急管理'],
  instructions: '按确认后的目录逐节编写。结合本工程特点说明实施方法、控制要点及检查措施。'
};
let template = JSON.parse(localStorage.getItem('bid-template') || 'null') || defaultTemplate;
let current;
let busy = false;
const database = new Promise((resolve, reject) => {
  const request = indexedDB.open('technical-bids', 2);
  request.onupgradeneeded = () => {
    for (const name of ['projects', 'templates']) {
      if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name, {keyPath: 'id'});
    }
  };
  request.onblocked = () => report('请关闭其他已打开的技术标助手页面，然后刷新以升级模板库。', true);
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function store(method, value, collection = 'projects') {
  const db = await database;
  const tx = db.transaction(collection, ['put', 'delete'].includes(method) ? 'readwrite' : 'readonly');
  const table = tx.objectStore(collection);
  const request = value === undefined ? table[method]() : table[method](value);
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
}

const html = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[c]);
const lines = value => (typeof value === 'string' ? value.split(/\r?\n/).map(s => s.trim()).filter(Boolean) : []);
const report = (message, error = false) => {
  status.textContent = message;
  status.hidden = !message;
  status.classList.toggle('error', error);
};
async function post(path, data, extraHeaders = {}) {
  if (location.protocol === 'file:') {
    throw Error('请双击项目文件夹中的“启动技术标助手.cmd”，在打开的浏览器页面中使用上传和生成功能。');
  }
  const zipped = data instanceof Blob;
  const send = async url => {
    const response = await fetch(url, {
      method: 'POST',
      headers: zipped
        ? {...extraHeaders, 'Content-Type': data.type || 'application/zip'}
        : {'Content-Type': 'application/json', ...extraHeaders},
      body: zipped ? data : JSON.stringify(data)
    });
    if (!response.ok) throw Error((await response.json()).error || '请求失败');
    return ['docx', 'word-preview'].includes(path) ? response.blob() : response.json();
  };
  for (const url of ['/api/' + path, 'http://127.0.0.1:8765/api/' + path, '/action/' + path]) {
    try {
      return await send(url);
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
    }
  }
  let probe = '失败';
  try {
    const response = await fetch('/');
    probe = 'HTTP ' + response.status;
  } catch (error) {}
  throw Error(`本地服务未启动或已断开，请双击“启动技术标助手.cmd”重新打开页面。当前页面：${location.href}；接口：/api/${path}；首页探测：${probe}`);
}
async function run(message, action) {
  if (busy) return;
  busy = true;
  document.querySelectorAll('button').forEach(button => button.disabled = true);
  report(message);
  status.scrollIntoView({block: 'nearest'});
  try { await action(); }
  catch (error) { report(error.message, true); status.scrollIntoView({block: 'nearest'}); }
  finally {
    busy = false;
    document.querySelectorAll('button').forEach(button => button.disabled = false);
    $('work').inert = false;
  }
}
async function save() {
  current.updated = Date.now();
  await store('put', current);
}
function show(page) {
  for (const id of ['home', 'work', 'results', 'templates', 'help']) $(id).hidden = id !== page;
  $('hero').hidden = page !== 'home';
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('active', a.hash === '#' + page));
}
function renderWork() {
  const {project, files, outline, chapters} = current;
  $('work').innerHTML = `
    <h2>核对招标资料</h2>
    <p class="hint">本项目模板 · ${html(current.template.name || '原有模板')}</p>
    <p class="hint">${files.length} 份文件 · ${files.filter(file => file.text).length} 份已提取文字
      · ${files.some(file => file.kind === '答疑文件') ? '发现答疑文件，请核对变更' : '未识别到答疑文件'}</p>
    ${files.map(file => `<details><summary>${html(file.kind)} · ${html(file.name)} · ${html(file.status)}</summary>
      <pre>${html(file.text.slice(0, 2500) || '无可预览文字')}${file.text.length > 2500 ? '\n…' : ''}</pre></details>`).join('')}
    <form id="project-form">
      ${[['name','项目名称'],['duration','工期'],['scope','工程范围'],['openDate','开标日期（执行本 K3：查不到必须填，禁止推定）']].map(([key,label]) =>
        `<label>${label}<input name="${key}" value="${html(project[key])}" placeholder="待核对"></label>`).join('')}
      <div class="actions"><button type="button" id="back-home">← 返回上一步</button>
        <button type="button" id="make-draft">按插件骨架直接出初稿</button>
        <button type="button" id="save-project">保存编辑</button></div>
      <p class="hint">目录固定为执行本六章，不再单独确认；初稿在“我的成果”里下载。</p>
    </form>`;
  $('back-home').onclick = () => { location.hash = ''; };
  $('make-draft').onclick = () => run('正在出初稿…', async () => { capture(); await autoDraft(); });
  $('save-project').onclick = () => run('正在保存', async () => {
    capture();
    await save();
    renderWork();
    report('已保存');
  });
  $('project-form').onsubmit = event => {
    event.preventDefault();
    run('正在出初稿…', async () => { capture(); await autoDraft(); });
  };
}
const APP_BUILD = '1.9.2';

// 附表清单：与 server.py 的 TABLE_COUNTS 一一对应，标签用于「本稿缺：…」提示。
const ATTACHMENTS = [
  ['progress', '表3 进度表'],   // 表3 先做：表2 的阶段名必须与它逐字一致
  ['labor', '表2 劳动力表'],
  ['equipment', '表1 机械表'],
  ['parallel', '表3-1 并行工序表'],
  ['land', '表4 临时用地表'],
];

const EXEC_CHAPTERS = [
  '第一章、总体施工部署及人员配置说明',
  '第二章、主要施工方案',
  '第三章、工程建设重难点解决方案',
  '第四章、工程质量保障措施',
  '第五章、施工进度计划和保障措施',
  '第六章、安全生产、文明施工、环境保护措施',
];

/** 解析完直接出初稿：定目录（按插件骨架）→ 逐章写正文 → 装配 Word → 跳到成果。 */
async function autoDraft() {
  const materials = source(current.files);
  if (!materials.length) throw Error('没有可用文字（扫描件请先 OCR），无法生成初稿。');
  // 原文按 4 万字符截断过，直接喂给每章会丢事实：先分批抽成一张事实卡，后面各章只带这张卡。
  report(current.files.length + ' 份资料解析完成，正在分批抽取关键事实…');
  let card = '';
  // 事实卡要基于全文抽；source() 的 10 万总量均分只用于「没有卡」时的兜底请求。
  const fullMaterials = current.files
    .filter(file => file.text)
    .map(({name, kind, text}) => ({name, kind, text}));
  let prepared = null;   // 要在 try 外可见：开标日期与页数上限都从它取
  try {
    prepared = await post('prepare', {materials: fullMaterials,
      fileNames: [current.filename].concat((current.files || []).map(file => file.name)).filter(Boolean)});
    card = typeof prepared.card === 'string' ? prepared.card : '';
    if (prepared.pageLimit) current.pageLimit = prepared.pageLimit;
    if (prepared.ledger) {
      current.ledger = prepared.ledger;   // §12.1 关键量台账：附表与正文都从它取数
      const led = prepared.ledger;
      report('关键量台账：' + led.items.length + ' 条分部分项；清单 ' + led.total + ' 字，分 ' + led.chunks +
        ' 段解析，覆盖 ' + led.chars + ' 字' + (led.truncated ? '（超出上限，尾部未解析，请拆分上传）' : ''));
    }
  } catch (error) {
    card = '';
    prepared = null;
  }
  // 执行本 §六 表3 取数第 2 条：开标日期查不到时必须停下来问用户，禁止自行推定。
  const openInfo = (prepared && prepared.open) || {};
  const openDate = (current.openDate || '').trim() || (openInfo.source === '正文' ? openInfo.value : '');
  if (!openDate) {
    location.hash = 'work';
    throw Error('缺开标日期：执行本规定查不到开标日必须停下来问，不能推定。请在「开标日期」里填 YYYY-MM-DD 后再出稿' +
      (openInfo.hint ? '（文件名里看到 ' + openInfo.hint + '，确认后填进来）' : '') + '。');
  }
  current.openDate = openDate;
  const facts = card ? [{name: '事实卡', kind: '事实卡', text: card}] : materials;
  report(card
    ? '事实卡已生成（' + card.length + ' 字），正在按插件骨架定目录…'
    : '未能生成事实卡，改用原文定目录（精准度会下降）…');
  const outlined = await generateOrDispatch({
    action: 'outline', materials: facts, card: card, project: current.project,
    template: {headings: EXEC_CHAPTERS.map(title => ({title})), instructions: ''},
  });
  const proposed = outlined.outline;
  // 只有第一、二章有二级标题；第三~六章返回空 children 是正常的。
  if (!Array.isArray(proposed) || proposed.length !== EXEC_CHAPTERS.length ||
      proposed.slice(0, 2).some(chapter => !Array.isArray(chapter?.children) || !chapter.children.length)) {
    throw Error('目录结构不完整，请重试。');
  }
  current.template = Object.assign({}, current.template, {headings: EXEC_CHAPTERS});
  current.outline = EXEC_CHAPTERS.map((title, i) => ({
    title,
    children: (proposed[i]?.children || []).map(t => String(t).trim()).filter(Boolean),
  }));
  // 页数预算（等目录定了才知节数）：成果＝限制页数−2；正文（含表1~表4）＝限制页数−5；末三块各 1 页。
  // 正文文字容量按引擎实测 1,240 字符/页（8 页配置实跑 6,094~6,500 字符）。
  const limitN = Number(current.pageLimit) || 0;
  const bodyChars = limitN ? Math.max(1200, (limitN - 5) * 1240) : 6200;
  const sectionTotal = current.outline.reduce((sum, chapter) => sum + chapter.children.length, 0);
  const blockTotal = current.outline.filter(chapter => !chapter.children.length).length; // 第三~六章各一张表
  const units = sectionTotal + blockTotal * 1.5;                                            // 整章表约等于 1.5 节
  const charCap = units ? Math.max(120, Math.floor(bodyChars / units)) : 0;
  if (charCap) report('页数预算：限制 ' + limitN + ' 页 → 出 ' + (limitN - 2) + ' 页；正文（含四附表）' +
    Math.max(1, limitN - 5) + ' 页、约 ' + bodyChars + ' 字；' + sectionTotal + ' 节 + ' + blockTotal +
    ' 张整章表，每节约 ' + charCap + ' 字');
  for (const key of ['name', 'duration', 'scope']) {
    if (!current.project[key] && typeof outlined.project?.[key] === 'string') current.project[key] = outlined.project[key];
  }
  if (!current.project.name) current.project.name = String(current.filename || '').replace(/\.[^.]+$/, '');
  current.chapters = [];
  current.draft = null;
  await save();
  // 一节一请求：单次输出小，JSON 就不会被长度或推理预算截断（整章一次性最容易崩在这）。
  for (const [i, chapter] of current.outline.entries()) {
    const sections = [];
    if (!chapter.children.length) {
      // 第三~六章：模板里没有二级标题，整章一张两列表。
      report('正在写正文 第 ' + (i + 1) + '/' + current.outline.length + ' 章：' + chapter.title);
      const result = await generateOrDispatch({action: 'chapter_rows', card: card, materials: facts,
        project: current.project, chapterTitle: chapter.title, chapterIndex: i + 1,
        charCap: Math.round((charCap || 0) * 1.5) || undefined});
      const rows = Array.isArray(result.rows) ? result.rows.filter(row => row && (row.label || row.text)) : [];
      if (!rows.length) throw Error('「' + chapter.title + '」这一章没写出来，请重试。');
      current.chapters[i] = { title: chapter.title, sections: [], rows };
      await save();
      continue;
    }
    for (const [j, title] of chapter.children.entries()) {
      report('正在写正文 第 ' + (i + 1) + '/' + current.outline.length + ' 章 · 第 ' +
        (j + 1) + '/' + chapter.children.length + ' 节：' + title);
      let one = null;
      for (let attempt = 0; attempt < 2 && !one; attempt += 1) {
        try {
          const result = await generateOrDispatch({
            action: 'section', materials: facts, card: card, project: current.project,
            chapter, section: title, chapterIndex: i + 1, charCap: charCap || undefined, instructions: '',
          });
          const rows = Array.isArray(result.rows)
            ? result.rows.filter(row => row && (row.label || row.text))
            : [];
          if (Array.isArray(result.paragraphs) && result.paragraphs.length) {
            one = { title: result.title || title, paragraphs: result.paragraphs.filter(p => typeof p === 'string' && p.trim()), rows };
          } else if (rows.length) {
            one = { title: result.title || title, paragraphs: [], rows };
          }
        } catch (error) {
          if (attempt === 1) throw error;
        }
      }
      if (!one || (!one.paragraphs.length && !one.rows.length)) throw Error('「' + title + '」这一节没写出来，请重试。');
      sections.push(one);
      current.chapters[i] = { title: chapter.title, sections: sections.slice() };
      await save();
    }
    current.chapters[i] = { title: chapter.title, sections };
    await save();
  }
  // 附表：逐张单独请求，单张失败只记一笔，不能因此中断出稿。
  const tables = {};
  const missing = [];
  const fileNames = [current.filename].concat((current.files || []).map(file => file.name)).filter(Boolean);
  let stages = [];
  for (const [kind, label] of ATTACHMENTS) {
    report('正在生成' + label + '…');
    try {
      const result = await generateOrDispatch({action: 'table', kind, card, project: current.project,
        fileNames, materials: facts, openDate: current.openDate || '', limit: current.pageLimit || '',
        ledger: current.ledger || undefined,
        stages: kind === 'labor' ? stages : undefined});
      if (result && result.dates) current.dates = result.dates;
      // filled=0 表示资料里没有这张表需要的信息：带着说明进“缺表”，不要拿空行冒充有数据。
      if (Array.isArray(result.rows) && result.rows.length && Number(result.filled) > 0) {
        tables[kind] = result.rows;
        if (kind === 'progress') {
          stages = result.rows.map(row => String(row.name || '').trim()).filter(Boolean);
          tables.stages = stages;
        }
      } else missing.push(label + '（资料里没有这项信息）');
    } catch (error) {
      missing.push(label);
    }
  }
  tables.subcontract = true;
  report('正文与附表写完，正在装配 Word 初稿…');
  let audit = null;
  if (current.ledger) {
    try {
      audit = await post('reconcile', {ledger: current.ledger, chapters: current.chapters,
        tables, project: current.project});
      current.audit = audit;
      if (audit && !audit.ok) {
        report('勾稽预警：' + audit.unmatched.length + ' 处量值在台账里找不到（如 ' +
          audit.unmatched.slice(0, 2).map(x => x.chapter + '里的 ' + x.value).join('、') + '），请核对这些数字');
      }
    } catch (error) { audit = null; }
  }
  const out = await postDocx({project: current.project, chapters: current.chapters,
    tables, extra: {special: [], other: []}, pageLimit: current.pageLimit || ''});
  current.draft = out.blob;
  current.pages = out.pages;
  current.pageLimit = out.limit || current.pageLimit || '';
  current.missing = missing;
  await save();
  location.hash = 'results';
  const pageNote = current.pages && current.pages !== 'unknown'
    ? '；实测 ' + current.pages + ' 页' + (current.pageLimit ? ' / 上限 ' + current.pageLimit + ' 页' +
      (Number(current.pages) > Number(current.pageLimit) ? '（超限 ' + (Number(current.pages) - Number(current.pageLimit)) + ' 页）' : '（未超）') : '')
    : '';
  const d = current.dates || {};
  const dateNote = d.start
    ? '；工期口径：开标 ' + (d.open || '未取到') + (d.openGuessed ? '（按文件名推断，请核对）' : '') +
      ' → 开工 ' + d.start + (d.finish ? ' → 竣工 ' + d.finish : '')
    : '；未取到开标日，进度表日期留空';
  report((missing.length
    ? '初稿已生成，本稿缺：' + missing.join('、') + '（可重试）'
    : '初稿已生成，可在“我的成果”里下载。') + pageNote + dateNote);
}

function capture() {
  // 目录确认界面已删：表单里可能根本没有对应字段，读不到就沿用原值，不能再对 null 取 trim/split。
  const form = $('project-form');
  const values = form ? new FormData(form) : null;
  const field = key => {
    const value = values ? values.get(key) : null;
    return typeof value === 'string' ? value.trim() : (current.project?.[key] || '');
  };
  const project = Object.fromEntries(['name','duration','scope'].map(key => [key, field(key)]));
  const openDate = field('openDate');
  if (openDate) current.openDate = openDate;
  const outline = current.outline?.map((chapter, i) => {
    const raw = values ? values.get('chapter-' + i) : null;
    return { title: chapter.title, children: typeof raw === 'string' ? lines(raw) : chapter.children };
  }) || null;
  if (JSON.stringify([project, outline]) !== JSON.stringify([current.project, current.outline])) {
    current.chapters = [];
    current.draft = null;
  }
  Object.assign(current, {project, outline});
}
function source(files) {
  const usable = files.filter(file => file.text);
  const share = Math.floor(100000 / Math.max(1, usable.length));
  return usable.map(({name, kind, text}) => ({name, kind, text: text.slice(0, share), truncated: text.length > share}));
}
/* 模型调用失败就如实抛出原话。不再自动转交会话：本部署宿主没有建会话接口，转了只会多一条误导的红字。 */
async function generateOrDispatch(payload) {
  return await post('generate', payload);
}

/** 出 DOCX：同时读服务端回写的实际页数与页数上限（没有 Word 时页数为 unknown）。 */
async function postDocx(payload) {
  const res = await fetch('/api/docx', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload)});
  if (!res.ok) throw Error(String(await res.text()).slice(0, 200) || '出件失败');
  return {
    blob: await res.blob(),
    pages: res.headers.get('X-Doc-Pages') || '',
    limit: res.headers.get('X-Page-Limit') || '',
  };
}

function buildOutline() {
  if (current.outline && !window.confirm('重新生成会替换当前目录和正文进度。继续吗？')) return;
  run('正在调用模型生成目录…', async () => {
    capture();
    $('work').inert = true;
    const materials = source(current.files);
    if (!materials.length) throw Error('没有可用文字，请检查解析结果并重新上传资料。');
    const result = await generateOrDispatch({action: 'outline', materials,
      template: {headings: current.template.headings, instructions: current.template.instructions},
      project: current.project});
    const proposed = result.outline;
    if (!Array.isArray(proposed) || proposed.length !== current.template.headings.length ||
        proposed.some(chapter => !Array.isArray(chapter?.children) ||
          !chapter.children.length || chapter.children.some(title => typeof title !== 'string' || !title.trim()))) {
      throw Error('模型返回的目录结构不完整，请重试。');
    }
    current.outline = current.template.headings.map((title, i) => ({
      title, children: proposed[i].children.map(child => child.trim())
    }));
    for (const key of ['name','duration','scope']) {
      if (!current.project[key] && typeof result.project?.[key] === 'string') current.project[key] = result.project[key];
    }
    current.chapters = [];
    current.draft = null;
    await save();
    renderWork();
    report('目录已生成，请核对项目信息和各章标题。');
  });
}
function buildBody() {
  run('准备生成正文…', async () => {
    capture();
    $('work').inert = true;
    if (!current.project.name) throw Error('请填写项目名称。');
    if (current.outline.some(chapter => !chapter.children.length)) throw Error('每章至少需要一个二级标题。');
    await save();
    const materials = source(current.files);
    for (const [i, chapter] of current.outline.entries()) {
      if (current.chapters[i]) continue;
      report(`正在生成第 ${i + 1} / ${current.outline.length} 章 · ${chapter.title}`);
      const result = await generateOrDispatch({action: 'chapter', materials, project: current.project,
        chapter, outline: current.outline, instructions: current.template.instructions});
      if (!Array.isArray(result.sections) || result.sections.length !== chapter.children.length ||
          result.sections.some((section, j) => section?.title !== chapter.children[j] ||
            !Array.isArray(section.paragraphs) || !section.paragraphs.length ||
            section.paragraphs.some(p => typeof p !== 'string' || !p.trim()))) {
        throw Error(`第 ${i + 1} 章的正文结构不完整，点击生成可从本章继续。`);
      }
      current.chapters[i] = {title: chapter.title, sections: result.sections};
      await save();
      renderWork();
      document.querySelectorAll('button').forEach(button => button.disabled = true);
    }
    current.draft = await post('docx', {project: current.project, chapters: current.chapters,
      template: {format: current.template.format}});
    await save();
    location.hash = 'results';
    report('Word 初稿已生成。');
  });
}
/* 交给 DSH：把当前项目拼成自包含派活简报，postMessage 给侧栏面板；同时写进剪贴板兜底。 */
function dispatchBrief() {
  const materials = typeof source === 'function' ? source(current.files || []) : [];
  const template = current.template || {};
  return [
    '# 技术标出件任务（技术标助手转交）',
    '按 dsh-technical-bid-lite 插件的 technical-bid-lite 技能出件：先核对项目口径与页数上限，再定目录，再出正文，最后装配 DOCX 并按技能 §七 自检。凡版式数值、页数、红线、附表算法一律回 references/技术标生成-提示词工程v1.0.md 核对，不凭记忆。',
    '## 项目信息\n' + JSON.stringify(current.project || {}, null, 2),
    '## 模板要求\n' + JSON.stringify({headings: template.headings || [], instructions: template.instructions || ''}, null, 2),
    '## 已确认目录\n' + JSON.stringify(current.outline || null, null, 2),
    '## 招标资料（解析文本，已按份数均分截断）',
    ...materials.map(item => '### ' + item.name + '（' + (item.kind || '') + '）\n' + item.text),
  ].join('\n\n');
}
(function () {
  const button = document.getElementById('dispatch-dsh');
  if (!button) return;
  button.onclick = async () => {
    try {
      const brief = dispatchBrief();
      // 只复制，不再 postMessage：本部署宿主没有建会话接口，发过去只会多一条红字。
      if (navigator.clipboard && navigator.clipboard.writeText) {
        try { await navigator.clipboard.writeText(brief); } catch (error) { /* 剪贴板被拒 */ }
      }
      report('派活简报已复制到剪贴板，粘到任意 DSH 会话里就能按插件出件。');
    } catch (error) {
      report('转交失败：' + (error && error.message ? error.message : error));
    }
  };
})();

function download(file, name) {
  const url = URL.createObjectURL(file);
  const link = Object.assign(document.createElement('a'), {href: url, download: name});
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
async function renderList(element, recent) {
  const items = (await store('getAll')).sort((a, b) => b.updated - a.updated);
  element.innerHTML = '';
  if (!items.length) {
    element.innerHTML = '<div class="row">暂无项目。上传招标资料后，项目会显示在这里。</div>';
    return;
  }
  for (const item of recent ? items.slice(0, 3) : items) {
    const row = document.createElement('div');
    const name = item.project.name || item.filename;
    row.className = 'row';
    const state = item.draft ? '初稿已生成' : item.outline ? '目录待确认' : '资料待核对';
    const gap = Array.isArray(item.missing) && item.missing.length ? ' · 本稿缺：' + html(item.missing.join('、')) : '';
    row.innerHTML = `<strong>${html(name)}</strong><span>${state}${gap}</span>
      <a href="#work/${item.id}">继续编辑</a>`;
    if (item.draft) {
      const button = document.createElement('button');
      button.textContent = '下载 Word';
      button.onclick = () => download(item.draft, name + ' 技术标初稿.docx');
      row.append(button);
      if (!recent) {
        const upload = document.createElement('input');
        upload.type = 'file';
        upload.accept = '.docx';
        upload.hidden = true;
        upload.onchange = () => run('正在归档修改稿…', async () => {
          const file = upload.files[0];
          if (!file || !/\.docx$/i.test(file.name) || !file.size || file.size > 400 * 1024 * 1024) {
            throw Error('请选择不超过 400 MB 的 DOCX 修改稿。');
          }
          item.revisions = [...(item.revisions || []), {file, date: Date.now()}];
          item.updated = Date.now();
          await store('put', item);
          await renderList(element, false);
          report('修改稿已归档。');
        });
        const choose = document.createElement('button');
        choose.textContent = '上传修改稿';
        choose.onclick = () => upload.click();
        row.append(choose, upload);
        for (const revision of item.revisions || []) {
          const archived = document.createElement('button');
          archived.textContent = new Date(revision.date).toLocaleString('zh-CN') + ' 修改稿';
          archived.onclick = () => download(revision.file, revision.file.name);
          row.append(archived);
        }
      }
    }
    element.append(row);
  }
}
async function route() {
  if (templateDirty && $('preset-form')) editingTemplate = readTemplate();
  const [page, id] = location.hash.slice(1).split('/');
  if (page === 'work' && id) {
    const project = await store('get', id);
    if (project) {
      if (busy) {
        if (current?.id === id) show('work');
        return;
      }
      current = project;
      show('work');
      renderWork();
      return;
    }
  }
  if (page === 'results') {
    show(page);
    await renderList($('projects'), false);
  } else if (page === 'templates' || page === 'help') {
    show(page);
    if (page === 'templates') renderTemplates();
  } else {
    show('home');
    await renderList($('recent'), true);
  }
}
function upload(file) {
  if (!file) return;
  const selectedTemplate = templateSnapshot(template);
  run('正在解析招标资料…', async () => {
    if (!/\.(zip|pdf|docx|xlsx)$/i.test(file.name)) throw Error('请选择 ZIP、PDF、Word（.docx）或 Excel（.xlsx）文件。');
    if (file.size > 400 * 1024 * 1024) throw Error('文件不能超过 400 MB，请拆分或压缩后重新上传。');
    const files = await post('parse', file, {'X-File-Name': encodeURIComponent(file.name)});
    current = {id: crypto.randomUUID(), filename: file.name, files, template: selectedTemplate,
      project: {name: '', duration: '', scope: ''}, openDate: '', outline: null, chapters: [], draft: null};
    await save();
    location.hash = 'results';
    await autoDraft();
  });
}
const buildTag = document.getElementById('build-tag');
if (buildTag) {
  buildTag.textContent = '前端 ' + APP_BUILD;
  fetch('/api/version').then(r => r.json()).then(j => {
    buildTag.textContent = '前端 ' + APP_BUILD + ' · 服务 ' + (j && j.server ? j.server : '?');
  }).catch(() => {});
}
$('choose').onclick = () => $('zip').click();
$('zip').onchange = event => {
  upload(event.target.files[0]);
  event.target.value = '';
};
$('drop').ondragover = event => {event.preventDefault(); $('drop').classList.add('over');};
$('drop').ondragleave = () => $('drop').classList.remove('over');
$('drop').ondrop = event => {
  event.preventDefault();
  $('drop').classList.remove('over');
  upload(event.dataTransfer.files[0]);
};
function navigate() {
  route().catch(error => report(error.message, true));
}
window.addEventListener('hashchange', navigate);
initTemplates().then(navigate).catch(error => report(error.message, true));
