'use strict'
// Installed by install.ps1 as runtime\resources\app\index.js. Without an app of its own, Electron opens its
// welcome page when ClaudeOjousama.exe is started without a path (Start menu, login item, double-click).
// This starts the installed app (..\..\..\app), or the app folder given as an argument (tools/dev-run.ps1).
const { app } = require('electron')
const fs = require('fs')
const path = require('path')

const isApp = (dir) => path.isAbsolute(dir) && fs.existsSync(path.join(dir, 'package.json'))
const root = process.argv.slice(1).filter(isApp).pop() || path.resolve(__dirname, '..', '..', '..', 'app')
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
app.setName(pkg.name) // also decides the user data folder
app.setVersion(pkg.version)
app.setAppPath(root)
require(path.join(root, pkg.main))
