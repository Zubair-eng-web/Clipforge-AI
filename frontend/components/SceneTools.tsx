"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Play, Scissors, Trash2, ArrowUp, ArrowDown } from "lucide-react";
import { API, fmt, jreq, waitJob } from "@/lib/p14";
import SceneTimeline from "@/components/SceneTimeline";

type Sc = { key: string; start: number; end: number; label: string; conf?: number };
type JobRow = { id: number; label: string; progress: number; status: string; clipId: number | null };
const PRESETS: [string, string][] = [["clip", "Clip"], ["edited", "Edited video"], ["reel", "Reel (9:16)"], ["short", "Short (9:16)"], ["landscape", "Landscape (16:9)"], ["square", "Square (1:1)"]];
const TRANS = ["none", "fade", "fadeblack", "dissolve", "wipeleft", "slideleft", "circleopen"];
const color = (i: number) => `hsl(${(i * 47) % 360} 65% 45%)`;
const num = "w-20 rounded bg-slate-800 border border-slate-700 p-1 text-xs";
const btn = "inline-flex items-center gap-1 rounded bg-slate-700 hover:bg-slate-600 disabled:opacity-40 px-2 py-1 text-xs";

export default function SceneTools({ videoId }: { videoId: number | null }) {
  const [tl, setTl] = useState<any>(null);
  const [mode, setMode] = useState<"ai" | "cuts">("ai");
  const [sc, setSc] = useState<Sc[]>([]);
  const [sel, setSel] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [preset, setPreset] = useState("clip");
  const [res, setRes] = useState("source");
  const [quality, setQuality] = useState("medium");
  const [trans, setTrans] = useState("none");
  const [head, setHead] = useState(0);
  const [playErr, setPlayErr] = useState("");
  const vref = useRef<HTMLVideoElement>(null);
  const endAt = useRef<number | null>(null);

  useEffect(() => {
    setTl(null); setSc([]); setSel([]); setMsg("");
    if (!videoId) return;
    jreq(`/api/scene-tools/videos/${videoId}/timeline`)
      .then((d) => { setTl(d); setMode(d.ai.length ? "ai" : "cuts"); })
      .catch((e) => setMsg(e.message));
  }, [videoId]);

  useEffect(() => {
    if (!tl) return;
    const list: Sc[] = mode === "ai"
      ? tl.ai.map((s: any) => ({ key: `a${s.id}`, start: s.start_sec, end: s.end_sec, label: `${s.category} ${Math.round(s.confidence || 0)}%`, conf: s.confidence }))
      : tl.cuts.map((c: any) => ({ key: `c${c.idx}`, start: c.start_sec, end: c.end_sec, label: `Cut ${c.idx}` }));
    setSc(list); setSel([]);
  }, [tl, mode]);

  const dur = tl?.video?.duration_sec || 0;
  const byKey = useMemo(() => new Map(sc.map((s) => [s.key, s])), [sc]);
  const selected = useMemo(() => new Set(sel), [sel]);
  const ranges = () => sel.map((k) => byKey.get(k)).filter(Boolean).map((s) => ({ start: s!.start, end: s!.end }));

  const toggle = (k: string) => setSel((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));
  const upd = (k: string, p: Partial<Sc>) => setSc((l) => l.map((s) => (s.key === k ? { ...s, ...p } : s)));
  const move = (k: string, d: number) => setSel((s) => {
    const i = s.indexOf(k), j = i + d;
    if (i < 0 || j < 0 || j >= s.length) return s;
    const n = [...s]; [n[i], n[j]] = [n[j], n[i]]; return n;
  });
  const remove = (k: string) => { setSc((l) => l.filter((s) => s.key !== k)); setSel((s) => s.filter((x) => x !== k)); };

  function play(s: Sc) {
    const v = vref.current; if (!v) return;
    setPlayErr(""); endAt.current = s.end; v.currentTime = s.start; v.play().catch(() => setPlayErr("This format cannot play in the browser. Build a preview in Video Library first."));
  }
  function splitHere(s: Sc) {
    const t = vref.current?.currentTime ?? 0;
    if (t <= s.start + 0.3 || t >= s.end - 0.3) { setMsg("Move the player inside this scene (at least 0.3s from the edges), then press Split."); return; }
    setSc((l) => l.flatMap((x) => x.key === s.key ? [{ ...x, key: s.key + ".1", end: t, label: s.label + " A" }, { ...x, key: s.key + ".2", start: t, label: s.label + " B" }] : [x]));
    setSel((l) => l.filter((x) => x !== s.key)); setMsg("");
  }

  function track(id: number, label: string, clipId: number | null) {
    setJobs((j) => [{ id, label, progress: 0, status: "working", clipId }, ...j]);
    waitJob(id, (p) => setJobs((j) => j.map((x) => (x.id === id ? { ...x, progress: p } : x))))
      .then(() => setJobs((j) => j.map((x) => (x.id === id ? { ...x, progress: 100, status: "done" } : x))))
      .catch((e) => setJobs((j) => j.map((x) => (x.id === id ? { ...x, status: "error: " + e.message } : x))));
  }
  async function save(rs: { start: number; end: number }[], p: string, label: string, full = false) {
    setBusy(true); setMsg("");
    try {
      const body: any = { video_id: videoId, preset: p, resolution: res, quality, format: "mp4", fit: "blur" };
      if (full) body.full_video = true; else body.ranges = rs;
      const d = await jreq("/api/scene-tools/save", "POST", body);
      d.items.forEach((it: any, i: number) => track(it.job_id, `${label} ${d.items.length > 1 ? i + 1 : ""}`.trim(), it.clip_id));
    } catch (e: any) { setMsg(e.message); }
    setBusy(false);
  }
  async function merge() {
    setBusy(true); setMsg("");
    try {
      const d = await jreq("/api/scene-tools/merge", "POST", { video_id: videoId, ranges: ranges(), transition: trans, transition_sec: 0.5 });
      track(d.job_id, `Merged ${sel.length} scenes`, d.clip_id);
    } catch (e: any) { setMsg(e.message); }
    setBusy(false);
  }

  if (!videoId) return null;
  return (
    <div className="mt-6 space-y-4 rounded-xl border border-slate-700 bg-slate-900/50 p-4 text-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Scene Editor</h2>
        <div className="flex items-center gap-2 text-xs">
          <button className={btn + (mode === "ai" ? " !bg-violet-600" : "")} onClick={() => setMode("ai")}>AI scenes ({tl?.ai?.length ?? 0})</button>
          <button className={btn + (mode === "cuts" ? " !bg-violet-600" : "")} onClick={() => setMode("cuts")}>Raw cuts ({tl?.cuts?.length ?? 0})</button>
        </div>
      </div>
      {!tl && !msg && <p className="text-sm text-slate-400"><Loader2 className="inline w-4 h-4 animate-spin" /> Loading scenes...</p>}
      {tl && sc.length === 0 && <p className="text-sm text-slate-400">No scenes in this list yet. Run Scene Detection or AI analysis for this video first.</p>}
      {msg && <p className="text-sm text-amber-300">{msg}</p>}

      <video ref={vref} controls preload="metadata" className="max-h-72 w-full rounded-lg bg-black" src={`${API}/api/videos/${videoId}/stream`}
        onTimeUpdate={(e) => { const t = e.currentTarget.currentTime; setHead(t); if (endAt.current !== null && t >= endAt.current) { e.currentTarget.pause(); endAt.current = null; } }}
        onError={() => setPlayErr("This file cannot play in the browser (build a preview in Video Library).")} />
      {playErr && <p className="text-xs text-amber-300">{playErr}</p>}

      <SceneTimeline duration={dur} items={sc.map((s, i) => ({ key: s.key, start: s.start, end: s.end, label: s.label, color: color(i) }))}
        selected={selected} onToggle={toggle} onTrim={(k, s, e) => upd(k, { start: s, end: e })} playhead={head} onSeek={(t) => { if (vref.current) vref.current.currentTime = t; }} />

      <div className="max-h-80 space-y-1 overflow-y-auto pr-1">
        {sc.map((s, i) => (
          <div key={s.key} className={`flex flex-wrap items-center gap-2 rounded border p-2 text-xs ${selected.has(s.key) ? "border-violet-500 bg-violet-500/10" : "border-slate-700"}`}>
            <input type="checkbox" checked={selected.has(s.key)} onChange={() => toggle(s.key)} />
            <span className="inline-block h-3 w-3 rounded" style={{ background: color(i) }} />
            <span className="w-32 truncate" title={s.label}>{s.label}</span>
            <label>start <input className={num} type="number" step="0.1" min={0} value={Number(s.start.toFixed(2))} onChange={(e) => upd(s.key, { start: Math.max(0, Number(e.target.value)) })} /></label>
            <label>end <input className={num} type="number" step="0.1" min={0} value={Number(s.end.toFixed(2))} onChange={(e) => upd(s.key, { end: Math.min(dur || 1e9, Number(e.target.value)) })} /></label>
            <span className="text-slate-500">{fmt(s.end - s.start)}</span>
            <div className="ml-auto flex flex-wrap gap-1">
              <button className={btn} onClick={() => play(s)}><Play className="w-3 h-3" /> Preview</button>
              <button className={btn} onClick={() => splitHere(s)}><Scissors className="w-3 h-3" /> Split</button>
              <button className={btn} disabled={busy || s.end - s.start < 0.3} onClick={() => save([{ start: s.start, end: s.end }], "clip", `Scene ${i + 1} clip`)}>Save clip</button>
              <button className={btn} disabled={busy || s.end - s.start < 0.3} onClick={() => save([{ start: s.start, end: s.end }], "reel", `Scene ${i + 1} reel`)}>Save reel</button>
              <button className={btn + " !text-red-300"} onClick={() => remove(s.key)}><Trash2 className="w-3 h-3" /></button>
            </div>
          </div>
        ))}
      </div>

      {sel.length > 0 && (
        <div className="rounded border border-slate-700 p-3 text-xs space-y-2">
          <div className="font-medium text-slate-300">Selected scenes, in output order ({sel.length})</div>
          {sel.map((k, i) => (
            <div key={k} className="flex items-center gap-2">
              <span className="w-5 text-slate-500">{i + 1}.</span>
              <span className="w-40 truncate">{byKey.get(k)?.label}</span>
              <span className="text-slate-500">{fmt(byKey.get(k)?.start)}-{fmt(byKey.get(k)?.end)}</span>
              <button className={btn} disabled={i === 0} onClick={() => move(k, -1)}><ArrowUp className="w-3 h-3" /></button>
              <button className={btn} disabled={i === sel.length - 1} onClick={() => move(k, 1)}><ArrowDown className="w-3 h-3" /></button>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3 text-xs">
        <label className="space-y-1"><span className="block text-slate-400">Save as</span>
          <select className="rounded bg-slate-800 border border-slate-700 p-1.5" value={preset} onChange={(e) => setPreset(e.target.value)}>
            {PRESETS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="space-y-1"><span className="block text-slate-400">Transition (merge)</span>
          <select className="rounded bg-slate-800 border border-slate-700 p-1.5" value={trans} onChange={(e) => setTrans(e.target.value)}>
            {TRANS.map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
        <button disabled={busy || sel.length < 2} onClick={merge} className="rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-40 px-3 py-2 font-medium">Merge selected ({sel.length})</button>
        <button disabled={busy || sel.length < 1} onClick={() => save(ranges(), preset, "Scene")} className="rounded bg-slate-700 hover:bg-slate-600 disabled:opacity-40 px-3 py-2">Save selected scenes</button>
        <button disabled={busy} onClick={() => save([], preset, "Full video", true)} className="rounded bg-slate-700 hover:bg-slate-600 disabled:opacity-40 px-3 py-2">Save complete video</button>
      </div>
      <details className="text-xs"><summary className="cursor-pointer text-slate-400">Advanced export settings</summary>
        <div className="mt-2 flex gap-3">
          <label>Resolution <select className="rounded bg-slate-800 border border-slate-700 p-1" value={res} onChange={(e) => setRes(e.target.value)}>
            {["480", "720", "1080", "source"].map((r) => <option key={r} value={r}>{r}</option>)}</select></label>
          <label>Quality <select className="rounded bg-slate-800 border border-slate-700 p-1" value={quality} onChange={(e) => setQuality(e.target.value)}>
            {["low", "medium", "high", "max"].map((r) => <option key={r} value={r}>{r}</option>)}</select></label>
        </div></details>

      {jobs.length > 0 && (
        <div className="space-y-1 text-xs">
          {jobs.slice(0, 8).map((j) => (
            <div key={j.id} className="flex items-center gap-2">
              <span className="w-44 truncate">{j.label}</span>
              <div className="h-1.5 w-32 rounded bg-slate-800"><div className="h-1.5 rounded bg-violet-500" style={{ width: `${j.progress}%` }} /></div>
              <span className={j.status.startsWith("error") ? "text-red-400" : "text-slate-400"}>{j.status}</span>
              {j.status === "done" && j.clipId && <a className="text-violet-300 hover:text-white" href={`${API}/api/clips/${j.clipId}/download`}>download</a>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}