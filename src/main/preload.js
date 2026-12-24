'use strict'
const { contextBridge, ipcRenderer, webUtils } = require('electron')

const SEND = [
  'pet:ready',
  'pet:rects',
  'pet:drag-start',
  'pet:drag-end',
  'pet:drag-alive',
  'pet:click',
  'pet:context-menu',
  'pet:look',
  'pet:input-state',
  'pet:send',
  'pet:button',
  'pet:bubble-click',
  'pet:bubble-closed',
  'pet:bubble-hold',
  'pet:drop',
  'note:resize',
  'note:close',
  'note:pin',
  'board:nav',
  'board:close',
  'board:pin',
  'board:active',
  'artifact:panel',
  'artifact:event',
]
const INVOKE = [
  'pet:init',
  'panel:state',
  'panel:portrait',
  'panel:tone',
  'chat:send',
  'chat:with',
  'chat:new',
  'chat:cancel',
  'chat:archive-open',
  'chat:archive-remove',
  'todo:add',
  'todo:update',
  'todo:remove',
  'todo:clear-done',
  'reminder:add',
  'reminder:remove',
  'task:start',
  'task:cancel',
  'task:remove',
  'settings:set',
  'plan:today',
  'pomodoro:start',
  'pomodoro:stop',
  'open:path',
  'pick:dir',
  'pick:agent',
  'prank',
  'note:init',
  'note:toggle',
  'note:add',
  'note:post',
  'tidy:now',
  'goal:add',
  'goal:update',
  'goal:remove',
  'goal:run',
  'goal:answer',
  'memory:add',
  'memory:remove',
  'memory:export',
  'memory:import',
  'activity:clear',
  'activity:replay',
  'chat:replay',
  'onboard:init',
  'onboard:finish',
  'agent:test',
  'look:now',
  'screen:permission',
  'screen:pause',
  'screen:refresh',
  'climb:now',
  'growth:reflect',
  'weather:refresh',
  'update:check',
  'stock:scan',
  'stock:view',
  'stock:series',
  'stock:analyze',
  'board:init',
  'board:copy',
  'artifact:view',
  'artifact:copy',
  'artifact:save',
  'artifact:browser',
  'artifact:board',
  'artifact:remove',
  'plugins:list',
  'plugins:install',
  'plugins:cancel',
  'plugins:remove',
  'plugins:enable',
  'plugins:set',
  'plugins:button',
  'plugins:link',
]
const ON = ['pet:cmd', 'stage', 'state', 'chat:live', 'panel:tab', 'note:state', 'board:state']

let lang = 'zh'
try {
  lang = ipcRenderer.sendSync('i18n:lang') === 'en' ? 'en' : 'zh'
} catch {}

contextBridge.exposeInMainWorld('pet', {
  lang,
  send(channel, data) {
    if (SEND.includes(channel)) ipcRenderer.send(channel, data)
  },
  invoke(channel, data) {
    if (!INVOKE.includes(channel)) return Promise.reject(new Error('blocked channel ' + channel))
    return ipcRenderer.invoke(channel, data)
  },
  on(channel, fn) {
    if (!ON.includes(channel)) return () => {}
    const handler = (_e, data) => fn(data)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.removeListener(channel, handler)
  },
  pathForFile(file) {
    try {
      return webUtils.getPathForFile(file)
    } catch {
      return ''
    }
  },
})
