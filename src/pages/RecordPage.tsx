import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  Copy,
  Download,
  Eye,
  FileText,
  FlaskConical,
  Pencil,
  Printer,
  Save,
  ShieldCheck,
  Timer,
  TriangleAlert,
  X,
} from 'lucide-react'
import type { LabRecord } from '../types'
import { findRecord, saveRecord } from '../lib/storage'
import {
  getEffectiveSections,
  recordToMarkdown,
  recordToPlainText,
  timerText,
} from '../lib/records'
import { formatClock, formatDate, formatDateSlug, formatDateTime, formatDuration } from '../lib/time'
import { Timeline } from '../components/Timeline'

interface Draft {
  observations: string
  anomalies: string
  pending: string
  notes: string
}

function SectionTitle({ index, title, aside }: { index: string; title: string; aside?: ReactNode }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-3 border-b border-ink/[0.07] pb-3">
      <div className="flex items-center gap-3">
        <span className="font-mono text-[10px] tracking-[0.2em] text-steel/70">{index}</span>
        <h2 className="text-[15px] font-semibold tracking-wide text-ink">{title}</h2>
      </div>
      {aside}
    </div>
  )
}

export default function RecordPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [record, setRecord] = useState<LabRecord | undefined>(() => (id ? findRecord(id) : undefined))
  const [editing, setEditing] = useState(
    () => new URLSearchParams(window.location.search).get('edit') === '1',
  )
  const [draft, setDraft] = useState<Draft>({ observations: '', anomalies: '', pending: '', notes: '' })
  const [notice, setNotice] = useState('')
  const [showFresh, setShowFresh] = useState(
    () => new URLSearchParams(window.location.search).get('fresh') === '1',
  )

  useEffect(() => {
    if (!notice) return
    const timerId = window.setTimeout(() => setNotice(''), 2600)
    return () => window.clearTimeout(timerId)
  }, [notice])

  useEffect(() => {
    if (record) {
      const sections = getEffectiveSections(record)
      setDraft({
        observations: sections.observations.join('\n'),
        anomalies: sections.anomalies.join('\n'),
        pending: sections.pending.join('\n'),
        notes: sections.notes,
      })
    }
  }, [record])

  if (!record) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-mist px-6 text-center">
        <p className="font-mono text-xs uppercase tracking-[0.28em] text-steel">404 / Not found</p>
        <h1 className="text-2xl font-semibold text-ink">没有找到这份实验记录</h1>
        <p className="max-w-sm text-sm leading-relaxed text-steel">
          它可能已被删除。历史记录仅保存在当前浏览器中，请确认你使用的是同一台设备与浏览器。
        </p>
        <Link to="/" className="btn-primary mt-2">
          返回首页
        </Link>
      </div>
    )
  }

  const sections = getEffectiveSections(record)
  const generated = getEffectiveSections({ ...record, edits: undefined })

  const handleStartEdit = () => {
    setDraft({
      observations: sections.observations.join('\n'),
      anomalies: sections.anomalies.join('\n'),
      pending: sections.pending.join('\n'),
      notes: sections.notes,
    })
    setEditing(true)
    setShowFresh(false)
  }

  const handleSave = () => {
    const updated: LabRecord = {
      ...record,
      edits: {
        observations: draft.observations,
        anomalies: draft.anomalies,
        pending: draft.pending,
        notes: draft.notes,
      },
      updatedAt: Date.now(),
    }
    saveRecord(updated)
    setRecord(updated)
    setEditing(false)
    setNotice('修改已保存到本机')
  }

  const handleResetGenerated = () => {
    setDraft({
      observations: generated.observations.join('\n'),
      anomalies: generated.anomalies.join('\n'),
      pending: generated.pending.join('\n'),
      notes: '',
    })
    setNotice('已恢复为自动生成内容，保存后生效')
  }

  const copyFullText = async () => {
    const text = recordToPlainText(record)
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
      } else {
        throw new Error('clipboard unavailable')
      }
      setNotice('实验记录全文已复制')
    } catch {
      const textarea = document.createElement('textarea')
      textarea.value = text
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      const ok = document.execCommand('copy')
      textarea.remove()
      setNotice(ok ? '实验记录全文已复制' : '复制失败，请手动选择文本')
    }
  }

  const exportMarkdown = () => {
    const markdown = recordToMarkdown(record)
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    const safeName = record.experimentName.replace(/[\\/:*?"<>|]/g, '-')
    anchor.href = url
    anchor.download = `实验记录-${safeName}-${formatDateSlug(record.startedAt)}.md`
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    URL.revokeObjectURL(url)
    setNotice('Markdown 文件已导出')
  }

  const handlePrint = () => {
    window.print()
  }

  const executedSteps = record.steps.filter((step) => step.timerStatus !== 'not-executed').length
  const displayObservations = editing ? draft.observations.split('\n').filter((line) => line.trim()) : sections.observations
  const displayAnomalies = editing ? draft.anomalies.split('\n').filter((line) => line.trim()) : sections.anomalies
  const displayPending = editing ? draft.pending.split('\n').filter((line) => line.trim()) : sections.pending

  return (
    <div className="min-h-dvh bg-mist">
      <header className="no-print sticky top-0 z-30 border-b border-ink/5 bg-mist/90 backdrop-blur-md">
        <div className="mx-auto flex min-h-[64px] max-w-4xl flex-wrap items-center justify-between gap-2 px-5 py-2 sm:px-8">
          <button type="button" onClick={() => navigate('/')} className="btn-ghost -ml-2 px-3">
            <ArrowLeft size={17} />
            返回首页
          </button>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <button type="button" onClick={copyFullText} className="btn-ghost px-3 py-2 text-xs">
              <Copy size={14} />
              复制全文
            </button>
            <button type="button" onClick={exportMarkdown} className="btn-ghost px-3 py-2 text-xs">
              <Download size={14} />
              导出 MD
            </button>
            <button type="button" onClick={handlePrint} className="btn-ghost px-3 py-2 text-xs">
              <Printer size={14} />
              打印 / PDF
            </button>
            {editing ? (
              <>
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="btn-outline px-3 py-2 text-xs"
                >
                  <X size={14} />
                  取消
                </button>
                <button type="button" onClick={handleSave} className="btn-primary px-3 py-2 text-xs">
                  <Save size={14} />
                  保存修改
                </button>
              </>
            ) : (
              <button type="button" onClick={handleStartEdit} className="btn-primary px-3 py-2 text-xs">
                <Pencil size={14} />
                编辑记录
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-8 sm:py-10">
        {showFresh && (
          <div className="no-print mb-5 flex items-start justify-between gap-3 rounded-xl border border-aqua-dim/25 bg-aqua/[0.08] px-4 py-3">
            <p className="flex items-start gap-2 text-[13px] leading-relaxed text-aqua-dim">
              <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
              实验记录已生成并保存在本机。你可以继续编辑、复制全文、导出 Markdown 或打印为 PDF。
            </p>
            <button
              type="button"
              aria-label="关闭提示"
              onClick={() => setShowFresh(false)}
              className="shrink-0 rounded-full p-1 text-aqua-dim/70 transition hover:bg-aqua/10"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {editing && (
          <div className="no-print mb-5 flex items-start gap-2 rounded-xl border border-amber/30 bg-amber/[0.08] px-4 py-3 text-[12px] leading-relaxed text-[#8A5A12]">
            编辑模式：可直接修改实验现象、异常情况、待补充内容与备注。操作时间轴记录不会被修改。
          </div>
        )}

        {notice && (
          <div className="no-print fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full border border-ink/10 bg-deep px-4 py-2.5 text-xs text-ice shadow-instrument animate-rise">
            {notice}
          </div>
        )}

        <div className="no-print mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {[
            {
              icon: TriangleAlert,
              label: '异常记录',
              value: `${record.anomalies.length} 条`,
              accent: record.anomalies.length > 0 ? 'text-[#9A6A12]' : 'text-steel',
            },
            {
              icon: Eye,
              label: '现象记录',
              value: `${record.observations.length} 条`,
              accent: 'text-aqua-dim',
            },
            {
              icon: Timer,
              label: '实验总时长',
              value: formatDuration(record.totalDurationMs),
              accent: 'text-ink',
            },
            {
              icon: CheckCircle2,
              label: '完成步骤',
              value: `${executedSteps} / ${record.steps.length}`,
              accent: 'text-ink',
            },
          ].map(({ icon: Icon, label, value, accent }) => (
            <div
              key={label}
              className="rounded-xl border border-ink/[0.08] bg-white px-3.5 py-3 shadow-[0_1px_2px_rgba(10,36,50,0.03)]"
            >
              <p className="flex items-center gap-1.5 text-[11px] text-steel">
                <Icon size={12} className={accent} />
                {label}
              </p>
              <p className={`mt-1.5 text-[18px] font-semibold tabular-nums ${accent}`}>{value}</p>
            </div>
          ))}
        </div>

        <article className="print-area rounded-2xl border border-ink/[0.08] bg-white px-5 py-7 shadow-[0_1px_2px_rgba(10,36,50,0.04)] sm:px-10 sm:py-10">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.24em] text-steel">
                <FileText size={12} />
                Lab record · 自动生成
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-tight tracking-tight text-ink sm:text-[34px]">
                {record.experimentName}
              </h1>
              <p className="mt-3 max-w-2xl text-[14px] leading-7 text-steel">
                <span className="text-steel/60">实验目的：</span>
                {record.purpose || '未填写'}
              </p>
            </div>
            <span className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-ink/10 bg-mist text-aqua-dim sm:flex">
              <FlaskConical size={22} strokeWidth={1.6} />
            </span>
          </div>

          <div className="mt-7 grid grid-cols-2 gap-x-5 gap-y-4 border-y border-ink/[0.08] py-5 sm:grid-cols-4">
            <div>
              <p className="text-[10px] tracking-wide text-steel/70">实验日期</p>
              <p className="mt-1 text-[13px] text-ink">{formatDate(record.startedAt)}</p>
            </div>
            <div>
              <p className="text-[10px] tracking-wide text-steel/70">起止时间</p>
              <p className="mt-1 font-mono text-[14px] tabular-nums text-ink">
                {formatClock(record.startedAt)} – {formatClock(record.endedAt)}
              </p>
            </div>
            <div>
              <p className="text-[10px] tracking-wide text-steel/70">实验总耗时</p>
              <p className="mt-1 inline-flex items-center gap-1.5 font-mono text-[14px] text-ink">
                <Timer size={12} className="text-steel" />
                {formatDuration(record.totalDurationMs)}
              </p>
            </div>
            <div>
              <p className="text-[10px] tracking-wide text-steel/70">执行步骤</p>
              <p className="mt-1 text-[13px] text-ink">
                {executedSteps} / {record.steps.length} 步
              </p>
            </div>
          </div>

          <section className="mt-8 print-avoid-break">
            <SectionTitle
              index="01"
              title="操作时间轴"
              aside={
                <span className="text-[10px] text-steel/60">
                  共 {record.events?.length ?? 0} 个事件
                </span>
              }
            />
            <Timeline
              events={record.events ?? []}
              emptyText="未记录操作时间轴"
              collapsible
            />
          </section>

          <section className="mt-10">
            <SectionTitle
              index="02"
              title="实际操作步骤"
              aside={<span className="text-[10px] text-steel/60">依据真实操作时间生成</span>}
            />
            <div className="divide-y divide-ink/[0.06]">
              {record.steps.map((step) => (
                <div key={step.index} className="print-avoid-break py-4 first:pt-0 last:pb-0">
                  <div className="flex gap-3.5">
                    <span className="mt-0.5 flex h-6 min-w-6 items-center justify-center rounded bg-ink/[0.04] px-1 font-mono text-[10px] text-steel">
                      {String(step.index + 1).padStart(2, '0')}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <p className="text-[14px] font-medium text-ink">{step.title}</p>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] ${
                            step.timerStatus === 'completed'
                              ? 'bg-aqua/10 text-aqua-dim'
                              : step.timerStatus === 'incomplete'
                                ? 'bg-amber/15 text-[#9A6A12]'
                                : step.timerStatus === 'none'
                                  ? 'bg-ink/[0.04] text-steel'
                                  : 'bg-coral/10 text-[#B04A3E]'
                          }`}
                        >
                          {timerText(step)}
                        </span>
                      </div>
                      {step.detail && (
                        <p className="mt-1.5 text-[12px] leading-relaxed text-steel">{step.detail}</p>
                      )}
                      {step.cautions && (
                        <p className="mt-1.5 text-[11px] leading-relaxed text-[#9A6A12]">
                          注意事项：{step.cautions}
                        </p>
                      )}
                      <p className="mt-2 font-mono text-[12px] tabular-nums text-steel/80">
                        {step.startedAt
                          ? `${formatClock(step.startedAt)} — ${
                              step.endedAt ? formatClock(step.endedAt) : '未结束'
                            }`
                          : '未执行'}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="mt-10 print-avoid-break">
            <SectionTitle
              index="03"
              title="实验现象"
              aside={
                <span className="inline-flex items-center gap-1.5 text-[10px] text-steel/60">
                  <Eye size={12} />
                  {record.observations.length} 条原始记录
                </span>
              }
            />
            {editing ? (
              <div>
                <textarea
                  value={draft.observations}
                  onChange={(event) => setDraft({ ...draft, observations: event.target.value })}
                  className="textarea min-h-[130px] font-mono text-[12px] leading-relaxed"
                  placeholder="每行记录一条实验现象，例如：[14:03:21 · 第 4 步] A组澄清，B组轻微浑浊。"
                />
                <p className="mt-1.5 text-[11px] text-steel/70">每行一条；留空表示未记录。</p>
              </div>
            ) : displayObservations.length > 0 ? (
              <ul className="space-y-2.5">
                {displayObservations.map((item, index) => (
                  <li
                    key={`${item}-${index}`}
                    className="flex items-start gap-2.5 rounded-lg border border-aqua-dim/15 bg-aqua/[0.04] px-3.5 py-2.5"
                  >
                    <Circle size={6} className="mt-2 shrink-0 fill-aqua-dim text-aqua-dim" />
                    <p className="break-words text-[13px] leading-relaxed text-ink">{item}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="rounded-lg border border-dashed border-ink/15 px-4 py-5 text-center">
                <p className="text-[13px] text-steel">未记录</p>
                <p className="mt-1 text-[11px] text-steel/60">
                  本次实验未记录实验现象，可在“编辑记录”中补充。
                </p>
              </div>
            )}
          </section>

          <section className="mt-10 print-avoid-break">
            <SectionTitle
              index="04"
              title="异常情况"
              aside={
                <span className="inline-flex items-center gap-1.5 text-[10px] text-[#9A6A12]">
                  <TriangleAlert size={12} />
                  {record.anomalies.length} 条异常
                </span>
              }
            />
            {editing ? (
              <div>
                <textarea
                  value={draft.anomalies}
                  onChange={(event) => setDraft({ ...draft, anomalies: event.target.value })}
                  className="textarea min-h-[110px] border-amber/40 font-mono text-[12px] leading-relaxed"
                  placeholder="每行记录一条异常，例如：[14:04:02 · 第 4 步] B组样品出现明显浑浊。"
                />
                <p className="mt-1.5 text-[11px] text-steel/70">异常记录会在时间轴中以琥珀色标记。</p>
              </div>
            ) : displayAnomalies.length > 0 ? (
              <ul className="space-y-2.5">
                {displayAnomalies.map((item, index) => (
                  <li
                    key={`${item}-${index}`}
                    className="flex items-start gap-2.5 rounded-lg border border-amber/30 bg-amber/[0.07] px-3.5 py-2.5"
                  >
                    <TriangleAlert size={14} className="mt-0.5 shrink-0 text-[#B7791F]" />
                    <p className="break-words text-[13px] font-medium leading-relaxed text-[#7A4E0E]">
                      {item}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="rounded-lg border border-dashed border-ink/15 px-4 py-5 text-center">
                <p className="text-[13px] text-steel">未记录异常情况</p>
                <p className="mt-1 text-[11px] text-steel/60">
                  “未记录”表示实验过程中未口述异常，不代表确认没有异常。
                </p>
              </div>
            )}
          </section>

          <section className="mt-10 print-avoid-break">
            <SectionTitle index="05" title="待补充内容" />
            {editing ? (
              <div>
                <textarea
                  value={draft.pending}
                  onChange={(event) => setDraft({ ...draft, pending: event.target.value })}
                  className="textarea min-h-[110px] text-[12px] leading-relaxed"
                  placeholder="每行一条待补充内容"
                />
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-steel/70">请勿在记录中编造未观察到的结果或结论。</p>
                  <button
                    type="button"
                    onClick={handleResetGenerated}
                    className="text-[11px] text-aqua-dim underline-offset-2 hover:underline"
                  >
                    恢复自动生成内容
                  </button>
                </div>
              </div>
            ) : displayPending.length > 0 ? (
              <ul className="space-y-2">
                {displayPending.map((item, index) => (
                  <li key={`${item}-${index}`} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-steel">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-steel/50" />
                    {item}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-steel">无</p>
            )}
          </section>

          <section className="mt-10 print-avoid-break">
            <SectionTitle index="06" title="备注" />
            {editing ? (
              <textarea
                value={draft.notes}
                onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
                className="textarea min-h-[90px] text-[13px] leading-relaxed"
                placeholder="可补充同组人员、环境条件或需要说明的情况"
              />
            ) : (
              <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-steel">
                {sections.notes.trim() || '未填写'}
              </p>
            )}
          </section>

          <div className="mt-10 rounded-xl border border-ink/[0.08] bg-mist/60 px-4 py-3.5">
            <p className="flex items-start gap-2 text-[11px] leading-relaxed text-steel">
              <ShieldCheck size={14} className="mt-0.5 shrink-0 text-aqua-dim" />
              本工具仅用于实验流程辅助与记录，不能替代实验室安全规范、正式操作规程及指导教师的监督。记录由实际操作时间轴自动生成，未记录的数据均明确标注，不包含推测或编造内容。
            </p>
            <p className="mt-2 font-mono text-[10px] text-steel/50">
              生成时间：{formatDateTime(record.createdAt)}
              {record.edits ? ' · 已手动编辑' : ''}
            </p>
          </div>
        </article>

        <div className="no-print mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
          <Link to="/#history" className="btn-ghost justify-center text-xs">
            查看历史记录
          </Link>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={copyFullText} className="btn-outline justify-center text-xs">
              <Copy size={14} />
              复制全文
            </button>
            <button type="button" onClick={exportMarkdown} className="btn-outline justify-center text-xs">
              <Download size={14} />
              导出 Markdown
            </button>
            <button type="button" onClick={handlePrint} className="btn-primary justify-center text-xs">
              <Printer size={14} />
              打印 / 保存 PDF
            </button>
          </div>
        </div>

        <p className="no-print mt-5 text-center text-[11px] leading-relaxed text-steel/60">
          打印时请选择“另存为 PDF”，即可在浏览器中保存一份可提交的实验记录。
        </p>
      </main>
    </div>
  )
}
