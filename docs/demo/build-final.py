#!/usr/bin/env python3
"""Assemble the FINAL demo video from the re-recorded live clips + TTS narration.

Re-recorded 11 Dec 2026 with a fresh server (stale proxy credential killed):
BONK 81/100 LOW, 0 unknown; HAWK 51/100 HIGH, 0 unknown; backtest 12/13.
Fixes vs the previous cut: the old video showed BONK 54/77 with 30 unknown
points (Solana RPC unreachable in that session) and narrated BONK liquidity
as "1.3 billion" (it is 1.3 MILLION). Both are corrected here.

Segments (in order): title card, clip1 (type BONK), clip2 (BONK verdict),
clip3 (evidence), clip5 (HAWK), clip4 (backtest), outro card. Each segment
gets its narration mixed in; when the narration outlasts the clip, the video
is freeze-padded (tpad) to the audio length. Total must stay under 3 min.

Run: python3 docs/demo/build-final.py   (from the repo root)
Output: docs/long-tail-agent-demo.mp4 (overwrites the previous cut).
Work dir: /tmp/lta-video (clips + intermediate segments live there).
"""
import json
import os
import subprocess
import sys

WORK = "/tmp/lta-video"
REPO = "/home/hatch/workspace/superteam/long-tail-agent"
OUT = os.path.join(REPO, "docs/long-tail-agent-demo.mp4")
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
TTS = "/opt/hatch/bin/tts"

# (key, video file or None for a generated card, card duration, [captions], narration)
SEGMENTS = [
    ("title", None, 4.0,
     [], "Meet Long Tail Agent, a due-diligence agent for Solana tokens."),
    ("seg1", "clip1_type.mp4", None,
     ["Paste a real Solana mint - BONK - and run due diligence"],
     "Paste a real Solana mint, Bonk, and run due diligence."),
    ("seg2", "clip2_verdict.mp4", None,
     ["Live verdict: 81/100 - LOW risk",
      "0 points unknown - every check has data"],
     "Here is Bonk, checked live. Eighty-one out of one hundred, low risk. "
     "Liquidity is 1.3 million dollars, against a peer median of about 30 thousand. "
     "Turnover is healthy, the pool is active, and every check has data."),
    ("seg3", "clip3_evidence.mp4", None,
     ["Evidence table - every check cites its CoinGecko source and fetch time"],
     "Every check cites its source endpoint, its raw value, and the exact time "
     "it was fetched. Nothing is a black box. When data is missing, the agent "
     "says so, and the band is computed only over the checks that had data."),
    ("seg5", "clip5_hawk.mp4", None,
     ["HAWK: 51/100 - HIGH risk",
      "3 red flags - dead volume, zero turnover, concentration"],
     "Now Hawk Tuah, a dead celebrity token. Fifty-one out of one hundred, high risk. "
     "Three red flags: zero 24-hour volume, dead 30-day trading, and half the supply "
     "in the top ten holders. The band floor explains itself: no meaningful trading "
     "in 30 days. The token is dead, even if its pool still holds reserves."),
    ("seg4", "clip4_backtest.mp4", None,
     ["Backtest: 12/13 correct (92 percent) - HAWK flagged EXTREME"],
     "Would the score have warned in time? We backtested the exact same logic on "
     "13 verified tokens, eight survivors, five rugged or dead. It warned on all five: "
     "12 out of 13 correct, 92 percent. And the one miss is shown, not hidden: "
     "Raydium flags high on holder concentration. Honest about its limits."),
    ("outro", None, 5.0,
     [], "Long Tail Agent. Open source, free to run, one command to start."),
]


def run(cmd, **kw):
    r = subprocess.run(cmd, capture_output=True, text=True, **kw)
    if r.returncode != 0:
        print("FAILED:", " ".join(cmd), file=sys.stderr)
        print(r.stdout[-2000:], file=sys.stderr)
        print(r.stderr[-2000:], file=sys.stderr)
        sys.exit(1)
    return r


def probe_duration(path):
    r = run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
             "-of", "json", path])
    return float(json.loads(r.stdout)["format"]["duration"])


def tts(text, out_path):
    r = subprocess.run([TTS, "speak", "--output", out_path, "--text-stdin"],
                       input=text.encode(), capture_output=True)
    if r.returncode != 0 or not os.path.exists(out_path) or os.path.getsize(out_path) == 0:
        print(f"TTS failed for {out_path}:", r.stdout.decode()[-500:], r.stderr.decode()[-500:], file=sys.stderr)
        sys.exit(1)
    return probe_duration(out_path)


def card(out_path, duration, lines):
    # lines: [(text, fontsize, y)]. Escape ":" in the text — an unescaped
    # colon breaks filter parsing (same trap as captions; see caption_filter).
    draw = ",".join(
        f"drawtext=fontfile={FONT}:text='{t.replace(':', chr(92) + ':')}':fontsize={s}:fontcolor=white:x=(w-text_w)/2:y={y}"
        for t, s, y in lines)
    run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi",
         "-i", f"color=c=0x0f172a:s=1280x720:r=15:d={duration}",
         "-vf", draw, "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
         "-pix_fmt", "yuv420p", out_path])


def caption_filter(captions, key):
    # One drawtext per caption line, stacked from the bottom. Captions go
    # through text files (like the old build.sh): a literal ":" in the text
    # would otherwise break filter parsing.
    parts = []
    for i, cap in enumerate(captions):
        p = os.path.join(WORK, f"f_{key}_cap{i}.txt")
        with open(p, "w") as f:
            f.write(cap)
        y = f"h-{70 + 42 * (len(captions) - 1 - i)}"
        parts.append(
            f"drawtext=fontfile={FONT}:textfile={p}:fontsize=26:fontcolor=white:"
            f"box=1:boxcolor=black@0.55:boxborderw=10:x=(w-text_w)/2:y={y}")
    return ",".join(parts)


def main():
    os.makedirs(WORK, exist_ok=True)
    finals = []
    for key, video, card_dur, captions, narration in SEGMENTS:
        base = os.path.join(WORK, f"f_{key}.mp4")
        nar = os.path.join(WORK, f"f_{key}.mp3")
        # 1. narration
        nar_dur = tts(narration, nar)
        # 2. video (card or captioned clip)
        if video is None:
            lines = ([("Long Tail Agent", 72, 230),
                      ("Solana token due diligence", 34, 340),
                      ("Paste a mint. Get a verdict backed by evidence.", 28, 410),
                      ("CoinGecko x Solana Long Tail Hackathon - Superteam Earn", 22, 560)]
                     if key == "title" else
                     [("Long Tail Agent", 64, 240),
                      ("Paste a mint. Get a verdict backed by evidence.", 30, 350),
                      ("Backtest: 12/13 correct (92 percent) - HAWK flagged EXTREME", 26, 430),
                      ("github.com/poetry-noe/long-tail-agent", 24, 520),
                      ("superteam.fun/earn/t/poetrynoe", 24, 560)])
            card(base, card_dur, lines)
            vid_dur = card_dur
        else:
            src = os.path.join(WORK, video)
            if not os.path.exists(src):
                print(f"missing clip: {src}", file=sys.stderr)
                sys.exit(1)
            vid_dur = probe_duration(src)
            if captions:
                run(["ffmpeg", "-y", "-v", "error", "-i", src, "-vf", caption_filter(captions, key),
                     "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
                     "-pix_fmt", "yuv420p", "-r", "15", base])
            else:
                run(["ffmpeg", "-y", "-v", "error", "-i", src, "-c", "copy", base])
        # 3. mix: freeze-pad video / silence-pad audio to the longer of the two
        total = max(vid_dur, nar_dur)
        fin = os.path.join(WORK, f"f_{key}_final.mp4")
        run(["ffmpeg", "-y", "-v", "error", "-i", base, "-i", nar,
             "-filter_complex",
             "[0:v]tpad=stop_mode=clone:stop_duration=120[v];[1:a]apad[a]",
             "-map", "[v]", "-map", "[a]",
             "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
             "-pix_fmt", "yuv420p", "-c:a", "aac", "-t", f"{total:.3f}",
             "-r", "15", fin])
        got = probe_duration(fin)
        print(f"{key}: video {vid_dur:.1f}s + audio {nar_dur:.1f}s -> {got:.1f}s")
        finals.append(fin)

    concat = os.path.join(WORK, "f_concat.txt")
    with open(concat, "w") as f:
        for p in finals:
            f.write(f"file '{p}'\n")
    run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0",
         "-i", concat, "-c", "copy", OUT])
    total = probe_duration(OUT)
    size = os.path.getsize(OUT)
    print(f"BUILT: {OUT}  duration={total:.1f}s size={size} bytes")
    if total > 180:
        print("ERROR: over the 3-minute limit!", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
