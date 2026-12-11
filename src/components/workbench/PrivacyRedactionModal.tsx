'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, Eraser, PaintBucket, ShieldCheck, X } from 'lucide-react';

interface PrivacyRedactionModalProps {
  imageUrl: string;
  onCancel: () => void;
  onConfirm: (redactedDataUrl: string, wasRedacted: boolean) => void;
}

/**
 * 浏览器端 Canvas 隐私涂抹打码画板：
 * 允许用户在送检前用鼠标/触控笔涂抹遮蔽药盒或单据上的姓名、手机号等个人隐私。
 */
export function PrivacyRedactionModal({
  imageUrl,
  onCancel,
  onConfirm,
}: PrivacyRedactionModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [hasStroke, setHasStroke] = useState(false);
  const [brushSize, setBrushSize] = useState(26);

  const drawBaseImage = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    img.onload = () => {
      const maxW = 720;
      const scale = img.width > maxW ? maxW / img.width : 1;
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      setHasStroke(false);
    };
    img.src = imageUrl;
  };

  useEffect(() => {
    drawBaseImage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageUrl]);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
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
    ctx.strokeStyle = '#0F1916';
    ctx.lineTo(x + 0.1, y + 0.1);
    ctx.stroke();
    setDrawing(true);
    setHasStroke(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const { x, y } = getCoords(e);
    ctx.lineWidth = brushSize;
    ctx.strokeStyle = '#0F1916';
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    setDrawing(false);
  };

  const handleConfirm = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const out = canvas.toDataURL('image/jpeg', 0.85);
    onConfirm(out, hasStroke);
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl rounded-3xl bg-ivory border border-black/15 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-black/10">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-emeraldLab-700 font-semibold">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>端侧 Canvas 隐私脱敏 · 零云端留存</span>
            </div>
            <h3 className="text-base font-bold text-[#0F1916] mt-0.5">
              涂抹遮蔽姓名、病历号或隐私条码
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl p-2 hover:bg-black/5 text-[#52625C]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 bg-[#121916] flex items-center justify-center max-h-[58vh] overflow-auto">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="max-w-full max-h-[50vh] rounded-xl cursor-crosshair touch-none shadow-lg border border-white/15"
          />
        </div>

        <div className="px-6 py-4 flex flex-wrap items-center justify-between gap-3 bg-ivory">
          <div className="flex items-center gap-3 text-xs text-[#465650]">
            <span className="inline-flex items-center gap-1 font-medium">
              <PaintBucket className="h-3.5 w-3.5 text-emeraldLab-700" />
              画笔粗细
            </span>
            <input
              type="range"
              min={12}
              max={56}
              value={brushSize}
              onChange={(e) => setBrushSize(Number(e.target.value))}
              className="w-24 accent-emeraldLab-600"
            />
            <button
              type="button"
              onClick={drawBaseImage}
              className="inline-flex items-center gap-1 rounded-lg border border-black/10 bg-white px-2.5 py-1.5 font-medium hover:bg-alabaster"
            >
              <Eraser className="h-3.5 w-3.5" />
              重置涂抹
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-xl px-4 py-2 text-xs font-medium text-[#52625C] hover:bg-black/5"
            >
              跳过打码
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F1916] px-4 py-2 text-xs font-semibold text-white hover:bg-emeraldLab-700 transition-colors"
            >
              <Check className="h-3.5 w-3.5" />
              <span>确认脱敏并分析</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
