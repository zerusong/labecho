import { Keyboard, Mic, ShieldAlert, Volume2 } from 'lucide-react'
import { COMMAND_GROUPS } from '../lib/commandParser'
import type { WakeLockState } from '../hooks/useWakeLock'
import { Modal } from './Modal'

interface CommandHelpProps {
  open: boolean
  onClose: () => void
  supportedRecognition: boolean
  supportedSynthesis: boolean
  secureContext: boolean
  denied: boolean
  wakeLock: WakeLockState
}

function StatusRow({
  label,
  ok,
  detail,
}: {
  label: string
  ok: boolean
  detail: string
}) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-edge py-3 last:border-none">
      <div>
        <p className="text-[13px] font-medium text-ice/85">{label}</p>
        <p className="mt-1 text-xs leading-relaxed text-ice/40">{detail}</p>
      </div>
      <span
        className={`mt-0.5 shrink-0 rounded-full px-2.5 py-1 text-[10px] tracking-wide ${
          ok ? 'bg-aqua/15 text-aqua' : 'bg-amber/15 text-amber'
        }`}
      >
        {ok ? '可用' : '不可用'}
      </span>
    </div>
  )
}

export function CommandHelp({
  open,
  onClose,
  supportedRecognition,
  supportedSynthesis,
  secureContext,
  denied,
  wakeLock,
}: CommandHelpProps) {
  const wakeText =
    wakeLock === 'active'
      ? '已开启，实验过程中屏幕不会自动熄灭'
      : wakeLock === 'denied'
        ? '浏览器拒绝了常亮请求，请手动延长锁屏时间'
        : wakeLock === 'unsupported'
          ? '当前浏览器不支持屏幕常亮'
          : '进入实验后自动尝试开启'

  return (
    <Modal
      open={open}
      onClose={onClose}
      dark
      wide
      eyebrow="Voice guide"
      title="语音与操作说明"
      footer={
        <p className="text-xs leading-relaxed text-ice/40">
          识别结果仅用于匹配指令与生成记录，本应用不保存原始录音。语音识别可能依赖浏览器提供的联网服务。
        </p>
      }
    >
      <div className="space-y-7">
        <section>
          <div className="mb-3 flex items-center gap-2 text-ice/80">
            <Mic size={16} className="text-aqua" />
            <h3 className="text-sm font-medium">支持的语音指令</h3>
          </div>
          <div className="space-y-4">
            {COMMAND_GROUPS.map((group) => (
              <div key={group.title}>
                <p className="mb-2 text-[11px] tracking-[0.18em] text-ice/35">{group.title}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {group.items.map((item) => (
                    <div key={item.label} className="rounded-lg border border-edge bg-deep/40 px-3 py-2.5">
                      <p className="text-[13px] text-ice/85">{item.label}</p>
                      <p className="mt-1 text-[11px] leading-relaxed text-ice/40">
                        {item.examples.join(' / ')}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section>
          <div className="mb-2 flex items-center gap-2 text-ice/80">
            <Keyboard size={16} className="text-aqua" />
            <h3 className="text-sm font-medium">使用提示</h3>
          </div>
          <ul className="space-y-2 text-[13px] leading-relaxed text-ice/55">
            <li>· 说完指令后稍作停顿，识别结果会实时显示在屏幕底部。</li>
            <li>· 系统播报时仍保持聆听，说“停”可立即打断并继续听你说。</li>
            <li>· 连接超过 3 秒会显示失败原因，可一键重试或改用按钮操作。</li>
            <li>· 识别失败或不确定时不会切换步骤，可以手动操作或输入文字指令。</li>
            <li>· 实验中途刷新页面后，可从首页恢复最近一次未完成的实验。</li>
            <li>· 所有指令都可以在底部输入框中以文字方式发送。</li>
          </ul>
        </section>

        <section>
          <div className="mb-1 flex items-center gap-2 text-ice/80">
            <Volume2 size={16} className="text-aqua" />
            <h3 className="text-sm font-medium">设备与能力检测</h3>
          </div>
          <div>
            <StatusRow
              label="中文语音识别"
              ok={supportedRecognition && !denied}
              detail={
                !secureContext
                  ? '当前不是 HTTPS 或 localhost 环境，麦克风可能被浏览器禁用'
                  : denied
                    ? '麦克风权限被拒绝，请在浏览器地址栏重新授权'
                    : supportedRecognition
                      ? '浏览器识别（zh-CN）；在设置中配置后优先使用云端识别'
                      : '请使用最新版 Chrome / Edge，或改用文字指令'
              }
            />
            <StatusRow
              label="语音播报"
              ok={supportedSynthesis}
              detail="浏览器中文合成（zh-CN）；在设置中配置后优先使用云端音色"
            />
            <StatusRow
              label="屏幕常亮"
              ok={wakeLock === 'active'}
              detail={wakeText}
            />
          </div>
        </section>

        <section className="rounded-lg border border-amber/25 bg-amber/[0.06] p-4">
          <div className="mb-2 flex items-center gap-2 text-amber">
            <ShieldAlert size={16} />
            <h3 className="text-sm font-medium">安全与教学边界</h3>
          </div>
          <p className="text-xs leading-relaxed text-ice/55">
            本工具仅用于实验流程辅助与记录，不能替代实验室安全规范、正式操作规程及指导教师的监督。实验操作请以正式规程和教师指导为准，记录内容不会自动生成实验结论。
          </p>
        </section>
      </div>
    </Modal>
  )
}
