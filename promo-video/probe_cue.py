# encoding: utf-8
"""确认 __protoCue 是否存在并生效。"""
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

FILM = Path(r"D:\Projects\EchoQ-Ops\promo-video\film")


def main() -> int:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1920, "height": 1080})
        page.goto((FILM / "index.html").as_uri(), wait_until="domcontentloaded", timeout=30000)
        page.wait_for_timeout(6000)
        for fr in page.frames:
            if "prototype" not in fr.url:
                continue
            info = fr.evaluate(
                """() => {
                    var r = { hash: location.hash, hasCue: typeof window.__protoCue };
                    if (window.__protoCue) {
                        window.__protoCue(25);
                        var m = document.getElementById('preview-modal');
                        r.modal = m ? {
                            opacity: m.style.opacity,
                            display: getComputedStyle(m).display,
                            bfr: m.style.backdropFilter
                        } : 'no-modal';
                        var ed = document.querySelector('#view-studio .editor-body');
                        if (ed) r.editorLen = ed.value.length;
                        var cards = document.querySelectorAll('#view-topics .topic-card');
                        if (cards[0]) r.card0op = cards[0].style.opacity;
                        var rows = document.querySelectorAll('#view-queue .q-row .pill');
                        if (rows[0]) r.q0 = rows[0].textContent;
                    }
                    return r;
                }"""
            )
            print(info, flush=True)
        browser.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
