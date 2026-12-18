import type { ParsedDocument } from './types'

export class DocumentExtractError extends Error {
  code: string

  constructor(message: string, code = 'EXTRACT_FAILED') {
    super(message)
    this.name = 'DocumentExtractError'
    this.code = code
  }
}

const ACCEPTED_EXTENSIONS = ['pdf', 'docx', 'txt', 'md', 'markdown']
const MAX_BINARY_SIZE = 15 * 1024 * 1024
const MAX_TEXT_SIZE = 2 * 1024 * 1024

export function fileExtension(name: string): string {
  return name.split('.').pop()?.toLowerCase() ?? ''
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

export function fileTypeLabel(name: string): string {
  const ext = fileExtension(name)
  if (ext === 'pdf') return 'PDF 文档'
  if (ext === 'docx') return 'Word 文档'
  if (ext === 'md' || ext === 'markdown') return 'Markdown'
  if (ext === 'txt') return '纯文本'
  return ext ? ext.toUpperCase() : '未知类型'
}

export function isAcceptedFileName(name: string): boolean {
  return ACCEPTED_EXTENSIONS.includes(fileExtension(name))
}

async function decodeTextFile(file: File): Promise<string> {
  const buffer = await file.arrayBuffer()
  let text = new TextDecoder('utf-8').decode(buffer)
  const replacementCount = (text.match(/\uFFFD/g) || []).length
  if (replacementCount > 0) {
    try {
      const gbkText = new TextDecoder('gbk').decode(buffer)
      if ((gbkText.match(/\uFFFD/g) || []).length < replacementCount) text = gbkText
    } catch {
      // 浏览器不支持 gbk 编码时保留 UTF-8 结果
    }
  }
  return text
}

/** 将 PDF 中常见的康熙部首 / CJK 部首字符还原为普通汉字 */
function normalizeCjkRadicals(value: string): string {
  return value.replace(/[\u2e80-\u2eff\u2f00-\u2fdf]/g, (char) => char.normalize('NFKC'))
}

/** PDF 逐字提取会插入多余空格，这里只在中文语境中去掉字间空格，并保留换行 */
function cleanPdfText(value: string): string {
  const cjk = '\\u3000-\\u303f\\u3400-\\u4dbf\\u4e00-\\u9fff\\uff00-\\uffef'
  return normalizeCjkRadicals(value)
    .split('\n')
    .map((line) =>
      line
        .replace(/[ \t]+/g, ' ')
        .replace(new RegExp(`(?<=[${cjk}]) (?=\\S)`, 'g'), '')
        .replace(new RegExp(`(?<=\\S) (?=[${cjk}])`, 'g'), '')
        .trim(),
    )
    .filter((line, index, lines) => line || (index > 0 && lines[index - 1]))
    .join('\n')
}

interface PdfTextItem {
  str?: string
  transform?: number[]
  hasEOL?: boolean
}

const PDF_HEADING_START =
  /^(?:\d+[.、]\s*)?(实验名称|实验目的|实验原理|材料与方法|实验方法|实验步骤|操作步骤|实验过程|实验内容|观察与记录|观察记录|注意事项|实验结果|结果与分析|讨论|结论|参考文献|Methods?|Materials?|Experimental\s+Procedures?|Results?|Discussion|Conclusions?|References?)/i

/** 合并 PDF 因排版自动换行而断开的句子；遇到新章节标题则保留分行 */
function mergePdfLines(lines: string[]): string[] {
  const merged: string[] = []
  for (const line of lines) {
    if (!line) continue
    const previous = merged[merged.length - 1]
    const previousIncomplete =
      previous && !/[。！？；：!?;:，,、]$/.test(previous) && !PDF_HEADING_START.test(previous)
    if (previousIncomplete && !PDF_HEADING_START.test(line)) {
      const needsSpace = /[A-Za-z0-9]$/.test(previous) && /^[A-Za-z0-9]/.test(line)
      merged[merged.length - 1] = previous + (needsSpace ? ' ' : '') + line
    } else {
      merged.push(line)
    }
  }
  return merged
}

/** 依据文字基线重建行，保留章节标题与字段分行，避免整页挤成一行 */
function buildPdfPageText(items: PdfTextItem[]): string {
  const lines: string[] = []
  let line = ''
  let lastY: number | null = null

  const flush = () => {
    if (line.trim()) lines.push(line)
    line = ''
    lastY = null
  }

  for (const item of items) {
    const text = item.str ?? ''
    if (!text) continue
    const y = item.transform?.[5] ?? null
    if (line && y !== null && lastY !== null && Math.abs(y - lastY) > 3) flush()
    line = line ? `${line} ${text}` : text
    if (y !== null) lastY = y
    if (item.hasEOL) flush()
  }
  flush()
  return mergePdfLines(cleanPdfText(lines.join('\n')).split('\n')).join('\n')
}

async function extractPdf(
  file: File,
  onProgress?: (message: string) => void,
): Promise<{ text: string; pages: string[] }> {
  const pdfjs = await import('pdfjs-dist')
  const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default

  const buffer = await file.arrayBuffer()
  const document = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise
  const pages: string[] = []

  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    onProgress?.(`正在提取 PDF 文本 · 第 ${pageNumber} / ${document.numPages} 页`)
    const page = await document.getPage(pageNumber)
    const content = await page.getTextContent()
    pages.push(buildPdfPageText(content.items as PdfTextItem[]))
  }
  await document.destroy()
  return { text: pages.filter(Boolean).join('\n\n'), pages }
}

async function extractDocx(file: File, onProgress?: (message: string) => void): Promise<string> {
  onProgress?.('正在解析 Word 文档结构……')
  const mammoth = (await import('mammoth/mammoth.browser.js')).default
  const arrayBuffer = await file.arrayBuffer()
  const result = await mammoth.extractRawText({ arrayBuffer })
  return String(result?.value ?? '')
}

export async function extractDocument(
  file: File,
  onProgress?: (message: string) => void,
): Promise<ParsedDocument> {
  if (!isAcceptedFileName(file.name)) {
    if (fileExtension(file.name) === 'doc') {
      throw new DocumentExtractError(
        '暂不支持旧版 .doc 文件，请另存为 .docx 后重试，或直接粘贴文本。',
        'UNSUPPORTED_DOC',
      )
    }
    throw new DocumentExtractError(
      '不支持该文件格式。请上传 PDF、.docx、TXT 或 Markdown 文件。',
      'UNSUPPORTED_TYPE',
    )
  }

  const ext = fileExtension(file.name)
  const isText = ext === 'txt' || ext === 'md' || ext === 'markdown'
  if (file.size > (isText ? MAX_TEXT_SIZE : MAX_BINARY_SIZE)) {
    throw new DocumentExtractError(
      isText ? '文本文件不能超过 2 MB。' : '文件不能超过 15 MB，建议只上传相关章节。',
      'FILE_TOO_LARGE',
    )
  }

  onProgress?.('正在读取文件……')
  let text = ''
  let pages: string[] | undefined

  try {
    if (ext === 'pdf') {
      const result = await extractPdf(file, onProgress)
      text = result.text
      pages = result.pages
    } else if (ext === 'docx') {
      text = await extractDocx(file, onProgress)
    } else {
      onProgress?.('正在读取文本内容……')
      text = await decodeTextFile(file)
    }
  } catch (error) {
    if (error instanceof DocumentExtractError) throw error
    throw new DocumentExtractError(
      '文件解析失败。文件可能已损坏或加密，请尝试重新导出，或直接粘贴文本。',
      'PARSE_ERROR',
    )
  }

  text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()
  if (text.length < 80) {
    throw new DocumentExtractError(
      '没有提取到足够的文字。该文件可能是扫描版 PDF 或图片型文档，本版本暂不支持 OCR，请粘贴可复制的文本。',
      'NO_TEXT',
    )
  }

  return {
    fileName: file.name,
    fileSize: file.size,
    fileType: fileTypeLabel(file.name),
    text,
    pages,
    warning:
      text.length < 240
        ? '提取到的文本较少，请确认内容完整；也可以粘贴更完整的章节。'
        : undefined,
  }
}

function normalizeForMatch(value: string): string {
  return value
    .replace(/\s+/g, '')
    .replace(/[，。；：、,.;:!?！？“”"'‘’()（）\[\]【】\-—–]/g, '')
    .toLowerCase()
}

/**
 * 只在能够可靠定位到唯一页面时返回页码。
 * 无法定位时不显示页码，避免编造来源。
 */
export function findPageForExcerpt(pages: string[] | undefined, excerpt: string): number | undefined {
  if (!pages?.length || !excerpt.trim()) return undefined
  const target = normalizeForMatch(excerpt)
  if (target.length < 12) return undefined

  const fullMatches: number[] = []
  pages.forEach((page, index) => {
    if (normalizeForMatch(page).includes(target)) fullMatches.push(index + 1)
  })
  if (fullMatches.length === 1) return fullMatches[0]
  if (fullMatches.length > 1) return undefined

  const fragment = target.slice(0, 40)
  const fragmentMatches: number[] = []
  pages.forEach((page, index) => {
    if (normalizeForMatch(page).includes(fragment)) fragmentMatches.push(index + 1)
  })
  return fragmentMatches.length === 1 ? fragmentMatches[0] : undefined
}
