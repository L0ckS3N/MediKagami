'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Eraser, Loader2, PaintBucket, ShieldCheck, X } from 'lucide-react';
import { compressDataUrl } from '@/lib/image-utils';
import { useDialogFocusTrap } from '@/lib/use-dialog-focus';

interface PrivacyRedactionModalProps {
  imageUrl: string;
  onAbort: () => void;
  onSkipRedaction: () => void;
  onConfirm: (
    redactedDataUrl: string,
    wasRedacted: boolean,
    compressedBytes?: number
  ) => void;
}

export function PrivacyRedactionModal({
  imageUrl,
  onAbort,
  onSkipRedaction,
  onConfirm,
}: PrivacyRedactionModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawTokenRef = useRef(0);
  const onAbortRef = useRef(onAbort);
  onAbortRef.current = onAbort;

  const [drawing, setDrawing] = useState(false);
  const [hasStroke, setHasStroke] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [brushSize, setBrushSize] = useState(26);

  const handleTrapAbort = useCallback(() => {
    onAbortRef.current();
  }, []);

  useDialogFocusTrap({
    open: true,
    containerRef: dialogRef,
    onClose: handleTrapAbort,
  });

  const drawBaseImage = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const token = ++drawTokenRef.current;
    setImageLoaded(false);
    setLoadError(false);

    const img = new Image();
    img.onload = () => {
      if (token !== drawTokenRef.current) return;
      const targetW = img.naturalWidth || img.width;
      const targetH = img.naturalHeight || img.height;
      if (targetW <= 0 || targetH <= 0) {
        setLoadError(true);
        return;
      }
      // 保持已压缩原图清晰度（上限 1024×1440），避免无谓降分辨率导致小字配料表变糊
      canvas.width = targetW;
      canvas.height = targetH;
      ctx.drawImage(img, 0, 0, targetW, targetH);
      setHasStroke(false);
      setImageLoaded(true);
    };
    img.onerror = () => {
      if (token !== drawTokenRef.current) return;
      setLoadError(true);
    };
    img.src = imageUrl;
  }, [imageUrl]);

  useEffect(() => {
    drawBaseImage();
    return () => {
      drawTokenRef.current += 1;
    };
  }, [drawBaseImage]);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!imageLoaded || loadError || confirming) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const { x, y } = getCoords(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = brushSize;
    ctx.strokeStyle = '#0B1210';
    ctx.lineTo(x + 0.1, y + 0.1);
    ctx.stroke();
    setDrawing(true);
    setHasStroke(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing || !imageLoaded || confirming) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const { x, y } = getCoords(e);
    ctx.lineWidth = brushSize;
    ctx.strokeStyle = '#0B1210';
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    setDrawing(false);
  };

  const handleConfirm = async () => {
    if (!imageLoaded || loadError || confirming) return;
    // 未涂抹时直接透传已压缩原图，避免二次重编码降低字迹清晰度或导致体积膨大
    if (!hasStroke) {
      onConfirm(imageUrl, false);
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    setConfirming(true);
    try {
      const rawCanvasUrl = canvas.toDataURL('image/jpeg', 0.82);
      const compressed = await compressDataUrl(rawCanvasUrl);
      onConfirm(compressed.dataUrl, true, compressed.compressedBytes);
    } catch {
      const fallbackUrl = canvas.toDataURL('image/jpeg', 0.72);
      onConfirm(fallbackUrl, true);
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="redaction-modal-title"
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0B1210]/65 backdrop-blur-[2px] p-4"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="overlay-scroll w-full max-w-2xl max-h-[92dvh] overflow-y-auto rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-specimen"
      >
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-[var(--border-hairline)]">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[12px] text-emeraldLab-700 font-medium">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>端侧本地脱敏处理（原图绝不落盘云端）</span>
            </div>
            <h3
              id="redaction-modal-title"
              className="font-serif text-[17px] font-bold text-[var(--ink-primary)] mt-0.5"
            >
              涂抹遮蔽姓名、病历号或隐私条码
            </h3>
          </div>
          <button
            type="button"
            aria-label="取消上传并关闭"
            onClick={onAbort}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[4px] hover:bg-[var(--bg-canvas)] text-[var(--ink-secondary)] shrink-0 transition-colors duration-150"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="relative p-4 sm:p-5 bg-[#0B1210] flex items-center justify-center min-h-[220px] max-h-[55vh] overflow-auto">
          {!imageLoaded && !loadError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-[12px] text-[rgba(246,245,240,0.8)]">
              <Loader2 className="h-5 w-5 animate-spin text-emeraldLab-400" />
              <span>正在载入原图画布…</span>
            </div>
          )}
          {loadError && (
            <p className="text-[13px] text-[#FDA29B]">
              图片渲染失败，请点击“跳过打码直接分析”或取消后重新选择图片。
            </p>
          )}
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className={`max-w-full max-h-[48vh] rounded-[3px] cursor-crosshair touch-none outline outline-1 outline-white/15 ${
              imageLoaded && !loadError ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          />
        </div>

        <div className="px-6 py-4 flex flex-wrap items-center justify-between gap-3 bg-[var(--bg-surface)] border-t border-[var(--border-hairline)]">
          <div className="flex flex-wrap items-center gap-3 text-[12px] text-[var(--ink-secondary)]">
            <label
              htmlFor="redaction-brush-range"
              className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-primary)]"
            >
              <PaintBucket className="h-3.5 w-3.5 text-emeraldLab-700" />
              <span>画笔粗细</span>
            </label>
            <input
              id="redaction-brush-range"
              type="range"
              min={12}
              max={56}
              disabled={!imageLoaded || confirming}
              value={brushSize}
              onChange={(e) => setBrushSize(Number(e.target.value))}
              className="w-24 accent-emeraldLab-600"
            />
            <button
              type="button"
              disabled={!imageLoaded || confirming}
              onClick={drawBaseImage}
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[12px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-surface)] disabled:opacity-45 transition-colors duration-150"
            >
              <Eraser className="h-3.5 w-3.5" />
              <span>重置画布</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={confirming}
              onClick={onAbort}
              className="h-9 px-3.5 rounded-[4px] text-[13px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)] disabled:opacity-45 transition-colors duration-150"
            >
              取消上传
            </button>
            <button
              type="button"
              disabled={confirming}
              onClick={onSkipRedaction}
              className="h-9 px-3.5 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[13px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)] disabled:opacity-45 transition-colors duration-150"
            >
              跳过打码直接分析
            </button>
            <button
              type="button"
              disabled={!imageLoaded || loadError || confirming}
              onClick={() => void handleConfirm()}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[4px] bg-[#0B1210] text-[13px] font-medium text-[#F6F5F0] hover:bg-emeraldLab-700 disabled:opacity-45 transition-[background-color,transform] duration-150 enabled:active:scale-[0.96]"
            >
              {confirming ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              <span>{confirming ? '正在压缩…' : '确认并分析'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
