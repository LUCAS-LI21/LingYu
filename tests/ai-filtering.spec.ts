import { describe, expect, it } from 'vitest'

import { filterPois } from '@/api/pois'
import { DEFAULT_FILTERS, type BankPoi, type CommunityPoi, type Filters } from '@/types/poi'

const bank = (id: string, over: Partial<BankPoi> = {}): BankPoi => ({
  id,
  type: 'bank',
  name: '中国建设银行',
  address: '深南大道 1 号',
  lng: 114.05,
  lat: 22.54,
  district: '福田区',
  source: 'OpenStreetMap',
  license: 'ODbL',
  sourceLevel: 'L1',
  brand: '中国建设银行',
  branchType: 'branch',
  phone: '',
  openingHours: '',
  serviceTypes: '',
  ...over,
})

const community = (id: string, over: Partial<CommunityPoi> = {}): CommunityPoi => ({
  id,
  type: 'community',
  name: '万科金色家园',
  address: '',
  lng: 114.06,
  lat: 22.55,
  district: '福田区',
  source: 'OpenStreetMap',
  license: 'ODbL',
  sourceLevel: 'L1',
  builtYear: 2010,
  avgPrice: 80000,
  propertyFee: 4.5,
  ...over,
})

const filters = (over: Partial<Filters> = {}): Filters => ({
  ...DEFAULT_FILTERS,
  layers: ['bank'],
  branchType: 'all',
  ...over,
})

const banks = [
  bank('b1', {
    serviceTypes: '对公,保管箱',
    openingHours: '周一至周五 09:00-17:00；周六 09:00-16:00',
  }),
  bank('b2', {
    name: '中国工商银行',
    brand: '中国工商银行',
    serviceTypes: '对公',
    openingHours: '周一至周五 09:00-17:00',
  }),
  bank('b3', {
    branchType: 'atm',
    serviceTypes: '自助',
    openingHours: '',
  }),
]

describe('filterPois AI 扩展条件', () => {
  it('按品牌过滤银行', () => {
    expect(filterPois(banks, { filters: filters({ brand: '建设银行' }) }).map((p) => p.id)).toEqual(
      ['b1', 'b3'],
    )
  })

  it('按服务类型过滤，必须全部命中', () => {
    expect(
      filterPois(banks, { filters: filters({ serviceTypes: ['保管箱'] }) }).map((p) => p.id),
    ).toEqual(['b1'])
    expect(
      filterPois(banks, { filters: filters({ serviceTypes: ['对公'] }) })
        .map((p) => p.id)
        .sort(),
    ).toEqual(['b1', 'b2'])
    expect(
      filterPois(banks, {
        filters: filters({ serviceTypes: ['对公', '保管箱'] }),
      }).map((p) => p.id),
    ).toEqual(['b1'])
  })

  it('自助服务兼容 ATM；空营业时间不视为周末营业', () => {
    expect(
      filterPois(banks, { filters: filters({ serviceTypes: ['自助'] }) }).map((p) => p.id),
    ).toEqual(['b3'])
    expect(filterPois(banks, { filters: filters({ weekendOnly: true }) }).map((p) => p.id)).toEqual(
      ['b1'],
    )
  })

  it('节假日营业必须有明确文本', () => {
    expect(
      filterPois(
        [bank('b4', { openingHours: '周一至周日 09:00-17:00；节假日 09:00-12:00' }), ...banks],
        { filters: filters({ holidayOnly: true }) },
      ).map((p) => p.id),
    ).toEqual(['b4'])
  })

  it('品牌条件不影响小区图层', () => {
    const data = [...banks, community('c1')]
    expect(
      filterPois(data, {
        filters: filters({ layers: ['community'], brand: '中国建设银行' }),
      }).map((p) => p.id),
    ).toEqual(['c1'])
  })
})
