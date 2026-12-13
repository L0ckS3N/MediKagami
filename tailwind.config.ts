import type { Config } from 'tailwindcss';

const config: Config = {
  future: {
    hoverOnlyWhenSupported: true,
  },
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/lib/**/*.{js,ts,jsx,tsx,mdx}',
    './src/data/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        alabaster: '#F6F5F0',
        ivory: '#FCFBF8',
        obsidian: '#0B1210',
        pine: '#101C18',
        emeraldLab: {
          50: '#ECFDF5',
          100: '#D1FAE5',
          400: '#34D399',
          500: '#10B981',
          600: '#0D7A5A',
          700: '#0A5E45',
          900: '#063B2C',
        },
        prismOrange: {
          50: '#FFF7ED',
          100: '#FFEDD5',
          300: '#FCD34D',
          400: '#FB923C',
          500: '#F59E0B',
          600: '#EA6A12',
          700: '#B8530A',
        },
        risk: {
          safe: '#0E8A5F',
          safeBg: '#E7F7F0',
          caution: '#C27803',
          cautionBg: '#FEF6E4',
          danger: '#D92D20',
          dangerBg: '#FEECEB',
        },
      },
      fontFamily: {
        sans: [
          'var(--font-noto-sans)',
          '"Noto Sans SC"',
          '"PingFang SC"',
          '"Hiragino Sans GB"',
          '"Microsoft YaHei"',
          'system-ui',
          'sans-serif',
        ],
        serif: [
          'var(--font-noto-serif)',
          '"Noto Serif SC"',
          '"Songti SC"',
          '"STSong"',
          '"Source Han Serif SC"',
          'Georgia',
          'serif',
        ],
        mono: [
          'var(--font-jetbrains-mono)',
          '"JetBrains Mono"',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'monospace',
        ],
      },
      boxShadow: {
        specimen:
          '0 1px 2px rgba(11, 18, 16, 0.05), 0 12px 32px -12px rgba(11, 18, 16, 0.12)',
        'specimen-dark':
          '0 1px 2px rgba(0, 0, 0, 0.4), 0 20px 44px -16px rgba(0, 0, 0, 0.55)',
        glass:
          '0 1px 2px rgba(11, 18, 16, 0.04), 0 8px 24px -12px rgba(11, 18, 16, 0.08)',
      },
    },
  },
  plugins: [],
};

export default config;
