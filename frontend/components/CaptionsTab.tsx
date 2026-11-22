"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { API, jreq, waitJob } from "@/lib/p14";
import PosterPlayer from "@/components/PosterPlayer";

type Line = { start: number; end: number; text: string };
const LANGS: [string, string][] = [["", "Auto detect"], ["en", "English"], ["ur", "Urdu"], ["hi", "Hindi"], ["ar", "Arabic"], ["es", "Spanish"], ["fr", "French"], ["de", "German"], ["tr", "Turkish"], ["pt", "Portuguese"], ["ru", "Russian"]];
const FALLBACK = ["gaming", "viral_reels", "cinematic", "bold_highlight", "minimal", "word_by_word", "karaoke"];
const FONTS_FALLBACK = ["Arial", "Impact", "Segoe UI", "Verdana", "Georgia", "Courier New", "Comic Sans MS", "Trebuchet MS", "Tahoma"];
const DEF: Record<string, any> = { font: "Arial", font_size: 0, scale: 1, primary: "#FFFFFF", outline_color: "#000000", outline: 3, shadow: 1, bold: true, italic: false, uppercase: false, position: "bottom", mode: "line", animation: "none", words_per_line: 6 };

export default function CaptionsTab({ clipId, onNewClip }: { clipId: number; onNewClip?: (id: number) => void }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [lang, setLang] = useState("");
  const [presets, setPresets] = useState<{ id: string; name: string }[]>([]);
  const [fonts, setFonts] = useState<string[]>(FONTS_FALLBACK);
  const [preset, setPreset] = useState("gaming");
  const [ov, setOv] = useState<Record<string, any>>({});
  const [busy, setBusy] = useState("");
  const [prog, setProg] = useState(0);
  const [msg, setMsg] = useState("");
  const [t, setT] = useState(0);
  const [done, setDone] = useState<number | null>(null);
  const [img, setImg] = useState("");
  const vref = useRef<HTMLVideoElement>(null);

  const val = (k: string) => (k in ov ? ov[k] : DEF[k]);
  const setK = (k: string, v: any) => setOv((o) => ({ ...o, [k]: v }));

  async function load() {
    try {
      const d = await jreq(`/api/clips/${clipId}/captions`);
      const l = d?.lines ?? d?.items ?? (Array.isArray(d) ? d : []);
      setLines(l.map((x: any) => ({ start: Number(x.start), end: Number(x.end), text: String(x.text ?? "") })));
    } catch { setLines([]); }
  }
  useEffect(() => {
    setDone(null); setMsg(""); setOv({}); setImg(""); load();
    jreq(`/api/clips/${clipId}/captions/presets`).then((d) => {
      if (Array.isArray(d?.fonts) && d.fonts.length) setFonts(d.fonts);
      let arr: any[] = Array.isArray(d) ? d : d?.presets ?? Object.entries(d ?? {}).map(([k, v]: any) => ({ id: k, ...(typeof v === "object" ? v : {}) }));
      const list = arr.map((p) => (typeof p === "string" ? { id: p, name: p } : { id: String(p.id ?? p.key ?? p.name), name: String(p.name ?? p.label ?? p.id ?? p.key) }));
      setPresets(list.length ? list : FALLBACK.map((x) => ({ id: x, name: x })));
    }).catch(() => setPresets(FALLBACK.map((x) => ({ id: x, name: x }))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clipId]);

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label); setMsg(""); setProg(0);
    try { await fn(); } catch (e: any) { setMsg(e.message || "Failed"); }
    setBusy("");
  }
  const generate = () => run("generate", async () => {
    const d = await jreq(`/api/clips/${clipId}/captions/generate`, "POST", lang ? { language: lang } : {});
    if (d?.job_id) await waitJob(d.job_id, setProg);
    await load(); setMsg("Captions generated from the real speech in this clip.");
  });
  const saveLines = () => run("save", async () => {
    await jreq(`/api/clips/${clipId}/captions`, "PUT", { lines });
    setMsg("Caption text saved.");
  });
  const burn = () => run("burn", async () => {
    await jreq(`/api/clips/${clipId}/captions`, "PUT", { lines }).catch(() => null);
    const d = await jreq(`/api/clips/${clipId}/captions/studio-burn`, "POST", { preset, config: ov });
    if (d?.job_id) await waitJob(d.job_id, setProg);
    const id = d?.clip_id ?? d?.clip?.id ?? null;
    setDone(id); if (id) onNewClip?.(id);
    setMsg("Captions burned into a NEW clip. The original clip is unchanged.");
  });
  const previewFrame = () => run("preview", async () => {
    await jreq(`/api/clips/${clipId}/captions`, "PUT", { lines }).catch(() => null);
    const tt = vref.current?.currentTime ?? t;
    const r = await fetch(`${API}/api/clips/${clipId}/captions/studio-preview`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ preset, config: ov, t: tt }),
    });
    if (!r.ok) { let m = "Preview failed"; try { m = (await r.json()).detail || m; } catch {} throw new Error(m); }
    const b = await r.blob();
    setImg((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(b); });
  });

  const cur = lines.find((l) => t >= l.start && t <= l.end);
  const sel = "rounded bg-slate-800 border border-slate-700 p-1.5 text-sm";
  const lab = "space-y-1 text-xs text-slate-400";
  const Opt = ({ k, items }: { k: string; items: string[] }) => (
    <select className={sel} value={val(k)} onChange={(e) => setK(k, e.target.value)}>{items.map((x) => <option key={x} value={x}>{x}</option>)}</select>
  );
  const Num = ({ k, min, max, step }: { k: string; min: number; max: number; step: number }) => (
    <input className={sel + " w-24"} type="number" min={min} max={max} step={step} value={val(k)} onChange={(e) => setK(k, Number(e.target.value))} />
  );
  const Chk = ({ k, text }: { k: string; text: string }) => (
    <label className="flex items-center gap-1 text-xs text-slate-300"><input type="checkbox" checked={!!val(k)} onChange={(e) => setK(k, e.target.checked)} /> {text}</label>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-2 text-sm text-slate-200">
      <div className="space-y-3">
        <div className="relative">
          <video ref={vref} key={clipId} controls preload="metadata" poster={`${API}/api/clips/${clipId}/thumbnail`} src={`${API}/api/clips/${clipId}/stream`}
            className="w-full max-h-[420px] rounded-xl bg-black" onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} />
          {cur && cur.text && !img && (
            <div className="pointer-events-none absolute inset-x-0 bottom-14 flex justify-center px-4">
              <span className="rounded bg-black/60 px-2 py-1 text-center text-lg font-bold text-white" style={{ textShadow: "0 0 4px #000, 0 0 4px #000" }}>{cur.text}</span>
            </div>
          )}
        </div>
        <button disabled={!!busy || !lines.length} onClick={previewFrame} className="rounded bg-slate-700 hover:bg-slate-600 disabled:opacity-50 px-3 py-2 text-xs">Preview frame with this style (at current video time)</button>
        {img && (
          <div className="space-y-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={img} alt="caption preview" className="w-full max-h-[420px] rounded-xl object-contain bg-black" />
            <button className="text-xs text-slate-400 hover:text-white" onClick={() => setImg("")}>Hide preview</button>
          </div>
        )}
        <p className="text-xs text-slate-500">The preview frame is rendered by the same engine as the final burn, so what you see is what you get.</p>
        {done && <div className="space-y-2"><p className="text-green-300">Result clip #{done}</p><PosterPlayer clipId={done} /><a className="text-violet-300" href={`${API}/api/clips/${done}/download`}>Download</a></div>}
      </div>
      <div className="space-y-3">
        <div className="flex flex-wrap items-end gap-2">
          <label className={lab}><span className="block">Language</span>
            <select className={sel} value={lang} onChange={(e) => setLang(e.target.value)}>{LANGS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <button disabled={!!busy} onClick={generate} className="rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-50 px-3 py-2 font-medium">{lines.length ? "Regenerate" : "Generate"}</button>
          <button disabled={!!busy || !lines.length} onClick={saveLines} className="rounded bg-slate-700 hover:bg-slate-600 disabled:opacity-50 px-3 py-2">Save text edits</button>
        </div>
        {busy && <div className="flex items-center gap-2 text-xs text-slate-400"><Loader2 className="w-4 h-4 animate-spin" /> {busy} {prog ? `${Math.round(prog)}%` : ""}</div>}
        {msg && <p className="text-amber-200">{msg}</p>}
        <div className="max-h-52 space-y-1 overflow-y-auto pr-1">
          {lines.length === 0 && <p className="text-slate-500">No captions yet. Generate needs real speech in the clip.</p>}
          {lines.map((l, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-24 shrink-0 text-xs text-slate-500">{l.start.toFixed(1)}-{l.end.toFixed(1)}s</span>
              <input className={sel + " flex-1"} value={l.text} onChange={(e) => setLines((a) => a.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
            </div>
          ))}
        </div>

        <div className="space-y-2 border-t border-slate-700 pt-3">
          <div className="flex flex-wrap items-end gap-2">
            <label className={lab}><span className="block">Caption style (preset)</span>
              <select className={sel} value={preset} onChange={(e) => { setPreset(e.target.value); setOv({}); }}>{presets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <button className="rounded bg-slate-800 border border-slate-700 px-2 py-1.5 text-xs hover:bg-slate-700" onClick={() => setOv({})}>Reset changes</button>
          </div>
          <details open className="rounded border border-slate-700 p-2">
            <summary className="cursor-pointer text-xs text-slate-300">Customize style (only changed values override the preset)</summary>
            <div className="mt-2 flex flex-wrap items-end gap-3">
              <label className={lab}><span className="block">Font</span><Opt k="font" items={fonts} /></label>
              <label className={lab}><span className="block">Size (0 = auto)</span><Num k="font_size" min={0} max={300} step={2} /></label>
              <label className={lab}><span className="block">Scale</span><Num k="scale" min={0.4} max={3} step={0.1} /></label>
              <label className={lab}><span className="block">Text color</span><input type="color" value={val("primary")} onChange={(e) => setK("primary", e.target.value.toUpperCase())} className="h-9 w-14 rounded bg-slate-800" /></label>
              <label className={lab}><span className="block">Outline color</span><input type="color" value={val("outline_color")} onChange={(e) => setK("outline_color", e.target.value.toUpperCase())} className="h-9 w-14 rounded bg-slate-800" /></label>
              <label className={lab}><span className="block">Outline</span><Num k="outline" min={0} max={12} step={0.5} /></label>
              <label className={lab}><span className="block">Shadow</span><Num k="shadow" min={0} max={10} step={0.5} /></label>
              <label className={lab}><span className="block">Position</span><Opt k="position" items={["bottom", "center", "top"]} /></label>
              <label className={lab}><span className="block">Mode</span><Opt k="mode" items={["line", "word", "karaoke"]} /></label>
              <label className={lab}><span className="block">Animation</span><Opt k="animation" items={["none", "fade", "pop"]} /></label>
              <label className={lab}><span className="block">Words per line</span><Num k="words_per_line" min={1} max={12} step={1} /></label>
            </div>
            <div className="mt-2 flex gap-4"><Chk k="bold" text="Bold" /><Chk k="italic" text="Italic" /><Chk k="uppercase" text="UPPERCASE" /></div>
            <p className="mt-2 text-[11px] text-slate-500">Some presets already set values (for example Gaming is uppercase karaoke). The boxes show base defaults until you change them; use Preview frame to see the real result.</p>
          </details>
          <button disabled={!!busy || !lines.length} onClick={burn} className="rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-50 px-3 py-2 font-medium">Apply (burn into new clip)</button>
        </div>
        <div className="flex gap-3 text-xs">
          <span className="text-slate-400">Export subtitles:</span>
          {["srt", "vtt", "ass"].map((x) => <a key={x} className="text-violet-300 hover:text-white" href={`${API}/api/clips/${clipId}/captions.${x}`}>.{x}</a>)}
        </div>
      </div>
    </div>
  );
}