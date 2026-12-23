'use strict'
// Updates for apps built from a git checkout (npm run install-app): check the checkout's GitHub remote for new
// commits, then pull, reinstall dependencies when they changed, and rebuild and install with the same command.
// Release downloads have no checkout on this computer and keep using updater.js (GitHub Releases).

const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawn } = require('child_process')
const { T } = require('./i18n')

const INFO_FILE = 'build-info.json' // written by tools/build-app.js into the packaged app

/** Folders where git, node and npm usually live; an app opened from the Dock or Finder gets a bare PATH. */
function searchPath(info, env = process.env, home = os.homedir()) {
  const dirs = [
    info.node && path.dirname(info.node),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    '/usr/bin',
    '/bin',
    path.join(home, '.volta', 'bin'),
    path.join(home, '.local', 'bin'),
    path.join(home, '.npm-global', 'bin'),
    ...(env.PATH || '').split(path.delimiter),
  ]
  return [...new Set(dirs.filter(Boolean))].join(path.delimiter)
}

/** Run a command and collect its output; rejects with the last lines of output when it fails. */
function runCommand(exe, args, { cwd, env, log, timeout = 20 * 60e3, spawnImpl = spawn } = {}) {
  return new Promise((resolve, reject) => {
    let out = ''
    let child
    try {
      child = spawnImpl(exe, args, { cwd, env, windowsHide: true })
    } catch (e) {
      return reject(e)
    }
    const timer = setTimeout(() => child.kill(), timeout)
    const take = (d) => {
      const s = String(d)
      out += s
      if (log) log(s)
    }
    if (child.stdout) child.stdout.on('data', take)
    if (child.stderr) child.stderr.on('data', take)
    child.on('error', (e) => {
      clearTimeout(timer)
      reject(e)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0) return resolve(out.trim())
      const tail = out.trim().split(/\r?\n/).filter(Boolean).slice(-3).join(' / ')
      reject(new Error(`${path.basename(exe)} ${args[0] || ''} → ${code}${tail ? ': ' + tail : ''}`))
    })
  })
}

/** Start a program that outlives this one; resolves once it runs. Its output goes to the log file. */
function spawnDetached(exe, args, { cwd, env, logFile } = {}) {
  return new Promise((resolve, reject) => {
    let out = 'ignore'
    try {
      if (logFile) out = fs.openSync(logFile, 'a')
    } catch {}
    const close = () => typeof out === 'number' && fs.closeSync(out)
    const child = spawn(exe, args, { cwd, env, detached: true, stdio: ['ignore', out, out], windowsHide: true })
    child.once('error', (e) => (close(), reject(e)))
    child.once('spawn', () => {
      close()
      child.unref()
      resolve()
    })
  })
}

class SourceUpdater {
  /**
   * @param {{ info: object, run?: Function, now?: () => number, logFile?: string, exists?: Function, platform?: string, spawnDetached?: Function }} opts
   * info: { source, commit, branch, upstream, node, npm } from build-info.json.
   */
  constructor({ info, run, now, logFile, exists, platform = process.platform, spawnDetached: start = spawnDetached } = {}) {
    this.info = info
    this.platform = platform
    this.spawnDetached = start
    this.source = info.source
    this.built = info.commit
    this.current = String(info.commit || '').slice(0, 7)
    this.now = now || Date.now
    this.logFile = logFile || ''
    this.exists = exists || fs.existsSync
    this.env = { ...process.env, PATH: searchPath(info), GIT_TERMINAL_PROMPT: '0' }
    delete this.env.ELECTRON_RUN_AS_NODE
    this.run = run || ((exe, args, o) => runCommand(exe, args, { cwd: this.source, env: this.env, log: (s) => this.log(s), ...o }))
    this.latest = null // { version, commit, count, notes, remote }
    this.checkedAt = 0
    this.error = ''
    this.busy = false
    this.updating = false
  }

  /** This app was built from a checkout that is still here: updates come from git. */
  static load(appPath, opts = {}) {
    const exists = opts.exists || fs.existsSync
    try {
      const file = path.join(appPath, INFO_FILE)
      if (!exists(file)) return null
      const info = JSON.parse((opts.read || fs.readFileSync)(file, 'utf8'))
      if (!info.source || !info.commit || !exists(path.join(info.source, '.git')) || !exists(path.join(info.source, 'package.json'))) return null
      return new SourceUpdater({ ...opts, info })
    } catch {
      return null
    }
  }

  log(text) {
    if (!this.logFile) return
    try {
      fs.appendFileSync(this.logFile, text)
    } catch {}
  }

  git(...args) {
    return this.run('git', args)
  }

  /** The remote branch this checkout follows, e.g. origin/main. */
  async upstream() {
    try {
      return await this.git('rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}')
    } catch {
      const branch = this.info.branch || (await this.git('rev-parse', '--abbrev-ref', 'HEAD'))
      return `origin/${branch}`
    }
  }

  /** Fetch the remote; resolves to the update when it has commits this app wasn't built from, else null. */
  async check() {
    if (this.busy || this.updating) return null
    this.busy = true
    try {
      const up = await this.upstream()
      const [remote, ...rest] = up.split('/')
      await this.git('fetch', '--quiet', remote, rest.join('/'))
      const head = await this.git('rev-parse', up)
      const count = Number(await this.git('rev-list', '--count', `${this.built}..${up}`)) || 0
      const subjects = count ? (await this.git('log', '--format=%s', '-n', '4', `${this.built}..${up}`)).split('\n').filter(Boolean) : []
      let url = ''
      try {
        url = (await this.git('remote', 'get-url', remote)).replace(/\.git$/, '').replace(/^git@github\.com:/, 'https://github.com/')
      } catch {}
      this.checkedAt = this.now()
      this.error = ''
      this.latest = { version: head.slice(0, 7), commit: head, count, upstream: up, url, notes: subjects.join(T('；', '; ')).slice(0, 160) }
      return count > 0 ? this.latest : null
    } catch (e) {
      this.checkedAt = this.now()
      this.error = e.message
      return null
    } finally {
      this.busy = false
    }
  }

  get available() {
    return this.latest && this.latest.count > 0 ? this.latest : null
  }

  /** Commit hashes aren't ordered: a skipped update is skipped until a different commit comes along. */
  static shouldNotify(info, state, now = Date.now()) {
    if (!info) return false
    if (state.skipVersion && state.skipVersion === info.version) return false
    if (now < (state.laterUntil || 0)) return false
    return true
  }

  /** The node to run npm and the install script with: the one that built this app, else whatever is on PATH. */
  node() {
    return this.info.node && this.exists(this.info.node) ? this.info.node : 'node'
  }

  npm() {
    let cli = this.info.npm && /\.c?js$/.test(this.info.npm) && this.exists(this.info.npm) ? this.info.npm : ''
    // Node won't start npm.cmd without a shell (EINVAL); npm's own script lies beside node.exe.
    if (!cli && this.platform === 'win32') {
      const dirs = [this.info.node && path.dirname(this.info.node), ...this.env.PATH.split(path.delimiter)].filter(Boolean)
      cli = dirs.map((d) => path.join(d, 'node_modules', 'npm', 'bin', 'npm-cli.js')).find((f) => this.exists(f)) || ''
    }
    return cli ? [this.node(), [cli]] : [this.platform === 'win32' ? 'npm.cmd' : 'npm', []]
  }

  /**
   * Pull the new commits and rebuild: git pull --ff-only, npm install (when package.json or the lockfile
   * changed), npm run install-app without launching (the caller restarts into the new app). On Windows the
   * installer first stops the running app, so it is started on its own: { handoff: true } means the caller
   * quits right away and the installer opens the new version.
   * step(name) reports progress: 'pull' | 'deps' | 'build'.
   */
  async apply(step = () => {}) {
    if (this.updating) throw new Error(T('已经在更新了', 'Already updating'))
    this.updating = true
    try {
      this.log(`\n==== ${new Date(this.now()).toISOString()} update in ${this.source}\n`)
      const up = await this.upstream()
      const [remote, ...rest] = up.split('/')
      step('pull')
      const before = await this.git('rev-parse', 'HEAD')
      await this.git('pull', '--ff-only', remote, rest.join('/'))
      const after = await this.git('rev-parse', 'HEAD')
      const changed = before === after ? [] : (await this.git('diff', '--name-only', before, after)).split('\n')
      const depsChanged = changed.some((f) => f === 'package.json' || f === 'package-lock.json') || !this.exists(path.join(this.source, 'node_modules'))
      const [npmExe, npmArgs] = this.npm()
      if (depsChanged) {
        step('deps')
        await this.run(npmExe, [...npmArgs, 'install'])
      }
      step('build')
      const result = { from: before.slice(0, 7), to: after.slice(0, 7), depsChanged }
      if (this.platform === 'win32') {
        await this.spawnDetached('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(this.source, 'install.ps1'), '-Launch'], { cwd: this.source, env: this.env, logFile: this.logFile })
        return { ...result, handoff: true }
      }
      await this.run(npmExe, [...npmArgs, 'run', 'install-app', '--', '--no-launch'])
      return result
    } finally {
      this.updating = false
    }
  }
}

module.exports = { SourceUpdater, runCommand, spawnDetached, searchPath, INFO_FILE }
