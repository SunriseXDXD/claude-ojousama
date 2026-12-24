'use strict'
// Source-install updates with real git: a remote with new commits, a checkout the app was built from,
// and a stand-in npm that records what it was asked to run.
const assert = require('assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')
const { SourceUpdater, spawnDetached, INFO_FILE } = require('../src/main/source-update')
const { writeBuildInfo } = require('../tools/build-app')

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ojousama-source-update-'))
const git = (cwd, ...args) => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } })
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`)
  return r.stdout.trim()
}
const commit = (cwd, file, text, msg) => {
  fs.writeFileSync(path.join(cwd, file), text)
  git(cwd, 'add', '-A')
  git(cwd, 'commit', '-qm', msg)
}

;(async () => {
  try {
    // "GitHub": a bare repo; "source": the checkout the app is built from; "other": someone pushing new commits.
    const remote = path.join(tmp, 'remote.git')
    git(tmp, 'init', '-q', '--bare', '-b', 'main', remote)
    const source = path.join(tmp, 'source')
    git(tmp, 'clone', '-q', remote, source)
    git(source, 'checkout', '-q', '-b', 'main')
    commit(source, 'package.json', '{"name":"claude-ojousama","version":"1.0.0"}\n', 'first')
    git(source, 'push', '-q', '-u', 'origin', 'main')
    fs.mkdirSync(path.join(source, 'node_modules'))

    // build-app.js records the checkout; the app reads it back.
    const npmLog = path.join(tmp, 'npm.log')
    const fakeNpm = path.join(tmp, 'npm-cli.js')
    fs.writeFileSync(fakeNpm, `require('fs').appendFileSync(${JSON.stringify(npmLog)}, process.argv.slice(2).join(' ') + '\\n')\n`)
    const info = writeBuildInfo(source, { env: { npm_execpath: fakeNpm }, execPath: process.execPath })
    assert.equal(info.source, source)
    assert.equal(info.commit, git(source, 'rev-parse', 'HEAD'))
    assert.equal(info.upstream, 'origin/main')
    const appDir = path.join(tmp, 'app')
    fs.mkdirSync(appDir)
    fs.copyFileSync(path.join(source, INFO_FILE), path.join(appDir, INFO_FILE))
    fs.rmSync(path.join(source, INFO_FILE))

    assert.equal(SourceUpdater.load(path.join(tmp, 'nowhere')), null, 'no build-info: a release download')
    const logFile = path.join(tmp, 'update.log')
    const u = SourceUpdater.load(appDir, { logFile, platform: 'linux' })
    assert.ok(u, 'built from a checkout that is still here')
    assert.equal(u.current, info.commit.slice(0, 7))
    assert.equal(await u.check(), null, 'nothing new yet')
    assert.equal(u.error, '')
    assert.ok(u.checkedAt > 0)

    // Two commits land on GitHub.
    const other = path.join(tmp, 'other')
    git(tmp, 'clone', '-q', remote, other)
    commit(other, 'a.txt', 'a', 'Fix the chat history')
    commit(other, 'b.txt', 'b', 'Steady the sprites')
    git(other, 'push', '-q', 'origin', 'main')
    const head = git(other, 'rev-parse', 'HEAD')
    const found = await u.check()
    assert.ok(found, 'new commits found')
    assert.equal(found.count, 2)
    assert.equal(found.version, head.slice(0, 7))
    assert.match(found.notes, /Steady the sprites/)
    assert.equal(git(source, 'rev-parse', 'HEAD'), info.commit, 'checking only fetches; the checkout is untouched')
    assert.equal(u.available, found)

    // Skipping is per commit: the next one is offered again.
    assert.equal(SourceUpdater.shouldNotify(found, { skipVersion: found.version }), false)
    assert.equal(SourceUpdater.shouldNotify({ version: 'abcdef0' }, { skipVersion: found.version }), true)
    assert.equal(SourceUpdater.shouldNotify(found, { laterUntil: Date.now() + 1000 }), false)

    // Update: pull, no npm install (dependencies unchanged), then the install command without launching.
    const steps = []
    const r = await u.apply((s) => steps.push(s))
    assert.equal(git(source, 'rev-parse', 'HEAD'), head, 'pulled')
    assert.deepEqual(steps, ['pull', 'build'])
    assert.equal(r.depsChanged, false)
    assert.deepEqual(fs.readFileSync(npmLog, 'utf8').trim().split('\n'), ['run install-app -- --no-launch'])
    assert.match(fs.readFileSync(logFile, 'utf8'), /update in/)

    // The dependencies change: npm install runs first.
    commit(other, 'package.json', '{"name":"claude-ojousama","version":"1.0.1"}\n', 'Bump')
    git(other, 'push', '-q', 'origin', 'main')
    fs.writeFileSync(npmLog, '')
    steps.length = 0
    assert.equal((await u.apply((s) => steps.push(s))).depsChanged, true)
    assert.deepEqual(steps, ['pull', 'deps', 'build'])
    assert.deepEqual(fs.readFileSync(npmLog, 'utf8').trim().split('\n'), ['install', 'run install-app -- --no-launch'])

    // Windows: the installer stops the running app, so it runs on its own and opens the new one itself.
    {
      commit(other, 'w.txt', 'w', 'For Windows')
      git(other, 'push', '-q', 'origin', 'main')
      fs.writeFileSync(npmLog, '')
      const started = []
      const w = SourceUpdater.load(appDir, { logFile, platform: 'win32', spawnDetached: async (exe, args, opts) => started.push({ exe, args, opts }) })
      steps.length = 0
      const r = await w.apply((s) => steps.push(s))
      assert.equal(r.handoff, true)
      assert.equal(r.to, git(other, 'rev-parse', '--short=7', 'HEAD'))
      assert.deepEqual(steps, ['pull', 'build'])
      assert.equal(fs.readFileSync(npmLog, 'utf8'), '', 'npm run install-app would be killed together with the app')
      assert.equal(started.length, 1)
      assert.match(started[0].exe, /powershell/i)
      assert.ok(started[0].args.includes(path.join(source, 'install.ps1')) && started[0].args.includes('-Launch'))
      assert.equal(started[0].opts.cwd, source)
      assert.equal(w.updating, false)
      // The installer that can't be started is a failed update, and the app stays open.
      const broken = SourceUpdater.load(appDir, { logFile, platform: 'win32', spawnDetached: async () => { throw new Error('no powershell') } })
      await assert.rejects(broken.apply(), /no powershell/)
      // install.ps1 run by hand records no npm: npm's own script beside node is used (node refuses to start npm.cmd).
      const nodeDir = path.join(tmp, 'nodejs')
      const cli = path.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js')
      fs.mkdirSync(path.dirname(cli), { recursive: true })
      fs.writeFileSync(cli, '')
      fs.writeFileSync(path.join(nodeDir, 'node.exe'), '')
      const node = path.join(nodeDir, 'node.exe')
      assert.deepEqual(new SourceUpdater({ info: { ...info, npm: '', node }, platform: 'win32' }).npm(), [node, [cli]])
      // The real thing: starts, writes to the update log, doesn't tie itself to this process.
      await spawnDetached(process.execPath, ['-e', 'console.log("installer says hi")'], { cwd: tmp, env: process.env, logFile })
      for (let i = 0; i < 50 && !/installer says hi/.test(fs.readFileSync(logFile, 'utf8')); i++) await new Promise((r) => setTimeout(r, 100))
      assert.match(fs.readFileSync(logFile, 'utf8'), /installer says hi/)
      await assert.rejects(spawnDetached(path.join(tmp, 'missing.exe'), [], { cwd: tmp, env: process.env }), /ENOENT/)
    }

    // Local commits that GitHub doesn't have: no fast-forward, nothing is built.
    commit(source, 'local.txt', 'mine', 'Local work')
    commit(other, 'c.txt', 'c', 'Remote work')
    git(other, 'push', '-q', 'origin', 'main')
    fs.writeFileSync(npmLog, '')
    await assert.rejects(u.apply(), /git pull/)
    assert.equal(fs.readFileSync(npmLog, 'utf8'), '', 'a failed pull builds nothing')

    // Offline: the check reports the error instead of throwing.
    git(source, 'remote', 'set-url', 'origin', path.join(tmp, 'missing.git'))
    assert.equal(await u.check(), null)
    assert.match(u.error, /git fetch/)

    console.log('PASS source updates: build info, git fetch/compare, skip per commit, pull + npm install when needed + install-app, failures')
  } catch (e) {
    console.error(e)
    process.exitCode = 1
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})()
