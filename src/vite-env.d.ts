/// <reference types="vite/client" />

declare module 'mammoth/mammoth.browser.js' {
  export interface MammothResult {
    value: string
    messages?: unknown[]
  }
  export function extractRawText(input: { arrayBuffer: ArrayBuffer }): Promise<MammothResult>
  const mammoth: {
    extractRawText: (input: { arrayBuffer: ArrayBuffer }) => Promise<MammothResult>
  }
  export default mammoth
}
