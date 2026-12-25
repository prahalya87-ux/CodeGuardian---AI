/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#0B0F0D',
        bg2: '#121815',
        card: '#1A211C',
        elevated: '#242D26',
        violet: { DEFAULT: '#F28C45', soft: '#FFB77D' },
        cyan: { DEFAULT: '#6DD7B0' },
        ok: '#22C55E',
        warn: '#F59E0B',
        crit: '#EF4444',
        ink: '#F6F5F1',
        mute: '#A1AAA3',
        line: 'rgba(161,170,163,0.16)',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['"Space Grotesk"', 'Inter', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(242,140,69,0.35), 0 8px 40px -8px rgba(242,140,69,0.28)',
        card: '0 1px 0 rgba(255,255,255,0.03) inset, 0 12px 32px -16px rgba(0,0,0,0.6)',
      },
    },
  },
  plugins: [],
}
