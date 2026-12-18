import { useEffect, useRef, useState } from 'react'

type WakeLockSentinelLike = {
  release: () => Promise<void>
  addEventListener: (type: string, listener: () => void) => void
}

type WakeLockNavigator = Navigator & {
  wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> }
}

export type WakeLockState = 'unsupported' | 'idle' | 'active' | 'denied'

/** 请求屏幕常亮，避免实验中途自动锁屏；不支持时静默降级 */
export function useWakeLock(enabled: boolean): WakeLockState {
  const [state, setState] = useState<WakeLockState>('idle')
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null)

  useEffect(() => {
    const nav = navigator as WakeLockNavigator
    if (!enabled) {
      setState('idle')
      return
    }
    if (!nav.wakeLock) {
      setState('unsupported')
      return
    }
    let cancelled = false

    const request = async () => {
      if (cancelled || document.visibilityState !== 'visible') return
      try {
        const sentinel = await nav.wakeLock!.request('screen')
        if (cancelled) {
          void sentinel.release()
          return
        }
        sentinelRef.current = sentinel
        setState('active')
        sentinel.addEventListener('release', () => {
          if (!cancelled) setState('idle')
        })
      } catch {
        if (!cancelled) setState('denied')
      }
    }

    void request()
    const onVisible = () => {
      if (document.visibilityState === 'visible') void request()
    }
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
      const sentinel = sentinelRef.current
      sentinelRef.current = null
      if (sentinel) void sentinel.release().catch(() => undefined)
    }
  }, [enabled])

  return state
}
