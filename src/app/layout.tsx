import type { Metadata, Viewport } from 'next';
import { MotionProvider } from '@/components/providers/MotionProvider';
import './globals.css';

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
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Noto+Sans+SC:wght@400;500;700&family=Noto+Serif+SC:wght@500;700&display=swap"
        />
      </head>
      <body className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)] font-sans antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[120] focus:bg-[#0B1210] focus:text-[#F6F5F0] focus:px-4 focus:py-2 focus:text-sm focus:font-medium"
        >
          跳至主要内容
        </a>
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
