"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { API, fmt, jreq, rows, vname } from "@/lib/p14";
import PosterPlayer from "@/components/PosterPlayer";

type Item = { key: string; type: "video" | "clip"; id: number; title: string; dur: number; w: number | null; h: number | null; status: string; ts: number };
const sel = "rounded bg-slate-800 border border-slate-700 p-2 text-sm";
const act = "rounded bg-slate-700 hover:bg-slate-600 px-2 py-1 text-xs";

export default function VideoStudioPage() {
  const [items, setItems] = useState<Item[]>([]);
  const [q, setQ] = useState("");
  const [type, setType] = useState("all");
  const [shape, setShape] = useState("all");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("new");
  const [prev, setPrev] = useState<Item | null>(null);
  const [msg, setMsg] = useState("");
  const [bad, setBad] = useState<Set<string>>(new Set());

  useEffect(() => {
    Promise.all([jreq("/api/videos"), jreq("/api/clips?limit=1000")]).then(([v, c]) => {
      const vs: Item[] = rows(v).map((x: any) => ({ key: "v" + x.id, type: "video", id: x.id, title: vname(x), dur: x.duration_sec ?? 0, w: x.width, h: x.height, status: x.status || "uploaded", ts: x.id }));
      const cs: Item[] = rows(c).map((x: any) => ({ key: "c" + x.id, type: "clip", id: x.id, title: String(x.title ?? `Clip #${x.id}`), dur: x.duration_sec ?? 0, w: x.width, h: x.height, status: x.status, ts: x.id }));
      setItems([...vs, ...cs]);
    }).catch(() => setMsg("Backend not reachable. Start it with .\\scripts\\start-all.ps1"));
  }, []);

  const list = useMemo(() => {
    let l = items.filter((i) => (type === "all" || i.type === type) && (i.title || "").toLowerCase().includes(q.toLowerCase()));
    if (status === "ready") l = l.filter((i) => i.type === "video" || i.status === "ready");
    if (status === "other") l = l.filter((i) => i.type === "clip" && i.status !== "ready");
    if (shape !== "all") l = l.filter((i) => i.w && i.h && (shape === "vertical" ? i.h > i.w : shape === "horizontal" ? i.w > i.h : i.w === i.h));
    const s = [...l];
    if (sort === "new") s.sort((a, b) => b.ts - a.ts);
    if (sort === "old") s.sort((a, b) => a.ts - b.ts);
    if (sort === "long") s.sort((a, b) => b.dur - a.dur);
    if (sort === "name") s.sort((a, b) => a.title.localeCompare(b.title));
    return s;
  }, [items, q, type, shape, status, sort]);

  const ws = (i: Item, tab: string) => `/video-studio/workspace?type=${i.type}&id=${i.id}&tab=${tab}`;
  return (
    <div className="p-6 max-w-7xl space-y-4 text-slate-200">
      <div>
        <h1 className="text-2xl font-bold">Video Studio</h1>
        <p className="text-sm text-slate-400">All imported videos and generated clips. Open a workspace to edit, add captions, make a thumbnail, split-screen or export.</p>
      </div>
      {msg && <p className="text-sm text-amber-300">{msg}</p>}
      <div className="flex flex-wrap gap-2">
        <input className={sel + " w-64"} placeholder="Search by title" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={sel} value={type} onChange={(e) => setType(e.target.value)}><option value="all">All types</option><option value="video">Imported videos</option><option value="clip">Generated clips</option></select>
        <select className={sel} value={shape} onChange={(e) => setShape(e.target.value)}><option value="all">Any shape</option><option value="horizontal">Landscape</option><option value="vertical">Vertical</option><option value="square">Square</option></select>
        <select className={sel} value={status} onChange={(e) => setStatus(e.target.value)}><option value="all">Any status</option><option value="ready">Ready</option><option value="other">Not ready</option></select>
        <select className={sel} value={sort} onChange={(e) => setSort(e.target.value)}><option value="new">Newest</option><option value="old">Oldest</option><option value="long">Longest</option><option value="name">Name</option></select>
        <span className="self-center text-sm text-slate-400">{list.length} item(s)</span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {list.slice(0, 60).map((i) => (
          <div key={i.key} className="overflow-hidden rounded-xl border border-slate-700 bg-slate-900/50">
            <Link href={ws(i, "export")} className="relative block aspect-video bg-black">
              {!bad.has(i.key) && (
                // eslint-disable-next-line @next/next/no-img-element
                <img loading="lazy" alt="" className="h-full w-full object-contain" onError={() => setBad((b) => new Set(b).add(i.key))}
                  src={i.type === "clip" ? `${API}/api/clips/${i.id}/thumbnail` : `${API}/api/posters/video/${i.id}`} />
              )}
              <span className="absolute right-1 bottom-1 rounded bg-black/70 px-1.5 text-xs">{fmt(i.dur)}</span>
              <span className="absolute left-1 top-1 rounded bg-violet-700/80 px-1.5 text-[10px] uppercase">{i.type}</span>
            </Link>
            <div className="space-y-2 p-3">
              <div className="truncate text-sm font-medium" title={i.title}>{i.title || "(no title)"}</div>
              <div className="text-xs text-slate-400">#{i.id} - {i.w && i.h ? `${i.w}x${i.h}` : "audio"} - {i.status}</div>
              <div className="flex flex-wrap gap-1">
                <Link className={act + " !bg-violet-700"} href={ws(i, "export")}>Edit</Link>
                <button className={act} onClick={() => setPrev(i)}>Preview</button>
                <Link className={act} href={ws(i, "captions")}>Captions</Link>
                <Link className={act} href={ws(i, "thumbnail")}>Thumbnail</Link>
                <Link className={act} href={`/split-screen?${i.type}=${i.id}`}>Split Screen</Link>
                <Link className={act} href={ws(i, "export")}>Export</Link>
              </div>
            </div>
          </div>
        ))}
      </div>
      {list.length > 60 && <p className="text-xs text-slate-500">Showing the first 60. Use search or filters to narrow down.</p>}
      {prev && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setPrev(null)}>
          <div className="w-full max-w-3xl space-y-2" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><span className="truncate">{prev.title}</span><button onClick={() => setPrev(null)}><X className="w-5 h-5" /></button></div>
            {prev.type === "clip" ? <PosterPlayer clipId={prev.id} className="max-h-[70vh] w-full rounded-xl bg-black" />
              : <PosterPlayer videoSrc={`${API}/api/videos/${prev.id}/stream`} poster={`${API}/api/posters/video/${prev.id}`} className="max-h-[70vh] w-full rounded-xl bg-black" />}
          </div>
        </div>
      )}
    </div>
  );
}