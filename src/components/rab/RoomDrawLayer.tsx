'use client';
/** Update 25 Des: Tambah Ruangan dengan klik, tarik, lepas di denah (seperti membuat kotak di Figma). */
import React from 'react';
import { rabUid } from '@/lib/rab/rabId';
import { drawBox, floorRects, MIN_ROOM, type Box } from '@/lib/rab/rabRoomDraw';
import { plotEdgeBoxes, plotsOn } from '@/lib/rab/rabPlot';
import { fmt } from '@/lib/rab/rabRooms';
import type { RabSiteModel } from '@/types/rab';

type XY = { x: number; y: number };

export function RoomDrawLayer({ site, floor, toWorld, k, angle, onDraw, onSmall }: { site: RabSiteModel; floor: number; toWorld: (cx: number, cy: number) => XY; /** Skala huruf & garis. */ k: number; /** Putaran denah, supaya label tetap tegak. */ angle: number; onDraw: (id: string, b: Box) => void; /** Kotak terlalu kecil (hanya klik). */ onSmall: () => void }) {
  const [from, setFrom] = React.useState<XY | null>(null);
  const [to, setTo] = React.useState<XY | null>(null);
  const [square, setSquare] = React.useState(false);
  const finger = React.useRef<number | null>(null);
  const here = React.useMemo(() => floorRects(site, floor), [site, floor]);
  const below = React.useMemo(() => [...floorRects(site, floor - 1), ...plotEdgeBoxes(plotsOn(site, floor))], [site, floor]);
  const box = to ? drawBox(here, below, from ?? to, to, square && !!from) : null;
  const over = from && box ? here.filter((r) => Math.min(r.x + r.w, box.x + box.w) - Math.max(r.x, box.x) > 0.02 && Math.min(r.y + r.h, box.y + box.h) - Math.max(r.y, box.y) > 0.02) : [];

  const cancel = React.useCallback(() => {
    finger.current = null;
    setFrom(null);
    setTo(null);
  }, []);
  // Jari kedua = zoom / geser denah: kotak yang sedang ditarik dibatalkan.
  React.useEffect(() => {
    const down = (e: PointerEvent) => {
      if (finger.current != null && e.pointerId !== finger.current) cancel();
    };
    window.addEventListener('pointerdown', down, true);
    return () => window.removeEventListener('pointerdown', down, true);
  }, [cancel]);

  const color = over.length ? '#dc2626' : '#2563eb';
  const cx = box ? box.x + box.w / 2 : 0;
  const cy = box ? box.y + box.h / 2 : 0;
  return (
    <g data-testid="room-draw-layer">
      <rect
        x={-1000}
        y={-1000}
        width={2000}
        height={2000}
        fill="transparent"
        className="cursor-crosshair"
        data-testid="room-draw-catch"
        onPointerDown={(e) => {
          if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
          e.stopPropagation();
          e.currentTarget.setPointerCapture?.(e.pointerId);
          finger.current = e.pointerId;
          const p = toWorld(e.clientX, e.clientY);
          setFrom(p);
          setTo(p);
          setSquare(e.shiftKey);
        }}
        onPointerMove={(e) => {
          if (from ? e.pointerId !== finger.current : e.pointerType !== 'mouse') return;
          if (from) e.stopPropagation();
          setTo(toWorld(e.clientX, e.clientY));
          setSquare(e.shiftKey);
        }}
        onPointerUp={(e) => {
          if (!from || e.pointerId !== finger.current) return;
          e.stopPropagation();
          const b = drawBox(here, below, from, toWorld(e.clientX, e.clientY), e.shiftKey);
          cancel();
          if (b.w < MIN_ROOM || b.h < MIN_ROOM) return onSmall();
          onDraw(rabUid(), b);
        }}
        onPointerCancel={cancel}
        onPointerLeave={() => !from && setTo(null)}
      />
      {box && (
        <g pointerEvents="none">
          {!from && <path d={`M${box.x - 0.12 * k} ${box.y}h${0.24 * k}M${box.x} ${box.y - 0.12 * k}v${0.24 * k}`} stroke={color} strokeWidth={0.03 * k} />}
          {from && (
            <>
              <rect x={box.x} y={box.y} width={box.w} height={box.h} fill={color} fillOpacity={0.12} stroke={color} strokeWidth={0.04 * k} data-testid="room-draw-box" data-w={box.w} data-l={box.h} />
              {[[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => (
                <rect key={`${a}${b}`} x={box.x + a * box.w - 0.05 * k} y={box.y + b * box.h - 0.05 * k} width={0.1 * k} height={0.1 * k} fill="#fff" stroke={color} strokeWidth={0.025 * k} />
              ))}
              {box.w >= 0.1 && box.h >= 0.1 && (
                <g transform={`rotate(${-angle} ${cx} ${cy})`} fontSize={0.2 * k} fontWeight={700} textAnchor="middle" fill={color} stroke="#fff" strokeWidth={0.05 * k} paintOrder="stroke" data-testid="room-draw-label">
                  <text x={cx} y={cy}>{`${fmt(box.w)} × ${fmt(box.h)} m`}</text>
                  <text x={cx} y={cy + 0.26 * k} fontSize={0.16 * k}>{over.length ? `Menimpa ${over.map((r) => r.name).join(', ')}` : `${fmt(box.w * box.h)} m²`}</text>
                </g>
              )}
            </>
          )}
        </g>
      )}
    </g>
  );
}
