import { createRouter, createWebHistory } from 'vue-router'

import { track } from '@/lib/telemetry'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior: () => ({ top: 0 }),
  routes: [
    {
      path: '/',
      // 菜单元数据统一指向 /map；保留 / 作为既有入口与测试基线
      alias: '/map',
      name: 'map',
      component: () => import('@/views/MapView.vue'),
      meta: { title: '地图查询' },
    },
    {
      path: '/list',
      name: 'list',
      component: () => import('@/views/ListView.vue'),
      meta: { title: '列表查询' },
    },
    {
      path: '/query',
      name: 'query',
      component: () => import('@/views/QueryView.vue'),
      meta: { title: '组合查询' },
    },
    {
      path: '/stats',
      name: 'stats',
      component: () => import('@/views/StatsView.vue'),
      meta: { title: '数据洞察' },
    },
    {
      // 公开只读闭环演示：数据来自 /api/v1/flow，无鉴权
      path: '/flow',
      name: 'flow',
      component: () => import('@/views/FlowView.vue'),
      meta: { title: '业务流程' },
    },
    {
      path: '/me',
      name: 'me',
      component: () => import('@/views/UserCenterView.vue'),
      meta: { title: '用户后台' },
    },
    {
      path: '/user',
      redirect: '/me',
    },
    {
      path: '/admin',
      name: 'admin',
      component: () => import('@/views/AdminView.vue'),
      meta: { title: '管理后台' },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/views/NotFoundView.vue'),
      meta: { title: '页面不存在' },
    },
  ],
})

// 业务闭环：页面级埋点，配合 web-vitals 形成「访问 → 转化 → 性能」三方对齐
router.afterEach((to, from, failure) => {
  if (!failure) {
    track('page_view', {
      to: String(to.name ?? to.path),
      from: String(from.name ?? ''),
    })
  }
  const title = to.meta.title
  document.title = typeof title === 'string' ? `${title} · 邻域` : '邻域'
})

export default router
