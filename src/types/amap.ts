/** 高德 JS API 2.0 的最小类型面：只声明本项目用到的构造器与方法。 */

export interface AMapLngLat {
  getLng(): number
  getLat(): number
}

export interface AMapBounds {
  contains(point: [number, number] | AMapLngLat): boolean
  getSouthWest(): AMapLngLat
  getNorthEast(): AMapLngLat
}

export interface AMapPixel {
  getX(): number
  getY(): number
}

export interface AMapOverlay {
  setMap(map: AMapMap | null): void
}

export interface AMapMarkerEvent {
  originEvent?: { stopPropagation(): void }
}

export interface AMapMarker extends AMapOverlay {
  on(event: 'click', handler: (event: AMapMarkerEvent) => void): void
  setPosition(position: [number, number]): void
  setContent(content: string | HTMLElement): void
  getPosition(): AMapLngLat
}

export interface AMapInfoWindow {
  open(map: AMapMap, position: [number, number]): void
  close(): void
  setContent(content: string | HTMLElement): void
}

export interface AMapRectangle extends AMapOverlay {
  setBounds(bounds: AMapBounds): void
}

export interface AMapMouseEvent {
  lnglat: AMapLngLat
}

export interface AMapMapOptions {
  viewMode?: '2D' | '3D'
  zoom?: number
  center?: [number, number]
  resizeEnable?: boolean
  rotateEnable?: boolean
  pitchEnable?: boolean
  showLabel?: boolean
  features?: string[]
  mapStyle?: string
}

export interface AMapMarkerOptions {
  position: [number, number]
  content?: string | HTMLElement
  offset?: AMapPixel
  title?: string
  zIndex?: number
  extData?: Record<string, unknown>
  visible?: boolean
}

export interface AMapInfoWindowOptions {
  content?: string | HTMLElement
  offset?: AMapPixel
  autoMove?: boolean
  closeWhenClickMap?: boolean
  isCustom?: boolean
}

export interface AMapRectangleOptions {
  bounds: AMapBounds
  strokeColor?: string
  strokeWeight?: number
  strokeOpacity?: number
  fillColor?: string
  fillOpacity?: number
  strokeStyle?: 'solid' | 'dashed'
  strokeDasharray?: string
  zIndex?: number
}

export interface AMapMap {
  on(event: 'mousedown' | 'mousemove' | 'mouseup', handler: (event: AMapMouseEvent) => void): void
  on(event: 'moveend' | 'zoomend' | 'click' | 'complete', handler: () => void): void
  add(overlay: AMapOverlay): void
  remove(overlay: AMapOverlay): void
  getBounds(): AMapBounds
  getZoom(): number
  setZoom(zoom: number): void
  setZoomAndCenter(
    zoom: number,
    center: [number, number],
    immediately?: boolean,
    duration?: number,
  ): void
  setBounds(bounds: AMapBounds, immediately?: boolean): void
  setFitView(
    overlays?: AMapOverlay[],
    immediately?: boolean,
    avoid?: number[],
    maxZoom?: number,
  ): void
  setStatus(status: Record<string, boolean>): void
  setMapStyle(style: string): void
  destroy(): void
}

export interface AMapApi {
  Map: new (container: HTMLElement, options: AMapMapOptions) => AMapMap
  Marker: new (options: AMapMarkerOptions) => AMapMarker
  InfoWindow: new (options: AMapInfoWindowOptions) => AMapInfoWindow
  Pixel: new (x: number, y: number) => AMapPixel
  Bounds: new (southWest: [number, number], northEast: [number, number]) => AMapBounds
  Rectangle: new (options: AMapRectangleOptions) => AMapRectangle
  TileLayer: {
    Satellite: new (options?: Record<string, unknown>) => AMapOverlay
    RoadNet: new (options?: Record<string, unknown>) => AMapOverlay
  }
}
