/** 生成稳定的本地唯一 ID（无需后端） */
export function createId(prefix = 'id'): string {
  const random = Math.random().toString(36).slice(2, 8)
  return `${prefix}_${Date.now().toString(36)}_${random}`
}
