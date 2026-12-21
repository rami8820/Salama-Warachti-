import React, { useEffect, useRef, useState } from 'react';
import { Eraser } from 'lucide-react';
import { exportSignatureCanvas } from '../lib/imageUtils';

export function SignaturePad({
  label,
  clearLabel,
  hint,
  onChange,
}: {
  label: string;
  clearLabel: string;
  hint: string;
  onChange: (dataUrl: string | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [hasInk, setHasInk] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#0f4c5c';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }, []);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handleDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    if (!hasInk) setHasInk(true);
  };

  const handleUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas) {
      try {
        onChange(exportSignatureCanvas(canvas));
      } catch {
        onChange(null);
      }
    }
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setHasInk(false);
    onChange(null);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-[#1e2a2e] dark:text-[#edf2f0]">{label}</span>
        {hasInk && (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[#546469] hover:bg-[#ecf0ee] dark:text-[#95a6ab] dark:hover:bg-[#1e2a2e]"
          >
            <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{clearLabel}</span>
          </button>
        )}
      </div>
      <div className="overflow-hidden rounded-2xl border border-[#c7d2cf] bg-white dark:border-[#324247]">
        <canvas
          ref={canvasRef}
          width={560}
          height={200}
          style={{ touchAction: 'none' }}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          className="h-40 w-full cursor-crosshair bg-white"
        />
      </div>
      {!hasInk && (
        <p className="text-xs text-[#546469] dark:text-[#95a6ab]">{hint}</p>
      )}
    </div>
  );
}
