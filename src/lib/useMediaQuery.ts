import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'

/** 轻量媒体查询：替代 @vueuse/core 的 useMediaQuery，避免为单一能力引入整包。 */
export function useMediaQuery(query: string): Ref<boolean> {
  const matches = ref(false)
  let media: MediaQueryList | null = null

  const update = () => {
    matches.value = media?.matches ?? false
  }

  onMounted(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    media = window.matchMedia(query)
    update()
    media.addEventListener('change', update)
  })

  onBeforeUnmount(() => {
    media?.removeEventListener('change', update)
  })

  return matches
}
