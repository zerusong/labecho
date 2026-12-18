import { ShieldCheck } from 'lucide-react'

export function SafetyNotice({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <p className="flex items-start gap-2 text-xs leading-relaxed text-steel">
        <ShieldCheck size={14} className="mt-0.5 shrink-0 text-aqua-dim" />
        本工具仅用于实验流程辅助与记录，不能替代实验室安全规范、正式操作规程及指导教师的监督。
      </p>
    )
  }

  return (
    <div className="flex items-start gap-3 rounded-xl border border-ink/[0.08] bg-white/60 px-4 py-3.5">
      <ShieldCheck size={17} className="mt-0.5 shrink-0 text-aqua-dim" />
      <div>
        <p className="text-[13px] font-medium text-ink">安全与教学边界</p>
        <p className="mt-1 text-xs leading-relaxed text-steel">
          本工具仅用于实验流程辅助与记录，不能替代实验室安全规范、正式操作规程及指导教师的监督。实验操作请以正式规程与教师指导为准。
        </p>
      </div>
    </div>
  )
}
