import type { Config } from 'tailwindcss';

/**
 * Every neutral (`slate-*`) and accent (`brand-*`) utility is driven by CSS
 * variables set per theme on <html data-theme="..."> — see globals.css.
 * Switching the attribute retints the entire app with zero class changes.
 */
const slate: Record<number, string> = {
  50: 'rgb(var(--n-50) / <alpha-value>)',
  100: 'rgb(var(--n-100) / <alpha-value>)',
  200: 'rgb(var(--n-200) / <alpha-value>)',
  300: 'rgb(var(--n-300) / <alpha-value>)',
  400: 'rgb(var(--n-400) / <alpha-value>)',
  500: 'rgb(var(--n-500) / <alpha-value>)',
  600: 'rgb(var(--n-600) / <alpha-value>)',
  700: 'rgb(var(--n-700) / <alpha-value>)',
  800: 'rgb(var(--n-800) / <alpha-value>)',
  900: 'rgb(var(--n-900) / <alpha-value>)',
  950: 'rgb(var(--n-950) / <alpha-value>)'
};

const brand: Record<number, string> = {
  50: 'rgb(var(--accent-soft) / <alpha-value>)',
  100: 'rgb(var(--accent-soft-2) / <alpha-value>)',
  200: 'rgb(var(--accent-on-soft) / <alpha-value>)',
  300: 'rgb(var(--accent-bright) / <alpha-value>)',
  400: 'rgb(var(--accent-strong) / <alpha-value>)',
  500: 'rgb(var(--accent-strong) / <alpha-value>)',
  600: 'rgb(var(--accent) / <alpha-value>)',
  700: 'rgb(var(--accent-strong) / <alpha-value>)',
  800: 'rgb(var(--accent) / <alpha-value>)',
  900: 'rgb(var(--accent) / <alpha-value>)',
  950: 'rgb(var(--accent-soft) / <alpha-value>)'
};

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        slate,
        brand,
        canvas: 'rgb(var(--canvas) / <alpha-value>)',
        'canvas-2': 'rgb(var(--canvas-2) / <alpha-value>)',
        surface: 'rgb(var(--surface) / <alpha-value>)',
        'surface-2': 'rgb(var(--surface-2) / <alpha-value>)',
        line: {
          DEFAULT: 'rgb(var(--line) / <alpha-value>)',
          strong: 'rgb(var(--line-strong) / <alpha-value>)'
        }
      },
      fontFamily: {
        sans: [
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'Arial',
          'sans-serif'
        ],
        display: [
          'Sora',
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'sans-serif'
        ]
      },
      boxShadow: {
        card: '0 1px 3px 0 rgb(var(--shadow-tint) / 0.10), 0 6px 24px -4px rgb(var(--shadow-tint) / 0.16)',
        'card-hover':
          '0 4px 8px -2px rgb(var(--shadow-tint) / 0.16), 0 16px 40px -8px rgb(var(--shadow-tint) / 0.34)'
      },
      keyframes: {
        'fade-in-up': {
          '0%': { opacity: '0', transform: 'translateY(14px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' }
        },
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' }
        },
        'pulse-soft': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.55' }
        }
      },
      animation: {
        'fade-in-up': 'fade-in-up 0.5s ease-out both',
        'fade-in': 'fade-in 0.4s ease-out both',
        'pulse-soft': 'pulse-soft 1.8s ease-in-out infinite'
      }
    }
  },
  plugins: []
};

export default config;
