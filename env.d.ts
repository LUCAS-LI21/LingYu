/// <reference types="vite/client" />

declare const __APP_VERSION__: string
declare const __BUILD_TIME__: string

interface ImportMetaEnv {
  readonly VITE_APP_TITLE?: string
  readonly VITE_API_BASE_URL?: string
  readonly VITE_API_PROXY?: string
  readonly VITE_SENTRY_DSN?: string
  readonly VITE_ANALYTICS_ENDPOINT?: string
  /** 地图引擎：amap（默认，高德 JS API 2.0）| leaflet（Esri 兜底） */
  readonly VITE_MAP_ENGINE?: 'amap' | 'leaflet'
  /** 高德 Web 端（JS API）Key；留空自动降级 Leaflet */
  readonly VITE_AMAP_KEY?: string
  /** 2021-12-02 后申请的 JS API Key 需要安全密钥（securityJsCode） */
  readonly VITE_AMAP_SECURITY_CODE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

interface Window {
  _AMapSecurityConfig?: { securityJsCode?: string }
}
