/**
 * dsh-technical-bid-lite 的浏览器半边：把「技术标工具台」挂进 DSH 左侧栏。
 *
 * 无构建步骤的 classic script：宿主按 package.json 的 exports["./client"] 取这个文件，
 * 这里必须用 window.__ModuleLoader__.load 注册，id 与包名严格一致。
 *
 * 占用两个插槽：
 *   | slot               | 作用                          |
 *   | ------------------ | ----------------------------- |
 *   | sidebar.panellist  | 左侧栏列表里的入口图标 + 名称   |
 *   | main               | 点开后占满主区的工具台面板      |
 *
 * 面板不写死任何规则：文案全部来自 host 半边的 /api/technical-bid-lite.panel，
 * 也就是现场解析的 assets/technical-bid/SKILL.md 与 engine/ 目录。
 */
window.__ModuleLoader__.load({
  id: 'dsh-technical-bid-lite',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useMemo, useCallback, useRef } = React

    const PANEL = 'technical-bid-toolbench'
    const API = '/api/technical-bid-lite.panel'
    const ASSISTANT = 'technical-bid-assistant'
    const ASSISTANT_API = '/api/technical-bid-lite.assistant'

    const CSS = [
      '.tbl-root{display:flex;flex-direction:column;height:100%;min-height:0;width:100%;background:#eef1f5;color:#1c1e21;font:14px/1.6 "PingFang SC","Microsoft YaHei",system-ui,sans-serif}',
      '.tbl-root *{box-sizing:border-box}',
      '.tbl-bar{flex:none;display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 20px;background:#fff;border-bottom:1px solid #dde3ea}',
      '.tbl-h1{display:flex;align-items:center;gap:9px;font-size:15px;font-weight:600;color:#0a1317}',
      '.tbl-h1 small{font-weight:400;font-size:12px;color:#8595a4}',
      '.tbl-tag{display:inline-flex;align-items:center;gap:5px;border-radius:99px;padding:2px 9px;font-size:11px;background:#eef1f5;color:#5d6c7b}',
      '.tbl-tag.ok{background:#e6f6ec;color:#1d7a3c}',
      '.tbl-spacer{margin-left:auto}',
      '.tbl-btn{border:1px solid #d7dde5;background:#fff;color:#1c1e21;border-radius:7px;padding:5px 11px;font-size:12px;cursor:pointer;line-height:1.5;white-space:nowrap}',
      '.tbl-btn:hover{border-color:#0064e0;color:#0064e0}',
      '.tbl-btn.ghost{border-color:transparent;color:#5d6c7b}',
      '.tbl-btn.ghost:hover{background:#f3f6f9;color:#0064e0}',
      '.tbl-btn:disabled{opacity:.55;cursor:default}',
      '.tbl-search{flex:none;margin:12px 20px 0;padding:7px 12px;border:1px solid #d7dde5;border-radius:8px;font-size:13px;background:#fff;outline:none;color:#1c1e21}',
      '.tbl-search:focus{border-color:#0064e0}',
      '.tbl-body{flex:1;min-height:0;overflow:auto;padding:14px 20px 28px;display:flex;flex-direction:column;gap:14px}',
      '.tbl-card{background:#fff;border:1px solid #e2e7ee;border-radius:10px;padding:14px 16px}',
      '.tbl-card h2{margin:0 0 10px;font-size:13.5px;font-weight:600;color:#0a1317;display:flex;align-items:center;gap:8px}',
      '.tbl-card h2 small{font-weight:400;font-size:11.5px;color:#8595a4}',
      '.tbl-row{display:flex;gap:10px;padding:8px 0;border-top:1px dashed #eef1f5;align-items:flex-start}',
      '.tbl-row:first-of-type{border-top:0}',
      '.tbl-no{flex:none;min-width:34px;font-size:11.5px;font-weight:600;color:#0064e0;padding-top:1px}',
      '.tbl-txt{flex:1;min-width:0;font-size:13px;line-height:1.72;color:#20262d;white-space:pre-wrap;word-break:break-word}',
      '.tbl-txt em{font-style:normal;color:#8595a4;font-size:12px;margin-left:6px}',
      '.tbl-cmd{flex:1;min-width:0;display:flex;flex-direction:column;gap:5px}',
      '.tbl-code{font-family:ui-monospace,Consolas,"Cascadia Mono",monospace;font-size:12px;line-height:1.6;color:#123e78;background:#f5f8fc;border:1px solid #e2ebf6;border-radius:6px;padding:7px 10px;white-space:pre-wrap;word-break:break-all}',
      '.tbl-files{display:flex;flex-wrap:wrap;gap:6px 14px}',
      '.tbl-file{font-family:ui-monospace,Consolas,monospace;font-size:12px;color:#3c4652;white-space:nowrap}',
      '.tbl-file span{color:#a3b0bd;margin-left:5px;font-family:inherit}',
      '.tbl-empty{padding:26px;color:#8595a4;font-size:13px;text-align:center}',
      '.tbl-err{margin:0;padding:10px 14px;border-radius:8px;background:#fff3ef;border:1px solid #f3cfc4;color:#a13c28;font-size:12.5px;line-height:1.7;word-break:break-all}',
      '.tbl-foot{flex:none;padding:9px 20px 12px;font-size:11.5px;color:#8595a4;border-top:1px solid #e2e7ee;background:#fff}',
      '.tbl-foot code{font-family:ui-monospace,Consolas,monospace;color:#5d6c7b}',
      '.tbl-spin{display:inline-block;width:12px;height:12px;border:2px solid #bcd4f7;border-top-color:#1b6ed9;border-radius:50%;animation:tbl-spin .9s linear infinite;vertical-align:-2px;margin-right:6px}',
      '.tbl-frame{flex:1;min-height:0;width:100%;border:0;background:#fff;display:block}',
      '.tbl-blank{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:32px}',
      '.tbl-blank .tbl-card{max-width:640px;width:100%}',
      '.tbl-meta{font-size:12px;color:#5d6c7b;line-height:1.9;word-break:break-all}',
      '.tbl-meta b{color:#20262d;font-weight:600}',
      '@keyframes tbl-spin{to{transform:rotate(360deg)}}',
    ].join('\n')

    /* ---------------- 小工具 ---------------- */

    function copyText(text) {
      const fallback = function () {
        try {
          const area = document.createElement('textarea')
          area.value = text
          area.setAttribute('readonly', '')
          area.style.position = 'fixed'
          area.style.opacity = '0'
          document.body.appendChild(area)
          area.select()
          document.execCommand('copy')
          document.body.removeChild(area)
          return true
        } catch {
          return false
        }
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(text).then(
          function () { return true },
          function () { return fallback() },
        )
      }
      return Promise.resolve(fallback())
    }

    function kb(bytes) {
      if (!bytes) return '0 KB'
      if (bytes < 1024) return bytes + ' B'
      return (bytes / 1024).toFixed(1) + ' KB'
    }

    /** 命中过滤：铁律 / K 口径 / 命令 / 资产 共用一个关键词。 */
    function hit(keyword, parts) {
      if (!keyword) return true
      const needle = keyword.toLowerCase()
      return parts.some(function (part) {
        return String(part || '').toLowerCase().indexOf(needle) >= 0
      })
    }

    function CopyButton(props) {
      const [done, setDone] = useState(false)
      const onClick = useCallback(function () {
        copyText(props.text).then(function (ok) {
          setDone(ok)
          setTimeout(function () { setDone(false) }, 1400)
        })
      }, [props.text])
      return h('button', {
        type: 'button',
        className: 'tbl-btn' + (done ? '' : ' ghost'),
        onClick: onClick,
        title: '复制到剪贴板',
      }, done ? '已复制' : '复制')
    }

    /* ---------------- 主面板 ---------------- */

    function Row(props) {
      return h('div', { className: 'tbl-row' },
        h('span', { className: 'tbl-no' }, props.no),
        h('div', { className: 'tbl-txt' }, props.children,
          props.note ? h('em', null, props.note) : null))
    }

    function CommandRow(props) {
      const item = props.item
      return h('div', { className: 'tbl-row' },
        h('span', { className: 'tbl-no' }, item.id === 'checkall' ? '*' : '-'),
        h('div', { className: 'tbl-cmd' },
          h('div', { className: 'tbl-txt' }, item.title || item.id,
            item.note ? h('em', null, item.note) : null),
          h('div', { className: 'tbl-code' }, item.cmd)),
        h(CopyButton, { text: item.cmd }))
    }

    function ToolBench() {
      const [data, setData] = useState(null)
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(true)
      const [keyword, setKeyword] = useState('')
      const alive = useRef(true)

      const load = useCallback(function () {
        setBusy(true)
        setError('')
        fetch(API, { cache: 'no-store' })
          .then(function (res) {
            if (res.ok) return res.json()
            return res.text().then(function (body) {
              throw new Error('接口返回 ' + res.status + '：' + String(body || '').slice(0, 200))
            })
          })
          .then(function (json) {
            if (!alive.current) return
            if (!json || json.ok === false) throw new Error((json && json.error) || '接口没有返回数据')
            setData(json)
            setBusy(false)
          })
          .catch(function (err) {
            if (!alive.current) return
            setError(String((err && err.message) || err))
            setBusy(false)
          })
      }, [])

      useEffect(function () {
        alive.current = true
        load()
        return function () { alive.current = false }
      }, [load])

      const laws = (data && data.laws) || []
      const rules = (data && data.rules) || []
      const commands = (data && data.commands) || []
      const assets = (data && data.assets) || []
      const counts = (data && data.counts) || {}

      const shownLaws = useMemo(function () {
        return laws.filter(function (item) { return hit(keyword, [item.no, item.text, item.basis]) })
      }, [laws, keyword])
      const shownRules = useMemo(function () {
        return rules.filter(function (item) { return hit(keyword, [item.id, item.trigger, item.rule]) })
      }, [rules, keyword])
      const shownCommands = useMemo(function () {
        return commands.filter(function (item) { return hit(keyword, [item.title, item.note, item.cmd]) })
      }, [commands, keyword])
      const shownAssets = useMemo(function () {
        return assets.filter(function (item) { return hit(keyword, [item.path]) })
      }, [assets, keyword])

      const allText = useMemo(function () {
        if (!data) return ''
        const lines = []
        lines.push('技术标工具台 · ' + (data.plugin ? data.plugin.name + ' ' + data.plugin.version : ''))
        lines.push('')
        lines.push('【八条铁律】')
        laws.forEach(function (item) {
          lines.push(item.no + '. ' + item.text + (item.basis ? '（' + item.basis + '）' : ''))
        })
        lines.push('')
        lines.push('【K 兜底口径】')
        rules.forEach(function (item) {
          lines.push(item.id + '｜' + item.trigger + ' → ' + item.rule)
        })
        lines.push('')
        lines.push('【常用命令】')
        commands.forEach(function (item) {
          lines.push('# ' + item.title + '\n' + item.cmd)
        })
        return lines.join('\n')
      }, [data, laws, rules, commands])

      return h('div', { className: 'tbl-root' },
        h('style', null, CSS),

        h('div', { className: 'tbl-bar' },
          h('div', { className: 'tbl-h1' },
            h('span', null, '技术标工具台'),
            data ? h('small', null, data.plugin ? data.plugin.name + ' · v' + data.plugin.version : '') : null),
          data ? h('span', { className: 'tbl-tag ok' }, '技能 ' + (data.plugin ? data.plugin.skill : '') + ' 已就绪') : null,
          data && counts.laws ? h('span', { className: 'tbl-tag' }, '铁律 ' + counts.laws + ' 条') : null,
          data && counts.rules ? h('span', { className: 'tbl-tag' }, 'K 口径 ' + counts.rules + ' 条') : null,
          h('div', { className: 'tbl-spacer' }),
          data ? h(CopyButton, { text: allText }) : null,
          h('button', {
            type: 'button', className: 'tbl-btn', onClick: load, disabled: busy,
          }, busy ? '刷新中' : '刷新')),

        h('input', {
          className: 'tbl-search',
          value: keyword,
          placeholder: '搜铁律 / K 口径 / 命令（例：附表、K3、check_all）',
          onChange: function (event) { setKeyword(event.target.value) },
        }),

        h('div', { className: 'tbl-body' },
          busy && !data
            ? h('div', { className: 'tbl-empty' }, h('span', { className: 'tbl-spin' }), '正在读取插件资产…')
            : null,
          error
            ? h('p', { className: 'tbl-err' },
              '取不到面板数据：' + error + ' —— 技能本身不受影响。多半是后端没拿到 connection 服务，或插件需要重启 DSH 才生效。')
            : null,

          shownLaws.length
            ? h('div', { className: 'tbl-card' },
              h('h2', null, '八条铁律', h('small', null, '出自 SKILL.md §1，改文档即改这里')),
              shownLaws.map(function (item) {
                return h(Row, { key: 'law-' + item.no, no: item.no, note: item.basis }, item.text)
              }))
            : null,

          shownRules.length
            ? h('div', { className: 'tbl-card' },
              h('h2', null, 'K 兜底口径', h('small', null, '命中即照此办，不临场发挥')),
              shownRules.map(function (item) {
                return h(Row, { key: 'rule-' + item.id, no: item.id, note: item.trigger }, item.rule)
              }))
            : null,

          shownCommands.length
            ? h('div', { className: 'tbl-card' },
              h('h2', null, '常用命令', h('small', null, '路径已指向本插件的 engine/，复制即可用')),
              shownCommands.map(function (item) {
                return h(CommandRow, { key: 'cmd-' + item.id, item: item })
              }))
            : null,

          shownAssets.length
            ? h('div', { className: 'tbl-card' },
              h('h2', null, '插件资产',
                h('small', null, shownAssets.length + ' 个文件 / ' + kb(shownAssets.reduce(function (sum, item) {
                  return sum + (item.bytes || 0)
                }, 0)))),
              h('div', { className: 'tbl-files' },
                shownAssets.map(function (item) {
                  return h('div', { className: 'tbl-file', key: 'asset-' + item.path },
                    item.path, h('span', null, kb(item.bytes)))
                })))
            : null,

          data && !shownLaws.length && !shownRules.length && !shownCommands.length && !shownAssets.length
            ? h('div', { className: 'tbl-empty' }, '没有匹配「' + keyword + '」的条目。')
            : null),

        h('div', { className: 'tbl-foot' },
          '权威来源：', h('code', null, data && data.source ? data.source : 'assets/technical-bid/SKILL.md'),
          ' —— 面板只是它的只读视图；版式数值、页数与红线一律回 ',
          h('code', null, 'references/技术标生成-提示词工程v1.0.md'), '。'))
    }

    /* ---------------- 技术标助手（内嵌本地服务） ---------------- */

    function AssistantIcon(props) {
      const size = (props && props.size) || 20
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
        h('rect', { x: 3, y: 4, width: 18, height: 13, rx: 2 }),
        h('path', { d: 'M8 21h8' }),
        h('path', { d: 'M12 17v4' }),
        h('path', { d: 'M7 9h7' }),
        h('path', { d: 'M7 12.5h4' }))
    }

    function Assistant() {
      const [state, setState] = useState(null)
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(true)
      const alive = useRef(true)

      const load = useCallback(function (action, brief) {
        if (action && action !== 'dispatch') setBusy(true)
        const body = action ? JSON.stringify(brief === undefined ? { action: action } : { action: action, brief: brief }) : ''
        fetch(ASSISTANT_API, action
          ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body }
          : { cache: 'no-store' })
          .then(function (res) {
            if (res.ok) return res.json()
            return res.text().then(function (body) {
              throw new Error('接口返回 ' + res.status + '：' + String(body || '').slice(0, 160))
            })
          })
          .then(function (json) {
            if (!alive.current) return
            setState(json)
            setBusy(Boolean(json.starting))
            setError(json.running ? '' : (json.error || ''))
          })
          .catch(function (err) {
            if (!alive.current) return
            setBusy(false)
            setError(String((err && err.message) || err))
          })
      }, [])

      useEffect(function () {
        alive.current = true
        load('')
        return function () { alive.current = false }
      }, [load])

      useEffect(function () {
        if (!busy) return undefined
        const timer = setTimeout(function () { load('') }, 1500)
        return function () { clearTimeout(timer) }
      }, [busy, state, load])

      // 助手页面里点「交给 DSH 生成」时，会把派活简报 postMessage 上来。
      useEffect(function () {
        function onMessage(event) {
          if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(String(event.origin || ''))) return
          const data = event.data || {}
          if (data.type !== 'technical-bid-dispatch' || typeof data.brief !== 'string') return
          load('dispatch', data.brief)
        }
        window.addEventListener('message', onMessage)
        return function () { window.removeEventListener('message', onMessage) }
      }, [load])

      const dispatch = (state && state.lastDispatch) || null

      if (state && state.running && state.url) {
        return h('div', { className: 'tbl-root' },
          h('style', null, CSS),
          h('div', { className: 'tbl-bar' },
            h('div', { className: 'tbl-h1' }, h('span', null, '技术标助手'),
              h('small', null, '宿主 v' + ((state && state.hostVersion) || '?'))),
            dispatch
              ? h('span', { className: 'tbl-tag ' + (dispatch.ok ? 'ok' : 'bad') },
                dispatch.ok ? '已派给会话 ' + String(dispatch.sessionId).slice(0, 8) : '简报已复制，需手动粘贴')
              : null,
            h('div', { className: 'tbl-spacer' }),
            h('button', { type: 'button', className: 'tbl-btn ghost', onClick: function () { load('') } }, '刷新状态'),
            h('button', { type: 'button', className: 'tbl-btn', onClick: function () { load('restart') } }, '重新启动'),
            h('a', { className: 'tbl-btn', href: state.url, target: '_blank', rel: 'noreferrer' }, '在浏览器打开')),
          dispatch && !dispatch.ok
            ? h('p', { className: 'tbl-err', style: { margin: '8px 20px 0' } }, dispatch.error)
            : null,
          h('iframe', { className: 'tbl-frame', src: state.url, title: '技术标助手' }))
      }

      const model = (state && state.model) || {}
      return h('div', { className: 'tbl-root' },
        h('style', null, CSS),
        h('div', { className: 'tbl-blank' },
          h('div', { className: 'tbl-card' },
            h('h2', null, '技术标助手', h('small', null, busy ? '正在启动本地服务…' : '本地服务未运行')),
            busy
              ? h('div', { className: 'tbl-empty' }, h('span', { className: 'tbl-spin' }), '第一次启动要几秒到三十秒，起来后自动进入。')
              : null,
            error ? h('p', { className: 'tbl-err' }, error) : null,
            h('div', { className: 'tbl-meta' },
              h('div', null, h('b', null, '解释器：'), state && state.python ? state.python : '待探测'),
              h('div', null, h('b', null, '模型：'), model.model ? model.model + '（' + (model.baseURL || '') + '）' : '未取到'),
              h('div', null, h('b', null, '密钥来源：'), model.keySource || '—'),
              h('div', null, h('b', null, '目录：'), (state && state.webapp) || '—')),
            h('div', { style: { display: 'flex', gap: '8px', marginTop: '12px', flexWrap: 'wrap' } },
              h('button', {
                type: 'button', className: 'tbl-btn', disabled: busy,
                onClick: function () { load('restart') },
              }, busy ? '启动中' : '重新启动'),
              state && state.url
                ? h('a', { className: 'tbl-btn', href: state.url, target: '_blank', rel: 'noreferrer' }, '在浏览器打开')
                : null),
            state && state.log && state.log.length
              ? h('pre', { className: 'tbl-code', style: { maxHeight: '180px', overflow: 'auto', marginTop: '10px' } }, state.log.join('\n'))
              : null)))
    }

    /** 工具台入口图标。 */
    function EntryIcon(props) {
      const size = (props && props.size) || 20
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
        h('path', { d: 'M6 3h9l4 4v14H6z' }),
        h('path', { d: 'M15 3v4h4' }),
        h('path', { d: 'M9 12h7' }),
        h('path', { d: 'M9 16h4' }))
    }

    function apply(ctx) {
      const slots = ctx && ctx.slots
      if (!slots || typeof slots.inject !== 'function') return
      const register = function () {
        const disposers = []
        disposers.push(slots.inject('sidebar.panellist', function () {
          return slots.register(
            { name: 'sidebar.panellist', id: PANEL, order: 74, label: function () { return '技术标工具台' } },
            EntryIcon,
          )
        }))
        disposers.push(slots.inject('main', function () {
          return slots.register({ name: 'main', key: PANEL }, ToolBench)
        }))
        disposers.push(slots.inject('sidebar.panellist', function () {
          return slots.register(
            { name: 'sidebar.panellist', id: ASSISTANT, order: 75, label: function () { return '技术标助手' } },
            AssistantIcon,
          )
        }))
        disposers.push(slots.inject('main', function () {
          return slots.register({ name: 'main', key: ASSISTANT }, Assistant)
        }))
        return function () {
          for (const fn of disposers.reverse()) if (typeof fn === 'function') fn()
        }
      }
      if (typeof ctx.effect === 'function') ctx.effect(register, 'technical-bid-lite: panel registrations')
      else register()
    }

    return { name: PANEL, inject: ['slots'], apply }
  },
})
