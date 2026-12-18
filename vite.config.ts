import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { aiDevApiPlugin } from './server/devApi.js'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')

  return {
    plugins: [react(), aiDevApiPlugin(env)],
    server: {
      host: '0.0.0.0',
      port: 5173,
      strictPort: true,
      allowedHosts: true,
    },
    preview: {
      host: '0.0.0.0',
      port: 4173,
      strictPort: true,
      allowedHosts: true,
    },
  }
})
