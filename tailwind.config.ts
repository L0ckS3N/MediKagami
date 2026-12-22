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
        ink: {
          primary: '#0F1916',
          secondary: '#4A5954',
        },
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
          safe: '#0B7A53',
          safeBg: '#E7F7F0',
          caution: '#945200',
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
      opacity: {
        12: '0.12',
        14: '0.14',
        16: '0.16',
        18: '0.18',
        22: '0.22',
        68: '0.68',
        72: '0.72',
        78: '0.78',
        82: '0.82',
        88: '0.88',
        92: '0.92',
        94: '0.94',
        96: '0.96',
        98: '0.98',
      },
    },
  },
  plugins: [],
};

export default config;
