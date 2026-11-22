"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { jreq, rows, vname } from "@/lib/p14";
import SceneTools from "@/components/SceneTools";

export default function SceneEditorPage() {
  const [videos, setVideos] = useState<any[]>([]);
  const [vid, setVid] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    jreq("/api/videos").then((d) => {
      const list = rows(d).filter((v: any) => v.width !== null);
      setVideos(list);
      const q = Number(new URLSearchParams(window.location.search).get("video"));
      setVid(q || list[0]?.id || null);
    }).catch(() => setMsg("Backend not reachable. Start it with .\\scripts\\start-all.ps1"));
  }, []);
  return (
    <div className="p-6 max-w-6xl space-y-4 text-slate-200">
      <div>
        <h1 className="text-2xl font-bold">Scene Editor</h1>
        <p className="text-sm text-slate-400">Preview, trim, split, rearrange, merge and save scenes. Scenes come from <Link className="text-violet-300" href="/scene-detection">Scene Detection</Link>. Originals are never changed.</p>
      </div>
      {msg && <p className="text-amber-300 text-sm">{msg}</p>}
      <select className="rounded bg-slate-800 border border-slate-700 p-2 text-sm" value={vid ?? ""} onChange={(e) => setVid(Number(e.target.value) || null)}>
        {videos.map((v) => <option key={v.id} value={v.id}>#{v.id} {vname(v)}</option>)}
      </select>
      <SceneTools videoId={vid} />
    </div>
  );
}