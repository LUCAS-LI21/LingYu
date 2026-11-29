import type { RouteLocationRaw } from 'vue-router'

/**
 * 一级/二级菜单单一数据源：桌面下拉、移动抽屉、e2e 用例共用，
 * 避免导航与路由表两处维护后漂移。
 */
export interface MenuItem {
  key: string
  label: string
  /** 无 children 时作为一级直达链接；有 children 时作为该组落地页 */
  to: RouteLocationRaw
  hint?: string
  /** 仅运营账号可用；未登录时点击提示登录，不请求任何运营接口 */
  requiresAuth?: boolean
  children?: MenuItem[]
}

export const primaryMenu: MenuItem[] = [
  {
    key: 'explore',
    label: '查询分析',
    to: '/map',
    children: [
      {
        key: 'map',
        label: '地图查询',
        to: '/map',
        hint: '缩放、框选、图层切换',
      },
      {
        key: 'list',
        label: '列表查询',
        to: '/list',
        hint: '区域、类型、价格筛选',
      },
      {
        key: 'query',
        label: '组合查询',
        to: '/query',
        hint: '小区 ↔ 银行双向关联',
      },
    ],
  },
  {
    key: 'insight',
    label: '数据洞察',
    to: '/stats',
    hint: '区域密度、价格分布',
    children: [
      {
        key: 'stats',
        label: '数据看板',
        to: '/stats',
        hint: '区域密度、价格分布',
      },
      {
        key: 'flow',
        label: '闭环演示',
        to: '/flow',
        hint: '采集→清洗→查询→反馈→审核→重采',
      },
    ],
  },
  {
    key: 'console',
    label: '数据中心',
    to: '/admin',
    hint: '采集任务、版本、热点',
    requiresAuth: true,
  },
  {
    key: 'feedback',
    label: '反馈中心',
    to: { path: '/me', query: { tab: 'correct' } },
    children: [
      {
        key: 'correct',
        label: '提交纠错',
        to: { path: '/me', query: { tab: 'correct' } },
        hint: '纠错、补充、关闭',
      },
      {
        key: 'history',
        label: '我的反馈',
        to: { path: '/me', query: { tab: 'history' } },
        hint: '本机提交记录',
      },
      {
        key: 'review',
        label: '审核队列',
        to: '/admin',
        hint: '运营审核反馈',
        requiresAuth: true,
      },
    ],
  },
]

/** 地图页同时挂在 / 与 /map，判定高亮时视为同一入口 */
export function normalizePath(path: string): string {
  return path === '/' ? '/map' : path
}

/** 二级菜单精确匹配：/me 下再按 tab 区分「提交纠错」与「我的反馈」 */
export function isMenuTargetActive(
  target: RouteLocationRaw,
  currentPath: string,
  currentQuery: Record<string, unknown>,
): boolean {
  if (typeof target === 'string') {
    return normalizePath(currentPath) === normalizePath(target)
  }
  if (normalizePath(currentPath) !== normalizePath(String(target.path ?? ''))) return false
  const tab = target.query?.tab
  if (typeof tab !== 'string') return true
  const fallback = target.path === '/me' ? 'correct' : ''
  return String(currentQuery.tab ?? fallback) === tab
}

export function isMenuItemActive(
  item: MenuItem,
  currentPath: string,
  currentQuery: Record<string, unknown>,
): boolean {
  if (isMenuTargetActive(item.to, currentPath, currentQuery)) return true
  return (item.children ?? []).some((child) =>
    isMenuTargetActive(child.to, currentPath, currentQuery),
  )
}
