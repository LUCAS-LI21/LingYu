import { ref } from 'vue'

import {
  demoDataMode,
  apiRequest,
  fetchAllPois,
  fetchNearby as fetchNearbyRemote,
  fetchFieldSources,
  type FieldSource,
  fetchStats as fetchStatsRemote,
  postFeedback,
  probeServer,
} from './server'
import { saveFeedbackRecord } from '@/lib/feedbackHistory'
import type {
  BankPoi,
  BranchType,
  CommunityPoi,
  Filters,
  Poi,
  PoiDataset,
  PoiType,
} from '@/types/poi'

let serverMode: boolean | null = null
/** 后端在线状态：null 未知 / true 在线 / false 离线 */
export const backendOnline = ref<boolean | null>(null)
let probing: Promise<boolean> | null = null
/** 上次探活时间；离线冷却 10s 后允许重试 */
let lastProbeAt = 0
const OFFLINE_RETRY_MS = 10_000

/** 后端在线走真实接口，否则降级到本地种子数据 */
export async function isServerMode(): Promise<boolean> {
  if (serverMode === true) return true
  // 离线冷却期内直接返回，冷却结束后重新探活
  if (serverMode === false && Date.now() - lastProbeAt < OFFLINE_RETRY_MS && !probing) {
    return false
  }
  if (!probing) {
    probing = probeServer()
      .then((value) => {
        serverMode = value
        lastProbeAt = Date.now()
        backendOnline.value = value
        return value
      })
      .catch(() => {
        serverMode = false
        lastProbeAt = Date.now()
        backendOnline.value = false
        return false
      })
      .finally(() => {
        probing = null
      })
  }
  return probing
}

/** 深圳 10 区近似中心，按最近质心归属行政区 */
const DISTRICT_ANCHORS = [
  { name: '福田区', lng: 114.055, lat: 22.541 },
  { name: '罗湖区', lng: 114.131, lat: 22.548 },
  { name: '南山区', lng: 113.93, lat: 22.533 },
  { name: '盐田区', lng: 114.236, lat: 22.557 },
  { name: '宝安区', lng: 113.883, lat: 22.555 },
  { name: '龙岗区', lng: 114.246, lat: 22.72 },
  { name: '龙华区', lng: 114.036, lat: 22.697 },
  { name: '坪山区', lng: 114.35, lat: 22.69 },
  { name: '光明区', lng: 113.936, lat: 22.748 },
  { name: '大鹏新区', lng: 114.479, lat: 22.596 },
]

function nearestDistrict(lng: number, lat: number): string {
  let best = DISTRICT_ANCHORS[0]!
  let bestDist = Number.POSITIVE_INFINITY
  for (const anchor of DISTRICT_ANCHORS) {
    const d = (anchor.lng - lng) ** 2 + (anchor.lat - lat) ** 2
    if (d < bestDist) {
      bestDist = d
      best = anchor
    }
  }
  return best.name
}

/** 球面距离（米） */
export function distanceMeters(
  a: { lng: number; lat: number },
  b: { lng: number; lat: number },
): number {
  const R = 6371000
  const toRad = (v: number) => (v * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const lat1 = toRad(a.lat)
  const lat2 = toRad(b.lat)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

function normalize(raw: Record<string, unknown>): Poi | null {
  const type = raw.type as PoiType
  const lng = Number(raw.lng)
  const lat = Number(raw.lat)
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null

  const base = {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? '').trim() || '未命名点位',
    address: String(raw.address ?? ''),
    lng,
    lat,
    district: nearestDistrict(lng, lat),
    source: String(raw.source ?? 'OpenStreetMap'),
    license: raw.license ? String(raw.license) : undefined,
    sourceLevel: 'L1' as const,
  }

  if (type === 'bank') {
    return {
      ...base,
      type: 'bank',
      brand: String(raw.brand ?? '').trim(),
      branchType: (raw.branchType === 'atm' ? 'atm' : 'branch') as BranchType,
      phone: String(raw.phone ?? ''),
      openingHours: String(raw.openingHours ?? ''),
      serviceTypes: String(raw.serviceTypes ?? '').trim(),
    }
  }

  // 小区属性只取后端真实字段；demo_attributes=1 的历史演示值不展示
  const demo = raw.demoAttributes === true || Number(raw.demoAttributes) === 1
  const community: CommunityPoi = {
    ...base,
    type: 'community',
    builtYear:
      demo || raw.builtYear === null || raw.builtYear === undefined ? null : Number(raw.builtYear),
    avgPrice: raw.avgPrice === null || raw.avgPrice === undefined ? null : Number(raw.avgPrice),
    propertyFee:
      demo || raw.propertyFee === null || raw.propertyFee === undefined
        ? null
        : Number(raw.propertyFee),
    demoAttributes: demo,
  }
  return community
}

let cache: Poi[] | null = null
let loading: Promise<Poi[]> | null = null

/** 清空点位缓存；后台审核/标注/导入后需调用 */
export function invalidatePoiCache(): void {
  cache = null
  loading = null
}

/** 过滤「29栋」「3号楼」类建筑级命名 */
function isNoiseName(name: string): boolean {
  const value = name.trim()
  if (value.length < 2) return true
  return /^\d+([栋幢号楼单元座]|\s*号?)$/.test(value) || /^\d+$/.test(value)
}

export async function loadPois(): Promise<Poi[]> {
  if (cache) return cache
  if (loading) return loading
  loading = (async () => {
    // Pages 静态演示：直接读导出的全量快照，不探测后端
    if (demoDataMode) {
      const remote = await fetchAllPois()
      cache = remote.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
      return cache
    }
    // 优先真实后端，失败降级到本地种子数据
    if (await isServerMode()) {
      try {
        const remote = await fetchAllPois()
        if (remote.length > 0) {
          cache = remote.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
          return cache
        }
      } catch {
        serverMode = false
      }
    }

    const res = await fetch(`${import.meta.env.BASE_URL}data/pois.json`)
    if (!res.ok) throw new Error(`种子数据加载失败：${res.status}`)
    const dataset = (await res.json()) as PoiDataset
    const pois = dataset.pois
      .map(normalize)
      .filter((item): item is Poi => item !== null)
      .filter((poi) => poi.type === 'bank' || !isNoiseName(poi.name))

    // 同小区多地块按名称去重，保留地址更长的一条
    const byName = new Map<string, Poi>()
    for (const poi of pois) {
      const key = poi.type === 'community' ? `c:${poi.name}` : poi.id
      const existing = byName.get(key)
      if (!existing) {
        byName.set(key, poi)
        continue
      }
      if (existing.type === 'community' && poi.type === 'community') {
        if ((poi.address?.length ?? 0) > (existing.address?.length ?? 0)) byName.set(key, poi)
      }
    }
    cache = [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
    return cache
  })()
  return loading
}

export interface QueryBounds {
  west: number
  south: number
  east: number
  north: number
}

export interface QueryEvent {
  keyword?: string
  district?: string
  types?: PoiType[]
  bounds?: QueryBounds
  minPrice?: number
  maxPrice?: number
  minYear?: number
  maxYear?: number
}

/** 记录查询行为到后端 query_log（复用 /pois，size=1），失败静默 */
export async function recordQuery(event: QueryEvent): Promise<void> {
  if (!(await isServerMode())) return
  const params = new URLSearchParams({ size: '1' })
  const keyword = event.keyword?.trim()
  if (keyword) params.set('keyword', keyword)
  if (event.district && event.district !== '全部区域') params.set('district', event.district)
  if (event.types?.length) params.set('types', event.types.join(','))

  const bounds = event.bounds ?? districtBounds(event.district)
  if (bounds) {
    params.set('west', String(bounds.west))
    params.set('south', String(bounds.south))
    params.set('east', String(bounds.east))
    params.set('north', String(bounds.north))
  }
  if (event.minPrice !== undefined) params.set('minPrice', String(event.minPrice))
  if (event.maxPrice !== undefined) params.set('maxPrice', String(event.maxPrice))
  if (event.minYear !== undefined) params.set('minYear', String(event.minYear))
  if (event.maxYear !== undefined) params.set('maxYear', String(event.maxYear))

  try {
    await apiRequest<unknown>(`/pois?${params.toString()}`)
  } catch {
    // 埋点失败静默
  }
}

function districtBounds(district?: string): QueryBounds | undefined {
  if (!district || district === '全部区域') return undefined
  const anchor = DISTRICT_ANCHORS.find((item) => item.name === district)
  if (!anchor) return undefined
  const span = 0.02
  return {
    west: anchor.lng - span,
    south: anchor.lat - span,
    east: anchor.lng + span,
    north: anchor.lat + span,
  }
}

/** 本地全量检索，最多返回 limit 条 */
export async function searchPois(keyword: string, limit = 8): Promise<Poi[]> {
  const term = keyword.trim().toLowerCase()
  if (!term) return []
  const all = await loadPois()
  return all
    .filter((poi) => `${poi.name} ${poi.address} ${poi.district}`.toLowerCase().includes(term))
    .slice(0, limit)
}

export interface QueryOptions {
  filters: Filters
  bounds?: { north: number; south: number; east: number; west: number } | null
  sort?: 'quality' | 'name' | 'priceAsc' | 'priceDesc' | 'yearDesc' | 'yearAsc' | 'default'
  page?: number
  pageSize?: number
}

/** 同一品牌最多连续 maxRun 条 */
function diversifyBrands(list: Poi[], maxRun = 2): Poi[] {
  const brandOf = (poi: Poi): string => (poi.type === 'bank' ? poi.brand || '' : '')
  const out = list.slice()
  let runBrand = ''
  let runCount = 0
  for (let i = 0; i < out.length; i += 1) {
    const brand = brandOf(out[i]!)
    if (brand && brand === runBrand) {
      runCount += 1
      if (runCount > maxRun) {
        const swapAt = out.findIndex((item, j) => j > i && brandOf(item) !== brand)
        if (swapAt > i) {
          const [moved] = out.splice(swapAt, 1)
          out.splice(i, 0, moved!)
          runBrand = brandOf(out[i]!)
          runCount = 1
        }
      }
    } else {
      runBrand = brand
      runCount = brand ? 1 : 0
    }
  }
  return out
}
/** 数据完整度加权分（与后端 quality_score 口径一致） */
function qualityScore(poi: Poi): number {
  if (poi.type === 'bank') {
    return (
      (poi.address ? 2 : 0) + (poi.phone ? 1 : 0) + (poi.openingHours ? 1 : 0) + (poi.brand ? 1 : 0)
    )
  }
  return (
    (poi.address ? 2 : 0) +
    (poi.avgPrice ? 2 : 0) +
    (poi.builtYear ? 1 : 0) +
    (poi.propertyFee ? 1 : 0) +
    (poi.developer ? 1 : 0) +
    (poi.rentDc || poi.rentGc || poi.rentDmd ? 1 : 0)
  )
}
const CLOSED = '(?:不营业|休业|休息|停业|闭店)'

/** 统一全角冒号与空白，便于匹配「周六：不营业」这类真实写法。 */
function normalizeOpeningHours(openingHours: string | undefined): string {
  return (openingHours ?? '').replace(/：/g, ':').replace(/\s+/g, ' ').trim()
}

/** 对私/对公常分成两段；任一段周末营业即视为周末营业。 */
function businessSections(text: string): string[] {
  const sections = text
    .split(/(?=\[对私\]|\[对公\]|(?:对私|个人业务|对公业务|对公)\s*:)/)
    .map((item) => item.trim())
    .filter(Boolean)
  return sections.length ? sections : [text]
}

function weekendOpenInSection(text: string): boolean {
  if (new RegExp(`(?:周末|双休日)\\s*:?\\s*${CLOSED}`).test(text)) return false
  if (new RegExp(`周六\\s*[、和及/]?\\s*周日\\s*:?\\s*${CLOSED}`).test(text)) return false

  const allDay = /周一至周日|每日|全年无休|七天|7天|24小时|7[×xX*]24/.test(text)
  const saturdayClosed = new RegExp(`周六\\s*:?\\s*${CLOSED}`).test(text)
  const sundayClosed = new RegExp(`周日\\s*:?\\s*${CLOSED}`).test(text)
  const weekendMention = /周末/.test(text)

  const saturdayOpen = !saturdayClosed && (allDay || weekendMention || /周六/.test(text))
  const sundayOpen = !sundayClosed && (allDay || weekendMention || /周日/.test(text))
  return saturdayOpen || sundayOpen
}

/** 营业时间文本是否包含周末营业信号；空值不作为“营业”。 */
export function isWeekendOpen(openingHours: string | undefined): boolean {
  const text = normalizeOpeningHours(openingHours)
  if (!text) return false
  return businessSections(text).some(weekendOpenInSection)
}

function holidayOpenInSection(text: string): boolean {
  if (new RegExp(`(?:节假日|法定假日|法定节假日)\\s*:?\\s*${CLOSED}`).test(text)) return false
  if (/节假日|法定假日|法定节假日/.test(text)) return true
  return /每日|全年无休|24小时|7[×xX*]24/.test(text)
}

/** 营业时间文本是否包含节假日营业信号；空值不作为“营业”。 */
export function isHolidayOpen(openingHours: string | undefined): boolean {
  const text = normalizeOpeningHours(openingHours)
  if (!text) return false
  return businessSections(text).some(holidayOpenInSection)
}

function bankMatchesBrand(poi: BankPoi, brand: string): boolean {
  const needle = brand.trim().toLowerCase()
  if (!needle) return true
  const value = (poi.brand ?? '').trim().toLowerCase()
  const name = (poi.name ?? '').trim().toLowerCase()
  if (value && (value.includes(needle) || needle.includes(value))) return true
  return name.includes(needle)
}

function bankMatchesService(poi: BankPoi, service: string): boolean {
  const target = service.trim().toLowerCase()
  if (!target) return true
  if (target === '自助' && poi.branchType === 'atm') return true
  const values = (poi.serviceTypes ?? '')
    .split(/[,，、;；\s]+/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
  return values.includes(target)
}

export function filterPois(pois: Poi[], options: QueryOptions): Poi[] {
  const { filters, bounds, sort = 'default' } = options
  const keyword = filters.keyword.trim().toLowerCase()
  const minPrice = filters.priceRange?.[0] ?? null
  const maxPrice = filters.priceRange?.[1] ?? null
  const minYear = filters.yearRange?.[0] ?? null
  const maxYear = filters.yearRange?.[1] ?? null

  const result = pois.filter((poi) => {
    // 关键词搜索跨图层
    if (!keyword && !filters.layers.includes(poi.type)) return false
    if (filters.district !== '全部区域' && poi.district !== filters.district) return false
    if (bounds) {
      if (poi.lat > bounds.north || poi.lat < bounds.south) return false
      if (poi.lng > bounds.east || poi.lng < bounds.west) return false
    }
    if (keyword) {
      const haystack = `${poi.name} ${poi.address}`.toLowerCase()
      if (!haystack.includes(keyword)) return false
    }
    if (poi.type === 'bank') {
      if (filters.branchType !== 'all' && poi.branchType !== filters.branchType) return false
      if (filters.brand && !bankMatchesBrand(poi, filters.brand)) return false
      for (const service of filters.serviceTypes ?? []) {
        if (!bankMatchesService(poi, service)) return false
      }
      if (filters.weekendOnly && !isWeekendOpen(poi.openingHours)) return false
      if (filters.holidayOnly && !isHolidayOpen(poi.openingHours)) return false
    }
    if (poi.type === 'community') {
      if (minPrice !== null && (poi.avgPrice === null || poi.avgPrice < minPrice)) return false
      if (maxPrice !== null && (poi.avgPrice === null || poi.avgPrice > maxPrice)) return false
      if (minYear !== null && (poi.builtYear === null || poi.builtYear < minYear)) return false
      if (maxYear !== null && (poi.builtYear === null || poi.builtYear > maxYear)) return false
    }
    return true
  })

  if (sort === 'name') result.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
  if (sort === 'default' || sort === 'quality') {
    // 默认按数据完整度排序
    result.sort((a, b) => {
      const diff = qualityScore(b) - qualityScore(a)
      return diff !== 0 ? diff : a.name.localeCompare(b.name, 'zh-CN')
    })
    return diversifyBrands(result, 2)
  }
  if (sort === 'priceAsc' || sort === 'priceDesc') {
    const dir = sort === 'priceAsc' ? 1 : -1
    result.sort((a, b) => {
      const av = a.type === 'community' ? (a.avgPrice ?? -1) : -1
      const bv = b.type === 'community' ? (b.avgPrice ?? -1) : -1
      return (av - bv) * dir
    })
  }
  if (sort === 'yearAsc' || sort === 'yearDesc') {
    const dir = sort === 'yearAsc' ? 1 : -1
    result.sort((a, b) => {
      const av = a.type === 'community' ? (a.builtYear ?? 0) : 0
      const bv = b.type === 'community' ? (b.builtYear ?? 0) : 0
      return (av - bv) * dir
    })
  }
  return result
}

export function paginate<T>(items: T[], page = 1, pageSize = 20): { items: T[]; total: number } {
  const start = (page - 1) * pageSize
  return { items: items.slice(start, start + pageSize), total: items.length }
}

export interface NearbyItem {
  poi: Poi
  distance: number
}

export function nearby(
  pois: Poi[],
  center: { lng: number; lat: number },
  radiusMeters: number,
  types: PoiType[] = ['bank'],
  branchType: 'all' | BranchType = 'all',
): NearbyItem[] {
  return pois
    .filter((poi) => types.includes(poi.type))
    .filter((poi) =>
      branchType === 'all' ? true : poi.type === 'bank' && poi.branchType === branchType,
    )
    .map((poi) => ({ poi, distance: distanceMeters(center, poi) }))
    .filter((item) => item.distance <= radiusMeters)
    .sort((a, b) => a.distance - b.distance)
}

export interface Stats {
  total: number
  bank: number
  atm: number
  branch: number
  community: number
  districts: number
  brands: Array<{ label: string; value: number }>
  /** 区域维度：每区银行数与小区数 */
  byDistrict: Array<{ label: string; bank: number; community: number }>
  priceBuckets: Array<{ label: string; value: number }>
  /** 小区总数与有官方参考价的数量，价格分布样本口径 */
  priceSample?: { total: number; real_count: number }
  gridTop: Array<{ label: string; value: number; lng: number; lat: number }>
}

export function buildStats(pois: Poi[]): Stats {
  const banks = pois.filter((p) => p.type === 'bank')
  const communities = pois.filter((p) => p.type === 'community')
  const atm = banks.filter((p) => p.branchType === 'atm').length

  const brandMap = new Map<string, number>()
  for (const bank of banks) {
    const key = bank.brand || bank.name.slice(0, 4) || '其他'
    brandMap.set(key, (brandMap.get(key) ?? 0) + 1)
  }
  const brands = [...brandMap.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8)

  const buckets = [
    { label: '< 5 万', min: 0, max: 50000 },
    { label: '5–7 万', min: 50000, max: 70000 },
    { label: '7–9 万', min: 70000, max: 90000 },
    { label: '9–11 万', min: 90000, max: 110000 },
    { label: '≥ 11 万', min: 110000, max: Number.POSITIVE_INFINITY },
  ]
  const priceBuckets = buckets.map((bucket) => ({
    label: bucket.label,
    value: communities.filter(
      (c) => c.avgPrice !== null && c.avgPrice >= bucket.min && c.avgPrice < bucket.max,
    ).length,
  }))

  // 0.02° 网格做「银行密度」排行（约 2.2km × 2.2km）
  const grid = new Map<string, { count: number; lng: number; lat: number }>()
  for (const bank of banks) {
    const gx = Math.floor(bank.lng / 0.02)
    const gy = Math.floor(bank.lat / 0.02)
    const key = `${gx}:${gy}`
    const cell = grid.get(key) ?? {
      count: 0,
      lng: (gx + 0.5) * 0.02,
      lat: (gy + 0.5) * 0.02,
    }
    cell.count += 1
    grid.set(key, cell)
  }
  const gridTop = [...grid.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)
    .map((cell) => ({
      label: `${cell.lng.toFixed(2)}, ${cell.lat.toFixed(2)}`,
      value: cell.count,
      lng: cell.lng,
      lat: cell.lat,
    }))

  // 区域维度：每区银行数 / 小区数
  const districtMap = new Map<string, { bank: number; community: number }>()
  for (const poi of pois) {
    if (!poi.district) continue
    const entry = districtMap.get(poi.district) ?? { bank: 0, community: 0 }
    if (poi.type === 'bank') entry.bank += 1
    else entry.community += 1
    districtMap.set(poi.district, entry)
  }
  const byDistrict = [...districtMap.entries()]
    .map(([label, value]) => ({ label, bank: value.bank, community: value.community }))
    .sort((a, b) => b.bank - a.bank || b.community - a.community)

  return {
    total: pois.length,
    bank: banks.length,
    atm,
    branch: banks.length - atm,
    community: communities.length,
    districts: new Set(pois.map((p) => p.district)).size,
    brands,
    byDistrict,
    priceBuckets,
    gridTop,
  }
}

export interface FeedbackPayload {
  poiType: PoiType
  poiId: string
  poiName: string
  type: 'error' | 'closed' | 'add'
  field: string
  newValue: string
  description: string
  contact: string
}

export interface FeedbackRecord extends FeedbackPayload {
  code: string
  status: 'pending' | 'auto_applied'
  createdAt: string
}

const feedbackStore: FeedbackRecord[] = []

export async function submitFeedback(payload: FeedbackPayload): Promise<FeedbackRecord> {
  if (await isServerMode()) {
    try {
      const result = await postFeedback(payload)
      const record: FeedbackRecord = {
        ...payload,
        code: result.code,
        status: result.status === 'pending' ? 'pending' : 'auto_applied',
        createdAt: new Date().toISOString(),
      }
      feedbackStore.unshift(record)
      saveFeedbackRecord(record)
      return record
    } catch {
      // 后端异常时退回本地记录
    }
  }

  const seq = String(feedbackStore.length + 1).padStart(4, '0')
  const record: FeedbackRecord = {
    ...payload,
    code: `FB${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${seq}`,
    status: payload.type === 'add' ? 'pending' : 'auto_applied',
    createdAt: new Date().toISOString(),
  }
  feedbackStore.unshift(record)
  await new Promise((resolve) => setTimeout(resolve, 260))
  saveFeedbackRecord(record)
  return record
}

export async function listFeedback(): Promise<FeedbackRecord[]> {
  return [...feedbackStore]
}

/** 后端统计接口，失败返回 null，调用方本地兜底 */
export async function statsFromServer(): Promise<Stats | null> {
  if (demoDataMode) {
    const res = await fetch(`${import.meta.env.BASE_URL}demo-data/stats.json`).catch(() => null)
    if (!res?.ok) return null
    return (await res.json()) as Stats
  }
  if (!(await isServerMode())) return null
  try {
    const remote = await fetchStatsRemote()
    // JDBC SUM() 返回字符串，统一转数字
    return {
      ...remote,
      brands: remote.brands ?? [],
      priceBuckets: remote.priceBuckets ?? [],
      gridTop: remote.gridTop ?? [],
      byDistrict: (remote.byDistrict ?? []).map((item) => ({
        label: item.label,
        bank: Number(item.bank) || 0,
        community: Number(item.community) || 0,
      })),
    }
  } catch {
    return null
  }
}

/** 字段级来源：仅后端在线时可用，离线返回 null */
export async function fieldSourcesFromServer(poi: Poi): Promise<FieldSource[] | null> {
  if (!(await isServerMode())) return null
  try {
    return await fetchFieldSources(poi.id)
  } catch {
    return null
  }
}
/** 后端球面距离查询，失败返回 null，调用方本地兜底 */
export async function nearbyFromServer(
  poi: Poi,
  radius: number,
  branchType: 'all' | BranchType = 'all',
): Promise<NearbyItem[] | null> {
  if (!(await isServerMode())) return null
  try {
    return await fetchNearbyRemote(poi.lng, poi.lat, radius, branchType)
  } catch {
    return null
  }
}

/**
 * L2 实时层（ADR-0001）：仅展示、不落库；无 Key 时降级为本地库数据。
 */
export interface LiveResult {
  enabled: boolean
  reason?: string
  items?: Array<{ name: string; address: string; lng: number; lat: number; distance: number }>
}

export async function liveNearby(): Promise<LiveResult> {
  return {
    enabled: false,
    reason: '未配置高德 Key：实时层已降级，当前仅展示本地库数据（符合 L2 仅展示约束）',
  }
}

/** 存量住宅用地（宗地级，政府开放数据） */
export interface LandParcel {
  id: string
  districtStreet: string
  location: string
  areaHa: number | null
  housingType: string
  buildStatus: string
  developer: string
  projectName: string
  supplyDate: string | null
}

export async function fetchLandParcels(
  district = '',
  limit = 100,
): Promise<{ total: number; items: LandParcel[] }> {
  const params = new URLSearchParams({ limit: String(limit) })
  if (district) params.set('district', district)
  const data = await apiRequest<{
    total: number
    items: Array<Record<string, unknown>>
  }>(`/land-parcels?${params.toString()}`)
  return {
    total: data.total ?? 0,
    items: (data.items ?? []).map((row) => ({
      id: String(row.id ?? ''),
      districtStreet: String(row.district_street ?? ''),
      location: String(row.location ?? ''),
      areaHa: row.area_ha === null || row.area_ha === undefined ? null : Number(row.area_ha),
      housingType: String(row.housing_type ?? ''),
      buildStatus: String(row.build_status ?? ''),
      developer: String(row.developer ?? ''),
      projectName: String(row.project_name ?? ''),
      supplyDate: row.supply_date ? String(row.supply_date) : null,
    })),
  }
}

/** 最近的 N 家银行（小区详情用） */
export interface NearestBank {
  id: string
  name: string
  brand: string
  address: string
  branchType: string
  distance: number
}

export async function fetchNearestBanks(id: string, limit = 3): Promise<NearestBank[]> {
  const data = await apiRequest<{ items: NearestBank[] }>(
    `/pois/${encodeURIComponent(id)}/nearest-banks?limit=${limit}`,
  )
  return data.items ?? []
}

/** 待定位小区（有名称地址、缺坐标） */
export interface PendingCommunity {
  id: string
  name: string
  address: string
  district: string
  street: string
  attribute: string
  /** 官方成交参考价 */
  avg_price?: number | null
}

export async function fetchCommunityPending(params: {
  district?: string
  keyword?: string
  page?: number
  size?: number
}): Promise<{ total: number; page: number; size: number; items: PendingCommunity[] }> {
  const query = new URLSearchParams({
    page: String(params.page ?? 1),
    size: String(params.size ?? 20),
  })
  if (params.district) query.set('district', params.district)
  if (params.keyword) query.set('keyword', params.keyword)
  const data = await apiRequest<{
    total: number
    page: number
    size: number
    items: Array<Record<string, unknown>>
  }>(`/community-pending?${query.toString()}`)
  return {
    total: data.total ?? 0,
    page: data.page ?? 1,
    size: data.size ?? 20,
    items: (data.items ?? []).map((row) => ({
      id: String(row.id ?? ''),
      name: String(row.name ?? ''),
      address: String(row.address ?? ''),
      district: String(row.district ?? ''),
      street: String(row.street ?? ''),
      attribute: String(row.attribute ?? ''),
    })),
  }
}

/** 银行网点周边小区 */
export interface NearbyCommunity {
  id: string
  name: string
  address: string
  district: string
  distance: number
  avgPrice: number | null
  builtYear: number | null
}

export async function fetchNearbyCommunities(
  id: string,
  radius = 1000,
  limit = 5,
): Promise<NearbyCommunity[]> {
  const data = await apiRequest<{ items: NearbyCommunity[] }>(
    `/pois/${encodeURIComponent(id)}/nearby-communities?radius=${radius}&limit=${limit}`,
  )
  return data.items ?? []
}
