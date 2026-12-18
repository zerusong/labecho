/** 浏览器语音能力检测 */

export interface SpeechSupport {
  recognition: boolean
  synthesis: boolean
  secureContext: boolean
}

export function getSpeechSupport(): SpeechSupport {
  if (typeof window === 'undefined') {
    return { recognition: false, synthesis: false, secureContext: false }
  }
  const scope = window as unknown as {
    SpeechRecognition?: unknown
    webkitSpeechRecognition?: unknown
  }
  return {
    recognition: Boolean(scope.SpeechRecognition ?? scope.webkitSpeechRecognition),
    synthesis: 'speechSynthesis' in window,
    secureContext: window.isSecureContext,
  }
}
