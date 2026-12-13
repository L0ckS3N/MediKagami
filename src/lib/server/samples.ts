import fs from 'node:fs';
import path from 'node:path';
import { PRESET_SAMPLES } from '@/data/preset-samples';

/**
 * 服务端静态检查 public/samples/ 中已落盘的实拍样本文档名，
 * 避免前端在尚未放入实拍图时盲目请求不存在的 /samples/*.webp 产生 404 控制台报错。
 */
export function getAvailableLocalSampleFiles(): string[] {
  try {
    const samplesDir = path.join(process.cwd(), 'public', 'samples');
    if (!fs.existsSync(samplesDir)) {
      return [];
    }
    return PRESET_SAMPLES.map((s) => s.edgeOneFile).filter((filename) =>
      fs.existsSync(path.join(samplesDir, filename))
    );
  } catch {
    return [];
  }
}
