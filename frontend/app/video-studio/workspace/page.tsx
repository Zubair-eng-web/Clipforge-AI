"use client";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { API, fmt, jreq, vname, waitJob } from "@/lib/p14";
import PosterPlayer from "@/components/PosterPlayer";
import ExportPanel from "@/components/ExportPanel";
import CaptionsTab from "@/components/CaptionsTab";
import ThumbnailTab from "@/components/ThumbnailTab";

const TABS: [string, string][] = [["export", "Export"], ["captions", "Captions"], ["thumbnail", "Thumbnail"], ["more", "Scenes & Split"]];

function Workspace() {
  const sp = useSearchParams();
  const router = useRouter();
  const type = sp.get("type") === "video" ? "video" : "clip";
  const id = Number(sp.get("id") || 0);
  const tab = sp.get("tab") || "export";
  const [item, setItem] = useState<any>(null);
  const [ver, setVer] = useState(0);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setItem(null); setErr("");
    if (!id) { setErr("No video selected."); return; }
    jreq(type === "clip" ? `/api/clips/${id}` : `/api/videos/${id}`).then(setItem).catch((e) => setErr(e.message));
  }, [type, id]);

  const go = (t: string) => router.replace(`/video-studio/workspace?type=${type}&id=${id}&tab=${t}`);
  const dur = Number(item?.duration_sec ?? 0);

  async function makeWorkingClip() {
    setBusy(true); setErr("");
    try {
      const d = await jreq("/api/clips", "POST", { video_id: id, start_sec: 0, end_sec: dur || 1, title: `${vname(item)} (working copy)`, mode: "fast" });
      await waitJob(d.job_id);
      router.replace(`/video-studio/workspace?type=clip&id=${d.clip.id}&tab=${tab}`);
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  }

  if (err && !item) return <div className="p-6 text-amber-300">{err} <Link className="text-violet-300" href="/video-studio">Back</Link></div>;
  if (!item) return <div className="p-6 text-slate-400"><Loader2 className="inline w-4 h-4 animate-spin" /> Loading...</div>;

  const title = type === "clip" ? item.title : vname(item);
  const needsClip = type === "video" && (tab === "captions" || tab === "thumbnail");
  const ready = type === "video" || item.status === "ready";
  return (
    <div className="p-6 max-w-7xl space-y-4 text-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href="/video-studio" className="text-xs text-violet-300">&larr; Video Studio</Link>
          <h1 className="text-xl font-bold truncate max-w-3xl">{title}</h1>
          <p className="text-xs text-slate-400">{type} #{id} - {item.width && item.height ? `${item.width}x${item.height}` : ""} - {fmt(dur)} - {item.status}</p>
        </div>
        <div className="flex gap-1">
          {TABS.map(([k, l]) => <button key={k} onClick={() => go(k)} className={`rounded px-3 py-1.5 text-sm ${tab === k ? "bg-violet-600" : "bg-slate-800 hover:bg-slate-700"}`}>{l}</button>)}
        </div>
      </div>
      {err && <p className="text-sm text-amber-300">{err}</p>}
      {!ready && <p className="text-sm text-amber-300">This clip is not ready yet (status: {item.status}).</p>}

      {needsClip && (
        <div className="space-y-2 rounded-lg border border-slate-700 p-4 text-sm">
          <p>Captions and thumbnails belong to a clip. Make a working copy of this whole video (fast, nothing is re-encoded) and continue there. The original stays untouched.</p>
          <button disabled={busy} onClick={makeWorkingClip} className="rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-50 px-4 py-2 font-medium">{busy ? "Creating..." : "Create working clip"}</button>
        </div>
      )}

      {ready && !needsClip && tab === "captions" && <CaptionsTab clipId={id} onNewClip={(n) => setErr(`New captioned clip #${n} saved. Open it from Video Studio.`)} />}
      {ready && !needsClip && tab === "thumbnail" && <ThumbnailTab clipId={id} duration={dur} onApplied={() => setVer(Date.now())} />}

      {ready && (tab === "export" || tab === "more") && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div>{type === "clip"
            ? <PosterPlayer clipId={id} version={ver || undefined} />
            : <PosterPlayer videoSrc={`${API}/api/videos/${id}/stream`} poster={`${API}/api/posters/video/${id}`} />}</div>
          <div className="space-y-3">
            {tab === "export" && <ExportPanel key={`${type}${id}`} clipId={type === "clip" ? id : undefined} videoId={type === "video" ? id : undefined} />}
            {tab === "more" && (
              <div className="space-y-2 text-sm">
                <Link className="block rounded border border-slate-700 p-3 hover:bg-slate-800" href={`/split-screen?${type}=${id}`}>Split-Screen Studio with this {type} as side A</Link>
                {type === "video" && <Link className="block rounded border border-slate-700 p-3 hover:bg-slate-800" href={`/scene-editor?video=${id}`}>Scene Editor: trim, split, merge and save scenes</Link>}
                <Link className="block rounded border border-slate-700 p-3 hover:bg-slate-800" href="/timeline-editor">Timeline Editor: transitions, text overlays and music</Link>
                <Link className="block rounded border border-slate-700 p-3 hover:bg-slate-800" href="/audio-studio">Audio Studio: add music</Link>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function WorkspacePage() {
  return <Suspense fallback={<div className="p-6 text-slate-400">Loading...</div>}><Workspace /></Suspense>;
}