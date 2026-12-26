/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#F6F7F6',
        ink: { DEFAULT: '#1D2522', soft: '#4B5753', faint: '#7D8884' },
        line: '#DDE2DF',
        ledger: { DEFAULT: '#1F5C4A', dark: '#164536', tint: '#E6F0EC' },
        warn: { DEFAULT: '#8A5A00', tint: '#FBF1DC' },
        danger: { DEFAULT: '#A33A2E', tint: '#F9E5E2' },
      },
      fontFamily: {
        sans: ['"Public Sans"', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
