#!/usr/bin/env python3
"""Re-capture the three README screenshots from the live server (0 unknown).

The old shots in docs/screenshots/ were taken during the stale-proxy session:
BONK 54/77 with 30 points unknown, HAWK 23/33 with 30 unknown. They
contradict the final video (BONK 81/100 LOW, HAWK 51/100 HIGH, 0 unknown),
so they are re-captured here with the same filenames.

Run: DISPLAY=:99 HOME=<fakehome> venv/bin/python docs/demo/shots.py
Requires the live server on http://localhost:3000.
"""
import asyncio
import sys

sys.path.insert(0, "/home/hatch/workspace/nodriver")
import nodriver as nd  # noqa: E402

BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"
HAWK = "4GFe6MBDorSy5bLbiUMrgETr6pZcjyfxMDm5ehSgpump"
BASE = "http://localhost:3000"
OUT = "/home/hatch/workspace/superteam/long-tail-agent/docs/screenshots"


async def shot(tab, url, width, height, ready_js, out, timeout=90):
    await tab.get(url)
    await tab.set_window_size(width, height)
    await tab.sleep(2.0)
    loaded = False
    for _ in range(timeout // 2):
        try:
            if await tab.evaluate(ready_js):
                loaded = True
                break
        except Exception:
            pass
        await tab.sleep(2.0)
    if not loaded:
        print(f"ERROR: {url} did not load in time ({ready_js})")
        return False
    await tab.sleep(2.0)
    await tab.save_screenshot(out)
    print(f"OK {out}")
    return True


async def main():
    browser = await nd.start(
        browser_executable_path="/home/hatch/workspace/nodriver/chrome/chrome",
        browser_args=[
            "--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu",
            "--user-data-dir=/tmp/lta-shots-profile",
            "--proxy-server=http://127.0.0.1:18080",
        ],
    )
    tab = await browser.get(f"{BASE}/?mint={BONK}")
    ok = True
    ok &= await shot(tab, f"{BASE}/?mint={BONK}", 1280, 2400,
                     "document.getElementById('score').textContent.trim() !== '–'",
                     f"{OUT}/01-report-bonk-live.png")
    ok &= await shot(tab, f"{BASE}/?mint={HAWK}", 1280, 2400,
                     "document.getElementById('score').textContent.trim() !== '–'",
                     f"{OUT}/03-report-hawk-live.png")
    ok &= await shot(tab, f"{BASE}/#backtest", 1280, 1400,
                     "document.getElementById('backtest').children.length > 0",
                     f"{OUT}/02-backtest.png")
    try:
        browser.stop()
    except Exception:
        pass
    print("DONE" if ok else "FAILED")
    sys.exit(0 if ok else 1)


asyncio.run(main())
