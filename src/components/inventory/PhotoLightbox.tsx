import React, { useEffect, useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, X } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';

interface PhotoLightboxProps {
  open: boolean;
  src: string;
  alt: string;
  onClose: () => void;
}

export function PhotoLightbox({ open, src, alt, onClose }: PhotoLightboxProps) {
  const { tr } = useLanguage();
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (!open) return;
    setScale(1);
    setOffset({ x: 0, y: 0 });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const zoomIn = () => setScale((s) => Math.min(4, Number((s + 0.35).toFixed(2))));
  const zoomOut = () => {
    setScale((s) => {
      const next = Math.max(0.5, Number((s - 0.35).toFixed(2)));
      if (next <= 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  };
  const reset = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  return (
    <div
      className="no-print fixed inset-0 z-[90] bg-[#070D19]/92 flex flex-col"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex items-center justify-between px-5 py-3 bg-[#0B1324] border-b border-[#334155]">
        <div className="text-sm font-medium text-[#F1F5F9] truncate">{alt}</div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={zoomOut}
            title={tr('Reducir', 'Zoom out', '缩小')}
            className="p-2 rounded-lg text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#162442]"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="text-xs font-mono text-[#F1F5F9] tabular-nums w-12 text-center">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={zoomIn}
            title={tr('Ampliar', 'Zoom in', '放大')}
            className="p-2 rounded-lg text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#162442]"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={reset}
            title={tr('Ajustar', 'Reset zoom', '重置')}
            className="p-2 rounded-lg text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#162442]"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Cerrar imagen', 'Close image', '关闭图片')}
            className="p-2 rounded-lg text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#162442] ml-2"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div
        className="flex-1 flex items-center justify-center overflow-hidden select-none p-6"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) {
            onClose();
            return;
          }
          setDragging(true);
          setDragStart({ x: e.clientX - offset.x, y: e.clientY - offset.y });
        }}
        onMouseMove={(e) => {
          if (!dragging || scale <= 1) return;
          setOffset({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
        }}
        onMouseUp={() => setDragging(false)}
        onMouseLeave={() => setDragging(false)}
      >
        <img
          src={src}
          alt={alt}
          draggable={false}
          referrerPolicy="no-referrer"
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
            cursor: scale > 1 ? (dragging ? 'grabbing' : 'grab') : 'zoom-in',
          }}
          onDoubleClick={() => (scale === 1 ? setScale(2) : reset())}
          className="max-h-full max-w-full object-contain transition-transform duration-100 rounded-lg"
        />
      </div>
    </div>
  );
}
