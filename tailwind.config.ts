import type { Config } from 'tailwindcss';

const config: Config = {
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
          500: '#10B981',
          600: '#0D7A5A',
          700: '#0A5E45',
          900: '#063B2C',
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
          '"PingFang SC"',
          '"Hiragino Sans GB"',
          '"Microsoft YaHei"',
          'system-ui',
          'sans-serif',
        ],
        serif: [
          'var(--font-noto-serif)',
          '"Songti SC"',
          '"STSong"',
          'Georgia',
          'serif',
        ],
        mono: [
          'var(--font-jetbrains-mono)',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'monospace',
        ],
      },
      boxShadow: {
        specimen: '0 24px 60px -15px rgba(11, 18, 16, 0.14), 0 0 0 1px rgba(11, 18, 16, 0.06)',
        'specimen-dark': '0 28px 70px -16px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(255, 255, 255, 0.08)',
        glass: '0 8px 32px rgba(11, 18, 16, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.75)',
      },
      keyframes: {
        scanBeam: {
          '0%': { transform: 'translateY(-10%)', opacity: '0' },
          '15%': { opacity: '1' },
          '85%': { opacity: '1' },
          '100%': { transform: 'translateY(110%)', opacity: '0' },
        },
        pulseRing: {
          '0%': { transform: 'scale(0.95)', opacity: '0.8' },
          '70%': { transform: 'scale(1.18)', opacity: '0' },
          '100%': { transform: 'scale(1.18)', opacity: '0' },
        },
        floatSlow: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-8px)' },
        },
      },
      animation: {
        scanBeam: 'scanBeam 3.2s cubic-bezier(0.45, 0, 0.55, 1) infinite',
        pulseRing: 'pulseRing 2.2s cubic-bezier(0.24, 0, 0.38, 1) infinite',
        floatSlow: 'floatSlow 5.5s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};

export default config;
