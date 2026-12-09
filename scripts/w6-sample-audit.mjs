/**
 * 抽检本轮写入：逐条回查 DB 值、字段来源与源文件原文，生成抽检记录。
 * 固定抽取 20 条（不足 20 条则全量），可重复执行。
 * 用法：node scripts/w6-sample-audit.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { query, sqlText } from './lib/mysql-cli.mjs'

const MANIFEST = 'data/w6-backfill-manifest.json'
const SAMPLE_SIZE = 20
const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'))
const changes = manifest.changes

function pickSample(items, size) {
  if (items.length <= size) return [...items]
  const byField = new Map()
  for (const item of items) {
    if (!byField.has(item.field)) byField.set(item.field, [])
    byField.get(item.field).push(item)
  }
  const picked = []
  for (const [, group] of byField) {
    for (const item of group.slice(0, 3)) picked.push(item)
  }
  const rest = items.filter((item) => !picked.includes(item))
  const step = rest.length / (size - picked.length)
  for (let i = 0; picked.length < size && i < rest.length; i += step) {
    picked.push(rest[Math.floor(i)])
  }
  return picked.slice(0, size)
}

function verifyDb(change) {
  const rows = query(
    `SELECT ${change.field} AS value, demo_attributes FROM poi_community WHERE id = ${sqlText(change.id)}`,
  )
  if (rows.length !== 1) return { ok: false, detail: 'DB 中找不到该小区' }
  const actual = rows[0].value === 'NULL' ? null : rows[0].value
  if (String(actual) !== String(change.value)) {
    return { ok: false, detail: `DB 值 ${actual} ≠ 清单值 ${change.value}` }
  }
  if (Number(rows[0].demo_attributes) === 1) return { ok: false, detail: 'demo_attributes=1' }
  const sources = query(
    `SELECT source, source_url, license FROM poi_field_source` +
      ` WHERE poi_type = 'community' AND poi_id = ${sqlText(change.id)} AND field = ${sqlText(change.field)}`,
  )
  if (sources.length !== 1) return { ok: false, detail: '缺少字段来源记录' }
  const source = sources[0]
  if (source.source !== change.source || source.source_url !== change.sourceUrl) {
    return { ok: false, detail: '字段来源与清单不一致' }
  }
  if (source.license !== change.license) return { ok: false, detail: 'license 与清单不一致' }
  return { ok: true, detail: `${source.source} | ${source.license}` }
}

function verifyEvidence(change) {
  if (change.origin === 'ref-price-csv') {
    const lines = readFileSync(change.evidence.file, 'utf8').split(/\r?\n/)
    const line = lines[change.evidence.line - 1]
    if (line !== change.evidence.raw) return { ok: false, detail: 'CSV 行号与内容不一致' }
    const parts = line.split(',')
    const name = parts[3]
    const price = Number(parts[4])
    if (price !== change.value) return { ok: false, detail: `CSV 价格 ${price} ≠ ${change.value}` }
    return {
      ok: true,
      file: change.evidence.file,
      line: change.evidence.line,
      raw: line,
      detail: `${name} ${price}`,
    }
  }
  const lines = readFileSync(change.file, 'utf8').split(/\r?\n/)
  const index = lines.findIndex(
    (line) => line.includes(`id = '${change.id}'`) && line.includes(String(change.value)),
  )
  if (index < 0) return { ok: false, detail: '源 SQL 中找不到原文' }
  return {
    ok: true,
    file: change.file,
    line: index + 1,
    raw: lines[index],
    detail: 'SQL 原文',
  }
}

const sample = pickSample(changes, SAMPLE_SIZE)
const results = sample.map((change) => {
  const db = verifyDb(change)
  const evidence = verifyEvidence(change)
  return { change, db, evidence, ok: db.ok && evidence.ok }
})

const esc = (value) => String(value).replace(/\|/g, '\\|')
const rows = results.map((result, index) => {
  const { change } = result
  return [
    String(index + 1),
    esc(change.name),
    esc(change.district),
    change.field === 'avg_price' ? '均价' : '地址',
    String(change.value),
    `\`${result.evidence.file.replace('data/', '')}:${result.evidence.line}\``,
    esc(
      result.evidence.raw.length > 90
        ? `${result.evidence.raw.slice(0, 90)}…`
        : result.evidence.raw,
    ),
    result.ok ? '通过' : `不通过：${result.db.detail} / ${result.evidence.detail}`,
  ]
})

const passed = results.filter((result) => result.ok).length
const markdown = `# W6 抽检记录（${results.length} 条）

生成命令：\`node scripts/w6-sample-audit.mjs\`

- 样本：本轮写入 ${changes.length} 条中的 ${results.length} 条（均价 ${sample.filter((item) => item.field === 'avg_price').length}、地址 ${sample.filter((item) => item.field === 'address').length}）。
- 校验项：DB 当前值 = 清单值；\`poi_field_source\` 的 source/source_url/license 与清单一致；\`demo_attributes = 0\`；源文件原文可回查。
- 结果：${passed}/${results.length} 通过。

| # | 小区 | 区 | 字段 | 值 | 原文位置 | 源文件原文 | 结论 |
| --- | --- | --- | --- | --- | --- | --- | --- |
${rows.map((row) => `| ${row.join(' | ')} |`).join('\n')}

## 回查方法

- 均价：按 \`data/sz-reference-price-2021.csv\` 行号取原文，核对“项目名称”和“参考价”两列。
- 地址：在 \`data/rent-reference.sql\` 中找到对应 \`WHERE id = ...\` 的 UPDATE 原文。

## 人工复核建议

- \`suffix\` 层（单侧多一个通用后缀）与 \`db-phase\` 层（分期后缀）命中建议逐条看一眼原文名称；本轮 ${changes.filter((item) => item.tier === 'suffix' || item.tier === 'db-phase').length} 条属于这两层。
- \`data/w6-backfill.sql\` 中每条 UPDATE 都带 \`AND 字段为空\` 条件，重复执行不会覆盖已有值。
`

mkdirSync('docs/internal/data', { recursive: true })
writeFileSync('docs/internal/data/w6-sampling-20.md', markdown, 'utf8')
console.info(
  `抽检 ${results.length} 条，通过 ${passed} 条；已生成 docs/internal/data/w6-sampling-20.md`,
)
if (passed !== results.length) process.exitCode = 1
