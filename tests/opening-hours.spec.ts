import { describe, expect, it } from 'vitest'

import { filterPois, isHolidayOpen, isWeekendOpen } from '@/api/pois'
import { DEFAULT_FILTERS, type BankPoi } from '@/types/poi'

const bank = (id: string, openingHours: string): BankPoi => ({
  id,
  type: 'bank',
  name: `中国建设银行${id}`,
  address: '',
  lng: 114.05,
  lat: 22.54,
  district: '福田区',
  source: 'OpenStreetMap',
  license: 'ODbL',
  sourceLevel: 'L1',
  brand: '中国建设银行',
  branchType: 'branch',
  phone: '',
  openingHours,
  serviceTypes: '',
})

describe('周末营业识别', () => {
  it('纯工作日不算周末', () => {
    expect(isWeekendOpen('周一至周五 09:00-17:00')).toBe(false)
  })

  it('周日单独营业算周末', () => {
    expect(isWeekendOpen('周一至周五 09:00-17:00；周日 09:00-16:00')).toBe(true)
    expect(isWeekendOpen('工作日：9:00至17:00，周六：不营业；周日：9:00至16:00')).toBe(true)
  })

  it('冒号与休业写法能识别为不营业', () => {
    expect(isWeekendOpen('周末：不营业')).toBe(false)
    expect(isWeekendOpen('周一至周五 09:00-17:00；周日休业')).toBe(false)
    expect(isWeekendOpen('周六、周日不营业')).toBe(false)
  })

  it('对公与对私分段时，任一段周末营业即算营业', () => {
    const bothClosed =
      '[对私]周一至周五:09:00-17:00;周六:不营业;周日:不营业; [对公]周日:不营业;周六:不营业;周一至周五:09:00-17:00;'
    const privateOpen =
      '[对私]周一至周五:09:00-17:00;周六:09:30-16:00;周日:不营业; [对公]周日:不营业;周六:不营业;周一至周五:09:00-17:00;'
    expect(isWeekendOpen(bothClosed)).toBe(false)
    expect(isWeekendOpen(privateOpen)).toBe(true)
  })

  it('每日/周一至周日按周末营业处理', () => {
    expect(isWeekendOpen('周一至周日 09:00-17:00')).toBe(true)
    expect(isWeekendOpen('24小时自助银行')).toBe(true)
  })
})

describe('节假日营业识别', () => {
  it('明确不营业不算节假日', () => {
    expect(isHolidayOpen('节假日：不营业')).toBe(false)
    expect(isHolidayOpen('周一至周五 09:00-17:00；法定假日休息')).toBe(false)
  })

  it('明确节假时段算营业', () => {
    expect(isHolidayOpen('周一至周五 09:00-17:00；节假日 09:00-12:00')).toBe(true)
  })
})

describe('周末筛选结果', () => {
  it('排除周末不营业、保留周日营业', () => {
    const data = [
      bank('open', '周一至周五 09:00-17:00；周日 09:00-16:00'),
      bank('closed', '周一至周五 09:00-17:00；周日：不营业'),
    ]
    const result = filterPois(data, {
      filters: { ...DEFAULT_FILTERS, layers: ['bank'], branchType: 'all', weekendOnly: true },
    })
    expect(result.map((item) => item.id)).toEqual(['open'])
  })
})
