"use client";
import { useRef, useState } from "react";
import { fmt } from "@/lib/p14";

export type TlItem = { key: string; start: number; end: number; label?: string; color: string };
type Drag = { key: string; edge: "l" | "r"; start: number; end: number };

export default function SceneTimeline({ duration, items, selected, onToggle, playhead, onSeek, onTrim, minLen = 0.5 }: {
  duration: number; items: TlItem[]; selected: Set<string>; onToggle: (k: string) => void;
  playhead?: number; onSeek?: (t: number) => void;
  onTrim?: (key: string, start: number, end: number) => void; minLen?: number;
}) {
  const d = duration > 0 ? duration : 1;
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);

  function timeAt(clientX: number) {
    const r = box.current!.getBoundingClientRect();
    return Math.min(Math.max(((clientX - r.left) / r.width) * d, 0), d);
  }
  function startDrag(e: React.PointerEvent, it: TlItem, edge: "l" | "r") {
    e.stopPropagation(); e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ key: it.key, edge, start: it.start, end: it.end });
  }
  function moveDrag(e: React.PointerEvent) {
    if (!drag) return;
    const t = timeAt(e.clientX);
    setDrag((p) => p && (p.edge === "l"
      ? { ...p, start: Math.max(0, Math.min(t, p.end - minLen)) }
      : { ...p, end: Math.min(d, Math.max(t, p.start + minLen)) }));
  }
  function endDrag() {
    if (!drag) return;
    const r = drag; setDrag(null);
    const o = items.find((i) => i.key === r.key);
    if (o && (Math.abs(o.start - r.start) > 0.05 || Math.abs(o.end - r.end) > 0.05)) {
      onTrim?.(r.key, Number(r.start.toFixed(2)), Number(r.end.toFixed(2)));
    }
  }

  return (
    <div className="space-y-1">
      <div
        ref={box}
        className="relative h-14 w-full overflow-hidden rounded-lg border border-slate-700 bg-slate-900 select-none"
        onDoubleClick={(e) => {
          if (!onSeek) return;
          const r = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
          onSeek(((e.clientX - r.left) / r.width) * d);
        }}
        title="Click a scene to select it. Drag the white edges of a selected scene to trim. Double-click empty space to jump the player."
      >
        {items.map((it) => {
          const on = selected.has(it.key);
          const live = drag && drag.key === it.key ? drag : null;
          const s = live ? live.start : it.start;
          const e2 = live ? live.end : it.end;
          return (
            <div
              key={it.key}
              role="button"
              tabIndex={0}
              onClick={() => onToggle(it.key)}
              onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") onToggle(it.key); }}
              title={`${it.label ?? it.key}  ${fmt(s)}-${fmt(e2)}`}
              className={`absolute top-1 bottom-1 cursor-pointer overflow-hidden rounded text-[10px] leading-tight text-white ${on ? "ring-2 ring-white" : "opacity-70 hover:opacity-100"}`}
              style={{ left: `${(s / d) * 100}%`, width: `${Math.max(((e2 - s) / d) * 100, 0.4)}%`, background: it.color }}
            >
              <span className="block truncate px-2">{live ? `${fmt(s)}-${fmt(e2)}` : it.label}</span>
              {on && onTrim && (
                <>
                  <span onPointerDown={(e) => startDrag(e, it, "l")} onPointerMove={moveDrag} onPointerUp={endDrag}
                    className="absolute inset-y-0 left-0 w-2 cursor-ew-resize bg-white/80 hover:bg-white" />
                  <span onPointerDown={(e) => startDrag(e, it, "r")} onPointerMove={moveDrag} onPointerUp={endDrag}
                    className="absolute inset-y-0 right-0 w-2 cursor-ew-resize bg-white/80 hover:bg-white" />
                </>
              )}
            </div>
          );
        })}
        {playhead !== undefined && <div className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-red-500" style={{ left: `${(playhead / d) * 100}%` }} />}
      </div>
      <div className="flex justify-between text-[10px] text-slate-500">
        {ticks.map((t) => <span key={t}>{fmt(d * t)}</span>)}
      </div>
    </div>
  );
}