'use strict'
// One card on the 插件 page, for an installed plugin or one that can be installed (UMD, like chat-view.js, so it can
// be tested in node). Everything shown here comes from outside: it only ever becomes text.
;(function (root, factory) {
  const api = factory()
  if (typeof module === 'object' && module.exports) module.exports = api
  else root.PluginView = api
})(typeof self !== 'undefined' ? self : this, function () {
  const flag = (name, on) => (on ? { [name]: '' } : {})

  /**
   * p: a card from src/main/plugins/shelf.js. act(what, data) does something: enable, set, button, install, cancel,
   * remove, log, update-her. `data-focus` names a control, so the focus survives when the card is drawn again.
   */
  function pluginCard(p, { el, T, act, confirm, open = false, onOpen = () => {} }) {
    const { id } = p
    const button = (what, label, onclick, more = {}) => el('button', { type: 'button', 'data-focus': what, onclick, ...more }, label)
    const trust = T('插件是会在你电脑上运行的程序，只装你信得过的。', 'Plugins are programs that run on your computer. Only install ones you trust.')
    const install = () => {
      const does = p.does.map((d) => '· ' + d).join('\n')
      const question = T(`安装「${p.name}」？`, `Install "${p.name}"?`) + (does ? '\n\n' + T('它会：', 'It will:') + '\n' + does : '') + '\n\n' + trust
      if (confirm(question)) act('install', { id })
    }
    const remove = () => {
      const question = p.linked
        ? T(`不再从这个文件夹运行「${p.name}」？文件夹不会动。`, `Stop running "${p.name}" from this folder? The folder itself is left alone.`)
        : T(`删除「${p.name}」？它自己存的数据会留着，以后重装还能接着用。`, `Delete "${p.name}"? What it stored is kept in case you install it again.`)
      if (confirm(question)) act('remove', { id })
    }
    const updateHer = () => button('get', T('先更新她', 'Update her first'), () => act('update-her', { id }), { class: 'primary' })

    let status = ''
    if (p.error) status = p.error
    else if (!p.installed) status = p.here ? '' : T('这个系统用不了', "Doesn't run on this system")
    else if (p.status === 'running') status = (p.panel && p.panel.status) || T('开着', 'On')
    else status = p.enabled ? T('正在启动…', 'Starting…') : T('关着', 'Off')

    const head = el(
      'div',
      { class: 'head' },
      el('div', { class: 'grow' }, el('b', {}, p.name), ' ', el('span', { class: 'muted' }, p.version + (p.linked ? T(' · 从文件夹加载', ' · from a folder') : '')), p.description ? el('div', { class: 'muted' }, p.description) : null),
      p.installed
        ? el('input', { type: 'checkbox', role: 'switch', class: 'switch', 'data-focus': 'switch', 'aria-label': T(`打开「${p.name}」`, `Turn on ${p.name}`), ...flag('checked', p.enabled), onchange: (e) => act('enable', { id, on: e.target.checked }) })
        : p.busy != null || !p.here
          ? null
          : p.fits
            ? button('get', T('安装', 'Install'), install, { class: 'primary' })
            : updateHer(),
    )
    const line = status ? el('div', { class: p.error ? 'plugin-state error' : 'plugin-state', role: 'status' }, el('span', { class: 'grow' }, status), p.log && p.error ? button('log', T('看日志', 'See the log'), () => act('log', { id, path: p.log })) : null) : null

    const bar = (value, label) => el('progress', { max: '1', value: String(value), 'aria-label': label })
    const busy = p.busy != null ? el('div', { class: 'row' }, bar(p.busy, T('下载进度', 'Download')), button('cancel', T('取消', 'Cancel'), () => act('cancel', { id }))) : null
    const { button: own, progress } = p.panel || {}
    const panel = own || progress != null
      ? el('div', { class: 'row' }, progress != null ? bar(progress, status) : null, own ? button('own', own.label, () => act('button', { id, button: own.id }), { class: 'primary', ...flag('disabled', own.disabled) }) : null)
      : null
    if (!p.installed) return el('li', { 'data-plugin': id }, head, line, busy)

    const setting = (s) => {
      const label = T(s.label.zh, s.label.en)
      const save = (value) => act('set', { id, key: s.key, value })
      const focus = { 'data-focus': 'set-' + s.key }
      if (s.type === 'toggle') return el('label', { class: 'check' }, el('input', { type: 'checkbox', ...focus, ...flag('checked', p.values[s.key]), onchange: (e) => save(e.target.checked) }), label)
      return el('label', {}, label, el('select', { ...focus, onchange: (e) => save(e.target.value) }, ...s.options.map((o) => el('option', { value: o.value, ...flag('selected', o.value === p.values[s.key]) }, T(o.label.zh, o.label.en)))))
    }
    const update = p.update && p.busy == null ? (p.fits ? button('get', T(`更新到 ${p.update}`, `Update to ${p.update}`), () => act('install', { id }), { class: 'primary' }) : updateHer()) : null
    return el(
      'li',
      { 'data-plugin': id },
      head,
      line,
      busy,
      panel,
      update ? el('div', { class: 'row' }, update) : null,
      el(
        'details',
        { class: 'fold', ...flag('open', open), ontoggle: (e) => onOpen(e.target.open) },
        el('summary', { 'data-focus': 'more' }, p.settings.length ? T('设置', 'Settings') : T('更多', 'More')),
        ...p.settings.map(setting),
        el('div', { class: 'row' }, button('remove', p.linked ? T('移除', 'Remove') : T('删除', 'Delete'), remove), p.log && !p.error ? button('log', T('看日志', 'See the log'), () => act('log', { id, path: p.log })) : null),
      ),
    )
  }

  return { pluginCard }
})
