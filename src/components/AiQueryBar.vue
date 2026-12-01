<script setup lang="ts">
import { computed, ref } from 'vue'

import {
  parseAiQuery,
  type AiNumericRange,
  type AiQueryFilters,
  type AiQueryResponse,
} from '@/api/ai'
import { hasAnyAiFilter } from '@/lib/ai-filters'
import { SHENZHEN_DISTRICTS } from '@/types/poi'

const emit = defineEmits<{ (e: 'apply', filters: AiQueryFilters): void }>()

const SERVICE_OPTIONS = ['对公', '对私', '保管箱', 'VIP', '自助'] as const
const BRANCH_OPTIONS = [
  { value: 'branch', label: '网点' },
  { value: 'atm', label: 'ATM' },
  { value: 'all', label: '不限' },
] as const

interface Chip {
  key: string
  label: string
}

const text = ref('')
const loading = ref(false)
const error = ref('')
const result = ref<AiQueryResponse | null>(null)
const draft = ref<AiQueryFilters>({})
const editSnapshot = ref<AiQueryFilters>({})
const editing = ref(false)

const chips = computed<Chip[]>(() => {
  const filters = draft.value
  const list: Chip[] = []
  if (filters.district) list.push({ key: 'district', label: `区域：${filters.district}` })
  if (filters.brand) list.push({ key: 'brand', label: `品牌：${filters.brand}` })
  if (filters.branchType) {
    list.push({ key: 'branchType', label: `类型：${branchLabel(filters.branchType)}` })
  }
  for (const service of filters.serviceTypes ?? []) {
    list.push({ key: `service:${service}`, label: `服务：${service}` })
  }
  if (filters.openingHours?.weekend) list.push({ key: 'weekend', label: '周末营业' })
  if (filters.openingHours?.holiday) list.push({ key: 'holiday', label: '节假日营业' })
  if (filters.priceRange) list.push({ key: 'price', label: priceLabel(filters.priceRange) })
  if (filters.yearRange) list.push({ key: 'year', label: yearLabel(filters.yearRange) })
  return list
})

const engineLabel = computed(() => (result.value?.engine === 'llm' ? 'AI 解析' : '规则解析'))
const confidenceLabel = computed(() => `${Math.round((result.value?.confidence ?? 0) * 100)}%`)
const unsupportedText = computed(() => (result.value?.unsupported ?? []).join(' / '))

function cloneFilters(filters: AiQueryFilters): AiQueryFilters {
  return JSON.parse(JSON.stringify(filters)) as AiQueryFilters
}

function branchLabel(value: 'branch' | 'atm' | 'all'): string {
  return BRANCH_OPTIONS.find((option) => option.value === value)?.label ?? value
}

function formatWan(value: number): string {
  const wan = value / 10_000
  return Number.isInteger(wan) ? `${wan} 万` : `${wan.toFixed(1)} 万`
}

function priceLabel(range: AiNumericRange): string {
  const min = range.min ?? null
  const max = range.max ?? null
  if (max !== null && (min === null || min === 0)) return `均价：${formatWan(max)}以下`
  if (min !== null && max !== null) return `均价：${formatWan(min)}–${formatWan(max)}`
  if (min === null) return '均价：不限'
  return `均价：${formatWan(min)}以上`
}

function yearLabel(range: AiNumericRange): string {
  const min = range.min ?? null
  const max = range.max ?? null
  if (min !== null && max !== null) return `建成年份：${min}–${max}`
  if (min !== null) return `建成年份：${min} 年后`
  return `建成年份：${max} 年前`
}

function applyDraft(): void {
  emit('apply', cloneFilters(draft.value))
}

async function submit(): Promise<void> {
  const value = text.value.trim()
  if (!value || loading.value) return
  loading.value = true
  error.value = ''
  try {
    const response = await parseAiQuery(value)
    if (!hasAnyAiFilter(response.filters)) {
      error.value = '没理解，已保留原筛选'
      return
    }
    result.value = response
    draft.value = cloneFilters(response.filters)
    editing.value = false
    applyDraft()
  } catch {
    error.value = '没理解，已保留原筛选'
  } finally {
    loading.value = false
  }
}

function removeChip(chip: Chip): void {
  if (!result.value) return
  const next = cloneFilters(draft.value)
  if (chip.key.startsWith('service:')) {
    const service = chip.key.slice('service:'.length)
    next.serviceTypes = (next.serviceTypes ?? []).filter((item) => item !== service)
  } else if (chip.key === 'district') {
    next.district = null
  } else if (chip.key === 'brand') {
    next.brand = null
  } else if (chip.key === 'branchType') {
    next.branchType = null
  } else if (chip.key === 'weekend' || chip.key === 'holiday') {
    const opening = { ...(next.openingHours ?? {}) }
    if (chip.key === 'weekend') opening.weekend = false
    else opening.holiday = false
    next.openingHours = opening.weekend || opening.holiday ? opening : null
  } else if (chip.key === 'price') {
    next.priceRange = null
  } else if (chip.key === 'year') {
    next.yearRange = null
  }
  draft.value = next
  applyDraft()
}

function clearAll(): void {
  text.value = ''
  result.value = null
  draft.value = {}
  editing.value = false
  error.value = ''
  emit('apply', {})
}

function startEdit(): void {
  if (!result.value) return
  editSnapshot.value = cloneFilters(draft.value)
  editing.value = true
}

function cancelEdit(): void {
  draft.value = cloneFilters(editSnapshot.value)
  editing.value = false
}

function applyEdit(): void {
  editing.value = false
  applyDraft()
}

function toggleService(service: string): void {
  const current = draft.value.serviceTypes ?? []
  draft.value.serviceTypes = current.includes(service)
    ? current.filter((item) => item !== service)
    : [...current, service]
}

function toggleOpening(kind: 'weekend' | 'holiday'): void {
  const opening = {
    weekend: Boolean(draft.value.openingHours?.weekend),
    holiday: Boolean(draft.value.openingHours?.holiday),
    ...draft.value.openingHours,
  }
  opening[kind] = !opening[kind]
  draft.value.openingHours = opening.weekend || opening.holiday ? opening : null
}

function setDistrict(value: string): void {
  draft.value.district = value || null
}

function setBrand(value: string): void {
  draft.value.brand = value.trim() || null
}

function setBranchType(value: string): void {
  draft.value.branchType = value ? (value as 'branch' | 'atm' | 'all') : null
}

function rangeWithValue(
  range: AiNumericRange | null | undefined,
  bound: 'min' | 'max',
  raw: string,
): AiNumericRange | null {
  const next: AiNumericRange = { ...(range ?? {}) }
  const value = raw === '' ? null : Number(raw)
  next[bound] = value !== null && Number.isFinite(value) ? value : null
  return next.min !== null || next.max !== null ? next : null
}

function setPrice(bound: 'min' | 'max', raw: string): void {
  draft.value.priceRange = rangeWithValue(draft.value.priceRange, bound, raw)
}

function setYear(bound: 'min' | 'max', raw: string): void {
  draft.value.yearRange = rangeWithValue(draft.value.yearRange, bound, raw)
}
</script>

<template>
  <div class="min-w-0 w-full" data-testid="ai-query">
    <form class="flex min-w-0 items-center gap-2" @submit.prevent="submit">
      <div class="relative min-w-0 flex-1">
        <svg
          class="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-brand-500"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          aria-hidden="true"
        >
          <path
            d="M12 3l1.6 4.7L18 9.4l-4.4 1.7L12 16l-1.6-4.9L6 9.4l4.4-1.7L12 3z"
            stroke-linejoin="round"
          />
          <path
            d="M19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8L19 14z"
            stroke-linejoin="round"
          />
        </svg>
        <input
          v-model="text"
          data-testid="ai-query-input"
          class="h-9 w-full rounded-[10px] border border-brand-500/30 bg-surface pl-9 pr-3 text-xs text-ink-700 outline-none transition placeholder:text-ink-400 focus:border-brand-500 disabled:opacity-60"
          placeholder="AI 查询：例如“福田区周末营业、有保管箱的建行”"
          aria-label="AI 查询"
          :disabled="loading"
        />
      </div>
      <button
        type="submit"
        data-testid="ai-query-submit"
        class="h-9 shrink-0 rounded-[10px] bg-brand-500 px-3 text-xs font-medium text-white shadow-card transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
        :disabled="loading || !text.trim()"
      >
        {{ loading ? '解析中…' : 'AI 查询' }}
      </button>
    </form>

    <div v-if="result" class="mt-2 min-w-0" data-testid="ai-query-result">
      <div class="flex flex-wrap items-center gap-1.5">
        <span
          data-testid="ai-engine"
          class="rounded-full border border-brand-500/25 bg-brand-50 px-2 py-0.5 text-[10px] font-medium text-brand-600"
        >
          {{ engineLabel }} · {{ confidenceLabel }}
        </span>
        <span
          v-for="chip in chips"
          :key="chip.key"
          :data-testid="`ai-chip-${chip.key}`"
          class="inline-flex max-w-full items-center gap-1 rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] text-ink-600"
        >
          <span class="truncate">{{ chip.label }}</span>
          <button
            type="button"
            data-testid="ai-chip-remove"
            class="shrink-0 text-ink-400 transition hover:text-rose-500"
            :aria-label="`删除 ${chip.label}`"
            @click="removeChip(chip)"
          >
            ×
          </button>
        </span>
        <button
          type="button"
          data-testid="ai-edit"
          class="rounded-full border border-line px-2 py-0.5 text-[10px] text-ink-500 transition hover:border-brand-500/40 hover:text-brand-600"
          @click="startEdit"
        >
          调整
        </button>
        <button
          type="button"
          data-testid="ai-clear"
          class="rounded-full px-1.5 py-0.5 text-[10px] text-ink-400 transition hover:text-ink-700"
          @click="clearAll"
        >
          清除
        </button>
      </div>

      <p class="mt-1.5 truncate text-[11px] text-ink-400" data-testid="ai-explanation">
        {{ result.explanation }}
      </p>
      <p
        v-if="unsupportedText"
        class="mt-0.5 text-[10px] text-amber-600"
        data-testid="ai-unsupported"
      >
        未识别：{{ unsupportedText }}
      </p>

      <div
        v-if="editing"
        class="mt-2 rounded-[10px] border border-line bg-surface-soft/60 p-2.5"
        data-testid="ai-edit-panel"
      >
        <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <label class="block text-[10px] text-ink-400">
            区域
            <select
              data-testid="ai-edit-district"
              class="mt-1 h-8 w-full rounded-lg border border-line bg-surface px-2 text-[11px] text-ink-700 outline-none focus:border-brand-500"
              :value="draft.district ?? ''"
              @change="setDistrict(($event.target as HTMLSelectElement).value)"
            >
              <option value="">不限</option>
              <option v-for="district in SHENZHEN_DISTRICTS" :key="district" :value="district">
                {{ district }}
              </option>
            </select>
          </label>

          <label class="block text-[10px] text-ink-400">
            品牌
            <input
              data-testid="ai-edit-brand"
              class="mt-1 h-8 w-full rounded-lg border border-line bg-surface px-2 text-[11px] text-ink-700 outline-none focus:border-brand-500"
              :value="draft.brand ?? ''"
              placeholder="例如：中国建设银行"
              @input="setBrand(($event.target as HTMLInputElement).value)"
            />
          </label>

          <label class="block text-[10px] text-ink-400">
            类型
            <select
              data-testid="ai-edit-branch"
              class="mt-1 h-8 w-full rounded-lg border border-line bg-surface px-2 text-[11px] text-ink-700 outline-none focus:border-brand-500"
              :value="draft.branchType ?? ''"
              @change="setBranchType(($event.target as HTMLSelectElement).value)"
            >
              <option value="">不限</option>
              <option v-for="option in BRANCH_OPTIONS" :key="option.value" :value="option.value">
                {{ option.label }}
              </option>
            </select>
          </label>

          <div class="text-[10px] text-ink-400 sm:col-span-2">
            服务类型
            <div class="mt-1 flex flex-wrap gap-1.5">
              <label
                v-for="service in SERVICE_OPTIONS"
                :key="service"
                class="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2 py-0.5 text-[10px] text-ink-600"
              >
                <input
                  type="checkbox"
                  class="h-3 w-3 accent-brand-500"
                  :checked="draft.serviceTypes?.includes(service)"
                  @change="toggleService(service)"
                />
                {{ service }}
              </label>
            </div>
          </div>

          <div class="text-[10px] text-ink-400">
            营业时间
            <div class="mt-1 flex flex-wrap gap-1.5">
              <label
                class="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2 py-0.5 text-[10px] text-ink-600"
              >
                <input
                  type="checkbox"
                  class="h-3 w-3 accent-brand-500"
                  :checked="draft.openingHours?.weekend"
                  @change="toggleOpening('weekend')"
                />
                周末
              </label>
              <label
                class="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2 py-0.5 text-[10px] text-ink-600"
              >
                <input
                  type="checkbox"
                  class="h-3 w-3 accent-brand-500"
                  :checked="draft.openingHours?.holiday"
                  @change="toggleOpening('holiday')"
                />
                节假日
              </label>
            </div>
          </div>

          <label class="block text-[10px] text-ink-400">
            均价区间（元）
            <span class="mt-1 flex items-center gap-1">
              <input
                data-testid="ai-edit-price-min"
                type="number"
                min="0"
                class="h-8 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-[11px] text-ink-700 outline-none focus:border-brand-500"
                :value="draft.priceRange?.min ?? ''"
                placeholder="最低"
                @input="setPrice('min', ($event.target as HTMLInputElement).value)"
              />
              <span class="text-ink-300">–</span>
              <input
                data-testid="ai-edit-price-max"
                type="number"
                min="0"
                class="h-8 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-[11px] text-ink-700 outline-none focus:border-brand-500"
                :value="draft.priceRange?.max ?? ''"
                placeholder="最高"
                @input="setPrice('max', ($event.target as HTMLInputElement).value)"
              />
            </span>
          </label>

          <label class="block text-[10px] text-ink-400">
            建成年份
            <span class="mt-1 flex items-center gap-1">
              <input
                data-testid="ai-edit-year-min"
                type="number"
                min="1980"
                max="2100"
                class="h-8 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-[11px] text-ink-700 outline-none focus:border-brand-500"
                :value="draft.yearRange?.min ?? ''"
                placeholder="最早"
                @input="setYear('min', ($event.target as HTMLInputElement).value)"
              />
              <span class="text-ink-300">–</span>
              <input
                data-testid="ai-edit-year-max"
                type="number"
                min="1980"
                max="2100"
                class="h-8 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-[11px] text-ink-700 outline-none focus:border-brand-500"
                :value="draft.yearRange?.max ?? ''"
                placeholder="最晚"
                @input="setYear('max', ($event.target as HTMLInputElement).value)"
              />
            </span>
          </label>
        </div>

        <div class="mt-2 flex justify-end gap-2">
          <button
            type="button"
            data-testid="ai-edit-cancel"
            class="rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] text-ink-500 transition hover:border-line-strong"
            @click="cancelEdit"
          >
            取消
          </button>
          <button
            type="button"
            data-testid="ai-edit-apply"
            class="rounded-lg bg-brand-500 px-3 py-1 text-[11px] font-medium text-white transition hover:bg-brand-600"
            @click="applyEdit"
          >
            应用修改
          </button>
        </div>
      </div>
    </div>

    <p v-if="error" class="mt-1.5 text-[11px] text-rose-500" data-testid="ai-query-error">
      {{ error }}
    </p>
  </div>
</template>
