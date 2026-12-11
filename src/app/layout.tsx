import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '食药明鉴 · MediLens AI — 家庭食药安全智能透镜',
  description:
    '全国高校 AI Web 开发挑战赛（国赛）作品：融合家庭数字孪生视角、食药跨界冲突预警、GB 2760-2024 混合 RAG 与标准 MCP 确定性防幻觉引擎的 AI Native Web 应用。',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body className="min-h-screen bg-alabaster text-[#0F1916] font-sans antialiased selection:bg-emeraldLab-500/20 selection:text-emeraldLab-900">
        {children}
      </body>
    </html>
  );
}
