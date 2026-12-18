/**
 * 中文语音指令解析。
 * 仅做关键词匹配与内容抽取，不接大模型；后续可替换为语义解析。
 */

export type VoiceCommand =
  | { type: 'next' }
  | { type: 'prev' }
  | { type: 'repeat' }
  | { type: 'timer-start' }
  | { type: 'timer-pause' }
  | { type: 'timer-resume' }
  | { type: 'timer-query' }
  | { type: 'observe'; text: string }
  | { type: 'anomaly'; text: string }
  | { type: 'end' }
  | { type: 'confirm-end' }
  | { type: 'cancel-end' }
  | { type: 'stop' }
  | { type: 'help' }
  | { type: 'none' }

/** 去除空白、标点，便于口语化匹配 */
export function compactSpeech(text: string): string {
  return text
    .replace(/[\s\u3000]/g, '')
    .replace(/[，。！？、,.!?;；:："“”'‘’（）()【】\[\]…—\-~～·]/g, '')
    .toLowerCase()
}

function cleanCaptured(text: string | undefined): string {
  if (!text) return ''
  return text
    .replace(/^[\s，。！？、,.!?;；:：\-—]+/, '')
    .replace(/^(一下|下|内容|结果)[，,。\s]*/, '')
    .replace(/[\s。！？.!?]+$/, '')
    .trim()
}

function extractRecordText(raw: string, kind: 'observe' | 'anomaly'): string {
  const keyword =
    kind === 'anomaly'
      ? '(?:异常(?:情况|现象)?|问题)'
      : '(?:实验)?(?:现象|观察(?:到)?的?(?:结果|现象)?|观察结果|外观)'
  const pattern = new RegExp(
    `记录(?:一下|下|一笔)?\\s*${keyword}\\s*[，,。！？!?;；:：、]?\\s*(.*)$`,
    'i',
  )
  const match = raw.match(pattern)
  if (match) return cleanCaptured(match[1])
  // 兜底：从“记录”之后直接取内容，例如“记录一下B组样品浑浊”
  const fallback = raw.match(/记录(?:一下|下|一笔)?[，,。！？!?;；:：、]?\s*(.*)$/)
  return cleanCaptured(fallback?.[1])
}

export function parseCommand(raw: string): VoiceCommand {
  const text = compactSpeech(raw)
  if (!text) return { type: 'none' }

  const has = (...words: string[]) => words.some((word) => text.includes(word))

  // 1. 结束确认相关优先匹配，避免“取消结束”被识别成“结束”
  if (has('取消结束', '不要结束', '先不结束', '取消确认')) return { type: 'cancel-end' }
  if (has('确认结束', '确定结束', '确认完成')) return { type: 'confirm-end' }
  if (text === '确认' || text === '确定' || text === '是的确认') return { type: 'confirm-end' }
  if (text === '取消' || text === '先取消') return { type: 'cancel-end' }
  if (['停', '停一下', '停止', '别说了', '不要说了', '暂停播报', '安静'].includes(text)) {
    return { type: 'stop' }
  }

  // 2. 记录异常必须先于记录现象，因为“异常现象”里包含“现象”
  if (text.includes('记录') && has('异常', '问题')) {
    return { type: 'anomaly', text: extractRecordText(raw, 'anomaly') }
  }
  if (text.includes('记录') && has('现象', '观察', '外观', '结果')) {
    return { type: 'observe', text: extractRecordText(raw, 'observe') }
  }
  // 仅当句子里没有其他控制类关键词时，才把“记录……”当作现象记录
  if (text.includes('记录') && !has('结束', '下一步', '上一步', '计时', '帮助')) {
    return { type: 'observe', text: extractRecordText(raw, 'observe') }
  }

  // 3. 结束实验
  if (has('结束实验', '实验结束', '完成实验', '结束本次实验', '到此结束') || text === '结束') {
    return { type: 'end' }
  }

  // 4. 帮助
  if (has('帮助', '怎么用', '怎么使用', '使用说明', '指令列表', '能做什么', '支持哪些')) {
    return { type: 'help' }
  }

  // 5. 计时相关
  if (has('还剩多久', '还有多久', '剩余时间', '还剩多少', '还要多久', '剩多久', '剩余多久', '多久')) {
    return { type: 'timer-query' }
  }
  if (has('暂停计时', '暂停倒计时', '暂停一下计时', '计时暂停', '停止计时') || text === '暂停') {
    return { type: 'timer-pause' }
  }
  if (has('继续计时', '继续倒计时', '恢复计时', '计时继续', '启动计时')) {
    return { type: 'timer-resume' }
  }
  if (has('开始计时', '开始倒计时', '计时开始', '启动倒计时') || text === '开始计时') {
    return { type: 'timer-start' }
  }

  // 6. 步骤控制
  if (has('重复一遍', '再说一遍', '重复一下', '再念一遍', '再读一遍', '再说一次', '刚才说什么')) {
    return { type: 'repeat' }
  }
  if (has('上一步', '上一个步骤', '上一项', '上一步骤', '返回上一步', '回到上一步')) {
    return { type: 'prev' }
  }
  if (has('下一步', '下一个步骤', '下一个', '下一项', '下个步骤', '进行下一步')) {
    return { type: 'next' }
  }

  return { type: 'none' }
}

export interface CommandHint {
  label: string
  examples: string[]
}

/** 语音指令帮助面板内容 */
export const COMMAND_GROUPS: { title: string; items: CommandHint[] }[] = [
  {
    title: '步骤控制',
    items: [
      { label: '下一步', examples: ['“下一步”', '“下一个步骤”'] },
      { label: '上一步', examples: ['“上一步”', '“返回上一步”'] },
      { label: '重复播报', examples: ['“重复一遍”', '“再说一次”'] },
      { label: '停止播报', examples: ['“停”', '“别说了”'] },
    ],
  },
  {
    title: '计时控制',
    items: [
      { label: '开始计时', examples: ['“开始计时”', '“开始倒计时”'] },
      { label: '暂停 / 继续', examples: ['“暂停计时”', '“继续计时”'] },
      { label: '查询剩余时间', examples: ['“还剩多久？”'] },
    ],
  },
  {
    title: '实验记录',
    items: [
      { label: '记录现象', examples: ['“记录现象，A组澄清，B组轻微浑浊。”'] },
      { label: '记录异常', examples: ['“记录异常，B组样品出现明显浑浊。”'] },
    ],
  },
  {
    title: '结束实验',
    items: [
      { label: '发起结束', examples: ['“结束实验”'] },
      { label: '语音确认', examples: ['“确认结束”', '“取消结束”'] },
    ],
  },
]
