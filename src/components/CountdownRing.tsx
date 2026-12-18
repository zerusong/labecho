import { Hourglass } from 'lucide-react'
import { formatCountdown, formatSeconds } from '../lib/time'

export type RingStatus = 'none' | 'running' | 'paused' | 'completed'

interface CountdownRingProps {
  remainingMs: number
  totalMs: number
  status: RingStatus
  plannedSec?: number
}

/** 大尺寸环形倒计时：使用真实时间戳计算剩余时间，状态一眼可辨 */
export function CountdownRing({ remainingMs, totalMs, status, plannedSec }: CountdownRingProps) {
  const size = 320
  const radius = 138
  const circumference = 2 * Math.PI * radius
  const ratio =
    status === 'completed'
      ? 1
      : totalMs > 0
        ? Math.min(1, Math.max(0, remainingMs / totalMs))
        : 0
  const dashOffset = circumference * (1 - ratio)

  const urgent = status === 'running' && remainingMs <= 5000
  const trackOpacity = status === 'none' ? 0.3 : 0.7

  return (
    <div
      className={`relative mx-auto aspect-square w-full max-w-[320px] ${
        status === 'completed' ? 'animate-expire' : ''
      }`}
    >
      <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full -rotate-90">
        <defs>
          <linearGradient id="ring-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#8BF0E2" />
            <stop offset="55%" stopColor="#2FE0C2" />
            <stop offset="100%" stopColor="#1B9C8C" />
          </linearGradient>
        </defs>
        {/* 外圈刻度装饰 */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius + 16}
          fill="none"
          stroke="#8BF0E2"
          strokeOpacity={0.14}
          strokeWidth="1"
          strokeDasharray="1 7"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#174255"
          strokeWidth="10"
          opacity={trackOpacity}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={status === 'completed' ? '#F2B24C' : 'url(#ring-gradient)'}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={status === 'none' ? circumference * 0.82 : dashOffset}
          className="transition-[stroke-dashoffset,stroke] duration-300 ease-linear"
          opacity={status === 'paused' ? 0.55 : 1}
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {status === 'none' ? (
          <>
            <Hourglass size={34} strokeWidth={1.4} className="mb-3 text-ice/45" />
            <p className="text-xl font-medium text-ice/80">本步无计时</p>
            <p className="mt-2 text-sm text-ice/40">按实验节奏操作即可</p>
          </>
        ) : (
          <>
            <p
              className={`font-mono text-[64px] font-medium leading-none tracking-tighter tabular-nums sm:text-[72px] ${
                urgent || status === 'completed' ? 'text-amber' : 'text-ice'
              }`}
            >
              {status === 'completed' ? '00:00' : formatCountdown(remainingMs)}
            </p>
            <p
              className={`mt-4 text-[13px] tracking-[0.2em] ${
                status === 'completed' ? 'text-amber' : 'text-ice/50'
              }`}
            >
              {status === 'completed'
                ? '计时结束 · 等待确认'
                : status === 'paused'
                  ? '计时已暂停'
                  : urgent
                    ? '即将结束'
                    : '剩余时间'}
            </p>
            {plannedSec ? (
              <p className="mt-2 font-mono text-[11px] tracking-wider text-ice/30">
                计划 {formatSeconds(plannedSec)}
              </p>
            ) : null}
          </>
        )}
      </div>
    </div>
  )
}
