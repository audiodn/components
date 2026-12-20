#!/usr/bin/env node
// Generate the public reference (attributes, events, CSS custom properties)
// from source, so README, the website docs, and the MCP never drift from the
// code. Writes reference.json (shipped in the package) and REFERENCE.md.
//
//   node scripts/gen-reference.mjs          write both files
//   node scripts/gen-reference.mjs --check  exit 1 if either is stale
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = join(ROOT, 'src')
const read = (p) => readFileSync(join(ROOT, p), 'utf8')

const COMPONENTS = [
  { tag: 'audiodn-player', file: 'src/player.ts', entry: 'dist/player.js' },
  { tag: 'audiodn-uploader', file: 'src/uploader.ts', entry: 'dist/uploader.js' },
  { tag: 'audiodn-recorder', file: 'src/recorder.ts', entry: 'dist/recorder.js' },
  { tag: 'audiodn-waveform', file: 'src/waveform.ts', entry: 'dist/waveform.js' },
]

/** Text of the comment block (JSDoc or // lines) directly above `index`. */
function leadingComment (text, index) {
  const before = text.slice(0, index).replace(/[ \t]+$/, '')
  const lines = before.split('\n')
  const out = []
  let i = lines.length - 1
  if (lines[i].trim() === '') i--
  if (/\*\/\s*$/.test(lines[i] || '')) {
    const block = []
    for (; i >= 0; i--) {
      block.unshift(lines[i])
      if (/\/\*\*?/.test(lines[i])) break
    }
    return block.join('\n')
      .replace(/^\s*\/\*\*?/, '').replace(/\*\/\s*$/, '')
      .split('\n').map((l) => l.replace(/^\s*\*\s?/, '').trim()).join(' ').replace(/\s+/g, ' ').trim()
  }
  for (; i >= 0 && /^\s*\/\//.test(lines[i]); i--) out.unshift(lines[i].replace(/^\s*\/\/\s?/, '').trim())
  return out.join(' ').trim()
}

function cleanDefault (raw) {
  if (raw === undefined) return null
  const v = raw.trim().replace(/[;,]$/, '')
  if (/^['"`]/.test(v)) return v.slice(1, -1)
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v)
  if (v === 'true' || v === 'false') return v === 'true'
  return v
}

function resolveConstant (text, value) {
  if (typeof value !== 'string' || !/^[A-Z][A-Z0-9_]+$/.test(value)) return value
  const m = text.match(new RegExp(`const ${value}(?::[^=]+)?\\s*=\\s*([^\\n]+)`))
  return m ? cleanDefault(m[1]) : value
}

function attributes (text) {
  const out = []
  const re = /@property\((?:\{([^}]*)\})?\)\s*\n\s*(?:(?:private|protected|public|declare|readonly)\s+)*([A-Za-z_]\w*)(\??)\s*(?::\s*([^=\n]+?))?\s*(?:=\s*([^\n]+))?\n/g
  let m
  while ((m = re.exec(text))) {
    const [, opts = '', prop, , tsType, def] = m
    if (/attribute:\s*false/.test(opts)) continue
    const attr = (opts.match(/attribute:\s*'([^']+)'/) || [])[1]
    const litType = (opts.match(/type:\s*(\w+)/) || [])[1] || 'String'
    if (!attr && (litType === 'Object' || litType === 'Array')) continue
    const comment = leadingComment(text, m.index)
    const deprecated = /@deprecated/i.test(comment)
    const description = comment.replace(/@deprecated\s*/i, deprecated ? 'Deprecated. ' : '').trim()
    let type = (tsType || '').trim()
    if (!type || /^(string|number|boolean)$/.test(type) === false) {
      // keep literal unions ('a' | 'b'); otherwise fall back to the Lit type
      if (!/'[^']*'\s*\|/.test(type)) type = litType.toLowerCase()
    }
    out.push({
      name: attr || prop.toLowerCase(),
      property: prop,
      type: type.replace(/\s+/g, ' '),
      default: resolveConstant(text, cleanDefault(def)),
      deprecated,
      description,
    })
  }
  return out
}

function events (text, tag) {
  const names = new Set()
  for (const m of text.matchAll(/this\.dispatchEvent\(\s*new CustomEvent(?:<[^>]*>)?\(\s*'([a-z][\w-]*)'/g)) names.add(m[1])
  if (tag === 'audiodn-player') {
    const union = text.match(/export type AdnPlayerEventType =([\s\S]*?)\n\n/)
    if (union) for (const m of union[1].matchAll(/'([a-z][\w-]*)'/g)) names.add(m[1])
  }
  return [...names].filter((n) => !n.startsWith('adni-')).sort()
}

function cssVariables () {
  const files = []
  const walk = (dir) => {
    for (const f of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, f.name)
      if (f.isDirectory()) walk(full)
      else if (/\.ts$/.test(f.name) && !/^dev/.test(f.name)) files.push(full)
    }
  }
  walk(SRC)
  const names = new Set()
  for (const f of files) {
    for (const m of readFileSync(f, 'utf8').matchAll(/var\(\s*(--adn-[a-z0-9-]+)/g)) names.add(m[1])
  }
  const legacy = new Set(['--adn-settingsmenur-color-icon'])
  const groups = {}
  for (const name of [...names].sort()) {
    if (legacy.has(name)) continue
    const part = name.replace(/^--adn-/, '').split('-')[0]
    const group = ['coverart', 'playbutton', 'playtime', 'progress', 'settingsmenu', 'tracklist', 'tracktitle', 'volumecontrol', 'waveform', 'notification'].includes(part) ? part : 'global'
    ;(groups[group] ||= []).push(name)
  }
  return groups
}

function build () {
  const pkg = JSON.parse(read('package.json'))
  const components = COMPONENTS.map((c) => {
    const text = read(c.file)
    return { tag: c.tag, entry: c.entry, attributes: attributes(text), events: events(text, c.tag) }
  })
  return { package: pkg.name, version: pkg.version, components, cssVariables: cssVariables() }
}

function cell (v) {
  if (v === null || v === undefined || v === '') return ''
  return String(v).replace(/\|/g, '\\|').replace(/\n/g, ' ')
}

function markdown (ref) {
  const lines = [
    '# Reference',
    '',
    `Generated from source by \`npm run reference\` for ${ref.package} ${ref.version}. Do not edit by hand.`,
    '',
  ]
  for (const c of ref.components) {
    lines.push(`## \`<${c.tag}>\``, '', `Load: \`https://unpkg.com/${ref.package}@${ref.version}/${c.entry}\``, '')
    lines.push('| Attribute | Type | Default | Description |', '| --- | --- | --- | --- |')
    for (const a of c.attributes) {
      lines.push(`| \`${a.name}\`${a.deprecated ? ' (deprecated)' : ''} | ${cell(a.type)} | ${a.default === null || a.default === '' ? '' : `\`${cell(a.default)}\``} | ${cell(a.description.replace(/^Deprecated\. /, ''))} |`)
    }
    lines.push('', `Events: ${c.events.length ? c.events.map((e) => `\`${e}\``).join(', ') : 'none'}`, '')
  }
  lines.push('## CSS custom properties', '', 'Set on the element or any ancestor; they cross the shadow DOM.', '')
  for (const [group, names] of Object.entries(ref.cssVariables)) {
    lines.push(`- **${group}**: ${names.map((n) => `\`${n}\``).join(', ')}`)
  }
  lines.push('')
  return lines.join('\n')
}

const ref = build()
const json = `${JSON.stringify(ref, null, 2)}\n`
const md = markdown(ref)

if (process.argv.includes('--check')) {
  const stale = []
  if (!existsSync(join(ROOT, 'reference.json')) || read('reference.json') !== json) stale.push('reference.json')
  if (!existsSync(join(ROOT, 'REFERENCE.md')) || read('REFERENCE.md') !== md) stale.push('REFERENCE.md')
  if (stale.length) {
    console.error(`Stale: ${stale.join(', ')}. Run npm run reference.`)
    process.exit(1)
  }
  console.log('reference: up to date')
} else {
  writeFileSync(join(ROOT, 'reference.json'), json)
  writeFileSync(join(ROOT, 'REFERENCE.md'), md)
  const attrs = ref.components.reduce((n, c) => n + c.attributes.length, 0)
  const vars = Object.values(ref.cssVariables).reduce((n, v) => n + v.length, 0)
  console.log(`reference: ${ref.components.length} components, ${attrs} attributes, ${vars} CSS variables`)
}
