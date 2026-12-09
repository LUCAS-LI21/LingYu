<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

/** 闭环页数据：全部来自公开只读接口 /api/v1/flow，页面不做本地兜底推算。 */
const FLOW_ENDPOINT = '/api/v1/flow'
const EVIDENCE_DOC = 'https://github.com/LUCAS-LI21/LingYu/blob/main/docs/evidence/README.md'

type Tone = 'brand' | 'mint' | 'amber' | 'ink'
type Trend = 'ok' | 'warn' | 'bad' | 'idle'

interface FeedbackEvent {
  code: string
  status: string
  createdAt?: string
  reviewedAt?: string
}

interface LastJob {
  id: number
  status: string
  triggerType: string
  fetched: number
  inserted: number
  updated: number
  failed: number
  error: string
  createdAt: string
}

/** 最近一次成功/部分成功任务：只含任务号、状态、时间与抓取计数 */
interface LastSuccessJob {
  id: number
  status: string
  fetched: number
  inserted: number
  updated: number
  createdAt: string
}

interface FlowPayload {
  generatedAt: string
  poi: {
    total: number
    bank: number
    community: number
    pendingCommunity: number
    lastUpdatedAt: string | null
  }
  query: { total: number; zeroResult: number; grids: number; lastAt: string | null }
  feedback: {
    total: number
    pending: number
    approved: number
    rejected: number
    needRefetch: number
    last: FeedbackEvent | null
    lastReview: FeedbackEvent | null
  }
  version: {
    total: number
    lastId: number
    lastAt: string | null
    lastChange: {
      poiType: string
      changeType: string
      fields: string[]
      operator: string
      createdAt: string
    } | null
  }
  ingest: {
    total: number
    success: number
    partial: number
    failed: number
    running: number
    last: LastJob | null
    lastSuccess: LastSuccessJob | null
  }
  hotspot: {
    grids: number
    cells: number
    queries: number
    lastDate: string | null
    top: Array<{ grid: string; count: number; lastDate: string }>
  }
}

interface Metric {
  label: string
  value?: number
  suffix?: string
}

interface Step {
  key: string
  index: string
  title: string
  subtitle: string
  tone: Tone
  chip: { text: string; tone: Trend }
  metrics: Metric[]
  events: string[]
  /** 采集卡片专用：最近成功/部分成功任务，渲染在失败信息下方 */
  success?: string
  note?: string
  entry: { label: string; to: string }
  wide?: boolean
}

const JOB_STATUS: Record<string, string> = {
  success: '成功',
  partial: '部分成功',
  failed: '失败',
  running: '进行中',
  pending: '待执行',
}

const FEEDBACK_STATUS: Record<string, string> = {
  pending: '待审核',
  approved: '已采纳',
  rejected: '已驳回',
  need_refetch: '待重采',
}

const EVIDENCE_ITEMS = [
  { code: 'E01', label: '独立部署' },
  { code: 'E02', label: '接口实测' },
  { code: 'E03', label: '后端单测' },
  { code: 'E04', label: '前端门禁' },
  { code: 'E05', label: '种子导入' },
  { code: 'E06', label: '库表行数' },
  { code: 'E07', label: '版本来源' },
  { code: 'E08', label: '反馈闭环' },
  { code: 'E09', label: '闭环录屏' },
  { code: 'E10', label: '任务与热点' },
]

const data = ref<FlowPayload | null>(null)
const loading = ref(true)
const error = ref('')

async function load(): Promise<void> {
  loading.value = true
  try {
    const response = await fetch(FLOW_ENDPOINT, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(6000),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const body = (await response.json()) as {
      code: number
      message?: string
      data?: FlowPayload
    }
    if (body.code !== 0 || !body.data) throw new Error(body.message || '接口返回异常')
    data.value = body.data
    error.value = ''
  } catch (reason) {
    // 失败时清空数据：数字全部回落为「暂无数据」，绝不显示成 0
    data.value = null
    error.value = reason instanceof Error ? reason.message : '接口请求失败'
  } finally {
    loading.value = false
  }
}

onMounted(load)

function hasValue(value?: number | null): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function formatNumber(value?: number | null): string {
  return hasValue(value) ? value.toLocaleString('zh-CN') : '暂无数据'
}

function jobChip(job?: LastJob | null): { text: string; tone: Trend } {
  if (!job) return { text: '暂无任务', tone: 'idle' }
  if (job.status === 'failed') {
    // 超时与连接失败都是失败，不吞成「部分成功」
    const timeout = /timeout|timed out|connectexception|proxy/i.test(job.error)
    return { text: timeout ? '失败：超时 / 连接不通' : '失败', tone: 'bad' }
  }
  if (job.status === 'partial') return { text: '部分成功', tone: 'warn' }
  if (job.status === 'success') return { text: '成功', tone: 'ok' }
  return { text: JOB_STATUS[job.status] ?? job.status, tone: 'warn' }
}

function jobEvent(job?: LastJob | null): string {
  if (!job) return '暂无抓取任务记录'
  return [
    `#${job.id}`,
    JOB_STATUS[job.status] ?? job.status,
    `抓取 ${job.fetched} · 新增 ${job.inserted} · 更新 ${job.updated} · 失败 ${job.failed}`,
    job.createdAt,
  ].join(' · ')
}

function lastSuccessEvent(job?: LastSuccessJob | null): string {
  if (!job) return '最近成功/部分成功：暂无记录'
  return [
    '最近成功/部分成功',
    `#${job.id}`,
    job.createdAt,
    `抓取 ${job.fetched} / 新增 ${job.inserted} / 更新 ${job.updated}`,
  ].join(' · ')
}

/** 演示字段（avg_price_demo 等）无真实来源，前端兜底过滤；后端已先剔除。 */
function realFields(fields?: string[]): string[] {
  return (fields ?? []).filter((field) => !/demo/i.test(field))
}

/** 操作人只展示角色，后端已脱敏；前端对旧响应再兜底一次。 */
function operatorLabel(operator?: string): string {
  if (!operator) return '未记录'
  if (operator === '运营' || operator === '系统') return operator
  return /system|ingest|agent|scheduler/i.test(operator) ? '系统' : '运营'
}

function feedbackEvent(event?: FeedbackEvent | null, withReview = false): string {
  if (!event) return withReview ? '暂无审核记录' : '暂无反馈记录'
  const status = FEEDBACK_STATUS[event.status] ?? event.status
  const at = withReview ? event.reviewedAt : event.createdAt
  return [event.code, status, at].filter(Boolean).join(' · ')
}

const steps = computed<Step[]>(() => {
  const flow = data.value
  const job = flow?.ingest.last ?? null
  const hotspotTop = flow?.hotspot.top ?? []
  return [
    {
      key: 'ingest',
      index: '01',
      title: '采集',
      subtitle: 'OSM Overpass 按 bbox 定时抓取，30 分钟一轮，也可手动触发。',
      tone: 'brand',
      chip: flow ? jobChip(job) : { text: '暂无数据', tone: 'idle' },
      metrics: [
        { label: '抓取任务', value: flow?.ingest.total },
        { label: '成功', value: flow?.ingest.success },
        { label: '部分成功', value: flow?.ingest.partial },
        { label: '失败', value: flow?.ingest.failed },
      ],
      events: [jobEvent(job), ...(job && job.error ? [`错误摘要：${job.error}`] : [])],
      success: lastSuccessEvent(flow?.ingest.lastSuccess),
      note: '失败任务只计入失败，不并入成功；定时任务下一轮自动重试，管理后台「触发抓取」可立即重跑。',
      entry: { label: '管理后台 · 抓取任务', to: '/admin' },
    },
    {
      key: 'clean',
      index: '02',
      title: '清洗入库',
      subtitle: '名称质量拦截、去重与字段白名单后写入 poi_bank / poi_community。',
      tone: 'mint',
      chip: flow ? { text: '已入库', tone: 'ok' } : { text: '暂无数据', tone: 'idle' },
      metrics: [
        { label: '在线 POI', value: flow?.poi.total },
        { label: '银行网点', value: flow?.poi.bank },
        { label: '住宅小区', value: flow?.poi.community },
        { label: '待定位小区', value: flow?.poi.pendingCommunity },
      ],
      events: [
        flow?.poi.lastUpdatedAt ? `最近写入：${flow.poi.lastUpdatedAt}` : '暂无写入记录',
        '待定位小区缺坐标，不进入主表；审核坐标后转正。',
      ],
      entry: { label: '地图查询', to: '/' },
    },
    {
      key: 'query',
      index: '03',
      title: '查询',
      subtitle: '列表、地图与周边查询都写 query_log，成为热点与重采依据。',
      tone: 'brand',
      chip: flow
        ? { text: `${formatNumber(flow.query.grids)} 个网格`, tone: 'ok' }
        : { text: '暂无数据', tone: 'idle' },
      metrics: [
        { label: '查询次数', value: flow?.query.total },
        { label: '零结果', value: flow?.query.zeroResult },
        { label: '覆盖网格', value: flow?.query.grids },
      ],
      events: [
        flow?.query.lastAt ? `最近查询：${flow.query.lastAt}` : '暂无查询记录',
        '零结果查询优先进入重采清单。',
      ],
      entry: { label: '数据洞察', to: '/stats' },
    },
    {
      key: 'feedback',
      index: '04',
      title: '反馈',
      subtitle: '用户对错误、关闭、新增点位提交反馈，进入待审队列。',
      tone: 'amber',
      chip: flow
        ? {
            text: `待审 ${formatNumber(flow.feedback.pending)}`,
            tone: flow.feedback.pending > 0 ? 'warn' : 'ok',
          }
        : { text: '暂无数据', tone: 'idle' },
      metrics: [
        { label: '反馈总数', value: flow?.feedback.total },
        { label: '待审核', value: flow?.feedback.pending },
      ],
      events: [feedbackEvent(flow?.feedback.last)],
      entry: { label: '用户后台 · 我的反馈', to: '/me' },
    },
    {
      key: 'review',
      index: '05',
      title: '审核',
      subtitle: '运营采纳后写主表并生成版本；驳回与待重采同样留痕。',
      tone: 'mint',
      chip: flow
        ? {
            text: `待重采 ${formatNumber(flow.feedback.needRefetch)}`,
            tone: flow.feedback.needRefetch > 0 ? 'warn' : 'ok',
          }
        : { text: '暂无数据', tone: 'idle' },
      metrics: [
        { label: '已采纳', value: flow?.feedback.approved },
        { label: '已驳回', value: flow?.feedback.rejected },
        { label: '待重采', value: flow?.feedback.needRefetch },
      ],
      events: [feedbackEvent(flow?.feedback.lastReview, true)],
      entry: { label: '管理后台 · 反馈审核', to: '/admin' },
    },
    {
      key: 'version',
      index: '06',
      title: '版本生效',
      subtitle: '字段级来源 + poi_version 留痕，前台下一次查询即读到新值。',
      tone: 'brand',
      chip: flow ? { text: '已生效', tone: 'ok' } : { text: '暂无数据', tone: 'idle' },
      metrics: [
        { label: '版本条数', value: flow?.version.total },
        { label: '最近版本号', value: flow?.version.lastId },
      ],
      events: [
        flow?.version.lastChange
          ? [
              `#${formatNumber(flow.version.lastId)}`,
              flow.version.lastChange.poiType,
              flow.version.lastChange.changeType,
              `字段 ${realFields(flow.version.lastChange.fields).join(' / ') || '未记录'}`,
              `操作人 ${operatorLabel(flow.version.lastChange.operator)}`,
              flow.version.lastChange.createdAt,
            ].join(' · ')
          : '暂无版本记录',
        flow?.version.lastAt ? `最近版本时间：${flow.version.lastAt}` : '暂无版本时间',
      ],
      entry: { label: '列表 · 详情数据来源', to: '/list' },
    },
    {
      key: 'hotspot',
      index: '07',
      title: '重采 / 热点',
      subtitle: 'query_log 聚合出 hot_region，零结果网格优先进入下一轮采集，闭环回到 01。',
      tone: 'amber',
      chip: flow
        ? { text: `${formatNumber(flow.hotspot.grids)} 个热点网格`, tone: 'ok' }
        : { text: '暂无数据', tone: 'idle' },
      metrics: [
        { label: '热点网格', value: flow?.hotspot.grids },
        { label: '累计查询', value: flow?.hotspot.queries },
        { label: '待重采反馈', value: flow?.feedback.needRefetch },
      ],
      events: hotspotTop.length
        ? hotspotTop.map(
            (item) => `网格 ${item.grid} · ${formatNumber(item.count)} 次 · ${item.lastDate}`,
          )
        : ['暂无热点聚合记录'],
      note: flow?.hotspot.lastDate
        ? `热点统计日期：${flow.hotspot.lastDate}（按网格 × 日期累计）`
        : undefined,
      entry: { label: '数据洞察 · 查询热点', to: '/stats' },
      wide: true,
    },
  ]
})

const toneClass: Record<Tone, string> = {
  brand: 'bg-brand-50 text-brand-600',
  mint: 'bg-mint-50 text-mint-600',
  amber: 'bg-amber-50 text-amber-600',
  ink: 'bg-surface-soft text-ink-500',
}

const trendClass: Record<Trend, string> = {
  ok: 'border-mint-500/30 bg-mint-50 text-mint-600',
  warn: 'border-amber-500/30 bg-amber-50 text-amber-600',
  bad: 'border-red-200 bg-red-50 text-red-600',
  idle: 'border-line bg-surface-soft text-ink-400',
}
</script>

<template>
  <div data-testid="flow-page" class="mx-auto w-full max-w-[1200px] px-4 py-6">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div class="min-w-0">
        <h1 class="text-xl font-semibold tracking-tight text-ink-900">业务流程闭环</h1>
        <p class="mt-1 text-xs text-ink-500">
          采集 → 清洗入库 → 查询 → 反馈 → 审核 → 版本生效 → 重采 / 热点；数字全部来自
          <code class="rounded bg-surface-soft px-1 py-0.5 text-[11px] text-ink-600">
            GET /api/v1/flow
          </code>
          实时聚合。
        </p>
      </div>
      <div class="flex items-center gap-2">
        <span v-if="data" class="text-[11px] text-ink-400">数据截止 {{ data.generatedAt }}</span>
        <button
          type="button"
          data-testid="flow-refresh"
          class="h-8 rounded-[10px] border border-line bg-surface px-3 text-xs text-ink-600 transition hover:border-line-strong disabled:opacity-60"
          :disabled="loading"
          @click="load"
        >
          {{ loading ? '读取中…' : '刷新' }}
        </button>
      </div>
    </header>

    <p
      v-if="error"
      data-testid="flow-error"
      class="mt-4 rounded-card border border-amber-200 bg-amber-50 px-4 py-2.5 text-[11px] leading-relaxed text-amber-700"
    >
      闭环接口暂不可用（{{ error }}）。下方数字显示为「暂无数据」，不代表
      0；接口恢复后点「刷新」即可。
    </p>

    <div v-if="loading && !data" class="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <div
        v-for="n in 7"
        :key="n"
        class="h-44 animate-pulse rounded-card border border-line bg-surface"
      />
    </div>

    <section v-else class="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="业务闭环环节">
      <article
        v-for="step in steps"
        :key="step.key"
        data-testid="flow-step"
        :data-step="step.key"
        class="flex min-w-0 flex-col overflow-hidden rounded-card border border-line bg-surface p-4 shadow-card"
        :class="step.wide ? 'sm:col-span-2 xl:col-span-3' : ''"
      >
        <div class="flex items-center gap-2">
          <span
            class="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[11px] font-semibold"
            :class="toneClass[step.tone]"
          >
            {{ step.index }}
          </span>
          <h2 class="min-w-0 text-sm font-semibold text-ink-900">{{ step.title }}</h2>
          <span
            data-testid="flow-chip"
            class="ml-auto shrink-0 rounded-full border px-2 py-0.5 text-[10px]"
            :class="trendClass[step.chip.tone]"
          >
            {{ step.chip.text }}
          </span>
        </div>

        <p class="mt-2 text-[11px] leading-relaxed text-ink-500">{{ step.subtitle }}</p>

        <dl class="mt-3 flex flex-wrap gap-x-5 gap-y-2">
          <div v-for="metric in step.metrics" :key="metric.label" class="min-w-0">
            <dt class="text-[10px] text-ink-400">{{ metric.label }}</dt>
            <dd class="mt-0.5 text-lg font-semibold leading-tight tracking-tight text-ink-900">
              <span v-if="hasValue(metric.value)" data-testid="flow-number">
                {{ formatNumber(metric.value) }}
              </span>
              <span v-else data-testid="flow-empty" class="text-xs font-normal text-ink-400">
                暂无数据
              </span>
            </dd>
          </div>
        </dl>

        <ul class="mt-3 space-y-1 border-t border-line pt-2.5">
          <li
            v-for="(event, index) in step.events"
            :key="index"
            class="break-words text-[11px] leading-relaxed text-ink-500"
            :class="index === 0 ? 'text-ink-700' : ''"
          >
            {{ event }}
          </li>
          <li
            v-if="step.success"
            data-testid="flow-last-success"
            class="break-words text-[11px] leading-relaxed text-mint-600"
          >
            {{ step.success }}
          </li>
        </ul>

        <p
          v-if="step.note"
          class="mt-2 rounded-lg bg-surface-soft px-2.5 py-1.5 text-[10px] leading-relaxed text-ink-400"
        >
          {{ step.note }}
        </p>

        <RouterLink
          :to="step.entry.to"
          class="mt-auto inline-flex items-center gap-1 pt-3 text-[11px] font-medium text-brand-600 transition hover:text-brand-500"
        >
          {{ step.entry.label }}
          <span aria-hidden="true">→</span>
        </RouterLink>
      </article>
    </section>

    <section
      class="mt-6 min-w-0 rounded-card border border-line bg-surface p-4 shadow-card"
      aria-labelledby="flow-evidence-title"
    >
      <h2 id="flow-evidence-title" class="text-sm font-semibold text-ink-900">证据与复现</h2>
      <p class="mt-1 text-[11px] leading-relaxed text-ink-500">
        每个环节都有对应的实测证据：部署、接口、单测、反馈闭环、版本来源、抓取任务与热点网格。
      </p>
      <a
        data-testid="flow-evidence-link"
        :href="EVIDENCE_DOC"
        target="_blank"
        rel="noreferrer"
        class="mt-2 inline-flex items-center gap-1 text-xs font-medium text-brand-600 transition hover:text-brand-500"
      >
        docs/evidence/README.md
        <span aria-hidden="true">↗</span>
      </a>
      <ul class="mt-2 flex flex-wrap gap-1.5">
        <li
          v-for="item in EVIDENCE_ITEMS"
          :key="item.code"
          class="rounded-md bg-surface-soft px-1.5 py-0.5 text-[10px] text-ink-500"
        >
          {{ item.code }} {{ item.label }}
        </li>
      </ul>
    </section>
  </div>
</template>
