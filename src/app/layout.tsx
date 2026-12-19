import type { Metadata, Viewport } from 'next';
import { JetBrains_Mono, Noto_Sans_SC, Noto_Serif_SC } from 'next/font/google';
import { AssetConfigProvider } from '@/components/providers/AssetConfigProvider';
import { MotionProvider } from '@/components/providers/MotionProvider';
import { resolveServerAssetBaseUrl } from '@/lib/media';
import './globals.css';

export const dynamic = 'force-dynamic';

const notoSansSc = Noto_Sans_SC({
  display: 'swap',
  preload: false,
  variable: '--font-noto-sans',
  fallback: [
    'PingFang SC',
    'Hiragino Sans GB',
    'Microsoft YaHei',
    'system-ui',
    'sans-serif',
  ],
});

const notoSerifSc = Noto_Serif_SC({
  display: 'swap',
  preload: false,
  variable: '--font-noto-serif',
  fallback: [
    'Songti SC',
    'STSong',
    'Source Han Serif SC',
    'Georgia',
    'serif',
  ],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-jetbrains-mono',
  fallback: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: '食药明鉴 · MediKagami — 多人群食品配料与用药安全透镜',
  description:
    '面向青年、儿童与老人等多类人群的食药安全核验工作台：多人群档案秒切、在服药箱食药联动冲突拦截、餐食热量拆解与 GB 2760-2024 国家标准原文核查。',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const assetBaseUrl = resolveServerAssetBaseUrl();

  return (
    <html
      lang="zh-CN"
      suppressHydrationWarning
      className={`${notoSansSc.variable} ${notoSerifSc.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)] font-sans antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[120] focus:bg-[#0B1210] focus:text-[#F6F5F0] focus:px-4 focus:py-2 focus:text-sm focus:font-medium"
        >
          跳至主要内容
        </a>
        <AssetConfigProvider assetBaseUrl={assetBaseUrl}>
          <MotionProvider>{children}</MotionProvider>
        </AssetConfigProvider>
      </body>
    </html>
  );
}
