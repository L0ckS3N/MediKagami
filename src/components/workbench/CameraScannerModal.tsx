'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, VideoOff, X } from 'lucide-react';

interface CameraScannerModalProps {
  onClose: () => void;
  onCapture: (dataUrl: string) => void;
}

export function CameraScannerModal({
  onClose,
  onCapture,
}: CameraScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const startCamera = async () => {
    setErrorMsg(null);
    setReady(false);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setErrorMsg('当前浏览器环境不支持摄像头调用，请返回使用“上传图片”功能。');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setReady(true);
      }
    } catch {
      setErrorMsg('未检测到可用摄像头或未授予权限。您可以授予权限，或关闭后直接上传图片、选择常见示例。');
    }
  };

  useEffect(() => {
    void startCamera();
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const handleSnap = () => {
    const video = videoRef.current;
    if (!video || !ready) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1024;
    canvas.height = video.videoHeight || 768;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    onCapture(dataUrl);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-3xl bg-[#0F1815] text-white border border-white/15 shadow-2xl"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <span className="text-sm font-semibold text-white">摄像头拍照识别</span>
          </div>
          <button
            type="button"
            aria-label="关闭摄像头取景"
            onClick={onClose}
            className="rounded-lg p-1.5 hover:bg-white/10 text-white/75"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="relative aspect-[4/3] bg-black flex items-center justify-center overflow-hidden">
          {errorMsg ? (
            <div className="p-6 text-center max-w-sm space-y-3">
              <VideoOff className="h-10 w-10 text-amber-400 mx-auto" />
              <p className="text-sm text-white/85 leading-relaxed">{errorMsg}</p>
              <button
                type="button"
                onClick={() => void startCamera()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-4 py-2 text-xs font-medium hover:bg-white/20"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                重新尝试连接
              </button>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-6 border border-white/20 rounded-2xl">
                <div className="absolute -top-px -left-px h-6 w-6 border-t-2 border-l-2 border-emerald-400 rounded-tl-lg" />
                <div className="absolute -top-px -right-px h-6 w-6 border-t-2 border-r-2 border-emerald-400 rounded-tr-lg" />
                <div className="absolute -bottom-px -left-px h-6 w-6 border-b-2 border-l-2 border-emerald-400 rounded-bl-lg" />
                <div className="absolute -bottom-px -right-px h-6 w-6 border-b-2 border-r-2 border-emerald-400 rounded-br-lg" />
                <div className="absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-emerald-400/25 to-transparent border-t border-emerald-400 animate-scanBeam" />
              </div>
              <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/65 px-3.5 py-1 text-[11px] text-white/90 whitespace-nowrap max-w-[90%] truncate">
                请将配料表或药盒成分区对准框内，避免反光
              </div>
            </>
          )}
        </div>

        <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-white/60">
            拍摄后可在本地涂抹遮蔽姓名等隐私信息
          </span>
          <button
            type="button"
            disabled={!ready}
            onClick={handleSnap}
            className="inline-flex items-center gap-2 rounded-xl bg-emeraldLab-500 px-5 py-2.5 text-xs font-semibold text-[#06241B] disabled:opacity-40 hover:bg-emerald-400 transition-colors shrink-0"
          >
            <Camera className="h-4 w-4" />
            <span>定格并识别</span>
          </button>
        </div>
      </div>
    </div>
  );
}
