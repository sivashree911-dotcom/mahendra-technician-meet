/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eefaf0',
          100: '#d6f3da',
          200: '#b0e6b8',
          300: '#7ad489',
          400: '#42b857',
          500: '#1c9632',
          600: '#0b6e14',
          700: '#085610',
          800: '#07430d',
          900: '#06370b',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
