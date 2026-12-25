'use client';

import React, { createContext, useContext, useEffect } from 'react';
import { setBrowserVectorAssetBaseUrl } from '@/lib/browser/local-vector-rag';

const AssetConfigContext = createContext<string | undefined>(undefined);

interface AssetConfigProviderProps {
  assetBaseUrl: string;
  children: React.ReactNode;
}

/**
 * 将服务端运行时读取到的 ASSET_BASE_URL 透传给前端组件与端侧静态向量加载器，
 * 使运维在服务器修改 .env 并重启后即可生效，无需重新打包构建。
 */
export function AssetConfigProvider({
  assetBaseUrl,
  children,
}: AssetConfigProviderProps) {
  useEffect(() => {
    setBrowserVectorAssetBaseUrl(assetBaseUrl);
  }, [assetBaseUrl]);

  return (
    <AssetConfigContext.Provider value={assetBaseUrl}>
      {children}
    </AssetConfigContext.Provider>
  );
}

export function useAssetBaseUrl(): string | undefined {
  return useContext(AssetConfigContext);
}
