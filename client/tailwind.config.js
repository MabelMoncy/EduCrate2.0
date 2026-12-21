/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        background: 'rgb(var(--bg-background) / <alpha-value>)',
        canvas: 'rgb(var(--bg-canvas) / <alpha-value>)',
        surface: 'rgb(var(--bg-surface) / <alpha-value>)',
        surfaceElevated: 'rgb(var(--bg-surface-elevated) / <alpha-value>)',
        primary: 'rgb(var(--color-primary) / <alpha-value>)',
        primaryHover: 'rgb(var(--color-primary-hover) / <alpha-value>)',
        primaryText: 'rgb(var(--color-primary-text) / <alpha-value>)',
        foreground: 'rgb(var(--text-foreground) / <alpha-value>)',
        textSecondary: 'rgb(var(--text-secondary) / <alpha-value>)',
        textMuted: 'rgb(var(--text-muted) / <alpha-value>)',
        border: 'rgb(var(--border-default) / <alpha-value>)',
        borderStrong: 'rgb(var(--border-strong) / <alpha-value>)',
      },
      fontFamily: {
        inter: ['Inter', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 3px 0 rgb(17 12 34 / 0.05), 0 1px 2px -1px rgb(17 12 34 / 0.04)',
        'card-hover': '0 10px 25px -5px rgb(124 58 237 / 0.10), 0 4px 10px -4px rgb(17 12 34 / 0.05)',
      },
    },
  },
  plugins: [],
}
