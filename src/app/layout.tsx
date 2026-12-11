import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '食药明鉴 · MediKagami — 家庭食品配料与用药安全助手',
  description:
    '面向家庭的食品配料解读与用药冲突检测助手，支持多成员健康档案、常备药箱联动预警与国家食品安全标准核验。',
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
