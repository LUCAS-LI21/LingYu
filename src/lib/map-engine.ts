/**
 * 地图引擎选择：默认高德 JS API 2.0；显式 leaflet 或无 Key 时退回 Leaflet + Esri。
 * 只读构建期环境变量，不在代码里硬编码 Key。
 */
export type MapEngine = 'amap' | 'leaflet'

export type MapFallbackReason = 'missing-key' | 'sdk-error' | null

export interface MapEngineDecision {
  /** 实际使用的引擎 */
  engine: MapEngine
  /** 配置期望的引擎（默认 amap） */
  requested: MapEngine
  /** 非空表示已降级 */
  fallback: MapFallbackReason
}

export function resolveMapEngine(
  rawEngine: string | undefined,
  amapKey: string | undefined,
): MapEngineDecision {
  const requested: MapEngine = rawEngine?.trim().toLowerCase() === 'leaflet' ? 'leaflet' : 'amap'
  if (requested === 'leaflet') {
    return { engine: 'leaflet', requested, fallback: null }
  }
  if (!amapKey?.trim()) {
    return { engine: 'leaflet', requested, fallback: 'missing-key' }
  }
  return { engine: 'amap', requested, fallback: null }
}

/** 高德 SDK 加载超时（毫秒）：超时按加载失败处理，交给 Leaflet 兜底。 */
export const AMAP_LOAD_TIMEOUT_MS = 8_000
