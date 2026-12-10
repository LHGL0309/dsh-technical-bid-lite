/**
 * dsh-technical-bid-lite: 施工技术标方法论技能（公开精简版）。
 * 不含客户样本与证据索引；只提供出件规范、骨架与自检口径。
 *
 * 除了注册技能，本文件还给左侧栏「技术标工具台」供数：面板不写死任何规则文本，
 * 一律现场解析 assets/technical-bid/SKILL.md 与 engine/ 目录，改文档即改面板。
 */
import { readFile, readdir, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { spawn } from 'node:child_process'
import net from 'node:net'

export const name = 'technical-bid-lite'
export const inject = ['skills']

const PROVIDER_NAME = 'dsh-technical-bid-lite'
const SKILL_NAME = 'technical-bid-lite'
const SKILL_URL = new URL('./assets/technical-bid/SKILL.md', import.meta.url)
const PKG_URL = new URL('./package.json', import.meta.url)
const ASSET_ROOT = fileURLToPath(new URL('./assets/technical-bid/', import.meta.url))
const PANEL_ROUTE = '/api/technical-bid-lite.panel'
const RESOURCE_BASE = {
  kind: 'directory',
  path: fileURLToPath(new URL('./assets/technical-bid/', import.meta.url)),
}

const DESCRIPTION = '按招标文件编制、改写、审查施工技术标（施工组织设计）时使用：页数预算、暗标匿名、全表格化版式、正文骨架、文风三原则、三张附表算法、自检与审查闸门。用户提到技术标、施工组织设计、暗标、页数上限、附表、审查闸门时先加载本技能。不含任何客户样本与证据库。'

const CANDIDATE = {
  name: SKILL_NAME,
  description: DESCRIPTION,
  invocation: { modelInvocable: true, userInvocable: true },
  provider: PROVIDER_NAME,
  source: 'bundled',
  resourceBase: RESOURCE_BASE,
  rank: 100,
  locator: SKILL_URL,
}

const provider = {
  name: PROVIDER_NAME,
  list: () => Promise.resolve([CANDIDATE]),
  async get(candidate) {
    const target = candidate && candidate.locator ? candidate.locator : SKILL_URL
    return {
      name: CANDIDATE.name,
      description: CANDIDATE.description,
      invocation: CANDIDATE.invocation,
      provider: CANDIDATE.provider,
      source: CANDIDATE.source,
      resourceBase: RESOURCE_BASE,
      content: await readFile(target, 'utf8'),
    }
  },
}

/* ------------------------------------------------------------------ *
 * SKILL.md 解析：面板只展示文档里真实存在的内容
 * ------------------------------------------------------------------ */

const CELL_SEP = /\s*\|\s*/

/** 去掉 markdown 强调与行内代码，面板里按纯文本显示。 */
function plain(text) {
  return String(text).replace(/\*\*/g, '').replace(/`/g, '').trim()
}

/** 取某个二级标题到下一个二级标题之间的正文行。 */
function sectionOf(markdown, title) {
  const lines = markdown.split(/\r?\n/)
  const start = lines.findIndex((line) => line.startsWith('## ') && line.slice(3).trim().startsWith(title))
  if (start < 0) return []
  const out = []
  for (let i = start + 1; i < lines.length; i += 1) {
    if (lines[i].startsWith('## ')) break
    out.push(lines[i])
  }
  return out
}

/** markdown 表格 → 行数组，每行是去格式后的单元格。 */
function tableOf(lines) {
  const rows = []
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('|')) continue
    const cells = trimmed.split('|').slice(1, -1).map(plain)
    if (!cells.length) continue
    if (cells.every((cell) => /^:?-{2,}:?$/.test(cell) || cell === '')) continue
    rows.push(cells)
  }
  return rows
}

/** 首行是表头，其余是数据行。 */
function tableBody(rows) {
  return rows.length ? rows.slice(1) : []
}

async function walk(dir, base = dir) {
  const out = []
  let entries = []
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...(await walk(full, base)))
      continue
    }
    let bytes = 0
    try {
      bytes = (await stat(full)).size
    } catch {
      bytes = 0
    }
    out.push({ path: full.slice(base.length).split(/[\\/]/).join('/'), bytes })
  }
  return out
}

function frontmatter(markdown) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(markdown)
  const meta = {}
  if (!match) return meta
  for (const line of match[1].split(/\r?\n/)) {
    const at = line.indexOf(':')
    if (at > 0) meta[line.slice(0, at).trim()] = line.slice(at + 1).trim()
  }
  return meta
}

/** 命令一律用插件资产根的绝对路径，用户复制即能跑。 */
function commandsFor(root) {
  const engine = (rel) => join(root, 'engine', rel)
  return [
    {
      id: 'retrieve',
      title: '检索技术标证据',
      note: '需自备索引库（公开版不带证据库）',
      cmd: `python "${engine('检索技术标.py')}" "沟槽开挖 降排水" --top 5`,
    },
    {
      id: 'probe',
      title: '判卷探针',
      note: '先扫招标目录，定暗标/明标、页数上限、附表表式名',
      cmd: `python "${engine('preflight/probe_inputs.py')}" .`,
    },
    {
      id: 'plan',
      title: '计划日期（K3 口径）',
      note: '开标日 +15 个日历天后第一个工作日；只跳周末，节假日人工回历核',
      cmd: `python "${engine('preflight/plan_dates.py')}" --open 2026-10-21 --days 330 --nodes 90,90,60,90`,
    },
    {
      id: 'build',
      title: '装配 docx',
      note: '需在脚本同目录放本项目的 content.py',
      cmd: `python "${engine('preflight/build.py')}" 技术标.docx`,
    },
    {
      id: 'convert',
      title: '批量转 PDF（含 PAGES）',
      note: 'Word COM 只握手一次，逐档打印实测页数',
      cmd: `powershell -File "${engine('preflight/convert_batch.ps1')}" -Build .\_build`,
    },
    {
      id: 'checkall',
      title: '一条命令合并自检',
      note: '在项目 _build 目录下执行：版式 + 逐页填充 + 勾稽红绿灯',
      cmd: `python "${engine('preflight/check_all.py')}" _c0.docx _c0.pdf`,
    },
    {
      id: 'measure',
      title: '页数实测',
      note: '以 PDF 实测复核，不信 Word 页码',
      cmd: `python "${engine('preflight/measure.py')}" _c0.pdf`,
    },
    {
      id: 'verify',
      title: '版式校验',
      note: '字号/边距/表格化比例逐项核对',
      cmd: `python "${engine('preflight/verify.py')}" _c0.docx`,
    },
  ]
}

async function panelData() {
  const markdown = await readFile(SKILL_URL, 'utf8')
  const meta = frontmatter(markdown)
  let pluginVersion = ''
  try {
    pluginVersion = JSON.parse(await readFile(PKG_URL, 'utf8')).version || ''
  } catch {
    pluginVersion = ''
  }
  const laws = tableBody(tableOf(sectionOf(markdown, '1.'))).map((cells, index) => ({
    no: cells[0] || String(index + 1),
    text: cells[1] || '',
    basis: cells[2] || '',
  }))
  const steps = tableBody(tableOf(sectionOf(markdown, '2.'))).map((cells) => ({
    step: cells[0] || '',
    action: cells[1] || '',
    section: cells[2] || '',
  }))
  const rules = tableBody(tableOf(sectionOf(markdown, '3.'))).map((cells) => ({
    id: cells[0] || '',
    trigger: cells[1] || '',
    rule: cells[2] || '',
  }))
  return {
    ok: true,
    plugin: {
      name: 'dsh-technical-bid-lite',
      version: pluginVersion,
      skill: SKILL_NAME,
      skillVersion: meta.version || '',
      assetRoot: ASSET_ROOT,
    },
    counts: {
      laws: laws.length,
      steps: steps.length,
      rules: rules.length,
      chars: markdown.length,
      lines: markdown.split(/\r?\n/).length,
    },
    laws,
    steps,
    rules,
    commands: commandsFor(ASSET_ROOT),
    assets: await walk(ASSET_ROOT),
    source: fileURLToPath(SKILL_URL),
  }
}

/* ------------------------------------------------------------------ *
 * 通过式技术标助手：把 assets/webapp 里的本地服务拉起来，给侧栏面板 iframe 用。
 * 模型不走 app 自己的 .env，而是复用 DSH 已配好的提供方（暴喵 OpenAI 兼容接口）。
 * ------------------------------------------------------------------ */

const ASSISTANT_ROUTE = '/api/technical-bid-lite.assistant'
const WEBAPP_DIR = fileURLToPath(new URL('./assets/webapp/', import.meta.url))
const TECHBID_ASSETS = fileURLToPath(new URL('./assets/technical-bid/', import.meta.url))
const PORT_FROM = 8770
const PORT_TO = 8779
const DSH_HOME = process.env.DSH_HOME || join(homedir(), '.dsh')

const assistant = {
  child: null,
  port: 0,
  starting: false,
  error: '',
  log: [],
  python: '',
  model: { baseURL: '', model: '', keySource: 'missing' },
  lastDispatch: null,
}

/** 注册路由时拿到的 scope，派活要用它取 apiProxy。 */
let assistantScope = null

/** 把派活简报交给 DSH 会话：新建一条会话，把简报排进去。 */
async function dispatchToSession(brief) {
  if (typeof brief !== 'string' || !brief.trim()) throw new Error('派活简报是空的')
  let api = null
  try {
    api = assistantScope && typeof assistantScope.get === 'function'
      ? assistantScope.get('apiProxy')
      : (assistantScope && assistantScope.apiProxy)
  } catch {
    api = null
  }
  if (!api || !api.sessions || typeof api.sessions.create !== 'function') {
    // 本部署的宿主没有暴露建会话接口（apiProxy 只存在于别的插件里）。
    throw new Error('当前部署没有建会话的接口：简报已复制到剪贴板，粘到任意会话里就能出件')
  }
  const call = async (method, payload) => {
    const res = await api.sessions[method]({ rpcId: 'technical-bid-lite', method: 'session.' + method, payload })
    if (res && res.error) throw new Error(res.error.message || String(res.error))
    if (res && Object.prototype.hasOwnProperty.call(res, 'value')) return res.value
    return res
  }
  const created = await call('create', {})
  const sessionId = created && created.sessionId
  if (!sessionId) throw new Error('新建会话没有返回会话 ID')
  await call('prompt', {
    sessionId,
    requestId: 'technical-bid-lite-' + Date.now().toString(36),
    mode: 'queue',
    content: [{ type: 'text', text: brief }],
  })
  return sessionId
}

function trace(line) {
  assistant.log.push(String(line).slice(0, 300))
  if (assistant.log.length > 40) assistant.log.shift()
}

function probePort(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host })
    const done = (ok) => {
      socket.removeAllListeners()
      socket.destroy()
      resolve(ok)
    }
    socket.setTimeout(600)
    socket.once('connect', () => done(true))
    socket.once('timeout', () => done(false))
    socket.once('error', () => done(false))
  })
}

/** 把 8770–8779 上残留的旧版本实例请走，避免又接到旧代码。 */
async function sweepStray() {
  const want = await serverBuild()
  for (let port = PORT_FROM; port <= PORT_TO; port += 1) {
    try {
      const res = await fetch('http://127.0.0.1:' + port + '/api/version')
      if (!res.ok) continue
      const said = (await res.json()).server || ''
      if (said === want) continue
      trace('清理旧实例 ' + port + '（' + (said || '无版本接口') + '）')
      try {
        await fetch('http://127.0.0.1:' + port + '/api/quit', { method: 'POST' })
      } catch {
        /* 老版本没有 /api/quit，只能换端口 */
      }
    } catch {
      /* 该端口没有服务 */
    }
  }
}

async function pickPort() {
  for (let port = PORT_FROM; port <= PORT_TO; port += 1) {
    if (!(await probePort(port))) return port
  }
  return 0
}

function pythonCandidates() {
  const list = []
  if (process.env.TECHBID_PYTHON) list.push(process.env.TECHBID_PYTHON)
  if (process.platform === 'win32') list.push('C:\\Program Files\\Python37\\python.exe')
  list.push('python', 'python3', 'py')
  return list
}

/** 从 .credentials.yaml 的 refs 段取一个 API key（只认名字，值不落日志）。 */
async function readCredential(name) {
  try {
    const text = await readFile(join(DSH_HOME, '.credentials.yaml'), 'utf8')
    const at = text.indexOf('refs:')
    if (at < 0) return ''
    for (const line of text.slice(at).split(/\r?\n/).slice(1)) {
      if (/^\S/.test(line)) break
      const match = /^\s+([A-Za-z0-9_]+):\s*(\S.*)$/.exec(line)
      if (match && match[1] === name) return match[2].trim()
    }
  } catch {
    /* 没有凭据文件就用环境变量 */
  }
  return ''
}

/** 从当前 profile 的 cordis.patch.yml 里读模型提供方（baseURL / apiKeyEnv / 首个模型）。 */
async function readProviderFromProfile() {
  const dir = join(DSH_HOME, 'profiles')
  let names = []
  try {
    names = (await readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name)
  } catch {
    return null
  }
  names.sort((a, b) => (a === 'desktop' ? -1 : b === 'desktop' ? 1 : a.localeCompare(b)))
  for (const name of names) {
    let text = ''
    try {
      text = await readFile(join(dir, name, 'cordis.patch.yml'), 'utf8')
    } catch {
      continue
    }
    const base = /baseURL:\s*['"]?([^'"\s]+)['"]?/.exec(text)
    if (!base) continue
    const keyEnv = /apiKeyEnv:\s*['"]?([A-Za-z0-9_]+)['"]?/.exec(text)
    const modelsAt = text.indexOf('models:')
    let model = ''
    if (modelsAt >= 0) {
      const block = text.slice(modelsAt, modelsAt + 4000)
      for (const line of block.split(/\r?\n/).slice(1)) {
        const id = /^\s+-\s+id:\s*(.+?)\s*$/.exec(line)
        if (!id) {
          if (/^\S/.test(line)) break
          continue
        }
        const value = id[1].replace(/^['"]|['"]$/g, '')
        if (!/[\\/]/.test(value) && value.length < 60) {
          model = value
          break
        }
      }
    }
    return { baseURL: base[1], apiKeyEnv: keyEnv ? keyEnv[1] : '', model }
  }
  return null
}

/** 本机私有配置文件（不进仓库）：每行 KEY=VALUE。 */
async function readLocalEnv() {
  const out = {}
  try {
    const text = await readFile(join(DSH_HOME, 'technical-bid-lite', 'assistant.env'), 'utf8')
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      const at = trimmed.indexOf('=')
      if (at > 0) out[trimmed.slice(0, at).trim()] = trimmed.slice(at + 1).trim()
    }
  } catch {
    /* 没有本机配置就走下面的 profile 探测 */
  }
  return out
}

async function resolveModel() {
  const local = {
    baseURL: process.env.TECHBID_AI_BASE_URL || '',
    apiKey: process.env.TECHBID_AI_API_KEY || '',
    model: process.env.TECHBID_AI_MODEL || '',
    keySource: process.env.TECHBID_AI_API_KEY ? 'env:TECHBID_AI_API_KEY' : '',
  }
  if (!local.baseURL || !local.model || !local.apiKey) {
    const file = await readLocalEnv()
    if (!local.baseURL && file.AI_BASE_URL) local.baseURL = file.AI_BASE_URL
    if (!local.model && file.AI_MODEL) local.model = file.AI_MODEL
    if (!local.apiKey && file.AI_API_KEY) {
      local.apiKey = file.AI_API_KEY
      local.keySource = 'file:assistant.env'
    }
  }
  if (!local.baseURL || !local.model || !local.apiKey) {
    const provider = await readProviderFromProfile()
    if (provider) {
      if (!local.baseURL) local.baseURL = provider.baseURL
      if (!local.model) local.model = provider.model
      if (!local.apiKey) {
        const envName = provider.apiKeyEnv || 'BAOMIAO_API_KEY'
        local.apiKey = process.env[envName] || (await readCredential(envName))
        if (local.apiKey) local.keySource = 'credentials:' + envName
      }
    }
  }
  if (!local.keySource) local.keySource = local.apiKey ? 'env' : 'missing'
  return local
}

function stopAssistant() {
  const child = assistant.child
  assistant.child = null
  assistant.port = 0
  if (!child) return
  try {
    child.kill()
  } catch {
    /* 已经退出 */
  }
}

function waitUp(port, deadline) {
  return new Promise((resolve) => {
    const tick = async () => {
      if (!assistant.child) return resolve(false)
      if (await probePort(port)) return resolve(true)
      if (Date.now() > deadline) return resolve(false)
      setTimeout(tick, 400)
    }
    tick()
  })
}

async function startAssistant(restart) {
  if (assistant.starting) return
  if (assistant.child && !restart) return
  if (restart) stopAssistant()
  assistant.starting = true
  assistant.error = ''
  try {
    await sweepStray()
    const port = await pickPort()
    if (!port) throw new Error('8770-8779 都被占用，停一个再试')
    const model = await resolveModel()
    assistant.model = { baseURL: model.baseURL, model: model.model, keySource: model.keySource }
    const env = {
      ...process.env,
      PORT: String(port),
      NO_BROWSER: '1',
      TECHBID_ASSET_ROOT: TECHBID_ASSETS,
    }
    if (model.baseURL) env.AI_BASE_URL = model.baseURL
    if (model.apiKey) env.AI_API_KEY = model.apiKey
    if (model.model) env.AI_MODEL = model.model

    const failures = []
    for (const python of pythonCandidates()) {
      try {
        const child = spawn(python, ['server.py'], {
          cwd: WEBAPP_DIR,
          env,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        })
        assistant.child = child
        assistant.python = python
        assistant.port = port
        child.stdout?.on('data', (chunk) => trace(chunk.toString()))
        child.stderr?.on('data', (chunk) => trace(chunk.toString()))
        child.on('exit', (code) => {
          if (assistant.child === child) {
            assistant.child = null
            assistant.port = 0
            if (code !== 0 && code !== null) assistant.error = '助手服务退出，退出码 ' + code
          }
        })
        const up = await waitUp(port, Date.now() + 25000)
        if (up) {
          // 端口通了不等于跑的是新代码：可能是遗留旧进程。核对它自报的版本。
          const want = await serverBuild()
          try {
            const res = await fetch('http://127.0.0.1:' + port + '/api/version')
            const said = (await res.json()).server || ''
            if (want && said !== want) {
              stopAssistant()
              failures.push(python + '：' + port + ' 上跑的是旧服务（' + (said || '无版本接口') + '），应为 ' + want)
              continue
            }
          } catch {
            stopAssistant()
            failures.push(python + '：' + port + ' 起来了但没有 /api/version，是旧进程')
            continue
          }
          return
        }
        stopAssistant()
        failures.push(python + '：25 秒内没有监听 ' + port)
      } catch (error) {
        failures.push(python + '：' + String((error && error.message) || error))
      }
    }
    throw new Error('助手服务起不来（' + failures.join('；') + '）')
  } catch (error) {
    assistant.error = String((error && error.message) || error)
  } finally {
    assistant.starting = false
  }
}

let cachedServerBuild = ''

/** 读磁盘上 server.py 自报的版本，用来核对子进程是不是新代码。 */
async function serverBuild() {
  if (cachedServerBuild) return cachedServerBuild
  try {
    const text = await readFile(join(WEBAPP_DIR, 'server.py'), 'utf8')
    const match = /SERVER_BUILD\s*=\s*'([^']+)'/.exec(text)
    cachedServerBuild = match ? match[1] : ''
  } catch {
    cachedServerBuild = ''
  }
  return cachedServerBuild
}

let cachedVersion = ''

/** 宿主半边自身的版本号：面板上显示出来，一眼能判断是不是还在跑旧模块。 */
async function pluginVersion() {
  if (cachedVersion) return cachedVersion
  try {
    cachedVersion = JSON.parse(await readFile(PKG_URL, 'utf8')).version || ''
  } catch {
    cachedVersion = ''
  }
  return cachedVersion
}

function assistantState() {
  return {
    ok: true,
    lastDispatch: assistant.lastDispatch,
    running: Boolean(assistant.child) && Boolean(assistant.port),
    starting: assistant.starting,
    port: assistant.port,
    url: assistant.port ? 'http://127.0.0.1:' + assistant.port + '/' : '',
    python: assistant.python,
    model: assistant.model,
    error: assistant.error,
    log: assistant.log.slice(-12),
    webapp: WEBAPP_DIR,
  }
}

const assistantRoute = {
  path: ASSISTANT_ROUTE,
  methods: ['GET', 'POST'],
  requestBody: 'buffered',
  async fetch(request) {
    let action = 'status'
    let payload = {}
    if (request.method === 'POST') {
      // 请求体只能读一次：在这里统一读完，后面按 action 取字段。
      try {
        payload = (await request.json()) || {}
      } catch {
        payload = {}
      }
      action = String(payload.action || 'status')
    }
    // 拉起要几十秒，状态接口一律立刻返回，面板靠轮询看进度。
    if (action === 'restart') void startAssistant(true)
    else if (action === 'stop') stopAssistant()
    else if (action === 'dispatch') {
      try {
        const sessionId = await dispatchToSession(payload.brief)
        assistant.lastDispatch = { ok: true, sessionId, at: Date.now() }
      } catch (error) {
        assistant.lastDispatch = { ok: false, error: String((error && error.message) || error), at: Date.now() }
      }
    } else void startAssistant(false)
    const state = assistantState()
    state.hostVersion = await pluginVersion()
    return Response.json(state, { headers: { 'Cache-Control': 'no-store' } })
  },
}

const route = {
  path: PANEL_ROUTE,
  methods: ['GET'],
  // 必须显式写 buffered：connection 的 http 分发器在 requestBody 缺省时走 streaming 分支，
  // 会用 Readable 当 body 造一个 GET Request，构造即抛错 → 返回 400 空响应。
  requestBody: 'buffered',
  async fetch() {
    try {
      return Response.json(await panelData(), { headers: { 'Cache-Control': 'no-store' } })
    } catch (error) {
      return Response.json(
        { ok: false, error: String((error && error.message) || error) },
        { status: 500, headers: { 'Cache-Control': 'no-store' } },
      )
    }
  },
}

/** 在拿到 connection 的 scope 上注册两个路由，并把助手子进程的回收挂在同一个 effect 上。 */
function attachRoutes(scope) {
  assistantScope = scope
  const connection = typeof scope.get === 'function' ? scope.get('connection') : scope.connection
  if (!connection || !connection.fetch || typeof connection.fetch.register !== 'function') {
    console.warn('[technical-bid-lite] connection.fetch.register 不可用，面板接口未注册（技能不受影响）')
    return
  }
  const register = () => {
    const disposers = [connection.fetch.register(route), connection.fetch.register(assistantRoute)]
    return () => {
      for (const dispose of disposers) if (typeof dispose === 'function') dispose()
      stopAssistant()
    }
  }
  if (typeof scope.effect === 'function') scope.effect(register, 'technical-bid-lite: panel + assistant routes')
  else register()
}

export function apply(ctx) {
  ctx.skills.registerProvider(() => provider)

  // connection 是可选的：技能本身不依赖它，所以用 ctx.inject 等它到位再挂路由，
  // 不写进 inject（若写成硬依赖，没有 web 服务的 profile 里连技能都起不来）。
  if (typeof ctx.inject === 'function') {
    ctx.inject(['connection'], (scope) => {
      attachRoutes(scope)
    })
    return
  }
  // 没有 ctx.inject 的旧内核：退化成有限次轮询，补挂成功后即停，全程不影响技能。
  let tries = 0
  const attempt = () => {
    tries += 1
    try {
      if (ctx.connection && ctx.connection.fetch && typeof ctx.connection.fetch.register === 'function') {
        attachRoutes(ctx)
        return
      }
    } catch {
      /* 服务还没就绪，下次再试 */
    }
    if (tries < 5) {
      const timer = setTimeout(attempt, 800)
      if (timer && typeof timer.unref === 'function') timer.unref()
    } else {
      console.warn('[technical-bid-lite] 拿不到 connection 服务，面板接口未注册（技能不受影响）')
    }
  }
  attempt()
}
