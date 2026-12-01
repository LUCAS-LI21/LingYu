/**
 * 导出部署快照 data/poi_intel_dump.sql：
 * - 保留 sys_user 表结构（V1 已记录迁移，缺表会导致首次启动鉴权失败），删除其全部 INSERT；
 * - 去掉 dump 时间戳注释，保证同数据下输出稳定；
 * - 自检 license 列、V7 迁移与 22 条 W6 来源。
 * 用法：node scripts/export-deploy-dump.mjs
 */
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, unlinkSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const OUT = 'data/poi_intel_dump.sql'
const bin = process.env.MYSQLDUMP_BIN || 'mysqldump'
const conn = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: process.env.DB_PORT || '3306',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD ?? 'root',
  database: process.env.DB_NAME || 'poi_intel',
}

const tmp = join(tmpdir(), `poi-intel-dump-${process.pid}.sql`)
const args = [
  `--host=${conn.host}`,
  `--port=${conn.port}`,
  `--user=${conn.user}`,
  '--default-character-set=utf8mb4',
  '--single-transaction',
  '--set-gtid-purged=OFF',
  '--no-tablespaces',
  `--result-file=${tmp}`,
  conn.database,
]
const res = spawnSync(bin, args, {
  env: { ...process.env, MYSQL_PWD: conn.password },
  encoding: 'utf8',
})
if (res.error) throw res.error
if (res.status !== 0) throw new Error(`mysqldump 失败（${res.status}）：${res.stderr.trim()}`)

let lines
try {
  lines = readFileSync(tmp, 'utf8').split(/\r?\n/)
} finally {
  unlinkSync(tmp)
}

const kept = lines.filter(
  (line) => !/^INSERT INTO `sys_user`/.test(line) && !/^-- Dump completed on /.test(line),
)
const text = `${kept.join('\n')}\n`
writeFileSync(OUT, text, 'utf8')

const checks = {
  'sys_user INSERT 已删除': (text.match(/^INSERT INTO `sys_user`/gm) || []).length === 0,
  'sys_user 表结构保留': text.includes('CREATE TABLE `sys_user`'),
  'poi_field_source.license 列存在': /`license` varchar\(32\)[^\\n]*来源许可/.test(text),
  'V7 迁移已记录': text.includes('V7__field_source_license'),
  'W6 22 条来源带 license':
    (
      text.match(
        /'community','osm-way-[^']+','(avg_price|address)',[^\n]*?'政府公开信息（署名）'/g,
      ) || []
    ).length >= 22,
}

const stat = statSync(OUT)
const sha = createHash('sha256').update(readFileSync(OUT)).digest('hex')
console.info(`已生成 ${OUT}：${stat.size} bytes，sha256=${sha}`)
for (const [name, ok] of Object.entries(checks)) console.info(`${ok ? 'OK' : 'FAIL'}  ${name}`)
const failed = Object.values(checks).filter((ok) => !ok).length
if (failed > 0) process.exitCode = 1
