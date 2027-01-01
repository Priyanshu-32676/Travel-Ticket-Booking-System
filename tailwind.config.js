import { readFileSync } from 'node:fs';
import { colours as tone, tonesPlugin } from './design/tones.js';

const { colours } = JSON.parse(readFileSync(new URL('./brand.json', import.meta.url), 'utf8'));

// One typeface for everything: weight and size make the difference, not a second font.
const font = ['Manrope Variable', 'Manrope Fallback', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'];

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Brand navy surfaces and the lighter orange used on top of them.
        ink: {
          DEFAULT: colours.ink,
          soft: '#1B2C55',
          line: '#31436F',
        },
        glow: {
          DEFAULT: colours.glow,
          strong: '#E9741F',
        },
        snow: '#FFFFFF', // white in both themes, for a veil on navy
        hero: '#101D3D',
        brand: {
          50: '#eff4fb',
          100: '#dbe6f6',
          200: '#bfd3ee',
          600: '#1d4ed8',
          700: '#1e40af',
          800: '#1e3a8a',
          900: '#172554',
        },
        // The neutral scale of the whole product: text #101828 and #667085, page #F7F8FA.
        slate: { 50: '#F7F8FA', 100: '#F1F3F6', 200: '#E4E7EC', 300: '#D0D5DD', 400: '#98A2B3', 500: '#667085', 600: '#566074', 700: '#3B4759', 800: '#1D2939', 900: '#101828', 950: '#0B111D' },
        emerald: { 50: '#EDF8F3', 100: '#D5EFE2', 200: '#ABDFC7', 300: '#77C8A4', 400: '#3FAC7E', 500: '#1F9468', 600: '#1A8761', 700: '#16805B', 800: '#11664A', 900: '#0E523C', 950: '#07301F' },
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
      // Text, surfaces and lines have their own colours in the dark theme: design/tones.js.
      textColor: ({ theme }) => tone('t', theme('colors')),
      backgroundColor: ({ theme }) => tone('b', theme('colors')),
      borderColor: ({ theme }) => tone('l', theme('colors')),
      divideColor: ({ theme }) => tone('l', theme('colors')),
      ringColor: ({ theme }) => tone('l', theme('colors')),
      outlineColor: ({ theme }) => tone('l', theme('colors')),
      accentColor: ({ theme }) => tone('l', theme('colors')),
      textDecorationColor: ({ theme }) => tone('l', theme('colors')),
      placeholderColor: ({ theme }) => tone('t', theme('colors')),
      fontFamily: {
        sans: [...font],
        display: [...font],
      },
      boxShadow: {
        card: '0 1px 2px rgb(var(--x-shade) / 0.05), 0 2px 10px -4px rgb(var(--x-shade) / 0.06)',
        lift: '0 16px 40px -16px rgb(var(--x-shade) / 0.28)',
        bar: '0 -1px 0 rgb(var(--l-slate-200)), 0 -10px 30px -18px rgb(var(--x-shade) / 0.25)',
      },
    },
  },
  darkMode: 'class',
  plugins: [tonesPlugin],
};
