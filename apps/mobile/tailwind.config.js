/** @type {import('tailwindcss').Config} */
const resqnetPreset = require('@resqnet/config/tailwind.preset');

module.exports = {
  presets: [require('nativewind/preset'), resqnetPreset],
  content: ['./app/**/*.{js,jsx,ts,tsx}', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {},
  },
  plugins: [],
};
