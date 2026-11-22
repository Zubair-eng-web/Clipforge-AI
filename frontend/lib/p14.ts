export const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export async function jreq(path: string, method = "GET", body?: unknown): Promise<any> {
  const r = await fetch(`${API}${path}`, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const det = d?.detail;
    throw new Error(typeof det === "string" ? det : Array.isArray(det) ? "Invalid input: " + JSON.stringify(det).slice(0, 200) : `Error ${r.status}`);
  }
  return d;
}

export async function waitJob(id: number, on?: (p: number) => void): Promise<any> {
  for (;;) {
    const j = await jreq(`/api/jobs/${id}`);
    on?.(Number(j.progress ?? 0));
    if (["completed", "failed", "cancelled"].includes(j.status)) {
      if (j.status !== "completed") throw new Error(j.error || `Job ${j.status}`);
      return j;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

export const rows = (d: any): any[] => (Array.isArray(d) ? d : d?.items ?? d?.videos ?? d?.clips ?? []);

export function fmt(s?: number | null): string {
  if (s === null || s === undefined || isNaN(s as number)) return "-";
  const t = Math.max(0, Math.round(s));
  const m = Math.floor(t / 60);
  return `${m}:${String(t % 60).padStart(2, "0")}`;
}

export function vname(x: any): string {
  return String(x?.original_name ?? x?.name ?? x?.filename ?? x?.title ?? (x?.id !== undefined ? `Video #${x.id}` : "Untitled"));
}
