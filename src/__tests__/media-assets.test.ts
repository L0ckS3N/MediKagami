import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { GET as healthGet } from '@/app/api/health/route';
import { PRESET_SAMPLES } from '@/data/preset-samples';
import {
  encodeAssetPath,
  normalizeAssetBaseUrl,
  resolveServerAssetBaseUrl,
  resolveShowcaseAssetUrl,
} from '@/lib/media';
import { getAvailableLocalSampleFiles } from '@/lib/server/samples';

const ENV_KEYS = [
  'ASSET_BASE_URL',
  'NEXT_PUBLIC_ASSET_BASE_URL',
  'NEXT_PUBLIC_EDGEONE_ASSET_BASE',
] as const;

const originalEnv: Record<string, string | undefined> = Object.fromEntries(
  ENV_KEYS.map((k) => [k, process.env[k]])
);

describe('静态展示图对象存储 + 本地兜底解析', () => {
  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (originalEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originalEnv[key];
      }
    }
  });
  it('正确规范化并校验 ASSET_BASE_URL，拒绝非法协议', () => {
    expect(
      normalizeAssetBaseUrl('  https://cdn.example.com/assets///  ')
    ).toBe('https://cdn.example.com/assets');
    expect(normalizeAssetBaseUrl('http://127.0.0.1:9000/bucket/')).toBe(
      'http://127.0.0.1:9000/bucket'
    );
    expect(normalizeAssetBaseUrl('/static-cdn/')).toBe('/static-cdn');
    expect(normalizeAssetBaseUrl('//evil.example.com')).toBe('');
    expect(normalizeAssetBaseUrl('javascript:alert(1)')).toBe('');
    expect(normalizeAssetBaseUrl('   ')).toBe('');
  });

  it('服务端优先读取平台无关的 ASSET_BASE_URL，并向后兼容旧变量名', () => {
    delete process.env.ASSET_BASE_URL;
    delete process.env.NEXT_PUBLIC_ASSET_BASE_URL;
    delete process.env.NEXT_PUBLIC_EDGEONE_ASSET_BASE;
    expect(resolveServerAssetBaseUrl()).toBe('');

    process.env.NEXT_PUBLIC_EDGEONE_ASSET_BASE = 'https://legacy.example.run/';
    expect(resolveServerAssetBaseUrl()).toBe('https://legacy.example.run');

    process.env.NEXT_PUBLIC_ASSET_BASE_URL = 'https://public-cdn.example.com/';
    expect(resolveServerAssetBaseUrl()).toBe('https://public-cdn.example.com');

    process.env.ASSET_BASE_URL = 'https://storage.example.com/medikagami/';
    expect(resolveServerAssetBaseUrl()).toBe(
      'https://storage.example.com/medikagami'
    );
  });

  it('配置远端域名时生成远端优先 + 本地 /samples 兜底候选链，并正确编码文件名', () => {
    const resolved = resolveShowcaseAssetUrl(
      'boba-tea.webp',
      'https://assets.example.com/'
    );
    expect(resolved.primaryUrl).toBe(
      'https://assets.example.com/boba-tea.webp'
    );
    expect(resolved.fallbackUrl).toBe('/samples/boba-tea.webp');
    expect(resolved.candidateUrls).toEqual([
      'https://assets.example.com/boba-tea.webp',
      '/samples/boba-tea.webp',
    ]);

    expect(encodeAssetPath('999&Tylenol.jpg')).toBe('999%26Tylenol.jpg');
    expect(encodeAssetPath('/nested/a b.webp')).toBe('nested/a%20b.webp');
  });

  it('显式传入空字符串时关闭远端优先，直接走本地兜底（不受旧环境变量干扰）', () => {
    process.env.NEXT_PUBLIC_EDGEONE_ASSET_BASE = 'https://stale-build.example.run';
    const resolved = resolveShowcaseAssetUrl('cold-meds.webp', '');
    expect(resolved.primaryUrl).toBeNull();
    expect(resolved.fallbackUrl).toBe('/samples/cold-meds.webp');
    expect(resolved.candidateUrls).toEqual(['/samples/cold-meds.webp']);
  });

  it('所有 8 组预置样本图与首页主图均具备本地 public/samples 兜底副本', () => {
    const samplesDir = path.join(process.cwd(), 'public', 'samples');
    const available = getAvailableLocalSampleFiles();
    expect(available.length).toBe(PRESET_SAMPLES.length);

    for (const sample of PRESET_SAMPLES) {
      expect(available).toContain(sample.assetFile);
      expect(fs.existsSync(path.join(samplesDir, sample.assetFile))).toBe(true);
    }
    expect(
      fs.existsSync(path.join(samplesDir, 'hero-kagami-specimen.webp'))
    ).toBe(true);
  });

  it('/api/health 实时反映 ASSET_BASE_URL 运行时配置状态且不泄露具体域名', async () => {
    delete process.env.ASSET_BASE_URL;
    delete process.env.NEXT_PUBLIC_ASSET_BASE_URL;
    delete process.env.NEXT_PUBLIC_EDGEONE_ASSET_BASE;

    const resOff = await healthGet();
    const jsonOff = await resOff.json();
    expect(jsonOff.assets).toEqual({ remoteConfigured: false });

    process.env.ASSET_BASE_URL = 'https://storage.example.com';
    const resOn = await healthGet();
    const jsonOn = await resOn.json();
    expect(jsonOn.assets).toEqual({ remoteConfigured: true });
    expect(JSON.stringify(jsonOn)).not.toContain('storage.example.com');
  });
});
