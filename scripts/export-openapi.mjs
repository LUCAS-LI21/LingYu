/**
 * 从运行中的后端导出 OpenAPI 与接口清单。
 *
 * 接口数量的唯一事实来源是 Controller 注解：本脚本拉取 /v3/api-docs 后
 * 将 JSON 归一化为稳定排序的 YAML，并用同一份数据重新生成
 * docs/api/endpoint-inventory.md，避免两份文档各写各的。
 *
 * 用法：
 *   node scripts/export-openapi.mjs
 *   node scripts/export-openapi.mjs --url http://127.0.0.1:18080
 *   OPENAPI_URL=http://127.0.0.1:18080 node scripts/export-openapi.mjs
 *
 * 退出码：0 导出成功且与 Controller 注解数一致；1 拉取失败或数量对不上。
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = process.cwd()
const args = process.argv.slice(2)

function arg(name, fallback) {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}

const API_BASE = arg('url', process.env.OPENAPI_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '')
const SERVER_URL = arg('server', process.env.OPENAPI_SERVER_URL || 'http://127.0.0.1:8080')
const OUT = join(ROOT, arg('out', join('docs', 'api', 'openapi.yaml')))
const INVENTORY = join(ROOT, arg('inventory', join('docs', 'api', 'endpoint-inventory.md')))
const CONTROLLER_DIR = join(ROOT, 'backend', 'src', 'main', 'java', 'com', 'poiintel')

const METHOD_ORDER = ['get', 'post', 'put', 'delete', 'patch', 'head', 'options', 'trace']
const PARAM_IN_ORDER = ['path', 'query', 'header', 'cookie']

/** Controller 里一个 Mapping 注解 = 一个接口 */
const MAPPING_ANNOTATION = /^\s*@(Get|Post|Put|Delete|Patch)Mapping\b\s*(?:\(([^)]*)\))?/
const VISIBILITY_START = /^\s*(?:public|protected)\s+/

async function fetchApiDocs() {
  const url = `${API_BASE}/v3/api-docs`
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}（后端是否已启动？）`)
  const doc = await res.json()
  if (!doc || typeof doc !== 'object' || !doc.paths)
    throw new Error(`${url} 返回内容不是 OpenAPI 文档`)
  return doc
}

/** 解析 Controller 源码：方法、路径、处理函数、所属控制器 */
function parseControllers() {
  const files = readdirSync(CONTROLLER_DIR, { recursive: true })
    .map((f) => String(f))
    .filter((f) => f.endsWith('Controller.java'))
    .sort()

  const endpoints = []
  for (const file of files) {
    const absolute = join(CONTROLLER_DIR, file)
    const text = readFileSync(absolute, 'utf8')
    const baseMatch = text.match(/@RequestMapping\(\s*(?:value\s*=\s*)?"([^"]*)"\s*\)/)
    const basePath = baseMatch ? baseMatch[1] : ''
    const controller = file.split(/[\\/]/).pop()
    const lines = text.split(/\r?\n/)

    for (let i = 0; i < lines.length; i += 1) {
      const hit = lines[i].match(MAPPING_ANNOTATION)
      if (!hit) continue

      const method = hit[1].toUpperCase()
      const literal = hit[2] ? hit[2].match(/^\s*(?:value\s*=\s*)?"([^"]*)"/) : null
      const path = (basePath + (literal ? literal[1] : '')).replace(/\/{2,}/g, '/') || '/'

      let handler = ''
      for (let j = i + 1; j < Math.min(i + 12, lines.length); j += 1) {
        if (!VISIBILITY_START.test(lines[j])) continue
        const name = lines[j].match(/\b(\w+)\s*\(/)
        handler = name ? name[1] : ''
        i = j
        break
      }
      endpoints.push({ method, path, handler, controller })
    }
  }
  return endpoints
}

function sortKeys(value, preferred) {
  const out = {}
  for (const key of preferred) if (key in value) out[key] = value[key]
  for (const key of Object.keys(value).sort()) if (!(key in out)) out[key] = value[key]
  return out
}

const CONTENT_ALIAS = '*/*'

function normalizeContent(content) {
  const out = {}
  for (const type of Object.keys(content).sort()) {
    const key = type === CONTENT_ALIAS ? 'application/json' : type
    out[key] = content[type]
  }
  return out
}

function normalizeSchema(schema) {
  if (!schema || typeof schema !== 'object') return schema
  if (Array.isArray(schema)) return schema.map(normalizeSchema)
  const out = {}
  for (const [key, value] of Object.entries(schema)) {
    if (key === 'properties' && value && typeof value === 'object') {
      // 属性名按字典序输出，避免 Java 字段顺序变化造成 diff 噪声
      const props = {}
      for (const name of Object.keys(value).sort()) props[name] = normalizeSchema(value[name])
      out.properties = props
    } else {
      out[key] = normalizeSchema(value)
    }
  }
  return out
}

function normalizeParameter(param) {
  const out = {}
  for (const key of ['name', 'in', 'description', 'required', 'schema', 'example']) {
    if (param[key] === undefined) continue
    out[key] = key === 'schema' ? normalizeSchema(param[key]) : param[key]
  }
  return out
}

function normalizeRequestBody(body) {
  const out = {}
  if (body.description) out.description = body.description
  if (body.required !== undefined) out.required = body.required
  if (body.content) out.content = normalizeContent(body.content)
  return out
}

function normalizeResponses(responses) {
  const out = {}
  const keys = Object.keys(responses).sort((a, b) => {
    const na = Number(a)
    const nb = Number(b)
    if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb
    return a.localeCompare(b)
  })
  for (const code of keys) {
    const response = responses[code]
    const item = {}
    if (response.description !== undefined) item.description = response.description
    if (response.content) item.content = normalizeContent(response.content)
    out[code] = item
  }
  return out
}

function normalizeOperation(operation) {
  const out = {}
  if (operation.tags) out.tags = [...operation.tags].sort()
  if (operation.summary) out.summary = operation.summary
  if (operation.description) out.description = operation.description
  // operationId 由 springdoc 按扫描顺序生成（如 overview_1），不稳定且对阅读无益，故不导出
  if (operation.parameters) {
    out.parameters = operation.parameters.map(normalizeParameter).sort((a, b) => {
      const ga = PARAM_IN_ORDER.indexOf(a.in)
      const gb = PARAM_IN_ORDER.indexOf(b.in)
      if (ga !== gb) return ga - gb
      return a.name.localeCompare(b.name)
    })
  }
  if (operation.requestBody) out.requestBody = normalizeRequestBody(operation.requestBody)
  out.responses = normalizeResponses(operation.responses || {})
  if (operation.security) {
    out.security = operation.security.map((item) => sortKeys(item, []))
  }
  if (operation.deprecated) out.deprecated = true
  return out
}

function normalizeDocument(doc) {
  const paths = {}
  for (const path of Object.keys(doc.paths).sort()) {
    const pathItem = doc.paths[path]
    const item = {}
    for (const method of METHOD_ORDER) {
      if (pathItem[method]) item[method] = normalizeOperation(pathItem[method])
    }
    paths[path] = item
  }

  const tags = (doc.tags || [])
    .map((tag) => sortKeys(tag, ['name', 'description']))
    .sort((a, b) => a.name.localeCompare(b.name))

  const components = {}
  if (doc.components?.schemas) {
    const schemas = {}
    for (const name of Object.keys(doc.components.schemas).sort()) {
      schemas[name] = normalizeSchema(doc.components.schemas[name])
    }
    components.schemas = schemas
  }
  if (doc.components?.securitySchemes) {
    const schemes = {}
    for (const name of Object.keys(doc.components.securitySchemes).sort()) {
      schemes[name] = sortKeys(doc.components.securitySchemes[name], [])
    }
    components.securitySchemes = schemes
  }

  return {
    openapi: doc.openapi || '3.0.3',
    info: sortKeys(doc.info || {}, ['title', 'version', 'description']),
    // 运行时 host 会随启动端口变化，导出时统一成本地默认地址，保证重复导出零 diff
    servers: [{ url: SERVER_URL, description: '本地后端；线上部署按实际域名替换' }],
    tags,
    paths,
    components,
  }
}

/* ---------- YAML 输出（对齐 Prettier 的格式，保证 format:check 通过） ---------- */

const YAML_KEYWORD = /^(?:true|false|null|yes|no|on|off|y|n|~)$/i
const LEADING_INDICATOR = /^[-?:,[\]{}#&*!|>'"%@`]/
const NUMERIC_LIKE = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/

function isPlainSafe(text) {
  if (text === '' || text.trim() !== text) return false
  if (/[\n\t]/.test(text)) return false
  if (LEADING_INDICATOR.test(text)) return false
  if (/: | #|:$/.test(text)) return false
  if (YAML_KEYWORD.test(text) || NUMERIC_LIKE.test(text)) return false
  return true
}

function quoteDouble(text) {
  let escaped = ''
  for (const char of text) {
    const code = char.codePointAt(0)
    if (char === '\\') escaped += '\\\\'
    else if (char === '"') escaped += '\\"'
    else if (char === '\n') escaped += '\\n'
    else if (char === '\t') escaped += '\\t'
    else if (code < 0x20 || code === 0x7f) escaped += `\\u${code.toString(16).padStart(4, '0')}`
    else escaped += char
  }
  return `"${escaped}"`
}

function hasControlChars(text) {
  for (const char of text) {
    const code = char.codePointAt(0)
    if (code < 0x20 || code === 0x7f) return true
  }
  return false
}

/** Prettier 的 YAML 引号风格：优先单引号，单引号更少时用双引号 */
function quoted(text) {
  const single = (text.match(/'/g) || []).length
  const double = (text.match(/"/g) || []).length
  if (single > double || hasControlChars(text)) return quoteDouble(text)
  return `'${text.replace(/'/g, "''")}'`
}

function yamlScalar(value) {
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return quoteDouble(String(value))
    return String(value)
  }
  const text = String(value)
  return isPlainSafe(text) ? text : quoted(text)
}

function yamlKey(key) {
  return isPlainSafe(key) ? key : quoted(key)
}

function writeBlockScalar(prefix, text, indent, lines) {
  const trailingNewline = text.endsWith('\n')
  const body = trailingNewline ? text.slice(0, -1) : text
  const bodyLines = body.split('\n')
  if (bodyLines.some((line) => line.startsWith(' '))) {
    lines.push(`${prefix}: ${quoted(text)}`)
    return
  }
  lines.push(`${prefix}: ${trailingNewline ? '|' : '|-'}`)
  for (const line of bodyLines) lines.push(line === '' ? '' : `${' '.repeat(indent + 2)}${line}`)
}

function writeKeyValue(key, value, indent, lines) {
  const pad = ' '.repeat(indent)
  const name = yamlKey(key)
  if (Array.isArray(value)) {
    if (value.length === 0) {
      lines.push(`${pad}${name}: []`)
      return
    }
    lines.push(`${pad}${name}:`)
    writeArray(value, indent + 2, lines)
    return
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value)
    if (entries.length === 0) {
      lines.push(`${pad}${name}: {}`)
      return
    }
    lines.push(`${pad}${name}:`)
    for (const [childKey, childValue] of entries) {
      writeKeyValue(childKey, childValue, indent + 2, lines)
    }
    return
  }
  if (typeof value === 'string' && value.includes('\n')) {
    writeBlockScalar(`${pad}${name}`, value, indent, lines)
    return
  }
  lines.push(`${pad}${name}: ${yamlScalar(value)}`)
}

function writeArray(items, indent, lines) {
  const pad = ' '.repeat(indent)
  for (const item of items) {
    if (Array.isArray(item)) {
      const nested = []
      writeArray(item, indent + 2, nested)
      nested.forEach((line, index) =>
        lines.push(index === 0 ? `${pad}- ${line.slice(indent + 2)}` : line),
      )
      continue
    }
    if (item && typeof item === 'object') {
      const entries = Object.entries(item)
      if (entries.length === 0) {
        lines.push(`${pad}- {}`)
        continue
      }
      const head = []
      writeKeyValue(entries[0][0], entries[0][1], indent + 2, head)
      head.forEach((line, index) =>
        lines.push(index === 0 ? `${pad}- ${line.slice(indent + 2)}` : line),
      )
      for (const [key, value] of entries.slice(1)) writeKeyValue(key, value, indent + 2, lines)
      continue
    }
    if (typeof item === 'string' && item.includes('\n')) {
      writeBlockScalar(`${pad}-`, item, indent, lines)
      continue
    }
    lines.push(`${pad}- ${yamlScalar(item)}`)
  }
}

function toYaml(document) {
  const lines = [
    '# 由 node scripts/export-openapi.mjs 生成，请勿手改；改动接口请改 Controller 注解后重新导出。',
  ]
  for (const [key, value] of Object.entries(document)) writeKeyValue(key, value, 0, lines)
  return `${lines.join('\n')}\n`
}

/* ---------- 接口清单（Markdown 表格，按 Prettier 规则补齐列宽） ---------- */

const WIDE_CHAR =
  /[\u1100-\u115f\u2e80-\u303e\u3041-\u33ff\u3400-\u4dbf\u4e00-\u9fff\ua000-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe10-\ufe19\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/

function displayWidth(text) {
  let width = 0
  for (const char of text) width += WIDE_CHAR.test(char) ? 2 : 1
  return width
}

function padCell(text, width) {
  return text + ' '.repeat(Math.max(0, width - displayWidth(text)))
}

function markdownTable(headers, rows) {
  const widths = headers.map((header, index) =>
    Math.max(3, displayWidth(header), ...rows.map((row) => displayWidth(row[index]))),
  )
  const line = (cells) => `| ${cells.map((cell, i) => padCell(cell, widths[i])).join(' | ')} |`
  const separator = `| ${widths.map((w) => '-'.repeat(w)).join(' | ')} |`
  return [line(headers), separator, ...rows.map(line)].join('\n')
}

function buildInventory(endpoints, doc) {
  const operations = new Map()
  for (const [path, item] of Object.entries(doc.paths)) {
    for (const method of METHOD_ORDER) {
      if (item[method]) operations.set(`${method.toUpperCase()} ${path}`, item[method])
    }
  }

  const rows = []
  const missing = []
  for (const endpoint of endpoints) {
    const operation = operations.get(`${endpoint.method} ${endpoint.path}`)
    if (!operation) missing.push(`${endpoint.method} ${endpoint.path}`)
    rows.push({
      method: endpoint.method,
      path: endpoint.path,
      handler: endpoint.handler,
      controller: endpoint.controller,
      auth: operation?.security ? 'Bearer' : '—',
      summary: operation?.summary || '',
      admin: endpoint.path.startsWith('/api/v1/admin'),
    })
  }

  const byPath = (a, b) => {
    // 按码位比较：`{id}` 排在字母之后，读起来更接近路径层级
    if (a.path !== b.path) return a.path < b.path ? -1 : 1
    return a.method < b.method ? -1 : a.method > b.method ? 1 : 0
  }
  const format = (list) =>
    markdownTable(
      ['方法', '路径', '处理函数', '控制器', '鉴权', '说明'],
      list
        .sort(byPath)
        .map((row) => [
          row.method,
          `\`${row.path}\``,
          row.handler,
          row.controller,
          row.auth,
          row.summary.replace(/\|/g, '\\|'),
        ]),
    )

  const publicRows = rows.filter((row) => !row.admin)
  const adminRows = rows.filter((row) => row.admin)

  const content = [
    '# 接口清单',
    '',
    '> 自动生成，勿手改。来源：Controller 注解 → `/v3/api-docs` → `node scripts/export-openapi.mjs`。',
    '',
    `共 ${rows.length} 个接口：公开 ${publicRows.length} 个（无需鉴权），后台 ${adminRows.length} 个（需 \`Authorization: Bearer <token>\`）。`,
    '',
    '## 公开接口',
    '',
    format(publicRows),
    '',
    '## 后台接口（需登录）',
    '',
    format(adminRows),
    '',
  ].join('\n')

  return { content, total: rows.length, missing }
}

async function main() {
  const raw = await fetchApiDocs()
  const doc = normalizeDocument(raw)
  const endpoints = parseControllers()

  const operationCount = Object.values(doc.paths).reduce(
    (sum, item) => sum + METHOD_ORDER.filter((method) => item[method]).length,
    0,
  )

  if (endpoints.length !== operationCount) {
    throw new Error(
      `Controller 注解 ${endpoints.length} 个，但 /v3/api-docs 只有 ${operationCount} 个 operations`,
    )
  }

  writeFileSync(OUT, toYaml(doc), 'utf8')
  const inventory = buildInventory(endpoints, doc)
  writeFileSync(INVENTORY, inventory.content, 'utf8')

  if (inventory.missing.length) {
    throw new Error(`以下接口未出现在 OpenAPI 中：${inventory.missing.join('、')}`)
  }

  const publicCount = endpoints.filter((e) => !e.path.startsWith('/api/v1/admin')).length
  console.log(`源：${API_BASE}/v3/api-docs`)
  console.log(`operations=${operationCount}，Controller 注解=${endpoints.length}`)
  console.log(`公开 ${publicCount} 个 / 后台 ${endpoints.length - publicCount} 个`)
  console.log(`已写入 ${relative(ROOT, OUT)}、${relative(ROOT, INVENTORY)}`)
}

main().catch((error) => {
  console.error(`导出失败：${error.message}`)
  process.exitCode = 1
})
