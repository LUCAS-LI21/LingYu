/**
 * 小区字段补齐：先重放 data/*.sql 中已提取的政府数据（仅填空字段），
 * 再用 2021 成交参考价 CSV 做区级强约束匹配补剩余均价。
 *
 * 默认 dry-run，只生成 SQL 与清单；`--apply` 才写库。重复执行时已填字段不会变化。
 * 用法：node scripts/backfill-community-fields.mjs [--apply]
 */
import { writeFileSync } from 'node:fs'
import { query, execute, sqlText } from './lib/mysql-cli.mjs'
import { readSqlSource } from './lib/source-sql.mjs'
import { loadRefs, matchRefs, explainUnmatched } from './lib/ref-price.mjs'

const APPLY = process.argv.includes('--apply')
const GOV_LICENSE = '政府公开信息（署名）'
const REF_SOURCE = '深圳市住宅小区二手住房成交参考价格表（2021）'
const REF_URL = 'https://zjj.sz.gov.cn/gkmlpt/content/8/8545/mpost_8545737.html'

const NUMERIC = new Set([
  'built_year',
  'avg_price',
  'property_fee',
  'rent_dc',
  'rent_gc',
  'rent_dmd',
  'water_saving_year',
])

const REPLAY_FILES = [
  {
    file: 'data/ref-price-official.sql',
    source: REF_SOURCE,
    url: REF_URL,
  },
  {
    file: 'data/completion-filing.sql',
    source: '深圳市政府数据开放平台-竣工验收备案信息',
    url: 'https://opendata.sz.gov.cn/data/dataSet/toDataDetails/29200_01900874',
  },
  {
    file: 'data/property-fee.sql',
    source: '深圳市南山区物业管理协会-中标结果公示',
    url: 'https://sznspa.com/e/action/ListInfo/?classid=17',
  },
  {
    file: 'data/property-fee-city.sql',
    source: '深圳公共资源交易中心-阳光物业招投标平台',
    url: 'https://wy.szggzy.com/jygg/index.html',
  },
  {
    file: 'data/rent-reference.sql',
    source: '深圳市政府数据开放平台-小区租赁参考价格',
    url: 'https://opendata.sz.gov.cn/data/dataSet/toDataDetails/29200_01903546',
  },
  {
    file: 'data/backfill-community.sql',
    source: '深圳市政府数据开放平台-物业管理区域基础信息',
    url: 'https://opendata.sz.gov.cn/data/dataSet/toDataDetails/29200_01903550',
  },
]

// 参与重放的字段；avg_price_source 由 avg_price 更新语句一并维护
const REPLAY_FIELDS = new Set([
  'built_year',
  'avg_price',
  'property_fee',
  'property_company',
  'developer',
  'address',
  'rent_dc',
  'rent_gc',
  'rent_dmd',
  'water_saving_year',
])

const DB_FIELDS = [
  'id',
  'name',
  'district',
  'address',
  'built_year',
  'avg_price',
  'avg_price_source',
  'property_fee',
  'property_company',
  'developer',
  'rent_dc',
  'rent_gc',
  'rent_dmd',
  'water_saving_year',
  'status',
  'demo_attributes',
]

function loadCommunities() {
  const rows = query(`SELECT ${DB_FIELDS.join(',')} FROM poi_community ORDER BY id`)
  return rows.map((row) => {
    const item = { ...row }
    for (const field of NUMERIC) item[field] = row[field] === 'NULL' ? null : Number(row[field])
    item.demo_attributes = Number(row.demo_attributes)
    return item
  })
}

function isEmpty(value) {
  return value === null || value === undefined || value === ''
}

function countCoverage(rows) {
  const active = rows.filter((row) => row.status === 'active')
  const count = (predicate) => active.filter(predicate).length
  return {
    online: active.length,
    address: count((row) => !isEmpty(row.address)),
    avgPrice: count((row) => row.avg_price != null),
    builtYear: count((row) => row.built_year != null),
    propertyFee: count((row) => row.property_fee != null),
    developer: count((row) => !isEmpty(row.developer)),
    rent: count((row) => row.rent_dc != null || row.rent_gc != null || row.rent_dmd != null),
  }
}

function emptyGuard(field) {
  if (NUMERIC.has(field)) return `${field} IS NULL`
  return `(${field} IS NULL OR ${field} = '')`
}

function sqlValue(field, value) {
  if (NUMERIC.has(field)) {
    if (!Number.isFinite(Number(value))) throw new Error(`字段 ${field} 不是数字：${value}`)
    return String(Number(value))
  }
  return sqlText(value)
}

const communities = loadCommunities()
const byId = new Map(communities.map((row) => [row.id, row]))
const before = countCoverage(communities)

const changes = new Map() // `${id}|${field}` → change
const replayStats = { scanned: 0, applied: 0, already: 0, conflicts: 0 }

function addChange(change) {
  const key = `${change.id}|${change.field}`
  if (!changes.has(key)) changes.set(key, change)
}

for (const entry of REPLAY_FILES) {
  const { updates, sources } = readSqlSource(entry.file)
  for (const update of updates) {
    const row = byId.get(update.id)
    if (!row) continue
    for (const [field, value] of Object.entries(update.fields)) {
      if (!REPLAY_FIELDS.has(field)) continue
      replayStats.scanned++
      const current = row[field]
      if (!isEmpty(current)) {
        if (String(current) === String(value)) replayStats.already++
        else replayStats.conflicts++
        continue
      }
      const meta = sources.get(`${update.id}|${field}`) || {}
      addChange({
        id: update.id,
        name: row.name,
        district: row.district,
        field,
        value,
        origin: 'replay',
        source: meta.source || entry.source,
        sourceUrl: meta.sourceUrl || entry.url,
        license: GOV_LICENSE,
        prior: current,
        priorSource: field === 'avg_price' ? row.avg_price_source : undefined,
        file: entry.file,
      })
      replayStats.applied++
    }
  }
}

const refs = loadRefs()
const active = communities.filter((row) => row.status === 'active')
const { matches, stats: tierStats } = matchRefs(active, refs)
const unmatched = explainUnmatched(active, refs, matches)

let csvApplied = 0
for (const match of matches) {
  const community = byId.get(match.community.id)
  if (!community || community.avg_price != null) continue
  if (changes.has(`${community.id}|avg_price`)) continue
  addChange({
    id: community.id,
    name: community.name,
    district: community.district,
    field: 'avg_price',
    value: match.ref.price,
    origin: 'ref-price-csv',
    source: REF_SOURCE,
    sourceUrl: REF_URL,
    license: GOV_LICENSE,
    prior: community.avg_price,
    priorSource: community.avg_price_source,
    tier: match.tier,
    refName: match.ref.name,
    file: 'data/sz-reference-price-2021.csv',
    evidence: {
      file: 'data/sz-reference-price-2021.csv',
      line: match.ref.line,
      raw: match.ref.raw,
    },
  })
  csvApplied++
}

const list = [...changes.values()].sort((a, b) =>
  a.id === b.id ? a.field.localeCompare(b.field) : a.id.localeCompare(b.id),
)

const updates = list.map(
  (change) =>
    `UPDATE poi_community SET ${change.field} = ${sqlValue(change.field, change.value)}` +
    `${change.field === 'avg_price' ? ", avg_price_source = 'gov_reference'" : ''}, updated_at = NOW()` +
    ` WHERE id = ${sqlText(change.id)} AND ${emptyGuard(change.field)} AND demo_attributes = 0;`,
)

const sourceRows = list.map(
  (change) =>
    `INSERT INTO poi_field_source (poi_type, poi_id, field, source, source_url, license)` +
    ` VALUES ('community', ${sqlText(change.id)}, ${sqlText(change.field)}, ${sqlText(change.source)}` +
    `, ${sqlText(change.sourceUrl)}, ${sqlText(change.license)})` +
    ` ON DUPLICATE KEY UPDATE source = VALUES(source), source_url = VALUES(source_url),` +
    ` license = VALUES(license), updated_at = NOW();`,
)

const header = [
  '-- 小区字段补齐（仅填空字段，不覆盖已有值）',
  `-- 由 scripts/backfill-community-fields.mjs 生成；共 ${list.length} 条更新、${list.length} 条来源`,
  '-- 重放既有政府数据源 + 2021 成交参考价区级匹配；重复执行时已被填充的字段不会变化',
].join('\n')

const existingSource = new Map()
if (list.length > 0) {
  const ids = [...new Set(list.map((change) => change.id))]
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200)
    const rows = query(
      `SELECT poi_id, field, source, source_url, license FROM poi_field_source` +
        ` WHERE poi_type = 'community' AND poi_id IN (${chunk.map(sqlText).join(',')})`,
    )
    for (const row of rows) existingSource.set(`${row.poi_id}|${row.field}`, row)
  }
}

const rollback = []
for (const change of list) {
  const prior = isEmpty(change.prior)
    ? NUMERIC.has(change.field)
      ? 'NULL'
      : "''"
    : sqlValue(change.field, change.prior)
  rollback.push(
    `UPDATE poi_community SET ${change.field} = ${prior}` +
      `${change.field === 'avg_price' ? `, avg_price_source = ${sqlText(change.priorSource ?? 'demo')}` : ''}` +
      `, updated_at = NOW() WHERE id = ${sqlText(change.id)} AND ${change.field} = ${sqlValue(change.field, change.value)};`,
  )
  const priorSource = existingSource.get(`${change.id}|${change.field}`)
  if (priorSource) {
    rollback.push(
      `UPDATE poi_field_source SET source = ${sqlText(priorSource.source)}, source_url = ${sqlText(priorSource.source_url)},` +
        ` license = ${sqlText(priorSource.license)} WHERE poi_type = 'community' AND poi_id = ${sqlText(change.id)}` +
        ` AND field = ${sqlText(change.field)};`,
    )
  } else {
    rollback.push(
      `DELETE FROM poi_field_source WHERE poi_type = 'community' AND poi_id = ${sqlText(change.id)}` +
        ` AND field = ${sqlText(change.field)} AND source = ${sqlText(change.source)};`,
    )
  }
}

const manifest = {
  generator: 'scripts/backfill-community-fields.mjs',
  before,
  summary: {
    changes: list.length,
    replay: list.filter((item) => item.origin === 'replay').length,
    refPriceCsv: list.filter((item) => item.origin === 'ref-price-csv').length,
    tiers: tierStats.tiers,
    replayStats,
    unmatchedReasons: unmatched.reasons,
  },
  changes: list,
}

// 无待补字段时不覆盖上一次的生成物，避免把已应用的清单/回滚脚本清空
if (list.length > 0) {
  writeFileSync(
    'data/w6-backfill.sql',
    `${header}\n${[...updates, ...sourceRows].join('\n')}\n`,
    'utf8',
  )
  writeFileSync(
    'data/w6-rollback.sql',
    `-- 回滚 data/w6-backfill.sql 的本轮写入；按当前值比对，已被后续修改的字段不会回滚\n${rollback.join('\n')}\n`,
    'utf8',
  )
  writeFileSync('data/w6-backfill-manifest.json', `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
}

if (APPLY && list.length > 0) {
  execute(`START TRANSACTION;\n${[...updates, ...sourceRows].join('\n')}\nCOMMIT;`)
}

const afterRows = APPLY ? loadCommunities() : null
const after = afterRows ? countCoverage(afterRows) : null

console.info(
  `字段重放：扫描 ${replayStats.scanned}，可补 ${replayStats.applied}，已是目标值 ${replayStats.already}，冲突跳过 ${replayStats.conflicts}`,
)
console.info(`均价 CSV：${refs.length} 行，匹配 ${matches.length} 个小区，本轮可补 ${csvApplied}`)
console.info(`本轮写入：${list.length} 条（${APPLY ? '已提交' : 'dry-run 未写库'}）`)
if (list.length > 0) {
  console.info('生成 data/w6-backfill.sql、data/w6-rollback.sql、data/w6-backfill-manifest.json')
} else {
  console.info('无待补字段，保留上一次生成的 SQL / 回滚 / 清单')
}
console.info('补齐前：', JSON.stringify(before))
if (after) console.info('补齐后：', JSON.stringify(after))
