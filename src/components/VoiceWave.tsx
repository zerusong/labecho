export type WaveState = 'listening' | 'speaking' | 'paused' | 'unsupported'

const BAR_HEIGHTS = [
  0.35, 0.62, 0.9, 0.5, 0.78, 1, 0.58, 0.86, 0.4, 0.72, 0.94, 0.52, 0.8, 0.66, 1, 0.44, 0.88,
  0.6, 0.76, 0.36, 0.92, 0.54, 0.7, 0.98, 0.48, 0.82, 0.62, 0.34,
]

interface VoiceWaveProps {
  state: WaveState
  className?: string
  bars?: number
}

/** 语音状态波纹：监听时青色跳动，播报时柔和呼吸，暂停时静止 */
export function VoiceWave({ state, className = '', bars = 28 }: VoiceWaveProps) {
  const heights = BAR_HEIGHTS.slice(0, bars)
  const active = state === 'listening' || state === 'speaking'

  return (
    <div
      className={`flex h-9 items-center justify-center gap-[3px] ${className}`}
      aria-hidden="true"
    >
      {heights.map((height, index) => {
        const barHeight = Math.max(4, Math.round(height * 30))
        const color =
          state === 'listening'
            ? 'bg-aqua'
            : state === 'speaking'
              ? 'bg-aqua-soft'
              : state === 'paused'
                ? 'bg-ice/25'
                : 'bg-ice/10'
        return (
          <span
            key={index}
            className={`w-[3px] rounded-full ${color} ${active ? 'animate-wave' : ''}`}
            style={{
              height: `${barHeight}px`,
              animationDelay: `${(index % 9) * 0.09}s`,
              animationDuration: state === 'speaking' ? '1.6s' : '1.05s',
              opacity: state === 'paused' ? 0.6 : 1,
              transform: !active ? 'scaleY(0.45)' : undefined,
            }}
          />
        )
      })}
    </div>
  )
}
