"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2, Play } from "lucide-react";
import { API, jreq, rows, vname, waitJob } from "@/lib/p14";
import PosterPlayer from "@/components/PosterPlayer";

type Part = { type: "clip" | "video"; id: number | ""; start: string; end: string };
const srcUrl = (p: Part) => (p.id === "" ? "" : `${API}/api/${p.type === "clip" ? "clips" : "videos"}/${p.id}/stream`);
const bodyOf = (p: Part) => ({ [p.type === "clip" ? "clip_id" : "video_id"]: Number(p.id), start: Number(p.start || 0), ...(p.end ? { end: Number(p.end) } : {}) });
const sel = "rounded bg-slate-800 border border-slate-700 p-1.5 text-sm";

function Picker({ label, part, set, clips, videos }: { label: string; part: Part; set: (p: Part) => void; clips: any[]; videos: any[] }) {
  const list = part.type === "clip" ? clips : videos;
  return (
    <div className="space-y-2 rounded-lg border border-slate-700 p-3">
      <div className="font-medium">{label}</div>
      <div className="flex flex-wrap gap-2">
        <select className={sel} value={part.type} onChange={(e) => set({ ...part, type: e.target.value as any, id: "" })}>
          <option value="clip">Generated clip</option><option value="video">Original video range</option></select>
        <select className={sel + " max-w-[220px]"} value={part.id} onChange={(e) => set({ ...part, id: e.target.value ? Number(e.target.value) : "" })}>
          <option value="">Choose...</option>
          {list.map((x) => <option key={x.id} value={x.id}>#{x.id} {(x.title ?? vname(x)).slice(0, 40)}</option>)}</select>
      </div>
      <div className="flex gap-2 text-xs">
        <label>Start s <input className={sel + " w-20"} type="number" min={0} step="0.1" value={part.start} onChange={(e) => set({ ...part, start: e.target.value })} /></label>
        <label>End s <input className={sel + " w-20"} type="number" min={0} step="0.1" placeholder="end" value={part.end} onChange={(e) => set({ ...part, end: e.target.value })} /></label>
      </div>
    </div>
  );
}

export default function SplitScreenPage() {
  const [clips, setClips] = useState<any[]>([]);
  const [videos, setVideos] = useState<any[]>([]);
  const [a, setA] = useState<Part>({ type: "clip", id: "", start: "0", end: "" });
  const [b, setB] = useState<Part>({ type: "clip", id: "", start: "0", end: "" });
  const [layout, setLayout] = useState("vertical");
  const [split, setSplit] = useState(0.5);
  const [ratio, setRatio] = useState("16:9");
  const [fit, setFit] = useState("fill");
  const [audio, setAudio] = useState("a");
  const [resolution, setResolution] = useState("720");
  const [quality, setQuality] = useState("medium");
  const [fps, setFps] = useState(30);
  const [va, setVa] = useState(1);
  const [vb, setVb] = useState(1);
  const [busy, setBusy] = useState("");
  const [prog, setProg] = useState(0);
  const [msg, setMsg] = useState("");
  const [pv, setPv] = useState("");
  const [done, setDone] = useState<number | null>(null);
  const ra = useRef<HTMLVideoElement>(null);
  const rb = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    jreq("/api/clips?limit=1000").then((d) => setClips(rows(d).filter((c: any) => c.status === "ready"))).catch(() => setMsg("Backend not reachable."));
    jreq("/api/videos").then((d) => setVideos(rows(d).filter((v: any) => v.width !== null))).catch(() => {});
    const q = new URLSearchParams(window.location.search);
    const c = Number(q.get("clip")), v = Number(q.get("video"));
    if (c) setA((p) => ({ ...p, type: "clip", id: c })); else if (v) setA((p) => ({ ...p, type: "video", id: v }));
  }, []);

  function playBoth() {
    const x = ra.current, y = rb.current; if (!x || !y) return;
    x.currentTime = Number(a.start || 0); y.currentTime = Number(b.start || 0);
    x.play().catch(() => {}); y.play().catch(() => {});
  }
  function guard() {
    const x = ra.current, y = rb.current; if (!x || !y) return;
    const ea = a.end ? Number(a.end) : Infinity, eb = b.end ? Number(b.end) : Infinity;
    if (x.currentTime >= ea || y.currentTime >= eb || x.ended || y.ended) { x.pause(); y.pause(); }
  }
  const ready = a.id !== "" && b.id !== "";
  const payload = () => ({ a: bodyOf(a), b: bodyOf(b), layout, split, ratio, resolution, fit, audio, volume_a: va, volume_b: vb, fps, quality });

  async function renderPreview() {
    setBusy("preview"); setMsg(""); setPv(""); setProg(0);
    try {
      const d = await jreq("/api/splitscreen/preview", "POST", payload());
      await waitJob(d.job_id, setProg);
      setPv(`${API}/api/splitscreen/preview/${d.job_id}?r=${Date.now()}`);
    } catch (e: any) { setMsg(e.message); }
    setBusy("");
  }
  async function exportIt() {
    setBusy("export"); setMsg(""); setDone(null); setProg(0);
    try {
      const d = await jreq("/api/splitscreen/create", "POST", payload());
      await waitJob(d.job_id, setProg);
      setDone(d.clip_id); setMsg("Split-screen video saved as a NEW clip.");
    } catch (e: any) { setMsg(e.message); }
    setBusy("");
  }

  const vertical = layout === "vertical";
  const asp = ratio === "16:9" ? "16/9" : ratio === "9:16" ? "9/16" : "1/1";
  const wmax = ratio === "9:16" ? "260px" : ratio === "1:1" ? "380px" : "100%";
  return (
    <div className="p-6 max-w-6xl space-y-5 text-slate-200">
      <div>
        <h1 className="text-2xl font-bold">Split-Screen Studio</h1>
        <p className="text-sm text-slate-400">Play two scenes together. Output length equals the shorter part. Originals are never changed.</p>
      </div>
      {msg && <p className="text-sm text-amber-200">{msg}</p>}
      <div className="grid gap-3 md:grid-cols-2">
        <Picker label={vertical ? "Left side (A)" : "Top (A)"} part={a} set={setA} clips={clips} videos={videos} />
        <Picker label={vertical ? "Right side (B)" : "Bottom (B)"} part={b} set={setB} clips={clips} videos={videos} />
      </div>
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label className="space-y-1"><span className="block text-xs text-slate-400">Layout</span>
          <select className={sel} value={layout} onChange={(e) => setLayout(e.target.value)}><option value="vertical">Left | Right</option><option value="horizontal">Top / Bottom</option></select></label>
        <label className="space-y-1"><span className="block text-xs text-slate-400">Output shape</span>
          <select className={sel} value={ratio} onChange={(e) => setRatio(e.target.value)}><option value="16:9">Landscape 16:9</option><option value="9:16">Reel / Short 9:16</option><option value="1:1">Square 1:1</option></select></label>
        <label className="space-y-1"><span className="block text-xs text-slate-400">Split position: {Math.round(split * 100)}% / {100 - Math.round(split * 100)}%</span>
          <input type="range" min={0.2} max={0.8} step={0.05} value={split} onChange={(e) => setSplit(Number(e.target.value))} /></label>
        <label className="space-y-1"><span className="block text-xs text-slate-400">Audio</span>
          <select className={sel} value={audio} onChange={(e) => setAudio(e.target.value)}><option value="a">Only A</option><option value="b">Only B</option><option value="mix">Mix A + B</option><option value="none">No audio</option></select></label>
        <label className="space-y-1"><span className="block text-xs text-slate-400">Picture</span>
          <select className={sel} value={fit} onChange={(e) => setFit(e.target.value)}><option value="fill">Fill (crop)</option><option value="fit">Fit (black bars)</option></select></label>
      </div>
      <details className="rounded border border-slate-700 p-2 text-sm"><summary className="cursor-pointer text-slate-300">Advanced settings</summary>
        <div className="mt-2 flex flex-wrap gap-3">
          <label>Resolution <select className={sel} value={resolution} onChange={(e) => setResolution(e.target.value)}><option value="480">480p</option><option value="720">720p</option><option value="1080">1080p</option></select></label>
          <label>FPS <select className={sel} value={fps} onChange={(e) => setFps(Number(e.target.value))}>{[24, 25, 30, 50, 60].map((f) => <option key={f}>{f}</option>)}</select></label>
          <label>Quality <select className={sel} value={quality} onChange={(e) => setQuality(e.target.value)}>{["low", "medium", "high", "max"].map((f) => <option key={f}>{f}</option>)}</select></label>
          <label>Volume A <input type="range" min={0} max={1.5} step={0.1} value={va} onChange={(e) => setVa(Number(e.target.value))} /></label>
          <label>Volume B <input type="range" min={0} max={1.5} step={0.1} value={vb} onChange={(e) => setVb(Number(e.target.value))} /></label>
        </div></details>

      <div>
        <div className="mb-2 flex items-center gap-3">
          <h2 className="font-semibold">Live layout preview</h2>
          <button disabled={!ready} onClick={playBoth} className="inline-flex items-center gap-1 rounded bg-slate-700 hover:bg-slate-600 disabled:opacity-40 px-3 py-1 text-sm"><Play className="w-4 h-4" /> Play both</button>
          <span className="text-xs text-slate-500">Quick browser preview. Use Render preview for the exact result.</span>
        </div>
        <div className="mx-auto flex overflow-hidden rounded-lg border border-slate-700 bg-black" style={{ aspectRatio: asp, width: "100%", maxWidth: wmax, flexDirection: vertical ? "row" : "column" }}>
          <div style={{ flexBasis: `${split * 100}%`, minWidth: 0, minHeight: 0 }} className="relative">
            {a.id !== "" && <video ref={ra} src={srcUrl(a)} muted={audio === "b" || audio === "none"} onTimeUpdate={guard} className="absolute inset-0 h-full w-full" style={{ objectFit: fit === "fill" ? "cover" : "contain" }} />}
          </div>
          <div style={{ flexBasis: `${(1 - split) * 100}%`, minWidth: 0, minHeight: 0 }} className="relative">
            {b.id !== "" && <video ref={rb} src={srcUrl(b)} muted={audio === "a" || audio === "none"} className="absolute inset-0 h-full w-full" style={{ objectFit: fit === "fill" ? "cover" : "contain" }} />}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button disabled={!ready || !!busy} onClick={renderPreview} className="rounded bg-slate-700 hover:bg-slate-600 disabled:opacity-40 px-4 py-2">Render preview (8 s)</button>
        <button disabled={!ready || !!busy} onClick={exportIt} className="rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-40 px-4 py-2 font-medium">Export split-screen</button>
        {busy && <span className="flex items-center gap-2 text-sm text-slate-400"><Loader2 className="w-4 h-4 animate-spin" /> {busy} {Math.round(prog)}%</span>}
      </div>
      {pv && <div><p className="mb-1 text-xs text-slate-400">Rendered preview (not saved)</p><video key={pv} controls autoPlay src={pv} className="max-h-80 rounded-lg bg-black" /></div>}
      {done && <div className="space-y-2"><PosterPlayer clipId={done} className="max-h-96 rounded-lg bg-black" /><a className="text-violet-300 text-sm" href={`${API}/api/clips/${done}/download`}>Download clip #{done}</a> <a className="text-slate-300 text-sm ml-3" href={`/video-studio/workspace?type=clip&id=${done}&tab=export`}>Open in Video Studio</a></div>}
    </div>
  );
}