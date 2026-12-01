import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import PoiCard from '@/components/PoiCard.vue'
import type { BankPoi } from '@/types/poi'

const bank = (over: Partial<BankPoi> = {}): BankPoi => ({
  id: 'b1',
  type: 'bank',
  name: '中国建设银行深圳八卦岭支行',
  address: '深圳市福田区八卦岭',
  lng: 114.05,
  lat: 22.54,
  district: '福田区',
  source: 'OpenStreetMap',
  license: 'ODbL',
  sourceLevel: 'L1',
  brand: '中国建设银行',
  branchType: 'branch',
  phone: '',
  openingHours: '周一至周五 09:00-17:00；周日 09:00-16:00',
  serviceTypes: '',
  ...over,
})

describe('PoiCard 营业时间展示', () => {
  it('周末筛选时只展示命中周末的营业片段', () => {
    const wrapper = mount(PoiCard, {
      props: { poi: bank(), openingFocus: 'weekend' },
    })

    expect(wrapper.text()).toContain('周日 09:00-16:00')
    expect(wrapper.text()).not.toContain('周一至周五')
  })

  it('默认展示完整营业时间', () => {
    const wrapper = mount(PoiCard, {
      props: { poi: bank() },
    })

    expect(wrapper.text()).toContain('周一至周五 09:00-17:00')
    expect(wrapper.text()).toContain('周日 09:00-16:00')
  })

  it('节假日筛选优先展示节假片段', () => {
    const wrapper = mount(PoiCard, {
      props: {
        poi: bank({ openingHours: '周一至周五 09:00-17:00；节假日 09:00-12:00' }),
        openingFocus: 'holiday',
      },
    })

    expect(wrapper.text()).toContain('节假日 09:00-12:00')
    expect(wrapper.text()).not.toContain('周一至周五')
  })
})
