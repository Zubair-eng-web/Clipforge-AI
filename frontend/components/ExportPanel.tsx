"use client";
import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { API, jreq, waitJob } from "@/lib/p14";

const PRESETS: [string, string][] = [
  ["clip", "Save as Clip"], ["edited", "Save as Edited Video"], ["reel", "Save as Reel (9:16)"],
  ["short", "Save as Short (9:16)"], ["landscape", "Save as Landscape (16:9)"],
  ["square", "Save as Square (1:1)"], ["split", "Save as Split-Screen Video (keeps shape)"],
];

export default function ExportPanel({ clipId, videoId, start, end, defaultPreset = "clip", onDone }: {
  clipId?: number; videoId?: number; start?: number; end?: number; defaultPreset?: string;
  onDone?: (r: { clipId: number | null; fileId: number | null }) => void;
}) {
  const [preset, setPreset] = useState(defaultPreset);
  const [resolution, setResolution] = useState("source");
  const [fps, setFps] = useState(0);
  const [format, setFormat] = useState("mp4");
  const [quality, setQuality] = useState("medium");
  const [fit, setFit] = useState("blur");
  const [title, setTitle] = useState("");
  const [keepPoster, setKeepPoster] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [msg, setMsg] = useState("");
  const [out, setOut] = useState<{ clipId: number | null; fileId: number | null } | null>(null);

  async function run() {
    setBusy(true); setMsg(""); setOut(null); setProgress(0);
    try {
      const body: any = { preset, resolution, fps, format, quality, fit, title, keep_poster: keepPoster };
      if (clipId) body.clip_id = clipId; else body.video_id = videoId;
      if (start !== undefined) body.start = start;
      if (end !== undefined && end > 0) body.end = end;
      const d = await jreq("/api/export/start", "POST", body);
      await waitJob(d.job_id, setProgress);
      let r = { clipId: d.clip_id as number | null, fileId: null as number | null };
      if (!d.clip_id) {
        const f = await jreq("/api/export/files?limit=1");
        r.fileId = f.items?.[0]?.id ?? null;
      }
      setOut(r); setMsg("Export finished.");
      onDone?.(r);
    } catch (e: any) { setMsg(e.message || "Export failed"); }
    setBusy(false);
  }

  const sel = "rounded bg-slate-800 border border-slate-700 p-1.5 text-sm";
  return (
    <div className="space-y-3 text-sm text-slate-200">
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1"><span className="block text-xs text-slate-400">Save as</span>
          <select className={sel} value={preset} onChange={(e) => setPreset(e.target.value)}>
            {PRESETS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select></label>
        <label className="space-y-1"><span className="block text-xs text-slate-400">Format</span>
          <select className={sel} value={format} onChange={(e) => setFormat(e.target.value)}>
            <option value="mp4">MP4 (library clip)</option><option value="mov">MOV (file)</option><option value="webm">WebM (file, slow)</option>
          </select></label>
        <label className="space-y-1"><span className="block text-xs text-slate-400">Quality</span>
          <select className={sel} value={quality} onChange={(e) => setQuality(e.target.value)}>
            <option value="low">Low (small)</option><option value="medium">Medium</option><option value="high">High</option><option value="max">Max</option>
          </select></label>
        <button onClick={run} disabled={busy || (!clipId && !videoId)}
          className="inline-flex items-center gap-2 rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-50 px-4 py-2 font-medium">
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} Export
        </button>
      </div>
      <details className="rounded border border-slate-700 p-2">
        <summary className="cursor-pointer text-slate-300">Advanced settings</summary>
        <div className="mt-2 flex flex-wrap items-end gap-3">
          <label className="space-y-1"><span className="block text-xs text-slate-400">Resolution (short side)</span>
            <select className={sel} value={resolution} onChange={(e) => setResolution(e.target.value)}>
              {["480", "720", "1080", "1440", "source"].map((r) => <option key={r} value={r}>{r === "source" ? "Same as source" : r + "p"}</option>)}
            </select></label>
          <label className="space-y-1"><span className="block text-xs text-slate-400">FPS</span>
            <select className={sel} value={fps} onChange={(e) => setFps(Number(e.target.value))}>
              {[0, 24, 25, 30, 50, 60].map((f) => <option key={f} value={f}>{f === 0 ? "Keep source" : f}</option>)}
            </select></label>
          <label className="space-y-1"><span className="block text-xs text-slate-400">When shape changes</span>
            <select className={sel} value={fit} onChange={(e) => setFit(e.target.value)}>
              <option value="blur">Blurred background</option><option value="fill">Fill (crop)</option><option value="fit">Fit (black bars)</option>
            </select></label>
          <label className="space-y-1"><span className="block text-xs text-slate-400">Title (optional)</span>
            <input className={sel + " w-56"} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
          <label className="flex items-center gap-1 pb-2"><input type="checkbox" checked={keepPoster} onChange={(e) => setKeepPoster(e.target.checked)} /> Keep selected thumbnail</label>
        </div>
        <p className="mt-2 text-xs text-slate-500">Captions: add them in the Captions tab first, then export that clip (Save with Captions).</p>
      </details>
      {busy && <div className="h-2 w-full rounded bg-slate-800"><div className="h-2 rounded bg-violet-500" style={{ width: `${progress}%` }} /></div>}
      {msg && <p className="text-slate-300">{msg}</p>}
      {out?.clipId && (
        <a className="inline-flex items-center gap-1 text-violet-300 hover:text-white" href={`${API}/api/clips/${out.clipId}/download`}>
          <Download className="w-4 h-4" /> Download clip #{out.clipId} (also in Generated Clips)
        </a>
      )}
      {out?.fileId && (
        <a className="inline-flex items-center gap-1 text-violet-300 hover:text-white" href={`${API}/api/export/files/${out.fileId}/download`}>
          <Download className="w-4 h-4" /> Download export file
        </a>
      )}
    </div>
  );
}