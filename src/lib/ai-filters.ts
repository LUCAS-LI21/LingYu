import type { AiNumericRange, AiQueryFilters } from '@/api/ai'
import type { Filters } from '@/types/poi'

const PRICE_FLOOR = 0
const PRICE_CEILING = 999_999
const YEAR_FLOOR = 1990
const YEAR_CEILING = 2030

/** 服务端是否识别出至少一个条件。 */
export function hasAnyAiFilter(filters: AiQueryFilters | null | undefined): boolean {
  if (!filters) return false
  return Boolean(
    filters.district ||
    filters.brand ||
    filters.branchType ||
    filters.serviceTypes?.length ||
    filters.openingHours?.weekend ||
    filters.openingHours?.holiday ||
    filters.priceRange ||
    filters.yearRange,
  )
}

function toRange(
  range: AiNumericRange | null | undefined,
  floor: number,
  ceiling: number,
): [number, number] | null {
  if (!range) return null
  const min = range.min === null || range.min === undefined ? floor : Number(range.min)
  const max = range.max === null || range.max === undefined ? ceiling : Number(range.max)
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null
  return [Math.min(min, max), Math.max(min, max)]
}

/**
 * 把 AI 条件覆盖到现有筛选：AI 没给的 AI 专属字段回到“不限”，
 * 图层按条件涉及银行还是小区自动切换；普通关键词清空，避免与一句话查询冲突。
 */
export function applyAiFilters(current: Filters, ai: AiQueryFilters): Filters {
  const bankConditions = Boolean(
    ai.brand ||
    ai.branchType ||
    ai.serviceTypes?.length ||
    ai.openingHours?.weekend ||
    ai.openingHours?.holiday,
  )
  const communityConditions = Boolean(ai.priceRange || ai.yearRange)

  let layers = current.layers
  if (bankConditions && communityConditions) layers = ['bank', 'community']
  else if (bankConditions) layers = ['bank']
  else if (communityConditions) layers = ['community']

  return {
    ...current,
    layers,
    keyword: '',
    district: ai.district || '全部区域',
    brand: ai.brand || '',
    serviceTypes: [...new Set(ai.serviceTypes ?? [])],
    weekendOnly: Boolean(ai.openingHours?.weekend),
    holidayOnly: Boolean(ai.openingHours?.holiday),
    priceRange: toRange(ai.priceRange, PRICE_FLOOR, PRICE_CEILING),
    yearRange: toRange(ai.yearRange, YEAR_FLOOR, YEAR_CEILING),
    branchType: ai.branchType || (bankConditions ? 'branch' : current.branchType),
  }
}
