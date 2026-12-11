/** @type {import('tailwindcss').Config} */
module.exports = {
  theme: {
    extend: {
      colors: {
        emergency: {
          DEFAULT: '#E53935',
          dark: '#C62828',
          soft: '#FFF1F0',
        },
        surface: {
          primary: '#FFFFFF',
          secondary: '#F7F8FA',
        },
        ink: {
          primary: '#202124',
          secondary: '#667085',
        },
        priority: {
          critical: '#DC2626',
          high: '#EA580C',
          medium: '#EAB308',
          low: '#2563EB',
          resolved: '#16A34A',
          unverified: '#64748B',
        },
        status: {
          success: '#16A34A',
          warning: '#EAB308',
          critical: '#DC2626',
          high: '#EA580C',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 3px rgba(16, 24, 40, 0.08), 0 1px 2px rgba(16, 24, 40, 0.04)',
        sos: '0 10px 30px -5px rgba(229, 57, 53, 0.45)',
      },
      borderRadius: {
        card: '1rem',
      },
    },
  },
};
