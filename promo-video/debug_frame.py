# encoding: utf-8
"""复现渲染路径：seek 到 25s + 派发 cue，然后检查弹层状态并截图。"""
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

FILM = Path(r"D:\Projects\EchoQ-Ops\promo-video\film")


def main() -> int:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1920, "height": 1080})
        page.goto((FILM / "index.html").as_uri(), wait_until="domcontentloaded", timeout=60000)
        page.evaluate("document.fonts.ready")
        page.wait_for_timeout(800)
        deadline = 30
        import time
        t0 = time.time()
        while time.time() - t0 < deadline:
            if page.evaluate("window.__iframesLoaded || 0") >= 5:
                break
            page.wait_for_timeout(250)
        page.wait_for_timeout(3500)
        js = """(t => { try { window.__timelines['main'].seek(t); return 'ok'; } catch (e) { return String(e); } })(25.0)"""
        print("seek:", page.evaluate(js), flush=True)
        for fr in list(page.frames):
            if "prototype" in fr.url:
                try:
                    fr.evaluate("(function(t){ if (window.__protoCue) window.__protoCue(t); })(25.0)")
                except Exception as exc:
                    print("cue fail:", fr.url[-30:], exc, flush=True)
        page.evaluate("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
        for fr in page.frames:
            if "preview=1" in fr.url:
                print(fr.evaluate(
                    """() => { var m = document.getElementById('preview-modal');
                       return { display: getComputedStyle(m).display, opacity: m.style.opacity,
                                rect: (function(){ var r = m.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })(),
                                slots: m.querySelectorAll('.pm-slot').length }; }"""), flush=True)
        page.screenshot(path=str(FILM.parent / "debug-25.png"), timeout=30000)
        print("shot saved", flush=True)
        browser.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
