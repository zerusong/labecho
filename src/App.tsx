import { useEffect } from 'react'
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom'
import HomePage from './pages/HomePage'
import EditorPage from './pages/EditorPage'
import SessionPage from './pages/SessionPage'
import RecordPage from './pages/RecordPage'
import { Brand } from './components/Brand'
import { AISettingsProvider } from './features/ai-settings/AISettingsContext'

function ScrollManager() {
  const location = useLocation()
  useEffect(() => {
    if (location.hash) {
      const id = location.hash.slice(1)
      const timerId = window.setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 80)
      return () => window.clearTimeout(timerId)
    }
    window.scrollTo({ top: 0, behavior: 'auto' })
    return undefined
  }, [location.pathname, location.hash])
  return null
}

function NotFoundPage() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-mist px-6 text-center">
      <Brand />
      <p className="font-mono text-xs uppercase tracking-[0.28em] text-steel">404 / Not found</p>
      <h1 className="text-2xl font-semibold text-ink">这个页面不存在</h1>
      <p className="max-w-sm text-sm leading-relaxed text-steel">
        链接可能已经失效。返回首页即可继续选择实验、查看记录或创建新的实验流程。
      </p>
      <Link to="/" className="btn-primary">
        返回首页
      </Link>
    </div>
  )
}

export default function App() {
  return (
    <AISettingsProvider>
      <BrowserRouter>
        <ScrollManager />
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/experiment/new" element={<EditorPage />} />
          <Route path="/experiment/:id/edit" element={<EditorPage />} />
          <Route path="/run/:id" element={<SessionPage />} />
          <Route path="/record/:id" element={<RecordPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </AISettingsProvider>
  )
}
