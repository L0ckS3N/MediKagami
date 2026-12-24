import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlatCompat } from '@eslint/eslintrc';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  {
    ignores: [
      '.next/**',
      'node_modules/**',
      'data/**',
      'out/**',
      'coverage/**',
      'public/models/**',
      'next-env.d.ts',
    ],
  },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    rules: {
      // 本项目开启 images.unoptimized 且需渲染浏览器端脱敏 Base64 与动态 CDN 兜底图
      '@next/next/no-img-element': 'off',
    },
  },
];

export default eslintConfig;
