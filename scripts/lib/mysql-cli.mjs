/** MySQL CLI 封装：避免新增 npm 依赖，密码走 MYSQL_PWD，连接参数与后端一致。 */
import { spawnSync } from 'node:child_process'

const bin = process.env.MYSQL_BIN || 'mysql'

function conn() {
  return {
    host: process.env.DB_HOST || '127.0.0.1',
    port: process.env.DB_PORT || '3306',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD ?? 'root',
    database: process.env.DB_NAME || 'poi_intel',
  }
}

function unescape(value) {
  return value.replace(/\\(.)/g, (_, ch) => {
    if (ch === 't') return '\t'
    if (ch === 'n') return '\n'
    if (ch === '0') return '\0'
    return ch
  })
}

function run(sql) {
  const c = conn()
  const res = spawnSync(
    bin,
    [
      `--host=${c.host}`,
      `--port=${c.port}`,
      `--user=${c.user}`,
      '--default-character-set=utf8mb4',
      '--batch',
      c.database,
    ],
    {
      input: sql,
      env: { ...process.env, MYSQL_PWD: c.password },
      encoding: 'utf8',
      maxBuffer: 512 * 1024 * 1024,
    },
  )
  if (res.error) throw res.error
  if (res.status !== 0) throw new Error(`mysql 执行失败（${res.status}）：${res.stderr.trim()}`)
  return res.stdout
}

/** 执行查询，返回对象数组；列名取第一行表头。 */
export function query(sql) {
  const lines = run(sql).replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n')
  if (lines.length < 2 || lines[0] === '') return []
  const header = lines[0].split('\t')
  return lines.slice(1).map((line) => {
    const cells = line.split('\t').map(unescape)
    const row = {}
    header.forEach((key, i) => {
      row[key] = cells[i] ?? ''
    })
    return row
  })
}

/** 执行写入/DDL；多语句一次传入，失败即抛错。 */
export function execute(sql) {
  return run(sql)
}

/** SQL 字符串字面量转义（mysql 默认不启用 NO_BACKSLASH_ESCAPES）。 */
export function sqlText(value) {
  return `'${String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "''")}'`
}
