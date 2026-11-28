import { describe, expect, it } from 'vitest'

import { AMAP_LOAD_TIMEOUT_MS, resolveMapEngine } from '@/lib/map-engine'

describe('地图引擎选择', () => {
  it('未配置 VITE_MAP_ENGINE 时默认高德', () => {
    expect(resolveMapEngine(undefined, 'demo-key')).toEqual({
      engine: 'amap',
      requested: 'amap',
      fallback: null,
    })
  })

  it('高德 Key 缺失或为空白时降级 Leaflet，并标记原因', () => {
    expect(resolveMapEngine(undefined, undefined)).toEqual({
      engine: 'leaflet',
      requested: 'amap',
      fallback: 'missing-key',
    })
    expect(resolveMapEngine('amap', '   ')).toEqual({
      engine: 'leaflet',
      requested: 'amap',
      fallback: 'missing-key',
    })
  })

  it('显式 leaflet 时即使有 Key 也使用 Leaflet，且不提示降级', () => {
    expect(resolveMapEngine('leaflet', 'demo-key')).toEqual({
      engine: 'leaflet',
      requested: 'leaflet',
      fallback: null,
    })
  })

  it('大小写/空白不敏感，未知值按默认高德处理', () => {
    expect(resolveMapEngine(' LEAFLET ', 'demo-key').engine).toBe('leaflet')
    expect(resolveMapEngine('amap', 'demo-key').engine).toBe('amap')
    expect(resolveMapEngine('baidu', 'demo-key')).toMatchObject({
      engine: 'amap',
      requested: 'amap',
    })
  })

  it('SDK 加载超时留出足够时间但不至于长时间白屏', () => {
    expect(AMAP_LOAD_TIMEOUT_MS).toBeGreaterThanOrEqual(5_000)
    expect(AMAP_LOAD_TIMEOUT_MS).toBeLessThanOrEqual(10_000)
  })
})
