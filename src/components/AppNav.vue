<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { isLoggedIn } from '@/api/auth'
import { toast } from '@/lib/toast'
import { isMenuItemActive, isMenuTargetActive, primaryMenu, type MenuItem } from '@/router/menu'

const route = useRoute()
const router = useRouter()

const authed = ref(isLoggedIn())
const desktopOpen = ref<string | null>(null)
const mobileOpen = ref(false)
const root = ref<HTMLElement | null>(null)

function refreshAuth(): void {
  authed.value = isLoggedIn()
}

function itemActive(item: MenuItem): boolean {
  return isMenuItemActive(item, route.path, route.query)
}

function childActive(item: MenuItem): boolean {
  return isMenuTargetActive(item.to, route.path, route.query)
}

function toggleDesktop(key: string): void {
  refreshAuth()
  desktopOpen.value = desktopOpen.value === key ? null : key
}

function toggleMobile(): void {
  refreshAuth()
  mobileOpen.value = !mobileOpen.value
}

function closeAll(): void {
  desktopOpen.value = null
  mobileOpen.value = false
}

/** 未登录不进入运营页取数，只提示并落到 /admin 登录面板 */
function requireLogin(item: MenuItem): void {
  desktopOpen.value = null
  mobileOpen.value = false
  toast(`${item.label}需要运营账号，请先登录`, 'error')
  void router.push(item.to)
}

function onDocumentClick(event: MouseEvent): void {
  const target = event.target as Node | null
  if (target && root.value?.contains(target)) return
  desktopOpen.value = null
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') closeAll()
}

onMounted(() => {
  refreshAuth()
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onKeydown)
  window.addEventListener('focus', refreshAuth)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onKeydown)
  window.removeEventListener('focus', refreshAuth)
})

watch(
  () => route.fullPath,
  () => {
    closeAll()
    refreshAuth()
  },
)
</script>

<template>
  <div ref="root" class="flex min-w-0 flex-1 items-center">
    <!-- 桌面端：一级横排 + 二级下拉 -->
    <nav class="hidden min-w-0 items-center gap-0.5 lg:flex xl:gap-1" aria-label="主导航">
      <div v-for="item in primaryMenu" :key="item.key" class="relative">
        <template v-if="item.children?.length">
          <button
            type="button"
            :data-testid="`nav-group-${item.key}`"
            class="flex items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[13px] transition xl:px-3"
            :class="
              itemActive(item)
                ? 'bg-brand-50 font-medium text-brand-600'
                : 'text-ink-500 hover:bg-surface-soft hover:text-ink-900'
            "
            :aria-expanded="desktopOpen === item.key"
            aria-haspopup="true"
            @click="toggleDesktop(item.key)"
          >
            {{ item.label }}
            <svg
              class="h-3 w-3 text-ink-400 transition"
              :class="{ 'rotate-180': desktopOpen === item.key }"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
            >
              <path d="M6 9l6 6 6-6" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>

          <Transition
            enter-active-class="transition duration-150 ease-out"
            enter-from-class="translate-y-1 opacity-0"
            leave-active-class="transition duration-100 ease-in"
            leave-to-class="translate-y-1 opacity-0"
          >
            <div
              v-if="desktopOpen === item.key"
              :data-testid="`nav-submenu-${item.key}`"
              class="absolute left-0 top-[calc(100%+0.35rem)] z-[1200] w-60 overflow-hidden rounded-card border border-line bg-surface p-1.5 shadow-float"
              role="menu"
            >
              <template v-for="child in item.children" :key="child.key">
                <RouterLink
                  v-if="!child.requiresAuth || authed"
                  :to="child.to"
                  role="menuitem"
                  class="flex items-start justify-between gap-2 rounded-xl px-3 py-2 transition"
                  :class="
                    childActive(child)
                      ? 'bg-brand-50 text-brand-600'
                      : 'text-ink-700 hover:bg-surface-soft'
                  "
                  :data-testid="`nav-child-${child.key}`"
                  @click="closeAll"
                >
                  <span class="min-w-0">
                    <span class="block text-xs font-medium">{{ child.label }}</span>
                    <span class="mt-0.5 block text-[10px] text-ink-400">{{ child.hint }}</span>
                  </span>
                  <span
                    v-if="childActive(child)"
                    class="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500"
                  />
                </RouterLink>

                <button
                  v-else
                  type="button"
                  role="menuitem"
                  :data-testid="`nav-child-${child.key}`"
                  class="flex w-full items-start justify-between gap-2 rounded-xl px-3 py-2 text-left transition hover:bg-surface-soft"
                  @click="requireLogin(child)"
                >
                  <span class="min-w-0">
                    <span class="flex items-center gap-1 text-xs font-medium text-ink-700">
                      {{ child.label }}
                      <svg
                        class="h-3 w-3 text-ink-400"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="1.8"
                      >
                        <rect x="5" y="10" width="14" height="10" rx="2" />
                        <path d="M8 10V7a4 4 0 118 0v3" stroke-linecap="round" />
                      </svg>
                    </span>
                    <span class="mt-0.5 block text-[10px] text-ink-400">
                      {{ child.hint }} · 需登录
                    </span>
                  </span>
                </button>
              </template>
            </div>
          </Transition>
        </template>

        <RouterLink
          v-else-if="!item.requiresAuth || authed"
          :to="item.to"
          :data-testid="`nav-link-${item.key}`"
          class="flex items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[13px] transition xl:px-3"
          :class="
            itemActive(item)
              ? 'bg-brand-50 font-medium text-brand-600'
              : 'text-ink-500 hover:bg-surface-soft hover:text-ink-900'
          "
        >
          {{ item.label }}
        </RouterLink>

        <button
          v-else
          type="button"
          :data-testid="`nav-link-${item.key}`"
          class="flex items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[13px] text-ink-500 transition hover:bg-surface-soft hover:text-ink-900 xl:px-3"
          @click="requireLogin(item)"
        >
          {{ item.label }}
          <svg
            class="h-3 w-3 text-ink-400"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
          >
            <rect x="5" y="10" width="14" height="10" rx="2" />
            <path d="M8 10V7a4 4 0 118 0v3" stroke-linecap="round" />
          </svg>
        </button>
      </div>
    </nav>

    <!-- 移动端：抽屉入口，收起时不占位、不压地图 -->
    <button
      type="button"
      data-testid="nav-mobile-toggle"
      class="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px] text-ink-600 transition hover:bg-surface-soft lg:hidden"
      :aria-expanded="mobileOpen"
      aria-label="打开主导航"
      @click="toggleMobile"
    >
      <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path
          v-if="!mobileOpen"
          d="M4 7h16M4 12h16M4 17h16"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <path v-else d="M6 6l12 12M18 6L6 18" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <span class="hidden sm:inline">{{ mobileOpen ? '收起' : '菜单' }}</span>
    </button>
  </div>

  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-150 ease-out"
      enter-from-class="-translate-y-2 opacity-0"
      leave-active-class="transition duration-100 ease-in"
      leave-to-class="-translate-y-2 opacity-0"
    >
      <div v-if="mobileOpen" class="fixed inset-0 top-14 z-[1150] lg:hidden">
        <div class="absolute inset-0 bg-ink-900/25" @click="mobileOpen = false" />
        <div
          data-testid="nav-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="主导航"
          class="relative max-h-[calc(100vh-3.5rem)] overflow-y-auto border-b border-line bg-surface px-3 pb-4 pt-1 shadow-float"
        >
          <section
            v-for="item in primaryMenu"
            :key="item.key"
            class="border-b border-line py-2 last:border-b-0"
          >
            <RouterLink
              v-if="!item.children?.length && (!item.requiresAuth || authed)"
              :to="item.to"
              class="flex items-center justify-between rounded-lg px-2 py-2 text-sm font-medium text-ink-900 transition hover:bg-surface-soft"
              :class="itemActive(item) ? 'text-brand-600' : ''"
              :data-testid="`nav-mobile-${item.key}`"
              @click="closeAll"
            >
              {{ item.label }}
              <span class="text-[10px] font-normal text-ink-400">{{ item.hint }}</span>
            </RouterLink>

            <button
              v-else-if="!item.children?.length"
              type="button"
              :data-testid="`nav-mobile-${item.key}`"
              class="flex w-full items-center justify-between rounded-lg px-2 py-2 text-left text-sm font-medium text-ink-900 transition hover:bg-surface-soft"
              @click="requireLogin(item)"
            >
              <span class="flex items-center gap-1">
                {{ item.label }}
                <svg
                  class="h-3 w-3 text-ink-400"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.8"
                >
                  <rect x="5" y="10" width="14" height="10" rx="2" />
                  <path d="M8 10V7a4 4 0 118 0v3" stroke-linecap="round" />
                </svg>
              </span>
              <span class="text-[10px] font-normal text-ink-400">需登录</span>
            </button>

            <template v-else>
              <p class="px-2 pb-1 text-[10px] font-medium uppercase tracking-wide text-ink-400">
                {{ item.label }}
              </p>
              <div class="grid gap-0.5">
                <template v-for="child in item.children" :key="child.key">
                  <RouterLink
                    v-if="!child.requiresAuth || authed"
                    :to="child.to"
                    class="flex items-center justify-between gap-2 rounded-lg px-2 py-2 text-[13px] transition"
                    :class="
                      childActive(child)
                        ? 'bg-brand-50 font-medium text-brand-600'
                        : 'text-ink-700 hover:bg-surface-soft'
                    "
                    :data-testid="`nav-mobile-${child.key}`"
                    @click="closeAll"
                  >
                    <span>{{ child.label }}</span>
                    <span class="text-[10px] text-ink-400">{{ child.hint }}</span>
                  </RouterLink>

                  <button
                    v-else
                    type="button"
                    :data-testid="`nav-mobile-${child.key}`"
                    class="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-[13px] text-ink-700 transition hover:bg-surface-soft"
                    @click="requireLogin(child)"
                  >
                    <span class="flex items-center gap-1">
                      {{ child.label }}
                      <svg
                        class="h-3 w-3 text-ink-400"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="1.8"
                      >
                        <rect x="5" y="10" width="14" height="10" rx="2" />
                        <path d="M8 10V7a4 4 0 118 0v3" stroke-linecap="round" />
                      </svg>
                    </span>
                    <span class="text-[10px] text-ink-400">需登录</span>
                  </button>
                </template>
              </div>
            </template>
          </section>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
