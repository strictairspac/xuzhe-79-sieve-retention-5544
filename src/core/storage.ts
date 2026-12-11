import { meta } from './workspace'
import type { State } from './types'

export const storageKey = meta.slug + ':workspace:v1'

export function readState(): State | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (!data || !Array.isArray(data.items) || !Array.isArray(data.runs) || !Array.isArray(data.handoffs)) return
    if (!['operator', 'reviewer', 'reader'].includes(data.role)) return
    return data
  } catch {
    return undefined
  }
}

export function writeState(state: State) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存本次更改，请释放存储空间后重试，或先导出交接凭证。'
  }
}

/** 监听其它标签页写入的同站状态，供工作区合并跨标签页的并发提交 */
export function subscribeStorage(onChange: (state: State) => void) {
  if (typeof window === 'undefined') return () => undefined
  const handler = (event: StorageEvent) => {
    if (event.key !== storageKey || !event.newValue) return
    try {
      const data = JSON.parse(event.newValue)
      if (data && Array.isArray(data.items) && Array.isArray(data.runs) && Array.isArray(data.handoffs)) {
        onChange(data as State)
      }
    } catch {
      /* 忽略损坏的跨页消息 */
    }
  }
  window.addEventListener('storage', handler)
  return () => window.removeEventListener('storage', handler)
}
