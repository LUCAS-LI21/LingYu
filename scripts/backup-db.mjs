/**
 * MySQL 逻辑备份：docker compose 内执行 mysqldump，gzip 压缩到 backups/，默认保留最近 14 份。
 *
 * 用法：node scripts/backup-db.mjs [保留份数=14]
 * 前置：docker compose 的 mysql 服务已启动。
 */
import { spawnSync } from 'node:child_process'
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs'
import { createGzip } from 'node:zlib'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { join } from 'node:path'

const ROOT = process.cwd()
const KEEP = Number(process.argv[2] || 14)
const envPath = join(ROOT, '.env')
if (!existsSync(envPath)) {
  console.error('缺少 .env，请先复制 .env.deploy.example 并配置口令')
  process.exit(1)
}
const env = Object.fromEntries(
  readFileSync(envPath, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.includes('=') && !line.trim().startsWith('#'))
    .map((line) => {
      const index = line.indexOf('=')
      return [line.slice(0, index).trim(), line.slice(index + 1).trim()]
    }),
)
const database = env.DB_NAME || 'poi_intel'
const password = env.MYSQL_ROOT_PASSWORD
if (!password) {
  console.error('.env 缺少 MYSQL_ROOT_PASSWORD')
  process.exit(1)
}

const backupsDir = join(ROOT, 'backups')
mkdirSync(backupsDir, { recursive: true })
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
const file = join(backupsDir, `poi-${stamp}.sql.gz`)

const dump = spawnSync(
  'docker',
  [
    'compose',
    '--env-file',
    envPath,
    'exec',
    '-T',
    '-e',
    `MYSQL_PWD=${password}`,
    'mysql',
    'mysqldump',
    '-uroot',
    '--single-transaction',
    '--routines',
    '--triggers',
    database,
  ],
  { cwd: ROOT, maxBuffer: 1024 * 1024 * 512, encoding: 'buffer' },
)
if (dump.status !== 0) {
  console.error('备份失败：')
  console.error(dump.stderr?.toString().slice(0, 500) || dump.error?.message)
  process.exit(1)
}

await pipeline(Readable.from([dump.stdout]), createGzip({ level: 9 }), createWriteStream(file))

const files = readdirSync(backupsDir)
  .filter((name) => name.startsWith('poi-') && name.endsWith('.sql.gz'))
  .map((name) => ({ name, at: statSync(join(backupsDir, name)).mtimeMs }))
  .sort((a, b) => b.at - a.at)
for (const old of files.slice(KEEP)) {
  rmSync(join(backupsDir, old.name), { force: true })
}
console.log(
  `备份完成：${file}（${(statSync(file).size / 1024).toFixed(0)} KB），保留 ${Math.min(files.length, KEEP)} 份`,
)
