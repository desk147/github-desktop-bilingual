#!/usr/bin/env node
/*
 * Build a bilingual (English / Chinese) copy of GitHub Desktop 3.5.12's
 * main.js and renderer.js without modifying the installed application.
 *
 * The translation rules are derived from the Apache-2.0 licensed
 * cngege/GitHubDesktop2Chinese localization.json. This script is independent
 * and does not run any third-party executable.
 */
'use strict'

const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const TARGET_VERSION = '3.5.12'
const cjk = /[\u3400-\u9fff]/
const latin = /[A-Za-z]/
const regexMeta = /[\\.^$|?*+()[\]{}]/

const manualRules = [
  [p => p.includes('Fetch the latest changes from'), '`Fetch the latest changes from $${$1} / 从远程仓库($${$1})获取最新的变化`'],
  [p => p.startsWith('`Fetch ') && !p.includes('the latest'), '`Fetch $${$1} / 获取远程仓库($${$1})的更新`'],
  [p => p.startsWith('`Fetching '), '`Fetching $${$1.name} / 获取$${$1.name.replace(/origin/,"原始").replace(/upstream/,"上游")}仓库的更改`'],
  [p => p.startsWith('`Pull ') && p.includes('with rebase'), '`Pull $${$1} with rebase / 从远程仓库($${$1})拉取并合并`:`Pull $${$2} / 从远程仓库($${$2})拉取`'],
  [p => p.startsWith('`Pulling '), '`Pulling $${$1.name} / 从远程仓库($${$1.name})拉取中...`'],
  [p => p.startsWith('`Pull '), '`Pull $${$1} / 从远程仓库($${$1})拉取`'],
  [p => p.startsWith('`Force push '), '`Force push $${$1} / 强制推送到远程仓库($${$1})`'],
  [p => p.startsWith('`Push '), '`Push $${$1} / 推送修改到远程仓库($${$1})`'],
  [p => p.startsWith('`Create '), '`Create $${$1} / 创建 $${$1}`'],
  [p => p.startsWith('`Delete '), '`Delete $${$1} / 删除 $${$1}`'],
]

function parseArgs(argv) {
  const result = { force: false, help: false }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--app') result.app = argv[++i]
    else if (arg === '--out') result.out = argv[++i]
    else if (arg === '--mapping') result.mapping = argv[++i]
    else if (arg === '--force') result.force = true
    else if (arg === '--help' || arg === '-h') result.help = true
    else throw new Error(`unknown argument: ${arg}`)
  }
  return result
}

function locatesApp() {
  const candidates = []
  if (process.env.GITHUB_DESKTOP_APP) candidates.push(process.env.GITHUB_DESKTOP_APP)
  if (process.env.LOCALAPPDATA) {
    candidates.push(path.join(process.env.LOCALAPPDATA, 'GitHubDesktop', `app-${TARGET_VERSION}`, 'resources', 'app'))
  }
  if (process.env.ProgramData) {
    try {
      for (const entry of fs.readdirSync(process.env.ProgramData)) {
        candidates.push(path.join(process.env.ProgramData, entry, 'GitHubDesktop', `app-${TARGET_VERSION}`, 'resources', 'app'))
      }
    } catch (error) {
      // ignore inaccessible ProgramData children
    }
  }
  return candidates.find(dir => fs.existsSync(path.join(dir, 'main.js')) && fs.existsSync(path.join(dir, 'renderer.js')))
}

function splitLiterals(s) {
  const segments = []
  const literals = []
  let segStart = 0
  let i = 0
  while (i < s.length) {
    const q = s[i]
    if (q === '"' || q === "'" || q === '`') {
      let j = i + 1
      let closed = false
      let interpolation = false
      while (j < s.length) {
        if (s[j] === '\\') { j += 2; continue }
        if (q === '`' && s[j] === '$' && s[j + 1] === '{') interpolation = true
        if (s[j] === q) { closed = true; break }
        j++
      }
      if (closed) {
        segments.push(s.slice(segStart, i))
        literals.push({ quote: q, content: s.slice(i + 1, j), interpolation })
        i = j + 1
        segStart = i
        continue
      }
    }
    i++
  }
  segments.push(s.slice(segStart))
  return { segments, literals }
}

function escapeContent(content, quote) {
  let out = content.replace(/\\/g, '\\\\')
  if (quote === '"') out = out.replace(/"/g, '\\"')
  else if (quote === "'") out = out.replace(/'/g, "\\'")
  else if (quote === '`') out = out.replace(/`/g, '\\`').replace(/\$\{/g, '\\${')
  return out
}

function bilingualReplacement(pattern, replacement) {
  const p = splitLiterals(pattern)
  const r = splitLiterals(replacement)
  if (p.literals.some(l => l.interpolation) || r.literals.some(l => l.interpolation)) return null

  if (p.literals.length === 0 && r.literals.length === 0) {
    if (!pattern || !replacement || pattern.includes('\\') || regexMeta.test(pattern.replace(/&/g, ''))) return null
    if (/["'`]/.test(replacement) || replacement.includes('$')) return null
    if (!cjk.test(replacement) || !latin.test(pattern)) return null
    return pattern + ' / ' + replacement
  }

  if (p.literals.length !== r.literals.length) return null
  if (p.segments.length !== r.segments.length) return null
  for (let i = 0; i < p.segments.length; i++) {
    if (p.segments[i] !== r.segments[i]) return null
  }

  let changed = false
  let out = r.segments[0]
  for (let i = 0; i < r.literals.length; i++) {
    const pl = p.literals[i]
    const rl = r.literals[i]
    if (pl.quote !== rl.quote) return null
    let content = rl.content
    if (pl.content !== rl.content) {
      if (pl.content.includes('\\') || regexMeta.test(pl.content)) return null
      if (rl.content.includes('$') || rl.content.includes('#{') || !cjk.test(rl.content) || !latin.test(pl.content)) return null
      content = pl.content + ' / ' + rl.content
      changed = true
    }
    out += rl.quote + escapeContent(content, rl.quote) + rl.quote + r.segments[i + 1]
  }
  return changed ? out : null
}

function build() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    console.log('Usage: node scripts/build-bilingual.js [--app <resources/app>] [--mapping <json>] [--out <dir>] [--force]')
    return
  }

  const repoRoot = path.resolve(__dirname, '..')
  const appDir = path.resolve(args.app || locatesApp() || '')
  const mappingPath = path.resolve(args.mapping || path.join(repoRoot, 'data', 'localization.json'))
  const outDir = path.resolve(args.out || path.join(repoRoot, 'build'))
  if (!args.app && !locatesApp()) throw new Error('GitHub Desktop 3.5.12 resources/app was not found. Pass --app "<path>\\resources\\app".')
  if (!/3\.5\.12/.test(appDir) && !args.force) {
    throw new Error(`This tool targets GitHub Desktop ${TARGET_VERSION}. For another path/version pass --force after reviewing compatibility.`)
  }
  const mapping = JSON.parse(fs.readFileSync(mappingPath, 'utf8'))
  const files = { main: 'main.js', renderer: 'renderer.js' }
  const sources = {}
  for (const [section, filename] of Object.entries(files)) {
    const file = path.join(appDir, filename)
    if (!fs.existsSync(file)) throw new Error(`source file not found: ${file}`)
    sources[section] = fs.readFileSync(file, 'utf8')
  }
  if (sources.renderer.includes('Current repository / 当前仓库') || sources.renderer.includes('Publish repository / 发布仓库')) {
    throw new Error('The source already looks like a bilingual build. Restore the original files before building.')
  }

  const result = { appDir, mappingPath, targetVersion: TARGET_VERSION, files: {}, generatedAt: new Date().toISOString() }
  const out = {}
  for (const [section, filename] of Object.entries(files)) {
    let text = sources[section]
    let appliedRules = 0
    let bilingualRules = 0
    let manualMatches = 0
    for (const rule of mapping[section]) {
      if (!Array.isArray(rule) || rule.length < 2) continue
      const [pattern, replacement, keyword, platform] = rule
      if (typeof pattern !== 'string' || typeof replacement !== 'string' || !pattern) continue
      if (platform && !String(platform).includes('windows')) continue
      if (keyword) continue
      let re
      try { re = new RegExp(pattern, 'g') } catch { continue }
      let bi = bilingualReplacement(pattern, replacement)
      const manual = manualRules.find(([test]) => test(pattern))
      if (manual) { bi = manual[1]; manualMatches++ }
      if (bi) bilingualRules++
      const next = text.replace(re, bi || replacement)
      if (next !== text) appliedRules++
      text = next
    }
    try {
      new vm.Script(text, { filename })
    } catch (error) {
      throw new Error(`syntax validation failed for ${filename}: ${error.message}`)
    }
    out[section] = text
    result.files[filename] = {
      bytes: Buffer.byteLength(text),
      appliedRules,
      bilingualRules,
      manualMatches,
      syntax: 'ok',
    }
  }
  fs.mkdirSync(outDir, { recursive: true })
  for (const [section, filename] of Object.entries(files)) {
    fs.writeFileSync(path.join(outDir, filename), out[section], 'utf8')
  }
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(result, null, 2) + '\n', 'utf8')
  console.log(JSON.stringify(result, null, 2))
}

try {
  build()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
