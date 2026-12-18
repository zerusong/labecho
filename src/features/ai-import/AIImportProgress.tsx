import { Check, Loader2, Sparkles, X } from 'lucide-react'
import { ANALYSIS_STAGE_LABELS, type AIAnalysisMode } from './types'

interface AIImportProgressProps {
  stage: number
  mode: AIAnalysisMode
  detail?: string
  onCancel: () => void
}

export function AIImportProgress({ stage, mode, detail, onCancel }: AIImportProgressProps) {
  return (
    <div className="flex min-h-[440px] flex-col items-center justify-center px-5 py-10 sm:px-10 sm:py-14">
      <div className="relative">
        <span className="absolute -inset-4 rounded-full bg-gradient-to-br from-aqua/25 via-[#7C9CFF]/20 to-[#B18CFF]/20 blur-xl" />
        <span className="absolute inset-0 animate-ping rounded-2xl border border-aqua/20" />
        <span className="relative flex h-20 w-20 items-center justify-center rounded-2xl border border-aqua/30 bg-gradient-to-br from-abyss via-[#123449] to-[#1A2B54] text-aqua shadow-glow">
          <Sparkles size={30} strokeWidth={1.5} className="animate-breathe" />
        </span>
      </div>

      <p className="mt-7 font-mono text-[10px] uppercase tracking-[0.26em] text-steel">
        {mode === 'ai' ? 'AI document analysis' : 'Local baseline parsing'}
      </p>
      <h3 className="mt-2 text-xl font-semibold tracking-tight text-ink">
        {mode === 'ai' ? 'AI 正在阅读文档' : '正在本地基础解析'}
      </h3>
      <p className="mt-2 min-h-[20px] max-w-md text-center text-[12px] leading-relaxed text-steel">
        {detail ||
          (mode === 'ai'
            ? '只发送你选中的文本，分析过程不会上传原始文件。'
            : '当前未配置 AI 模型，使用规则提取原文信息，不等同于真实 AI 分析。')}
      </p>

      <div className="mt-8 w-full max-w-md space-y-1.5">
        {ANALYSIS_STAGE_LABELS.map((label, index) => {
          const done = index < stage
          const active = index === stage
          return (
            <div
              key={label}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors ${
                active ? 'border border-aqua/20 bg-aqua/[0.06]' : 'border border-transparent'
              }`}
            >
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                  done
                    ? 'border-aqua-dim/30 bg-aqua/10 text-aqua-dim'
                    : active
                      ? 'border-aqua/30 bg-white text-aqua-dim'
                      : 'border-ink/10 bg-white text-steel/40'
                }`}
              >
                {done ? (
                  <Check size={12} strokeWidth={2.4} />
                ) : active ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <span className="h-1 w-1 rounded-full bg-current" />
                )}
              </span>
              <span
                className={`text-[13px] ${
                  done
                    ? 'text-steel'
                    : active
                      ? 'font-medium text-ink'
                      : 'text-steel/45'
                }`}
              >
                {label}
              </span>
            </div>
          )
        })}
      </div>

      <button type="button" onClick={onCancel} className="btn-ghost mt-7 text-xs text-steel">
        <X size={14} />
        取消分析
      </button>
    </div>
  )
}
