/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./src/**/*.{html,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        newsprint: {
          DEFAULT: '#FAF8F3',
          alt: '#F3EFE6',
          dark: '#121211',
          darkAlt: '#1B1B19',
        },
        ink: {
          DEFAULT: '#1A1A1A',
          muted: '#5C584F',
          light: '#F1EFEA',
          lightMuted: '#A8A397',
        },
        rule: {
          DEFAULT: '#D6D1C4',
          dark: '#2E2D2A',
        },
        accent: {
          DEFAULT: '#7C2D12',
          dark: '#D97757',
        },
      },
      fontFamily: {
        serif: ['Georgia', '"Times New Roman"', 'Times', 'serif'],
        sans: ['system-ui', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
