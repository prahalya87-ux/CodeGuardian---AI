/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#080B12',
        bg2: '#0D1220',
        card: '#111827',
        elevated: '#161F30',
        violet: { DEFAULT: '#8B5CF6', soft: '#A78BFA' },
        cyan: { DEFAULT: '#22D3EE' },
        ok: '#22C55E',
        warn: '#F59E0B',
        crit: '#EF4444',
        ink: '#F8FAFC',
        mute: '#94A3B8',
        line: 'rgba(148,163,184,0.14)',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['"Space Grotesk"', 'Inter', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(139,92,246,0.35), 0 8px 40px -8px rgba(139,92,246,0.35)',
        card: '0 1px 0 rgba(255,255,255,0.03) inset, 0 12px 32px -16px rgba(0,0,0,0.6)',
      },
    },
  },
  plugins: [],
}
