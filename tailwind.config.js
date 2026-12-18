/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        deep: '#04141F',
        abyss: '#071E2C',
        panel: '#0C2A3B',
        edge: '#174255',
        aqua: {
          DEFAULT: '#2FE0C2',
          soft: '#8BF0E2',
          dim: '#1B9C8C',
        },
        ice: '#EAF5F6',
        mist: '#F2F7F8',
        ink: '#0A2432',
        steel: '#5C7A88',
        amber: '#F2B24C',
        coral: '#FF8172',
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"PingFang SC"',
          '"Hiragino Sans GB"',
          '"Microsoft YaHei"',
          '"Noto Sans SC"',
          'sans-serif',
        ],
        mono: ['"SF Mono"', 'ui-monospace', 'Menlo', 'Consolas', 'monospace'],
      },
      boxShadow: {
        instrument: '0 20px 60px -24px rgba(4, 20, 31, 0.45)',
        glow: '0 0 40px rgba(47, 224, 194, 0.18)',
      },
      keyframes: {
        wave: {
          '0%, 100%': { transform: 'scaleY(0.32)' },
          '50%': { transform: 'scaleY(1)' },
        },
        breathe: {
          '0%, 100%': { opacity: '0.55', transform: 'scale(1)' },
          '50%': { opacity: '1', transform: 'scale(1.04)' },
        },
        expire: {
          '0%, 100%': { opacity: '0.6' },
          '50%': { opacity: '1' },
        },
        rise: {
          from: { opacity: '0', transform: 'translateY(10px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        pulseRing: {
          '0%': { boxShadow: '0 0 0 0 rgba(47, 224, 194, 0.35)' },
          '70%': { boxShadow: '0 0 0 22px rgba(47, 224, 194, 0)' },
          '100%': { boxShadow: '0 0 0 0 rgba(47, 224, 194, 0)' },
        },
      },
      animation: {
        wave: 'wave 1.1s ease-in-out infinite',
        breathe: 'breathe 2.4s ease-in-out infinite',
        expire: 'expire 1.4s ease-in-out infinite',
        rise: 'rise 0.3s ease-out both',
        pulseRing: 'pulseRing 2s ease-out infinite',
      },
    },
  },
  plugins: [],
}
