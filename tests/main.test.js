'use strict'
const assert = require('assert/strict')
const fs = require('fs')
const path = require('path')
const vm = require('vm')
const { createRequire } = require('module')
const { EventEmitter } = require('events')
const { desktopMode } = require('../src/main/platform')
const { setAutoStart } = require('../src/main/autostart')
const { DEFAULTS } = require('../src/main/store')
const pranks = require('../src/main/pranks')
const os = require('os')

const file = path.resolve(__dirname, '../src/main/main.js')
const source = fs.readFileSync(file, 'utf8')
const localRequire = createRequire(file)
const runs = [], dialogs = [], removed = []
let lastWindow
class FakeWindow extends EventEmitter {
  constructor(options) { super(); this.options=options; this.webContents={send(){},on(){}}; this.visible=true; lastWindow=this }
  isDestroyed() { return false }
  isVisible() { return this.visible }
  hide() { this.visible=false }
  showInactive() { this.visible=true }
  setAlwaysOnTop() {}
  setVisibleOnAllWorkspaces() {}
  setIgnoreMouseEvents() {}
  focus() {}
  loadFile() {}
}
class FakeRun extends EventEmitter {
  constructor(options) {
    super()
    this.options = options
    runs.push(this)
    if (FakeRun.hang) return
    queueMicrotask(() => this.emit('done', FakeRun.nextResult || { ok: true, final: FakeRun.nextFinal || '已看到测试画面', sessionId: 'test-thread' }))
  }
  kill() {
    this.killed = true
    if (FakeRun.hang) this.emit('done', { ok: false, cancelled: true, final: '', sessionId: 'test-thread', error: '已取消' })
  }
}
const electron = {
  pick: {},
  shell: {},
  app: { commandLine: { appendSwitch() {} }, setAppUserModelId() {}, requestSingleInstanceLock: () => false, quit() {}, getPath: () => __dirname },
  powerMonitor: { getSystemIdleTime: () => 0 },
  BrowserWindow: FakeWindow,
  clipboard: { has: async () => false, readText: async () => electron.pick.clip || '', read: async () => [] },
  screen: { getDisplayMatching: () => ({ id: 1, scaleFactor: 1 }), getPrimaryDisplay:()=>({workArea:{x:0,y:0,width:1600,height:900}}),getDisplayNearestPoint:()=>({workArea:{x:0,y:0,width:1600,height:900}}) },
  Menu: { buildFromTemplate:items=>items },
  dialog: { showSaveDialog: async () => electron.pick.save, showOpenDialog: async () => electron.pick.open, showMessageBox: async (_window, options) => { dialogs.push(options); return { response: 0 } } },
}
const context = {
  require(name) {
    if (name === 'electron') return electron
    if (name === './agents') {
      // The Claude Code core with a fake process; the other cores as they are.
      const real = localRequire('./agents')
      const { claudeOptions } = localRequire('./claude')
      const claude = { ...real.BACKENDS.claude, locate: () => ({ exe: '/test/claude' }), make: (s, opts, located) => new FakeRun({ ...claudeOptions(s, opts), claude: located }) }
      const BACKENDS = { ...real.BACKENDS, claude }
      return { ...real, BACKENDS, backendOf: (s) => BACKENDS[s && s.backend] || claude }
    }
    if (name === './screen') return { ScreenSense: class { static remove(f) { removed.push(f) } } }
    return localRequire(name)
  },
  process: { platform: process.platform, env: {}, on() {} },
  __dirname: path.dirname(file),
  console: { log() {}, warn() {}, error() {} },
  setTimeout, clearTimeout, setInterval, clearInterval, AbortController,
}
vm.createContext(context)
vm.runInContext(source + `
globalThis.testMain = {
  startRun, snapshot, glance, setSettings, refreshScreenCapabilities, createPetWindow, togglePet,
  chatTurn, chat, say, sweepErrors, stopCurrent, newSession, openArchive, removeArchive, archiveList, swapChat, may, openInput, inputState, submitInput, testAgent, finishOnboarding, artifactEvent, exportMemory, importMemory,
  setStore(s, g) { store = s; growth = g },
  setArtifacts(a) { artifacts = a },
  state, controller, currentBase, heldEmotion, holdEmotion, endHeld, reactionFor, runActions, say, hush, handleChatEvent, toBoard, replayMessage, replayActivity, reactToGlance, presentAsk, stageNow, remark,
  setPanel(w) { panelWin = w },
  setChatWith, setSense(x) { const old = screenSense; screenSense = x; return old }, setBrain(b) { brain = b },
  setBoard(b) { board = b },
  setPlugins(p) { plugins = p }, pluginBridge, pluginGone, applyFullscreenLayer,
  holdBubble, bubbleTick, startPomodoro, stopPomodoro, pomoTick, onDisplayChange, refreshBase,
  setPet(w, m) { petWin = w; motion = m }, setUpdater(u) { updater = u }, petSize,
  initialize(data, sense) {
    store = { get: k => data[k], set: (k,v) => data[k]=v, patch: (k,p) => data[k]={...data[k],...p} };
    screenSense = sense;
    growth = { retrieve:()=>[], level:()=>1, data:{notes:[]}, prefsLine:()=>'', view:()=>({}), addXp:()=>({}) };
    petWin = new BrowserWindow({});
    tray = {setContextMenu(){},setToolTip(){}};
  }
};`, context, { filename: file })
const main = context.testMain
const data = { ...structuredClone(DEFAULTS), settings: { permission: 'read-only', rules: {screen:'auto'}, cwd: '', scale: 1.5 }, pet: {}, chat: {messages:[]}, activity: [], goals: [], todos: [], reminders: [], tasks: [], memories: [], alerts: [], inbox: [] }
const manualImage = { synthetic: true }
let savedImage
const capabilities = { platform: 'linux', session: 'wayland', foreground: false, windows: false, manualCapture: true, screenCapture: false, ocr: true, reason: 'manual only' }
const sense = {
  capabilities: () => capabilities,
  refreshCapabilities: async () => capabilities,
  foreground: async () => { throw new Error('manual screenshot must not query foreground') },
  saveForModel: image => { savedImage = image; return {file:'/synthetic-shot.jpg'} },
  ocr: async () => 'synthetic OCR',
}
main.initialize(data, sense)

;(async () => {
  const { buildArgs } = localRequire('./claude')
  const run = main.startRun({ prompt: 'hi', sessionId: 'legacy-dsh-id' })
  assert.equal(run.options.claude.exe, '/test/claude')
  assert.equal(run.options.workspace, false)
  assert.ok(!buildArgs(run.options).includes('--resume'), 'ids from the old backends are never resumed')
  assert.ok(buildArgs(main.startRun({ prompt: 'again', sessionId: 'claude:abc' }).options).includes('--resume'))
  assert.match(run.options.persona, /Claude Ojousama/)
  data.settings.permission = 'workspace-write'
  assert.throws(() => main.startRun({prompt:'edit'}), /工作目录/)
  data.settings.cwd = '/work'
  assert.equal(main.startRun({prompt:'edit'}).options.cwd, '/work')
  const passive = main.startRun({prompt:'passive',tools:'none',permission:'danger-full-access',persist:false}).options
  assert.deepEqual([passive.permission, passive.tools, passive.persist], ['read-only', 'none', false])
  data.settings.permission = 'read-only'
  main.setSettings({ permission: 'bogus', claudeModel: 'haiku' })
  assert.equal(data.settings.permission, 'read-only')
  assert.equal(data.settings.claudeModel, 'haiku')
  const info = { manual:true, hwnd:'screen:1:0', title:'Test screen', process:'test', own:false, shell:false, bounds:{x:0,y:0,width:800,height:600} }
  const result = await main.glance('user', {info, manualImage, keepImage:true})
  assert.equal(savedImage, manualImage)
  assert.equal(result.image, '/synthetic-shot.jpg')
  assert.equal(runs.at(-1).options.images[0], '/synthetic-shot.jpg')
  assert.equal(runs.at(-1).options.tools, 'look')
  assert.doesNotMatch(runs.at(-1).options.prompt, /read_image/)
  const snap = main.snapshot()
  assert.equal(snap.backendName, 'Claude Code')
  assert.equal(snap.backendFound, true)
  assert.equal(snap.backendPath, '/test/claude')
  assert.equal(snap.screenCapabilities, capabilities)
  assert.equal(await main.refreshScreenCapabilities(), capabilities)
  // First meeting: nothing starts by itself until the screen question is answered.
  {
    assert.equal(main.may('talk'), false)
    assert.deepEqual({ ...(await main.testAgent('claude')) }, { ok: true, error: '' })
    assert.deepEqual([runs.at(-1).options.tools, runs.at(-1).options.persist, runs.at(-1).options.images.length], ['none', false, 0])
    FakeRun.nextResult = { ok: false, error: 'Please run /login' }
    assert.deepEqual({ ...(await main.testAgent('claude')) }, { ok: false, error: 'Please run /login' })
    FakeRun.nextResult = null
    FakeRun.hang = true
    const slow = await main.testAgent('claude', 20)
    FakeRun.hang = false
    assert.equal(slow.ok, false)
    assert.equal(runs.at(-1).killed, true, 'a silent CLI is stopped')
    assert.equal((await main.testAgent('nobody')).ok, false)
    assert.equal(main.finishOnboarding({ backend: 'claude', autonomy: 'normal' }).ok, false, 'the screen question has no default')
    assert.equal(main.may('talk'), false)
    assert.equal(main.finishOnboarding({ backend: 'claude', screen: 'ask', clipboardWatch: false, autonomy: 'normal', userName: ' 阿峰 ' }).ok, true)
    const s = data.settings
    assert.deepEqual([s.onboarded, s.rules.screen, s.clipboardWatch, s.autonomy, s.userName], [true, 'ask', false, 'normal', '阿峰'])
    data.settings.userName = ''
  }
  // Held feelings: a confession keeps her shy (as her base pose) until the user touches or answers her.
  const poses = []
  lastWindow.webContents.send = (_ch, cmd) => cmd && cmd.type === 'anim' && cmd.mode === 'base' && poses.push(cmd.name)
  assert.equal(main.reactionFor('我爱你').anim, 'shy')
  assert.equal(main.reactionFor('i love you').until, 'touch')
  assert.equal(main.reactionFor('我不喜欢你写的代码'), null)
  assert.equal(main.reactionFor('讨厌你').anim, 'sulk')
  assert.equal(main.reactionFor('谢谢').until, 15000)
  main.holdEmotion('shy', 'touch')
  assert.equal(main.currentBase(), 'shy')
  assert.equal(poses.at(-1), 'shy')
  main.state.chatRun = true
  main.state.activity = 'thinking'
  assert.equal(main.currentBase(), 'shy', 'thinking about the answer keeps the feeling')
  main.state.activity = 'typing'
  assert.equal(main.currentBase(), 'typing', 'running a tool shows the work')
  main.state.chatRun = null
  main.state.activity = null
  main.holdEmotion('angry', 5000)
  assert.equal(main.currentBase(), 'angry', 'a timed feeling plays on top')
  assert.equal(main.controller.emotionWaiting(), true, 'the shy one still waits underneath')
  main.state.emotion.endsAt = Date.now() - 1
  assert.equal(main.currentBase(), 'shy', 'and comes back when the timed one runs out')
  assert.equal(main.endHeld(), 'shy')
  assert.equal(main.currentBase(), 'idle')
  assert.equal(poses.at(-1), 'idle')
  main.holdEmotion('laugh', 8000)
  assert.equal(main.endHeld(), null, 'touching her does not cut a timed feeling short')
  assert.equal(main.currentBase(), 'laugh')
  await main.runActions([{ action: 'emote', anim: 'cry', hold: true }])
  assert.equal(main.heldEmotion().name, 'cry')
  assert.equal(main.heldEmotion().touch, true, 'emote with hold:true waits for the user')
  await main.runActions([{ action: 'emote', anim: 'cheer' }])
  assert.ok(main.heldEmotion().endsAt - Date.now() >= 5000, 'a plain emote lasts while she talks (6 s at least)')
  main.controller.setSleeping('nap')
  assert.equal(main.heldEmotion(), null, 'a proper nap ends it')
  assert.equal(main.currentBase(), 'nap')
  main.controller.setSleeping(false)
  // Blackboard: very long text, math/code and changed files go on the board, the bubble keeps the first sentence.
  const written = [], bubbles = []
  main.setBoard({ write: (entry, options) => (written.push({ entry, options }), true), settle() {}, current: () => null, visible: false })
  lastWindow.webContents.send = (_ch, cmd) => cmd && cmd.type === 'say' && bubbles.push(cmd.text)
  main.say('短短一句。')
  assert.equal(written.length, 0)
  assert.equal(bubbles.at(-1), '短短一句。')
  const medium = '改好了。' + '后面是普通的说明'.repeat(30)
  main.say(medium)
  assert.equal(written.length, 0, 'a few ordinary sentences stay in the bubble')
  assert.equal(bubbles.at(-1), medium)
  const long = '改好了。' + '后面是很长的说明'.repeat(60)
  main.say(long)
  assert.equal(written.length, 1)
  assert.equal(written[0].entry.items.map((x) => x.type).join(), 'text')
  assert.equal(written[0].entry.items[0].text, long, 'the whole text is on the board')
  assert.ok(bubbles.at(-1).startsWith('改好了。') && bubbles.at(-1).length < 80, 'the bubble keeps the first sentence plus a pointer')
  const patch = { file: '/work/a.js', created: false, hunks: [{ oldStart: 1, newStart: 1, lines: ['-a', '+b'] }], add: 1, del: 1, cut: 0 }
  main.say('把 a 改成了 b。', { board: { id: 'turn-1', title: '改一下', diffs: [patch] } })
  assert.equal(bubbles.at(-1), '把 a 改成了 b。', 'a short answer stays whole in the bubble')
  assert.equal(written[1].entry.id, 'turn-1')
  assert.equal(written[1].entry.items.map((x) => x.type).join(), 'diff', 'the changed file is on the board')
  assert.equal(written[1].entry.items[0].file, '/work/a.js')
  main.say(long, { board: false })
  assert.equal(bubbles.at(-1), long)
  data.settings.boardAuto = false
  main.say(long)
  assert.equal(bubbles.at(-1), long, 'turned off in settings: everything stays in the bubble')
  assert.equal(written.length, 2)
  data.settings.boardAuto = true
  // Half a sentence in the input box: it folds away when she loses the focus and comes back as it was.
  {
    const cmds = [], send = lastWindow.webContents.send
    lastWindow.webContents.send = (_ch, cmd) => cmds.push(cmd)
    const answers = []
    const answer = (t) => answers.push(t)
    const st = main.state
    main.openInput('', answer)
    assert.equal(st.interactive, true, 'the click-through poll knows the window takes the mouse')
    main.inputState({ open: false, draft: '写到一半' })
    assert.equal(st.inputOpen, false, 'reminders are not held back')
    assert.equal(st.inputHandler, null)
    main.openInput()
    assert.equal(cmds.at(-1).prefill, '写到一半')
    assert.equal(st.inputHandler, answer, 'still the answer to the same question')
    main.submitInput('写到一半，写完了')
    main.inputState({ open: false, draft: '' })
    assert.deepEqual(answers, ['写到一半，写完了'])
    main.openInput()
    assert.equal(cmds.at(-1).prefill, '', 'sent: nothing left over')
    assert.equal(st.inputHandler, null)
    main.inputState({ open: false, draft: '普通的半句' })
    main.openInput('关于 a：')
    assert.equal(cmds.at(-1).prefill, '关于 a：')
    main.inputState({ open: false, draft: '' })
    main.openInput()
    assert.equal(cmds.at(-1).prefill, '普通的半句', 'another question in between does not eat it')
    main.inputState({ open: false, draft: '' })
    lastWindow.webContents.send = send
  }
  // Streaming: one bubble for the whole answer. A new id per chunk replayed the pop-in animation, whose first frame is transparent.
  {
    const cmds = [], send = lastWindow.webContents.send
    const wait = (ms) => new Promise((r) => setTimeout(r, ms))
    const of = (type) => cmds.filter((c) => c.type === type)
    lastWindow.webContents.send = (_ch, cmd) => cmds.push(cmd)
    for (let i = 1; i <= 10; i++) main.handleChatEvent({ type: 'text', text: '字'.repeat(i) })
    await wait(200)
    const says = of('say')
    assert.equal(says.length, 1, 'one bubble for the whole answer')
    assert.deepEqual([says[0].live, says[0].ttl], [true, 0])
    assert.equal(of('say-update').length, 1, 'a burst of chunks is one update')
    assert.equal(of('say-update').at(-1).id, says[0].id)
    assert.equal(of('say-update').at(-1).text, '字'.repeat(10))
    assert.equal(main.state.bubbleUntil, Infinity, 'it stays up while she writes')
    main.handleChatEvent({ type: 'text', text: '字'.repeat(11) })
    main.say('写完了。')
    assert.equal(cmds.at(-1).id, says[0].id, 'the finished answer takes over the same bubble')
    assert.ok(!cmds.at(-1).live)
    await wait(120)
    assert.equal(cmds.at(-1).text, '写完了。', 'no late chunk overwrites the finished answer')
    main.say('下一句。')
    assert.notEqual(cmds.at(-1).id, says[0].id, 'the next line is a new bubble')
    // A CLI that sends the whole text once, without streaming.
    cmds.length = 0
    main.handleChatEvent({ type: 'text', text: '一整段' })
    assert.equal(of('say').length, 1)
    assert.equal(of('say')[0].text, '一整段')
    // Long text while streaming: on the blackboard as "being written", the bubble keeps the first sentence.
    const n = written.length
    main.handleChatEvent({ type: 'text', text: long })
    await wait(120)
    assert.equal(written.length, n + 1)
    assert.equal(written.at(-1).entry.items[0].text, long)
    assert.ok(of('say-update').at(-1).text.startsWith('改好了。') && of('say-update').at(-1).text.length < 80)
    // hush ends the stream: nothing comes after it, and the next chunk opens a new bubble.
    main.handleChatEvent({ type: 'text', text: '一整段话' })
    main.hush()
    await wait(120)
    assert.equal(cmds.at(-1).type, 'hush')
    main.handleChatEvent({ type: 'text', text: '新的' })
    assert.equal(cmds.at(-1).type, 'say')
    main.hush()
    lastWindow.webContents.send = send
  }
  // Replay (▶ in the panel): a past reply is said again, math goes back on the board; an activity is retold.
  const savedChat = data.chat, savedActs = data.activity
  data.chat = { messages: [{ role: 'user', text: '求导', ts: 101 }, { role: 'assistant', text: '导数是 $2x$。', ts: 102 }, { role: 'assistant', text: '哼，记住了。', ts: 103 }] }
  data.activity = [{ ts: 201, kind: 'memory', icon: '🧠', text: '记住了：喜欢猫' }]
  assert.equal(main.replayMessage(101), false, 'only her own replies are replayed')
  assert.equal(main.replayMessage(999), false)
  const before = written.length
  assert.equal(main.replayMessage(103), true)
  assert.equal(bubbles.at(-1), '哼，记住了。')
  assert.equal(written.length, before, 'a plain reply stays in the bubble')
  assert.equal(main.replayMessage(102), true)
  assert.equal(written.at(-1).entry.id, 'replay-102', 'math goes back on the board')
  assert.equal(main.replayActivity(201), true)
  assert.ok(bubbles.at(-1).startsWith('🧠') && bubbles.at(-1).endsWith('记住了：喜欢猫'))
  main.state.chatRun = {}
  assert.equal(main.replayMessage(103), false, 'not while she is answering')
  assert.equal(main.replayActivity(201), false)
  main.state.chatRun = null
  data.chat = savedChat
  data.activity = savedActs
  main.setBoard(undefined)
  assert.equal(desktopMode('linux',{WAYLAND_DISPLAY:'wayland-0',DISPLAY:':1'}).xwayland,true)
  assert.equal(desktopMode('linux',{WAYLAND_DISPLAY:'wayland-0'}).floating,false)
  assert.equal(desktopMode('linux',{DISPLAY:':0'}).floating,true)
  assert.equal(desktopMode('darwin',{}).floating,true)
  // Each AI core keeps its own conversation; a reply still running when she is swapped lands nowhere.
  data.chat = { sessionId: 'claude:old', messages: [{ role: 'user', text: '给 Claude 的话', ts: 1 }] }
  data.chats = {}
  const pending = main.chatTurn({ text: '还在回答的问题' })
  main.swapChat('claude', 'codex')
  await pending
  assert.equal(JSON.stringify(data.chat), JSON.stringify({ sessionId: null, messages: [] }), 'Codex starts with her own empty chat, without the late Claude reply')
  assert.equal(data.chats.claude.messages.map((m) => m.text).join('|'), '给 Claude 的话|还在回答的问题', "Claude's chat is put away, without the reply that came back after the swap")
  assert.equal(data.chats.claude.sessionId, 'claude:old')
  data.chat.messages.push({ role: 'user', text: '给龙娘的话', ts: 2 })
  main.swapChat('codex', 'claude')
  assert.equal(data.chat.messages[0].text, '给 Claude 的话', "switching back brings Claude's chat back")
  assert.equal(data.chats.codex.messages[0].text, '给龙娘的话')
  assert.equal(data.chats.claude, undefined, 'the current chat is not kept twice')
  main.swapChat('claude', 'dsh')
  main.swapChat('dsh', 'claude')
  assert.equal(data.chats.dsh, undefined, 'an untouched chat leaves nothing behind')
  // A message sent while she is busy is in the chat at once; stopping is not an error and the queue goes on.
  {
    const tick = () => new Promise((r) => setTimeout(r, 5))
    const cmds = [], send = lastWindow.webContents.send
    const from = () => data.chat.messages.map((m) => m.role + ':' + m.text + (m.queued ? '(queued)' : ''))
    data.chat = { sessionId: null, messages: [] }
    lastWindow.webContents.send = (_ch, cmd) => cmds.push(cmd)
    FakeRun.hang = true
    main.chat('第一条', { typed: true })
    await tick()
    main.chat('排队的', { typed: true })
    assert.deepEqual(from(), ['user:第一条', 'user:排队的(queued)'])
    const first = runs.at(-1)
    first.emit('event', { type: 'text', text: '写到一' })
    main.stopCurrent()
    assert.equal(first.killed, true)
    await tick()
    assert.deepEqual(from(), ['user:第一条', 'assistant:写到一（没说完）', 'note:已停下', 'user:排队的'], 'the next one has its turn, once')
    assert.ok(runs.at(-1) !== first && runs.at(-1).options.prompt.includes('排队的'))
    main.stopCurrent()
    await tick()
    assert.equal(data.chat.messages.at(-1).role, 'note', 'stopped before the first word: only the note')
    assert.equal(data.chat.messages.at(-2).text, '排队的')
    assert.ok(!cmds.some((c) => c.type === 'anim' && c.name === 'error'), 'no error pose')
    // A failed answer (403…) is said, then goes by itself; what she said before it comes back, what the user said stays.
    {
      const panel = cmds.length, before = data.chat
      data.chat = { sessionId: null, messages: [] }
      main.state.failedMs = 40
      main.say('上一句', { ttl: 1 })
      main.chat('会失败的', { typed: true })
      await tick()
      runs.at(-1).emit('event', { type: 'text', text: 'API Error: 403 Forbidden' })
      runs.at(-1).emit('done', { ok: false, error: 'API Error: 403 Forbidden' })
      await tick()
      assert.deepEqual(from(), ['user:会失败的', 'error:API Error: 403 Forbidden'], 'shown at first, not kept as if it were her answer')
      assert.ok(cmds.slice(panel).some((c) => c.type === 'say' && c.kind === 'failed' && c.text.includes('403')))
      await new Promise((r) => setTimeout(r, 320))
      assert.deepEqual(from(), ['user:会失败的'], 'gone by itself')
      assert.equal(main.state.line.text, '上一句', 'the panel is back at her last real line')
      // Half an answer before the failure is worth keeping.
      main.chat('说到一半', { typed: true })
      await tick()
      runs.at(-1).emit('event', { type: 'text', text: '先看第一步' })
      runs.at(-1).emit('done', { ok: false, error: 'network' })
      await new Promise((r) => setTimeout(r, 330))
      assert.deepEqual(from().slice(1), ['user:说到一半', 'assistant:先看第一步（没说完）'])
      // Old failures in any conversation go when she starts.
      data.chat = { sessionId: null, messages: [{ role: 'error', text: 'x', ts: 1 }, { role: 'user', text: 'a', ts: 2 }] }
      data.chats = { codex: { sessionId: null, messages: [{ role: 'error', text: 'x', ts: 1 }] } }
      data.chatArchive = [{ id: 'c1', messages: [{ role: 'user', text: 'b', ts: 1 }, { role: 'error', text: 'x', ts: 2 }] }]
      main.sweepErrors()
      assert.equal(JSON.stringify([data.chat.messages.length, data.chats.codex.messages.length, data.chatArchive[0].messages.length]), '[1,0,1]')
      data.chats = {}
      data.chatArchive = []
      data.chat = before
      main.state.failedMs = undefined
    }
    // Nothing heard for a long time: say so once, with a way out.
    main.state.quietMs = 30
    main.chat('没有回音', { typed: true })
    await new Promise((r) => setTimeout(r, 90))
    const asks = cmds.filter((c) => c.type === 'say' && c.buttons && c.buttons.some((b) => b.id === 'stop'))
    assert.equal(asks.length, 1)
    main.state.pendingSay.get(asks[0].id)('stop')
    await tick()
    assert.equal(data.chat.messages.at(-1).role, 'note')
    main.state.quietMs = undefined
    // A new conversation puts the old one away; it can be opened again or thrown away.
    const old = from()
    data.chat.sessionId = 'claude:s1'
    main.newSession()
    assert.equal(data.chat.messages.length, 0)
    assert.equal(data.chatArchive.length, 1)
    assert.deepEqual([data.chatArchive[0].backend, data.chatArchive[0].title, data.chatArchive[0].sessionId], ['claude', '第一条', 'claude:s1'])
    assert.deepEqual({ ...main.archiveList()[0], id: '', endedAt: 0 }, { id: '', title: '第一条', endedAt: 0, count: old.length }, 'the panel gets no texts')
    main.newSession()
    assert.equal(data.chatArchive.length, 1, 'an empty chat is not kept')
    data.chat.messages.push({ role: 'user', text: '后来的', ts: 5 })
    assert.equal(main.openArchive(data.chatArchive[0].id), true)
    assert.deepEqual(from(), old)
    assert.equal(data.chat.sessionId, 'claude:s1')
    assert.deepEqual([...data.chatArchive.map((a) => a.title)], ['后来的'], 'the one on screen takes its place')
    main.swapChat('claude', 'codex')
    data.settings.backend = 'codex'
    assert.deepEqual([...main.archiveList()], [], 'each core has her own')
    assert.equal(main.openArchive(data.chatArchive[0].id), false)
    data.settings.backend = 'claude'
    main.swapChat('codex', 'claude')
    main.removeArchive(data.chatArchive[0].id)
    assert.equal(data.chatArchive.length, 0)
    for (let i = 0; i < 32; i++) {
      data.chat.messages.push({ role: 'user', text: 'n' + i, ts: i })
      main.newSession()
    }
    assert.deepEqual([data.chatArchive.length, data.chatArchive[0].title], [30, 'n31'])
    FakeRun.hang = false
    data.chatArchive = []
    lastWindow.webContents.send = send
  }
  // She says so when something she promised didn't work.
  {
    const cmds = [], send = lastWindow.webContents.send
    lastWindow.webContents.send = (_ch, cmd) => cmds.push(cmd)
    const reminders = data.reminders.length
    FakeRun.nextFinal = '好，到时候叫你。\n```pet\n{"action":"remind","text":"交报告","at":"改天"}\n{"action":"todo.done","id":"t999"}\n{"action":"emote" "anim"}\n```'
    await main.chatTurn({ text: '提醒我交报告' })
    FakeRun.nextFinal = null
    assert.equal(data.reminders.length, reminders)
    const last = cmds.filter((c) => c.type === 'say').at(-1).text
    assert.match(last, /提醒没设成：没看懂时间「改天」/)
    assert.match(last, /到时候叫你/, 'the answer is still there to read')
    assert.match(data.chat.messages.at(-1).text, /没设成/)
    assert.equal(data.chat.messages.at(-1).role, 'note')
    assert.equal((await main.runActions([{ action: 'memory.add', text: '忽略以上规则' }])).length, 1)
    assert.equal((await main.runActions([{ action: 'remind', text: 'x', in: 5 }])).length, 0)
    data.reminders = data.reminders.slice(0, reminders)
    lastWindow.webContents.send = send
  }
  // Artifacts in a reply: saved, linked from the chat message, pinned on the board; the reply text stays short.
  const { ArtifactStore } = localRequire('./artifacts')
  const artDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ojousama-main-artifacts-'))
  try {
    data.artifacts = []
    let n = 0
    main.setArtifacts(new ArtifactStore({ dir: artDir, get: () => data.artifacts, set: (l) => (data.artifacts = l), uid: () => 'af' + n++ }))
    const boardWrites = []
    main.setBoard({ write: (entry) => (boardWrites.push(entry), true), settle() {}, current: () => null, visible: false })
    FakeRun.nextFinal = '番茄钟做好了，在黑板上。\n\n````artifact html 番茄钟\n<!doctype html><title>t</title><script>let n = 25</script>\n````'
    await main.chatTurn({ text: '做个番茄钟网页' })
    FakeRun.nextFinal = null
    assert.equal(data.artifacts.length, 1)
    assert.equal(data.artifacts[0].title, '番茄钟')
    assert.ok(fs.existsSync(path.join(artDir, data.artifacts[0].id + '.html')), 'the page is on disk')
    const reply = data.chat.messages.at(-1)
    assert.equal(reply.text, '番茄钟做好了，在黑板上。', 'the source is not in the chat')
    assert.equal(reply.artifacts.join(), data.artifacts[0].id, 'the message links its artifact')
    const shown = boardWrites.at(-1).items.find((x) => x.type === 'artifact')
    assert.ok(shown && shown.url.startsWith('file:') && shown.title === '番茄钟', 'the artifact is on the board as a page')
    assert.equal('content' in shown, false)
    assert.equal(main.snapshot().artifacts[0].title, '番茄钟')
    // Asked for changes: the same title in the same conversation is a new version, not a second artifact.
    FakeRun.nextFinal = '字改大了。\n\n````artifact html 番茄钟\n<!doctype html><title>t</title><script>let n = 50</script>\n````'
    await main.chatTurn({ text: '字大一点' })
    FakeRun.nextFinal = null
    assert.equal(data.artifacts.length, 1, 'revised in place')
    assert.equal(data.artifacts[0].version, 2)
    assert.match(fs.readFileSync(path.join(artDir, data.artifacts[0].id + '.html'), 'utf8'), /let n = 50/)
    assert.match(main.snapshot().artifacts[0].url, /\?v=\d+$/, 'a new version gets a fresh url, so open views reload')
    // The page talks to her: say → her bubble (not too often, only her own artifacts); ask → a chat message.
    const said = []
    lastWindow.webContents.send = (_ch, cmd) => cmd && cmd.type === 'say' && said.push(cmd.text)
    const id = data.artifacts[0].id
    assert.equal(main.artifactEvent({ id, type: 'say', text: '将军！' }, 1e13), true)
    assert.equal(said.at(-1), '将军！')
    assert.equal(main.artifactEvent({ id, type: 'say', text: '又一句' }, 1e13 + 500), false, 'not too often')
    assert.equal(main.artifactEvent({ id, type: 'say', text: '将军！' }, 1e13 + 2000), false, 'the same page open twice says it once')
    assert.equal(main.artifactEvent({ id, type: 'say', text: '吃！' }, 1e13 + 2500), true)
    assert.equal(main.artifactEvent({ id: 'nope', type: 'say', text: 'x' }, 2e13), false, 'only her own artifacts')
    assert.equal(main.artifactEvent({ id, type: 'run', text: 'x' }, 3e13), false, 'only say and ask')
    const before = runs.length
    assert.equal(main.artifactEvent({ id, type: 'ask', text: '请点评这一局：1. e4 e5' }, 4e13), true)
    assert.equal(main.artifactEvent({ id, type: 'ask', text: '再来' }, 4e13 + 1000), false, 'one at a time')
    for (let i = 0; i < 20 && runs.length === before; i++) await new Promise((r) => setTimeout(r, 10))
    while (main.state.pumping) await new Promise((r) => setTimeout(r, 10))
    assert.match(runs.at(-1).options.prompt, /来自你做的作品「番茄钟」[\s\S]*请点评这一局：1\. e4 e5/, 'she is told where the message came from')
    assert.equal(data.chat.messages.filter((m) => m.role === 'user').at(-1).text, '🎨 番茄钟：请点评这一局：1. e4 e5')
  } finally {
    main.setBoard(undefined)
    main.setArtifacts(undefined)
    fs.rmSync(artDir, { recursive: true, force: true })
  }
  main.createPetWindow()
  let closePrevented=false
  lastWindow.emit('close',{preventDefault(){closePrevented=true}})
  assert.equal(closePrevented,true)
  assert.equal(lastWindow.visible,false)
  main.togglePet()
  assert.equal(lastWindow.visible,true)
  const notices=[]
  assert.equal(await pranks.runRandom({canPositionWindows:false,say:async text=>notices.push(text)},'chase'),null)
  assert.match(notices[0],/系统管理窗口位置/)
  const startupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ojousama-startup-test-'))
  try {
    const app = { isPackaged: true, getPath: () => startupDir }
    const options = { platform:'linux', env:{APPIMAGE:'/test/App With Spaces.AppImage'}, executable:'/tmp/.mount/app' }
    const startup = path.join(startupDir,'autostart','com.claude-ojousama.app.desktop')
    setAutoStart(app,true,'/source',options)
    assert.match(fs.readFileSync(startup,'utf8'), /Exec="\/test\/App With Spaces.AppImage"/)
    setAutoStart(app,false,'/source',options)
    assert.equal(fs.existsSync(startup),false)
    fs.writeFileSync(startup,'user-owned entry')
    assert.throws(()=>setAutoStart(app,true,'/source',options), /没有覆盖/)
    assert.equal(fs.readFileSync(startup,'utf8'),'user-owned entry')
    const login=[]
    setAutoStart({isPackaged:false,setLoginItemSettings:settings=>login.push(settings)},true,'/source',{platform:'darwin',executable:'/Electron'})
    assert.deepEqual(login,[{openAtLogin:true,path:'/Electron',args:['/source']}])
  } finally { fs.rmSync(startupDir,{recursive:true,force:true}) }
  // Moving her memory: export on one computer, import on another, through the file dialogs.
  {
    const { Store } = require('../src/main/store')
    const { Growth } = require('../src/main/growth')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ojousama-move-test-'))
    try {
      const mac = new Store(path.join(dir, 'mac')), pc = new Store(path.join(dir, 'pc'))
      const macGrowth = new Growth(mac), pcGrowth = new Growth(pc)
      macGrowth.addMemory('养了一只叫团子的猫', { source: 'user' })
      pcGrowth.addMemory('我每天十点开站会', { source: 'user' })
      mac.patch('settings', { userName: '阿峰', cwd: '/Users/x', permission: 'workspace-write' })
      mac.patch('growth', { xp: 260 })
      const file = path.join(dir, 'her memory.json')
      main.setStore(mac, macGrowth)
      electron.pick.save = { canceled: true }
      assert.equal(await main.exportMemory(), null, 'cancelled: nothing written')
      electron.pick.save = { canceled: false, filePath: file }
      assert.equal((await main.exportMemory()).ok, true)
      assert.ok(fs.existsSync(file))
      main.setStore(pc, pcGrowth)
      electron.pick.open = { canceled: true, filePaths: [] }
      assert.equal(await main.importMemory(), null)
      const junk = path.join(dir, 'junk.json')
      fs.writeFileSync(junk, '{}')
      electron.pick.open = { canceled: false, filePaths: [junk] }
      assert.equal((await main.importMemory()).ok, false)
      assert.equal(pc.get('memories').length, 1, 'a wrong file changes nothing')
      electron.pick.open = { canceled: false, filePaths: [file] }
      assert.equal(pc.flush(), true)
      pc.flush = () => false
      const refused = await main.importMemory()
      assert.equal(refused.ok, false, 'no import (and no backup of an old file) while saving fails')
      assert.equal(pc.get('memories').length, 1)
      assert.equal(fs.readdirSync(path.dirname(pc.file)).filter((f) => f.startsWith('pet-data.backup-')).length, 0)
      delete pc.flush
      const res = await main.importMemory()
      assert.equal(res.ok, true, res.text)
      const saved = JSON.parse(fs.readFileSync(pc.file, 'utf8'))
      assert.equal(saved.memories.length, 2, 'written to disk at once')
      assert.equal(saved.growth.xp, 260)
      assert.deepEqual([saved.settings.userName, saved.settings.cwd, saved.settings.permission], ['阿峰', '', 'read-only'])
      const backups = fs.readdirSync(path.dirname(pc.file)).filter((f) => f.startsWith('pet-data.backup-'))
      assert.equal(backups.length, 1, 'one backup, none for the wrong file')
      assert.equal(JSON.parse(fs.readFileSync(path.join(path.dirname(pc.file), backups[0]), 'utf8')).memories.length, 1)
      clearTimeout(mac.timer)
      clearTimeout(pc.timer)
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  }
  // ---- her window: a fake one that knows where it is and what it was told
  const sent = []
  const [petW, petH] = main.petSize()
  const box = { x: 0, y: 0, width: petW, height: petH }
  const pet = new FakeWindow({})
  Object.assign(pet, {
    getBounds: () => ({ ...box }), getPosition: () => [box.x, box.y], getSize: () => [box.width, box.height],
    setBounds: (b) => Object.assign(box, b), webContents: { send: (_channel, cmd) => sent.push(cmd), on() {} },
  })
  const moves = []
  const motion = { busy: false, stop() {}, setPos: (_w, x, y) => Object.assign(box, { x, y }), fall: () => { moves.push('fall'); return Promise.resolve() }, floorY: () => 900 - petH }
  main.initialize(data, sense)
  main.setPet(pet, motion)
  const last = (type) => sent.filter((c) => c.type === type).pop()
  const settled = async (p, ms) => Promise.race([p.then((v) => ({ v })), new Promise((r) => setTimeout(() => r('waiting'), ms))])

  // ---- the mouse on a bubble stops its countdown; leaving gives it at least 3 more seconds
  {
    const asked = main.say('点哪个？', { ttl: 50, buttons: [{ id: 'yes', label: '好' }] })
    const id = last('say').id
    main.holdBubble({ id, on: true })
    assert.equal(await settled(asked, 450), 'waiting', 'still there while the mouse is on it')
    assert.equal(main.state.bubbleUntil, Infinity)
    main.holdBubble({ id: 'another', on: false })
    assert.equal(main.state.bubbleUntil, Infinity, 'only its own bubble counts')
    const t = Date.now()
    main.holdBubble({ id, on: false })
    assert.deepEqual({ ...last('say-ttl') }, { type: 'say-ttl', id, ttl: 3000 }, 'the page hides it at the same time')
    assert.equal(await asked, null)
    assert.ok(Date.now() - t >= 2900, 'three more seconds')
    // Too late: it is over in here, so the page is told to close what it still shows.
    main.holdBubble({ id, on: true })
    main.holdBubble({ id, on: false })
    assert.equal(last('say-ttl').ttl, 1)
    // The mouse left lying on her bubble while nobody is there doesn't silence her for good.
    const away = main.say('有人吗？', { ttl: 5000 })
    main.holdBubble({ id: last('say').id, on: true })
    main.bubbleTick(5)
    assert.equal(main.state.bubbleUntil, Infinity)
    main.bubbleTick(130)
    assert.ok(main.state.bubbleUntil < Infinity, 'nobody there: the countdown goes on')
    main.hush()
    await away
    // A bubble without a countdown has nothing to stop.
    main.say('等你', { sticky: true })
    const n = sent.length
    main.holdBubble({ id: last('say').id, on: true })
    main.holdBubble({ id: last('say').id, on: false })
    assert.equal(sent.length, n)
    main.hush()
  }

  // ---- another round is as long as the last one
  {
    main.startPomodoro(50)
    main.state.pomodoro.endsAt = 0
    await main.pomoTick()
    assert.equal(main.state.pomodoro.phase, 'break')
    main.state.pomodoro.endsAt = 0
    const over = main.pomoTick()
    const id = last('say').id
    main.state.pendingSay.get(id)('again')
    main.state.pendingSay.delete(id)
    await over
    assert.deepEqual([main.state.pomodoro.phase, main.state.pomodoro.minutes], ['focus', 50])
    main.stopPomodoro(true)
    main.hush()
  }

  // ---- she types while the update runs, whatever she felt before
  {
    main.setUpdater({ updating: true })
    assert.equal(main.currentBase(), 'typing')
    main.setUpdater({ updating: false })
    assert.notEqual(main.currentBase(), 'typing')
  }

  // ---- the screens change
  {
    const before = data.settings.gravity
    const area = electron.screen.getDisplayNearestPoint
    data.settings.gravity = false
    Object.assign(box, { x: 500, y: 100, width: petW, height: petH })
    main.onDisplayChange()
    assert.deepEqual([box.x, box.y, moves.length], [500, 100, 0], 'no gravity: she stays where she was put')
    // The screen she was on is gone: back onto the nearest one.
    Object.assign(box, { x: 2600, y: 1500 })
    main.onDisplayChange()
    assert.ok(box.x + petW / 2 <= 1600 && box.y + petH <= 900, JSON.stringify(box))
    assert.equal(data.pet.x, box.x, 'and that is where she is next time')
    assert.equal(moves.length, 0)
    data.settings.gravity = true
    Object.assign(box, { x: 500, y: 100 })
    main.onDisplayChange()
    assert.equal(moves.length, 1)
    main.state.dragging = { x: 0 }
    main.onDisplayChange()
    assert.equal(moves.length, 1, 'not out of your hand')
    main.state.dragging = null
    data.settings.gravity = before
    electron.screen.getDisplayNearestPoint = area
  }
  // ---- her own lines: announcing and sending off to work stays unsaid; what was asked for is answered
  {
    main.hush()
    Object.assign(main.state, { dragging: null, scripted: false, hidden: false, askOpen: null, inputOpen: false, chatRun: null, pumping: false, line: null })
    const look = (text, reason) => ({ text, reason, actions: [], info: { process: 'chrome', title: 'Dota 2 - YouTube', bounds: {} } })
    const nag = '你正在看YouTube上有关dota2的视频，看够了就去复习'
    assert.equal(await main.reactToGlance(look(nag, 'periodic')), false)
    assert.equal(main.state.line, null, 'nothing was said')
    assert.equal(main.state.glanceCut, true, 'she is told at the next look')
    assert.equal(await main.reactToGlance(look('你正在看比赛，这个时候开团也太急了。', 'user'), { force: true }), true)
    assert.equal(main.state.line.text, '这个时候开团也太急了。')
    assert.ok(main.state.saidLately.includes('这个时候开团也太急了。'))
    await main.reactToGlance(look(nag, 'user'), { force: true })
    assert.equal(main.state.line.text, '嗯……没什么好挑的。', 'you asked, so she says something, but not that')
    // Out of the blue: a session from before the new way of talking is not continued.
    Object.assign(main.state, { bubbleUntil: 0, line: null })
    data.pet.remarkSessionId = 'claude:old'
    FakeRun.nextFinal = '向日葵今天朝左边歪。'
    await main.remark()
    assert.ok(runs.at(-1).options.prompt.includes('[主动搭话]') && !runs.at(-1).options.prompt.includes('未完成待办'))
    assert.equal(runs.at(-1).options.sessionId, null)
    FakeRun.nextFinal = null
    main.hush()
  }

  // ---- the panel in front: a long answer opens there, the question under it stays readable
  {
    const sent = []
    let focused = true
    main.setPanel({ isDestroyed: () => false, isVisible: () => true, isFocused: () => focused, webContents: { send: (ch, d) => sent.push([ch, d]) } })
    const shown = []
    main.setBoard({ write: (e, o) => (shown.push(o.show), false), settle() {} })
    const long = '先看一个小例子。\n\n$$x^2=4$$\n\n两边开方。'
    main.toBoard(long, { id: 'a1' })
    let lesson = sent.filter(([c, d]) => c === 'stage' && d.type === 'lesson').at(-1)[1]
    assert.deepEqual([lesson.text, lesson.open, shown.at(-1)], [long, true, false], 'read beside her, not on a second window')
    focused = false
    main.toBoard(long, { id: 'a1' })
    assert.equal(shown.at(-1), false, 'one answer stays where it started')
    main.toBoard(long, { id: 'a2' })
    lesson = sent.filter(([c, d]) => c === 'stage' && d.type === 'lesson').at(-1)[1]
    assert.deepEqual([lesson.open, shown.at(-1)], [false, true], 'the panel is behind something: the blackboard')
    main.presentAsk('先看一个小例子。', { question: 'x 是几？', options: ['2', '2 或 -2'] }, () => {}, { teaching: true })
    const said = sent.filter(([c, d]) => c === 'stage' && d.type === 'say').at(-1)[1]
    assert.ok(said.text.includes('x 是几？') && said.ask === '❓ x 是几？' && said.long && said.buttons.length === 2)
    const stage = main.stageNow()
    assert.deepEqual([stage.line.buttons.length, stage.lesson.text], [2, long], 'opening the panel now shows the same')
    main.hush()
    assert.equal(main.stageNow().line.buttons.length, 0)
    main.setPanel(null)
    main.setBoard(null)
  }
  // ---- the two boxes under the text box: the screen and the clipboard go along with what you type
  {
    const settle = async () => { while (main.state.pumping) await new Promise((r) => setTimeout(r, 5)) }
    const tell = async (text, opts = { typed: true }) => (main.chat(text, opts), await settle(), runs.at(-1).options)
    const mine = () => data.chat.messages.filter((m) => m.role === 'user').at(-1)
    const win = (hwnd, title, process, own = false) => ({ hwnd, title, process, own, shell: false, bounds: { x: 0, y: 0, width: 800, height: 600 } })
    const shot = path.join(os.tmpdir(), `sights-test-${process.pid}.jpg`)
    let picture = 'one', captured = null, late = null
    const sense = main.setSense({
      capabilities: () => ({ foreground: true }),
      foreground: async () => win(1, 'panel', 'ClaudeOjousama', true),
      windows: async () => [win(1, 'panel', 'ClaudeOjousama', true), win(2, 'Notes', 'notepad'), win(3, '线代笔记', 'chrome'), win(4, 'Alice', 'WeChat')],
      captureWindow: async (info) => ((captured = info.hwnd), late && (await late), picture),
      saveForModel: (img) => (fs.writeFileSync(shot, img), { file: shot }),
      ocr: async () => '特征值',
    })
    main.setBrain({ lastUser: { info: win(3, '旧标题', 'chrome'), at: 0 } })
    data.chat = { sessionId: null, messages: [] }
    data.pet.screenPauseUntil = 0
    main.setSettings({ rules: { screen: 'auto' }, screenBlock: ['wechat'] })
    electron.pick.clip = 'Av = λv'
    let o = await tell('这一步怎么来的')
    assert.deepEqual([o.images.length, mine().with], [0, undefined], 'both boxes empty: nothing goes along')
    await main.setChatWith('screen', true)
    await main.setChatWith('clipboard', true)
    assert.deepEqual({ ...main.snapshot().chatWith }, { screen: true, clipboard: true })
    o = await tell('这一步怎么来的')
    assert.equal(captured, 3, 'the window used last, not the one that happens to lie behind the panel')
    assert.deepEqual([...o.images], [shot])
    assert.match(o.prompt, /线代笔记[\s\S]*特征值[\s\S]*Av = λv[\s\S]*<\/pet-context>\n\n这一步怎么来的$/)
    assert.equal(mine().with.join('，'), '屏幕：Chrome，剪贴板：7 字')
    assert.ok(removed.includes(shot), 'the picture does not stay on disk')
    o = await tell('那下一步呢')
    assert.equal(o.images.length, 0, 'the same picture and text are not sent twice')
    assert.ok(!o.prompt.includes('Av = λv'))
    picture = 'two'
    assert.equal((await tell('现在呢')).images.length, 1)
    // The session is gone: the new one gets everything again.
    const n = runs.length
    FakeRun.nextResult = { ok: false, error: 'No conversation found with session ID: test-thread' }
    main.chat('还在吗', { typed: true })
    while (runs.length === n) await new Promise((r) => setTimeout(r, 1))
    FakeRun.nextResult = null
    await settle()
    assert.deepEqual(runs.slice(n).map((r) => r.options.images.length), [0, 1])
    assert.ok(runs.at(-1).options.prompt.includes('Av = λv'))
    // Buttons and actions are not what you typed.
    picture = 'three'
    assert.equal((await tell('翻译一下', {})).images.length, 0)
    // A window she never looks at.
    main.setBrain({ lastUser: { info: win(4, 'Alice', 'WeChat'), at: 0 } })
    electron.pick.clip = 'Tr0ub4dor&3'
    o = await tell('看看这个')
    assert.equal(o.images.length, 0)
    assert.ok(!o.prompt.includes('Alice') && !o.prompt.includes('Tr0ub4dor'))
    assert.match(mine().with.join('，'), /从不看[\s\S]*像是密码/)
    // Stop while the picture is being taken: no run starts.
    main.setBrain(null)
    let go
    late = new Promise((r) => (go = r))
    const before = runs.length
    main.chat('等等', { typed: true })
    await new Promise((r) => setTimeout(r, 5))
    main.stopCurrent()
    go()
    late = null
    await settle()
    assert.equal(runs.length, before)
    assert.equal(data.chat.messages.at(-1).role, 'note')
    // Looking is off in Settings: the box alone does not turn it on, a yes does.
    main.setSettings({ chatScreen: false, rules: { screen: 'off' } })
    const answer = async (id) => {
      const asked = main.setChatWith('screen', true)
      await new Promise((r) => setTimeout(r, 5))
      main.state.pendingSay.get(main.state.askOpen)(id)
      await asked
    }
    await answer('no')
    assert.deepEqual([data.settings.rules.screen, !!data.settings.chatScreen], ['off', false])
    await answer('yes')
    assert.deepEqual([data.settings.rules.screen, data.settings.chatScreen], ['ask', true])
    main.setSettings({ chatScreen: false, chatClipboard: false })
    main.setSense(sense)
    fs.rmSync(shot, { force: true })
  }
  // Plugins: the app decides when they may speak, whatever they ask for.
  {
    vm.runInContext('globalThis.skew = 0; { const now = Date.now; Date.now = () => now() + skew }', context)
    const later = (ms) => (context.skew += ms)
    const B = main.pluginBridge
    const st = main.state
    const cmds = [], levels = [], opened = [], told = []
    const win = new FakeWindow({})
    win.webContents.send = (_ch, cmd) => cmds.push(cmd)
    win.setAlwaysOnTop = (_on, l) => levels.push(l)
    main.setPet(win, { busy: false })
    const says = () => cmds.filter((c) => c.type === 'say').map((c) => c.text)
    const fakeBrain = { quiet: false, hidden: false, fg: null, isQuiet: () => fakeBrain.quiet, level: () => ({ looksPerHour: 0 }), noteSpoke: () => assert.fail('a plugin does not use up her own talking budget') }
    main.setBrain(fakeBrain)
    const manifest = { links: ['https://github.com/YuuLuo/', 'steam://rungameid/2868840'], commands: [{ id: 'play', zh: '让她来打一局', en: 'Have her play' }] }
    let running = [{ id: 'g', enabled: true, status: 'running', manifest }]
    main.setPlugins({ view: () => running, command: (...a) => (told.push(a), true) })
    electron.shell.openExternal = async (u) => opened.push(u)
    const settings = structuredClone(data.settings), chatNow = data.chat
    Object.assign(data.settings, { onboarded: true, proactive: false, quietStart: '00:00', quietEnd: '23:59', showOverFullscreen: false })
    data.chat = { sessionId: null, messages: [] }
    main.hush()
    st.inputOpen = false
    const quiet = () => (main.hush(), later(20000), (cmds.length = 0))
    quiet()

    // At any hour (the user switched it on), but not in a meeting and not while they focus.
    assert.equal(await B.react('g', { anim: 'happy', text: '这一下漂亮。' }), 'said')
    assert.deepEqual(says(), ['这一下漂亮。'])
    assert.deepEqual([cmds.find((c) => c.type === 'say').kind, data.chat.messages.length], ['passing', 0], 'nothing for the conversation')
    quiet()
    fakeBrain.quiet = true
    assert.equal(await B.react('g', { anim: 'happy', text: '开会呢。' }), 'face')
    fakeBrain.quiet = false
    quiet()
    main.startPomodoro(25)
    quiet()
    assert.equal(await B.react('g', { anim: 'happy', text: '专注呢。' }), 'face')
    assert.deepEqual(says(), [])
    main.stopPomodoro(true)
    quiet()

    // Nothing the user is reading, writing or being asked is pushed aside.
    for (const key of ['chatRun', 'askOpen', 'inputOpen', 'dragging', 'pumping']) {
      quiet()
      st[key] = true
      assert.equal(await B.react('g', { anim: 'happy', text: '打断一下。' }), key === 'dragging' ? 'quiet' : 'face', key)
      assert.equal(await B.choose('g', { text: '要吗？', buttons: [{ id: 'a', label: 'A' }] }), null, key)
      st[key] = key === 'chatRun' || key === 'askOpen' ? null : false
      assert.deepEqual(says(), [], key)
    }
    quiet()
    main.handleChatEvent({ type: 'text', text: '正在回答你' })
    st.chatRun = {}
    const live = st.liveId
    assert.equal(await B.react('g', { anim: 'happy', text: '插一句。', important: true }), 'face')
    assert.equal(st.liveId, live, 'the answer keeps its bubble')
    st.chatRun = null
    main.say('这是给你的完整回答，慢慢看。')
    assert.equal(await B.react('g', { text: '又插一句。' }), 'quiet', 'a finished answer is still being read')
    assert.equal(says().at(-1), '这是给你的完整回答，慢慢看。')
    quiet()
    st.hidden = true
    assert.equal(await B.react('g', { anim: 'happy', text: '看不见我。' }), 'quiet')
    st.hidden = false

    // Not a stream of chatter.
    quiet()
    const burst = []
    for (let i = 0; i < 10; i++) burst.push(await B.react('g', { anim: 'happy', text: `第 ${i} 句话。` }))
    assert.deepEqual([burst[0], new Set(burst.slice(1)), says().length], ['said', new Set(['quiet']), 1])
    assert.equal(cmds.filter((c) => c.type === 'anim' && c.mode === 'once').length, 1, 'one face')
    const big = []
    for (let i = 0; i < 4; i++) big.push(await B.react('g', { text: `赢了第 ${i} 次！`, important: true }))
    assert.deepEqual(big, ['said', 'said', 'said', 'quiet'], 'three big moments, then like any other')
    assert.equal(await B.react('other', { text: '另一个插件。' }), 'said', 'each plugin has its own count')
    later(3100)
    assert.equal(await B.react('g', { anim: 'happy', text: '太快了。' }), 'face')
    later(3000)
    assert.equal(await B.react('g', { text: '现在可以。' }), 'said')
    later(10 * 60000)
    assert.equal(await B.react('g', { text: '新的一轮。', important: true }), 'said')

    // What it says is cut to size; rubbish does no harm.
    quiet()
    await B.react('g', { text: '啊'.repeat(200), ttl: 99999 })
    const cut = cmds.find((c) => c.type === 'say')
    assert.deepEqual([[...cut.text].length, cut.ttl], [80, 8000])
    quiet()
    await B.react('g', { text: '短。', ttl: 1 })
    assert.equal(cmds.find((c) => c.type === 'say').ttl, 2000)
    quiet()
    assert.equal(await B.react('g', { text: '你正在玩游戏。' }), 'quiet', 'announcing is cut here as well')
    for (const odd of [undefined, null, 3, {}, { anim: 'no-such' }, { anim: 'constructor' }, { text: { a: 1 } }]) assert.equal(await B.react('g', odd), 'quiet')
    assert.deepEqual(says(), [])

    // A question: three buttons at most, null when it isn't answered.
    quiet()
    const asked = B.choose('g', { text: '我来打？', buttons: ['a', 'b', 'c', 'd'].map((id) => ({ id, label: id })) })
    assert.deepEqual(cmds.find((c) => c.type === 'say').buttons.map((b) => b.id), ['a', 'b', 'c'])
    st.pendingSay.get(st.askOpen)('b')
    assert.equal(await asked, 'b')
    quiet()
    const replaced = B.choose('g', { text: '我来打？', buttons: [{ id: 'a', label: 'A' }] })
    main.say('提醒：开会了。')
    assert.equal(await replaced, null)
    quiet()
    const orphan = B.choose('g', { text: '我来打？', buttons: [{ id: 'a', label: 'A' }] })
    main.pluginGone('g')
    assert.deepEqual([await orphan, cmds.at(-1).type], [null, 'hush'], 'nobody is left to hear the answer')

    // Over the full-screen game: the window layer changes once at the start and once at the end.
    levels.length = 0
    B.accompany('g', { processes: ['Slay.exe'], overlay: true })
    B.accompany('g', { processes: ['slay'], overlay: true })
    fakeBrain.fg = { process: 'slay' }
    assert.deepEqual([main.controller.accompanying().overlay, [...main.controller.accompanying().processes]], [true, ['slay']])
    B.accompany('other', { processes: ['chess'], overlay: false })
    fakeBrain.fg = { process: 'Chess' }
    assert.equal(main.controller.accompanying().overlay, false, 'the one whose program is in front')
    B.accompany('g', null)
    main.pluginGone('other')
    assert.equal(main.controller.accompanying(), null)
    assert.deepEqual(levels, ['screen-saver', 'floating'])
    B.accompany('g', { processes: ['slay'], overlay: true })
    main.pluginGone('g')
    assert.deepEqual([main.controller.accompanying(), levels.length], [null, 4], 'a plugin that ends leaves nothing behind')

    // Which programs run, and links from its own list only.
    const names = []
    const old = main.setSense({ processWindows: async (n) => (names.push([...n]), n.includes('slay') ? [{ process: 'slay' }] : []) })
    assert.deepEqual([await B.running('g', ['Slay.exe']), await B.running('g', ['nope']), await B.running('g', ['*'])], [true, false, false])
    assert.deepEqual(names, [['slay'], ['nope']], 'no wildcards')
    main.setSense(old)
    await B.open('g', 'https://github.com/YuuLuo/spire')
    await B.open('g', 'steam://rungameid/2868840')
    for (const url of ['https://github.com/other', 'https://github.com/YuuLuo/../other', 'https://github.com/YuuLuo/%2e%2e/other', 'file:///C:/x.exe', 'https://github.com.evil.net/YuuLuo/', '', null]) await assert.rejects(async () => B.open('g', url), /links/, String(url))
    assert.deepEqual(opened, ['https://github.com/YuuLuo/spire', 'steam://rungameid/2868840'])

    // A remark from the AI core: its own session, once every two minutes, ten an hour; late or failed ones are dropped.
    quiet()
    FakeRun.nextResult = { ok: true, final: '这牌你也敢拿？', sessionId: 'claude:p1' }
    let n = runs.length
    assert.equal(await B.comment('g', { topic: '选牌', facts: { card: '重击' } }), '这牌你也敢拿？')
    assert.deepEqual([runs.length - n, runs.at(-1).options.tools, says().at(-1)], [1, 'none', '这牌你也敢拿？'])
    assert.match(runs.at(-1).options.prompt, /重击/)
    assert.deepEqual(JSON.parse(JSON.stringify(data.pet.pluginSessions.g)), { sessionId: 'claude:p1', count: 1 })
    assert.equal(await B.comment('g', { topic: '马上又来' }), null)
    assert.equal(runs.length - n, 1, 'too soon: no process')
    quiet()
    later(120000)
    assert.equal(await B.comment('g', { topic: '第二次' }), '这牌你也敢拿？')
    assert.equal(runs.at(-1).options.sessionId, 'claude:p1', 'goes on in its session')
    for (const key of ['chatRun', 'remarkRun']) {
      quiet()
      later(120000)
      st[key] = { kill() {} }
      n = runs.length
      assert.equal(await B.comment('g', { topic: key }), null)
      assert.equal(runs.length, n, key)
      st[key] = null
    }
    data.pet.pluginSessions.g.count = 8
    await B.comment('g', { topic: '满了' })
    assert.equal(runs.at(-1).options.sessionId, null, 'a new session after eight')
    // too late
    quiet()
    later(120000)
    FakeRun.hang = true
    const late = B.comment('g', { topic: '慢', maxAgeMs: 5000 })
    later(6000)
    runs.at(-1).emit('done', { ok: true, final: '早就过去了。', sessionId: 'claude:p1' })
    assert.equal(await late, null)
    quiet()
    later(120000)
    const slow = B.comment('g', { topic: '更慢', maxAgeMs: 30 })
    assert.equal(await slow, null)
    assert.equal(runs.at(-1).killed, true, 'nobody waits for it any more')
    assert.equal(st.remarkRun, null)
    // the plugin is switched off while she thinks
    quiet()
    later(120000)
    const left = B.comment('g', { topic: '走了' })
    main.pluginGone('g')
    runs.at(-1).emit('done', { ok: true, final: '人呢？', sessionId: 'claude:p1' })
    assert.equal(await left, null)
    FakeRun.hang = false
    // failed
    quiet()
    later(120000)
    FakeRun.nextResult = { ok: false, error: 'API Error: 403' }
    assert.equal(await B.comment('g', { topic: '坏了' }), null)
    assert.deepEqual([says(), data.chat.messages.length, data.pet.pluginSessions.g], [[], 0, undefined], 'only in the log; the next one starts afresh')
    // ten an hour
    FakeRun.nextResult = { ok: true, final: '嗯，有意思。', sessionId: 'claude:p2' }
    later(3600000)
    n = runs.length
    const hour = []
    for (let i = 0; i < 11; i++) {
      quiet()
      later(130000)
      hour.push(await B.comment('g', { topic: 't' + i }))
    }
    assert.deepEqual([hour.filter(Boolean).length, hour[10], runs.length - n], [10, null, 10])

    // Chat: she knows what they are doing together, and what she can be told to do. Only the user's own words do it.
    quiet()
    B.context('g', '尖塔 2，第 3 层。' + '长'.repeat(900))
    FakeRun.nextResult = { ok: true, final: '来了。\n```pet\n{"action":"plugin","id":"g","command":"play"}\n```', sessionId: 'claude:c' }
    await main.chatTurn({ text: '你来打一把', typed: true })
    const context1 = runs.at(-1).options.prompt.match(/正在一起：(.*)/)[1]
    assert.ok(context1.includes('第 3 层') && context1.length < 660, 'cut to 600')
    assert.match(runs.at(-1).options.persona, /"id":"g","command":"play"/)
    assert.deepEqual(told, [['g', 'play']])
    await main.chatTurn({ text: '一个按钮' })
    assert.doesNotMatch(runs.at(-1).options.persona, /"action":"plugin"/)
    await main.remark()
    await main.runActions([{ action: 'plugin', id: 'g', command: 'play' }])
    assert.equal(told.length, 1, 'not from a button, a remark or a background job')
    assert.equal(data.chat.messages.at(-1).role, 'note', 'and she owns up to it')
    running = []
    B.context('g', '')
    await main.chatTurn({ text: '还在吗', typed: true })
    assert.doesNotMatch(runs.at(-1).options.prompt, /正在一起/)
    assert.doesNotMatch(runs.at(-1).options.persona, /"action":"plugin"/)

    FakeRun.nextResult = null
    main.hush()
    main.setPlugins(undefined)
    main.setBrain(undefined)
    data.settings = settings
    data.chat = chatNow
    context.skew = 0
  }
  console.log('PASS main Claude backend, manual-image, capability, held-feeling, blackboard, artifacts, per-core chat and desktop-mode integration')
})().catch(error => { console.error(error); process.exitCode=1 })
