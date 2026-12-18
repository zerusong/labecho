interface BrandProps {
  compact?: boolean
  className?: string
  /** 窄屏只显示图形标识，避免导航拥挤 */
  hideTextOnMobile?: boolean
}

export function BrandMark({ size = 40 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="48" height="48" rx="13" fill="#04141F" />
      <circle cx="24" cy="24" r="14.5" stroke="#2FE0C2" strokeWidth="1.6" opacity="0.5" />
      <circle cx="24" cy="24" r="10.5" stroke="#2FE0C2" strokeWidth="1" opacity="0.25" />
      <path
        d="M16 26.5c2.4 0 2.4-5 4.8-5s2.4 8 4.8 8 2.4-11 4.8-11 2.4 6 4.8 6"
        stroke="#8BF0E2"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function Brand({ compact = false, className = '', hideTextOnMobile = false }: BrandProps) {
  return (
    <span className={`flex items-center gap-3 ${className}`}>
      <BrandMark size={compact ? 34 : 40} />
      <span className={hideTextOnMobile ? 'hidden leading-none sm:block' : 'leading-none'}>
        <span className="block text-[17px] font-semibold tracking-wide text-ink">实验台分身</span>
        <span className="mt-1 block font-mono text-[10px] uppercase tracking-[0.28em] text-steel">
          LabEcho
        </span>
      </span>
    </span>
  )
}
