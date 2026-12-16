/**
 * 接口数量一致性门禁：三个来源必须都是 51。
 *
 *   1. Controller 上的 Mapping 注解数（代码事实）
 *   2. docs/api/openapi.yaml 的 operations 数（运行时文档）
 *   3. docs/api/endpoint-inventory.md 的接口行数（人读清单）
 *
 * 用法：node scripts/check-api-count.mjs
 * 退出码：0 三者一致且等于 51；1 任一不符。
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.cwd()
const EXPECTED = 51
const JAVA_DIR = join(ROOT, 'backend', 'src', 'main', 'java', 'com', 'poiintel')
const OPENAPI = join(ROOT, 'docs', 'api', 'openapi.yaml')
const INVENTORY = join(ROOT, 'docs', 'api', 'endpoint-inventory.md')
const HTTP_METHODS = ['get', 'post', 'put', 'delete', 'patch', 'head', 'options', 'trace']

/** 统计 Controller 源码里的 Mapping 注解数量 */
function countControllerEndpoints() {
  const files = readdirSync(JAVA_DIR, { recursive: true })
    .map((file) => String(file))
    .filter((file) => file.endsWith('Controller.java'))

  const perFile = {}
  for (const file of files) {
    const text = readFileSync(join(JAVA_DIR, file), 'utf8')
    const matches = text.match(/^\s*@(?:Get|Post|Put|Delete|Patch)Mapping\b/gm) || []
    perFile[file.split(/[\\/]/).pop()] = matches.length
  }
  const total = Object.values(perFile).reduce((sum, n) => sum + n, 0)
  return { total, perFile, controllers: files.length }
}

function unquote(text) {
  const trimmed = text.trim()
  if (/^'.*'$/.test(trimmed)) return trimmed.slice(1, -1).replace(/''/g, "'")
  if (/^".*"$/.test(trimmed)) return trimmed.slice(1, -1)
  return trimmed
}

/** 解析 openapi.yaml 的 paths 段，统计 operation 数量 */
function parseOpenApiOperations() {
  const lines = readFileSync(OPENAPI, 'utf8').split(/\r?\n/)
  const operations = []
  let inPaths = false
  let pathIndent = null
  let currentPath = ''

  for (const line of lines) {
    if (/^paths:\s*$/.test(line)) {
      inPaths = true
      pathIndent = null
      continue
    }
    if (!inPaths) continue

    // 回到顶层的下一个根键，paths 段结束
    if (/^\S/.test(line) && line.trim() !== '' && !line.startsWith('#')) {
      inPaths = false
      continue
    }

    const keyLine = line.match(/^(\s+)(\S.*?):\s*$/)
    if (keyLine && !keyLine[2].startsWith('-')) {
      const indent = keyLine[1].length
      if (pathIndent === null) pathIndent = indent
      if (indent === pathIndent) {
        currentPath = unquote(keyLine[2])
        continue
      }
      if (pathIndent !== null && indent === pathIndent + 2 && HTTP_METHODS.includes(keyLine[2])) {
        operations.push(`${keyLine[2].toUpperCase()} ${currentPath}`)
        continue
      }
    }
  }

  return { total: operations.length, operations }
}

/** 解析接口清单表格，返回接口行与表头声明 */
function parseInventory() {
  const text = readFileSync(INVENTORY, 'utf8')
  const rows = []
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\|\s*(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)\s*\|\s*(.*?)\s*\|/)
    if (!match) continue
    rows.push(`${match[1]} ${match[2].replace(/`/g, '').trim()}`)
  }

  const declared = text.match(/共\s*(\d+)\s*个接口：公开\s*(\d+)\s*个[^。]*后台\s*(\d+)\s*个/)
  return {
    total: rows.length,
    rows,
    declaredTotal: declared ? Number(declared[1]) : null,
    declaredPublic: declared ? Number(declared[2]) : null,
    declaredAdmin: declared ? Number(declared[3]) : null,
  }
}

function main() {
  const controllers = countControllerEndpoints()
  const openapi = parseOpenApiOperations()
  const inventory = parseInventory()

  console.log('接口数量核对')
  console.log(`  Controller 注解      ${controllers.total}（${controllers.controllers} 个控制器）`)
  for (const [file, count] of Object.entries(controllers.perFile).sort()) {
    console.log(`    - ${file.padEnd(28)} ${count}`)
  }
  console.log(`  OpenAPI operations   ${openapi.total}（openapi.yaml）`)
  console.log(`  接口清单行           ${inventory.total}（endpoint-inventory.md）`)
  if (inventory.declaredTotal !== null) {
    console.log(
      `  清单表头声明         共 ${inventory.declaredTotal} 个 = 公开 ${inventory.declaredPublic} + 后台 ${inventory.declaredAdmin}`,
    )
  }
  console.log(`  期望                 ${EXPECTED}`)

  const problems = []
  if (controllers.total !== EXPECTED) {
    problems.push(`Controller 注解数 ${controllers.total} ≠ ${EXPECTED}`)
  }
  if (openapi.total !== EXPECTED) {
    problems.push(`OpenAPI operations 数 ${openapi.total} ≠ ${EXPECTED}`)
  }
  if (inventory.total !== EXPECTED) {
    problems.push(`接口清单行数 ${inventory.total} ≠ ${EXPECTED}`)
  }
  if (inventory.declaredTotal !== null) {
    if (inventory.declaredTotal !== inventory.total) {
      problems.push(`清单表头 ${inventory.declaredTotal} ≠ 表格行 ${inventory.total}`)
    }
    if (inventory.declaredPublic + inventory.declaredAdmin !== inventory.declaredTotal) {
      problems.push(
        `清单表头公开/后台之和不等于总数（${inventory.declaredPublic} + ${inventory.declaredAdmin}）`,
      )
    }
  }

  // 交叉核对：OpenAPI 与清单必须是同一批接口，避免「数量对但内容对不上」
  const onlyInOpenApi = openapi.operations.filter((item) => !inventory.rows.includes(item))
  const onlyInInventory = inventory.rows.filter((item) => !openapi.operations.includes(item))
  if (onlyInOpenApi.length) problems.push(`仅出现在 openapi.yaml：${onlyInOpenApi.join('、')}`)
  if (onlyInInventory.length)
    problems.push(`仅出现在 endpoint-inventory.md：${onlyInInventory.join('、')}`)

  if (problems.length) {
    console.error('\n不一致：')
    for (const problem of problems) console.error(`  - ${problem}`)
    console.error('\n修法：改完 Controller 注解后重启后端，再跑 node scripts/export-openapi.mjs')
    process.exitCode = 1
    return
  }

  console.log(`\n三处均为 ${EXPECTED}，接口清单与 OpenAPI 一致。`)
}

main()
