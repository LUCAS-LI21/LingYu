<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { useRoute, useRouter } from 'vue-router'

import DetailPanel from '@/components/DetailPanel.vue'
import FeedbackDialog from '@/components/FeedbackDialog.vue'
import MobileSheet from '@/components/MobileSheet.vue'
import { nearby as nearbyQuery, nearbyFromServer, loadPois, type NearbyItem } from '@/api/pois'
import { apiRequest } from '@/api/server'
import { toast } from '@/lib/toast'
import type { BankPoi, CommunityPoi, Poi } from '@/types/poi'

type Tab = 'community-banks' | 'bank-communities'

interface BankRow {
  id: string
  name: string
  brand: string
  address: string
  branchType: string
  distance: number
}

interface CommunityRow {
  id: string
  name: string
  address: string
  district: string
  distance: number
  avgPrice: number | null
  builtYear: number | null
}

/** 两个接口字段不同，用可选字段统一承载，渲染时按 Tab 取用 */
interface ResultRow {
  id: string
  name: string
  address: string
  distance: number
  brand?: string
  branchType?: string
  district?: string
  avgPrice?: number | null
  builtYear?: number | null
}

const TABS: Array<{ key: Tab; label: string; hint: string }> = [
  { key: 'community-banks', label: '小区周边银行', hint: '选小区 → 半径内银行/ATM' },
  { key: 'bank-communities', label: '银行周边小区', hint: '选银行 → 半径内小区' },
]
const RADIUS_OPTIONS = [500, 1000, 2000]

const route = useRoute()
const router = useRouter()
const isDesktop = useMediaQuery('(min-width: 1024px)')

const tab = ref<Tab>('community-banks')
const radius = ref(1000)
const allPois = ref<Poi[]>([])
const allLoading = ref(true)

const communityTerm = ref('')
const bankTerm = ref('')
const selectedCommunity = ref<CommunityPoi | null>(null)
const selectedBank = ref<BankPoi | null>(null)

const bankRows = ref<ResultRow[]>([])
const communityRows = ref<ResultRow[]>([])
const loadingQuery = ref(false)
const queried = ref(false)
const resultRadius = ref(0)
const elapsedMs = ref(0)
const endpoint = ref('')
const queryError = ref('')

const selected = ref<Poi | null>(null)
const nearbyItems = ref<NearbyItem[]>([])
const feedbackTarget = ref<{ poi: Poi; field?: string } | null>(null)

const communities = computed(() =>
  allPois.value.filter((poi): poi is CommunityPoi => poi.type === 'community'),
)
const banks = computed(() => allPois.value.filter((poi): poi is BankPoi => poi.type === 'bank'))
const poiIndex = computed(() => new Map(allPois.value.map((poi) => [poi.id, poi])))

const communitySuggestions = computed(() =>
  filterByTerm(communities.value, communityTerm.value).slice(0, 8),
)
const bankSuggestions = computed(() => filterByTerm(banks.value, bankTerm.value).slice(0, 8))

const currentRows = computed(() =>
  tab.value === 'community-banks' ? bankRows.value : communityRows.value,
)

const activeTarget = computed(() =>
  tab.value === 'community-banks' ? selectedCommunity.value : selectedBank.value,
)

const targetLabel = computed(() => (tab.value === 'community-banks' ? '小区' : '银行网点'))

const radiusDirty = computed(() => queried.value && radius.value !== resultRadius.value)

function filterByTerm<T extends Poi>(list: T[], term: string): T[] {
  const keyword = term.trim().toLowerCase()
  if (!keyword) return list
  return list.filter((poi) =>
    `${poi.name} ${poi.address} ${poi.district}`.toLowerCase().includes(keyword),
  )
}

function formatAddress(address: string): string {
  return address?.trim() || '地址待补充'
}

function formatDistance(distance: number): string {
  if (!Number.isFinite(distance)) return '距离未知'
  return distance < 1000 ? `${Math.round(distance)} m` : `${(distance / 1000).toFixed(1)} km`
}

function formatPrice(price: number | null | undefined): string {
  if (price === null || price === undefined || !Number.isFinite(price)) return '均价未提供'
  return `参考均价 ${new Intl.NumberFormat('zh-CN').format(price)} 元/㎡`
}

function branchTypeLabel(branchType: string): string {
  return branchType === 'atm' ? 'ATM' : '网点'
}

function applyRouteTab(): void {
  const value = String(route.query.tab ?? '')
  if (value === 'community-banks' || value === 'bank-communities') {
    if (tab.value !== value) {
      tab.value = value
      resetResults()
    }
  }
}

function switchTab(next: Tab): void {
  if (tab.value === next) return
  tab.value = next
  resetResults()
  void router.replace({ query: { ...route.query, tab: next } })
}

function resetResults(): void {
  bankRows.value = []
  communityRows.value = []
  queried.value = false
  resultRadius.value = 0
  elapsedMs.value = 0
  endpoint.value = ''
  queryError.value = ''
}

function selectCommunity(poi: CommunityPoi): void {
  selectedCommunity.value = poi
  communityTerm.value = ''
  resetResults()
}

function selectBank(poi: BankPoi): void {
  selectedBank.value = poi
  bankTerm.value = ''
  resetResults()
}

function clearCommunity(): void {
  selectedCommunity.value = null
  communityTerm.value = ''
}

function clearBank(): void {
  selectedBank.value = null
  bankTerm.value = ''
}

function pickRadius(value: number): void {
  radius.value = value
}

async function runQuery(): Promise<void> {
  const target = activeTarget.value
  if (!target) {
    toast(`请先选择${targetLabel.value}`, 'error')
    return
  }

  const id = encodeURIComponent(target.id)
  const path =
    tab.value === 'community-banks'
      ? `/pois/${id}/nearest-banks?radius=${radius.value}&limit=10`
      : `/pois/${id}/nearby-communities?radius=${radius.value}&limit=10`

  endpoint.value = `GET /api/v1${path}`
  loadingQuery.value = true
  queryError.value = ''
  queried.value = false
  bankRows.value = []
  communityRows.value = []
  const started = performance.now()

  try {
    if (tab.value === 'community-banks') {
      const data = await apiRequest<{ items: BankRow[] }>(path)
      bankRows.value = data.items ?? []
    } else {
      const data = await apiRequest<{ items: CommunityRow[] }>(path)
      communityRows.value = data.items ?? []
    }
    resultRadius.value = radius.value
    queried.value = true
  } catch (error) {
    queryError.value = error instanceof Error ? error.message : '查询失败，请稍后重试'
  } finally {
    loadingQuery.value = false
    elapsedMs.value = Math.round(performance.now() - started)
  }
}

async function expandAndRetry(): Promise<void> {
  radius.value = 2000
  await runQuery()
}

async function handleNearby(payload: {
  poi: Poi
  radius: number
  branchType: 'all' | 'atm'
}): Promise<void> {
  // 与地图/列表页一致：优先后端球面距离，失败再本地兜底
  const remote = await nearbyFromServer(payload.poi, payload.radius, payload.branchType)
  nearbyItems.value =
    remote ?? nearbyQuery(allPois.value, payload.poi, payload.radius, ['bank'], payload.branchType)
}

function openDetail(id: string): void {
  const poi = poiIndex.value.get(id)
  if (!poi) {
    toast('该点位详情未加载，请刷新后重试或到列表页搜索', 'error')
    return
  }
  selected.value = poi
  nearbyItems.value = []
}

onMounted(async () => {
  applyRouteTab()
  try {
    allPois.value = await loadPois()
  } catch {
    toast('点位索引加载失败，请检查后端连接', 'error')
  } finally {
    allLoading.value = false
  }
})

watch(
  () => route.query.tab,
  () => applyRouteTab(),
)
</script>

<template>
  <div class="mx-auto w-full max-w-[1200px] px-4 py-5 sm:py-6">
    <header class="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div class="min-w-0">
        <h1 class="text-xl font-semibold tracking-tight text-ink-900 sm:text-2xl">组合查询</h1>
        <p class="mt-1 max-w-2xl text-xs leading-relaxed text-ink-500 sm:text-sm">
          以小区或银行为圆心，按半径做双向关联查询；结果实时调用后端球面距离接口，失败时如实提示，不用本地数据冒充。
        </p>
      </div>
      <p class="text-[11px] text-ink-400">
        <template v-if="allLoading">正在载入点位索引…</template>
        <template v-else>
          索引内可查 {{ communities.length }} 个小区 · {{ banks.length }} 个银行网点
        </template>
      </p>
    </header>

    <nav class="mb-4 grid grid-cols-2 gap-1 rounded-[12px] border border-line bg-surface-soft p-1">
      <button
        v-for="item in TABS"
        :key="item.key"
        type="button"
        :data-testid="`query-tab-${item.key}`"
        class="min-w-0 rounded-[9px] px-2 py-2 text-center transition sm:px-3"
        :class="
          tab === item.key
            ? 'bg-surface shadow-card'
            : 'text-ink-500 hover:bg-surface/60 hover:text-ink-700'
        "
        @click="switchTab(item.key)"
      >
        <span
          class="block text-xs font-medium sm:text-sm"
          :class="tab === item.key ? 'text-ink-900' : ''"
        >
          {{ item.label }}
        </span>
        <span class="mt-0.5 hidden text-[10px] text-ink-400 sm:block">{{ item.hint }}</span>
      </button>
    </nav>

    <div class="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <section class="min-w-0 rounded-card border border-line bg-surface p-4 shadow-card">
        <div class="mb-3 flex items-center justify-between gap-2">
          <div class="min-w-0">
            <p class="text-sm font-semibold text-ink-900">1. 选择{{ targetLabel }}</p>
            <p class="mt-0.5 truncate text-[11px] text-ink-400">
              按名称 / 地址 / 区域搜索，当前数据来自
              <code class="rounded bg-surface-soft px-1 py-0.5 text-[10px]">/api/v1/pois</code>
            </p>
          </div>
          <span class="shrink-0 text-[10px] text-ink-400">点选后设置半径</span>
        </div>

        <!-- 小区选择（Tab 1） -->
        <template v-if="tab === 'community-banks'">
          <div class="relative">
            <svg
              class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" stroke-linecap="round" />
            </svg>
            <input
              v-model="communityTerm"
              data-testid="query-search"
              class="h-10 w-full rounded-[10px] border border-line bg-surface pl-9 pr-3 text-sm text-ink-700 outline-none transition placeholder:text-ink-400 focus:border-brand-500"
              placeholder="搜索小区名称，例如：中央花园"
            />
          </div>

          <div
            v-if="selectedCommunity"
            class="mt-3 rounded-soft border border-brand-500/25 bg-brand-50/50 p-3"
            data-testid="query-selected"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <p class="truncate text-xs font-medium text-ink-900">
                  {{ selectedCommunity.name }}
                </p>
                <p class="mt-0.5 truncate text-[11px] text-ink-500">
                  {{ formatAddress(selectedCommunity.address) }}
                </p>
              </div>
              <button
                type="button"
                class="shrink-0 text-[11px] text-brand-600 transition hover:underline"
                @click="clearCommunity"
              >
                换一个
              </button>
            </div>
            <p class="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-ink-400">
              <span class="rounded bg-surface px-1 py-0.5 ring-1 ring-line">住宅小区</span>
              <span>{{ selectedCommunity.district }}</span>
              <span>#{{ selectedCommunity.id.slice(-6) }}</span>
            </p>
          </div>

          <ul
            v-if="communitySuggestions.length && (!selectedCommunity || communityTerm.trim())"
            class="mt-3 space-y-1.5"
          >
            <li v-for="poi in communitySuggestions" :key="poi.id">
              <button
                type="button"
                data-testid="query-suggestion"
                class="flex w-full items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-2 text-left transition hover:border-brand-500/40 hover:bg-brand-50/30"
                @click="selectCommunity(poi)"
              >
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-[11px] font-medium text-ink-700">{{
                    poi.name
                  }}</span>
                  <span class="mt-0.5 block truncate text-[10px] text-ink-400">{{
                    formatAddress(poi.address)
                  }}</span>
                </span>
                <span class="shrink-0 text-[10px] text-ink-400">{{ poi.district }}</span>
              </button>
            </li>
          </ul>
          <p
            v-else-if="communityTerm.trim()"
            class="mt-3 rounded-lg border border-dashed border-line-strong px-3 py-4 text-center text-[11px] text-ink-400"
          >
            没有匹配的小区，试试更短的关键词
          </p>
        </template>

        <!-- 银行选择（Tab 2） -->
        <template v-else>
          <div class="relative">
            <svg
              class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" stroke-linecap="round" />
            </svg>
            <input
              v-model="bankTerm"
              data-testid="query-search-bank"
              class="h-10 w-full rounded-[10px] border border-line bg-surface pl-9 pr-3 text-sm text-ink-700 outline-none transition placeholder:text-ink-400 focus:border-brand-500"
              placeholder="搜索银行网点，例如：招商银行"
            />
          </div>

          <div
            v-if="selectedBank"
            class="mt-3 rounded-soft border border-brand-500/25 bg-brand-50/50 p-3"
            data-testid="query-selected"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <p class="truncate text-xs font-medium text-ink-900">{{ selectedBank.name }}</p>
                <p class="mt-0.5 truncate text-[11px] text-ink-500">
                  {{ formatAddress(selectedBank.address) }}
                </p>
              </div>
              <button
                type="button"
                class="shrink-0 text-[11px] text-brand-600 transition hover:underline"
                @click="clearBank"
              >
                换一个
              </button>
            </div>
            <p class="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-ink-400">
              <span class="rounded bg-surface px-1 py-0.5 ring-1 ring-line">
                {{ branchTypeLabel(selectedBank.branchType) }}
              </span>
              <span>{{ selectedBank.district }}</span>
              <span>{{ selectedBank.brand || '品牌未提供' }}</span>
              <span>#{{ selectedBank.id.slice(-6) }}</span>
            </p>
          </div>

          <ul
            v-if="bankSuggestions.length && (!selectedBank || bankTerm.trim())"
            class="mt-3 space-y-1.5"
          >
            <li v-for="poi in bankSuggestions" :key="poi.id">
              <button
                type="button"
                data-testid="query-suggestion"
                class="flex w-full items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-2 text-left transition hover:border-brand-500/40 hover:bg-brand-50/30"
                @click="selectBank(poi)"
              >
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-[11px] font-medium text-ink-700">{{
                    poi.name
                  }}</span>
                  <span class="mt-0.5 block truncate text-[10px] text-ink-400">{{
                    formatAddress(poi.address)
                  }}</span>
                </span>
                <span class="shrink-0 text-[10px] text-ink-400">{{
                  branchTypeLabel(poi.branchType)
                }}</span>
              </button>
            </li>
          </ul>
          <p
            v-else-if="bankTerm.trim()"
            class="mt-3 rounded-lg border border-dashed border-line-strong px-3 py-4 text-center text-[11px] text-ink-400"
          >
            没有匹配的银行网点，试试更短的关键词
          </p>
        </template>
      </section>

      <section class="min-w-0 rounded-card border border-line bg-surface p-4 shadow-card">
        <p class="text-sm font-semibold text-ink-900">2. 设置半径并查询</p>
        <p class="mt-0.5 text-[11px] text-ink-400">球面距离，按由近到远排序</p>

        <div class="mt-3 grid grid-cols-3 gap-1.5">
          <button
            v-for="value in RADIUS_OPTIONS"
            :key="value"
            type="button"
            :data-testid="`query-radius-${value}`"
            class="rounded-lg border px-1 py-2 text-xs transition"
            :class="
              radius === value
                ? 'border-brand-500/60 bg-brand-50 font-medium text-brand-600'
                : 'border-line bg-surface text-ink-500 hover:border-line-strong'
            "
            @click="pickRadius(value)"
          >
            {{ value }} m
          </button>
        </div>

        <button
          type="button"
          data-testid="query-submit"
          class="mt-3 w-full rounded-[10px] bg-brand-500 px-4 py-2.5 text-xs font-medium text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:bg-ink-400/40"
          :disabled="!activeTarget || loadingQuery"
          @click="runQuery"
        >
          <template v-if="loadingQuery">查询中…</template>
          <template v-else>查询{{ tab === 'community-banks' ? '周边银行' : '周边小区' }}</template>
        </button>

        <p v-if="!activeTarget" class="mt-2 text-center text-[10px] text-ink-400">
          先在左侧选择{{ targetLabel }}
        </p>
        <p v-else-if="radiusDirty" class="mt-2 text-center text-[10px] text-amber-600">
          半径已改为 {{ radius }} m，点击查询更新结果
        </p>

        <dl class="mt-4 space-y-2 border-t border-line pt-3 text-[10px] text-ink-400">
          <div class="flex items-start justify-between gap-2">
            <dt>接口</dt>
            <dd class="min-w-0 break-all text-right font-mono text-[10px] text-ink-500">
              {{ tab === 'community-banks' ? 'nearest-banks' : 'nearby-communities' }}
            </dd>
          </div>
          <div class="flex items-start justify-between gap-2">
            <dt>返回上限</dt>
            <dd class="text-right text-ink-500">10 条 / 次</dd>
          </div>
          <div class="flex items-start justify-between gap-2">
            <dt>数据口径</dt>
            <dd class="text-right text-ink-500">后端实时查询 · 不缓存</dd>
          </div>
        </dl>
      </section>
    </div>

    <section class="mt-5">
      <div class="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 class="text-sm font-semibold text-ink-900">
          查询结果
          <span v-if="queried" class="ml-1 text-[11px] font-normal text-ink-400">
            共 {{ currentRows.length }} 条
          </span>
        </h2>
        <p class="text-[10px] text-ink-400">
          {{ tab === 'community-banks' ? '银行 / ATM · 距离 · 地址' : '小区 · 距离 · 均价' }}
        </p>
      </div>

      <div
        v-if="endpoint"
        class="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface-soft px-3 py-2"
      >
        <code data-testid="query-endpoint" class="min-w-0 break-all text-[10px] text-ink-500">{{
          endpoint
        }}</code>
        <span v-if="queried" class="shrink-0 text-[10px] text-ink-400"
          >{{ elapsedMs }} ms · 半径 {{ resultRadius }} m</span
        >
      </div>

      <div v-if="loadingQuery" class="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div v-for="i in 4" :key="i" class="h-16 animate-pulse rounded-soft bg-surface" />
      </div>

      <div
        v-else-if="queryError"
        data-testid="query-error"
        class="rounded-card border border-amber-200 bg-amber-50 px-4 py-6 text-center"
      >
        <p class="text-sm font-medium text-amber-700">查询未成功：{{ queryError }}</p>
        <p class="mx-auto mt-1 max-w-lg text-[11px] leading-relaxed text-amber-600">
          该点位可能不在后端库，或后端暂未连接。组合查询不会用本地缓存冒充真实结果，请检查后端后重试。
        </p>
        <button
          type="button"
          class="mt-3 rounded-lg border border-amber-300 bg-surface px-3 py-1.5 text-[11px] text-amber-700 transition hover:bg-amber-100"
          @click="runQuery"
        >
          重试
        </button>
      </div>

      <div
        v-else-if="queried && !currentRows.length"
        data-testid="query-empty"
        class="rounded-card border border-dashed border-line-strong bg-surface px-4 py-10 text-center"
      >
        <p class="text-sm text-ink-600">
          半径 {{ resultRadius }} m 内没有{{ tab === 'community-banks' ? '银行网点' : '住宅小区' }}
        </p>
        <p class="mt-1 text-[11px] text-ink-400">
          可以放大半径，或换一个{{ targetLabel }}再查；不返回其他距离段的数据。
        </p>
        <button
          v-if="resultRadius < 2000"
          type="button"
          class="mt-3 rounded-lg bg-brand-500 px-3 py-1.5 text-[11px] font-medium text-white transition hover:bg-brand-600"
          @click="expandAndRetry"
        >
          扩大到 2000 m 再查
        </button>
      </div>

      <ul v-else-if="queried" class="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <li v-for="row in currentRows" :key="row.id" class="min-w-0">
          <button
            type="button"
            data-testid="query-result"
            class="flex w-full min-w-0 items-center gap-3 overflow-hidden rounded-soft border border-line bg-surface px-3 py-2.5 text-left shadow-card transition hover:border-brand-500/40 hover:bg-brand-50/20"
            @click="openDetail(row.id)"
          >
            <span
              class="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[11px] font-semibold"
              :class="
                tab === 'community-banks'
                  ? 'bg-brand-50 text-brand-600'
                  : 'bg-amber-50 text-amber-600'
              "
            >
              {{ tab === 'community-banks' ? '银' : '宅' }}
            </span>
            <span class="min-w-0 flex-1">
              <span class="flex min-w-0 items-center gap-1.5">
                <span class="truncate text-[13px] font-medium text-ink-900">{{ row.name }}</span>
                <span
                  v-if="tab === 'community-banks' && 'branchType' in row"
                  class="shrink-0 rounded bg-surface-soft px-1 py-0.5 text-[10px] text-ink-500"
                >
                  {{ branchTypeLabel(row.branchType ?? '') }}
                </span>
              </span>
              <span class="mt-0.5 block truncate text-[11px] text-ink-500">
                {{ formatAddress(row.address) }}
              </span>
              <span class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px]">
                <span class="font-medium text-brand-600">{{ formatDistance(row.distance) }}</span>
                <template v-if="tab === 'community-banks' && 'brand' in row">
                  <span class="text-ink-400">{{ row.brand || '品牌未提供' }}</span>
                </template>
                <template v-else-if="tab === 'bank-communities' && 'avgPrice' in row">
                  <span class="text-ink-400">{{ formatPrice(row.avgPrice) }}</span>
                  <span v-if="row.district" class="text-ink-400">{{ row.district }}</span>
                </template>
              </span>
            </span>
            <svg
              class="h-3.5 w-3.5 shrink-0 text-ink-400"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
            >
              <path d="M9 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
        </li>
      </ul>

      <div
        v-else
        class="rounded-card border border-dashed border-line-strong bg-surface px-4 py-10 text-center text-[11px] leading-relaxed text-ink-400"
      >
        选择{{ targetLabel }}与半径后点击查询；结果可点进详情，空结果会给出扩大半径建议。
      </div>
    </section>

    <!-- 详情抽屉（桌面） -->
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="translate-x-6 opacity-0"
      leave-active-class="transition duration-150 ease-in"
      leave-to-class="translate-x-6 opacity-0"
    >
      <div
        v-if="selected && isDesktop"
        class="fixed inset-y-3 right-3 top-[3.75rem] z-[1500] w-[360px] max-w-[calc(100vw-1.5rem)]"
      >
        <div class="h-full overflow-hidden rounded-card border border-line bg-surface shadow-float">
          <DetailPanel
            :poi="selected"
            :nearby="nearbyItems"
            @close="selected = null"
            @locate="selected = null"
            @feedback="(payload) => (feedbackTarget = payload)"
            @nearby="handleNearby"
          />
        </div>
      </div>
    </Transition>

    <!-- 详情（移动端底部面板） -->
    <MobileSheet :open="Boolean(selected) && !isDesktop" @close="selected = null">
      <DetailPanel
        v-if="selected"
        :poi="selected"
        :nearby="nearbyItems"
        @close="selected = null"
        @locate="selected = null"
        @feedback="(payload) => (feedbackTarget = payload)"
        @nearby="handleNearby"
      />
    </MobileSheet>

    <FeedbackDialog
      v-if="feedbackTarget"
      :poi="feedbackTarget.poi"
      :initial-field="feedbackTarget.field"
      @close="feedbackTarget = null"
      @submitted="feedbackTarget = null"
    />
  </div>
</template>
