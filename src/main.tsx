import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

// 语音交互页面对 effect 的重复执行较敏感，因此不使用 StrictMode 双调用
ReactDOM.createRoot(document.getElementById('root')!).render(<App />)
