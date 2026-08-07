import type { MascotNotificationEvent } from '@shared/types/electron'

/**
 * マスコット通知をbest-effortで送る。
 * preload APIの欠落、同期例外、IPC Promiseのrejectはいずれも主要処理へ伝播させない。
 */
export function notifyMascotEventSafely(mascotEvent: MascotNotificationEvent): void {
  try {
    const bridge = window.mogulis
    const notify = bridge?.notifyMascotEvent
    if (typeof notify !== 'function') return

    void Promise.resolve(notify.call(bridge, mascotEvent)).catch(() => undefined)
  } catch {
    // マスコットは補助機能なので、同期的なbridge/IPCエラーも主要処理へ伝播させない。
  }
}
