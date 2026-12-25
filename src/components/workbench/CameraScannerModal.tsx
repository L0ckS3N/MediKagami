'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, VideoOff, X } from 'lucide-react';
import { useDialogFocusTrap } from '@/lib/use-dialog-focus';
import type { ScanMode } from '@/types/medilens';

interface CameraScannerModalProps {
  mode?: ScanMode;
  onClose: () => void;
  onCapture: (dataUrl: string) => void;
}

export function CameraScannerModal({
  mode = 'food',
  onClose,
  onCapture,
}: CameraScannerModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cancelledRef = useRef(false);
  const requestIdRef = useRef(0);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const handleTrapClose = useCallback(() => {
    onCloseRef.current();
  }, []);

  useDialogFocusTrap({
    open: true,
    containerRef: dialogRef,
    onClose: handleTrapClose,
  });

  const stopActiveStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    const reqId = ++requestIdRef.current;
    stopActiveStream();
    setErrorMsg(null);
    setReady(false);

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        if (!cancelledRef.current && reqId === requestIdRef.current) {
          setErrorMsg('当前浏览器环境不支持摄像头调用，请返回使用“上传图片”功能。');
        }
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
        audio: false,
      });

      // 若组件已卸载或已有更新的启动请求，立即释放刚返回的摄像头轨道，防止资源泄漏
      if (cancelledRef.current || reqId !== requestIdRef.current || !videoRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      const videoEl = videoRef.current;
      videoEl.srcObject = stream;
      await videoEl.play();

      if (cancelledRef.current || reqId !== requestIdRef.current) {
        stopActiveStream();
        return;
      }

      if (videoEl.readyState < 2 || videoEl.videoWidth <= 0 || videoEl.videoHeight <= 0) {
        await new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            videoEl.removeEventListener('loadeddata', onFrameReady);
            videoEl.removeEventListener('playing', onFrameReady);
            videoEl.removeEventListener('resize', onFrameReady);
            window.clearTimeout(fallbackTimer);
            resolve();
          };
          const onFrameReady = () => {
            if (
              cancelledRef.current ||
              reqId !== requestIdRef.current ||
              (videoEl.readyState >= 2 && videoEl.videoWidth > 0 && videoEl.videoHeight > 0)
            ) {
              finish();
            }
          };
          const fallbackTimer = window.setTimeout(finish, 2500);
          videoEl.addEventListener('loadeddata', onFrameReady);
          videoEl.addEventListener('playing', onFrameReady);
          videoEl.addEventListener('resize', onFrameReady);
        });
      }

      if (cancelledRef.current || reqId !== requestIdRef.current) {
        stopActiveStream();
        return;
      }

      if (videoEl.readyState >= 2 && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
        setReady(true);
      } else {
        stopActiveStream();
        setErrorMsg('摄像头画面未能成功初始化，请点击重试或直接使用“上传图片”功能。');
      }
    } catch {
      stopActiveStream();
      if (!cancelledRef.current && reqId === requestIdRef.current) {
        setErrorMsg('未检测到可用摄像头或未授予权限。您可以授予权限，或关闭后直接上传图片、选择预置标本。');
      }
    }
  }, [stopActiveStream]);

  useEffect(() => {
    cancelledRef.current = false;
    void startCamera();
    return () => {
      cancelledRef.current = true;
      requestIdRef.current += 1;
      stopActiveStream();
    };
  }, [startCamera, stopActiveStream]);

  const handleSnap = () => {
    const video = videoRef.current;
    if (
      !video ||
      !ready ||
      video.readyState < 2 ||
      video.videoWidth <= 0 ||
      video.videoHeight <= 0
    ) {
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    stopActiveStream();
    onCapture(dataUrl);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0B1210]/75 backdrop-blur-[2px] p-4"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="dark-surface overlay-scroll w-full max-w-xl max-h-[92dvh] overflow-y-auto rounded-[6px] bg-[#0B1210] text-[#F6F5F0] border border-[rgba(246,245,240,0.2)] shadow-specimen-dark"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[rgba(246,245,240,0.14)]">
          <h3 id="camera-modal-title" className="font-serif text-[16px] font-bold text-[#F6F5F0]">
            {mode === 'meal' ? '餐盘拍照估算热量' : '光学取景拍照识别'}
          </h3>
          <button
            type="button"
            aria-label="关闭摄像头取景"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[4px] hover:bg-[#101C18] text-[rgba(246,245,240,0.75)] transition-colors duration-150"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="relative aspect-[4/3] bg-black flex items-center justify-center overflow-hidden">
          {errorMsg ? (
            <div className="p-6 text-center max-w-sm space-y-3">
              <VideoOff className="h-9 w-9 text-[#FCD34D] mx-auto" strokeWidth={1.5} />
              <p className="text-[14px] text-[rgba(246,245,240,0.85)] leading-[1.6]">
                {errorMsg}
              </p>
              <button
                type="button"
                onClick={() => void startCamera()}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[4px] border border-[rgba(246,245,240,0.25)] bg-[#101C18] text-[13px] font-medium hover:border-emeraldLab-500 transition-colors duration-150"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>重新连接摄像头</span>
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
              {/* 精密静态十字对焦框（左翡翠绿、右暖琥珀橙折光角标） */}
              <div className="pointer-events-none absolute inset-6 border border-[rgba(246,245,240,0.25)]">
                <div className="absolute -top-px -left-px h-5 w-5 border-t-2 border-l-2 border-emeraldLab-400" />
                <div className="absolute -top-px -right-px h-5 w-5 border-t-2 border-r-2 border-prismOrange-400" />
                <div className="absolute -bottom-px -left-px h-5 w-5 border-b-2 border-l-2 border-emeraldLab-400" />
                <div className="absolute -bottom-px -right-px h-5 w-5 border-b-2 border-r-2 border-prismOrange-400" />
              </div>
              <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-[3px] bg-[#0B1210]/85 border border-[rgba(246,245,240,0.2)] px-3.5 py-1 text-[12px] text-[#F6F5F0] whitespace-nowrap max-w-[90%] truncate">
                {mode === 'meal'
                  ? '请俯拍或 45° 拍全餐盘与主食，光线充足估算更准'
                  : '请将配料表或药盒成分区对准框内，避免反光'}
              </div>
            </>
          )}
        </div>

        <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-t border-[rgba(246,245,240,0.14)]">
          <span className="text-[12px] text-[rgba(246,245,240,0.7)]">
            定格后可在浏览器本地涂抹遮蔽姓名或病历号
          </span>
          <button
            type="button"
            disabled={!ready}
            onClick={handleSnap}
            className="inline-flex items-center gap-2 h-9 px-5 rounded-[4px] bg-prism-cta text-[13px] font-bold disabled:opacity-40 transition-[filter,transform] duration-150 shrink-0 enabled:active:scale-[0.96]"
          >
            <Camera className="h-4 w-4" />
            <span>定格并核验</span>
          </button>
        </div>
      </div>
    </div>
  );
}
