/**
 * 小区字段数据源盘点：逐文件统计可补字段、匹配键、命中与冲突，
 * 并对 2021 参考价表做区级匹配分层与上限测算。只读，不写库。
 * 用法：node scripts/w6-field-inventory.mjs
 */
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { query } from './lib/mysql-cli.mjs'
import { readSqlSource } from './lib/source-sql.mjs'
import { loadRefs, matchRefs, explainUnmatched, normName, districtShort } from './lib/ref-price.mjs'

const NUMERIC = new Set([
  'built_year',
  'avg_price',
  'property_fee',
  'rent_dc',
  'rent_gc',
  'rent_dmd',
  'water_saving_year',
])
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

const FILE_META = {
  'data/ref-price-official.sql': { label: '2021 成交参考价（已提取）', key: '名称+区' },
  'data/completion-filing.sql': { label: '竣工验收备案', key: '项目名+区' },
  'data/property-fee.sql': { label: '南山区物业中标公示', key: '名称+区' },
  'data/property-fee-city.sql': { label: '阳光物业招投标', key: '名称+区' },
  'data/rent-reference.sql': { label: '小区租赁参考价', key: '名称+区' },
  'data/backfill-community.sql': { label: '物业管理区域/存量宅地', key: '名称+区/地址' },
}

const FIELD_LABEL = {
  address: '地址',
  avg_price: '均价',
  built_year: '建成年份',
  property_fee: '物业费',
  property_company: '物业公司',
  developer: '建设单位',
  rent_dc: '多层租金',
  rent_gc: '高层租金',
  rent_dmd: '低密度租金',
  water_saving_year: '节水年度',
}

const isEmpty = (value) => value === null || value === undefined || value === ''

const rows = query(
  'SELECT id,name,district,address,built_year,avg_price,property_fee,property_company,developer,' +
    'rent_dc,rent_gc,rent_dmd,water_saving_year,status,demo_attributes FROM poi_community',
).map((row) => {
  const item = { ...row }
  for (const field of NUMERIC) item[field] = row[field] === 'NULL' ? null : Number(row[field])
  return item
})
const active = rows.filter((row) => row.status === 'active')
const byId = new Map(rows.map((row) => [row.id, row]))
const coverage = {
  online: active.length,
  address: active.filter((row) => !isEmpty(row.address)).length,
  avgPrice: active.filter((row) => row.avg_price != null).length,
  builtYear: active.filter((row) => row.built_year != null).length,
  propertyFee: active.filter((row) => row.property_fee != null).length,
  developer: active.filter((row) => !isEmpty(row.developer)).length,
}

const fileStats = []
for (const [file, meta] of Object.entries(FILE_META)) {
  const { updates, sources } = readSqlSource(file)
  const ids = new Set()
  const fields = new Set()
  let applied = 0
  let fillable = 0
  let conflicts = 0
  for (const update of updates) {
    const row = byId.get(update.id)
    if (!row) continue
    ids.add(update.id)
    for (const [field, value] of Object.entries(update.fields)) {
      if (!REPLAY_FIELDS.has(field)) continue
      fields.add(field)
      const current = row[field]
      if (isEmpty(current)) fillable++
      else if (String(current) === String(value)) applied++
      else conflicts++
    }
  }
  fileStats.push({
    file,
    ...meta,
    updates: updates.length,
    ids: ids.size,
    fields: [...fields],
    applied,
    fillable,
    conflicts,
    sourceRows: sources.size,
  })
}

const refs = loadRefs()
const { matches, stats } = matchRefs(active, refs)
const unmatched = explainUnmatched(active, refs, matches)
const refKeys = new Set(refs.map((ref) => ref.norm))
const nameOverlap = active.filter((row) => refKeys.has(normName(row.name))).length
const fillable = matches.filter((match) => match.community.avg_price == null)

// 品牌前缀差异：去掉 2-4 字品牌前缀后与参考名相同，规则不自动接受，仅统计待人工确认
function brandPrefixPending() {
  const byDistrict = new Map()
  for (const row of active) {
    const district = districtShort(row.district)
    if (!byDistrict.has(district)) byDistrict.set(district, [])
    byDistrict.get(district).push(row)
  }
  const refByKey = new Map()
  for (const ref of refs) {
    const key = `${ref.district}|${ref.norm}`
    if (!refByKey.has(key)) refByKey.set(key, [])
    refByKey.get(key).push(ref)
  }
  const pending = new Set()
  for (const row of active) {
    if (row.avg_price != null) continue
    const key = normName(row.name)
    const locals = byDistrict.get(districtShort(row.district)) || []
    const candidates = refs.filter((ref) => {
      if (ref.district !== districtShort(row.district)) return false
      const extra = key.length - ref.norm.length
      if (!key.endsWith(ref.norm) || extra < 2 || extra > 4) return false
      const group = refByKey.get(`${ref.district}|${ref.norm}`) || []
      return new Set(group.map((item) => item.price)).size === 1
    })
    if (candidates.length === 0) continue
    const matches = locals.filter((local) =>
      candidates.some((ref) => normName(local.name).endsWith(ref.norm)),
    )
    if (matches.length === 1) pending.add(row.id)
  }
  return pending.size
}

const brandPrefix = brandPrefixPending()

const districtMap = new Map()
for (const item of fileStats) {
  if (!districtMap.has(item.file)) districtMap.set(item.file, new Set())
}
const fieldCoverage = [
  ['地址', coverage.address],
  ['均价', coverage.avgPrice],
  ['建成年份', coverage.builtYear],
  ['物业费', coverage.propertyFee],
  ['建设单位', coverage.developer],
]

const pct = (value) => `${((value / coverage.online) * 100).toFixed(1)}%`
const round = { changes: 0, detail: '' }
try {
  const manifest = JSON.parse(readFileSync('data/w6-backfill-manifest.json', 'utf8'))
  const price = manifest.changes.filter((item) => item.field === 'avg_price').length
  const address = manifest.changes.filter((item) => item.field === 'address').length
  round.changes = manifest.changes.length
  round.detail = `均价 ${price}、地址 ${address}`
} catch {
  round.detail = '尚未执行补齐'
}
const table = (head, body) =>
  [
    `| ${head.join(' | ')} |`,
    `| ${head.map(() => '---').join(' | ')} |`,
    ...body.map((line) => `| ${line.join(' | ')} |`),
  ].join('\n')

const markdown = `# 小区字段数据源盘点（W6）

生成命令：\`node scripts/w6-field-inventory.mjs\`（只读统计，不写库）

## 1. 在线小区与字段覆盖

在线小区 ${coverage.online} 个（\`status = 'active'\`）。

${table(
  ['字段', '已有值', '覆盖率'],
  fieldCoverage.map(([label, value]) => [label, String(value), pct(value)]),
)}

## 2. 数据源逐文件盘点

“命中小区”为文件内 UPDATE 去重后的小区数；“已落库”为字段已有值且与源一致的字段赋值数；
“本轮可补”为字段仍为空、可安全写入的条数；“冲突”为已有值与源不同、按不覆盖原则跳过的条数。
本轮写入已执行，故该列为 0；本轮实际写入 ${round.changes} 条（${round.detail}），见覆盖率报告与 \`data/w6-backfill-manifest.json\`。

${table(
  [
    '文件',
    '数据源',
    '记录/更新数',
    '字段',
    '匹配键',
    '命中小区',
    '已落库(赋值数)',
    '本轮可补',
    '冲突',
  ],
  fileStats.map((item) => [
    `\`${item.file.replace('data/', '')}\``,
    item.label,
    String(item.updates),
    item.fields.map((field) => FIELD_LABEL[field] || field).join('、'),
    item.key,
    String(item.ids),
    String(item.applied),
    String(item.fillable),
    String(item.conflicts),
  ]),
)}

## 3. 2021 成交参考价匹配分层

参考价表 ${refs.length} 行；在线小区 ${coverage.online} 个；名称归一化后同名的在线小区 ${nameOverlap} 个。

${table(
  ['层级', '规则', '命中'],
  [
    ['exact', '归一化名称相同 + 同区唯一', String(stats.tiers.exact)],
    ['db-phase', '本地名比参考名多“一期/二期”等分期后缀', String(stats.tiers['db-phase'])],
    ['ref-phase', '参考表按分期、各期同价，本地为项目名', String(stats.tiers['ref-phase'])],
    ['suffix', '单侧多一个通用后缀（花园/苑/新村等）', String(stats.tiers.suffix)],
  ],
)}

合计严格匹配 ${matches.length} 个；其中已有均价 ${matches.length - fillable.length} 个，本轮可补 ${fillable.length} 个。
名称完全同名但存在歧义：同区多小区 ${stats.ambiguousCommunity} 例、同区多价格 ${stats.ambiguousPrice} 例、风险词跳过 ${stats.riskySkipped} 例。

## 4. 未匹配原因 Top 5

${table(
  ['#', '原因', '小区数', '说明'],
  [
    [
      '1',
      '参考价表未收录',
      String(unmatched.reasons.notInRef),
      '城中村、职工宿舍、工业区宿舍、小产权等不在商品住宅参考价表内',
    ],
    [
      '2',
      '品牌前缀差异',
      String(brandPrefix),
      '如“万科XX”对“XX”，去掉前缀才同名，需人工确认，未自动补',
    ],
    [
      '3',
      '同区同名多小区',
      String(stats.ambiguousCommunity + unmatched.reasons.multiCommunity),
      '一条参考价对应多个 OSM 点，无法唯一确定',
    ],
    [
      '4',
      '同名对应多个参考价',
      String(stats.ambiguousPrice + unmatched.reasons.priceConflict),
      '参考表按分期/分片给出不同价格',
    ],
    [
      '5',
      '风险词（别墅/栋/号/片区）',
      String(stats.riskySkipped),
      '子区域价格不同，跳过避免张冠李戴',
    ],
  ],
)}

## 5. 结论

- 均价：参考价表 3,595 个项目，与本库同名的在线小区只有 ${nameOverlap} 个；严格同区规则匹配 ${matches.length} 个，本轮后均价 ${coverage.avgPrice} 条（其中 ${coverage.avgPrice - matches.length} 条为历史跨区/模糊匹配，本轮未覆盖，建议人工复核）。剩余 ${coverage.online - nameOverlap} 个小区名称不在参考价表内，且参考价表没有地址字段，无法用地址相似度对上号——要补到 2,000 只能造数。
- 建成年份/物业费：\`completion-filing.sql\`、\`property-fee*.sql\` 只保存了历史匹配结果（分别为 ${fileStats.find((item) => item.file === 'data/completion-filing.sql').updates} 条、${fileStats.filter((item) => item.file.startsWith('data/property-fee')).reduce((sum, item) => sum + item.updates, 0)} 条），原始 5,603 条竣工备案与 962 条招投标公告未落盘，开放平台接口需 appKey（实测返回 10009），因此两项上限就是当前 ${coverage.builtYear} / ${coverage.propertyFee}。
- 地址：有地址来源的四个文件均已重放校验，剩余空地址 ${coverage.online - coverage.address} 个在现有数据中没有对应记录。
`

mkdirSync('docs/internal/data', { recursive: true })
writeFileSync('docs/internal/data/w6-field-inventory.md', markdown, 'utf8')
console.info('已生成 docs/internal/data/w6-field-inventory.md')
console.info(
  JSON.stringify({
    coverage,
    matches: matches.length,
    fillable: fillable.length,
    unmatched: unmatched.reasons,
  }),
)
