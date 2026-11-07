import { useEffect, useRef } from 'react';
import { toCanvas } from 'bwip-js/browser';

export interface BarcodeProps {
  value: string | number;
  /** Barcode symbology; defaults to Code 128 as in the reference. */
  bcid?: 'code128' | 'qrcode';
  height?: number;
  scale?: number;
  className?: string;
}

/**
 * Renders a barcode entirely in the renderer with bwip-js' browser build.
 * No network or Node access is involved.
 */
export function Barcode({ value, bcid = 'code128', height = 10, scale = 2, className = '' }: BarcodeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      toCanvas(canvas, {
        bcid,
        text: String(value),
        scale,
        height: bcid === 'qrcode' ? undefined : height,
        includetext: false,
        backgroundcolor: 'FFFFFF',
        paddingwidth: 2,
        paddingheight: 2,
      });
    } catch {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#F1F5F9';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
    }
  }, [value, bcid, height, scale]);

  return <canvas ref={canvasRef} className={`max-w-full ${className}`} aria-label={`باركود ${value}`} />;
}

export function barcodeDataUrl(value: string | number, bcid: 'code128' | 'qrcode' = 'code128', height = 10, scale = 2): string {
  const canvas = document.createElement('canvas');
  try {
    toCanvas(canvas, {
      bcid,
      text: String(value),
      scale,
      height: bcid === 'qrcode' ? undefined : height,
      includetext: false,
      backgroundcolor: 'FFFFFF',
      paddingwidth: 2,
      paddingheight: 2,
    });
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  }
}
