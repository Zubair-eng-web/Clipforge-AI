"use client";
import { useRef } from "react";
import { API } from "@/lib/p14";

/** Standard player behaviour: poster is shown while not playing, disappears on Play,
 *  a paused video shows its frame, and at the end the player resets to the poster. */
export default function PosterPlayer({ clipId, videoSrc, poster, version, className }: {
  clipId?: number; videoSrc?: string; poster?: string; version?: string | number; className?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const src = videoSrc ?? `${API}/api/clips/${clipId}/stream`;
  const pst = poster ?? `${API}/api/clips/${clipId}/thumbnail${version ? `?v=${encodeURIComponent(String(version))}` : ""}`;
  return (
    <video
      key={`${src}|${pst}`}
      ref={ref}
      controls
      preload="metadata"
      poster={pst}
      src={src}
      className={className ?? "w-full max-h-[420px] rounded-xl bg-black"}
      onEnded={() => { const v = ref.current; if (v) { v.currentTime = 0; v.load(); } }}
    />
  );
}