'use strict'
// 在一个隔离的临时数据目录里启动桌宠（不碰你的真实聊天和记忆），逐条复现测评报告里的问题。
// 用法：node docs/review/repro/smoke.js        修复前大多是 FAIL，修好一条变一条 PASS。
// Linux 无桌面时：xvfb-run -a node docs/review/repro/smoke.js --no-sandbox
const { spawn } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')
const ROOT = path.resolve(__dirname, '..', '..', '..')
const PORT = 9339
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ojousama-smoke-'))
const mock = path.join(__dirname, 'mock-claude.js')
const talk = (n, who) => Array.from({ length: n }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: `${who} ${i}`, ts: Date.now() - 1e6 + i }))
const d = new Date()
fs.writeFileSync(path.join(dir, 'pet-data.json'), JSON.stringify({
  settings: { claudeExe: mock, codexExe: mock, onboarded: true, autonomy: 'quiet', agendaPerDay: 0, stockAuto: false, updateCheck: false, morningBrief: false, summaryTime: '', mischief: 0, wander: false, idleActions: false, clipboardWatch: false, waterMinutes: 0, llmRemarkMinutes: 0, quietStart: '', quietEnd: '' },
  pet: { lastGreetDay: `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`, lastNoteDay: d.toDateString() },
  chat: { sessionId: null, messages: talk(4, '大小姐的聊天') },
  chats: { codex: { sessionId: null, messages: talk(4, '龙娘的聊天') } },
}))

const env = { ...process.env, CLAUDE_PET_DEBUG: '1', CLAUDE_PET_LANG: 'zh' }
delete env.ELECTRON_RUN_AS_NODE
const child = spawn(require(path.join(ROOT, 'node_modules', 'electron')), [`--inspect=${PORT}`, `--user-data-dir=${dir}`, ...process.argv.slice(2), ROOT], { cwd: ROOT, env, stdio: 'ignore' })

let ws
let seq = 0
const waiting = new Map()
async function connect() {
  for (let i = 0; i < 80; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
      ws = new WebSocket(list[0].webSocketDebuggerUrl)
      await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)))
      ws.onmessage = (m) => {
        const msg = JSON.parse(m.data)
        if (waiting.has(msg.id)) waiting.get(msg.id)(msg)
      }
      return
    } catch {
      await sleep(250)
    }
  }
  throw new Error('连不上桌宠的调试端口')
}
/** 在主进程里执行一段 async 函数体。 */
async function main(body) {
  const id = ++seq
  const p = new Promise((r) => waiting.set(id, r))
  ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: `(async()=>{${body}})()`, awaitPromise: true, returnByValue: true } }))
  const { result } = await p
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text)
  return result.result.value
}
const pet = (js) => main(`return __pet.win().webContents.executeJavaScript(${JSON.stringify(js)})`)
const panel = (js) => main(`return __pet.panel().webContents.executeJavaScript(${JSON.stringify(js)})`)
const idle = async () => {
  for (let i = 0; i < 80 && (await main('return !!__pet.state.chatRun || __pet.state.pumping')); i++) await sleep(250)
}

const results = []
async function check(id, title, fn) {
  let r
  try {
    r = await fn()
  } catch (e) {
    r = [false, '脚本出错：' + e.message.split('\n')[0]]
  }
  results.push(r[0])
  console.log(`${r[0] ? 'PASS' : 'FAIL'}  ${id}  ${title}\n      ${r[1]}`)
}

;(async () => {
  await connect()
  for (let i = 0; i < 80 && !(await main('return !!globalThis.__pet && !!__pet.win() && !!__pet.brain()').catch(() => false)); i++) await sleep(250)
  await sleep(7000) // 等开场问候说完
  await main('__pet.idle = 1; __pet.setSettings({ climbWindows: false })')

  await check('B01', '流式回答时气泡一直看得见', async () => {
    await pet(`window.__s=[];window.__iv=setInterval(()=>{const b=document.getElementById('bubble'),c=getComputedStyle(b);__s.push(!b.classList.contains('hidden')&&+c.opacity>0.99)},16);0`)
    await main(`__pet.handleInput('STREAM GAP40')`)
    await sleep(1500)
    const s = await pet('clearInterval(__iv);__s')
    await idle()
    const pct = Math.round((100 * s.filter(Boolean).length) / s.length)
    return [pct >= 80, `回答期间 ${pct}% 的时间气泡完全可见（要求 ≥ 80%）`]
  })

  await main(`__pet.openPanel('chat')`)
  await sleep(1500)
  await check('B02a', '换 AI 内核后，面板显示的是她自己的聊天', async () => {
    await main(`__pet.store.set('chat', { sessionId: null, messages: ${JSON.stringify(talk(4, '大小姐的聊天'))} }); __pet.setSettings({ userName: '' })`)
    await sleep(400)
    await main(`__pet.setSettings({ backend: 'codex' })`)
    await sleep(1200)
    const first = await panel(`(document.querySelector('.msg')||{}).textContent||''`)
    await main(`__pet.setSettings({ backend: 'claude' })`)
    await sleep(600)
    return [first.startsWith('龙娘'), `面板第一条：「${first.slice(0, 10)}」`]
  })
  await check('B02b', '聊天满 300 条后面板还会更新', async () => {
    await main(`__pet.store.set('chat', { sessionId: null, messages: ${JSON.stringify(talk(300, '旧消息'))} }); __pet.setSettings({ userName: '' })`)
    await sleep(500)
    await main(`__pet.handleInput('最新的一条')`)
    await sleep(500)
    await idle()
    await sleep(400)
    const has = await panel(`[...document.querySelectorAll('.msg.user')].some(x=>x.textContent.startsWith('最新的一条'))`)
    return [has, has ? '新消息出现在面板里' : '新消息没有出现在面板里']
  })

  await check('B05', '安静时段 + 关掉主动模式时，她不会自己看屏幕', async () => {
    await main(`const s=__pet.screen();
      globalThis.__fg=s.foreground.bind(s); s.foreground=async()=>({title:'t',process:'demo',cls:'',pid:1,hwnd:1,bounds:{x:0,y:0,width:800,height:600},display:{id:1,bounds:{x:0,y:0,width:1600,height:900}},own:false,shell:false,minimized:false,maximized:false,fullscreen:false,key:'demo|t'});
      globalThis.__look=__pet.controller.autoLook; globalThis.__looks=0; __pet.controller.autoLook=()=>{__looks++};
      __pet.setSettings({ autonomy:'active', proactive:false, quietStart:'00:00', quietEnd:'23:59' });
      const b=__pet.brain(); b.nextErrorScan=Infinity; b.fg=null; b.nextPeriodic=0; __pet.hush&&__pet.hush();`)
    for (let i = 0; i < 6; i++) {
      await main('__pet.state.bubbleUntil=0; __pet.brain().nextPeriodic=0; await __pet.brain().tick()')
      await sleep(300)
    }
    const n = await main(`__pet.controller.autoLook=__look; __pet.setSettings({ autonomy:'quiet', proactive:true, quietStart:'', quietEnd:'' }); return __looks`)
    return [n === 0, `她自己发起了 ${n} 次看屏`]
  })
  await check('B05c', '自主程度「安静」时，偷看恶作剧不会真的截屏', async () => {
    const n = await main(`const s=__pet.screen(); let n=0; const cap=s.capture; s.capture=async()=>{n++;throw new Error('smoke')}; await __pet.controller.peekLook().catch(()=>null); s.capture=cap; return n`)
    return [n === 0, `截屏 ${n} 次`]
  })
  await check('B06', '番茄钟专注期间她不捣蛋', async () => {
    const n = await main(`let n=0; const p=__pet.controller.prank; __pet.controller.prank=()=>{n++}; __pet.setSettings({ mischief:3 }); __pet.startPomodoro(25);
      for(let i=0;i<4;i++){ __pet.state.bubbleUntil=0; __pet.proactive().nextWatch=Infinity; __pet.proactive().nextPrank=0; await __pet.proactive().tick(); await new Promise(r=>setTimeout(r,200)) }
      __pet.stopPomodoro(true); __pet.setSettings({ mischief:0 }); __pet.controller.prank=p; return n`)
    return [n === 0, `专注期间触发了 ${n} 次恶作剧`]
  })
  await check('B07', '输入框里留着半句话时，提醒照样能弹出来', async () => {
    await main(`__pet.state.bubbleUntil=0; __pet.openInput('写到一半')`)
    await sleep(500)
    await pet(`window.dispatchEvent(new Event('blur'));0`)
    await sleep(400)
    const ok = await main('return !__pet.state.inputOpen')
    await pet(`document.getElementById('input-text').value='';window.dispatchEvent(new Event('blur'));0`)
    return [ok, ok ? '失去焦点后输入框收起' : '失去焦点后仍算「正在输入」，提醒被挡住，透明区域也挡点击']
  })
  await check('B10', '她忙的时候发的消息，面板里马上看得到', async () => {
    await main(`__pet.handleInput('HANG 第一条')`)
    await sleep(900)
    await main(`__pet.handleInput('排队的第二条')`)
    await sleep(500)
    const ok = await main(`return __pet.store.get('chat').messages.some(m=>m.text==='排队的第二条')`)
    return [ok, ok ? '排队的消息已在聊天记录里' : '排队的消息在聊天记录里找不到']
  })
  await check('B11', '自己点「停止」不算出错', async () => {
    await main(`__pet.state.chatQueue.length=0; if(__pet.state.chatRun&&__pet.state.chatRun.kill) __pet.state.chatRun.kill()`)
    await sleep(2800)
    const last = await main(`return __pet.store.get('chat').messages.at(-1)`)
    return [last.role !== 'error', `最后一条记录：${last.role}「${last.text.slice(0, 12)}」`]
  })

  console.log(`\n${results.filter(Boolean).length}/${results.length} 通过（B03、B08、B09、B12 及以后的问题见改进方案里的单元测试）`)
})()
  .catch((e) => console.error('没跑完：', e.message))
  .finally(() => {
    try {
      ws && ws.close()
    } catch {}
    child.kill()
    setTimeout(() => {
      fs.rmSync(dir, { recursive: true, force: true })
      process.exit(results.length && results.every(Boolean) ? 0 : 1)
    }, 1500)
  })
