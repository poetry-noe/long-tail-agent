"""Drive the Long Tail Agent UI in Chrome under Xvfb while ffmpeg records
screen segments. Run with the nodriver venv python, DISPLAY=:99."""
import asyncio
import os
import signal
import subprocess
import time

os.environ["DISPLAY"] = ":99"
os.environ["HOME"] = "/home/hatch/workspace/nodriver/fakehome"

import nodriver as nd

CHROME = "/home/hatch/workspace/nodriver/chrome/chrome"
OUT = "/tmp/lta-video"
MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"
HAWK = "4GFe6MBDorSy5bLbiUMrgETr6pZcjyfxMDm5ehSgpump"


def start_rec(name):
    p = subprocess.Popen(
        ["ffmpeg", "-y", "-f", "x11grab", "-video_size", "1280x720",
         "-framerate", "15", "-i", ":99",
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
         "-pix_fmt", "yuv420p", f"{OUT}/{name}.mp4"],
        stdin=subprocess.PIPE, stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL)
    time.sleep(1.0)  # let the recorder settle
    return p


def stop_rec(p):
    p.send_signal(signal.SIGINT)
    try:
        p.wait(timeout=10)
    except subprocess.TimeoutExpired:
        p.kill()


async def stop_browser(browser):
    # nodriver's Browser.stop() is sync in this version (returns None);
    # awaiting it raises TypeError. Handle both shapes.
    try:
        r = browser.stop()
        if asyncio.iscoroutine(r):
            await r
    except Exception:
        pass


async def js(tab, expr):
    return await tab.evaluate(expr)


async def scroll_to(tab, y, steps=12, pause=0.25):
    cur = await js(tab, "window.scrollY")
    for i in range(1, steps + 1):
        target = cur + (y - cur) * i / steps
        await js(tab, f"window.scrollTo(0, {target})")
        await tab.sleep(pause)


async def main():
    browser = await nd.start(
        browser_executable_path=CHROME,
        browser_args=[
            "--no-sandbox", "--disable-dev-shm-usage",
            "--window-size=1280,720", "--hide-scrollbars",
            "--user-data-dir=/tmp/lta-chrome-profile",
            "--force-device-scale-factor=1",
        ],
    )
    tab = await browser.get("http://localhost:3000/")
    await tab.sleep(3.0)  # let backtest + health load

    # --- Clip 1: type the BONK mint and submit -------------------------
    rec = start_rec("clip1_type")
    inp = await tab.select("#mint")
    await inp.click()
    await tab.sleep(0.5)
    await inp.send_keys(MINT)
    await tab.sleep(0.6)
    btn = await tab.select("button[type=submit]")
    await btn.click()
    await tab.sleep(4.0)  # loading state (report fetch in flight)
    stop_rec(rec)

    # --- Wait for the live report (not recorded; fetch takes ~40s) -----
    deadline = time.time() + 150
    loaded = False
    while time.time() < deadline:
        loaded = await js(tab, "!document.getElementById('report').hidden")
        if loaded:
            break
        await tab.sleep(2.0)
    if not loaded:
        print("ERROR: report did not load in time")
        await stop_browser(browser)
        return
    score = await js(tab, "document.getElementById('score').textContent")
    renorm = await js(tab, "document.getElementById('renormScore').textContent")
    band = await js(tab, "document.getElementById('band').textContent")
    note = await js(tab, "document.getElementById('inconclusiveNote').textContent")
    print(f"LIVE VERDICT score={score} renorm={renorm} band={band}")
    print(f"NOTE: {note}")
    bt = await js(tab, "document.getElementById('backtestSummary').textContent")
    print(f"BACKTEST: {bt}")
    await tab.sleep(1.0)

    # --- Clip 2: verdict ------------------------------------------------
    await js(tab, "window.scrollTo(0, 0)")
    await tab.sleep(0.5)
    rec = start_rec("clip2_verdict")
    await tab.sleep(2.0)
    # scroll gently so score, band, red flags and cohort line all show
    report_top = await js(tab, "document.getElementById('report').offsetTop")
    await scroll_to(tab, report_top + 120, steps=10, pause=0.3)
    await tab.sleep(6.0)
    stop_rec(rec)

    # --- Clip 3: evidence table ----------------------------------------
    ev_y = await js(tab, "document.querySelector('#report h3:nth-of-type(2)').offsetTop")
    rec = start_rec("clip3_evidence")
    await scroll_to(tab, ev_y - 80, steps=8, pause=0.3)
    await tab.sleep(3.0)
    # slow scroll through the table
    table_h = await js(tab, "document.querySelector('#report table').offsetHeight")
    await scroll_to(tab, ev_y + min(table_h, 500), steps=14, pause=0.35)
    await tab.sleep(4.0)
    stop_rec(rec)

    # --- Clip 4: backtest ----------------------------------------------
    bt_y = await js(tab, "document.querySelector('#backtest').getBoundingClientRect().top + window.scrollY")
    rec = start_rec("clip4_backtest")
    await scroll_to(tab, bt_y - 350, steps=8, pause=0.3)
    await tab.sleep(3.0)
    await scroll_to(tab, bt_y - 80, steps=10, pause=0.35)
    await tab.sleep(6.0)
    stop_rec(rec)

    # --- Clip 5: HAWK (red-flag example, live) -------------------------
    await tab.get(f"http://localhost:3000/?mint={HAWK}")
    await tab.sleep(2.0)
    deadline = time.time() + 150
    while time.time() < deadline:
        name = await js(tab, "document.getElementById('tokenName').textContent")
        if name and "Hawk" in name:
            break
        await tab.sleep(2.0)
    else:
        print("ERROR: HAWK report did not load in time")
        await stop_browser(browser)
        return
    hscore = await js(tab, "document.getElementById('score').textContent")
    hrenorm = await js(tab, "document.getElementById('renormScore').textContent")
    hband = await js(tab, "document.getElementById('band').textContent")
    hnote = await js(tab, "document.getElementById('inconclusiveNote').textContent")
    print(f"HAWK VERDICT score={hscore} renorm={hrenorm} band={hband}")
    print(f"HAWK NOTE: {hnote}")
    await js(tab, "window.scrollTo(0, 0)")
    await tab.sleep(0.5)
    rec = start_rec("clip5_hawk")
    await tab.sleep(2.0)
    report_top = await js(tab, "document.getElementById('report').offsetTop")
    await scroll_to(tab, report_top + 120, steps=10, pause=0.3)
    await tab.sleep(3.0)
    # scroll down to the red-flags list so all three show
    await scroll_to(tab, report_top + 420, steps=8, pause=0.3)
    await tab.sleep(5.0)
    stop_rec(rec)

    await tab.save_screenshot(f"{OUT}/final.png")
    await stop_browser(browser)
    print("DONE")


asyncio.run(main())
