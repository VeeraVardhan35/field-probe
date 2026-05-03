export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        field: {
          bg: '#0d1b2a',
          panel: '#1b263b',
          panel2: '#162236',
          text: '#e0e1dd',
          muted: '#9aa7b2',
          cyan: '#00d4ff',
          green: '#39ff14',
        },
      },
      boxShadow: {
        glow: '0 0 24px rgba(0, 212, 255, 0.16)',
      },
    },
  },
  plugins: [],
};
