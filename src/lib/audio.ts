/** 轻量提示音：使用 Web Audio 合成，无需外部音频文件 */

let audioContext: AudioContext | null = null

type AudioContextCtor = typeof AudioContext

export function primeAudio(): void {
  try {
    if (!audioContext) {
      const Ctor: AudioContextCtor | undefined =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext
      if (!Ctor) return
      audioContext = new Ctor()
    }
    if (audioContext.state === 'suspended') void audioContext.resume()
  } catch {
    // 静默降级：没有音频上下文时不影响流程
  }
}

function tone(freq: number, start: number, duration: number, volume: number): void {
  if (!audioContext) return
  const oscillator = audioContext.createOscillator()
  const gain = audioContext.createGain()
  oscillator.type = 'sine'
  oscillator.frequency.value = freq
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
  oscillator.connect(gain)
  gain.connect(audioContext.destination)
  oscillator.start(start)
  oscillator.stop(start + duration + 0.05)
}

/** 计时结束提示音：三声上行，明显但不刺耳 */
export function playTimerChime(): void {
  primeAudio()
  if (!audioContext) return
  const now = audioContext.currentTime + 0.02
  tone(784, now, 0.22, 0.18)
  tone(1046, now + 0.24, 0.24, 0.16)
  tone(1318, now + 0.5, 0.5, 0.14)
}

/** 记录成功等轻量反馈 */
export function playSoftBlip(): void {
  primeAudio()
  if (!audioContext) return
  const now = audioContext.currentTime + 0.01
  tone(988, now, 0.12, 0.09)
}
