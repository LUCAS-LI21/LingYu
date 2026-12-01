import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import AiQueryBar from '@/components/AiQueryBar.vue'
import type { AiQueryResponse } from '@/api/ai'

const aiApi = vi.hoisted(() => ({ parseAiQuery: vi.fn() }))
vi.mock('@/api/ai', () => aiApi)

const ruleResponse: AiQueryResponse = {
  filters: {
    district: '福田区',
    brand: '中国建设银行',
    branchType: 'branch',
    serviceTypes: ['保管箱'],
    openingHours: { weekend: true, holiday: false },
  },
  explanation: '解析为：福田区 + 建设银行 + 保管箱 + 周末营业',
  confidence: 0.85,
  engine: 'rule',
  unsupported: [],
}

function mountBar() {
  return mount(AiQueryBar)
}

async function submit(wrapper: ReturnType<typeof mountBar>, text: string): Promise<void> {
  await wrapper.get('[data-testid="ai-query-input"]').setValue(text)
  await wrapper.get('form').trigger('submit')
  await flushPromises()
}

beforeEach(() => {
  aiApi.parseAiQuery.mockReset()
})

describe('AiQueryBar', () => {
  it('解析成功后展示条件 chip、规则标签并发出 apply', async () => {
    aiApi.parseAiQuery.mockResolvedValue(ruleResponse)
    const wrapper = mountBar()

    await submit(wrapper, '福田区周末营业、有保管箱的建行')

    expect(aiApi.parseAiQuery).toHaveBeenCalledWith('福田区周末营业、有保管箱的建行')
    expect(wrapper.get('[data-testid="ai-engine"]').text()).toContain('规则解析')
    expect(wrapper.get('[data-testid="ai-engine"]').text()).toContain('85%')
    expect(wrapper.get('[data-testid="ai-chip-district"]').text()).toContain('福田区')
    expect(wrapper.get('[data-testid="ai-chip-brand"]').text()).toContain('中国建设银行')
    expect(wrapper.get('[data-testid="ai-chip-service:保管箱"]').text()).toContain('保管箱')
    expect(wrapper.get('[data-testid="ai-chip-weekend"]').text()).toContain('周末营业')
    expect(wrapper.get('[data-testid="ai-explanation"]').text()).toContain('解析为')

    const emitted = wrapper.emitted('apply')
    expect(emitted).toHaveLength(1)
    expect(emitted?.[0]?.[0]).toEqual(ruleResponse.filters)
  })

  it('LLM 解析显示 AI 解析标签', async () => {
    aiApi.parseAiQuery.mockResolvedValue({ ...ruleResponse, engine: 'llm' })
    const wrapper = mountBar()

    await submit(wrapper, '帮我找南山的招行')

    expect(wrapper.get('[data-testid="ai-engine"]').text()).toContain('AI 解析')
  })

  it('失败时提示未理解且不发出 apply，保留原筛选', async () => {
    aiApi.parseAiQuery.mockRejectedValue(new Error('network'))
    const wrapper = mountBar()

    await submit(wrapper, '随便看看')

    expect(wrapper.get('[data-testid="ai-query-error"]').text()).toBe('没理解，已保留原筛选')
    expect(wrapper.emitted('apply')).toBeUndefined()
  })

  it('返回空条件时按未理解处理', async () => {
    aiApi.parseAiQuery.mockResolvedValue({
      ...ruleResponse,
      filters: {},
      confidence: 0,
      explanation: '未识别出可用的筛选条件',
    })
    const wrapper = mountBar()

    await submit(wrapper, '随便看看')

    expect(wrapper.get('[data-testid="ai-query-error"]').text()).toBe('没理解，已保留原筛选')
    expect(wrapper.emitted('apply')).toBeUndefined()
  })

  it('删除 chip 后重新应用条件', async () => {
    aiApi.parseAiQuery.mockResolvedValue(ruleResponse)
    const wrapper = mountBar()
    await submit(wrapper, '福田区建行')

    await wrapper
      .get('[data-testid="ai-chip-brand"] [data-testid="ai-chip-remove"]')
      .trigger('click')

    const emitted = wrapper.emitted('apply')
    expect(emitted?.at(-1)?.[0]).toMatchObject({ district: '福田区', brand: null })
  })

  it('调整面板可修改区域并重新应用', async () => {
    aiApi.parseAiQuery.mockResolvedValue(ruleResponse)
    const wrapper = mountBar()
    await submit(wrapper, '福田区建行')

    await wrapper.get('[data-testid="ai-edit"]').trigger('click')
    await wrapper.get('[data-testid="ai-edit-district"]').setValue('南山区')
    await wrapper.get('[data-testid="ai-edit-apply"]').trigger('click')

    const emitted = wrapper.emitted('apply')
    expect(emitted?.at(-1)?.[0]).toMatchObject({ district: '南山区' })
  })

  it('调整面板沿用当前 chip，不复活已删除条件', async () => {
    aiApi.parseAiQuery.mockResolvedValue(ruleResponse)
    const wrapper = mountBar()
    await submit(wrapper, '福田区建行')

    await wrapper
      .get('[data-testid="ai-chip-brand"] [data-testid="ai-chip-remove"]')
      .trigger('click')
    await wrapper.get('[data-testid="ai-edit"]').trigger('click')

    expect((wrapper.get('[data-testid="ai-edit-brand"]').element as HTMLInputElement).value).toBe(
      '',
    )
    await wrapper.get('[data-testid="ai-edit-apply"]').trigger('click')
    expect(wrapper.emitted('apply')?.at(-1)?.[0]).toMatchObject({ brand: null })
  })

  it('展示未识别条件，不与已识别条件混淆', async () => {
    aiApi.parseAiQuery.mockResolvedValue({
      ...ruleResponse,
      unsupported: ['附近', '评分'],
    })
    const wrapper = mountBar()

    await submit(wrapper, '附近评分高的建行')

    expect(wrapper.get('[data-testid="ai-unsupported"]').text()).toContain('附近 / 评分')
    expect(wrapper.get('[data-testid="ai-chip-brand"]').text()).toContain('中国建设银行')
  })
})
