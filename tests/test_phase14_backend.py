import shutil
import subprocess

import pytest
from test_phase12_timeline import _info, _make, _ready_clip, _wait

from backend.editor.ops import has_audio
from backend.exporter.encode import enc_args, keep_dims, plan_size, ratio_dims
from backend.splitscreen.engine import build_split

needs_ffmpeg = pytest.mark.skipif(
    shutil.which("ffmpeg") is None or shutil.which("ffprobe") is None, reason="ffmpeg/ffprobe not installed")


def _png(path):
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=320x180:rate=1:duration=1",
                    "-frames:v", "1", str(path)], check=True)


def _video(client, tmp_path, name, secs):
    src = tmp_path / f"{name}.mp4"
    _make(src, secs)
    up = client.post("/api/videos/upload", files={"files": (f"{name}.mp4", src.read_bytes(), "video/mp4")})
    return up.json()["uploaded"][0]["id"]


def _clip(client, cid):
    return client.get(f"/api/clips/{cid}").json()


# ---------------- units ----------------
def test_sizes_and_encoders():
    assert ratio_dims("9:16", 720) == (720, 1280)
    assert ratio_dims("16:9", 1080) == (1920, 1080)
    assert ratio_dims("1:1", 480) == (480, 480)
    assert plan_size("reel", 1920, 1080, "source") == (1080, 1920)
    assert plan_size("landscape", 1080, 1920, "720") == (1280, 720)
    assert plan_size("clip", 1920, 1080, "source") == (1920, 1080)
    w, h = keep_dims(1280, 720, "480")
    assert h == 480 and w % 2 == 0
    assert keep_dims(640, 360, "1080") == (640, 360)  # never upscales
    assert "libx264" in enc_args("mp4", "medium")
    with pytest.raises(ValueError):
        enc_args("avi", "medium")
    with pytest.raises(ValueError):
        enc_args("mp4", "ultra")


@needs_ffmpeg
def test_split_engine_layouts_and_audio(tmp_path):
    a, b = tmp_path / "a.mp4", tmp_path / "b.mp4"
    _make(a, 4)
    _make(b, 5, audio=False)
    before = a.stat().st_size
    d1 = tmp_path / "v.mp4"
    total = build_split({"path": a, "start": 0, "end": 3}, {"path": b, "start": 1, "end": 5}, d1,
                        layout="vertical", split=0.5, w=1280, h=720, audio="mix")
    v, dur = _info(d1)
    assert abs(total - 3.0) < 1e-6 and abs(dur - 3.0) < 0.6
    assert (v["width"], v["height"]) == (1280, 720) and has_audio(d1)
    d2 = tmp_path / "h.mp4"
    build_split({"path": a, "start": 0, "end": 3}, {"path": b, "start": 0, "end": 3}, d2,
                layout="horizontal", split=0.4, w=720, h=1280, audio="b", fit="fit")
    v2, _ = _info(d2)
    assert (v2["width"], v2["height"]) == (720, 1280) and not has_audio(d2)  # B has no audio
    assert a.stat().st_size == before
    with pytest.raises(ValueError):
        build_split({"path": a, "start": 0, "end": 3}, {"path": b, "start": 0, "end": 3}, tmp_path / "x.mp4", layout="diagonal")
    with pytest.raises(ValueError):
        build_split({"path": a, "start": 0, "end": 0.2}, {"path": b, "start": 0, "end": 3}, tmp_path / "x.mp4")


# ---------------- export + poster API ----------------
@needs_ffmpeg
def test_export_and_poster_api(client, tmp_path):
    c1 = _ready_clip(client, tmp_path, "one", 4)

    assert client.post("/api/export/start", json={"preset": "reel"}).status_code == 400
    assert client.post("/api/export/start", json={"clip_id": c1, "video_id": 1}).status_code == 400
    assert client.post("/api/export/start", json={"clip_id": c1, "start": 9}).status_code == 400
    assert client.post("/api/export/start", json={"clip_id": c1, "format": "avi"}).status_code == 422
    assert client.post("/api/export/start", json={"clip_id": 999999}).status_code == 404
    assert client.get("/api/export/options").status_code == 200

    r = client.post("/api/export/start", json={"clip_id": c1, "preset": "reel", "resolution": "720",
                                               "fit": "blur", "fps": 30, "quality": "low"})
    assert r.status_code == 200, r.text
    assert _wait(client, r.json()["job_id"])["status"] == "completed"
    out = _clip(client, r.json()["clip_id"])
    assert out["status"] == "ready" and (out["width"], out["height"]) == (720, 1280)

    m = client.post("/api/export/start", json={"clip_id": c1, "preset": "clip", "resolution": "480", "format": "mov"})
    assert m.status_code == 200 and m.json()["clip_id"] is None
    assert _wait(client, m.json()["job_id"])["status"] == "completed"
    items = client.get("/api/export/files").json()["items"]
    assert items and items[0]["format"] == "mov"
    d = client.get(f"/api/export/files/{items[0]['id']}/download")
    assert d.status_code == 200 and len(d.content) > 1000
    assert client.delete(f"/api/export/files/{items[0]['id']}").status_code == 200

    # posters
    assert client.get(f"/api/posters/{c1}").json()["has_poster"] is False
    assert client.post(f"/api/posters/{c1}/apply", json={}).status_code == 400
    assert client.post(f"/api/posters/{c1}/apply", json={"time": 1.0}).status_code == 200
    assert client.get(f"/api/posters/{c1}").json()["has_poster"] is True
    assert client.get(f"/api/clips/{c1}/thumbnail").status_code == 200
    assert client.get(f"/api/posters/{c1}/file").status_code == 200

    e = client.post("/api/export/start", json={"clip_id": c1, "preset": "clip", "keep_poster": True})
    assert _wait(client, e.json()["job_id"])["status"] == "completed"
    assert client.get(f"/api/posters/{e.json()['clip_id']}").json()["has_poster"] is True  # poster travels with export

    png = tmp_path / "t.png"
    _png(png)
    assert client.post(f"/api/posters/{c1}/upload", files={"file": ("t.png", png.read_bytes(), "image/png")}).status_code == 200
    assert client.post(f"/api/posters/{c1}/upload", files={"file": ("t.txt", b"hello", "text/plain")}).status_code == 400
    th = client.post("/api/thumbnails", files={"file": ("t.png", png.read_bytes(), "image/png")},
                     data={"title": "x", "clip_id": str(c1)})
    assert th.status_code == 200
    assert client.post(f"/api/posters/{c1}/apply", json={"thumbnail_id": th.json()["id"]}).status_code == 200
    assert client.delete(f"/api/posters/{c1}").json()["has_poster"] is False
    assert client.get(f"/api/clips/{c1}/thumbnail").status_code == 200  # original thumbnail is back

    vid = _clip(client, c1)["video_id"]
    assert client.get(f"/api/posters/video/{vid}").status_code == 200


# ---------------- scene tools ----------------
@needs_ffmpeg
def test_scene_tools_api(client, tmp_path):
    vid = _video(client, tmp_path, "scenes", 8)
    t = client.get(f"/api/scene-tools/videos/{vid}/timeline")
    assert t.status_code == 200 and t.json()["video"]["id"] == vid

    assert client.post("/api/scene-tools/merge", json={"video_id": vid, "ranges": [{"start": 0, "end": 2}]}).status_code == 400
    assert client.post("/api/scene-tools/merge", json={"video_id": vid, "ranges": [{"start": 0, "end": 0.1}, {"start": 1, "end": 3}]}).status_code == 400
    assert client.post("/api/scene-tools/merge", json={"video_id": vid, "scene_ids": [999999, 999998]}).status_code == 404
    assert client.post("/api/scene-tools/merge", json={"video_id": vid}).status_code == 400

    r = client.post("/api/scene-tools/merge", json={"video_id": vid, "ranges": [{"start": 4, "end": 6}, {"start": 0, "end": 2}]})
    assert r.status_code == 200, r.text
    assert _wait(client, r.json()["job_id"])["status"] == "completed"
    out = _clip(client, r.json()["clip_id"])
    assert out["status"] == "ready" and abs(out["duration_sec"] - 4.0) < 0.7

    s = client.post("/api/scene-tools/save", json={"video_id": vid, "ranges": [{"start": 0, "end": 2}, {"start": 3, "end": 5}],
                                                  "preset": "reel", "resolution": "480", "quality": "low"})
    assert s.status_code == 200, s.text
    assert len(s.json()["items"]) == 2
    for it in s.json()["items"]:
        assert _wait(client, it["job_id"])["status"] == "completed"
        c = _clip(client, it["clip_id"])
        assert c["status"] == "ready" and (c["width"], c["height"]) == (480, 852)

    f = client.post("/api/scene-tools/save", json={"video_id": vid, "full_video": True, "preset": "clip", "resolution": "480"})
    assert f.status_code == 200 and len(f.json()["items"]) == 1
    assert _wait(client, f.json()["items"][0]["job_id"])["status"] == "completed"


# ---------------- split-screen API ----------------
@needs_ffmpeg
def test_splitscreen_api(client, tmp_path):
    c1 = _ready_clip(client, tmp_path, "sa", 4)
    vid = _video(client, tmp_path, "sb", 6)
    body = {"a": {"clip_id": c1}, "b": {"video_id": vid, "start": 1, "end": 5}, "audio": "mix"}

    assert client.post("/api/splitscreen/create", json={"a": {}, "b": {"clip_id": c1}}).status_code == 400
    assert client.post("/api/splitscreen/create", json={**body, "split": 0.9}).status_code == 422
    assert client.post("/api/splitscreen/create", json={**body, "a": {"clip_id": 999999}}).status_code == 404

    p = client.post("/api/splitscreen/preview", json=body)
    assert p.status_code == 200, p.text
    assert _wait(client, p.json()["job_id"])["status"] == "completed"
    pv = client.get(f"/api/splitscreen/preview/{p.json()['job_id']}")
    assert pv.status_code == 200 and len(pv.content) > 1000

    r = client.post("/api/splitscreen/create", json={**body, "layout": "vertical", "split": 0.4})
    assert r.status_code == 200, r.text
    assert _wait(client, r.json()["job_id"])["status"] == "completed"
    out = _clip(client, r.json()["clip_id"])
    assert out["status"] == "ready" and (out["width"], out["height"]) == (1280, 720)
    assert abs(out["duration_sec"] - 4.0) < 0.7

    r2 = client.post("/api/splitscreen/create", json={**body, "layout": "horizontal", "ratio": "9:16", "resolution": "480"})
    assert _wait(client, r2.json()["job_id"])["status"] == "completed"
    o2 = _clip(client, r2.json()["clip_id"])
    assert (o2["width"], o2["height"]) == (480, 852)

    assert client.get("/api/health").status_code == 200  # old features still answer