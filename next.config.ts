import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  ...(process.env.NEXT_OUTPUT_STANDALONE === '1' ? { output: 'standalone' } : {}),
  images: {
    unoptimized: true,
  },
  reactStrictMode: true,
  serverExternalPackages: ['node:sqlite'],
};

export default nextConfig;
