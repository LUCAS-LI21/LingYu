/**
 * 成交参考价（2021）匹配：名称归一化 + 行政区做强约束，只接受唯一对应。
 * 分层：exact（同名同区）> db-phase（本地名多分期后缀）> ref-phase（参考价按分期且同价）
 *      > suffix（单侧多一个通用后缀）。无法唯一确定一律跳过。
 */
import { readFileSync } from 'node:fs'

export const DISTRICTS = [
  '罗湖',
  '福田',
  '南山',
  '宝安',
  '龙岗',
  '盐田',
  '龙华',
  '坪山',
  '光明',
  '大鹏',
]

const GENERIC_SUFFIXES = [
  '花园',
  '苑',
  '园',
  '新村',
  '家园',
  '名苑',
  '雅苑',
  '华府',
  '公馆',
  '庭',
  '阁',
  '居',
  '里',
  '湾',
  '府',
  '城',
  '住宅楼',
]

const PHASE = /(一期|二期|三期|四期|五期|六期|1期|2期|3期|4期|5期|四五期)$/
const RISKY = /别墅|栋|号楼|片区|分片|工业区|宿舍|统建楼/

const TYPE_WORDS = [
  '住宅楼',
  '小区',
  '花园',
  '新村',
  '家园',
  '名苑',
  '雅苑',
  '大厦',
  '公寓',
  '广场',
  '苑',
  '园',
]

/** 原生名称的显式类型词（小区/花园/苑…）；两侧类型不同视为不同物业，不做后缀合并。 */
function explicitType(name) {
  return TYPE_WORDS.find((word) => String(name).endsWith(word)) || ''
}

const GRAMMAR = /[\s\u3000（）()【】[\]·\-—_、,，.。:：;；'"“”‘’]/g

export function normName(value) {
  return String(value || '')
    .replace(GRAMMAR, '')
    .replace(/^(深圳市|广东省)/, '')
    .replace(new RegExp(`^(${DISTRICTS.join('|')})(新区|区)?(?=.{3,}$)`), '')
    .replace(/(住宅小区|小区|项目)$/, '')
}

export function districtShort(value) {
  const text = String(value || '')
  return DISTRICTS.find((item) => text.startsWith(item)) || text.replace(/新区|区/g, '')
}

/** 读取官方参考价 CSV；保留原行号，供抽检回查原文。 */
export function loadRefs(file = 'data/sz-reference-price-2021.csv') {
  const lines = readFileSync(file, 'utf8').split(/\r?\n/)
  const refs = []
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue
    const parts = lines[i].split(',')
    const name = (parts[3] || '').trim()
    const price = Number(parts[4])
    if (!name || !Number.isFinite(price) || price <= 1000) continue
    refs.push({
      line: i + 1,
      raw: lines[i],
      district: districtShort(parts[1]),
      street: (parts[2] || '').trim(),
      name,
      norm: normName(name),
      price,
    })
  }
  return refs
}

function indexBy(list, keyOf) {
  const map = new Map()
  for (const item of list) {
    const key = keyOf(item)
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(item)
  }
  return map
}

function uniquePrice(rows) {
  const prices = [...new Set(rows.map((r) => r.price))]
  return prices.length === 1 ? prices[0] : null
}

function suffixDelta(a, b) {
  const diff = a.length - b.length
  if (Math.abs(diff) > 4 || diff === 0) return null
  const short = diff > 0 ? b : a
  const long = diff > 0 ? a : b
  if (!long.startsWith(short)) return null
  const extra = long.slice(short.length)
  return GENERIC_SUFFIXES.includes(extra) ? extra : null
}

/**
 * 返回 { matches, stats }。matches 中每项含 community/ref/tier；
 * stats 记录分层命中、歧义与未匹配原因，用于覆盖率报告。
 */
export function prepareCommunities(rows) {
  return rows.map((c) => ({
    ...c,
    norm: c.norm ?? normName(c.name),
    districtShort: c.districtShort ?? districtShort(c.district),
  }))
}

export function matchRefs(rawCommunities, refs) {
  const communities = prepareCommunities(rawCommunities)
  const commByKey = indexBy(communities, (c) => `${c.districtShort}|${c.norm}`)
  const refByKey = indexBy(refs, (r) => `${r.district}|${r.norm}`)
  const chosen = new Map()
  const stats = {
    tiers: { exact: 0, 'db-phase': 0, 'ref-phase': 0, suffix: 0 },
    ambiguousCommunity: 0,
    ambiguousPrice: 0,
    riskySkipped: 0,
  }

  const pick = (community, ref, tier) => {
    if (chosen.has(community.id)) return
    chosen.set(community.id, { community, ref, tier })
    stats.tiers[tier]++
  }

  for (const ref of refs) {
    const key = `${ref.district}|${ref.norm}`
    const group = refByKey.get(key) || []
    const price = uniquePrice(group)
    if (price == null) {
      stats.ambiguousPrice++
      continue
    }
    const locals = commByKey.get(key) || []
    if (locals.length > 1) {
      stats.ambiguousCommunity++
      continue
    }
    if (locals.length === 1) {
      pick(locals[0], ref, 'exact')
      continue
    }
    if (RISKY.test(ref.name) || ref.name.length < 3) {
      stats.riskySkipped++
      continue
    }

    // 本地名 = 参考名 + 分期；参考表未拆分期时，用项目统一价
    const baseRefs = refByKey.get(key) || []
    const basePrice = uniquePrice(baseRefs)
    if (basePrice != null && !PHASE.test(ref.name)) {
      const candidates = communities.filter(
        (c) =>
          c.districtShort === ref.district && c.norm.startsWith(ref.norm) && PHASE.test(c.norm),
      )
      if (candidates.length === 1) {
        pick(candidates[0], ref, 'db-phase')
        continue
      }
    }

    // 参考表按分期给价，且各期同价 → 本地项目名可直接用
    const phaseCandidates = refs.filter(
      (r) =>
        r.district === ref.district &&
        r.norm.startsWith(ref.norm) &&
        PHASE.test(r.norm.slice(ref.norm.length)),
    )
    if (phaseCandidates.length > 0) {
      const phasePrices = [...new Set(phaseCandidates.map((r) => r.price))]
      const localsBase = commByKey.get(key) || []
      if (phasePrices.length === 1 && localsBase.length === 1 && !PHASE.test(ref.norm)) {
        pick(localsBase[0], ref, 'ref-phase')
        continue
      }
    }

    const suffixMatches = communities.filter(
      (c) =>
        c.districtShort === ref.district &&
        suffixDelta(c.norm, ref.norm) &&
        !PHASE.test(c.norm) &&
        !RISKY.test(c.name) &&
        !(
          explicitType(c.name) &&
          explicitType(ref.name) &&
          explicitType(c.name) !== explicitType(ref.name)
        ),
    )
    if (suffixMatches.length === 1) {
      pick(suffixMatches[0], ref, 'suffix')
      continue
    }
    if (suffixMatches.length > 1) stats.ambiguousCommunity++
  }

  const matches = [...chosen.values()]
  return { matches, stats }
}

/** 未匹配原因归类：对缺价小区给出可解释的归因。 */
export function explainUnmatched(communities, refs, matches) {
  const matchedIds = new Set(matches.map((m) => m.community.id))
  const byKey = indexBy(refs, (r) => `${r.district}|${r.norm}`)
  const commByKey = indexBy(communities, (c) => `${c.districtShort}|${c.norm}`)
  const reasons = {
    notInRef: 0,
    multiCommunity: 0,
    priceConflict: 0,
    risky: 0,
    otherAmbiguous: 0,
  }
  const samples = { notInRef: [], multiCommunity: [], priceConflict: [] }
  for (const c of communities) {
    if (matchedIds.has(c.id)) continue
    const key = `${c.districtShort}|${c.norm}`
    const group = byKey.get(key)
    if (!group) {
      reasons.notInRef++
      if (samples.notInRef.length < 5) samples.notInRef.push(`${c.district} ${c.name}`)
      continue
    }
    if (uniquePrice(group) == null) {
      reasons.priceConflict++
      if (samples.priceConflict.length < 5) samples.priceConflict.push(`${c.district} ${c.name}`)
      continue
    }
    if ((commByKey.get(key) || []).length > 1) {
      reasons.multiCommunity++
      if (samples.multiCommunity.length < 5) samples.multiCommunity.push(`${c.district} ${c.name}`)
      continue
    }
    if (RISKY.test(c.name)) {
      reasons.risky++
      continue
    }
    reasons.otherAmbiguous++
  }
  return { reasons, samples }
}
