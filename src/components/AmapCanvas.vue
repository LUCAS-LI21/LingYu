<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { AMAP_LOAD_TIMEOUT_MS } from '@/lib/map-engine'
import { gcj02ToWgs84, wgs84ToGcj02 } from '@/lib/coords'
import type { Poi } from '@/types/poi'
import type {
  AMapApi,
  AMapBounds,
  AMapInfoWindow,
  AMapMap,
  AMapMarker,
  AMapMouseEvent,
  AMapOverlay,
  AMapRectangle,
} from '@/types/amap'

const props = defineProps<{
  pois: Poi[]
  selectedId?: string | null
  baseMap?: 'light' | 'color' | 'satellite'
  cinematic?: boolean
}>()

const emit = defineEmits<{
  (e: 'select', poi: Poi): void
  (e: 'nearby', poi: Poi): void
  (e: 'bounds', bounds: { north: number; south: number; east: number; west: number }): void
  (e: 'introDone'): void
  (e: 'ready'): void
  (e: 'fallback'): void
}>()

type BaseMapKind = 'light' | 'color' | 'satellite'
type LngLatTuple = [number, number]
type LoaderLike = { load?: (options: { key: string; version: string }) => Promise<unknown> }
type LoaderModule = LoaderLike & { default?: LoaderLike }

const container = ref<HTMLDivElement | null>(null)

let amap: AMapApi | null = null
let map: AMapMap | null = null
let infoWindow: AMapInfoWindow | null = null
let satelliteLayer: AMapOverlay | null = null
let roadNetLayer: AMapOverlay | null = null
let boxRect: AMapRectangle | null = null
let boxStart: LngLatTuple | null = null
let lastBoxPoint: LngLatTuple | null = null
let boxMode = false
let introMode = false
let introDoneEmitted = false
let startRequested = false
let introFallback: number | null = null
let renderTimer: number | null = null
let disposed = false

const rendered = new Map<string, AMapMarker>()

// 初始视野：福田中心区（WGS-84 存储，渲染前转 GCJ-02）
const SHENZHEN_WGS: LngLatTuple = [114.0579, 22.5412]
const SHENZHEN_GCJ = wgs84ToGcj02(SHENZHEN_WGS[0], SHENZHEN_WGS[1])
const INITIAL_ZOOM = 14

function withTimeout<T>(promise: Promise<T>, milliseconds: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('timeout')), milliseconds)
    promise.then(
      (value) => {
        window.clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        window.clearTimeout(timer)
        reject(error)
      },
    )
  })
}

/** 只用官方 loader 加载 JS API 2.0；Key 与安全密钥均来自环境变量。 */
async function loadSdk(): Promise<AMapApi> {
  const key = import.meta.env.VITE_AMAP_KEY?.trim()
  if (!key) throw new Error('missing-key')

  const securityCode = import.meta.env.VITE_AMAP_SECURITY_CODE?.trim()
  if (securityCode) {
    window._AMapSecurityConfig = { securityJsCode: securityCode }
  }

  const module = (await withTimeout(
    import('@amap/amap-jsapi-loader'),
    AMAP_LOAD_TIMEOUT_MS,
  )) as unknown as LoaderModule
  const loader = module.default ?? module
  if (typeof loader.load !== 'function') throw new Error('loader-unavailable')

  const sdk = await withTimeout(loader.load({ key, version: '2.0' }), AMAP_LOAD_TIMEOUT_MS)
  return sdk as AMapApi
}

function pinElement(poi: Poi, active: boolean): HTMLElement {
  const atmClass = poi.type === 'bank' && poi.branchType === 'atm' ? ' poi-pin--atm' : ''
  const element = document.createElement('span')
  element.className = `poi-pin poi-pin--${poi.type}${atmClass}${active ? ' is-active' : ''}`
  element.dataset.poiId = poi.id
  return element
}

function popupElement(poi: Poi): HTMLElement {
  const root = document.createElement('div')
  root.className = 'poi-popup'

  const title = document.createElement('div')
  title.className = 'poi-popup__title'
  title.textContent = poi.name

  const tag = poi.type === 'bank' ? (poi.branchType === 'atm' ? 'ATM' : '银行网点') : '小区'
  const extra =
    poi.type === 'bank'
      ? [poi.brand, poi.openingHours].filter(Boolean).join(' · ')
      : [
          poi.builtYear ? `${poi.builtYear} 年建成` : '',
          poi.avgPrice ? `${poi.avgPrice} 元/㎡` : '',
        ]
          .filter(Boolean)
          .join(' · ')

  const meta = document.createElement('div')
  meta.className = 'poi-popup__meta'
  meta.textContent = `${tag}${extra ? ` · ${extra}` : ''}`

  const address = document.createElement('div')
  address.className = 'poi-popup__meta'
  address.textContent = poi.address || poi.district

  const actions = document.createElement('div')
  actions.className = 'poi-popup__actions'

  const nearbyButton = document.createElement('button')
  nearbyButton.className = 'poi-popup__btn'
  nearbyButton.textContent = '周边 1km'
  nearbyButton.addEventListener('click', (event) => {
    event.stopPropagation()
    emit('nearby', poi)
  })

  const detailButton = document.createElement('button')
  detailButton.className = 'poi-popup__btn poi-popup__btn--primary'
  detailButton.textContent = '查看详情'
  detailButton.addEventListener('click', (event) => {
    event.stopPropagation()
    emit('select', poi)
  })

  actions.append(nearbyButton, detailButton)
  root.append(title, meta, address, actions)
  return root
}

function openPopup(poi: Poi, position: LngLatTuple): void {
  if (!map || !amap) return
  if (!infoWindow) {
    infoWindow = new amap.InfoWindow({
      offset: new amap.Pixel(0, -14),
      autoMove: true,
      closeWhenClickMap: true,
    })
  }
  infoWindow.setContent(popupElement(poi))
  infoWindow.open(map, position)
}

function scheduleRender(): void {
  if (renderTimer !== null) window.clearTimeout(renderTimer)
  renderTimer = window.setTimeout(() => {
    renderTimer = null
    renderMarkers()
  }, 160)
}

/** 只渲染当前视野内的点；渲染坐标统一 WGS-84 → GCJ-02。 */
function renderMarkers(): void {
  if (!map || !amap || introMode) return
  const bounds = map.getBounds()
  if (!bounds) return
  const next = new Map<string, AMapMarker>()

  for (const poi of props.pois) {
    const position = wgs84ToGcj02(poi.lng, poi.lat)
    const isSelected = poi.id === props.selectedId
    const inside = (() => {
      try {
        return bounds.contains(position)
      } catch {
        return false
      }
    })()
    if (!inside && !isSelected) continue

    let marker = rendered.get(poi.id)
    if (!marker) {
      marker = new amap.Marker({
        position,
        content: pinElement(poi, isSelected),
        offset: new amap.Pixel(-9, -9),
        title: poi.name,
        zIndex: isSelected ? 140 : 120,
      })
      marker.on('click', (event) => {
        event.originEvent?.stopPropagation()
        emit('select', poi)
        openPopup(poi, position)
      })
      map.add(marker)
    } else {
      marker.setPosition(position)
      marker.setContent(pinElement(poi, isSelected))
    }
    next.set(poi.id, marker)
  }

  for (const [id, marker] of rendered) {
    if (!next.has(id)) map.remove(marker)
  }
  rendered.clear()
  for (const [id, marker] of next) rendered.set(id, marker)
}

function styleFor(kind: BaseMapKind): string {
  return kind === 'light' ? 'amap://styles/whitesmoke' : 'amap://styles/normal'
}

/** 标准/浅灰/卫星切换只换图层或样式，不重建 Map，标记不会跳变。 */
function applyBaseMap(kind: BaseMapKind): void {
  if (!map || !amap) return
  if (kind === 'satellite') {
    if (!satelliteLayer) satelliteLayer = new amap.TileLayer.Satellite()
    if (!roadNetLayer) roadNetLayer = new amap.TileLayer.RoadNet()
    satelliteLayer.setMap(map)
    roadNetLayer.setMap(map)
  } else {
    satelliteLayer?.setMap(null)
    roadNetLayer?.setMap(null)
    map.setMapStyle(styleFor(kind))
  }
  container.value?.setAttribute('data-basemap', `basemap-${kind}`)
}

function clearBox(): void {
  if (boxRect && map) map.remove(boxRect)
  boxRect = null
  boxStart = null
  lastBoxPoint = null
}

function setBoxMode(enabled: boolean): void {
  boxMode = enabled
  container.value?.setAttribute('data-box-mode', enabled ? '1' : '0')
  if (!map) return
  if (enabled) infoWindow?.close()
  map.setStatus({ dragEnable: !enabled, doubleClickZoom: !enabled })
  container.value?.classList.toggle('cursor-crosshair', enabled)
  container.value?.classList.toggle('box-mode', enabled)
  if (!enabled) clearBox()
}

function handleMouseDown(event: AMapMouseEvent): void {
  if (!boxMode || !map || !amap) return
  boxStart = [event.lnglat.getLng(), event.lnglat.getLat()]
  lastBoxPoint = boxStart
  const bounds = new amap.Bounds(boxStart, boxStart)
  boxRect = new amap.Rectangle({
    bounds,
    strokeColor: '#2563eb',
    strokeWeight: 1.5,
    strokeOpacity: 1,
    fillColor: '#2563eb',
    fillOpacity: 0.08,
    strokeStyle: 'dashed',
    strokeDasharray: '4 4',
    zIndex: 150,
  })
  map.add(boxRect)
}

function handleMouseMove(event: AMapMouseEvent): void {
  if (!boxStart || !boxRect || !amap) return
  lastBoxPoint = [event.lnglat.getLng(), event.lnglat.getLat()]
  boxRect.setBounds(new amap.Bounds(boxStart, lastBoxPoint))
}

/** 结束框选：AMap 的 mouseup 偶尔会被矢量层吞掉，document 捕获阶段再兜一次。 */
function finishBox(end: LngLatTuple): void {
  if (!boxMode || !boxStart || !boxRect) return
  if (end[0] === boxStart[0] && end[1] === boxStart[1]) return

  const [southWestLng, southWestLat] = gcj02ToWgs84(
    Math.min(boxStart[0], end[0]),
    Math.min(boxStart[1], end[1]),
  )
  const [northEastLng, northEastLat] = gcj02ToWgs84(
    Math.max(boxStart[0], end[0]),
    Math.max(boxStart[1], end[1]),
  )
  emit('bounds', {
    north: Math.max(southWestLat, northEastLat),
    south: Math.min(southWestLat, northEastLat),
    east: Math.max(southWestLng, northEastLng),
    west: Math.min(southWestLng, northEastLng),
  })
  setBoxMode(false)
}

function handleMouseUp(event: AMapMouseEvent): void {
  finishBox([event.lnglat.getLng(), event.lnglat.getLat()])
}

function handleDocumentMouseUp(): void {
  if (!lastBoxPoint) return
  finishBox(lastBoxPoint)
}

function emitIntroDone(): void {
  if (introDoneEmitted) return
  introDoneEmitted = true
  emit('introDone')
}

function beginZoom(): void {
  startRequested = true
  if (!map) return
  if (!introMode) {
    emitIntroDone()
    return
  }
  map.setZoomAndCenter(INITIAL_ZOOM, SHENZHEN_GCJ)
  introFallback = window.setTimeout(finishIntro, 350)
}

function finishIntro(): void {
  if (introFallback !== null) {
    window.clearTimeout(introFallback)
    introFallback = null
  }
  introMode = false
  if (!map) {
    emitIntroDone()
    return
  }
  map.setZoomAndCenter(INITIAL_ZOOM, SHENZHEN_GCJ, true)
  renderMarkers()
  emitIntroDone()
}

async function init(): Promise<void> {
  if (!container.value) return
  introMode = Boolean(props.cinematic)
  try {
    const sdk = await loadSdk()
    if (disposed || !container.value) return
    amap = sdk
    map = new sdk.Map(container.value, {
      viewMode: '2D',
      zoom: introMode ? 3 : INITIAL_ZOOM,
      center: introMode ? [10, 18] : SHENZHEN_GCJ,
      resizeEnable: true,
      rotateEnable: false,
      pitchEnable: false,
      showLabel: true,
      features: ['bg', 'road', 'building', 'point'],
      mapStyle: styleFor(props.baseMap ?? 'light'),
    })

    map.on('mousedown', handleMouseDown)
    map.on('mousemove', handleMouseMove)
    map.on('mouseup', handleMouseUp)
    map.on('moveend', scheduleRender)
    map.on('zoomend', scheduleRender)
    map.on('click', () => infoWindow?.close())

    applyBaseMap(props.baseMap ?? 'light')
    emit('ready')

    if (introMode) {
      if (startRequested) beginZoom()
    } else {
      renderMarkers()
    }
  } catch {
    if (!disposed) emit('fallback')
  }
}

onMounted(() => {
  document.addEventListener('mouseup', handleDocumentMouseUp, true)
  void init()
})

onBeforeUnmount(() => {
  disposed = true
  document.removeEventListener('mouseup', handleDocumentMouseUp, true)
  if (renderTimer !== null) {
    window.clearTimeout(renderTimer)
    renderTimer = null
  }
  if (introFallback !== null) {
    window.clearTimeout(introFallback)
    introFallback = null
  }
  infoWindow?.close()
  infoWindow = null
  rendered.clear()
  satelliteLayer = null
  roadNetLayer = null
  boxRect = null
  map?.destroy()
  map = null
  amap = null
})

watch(
  () => props.baseMap,
  (kind) => applyBaseMap(kind ?? 'light'),
)

watch(
  () => props.pois,
  () => renderMarkers(),
  { deep: false },
)

watch(
  () => props.selectedId,
  (value) => {
    renderMarkers()
    if (!value) infoWindow?.close()
  },
)

defineExpose({
  beginZoom,
  finishIntro,
  focusOn(lng: number, lat: number, zoom = 16) {
    if (!map) return
    const position = wgs84ToGcj02(lng, lat)
    map.setZoomAndCenter(zoom, position)
  },
  fitAll() {
    if (!map || !amap) return
    if (props.pois.length === 0) {
      map.setZoomAndCenter(INITIAL_ZOOM, SHENZHEN_GCJ)
      return
    }
    let minLng = Number.POSITIVE_INFINITY
    let minLat = Number.POSITIVE_INFINITY
    let maxLng = Number.NEGATIVE_INFINITY
    let maxLat = Number.NEGATIVE_INFINITY
    for (const poi of props.pois) {
      const [lng, lat] = wgs84ToGcj02(poi.lng, poi.lat)
      minLng = Math.min(minLng, lng)
      minLat = Math.min(minLat, lat)
      maxLng = Math.max(maxLng, lng)
      maxLat = Math.max(maxLat, lat)
    }
    const bounds: AMapBounds = new amap.Bounds([minLng, minLat], [maxLng, maxLat])
    map.setBounds(bounds, false)
  },
  zoomIn() {
    if (!map) return
    map.setZoom(map.getZoom() + 1)
  },
  zoomOut() {
    if (!map) return
    map.setZoom(Math.max(3, map.getZoom() - 1))
  },
  startBox() {
    setBoxMode(true)
  },
  stopBox() {
    setBoxMode(false)
  },
})
</script>

<template>
  <div class="relative h-full w-full">
    <div ref="container" class="h-full w-full" data-map-engine="amap" />

    <div
      class="pointer-events-none absolute bottom-1 left-2 z-[600] rounded bg-surface/90 px-1.5 py-0.5 text-[10px] text-ink-400 max-lg:bottom-auto max-lg:top-20"
      data-testid="map-attribution"
    >
      ©
      <a
        class="pointer-events-auto hover:text-ink-600"
        href="https://www.amap.com/"
        target="_blank"
        rel="noopener noreferrer"
      >
        高德地图
      </a>
    </div>
  </div>
</template>
