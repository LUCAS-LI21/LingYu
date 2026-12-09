import { describe, expect, it } from 'vitest'

import { applyAiFilters, hasAnyAiFilter } from '@/lib/ai-filters'
import { DEFAULT_FILTERS } from '@/types/poi'

describe('applyAiFilters', () => {
  it('银行条件切换银行图层并覆盖 AI 专属字段', () => {
    const next = applyAiFilters(DEFAULT_FILTERS, {
      district: '福田区',
      brand: '中国建设银行',
      branchType: 'atm',
      serviceTypes: ['保管箱'],
      openingHours: { weekend: true, holiday: false },
    })

    expect(next.layers).toEqual(['bank'])
    expect(next.keyword).toBe('')
    expect(next.district).toBe('福田区')
    expect(next.brand).toBe('中国建设银行')
    expect(next.branchType).toBe('atm')
    expect(next.serviceTypes).toEqual(['保管箱'])
    expect(next.weekendOnly).toBe(true)
    expect(next.holidayOnly).toBe(false)
  })

  it('小区价格与年份条件切换小区图层并补齐区间边界', () => {
    const next = applyAiFilters(DEFAULT_FILTERS, {
      priceRange: { max: 50_000 },
      yearRange: { min: 2015 },
    })

    expect(next.layers).toEqual(['community'])
    expect(next.priceRange).toEqual([0, 50_000])
    expect(next.yearRange).toEqual([2015, 2030])
  })

  it('银行与小区条件同时出现时保留两个图层', () => {
    const next = applyAiFilters(DEFAULT_FILTERS, {
      brand: '招商银行',
      priceRange: { min: 50_000, max: 70_000 },
    })

    expect(next.layers).toEqual(['bank', 'community'])
    expect(next.branchType).toBe('branch')
  })

  it('空条件清理 AI 字段但保留普通筛选图层', () => {
    const next = applyAiFilters(
      {
        ...DEFAULT_FILTERS,
        layers: ['community'],
        district: '南山区',
        brand: '招商银行',
        serviceTypes: ['对公'],
        weekendOnly: true,
        priceRange: [0, 50000],
      },
      {},
    )

    expect(next.layers).toEqual(['community'])
    expect(next.district).toBe('全部区域')
    expect(next.brand).toBe('')
    expect(next.serviceTypes).toEqual([])
    expect(next.weekendOnly).toBe(false)
    expect(next.priceRange).toBeNull()
  })
})

describe('hasAnyAiFilter', () => {
  it('识别任意一个条件', () => {
    expect(hasAnyAiFilter(null)).toBe(false)
    expect(hasAnyAiFilter({})).toBe(false)
    expect(hasAnyAiFilter({ openingHours: { holiday: true } })).toBe(true)
    expect(hasAnyAiFilter({ serviceTypes: ['VIP'] })).toBe(true)
    expect(hasAnyAiFilter({ yearRange: { max: 2005 } })).toBe(true)
  })
})
