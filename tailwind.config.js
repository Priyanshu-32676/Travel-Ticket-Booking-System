import { readFileSync } from 'node:fs';

const { colours } = JSON.parse(readFileSync(new URL('./brand.json', import.meta.url), 'utf8'));

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Brand navy surfaces and the lighter orange used on top of them.
        ink: {
          DEFAULT: colours.ink,
          soft: '#142650',
          line: '#2A3C6B',
        },
        glow: {
          DEFAULT: colours.glow,
          strong: '#FF8438',
        },
        brand: {
          50: '#eff4fb',
          100: '#dbe6f6',
          200: '#bfd3ee',
          600: '#1d4ed8',
          700: '#1e40af',
          800: '#1e3a8a',
          900: '#172554',
        },
        action: {
          50: '#fff7ed',
          100: '#ffedd5',
          400: '#fb923c',
          500: '#f97316',
          600: '#ea580c',
          700: colours.accent,
          800: '#9a3412',
        },
      },
      fontFamily: {
        sans: ['Hanken Grotesk Variable', 'Hanken Fallback', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['Bricolage Grotesque Variable', 'Bricolage Fallback', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgb(11 23 57 / 0.04), 0 4px 16px -6px rgb(11 23 57 / 0.08)',
        lift: '0 24px 60px -24px rgb(11 23 57 / 0.35)',
      },
    },
  },
  plugins: [],
};
