"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { API, jreq } from "@/lib/p14";

const TEMPLATES = [
  { name: "Bold Yellow", color: "#FFD400", stroke: "#000000", size: 120, pos: "bottom", shadow: true },
  { name: "Cinematic", color: "#FFFFFF", stroke: "#111111", size: 96, pos: "center", shadow: true },
  { name: "Neon", color: "#39FF14", stroke: "#001a00", size: 110, pos: "bottom", shadow: true },
  { name: "Red Alert", color: "#FF2D2D", stroke: "#FFFFFF", size: 120, pos: "top", shadow: false },
  { name: "Minimal", color: "#FFFFFF", stroke: "#000000", size: 72, pos: "bottom", shadow: false },
];
const W = 1280, H = 720;

export default function ThumbnailTab({ clipId, duration, onApplied }: { clipId: number; duration: number; onApplied?: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [t, setT] = useState(Math.min(1, duration / 2));
  const [frames, setFrames] = useState<number[]>([]);
  const [ideas, setIdeas] = useState<string[]>([]);
  const [bmp, setBmp] = useState<ImageBitmap | null>(null);
  const [custom, setCustom] = useState<ImageBitmap | null>(null);
  const [text, setText] = useState("");
  const [tpl, setTpl] = useState(0);
  const [size, setSize] = useState(TEMPLATES[0].size);
  const [color, setColor] = useState(TEMPLATES[0].color);
  const [stroke, setStroke] = useState(TEMPLATES[0].stroke);
  const [pos, setPos] = useState(TEMPLATES[0].pos);
  const [shadow, setShadow] = useState(true);
  const [upper, setUpper] = useState(true);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [ver, setVer] = useState(Date.now());
  const [asked, setAsked] = useState(false);

  useEffect(() => {
    let dead = false;
    const id = setTimeout(async () => {
      try {
        const r = await fetch(`${API}/api/clips/${clipId}/frame?t=${t}&size=1280`);
        if (!r.ok) throw new Error();
        const b = await createImageBitmap(await r.blob());
        if (!dead) setBmp(b);
      } catch { if (!dead) setMsg("Could not read a frame at this time."); }
    }, 250);
    return () => { dead = true; clearTimeout(id); };
  }, [clipId, t]);

  useEffect(() => {
    const c = cv.current; if (!c) return;
    const ctx = c.getContext("2d"); if (!ctx) return;
    c.width = W; c.height = H;
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    const img = custom ?? bmp;
    if (img) {
      const k = Math.max(W / img.width, H / img.height);
      const w = img.width * k, h = img.height * k;
      ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
    }
    const s = upper ? text.toUpperCase() : text;
    if (!s.trim()) return;
    ctx.font = `900 ${size}px Impact, "Arial Black", sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const words = s.split(/\s+/); const rows: string[] = []; let cur = "";
    for (const w of words) { const n = cur ? cur + " " + w : w; if (ctx.measureText(n).width > W - 120 && cur) { rows.push(cur); cur = w; } else cur = n; }
    rows.push(cur);
    const lh = size * 1.1, total = rows.length * lh;
    const y0 = pos === "top" ? 70 + total / 2 : pos === "center" ? H / 2 : H - 70 - total / 2;
    rows.forEach((r, i) => {
      const y = y0 - total / 2 + lh * (i + 0.5);
      ctx.lineJoin = "round"; ctx.lineWidth = size / 7; ctx.strokeStyle = stroke;
      if (shadow) { ctx.shadowColor = "rgba(0,0,0,0.8)"; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6; } else { ctx.shadowColor = "transparent"; }
      ctx.strokeText(r, W / 2, y);
      ctx.shadowColor = "transparent";
      ctx.fillStyle = color; ctx.fillText(r, W / 2, y);
    });
  }, [bmp, custom, text, size, color, stroke, pos, shadow, upper]);

  function useTpl(i: number) {
    const p = TEMPLATES[i]; setTpl(i); setSize(p.size); setColor(p.color); setStroke(p.stroke); setPos(p.pos); setShadow(p.shadow);
  }
  async function suggest() {
    setBusy("suggest"); setMsg("");
    try {
      const d = await jreq("/api/thumbnails/suggest", "POST", { clip_id: clipId, count: 6, use_gemini: true });
      setFrames((d.frames ?? []).map((f: any) => Number(typeof f === "number" ? f : f.t ?? f.time ?? f.at ?? f.sec ?? f.start ?? 0)));
      setIdeas((d.texts ?? []).map((x: any) => String(typeof x === "string" ? x : x.text ?? x.title ?? "")).filter(Boolean));
      if (d.warning) setMsg(String(d.warning));
      setAsked(true);
    } catch (e: any) { setMsg(e.message); }
    setBusy("");
  }
  async function apply() {
    const c = cv.current; if (!c) return;
    setBusy("apply"); setMsg("");
    try {
      const blob: Blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Canvas export failed"))), "image/png"));
      const fd = new FormData();
      fd.append("file", blob, "thumbnail.png"); fd.append("title", text || "Thumbnail"); fd.append("clip_id", String(clipId));
      const r = await fetch(`${API}/api/thumbnails`, { method: "POST", body: fd });
      const th = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(typeof th.detail === "string" ? th.detail : "Could not save the thumbnail");
      await jreq(`/api/posters/${clipId}/apply`, "POST", { thumbnail_id: th.id });
      setVer(Date.now()); setMsg("Thumbnail applied. It is now this video's poster everywhere."); onApplied?.();
    } catch (e: any) { setMsg(e.message); }
    setBusy("");
  }
  async function removePoster() {
    try { await jreq(`/api/posters/${clipId}`, "DELETE"); setVer(Date.now()); setMsg("Poster removed. The original thumbnail is back."); onApplied?.(); } catch (e: any) { setMsg(e.message); }
  }

  const inp = "rounded bg-slate-800 border border-slate-700 p-1.5 text-sm";
  return (
    <div className="grid gap-4 lg:grid-cols-[2fr_1fr] text-sm text-slate-200">
      <div className="space-y-3">
        <canvas ref={cv} className="w-full rounded-xl border border-slate-700 bg-black" />
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-400">Frame time</span>
          <input type="range" min={0} max={Math.max(duration - 0.1, 0.1)} step={0.1} value={t} onChange={(e) => { setCustom(null); setT(Number(e.target.value)); }} className="flex-1" />
          <span className="w-14 text-xs">{t.toFixed(1)}s</span>
        </div>
        {frames.length > 0 && (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {frames.map((f, i) => (
              <button key={i} onClick={() => { setCustom(null); setT(f); }} className="overflow-hidden rounded border border-slate-700 hover:border-violet-500" title={`${f.toFixed(1)}s`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`${API}/api/clips/${clipId}/frame?t=${f}&size=320`} alt="" className="w-full" />
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <button disabled={!!busy} onClick={suggest} className="rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-50 px-3 py-2 font-medium">{asked ? "Regenerate" : "Generate suggestions"}</button>
          <button disabled={!!busy} onClick={apply} className="rounded bg-green-700 hover:bg-green-600 disabled:opacity-50 px-3 py-2 font-medium">Apply Thumbnail</button>
          <button onClick={removePoster} className="rounded bg-slate-700 hover:bg-slate-600 px-3 py-2">Remove poster</button>
        </div>
        {busy && <p className="flex items-center gap-2 text-xs text-slate-400"><Loader2 className="w-4 h-4 animate-spin" /> {busy}...</p>}
        {msg && <p className="text-amber-200">{msg}</p>}
        <label className="block space-y-1"><span className="text-xs text-slate-400">Title text</span>
          <input className={inp + " w-full"} value={text} onChange={(e) => setText(e.target.value)} placeholder="Type thumbnail text" /></label>
        {ideas.length > 0 && <div className="flex flex-wrap gap-1">{ideas.slice(0, 6).map((x, i) => <button key={i} onClick={() => setText(x)} className="rounded bg-slate-800 px-2 py-1 text-xs hover:bg-slate-700">{x}</button>)}</div>}
        <div className="flex flex-wrap gap-1">{TEMPLATES.map((p, i) => <button key={p.name} onClick={() => useTpl(i)} className={`rounded px-2 py-1 text-xs ${tpl === i ? "bg-violet-600" : "bg-slate-800 hover:bg-slate-700"}`}>{p.name}</button>)}</div>
        <label className="block text-xs text-slate-400">Upload your own image
          <input type="file" accept="image/png,image/jpeg" className="mt-1 block text-xs" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setCustom(await createImageBitmap(f)); }} /></label>
        {custom && <button className="text-xs text-violet-300" onClick={() => setCustom(null)}>Use video frame again</button>}
        <details className="rounded border border-slate-700 p-2"><summary className="cursor-pointer text-slate-300">Font and effects</summary>
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
            <label>Size <input type="range" min={40} max={200} value={size} onChange={(e) => setSize(Number(e.target.value))} /></label>
            <label>Position <select className={inp} value={pos} onChange={(e) => setPos(e.target.value)}><option value="top">Top</option><option value="center">Center</option><option value="bottom">Bottom</option></select></label>
            <label>Text color <input type="color" value={color} onChange={(e) => setColor(e.target.value)} /></label>
            <label>Outline <input type="color" value={stroke} onChange={(e) => setStroke(e.target.value)} /></label>
            <label><input type="checkbox" checked={shadow} onChange={(e) => setShadow(e.target.checked)} /> Shadow</label>
            <label><input type="checkbox" checked={upper} onChange={(e) => setUpper(e.target.checked)} /> UPPERCASE</label>
          </div></details>
        <div className="text-xs text-slate-400">Current poster (shown when the video is not playing):
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${API}/api/clips/${clipId}/thumbnail?v=${ver}`} alt="poster" className="mt-1 w-40 rounded border border-slate-700" /></div>
      </div>
    </div>
  );
}