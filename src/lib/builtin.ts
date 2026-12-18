import type { Experiment } from '../types'
import { createId } from './id'

/** 比赛现场演示用内置实验：仅使用普通安全道具 */
export function createDemoExperiment(): Experiment {
  const now = Date.now()
  return {
    id: 'demo-sample-appearance',
    name: '模拟样品外观观察实验',
    purpose: '观察并记录两组模拟样品的外观差异。',
    builtin: true,
    createdAt: now,
    updatedAt: now,
    steps: [
      {
        id: createId('step'),
        title: '核对样品标签',
        detail: '核对 A 组和 B 组模拟样品的标签是否清晰、完整。',
      },
      {
        id: createId('step'),
        title: '放置样品',
        detail: '将两组模拟样品放置在白色背景前。',
      },
      {
        id: createId('step'),
        title: '静置观察',
        detail: '保持两组模拟样品静置 8 秒，不要移动。',
        durationSec: 8,
      },
      {
        id: createId('step'),
        title: '记录颜色与澄清程度',
        detail: '观察两组模拟样品的颜色和澄清程度，说出“记录现象”或“记录异常”并描述。',
      },
      {
        id: createId('step'),
        title: '整理实验记录',
        detail: '完成观察，确认记录内容后结束实验。',
      },
    ],
  }
}
