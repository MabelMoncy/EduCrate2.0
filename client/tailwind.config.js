/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        background: '#0b101b',
        canvas: '#090d16',
        surface: '#141b29',
        surfaceElevated: '#1b2436',
        primary: '#6366f1',
        primaryHover: '#4f46e5',
        textMuted: '#94a3b8',
      },
      fontFamily: {
        inter: ['Inter', 'sans-serif'],
      }
    },
  },
  plugins: [],
}
