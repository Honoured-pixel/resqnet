import type { Config } from 'tailwindcss';
import resqnetPreset from '@resqnet/config/tailwind.preset';

const config: Config = {
  presets: [resqnetPreset],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {},
  },
  plugins: [],
};

export default config;
