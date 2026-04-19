import { useState, useRef, useEffect, useCallback } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Pipette } from 'lucide-react';

interface ColorPickerProps {
  value: string;
  onChange: (color: string) => void;
}

function hsvToHex(h: number, s: number, v: number): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  const toHex = (x: number) => Math.round(x * 255).toString(16).padStart(2, '0');
  return `#${toHex(f(5))}${toHex(f(3))}${toHex(f(1))}`;
}

function hexToHsv(hex: string): [number, number, number] {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!result) return [0, 0, 0];
  const r = parseInt(result[1], 16) / 255;
  const g = parseInt(result[2], 16) / 255;
  const b = parseInt(result[3], 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const d = max - min;
  const v = max;
  const s = max === 0 ? 0 : d / max;
  let h = 0;
  if (d !== 0) {
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) * 60; break;
      case g: h = ((b - r) / d + 2) * 60; break;
      case b: h = ((r - g) / d + 4) * 60; break;
    }
  }
  return [h, s, v];
}

const PRESET_COLORS = [
  '#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6',
  '#3b82f6', '#6366f1', '#8b5cf6', '#ec4899', '#f43f5e',
  '#1e293b', '#374151', '#6b7280', '#9ca3af', '#e5e7eb',
  '#0a0a0a', '#ffffff', '#fef3c7', '#fce7f3', '#dbeafe',
];

export default function ColorPicker({ value, onChange }: ColorPickerProps) {
  const [hsv, setHsv] = useState<[number, number, number]>(() => hexToHsv(value || '#000000'));
  const [inputValue, setInputValue] = useState(value || '#000000');
  const [open, setOpen] = useState(false);
  const satValRef = useRef<HTMLDivElement>(null);
  const hueRef = useRef<HTMLDivElement>(null);
  const dragging = useRef<'sv' | 'hue' | null>(null);

  // Sync external value changes
  useEffect(() => {
    if (value && value !== hsvToHex(hsv[0], hsv[1], hsv[2])) {
      setHsv(hexToHsv(value));
      setInputValue(value);
    }
  }, [value, hsv]);

  const emitColor = useCallback((h: number, s: number, v: number) => {
    const hex = hsvToHex(h, s, v);
    setInputValue(hex);
    onChange(hex);
  }, [onChange]);

  const handleSatValMove = useCallback((e: React.MouseEvent | MouseEvent) => {
    const rect = satValRef.current?.getBoundingClientRect();
    if (!rect) return;
    const s = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const v = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
    const newHsv: [number, number, number] = [hsv[0], s, v];
    setHsv(newHsv);
    emitColor(newHsv[0], newHsv[1], newHsv[2]);
  }, [hsv, emitColor]);

  const handleHueMove = useCallback((e: React.MouseEvent | MouseEvent) => {
    const rect = hueRef.current?.getBoundingClientRect();
    if (!rect) return;
    const h = Math.max(0, Math.min(360, (e.clientX - rect.left) / rect.width * 360));
    const newHsv: [number, number, number] = [h, hsv[1], hsv[2]];
    setHsv(newHsv);
    emitColor(newHsv[0], newHsv[1], newHsv[2]);
  }, [hsv, emitColor]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (dragging.current === 'sv') handleSatValMove(e);
      else if (dragging.current === 'hue') handleHueMove(e);
    };
    const handleMouseUp = () => { dragging.current = null; };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [handleSatValMove, handleHueMove]);

  const handleInputChange = (val: string) => {
    setInputValue(val);
    if (/^#[0-9a-fA-F]{6}$/.test(val)) {
      setHsv(hexToHsv(val));
      onChange(val);
    }
  };

  const pureHueColor = hsvToHex(hsv[0], 1, 1);
  const currentColor = hsvToHex(hsv[0], hsv[1], hsv[2]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="h-9 w-9 rounded border border-input cursor-pointer shrink-0 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          style={{ backgroundColor: currentColor }}
          aria-label="Wybierz kolor"
        />
      </PopoverTrigger>
      <PopoverContent className="w-64 p-3 space-y-3" align="start">
        {/* Saturation / Value area */}
        <div
          ref={satValRef}
          className="relative h-36 w-full rounded cursor-crosshair select-none"
          style={{
            background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${pureHueColor})`,
          }}
          onMouseDown={(e) => {
            dragging.current = 'sv';
            handleSatValMove(e);
          }}
        >
          <div
            className="absolute w-3.5 h-3.5 rounded-full border-2 border-white shadow-md -translate-x-1/2 -translate-y-1/2 pointer-events-none"
            style={{
              left: `${hsv[1] * 100}%`,
              top: `${(1 - hsv[2]) * 100}%`,
              backgroundColor: currentColor,
            }}
          />
        </div>

        {/* Hue slider */}
        <div
          ref={hueRef}
          className="relative h-3 w-full rounded-full cursor-pointer select-none"
          style={{
            background: 'linear-gradient(to right, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)',
          }}
          onMouseDown={(e) => {
            dragging.current = 'hue';
            handleHueMove(e);
          }}
        >
          <div
            className="absolute w-3.5 h-3.5 rounded-full border-2 border-white shadow-md -translate-x-1/2 -translate-y-1/2 pointer-events-none top-1/2"
            style={{
              left: `${(hsv[0] / 360) * 100}%`,
              backgroundColor: pureHueColor,
            }}
          />
        </div>

        {/* HEX input */}
        <div className="flex items-center gap-2">
          <div
            className="h-7 w-7 rounded border shrink-0"
            style={{ backgroundColor: currentColor }}
          />
          <Input
            value={inputValue}
            onChange={(e) => handleInputChange(e.target.value)}
            className="h-7 text-xs font-mono flex-1"
            placeholder="#000000"
            maxLength={7}
          />
        </div>

        {/* Presets */}
        <div className="grid grid-cols-10 gap-1">
          {PRESET_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className={`h-5 w-5 rounded-sm border cursor-pointer hover:scale-110 transition-transform ${
                currentColor.toLowerCase() === c.toLowerCase() ? 'ring-2 ring-ring ring-offset-1' : 'border-border'
              }`}
              style={{ backgroundColor: c }}
              onClick={() => {
                setHsv(hexToHsv(c));
                setInputValue(c);
                onChange(c);
              }}
              title={c}
            />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
