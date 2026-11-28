<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'

import AmapCanvas from '@/components/AmapCanvas.vue'
import LeafletCanvas from '@/components/LeafletCanvas.vue'
import { resolveMapEngine, type MapEngine } from '@/lib/map-engine'
import type { Poi } from '@/types/poi'

const props = defineProps<{
  pois: Poi[]
  selectedId?: string | null
  /** 底图：浅灰（默认）/ 彩色 / 卫星 */
  baseMap?: 'light' | 'color' | 'satellite'
  /** 开场动画：远视角起步，由 MapIntro 汇合后飞入深圳 */
  cinematic?: boolean
}>()

const emit = defineEmits<{
  (e: 'select', poi: Poi): void
  (e: 'nearby', poi: Poi): void
  (e: 'bounds', bounds: { north: number; south: number; east: number; west: number }): void
  (e: 'introDone'): void
}>()

interface MapEngineHandle {
  beginZoom(): void
  finishIntro(): void
  focusOn(lng: number, lat: number, zoom?: number): void
  fitAll(): void
  zoomIn(): void
  zoomOut(): void
  startBox(): void
  stopBox(): void
}

const engineDecision = resolveMapEngine(
  import.meta.env.VITE_MAP_ENGINE,
  import.meta.env.VITE_AMAP_KEY,
)

const activeEngine = ref<MapEngine>(engineDecision.engine)
const fallbackReason = ref<'missing-key' | 'sdk-error' | null>(engineDecision.fallback)
const amapLoading = ref(activeEngine.value === 'amap')
const currentBaseMap = ref<'light' | 'color' | 'satellite'>(props.baseMap ?? 'light')
const engineRef = ref<MapEngineHandle | null>(null)

let pendingIntro = false

function onAmapReady(): void {
  amapLoading.value = false
}

function onAmapFallback(): void {
  if (activeEngine.value === 'leaflet') return
  activeEngine.value = 'leaflet'
  fallbackReason.value = 'sdk-error'
  amapLoading.value = false
  engineRef.value = null
  // 开场动画已请求但高德没起来时，让新挂载的 Leaflet 继续完成飞入
  void nextTick(() => {
    requestAnimationFrame(() => {
      if (pendingIntro) engineRef.value?.beginZoom()
      else engineRef.value?.finishIntro()
    })
  })
}

function forwardSelect(poi: Poi): void {
  emit('select', poi)
}

function forwardNearby(poi: Poi): void {
  emit('nearby', poi)
}

function forwardBounds(bounds: { north: number; south: number; east: number; west: number }): void {
  emit('bounds', bounds)
}

function forwardIntroDone(): void {
  emit('introDone')
}

watch(
  () => props.baseMap,
  (kind) => {
    currentBaseMap.value = kind ?? 'light'
  },
)

defineExpose({
  beginZoom() {
    pendingIntro = true
    engineRef.value?.beginZoom()
  },
  finishIntro() {
    pendingIntro = false
    engineRef.value?.finishIntro()
  },
  focusOn(lng: number, lat: number, zoom = 16) {
    engineRef.value?.focusOn(lng, lat, zoom)
  },
  fitAll() {
    engineRef.value?.fitAll()
  },
  zoomIn() {
    engineRef.value?.zoomIn()
  },
  zoomOut() {
    engineRef.value?.zoomOut()
  },
  startBox() {
    engineRef.value?.startBox()
  },
  stopBox() {
    engineRef.value?.stopBox()
  },
})
</script>

<template>
  <div
    class="relative h-full w-full"
    data-testid="map-canvas"
    :data-map-engine="activeEngine"
    :data-basemap="`basemap-${currentBaseMap}`"
    :data-map-fallback="fallbackReason ?? undefined"
  >
    <AmapCanvas
      v-if="activeEngine === 'amap'"
      ref="engineRef"
      :pois="pois"
      :selected-id="selectedId"
      :base-map="baseMap"
      :cinematic="cinematic"
      @select="forwardSelect"
      @nearby="forwardNearby"
      @bounds="forwardBounds"
      @intro-done="forwardIntroDone"
      @ready="onAmapReady"
      @fallback="onAmapFallback"
    />
    <LeafletCanvas
      v-else
      ref="engineRef"
      :pois="pois"
      :selected-id="selectedId"
      :base-map="baseMap"
      :cinematic="cinematic"
      @select="forwardSelect"
      @nearby="forwardNearby"
      @bounds="forwardBounds"
      @intro-done="forwardIntroDone"
    />

    <div
      v-if="amapLoading"
      class="pointer-events-none absolute left-1/2 top-1/2 z-[600] -translate-x-1/2 -translate-y-1/2 rounded-full border border-line bg-surface/95 px-4 py-2 text-xs text-ink-500 shadow-card"
      role="status"
    >
      正在加载高德地图…
    </div>

    <div
      v-if="fallbackReason"
      class="pointer-events-none absolute left-1/2 top-20 z-[700] -translate-x-1/2 whitespace-nowrap rounded-full border border-amber-500/40 bg-amber-50/95 px-3 py-1.5 text-xs text-amber-600 shadow-card"
      data-testid="map-fallback-banner"
      role="status"
    >
      当前为备用底图（高德地图未加载）
    </div>
  </div>
</template>
