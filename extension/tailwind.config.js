export default {
  content: ['./src/entrypoints/**/*.{html,tsx}', './src/components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: {
          ink: '#12291D',
          muted: '#4D6B59',
          deep: '#15803D',
          leaf: '#16A34A',
          bright: '#22C55E',
          mint: '#E6F7EC',
          line: '#D8EBE0',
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
        'soft-green': '0 10px 28px rgba(22, 163, 74, 0.22)',
      },
    },
  },
  plugins: [],
};
