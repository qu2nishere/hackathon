export default {
  content: ['./src/entrypoints/**/*.{html,tsx}', './src/components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: {
          ink: '#12291D',
          muted: '#3E5C4A',
          deep: '#15803D',
          leaf: '#16A34A',
          bright: '#22C55E',
          mint: '#E6F7EC',
          surface: '#EDF7F0',
          line: '#D4E8DC',
          paper: '#F5FAF7',
          cream: '#FFFBEB',
        },
      },
      fontFamily: {
        sans: ['"Inter"', '"Segoe UI"', '-apple-system', 'BlinkMacSystemFont', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 2px 10px rgba(18, 41, 29, 0.06)',
        'soft-md': '0 6px 20px rgba(18, 41, 29, 0.09)',
        'soft-green': '0 10px 26px rgba(21, 128, 61, 0.22)',
      },
    },
  },
  plugins: [],
};
