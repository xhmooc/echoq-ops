# encoding: utf-8
"""探测三端预览弹层为何未打开。"""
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
            if "preview=1" not in fr.url:
                continue
            info = fr.evaluate(
                """() => {
                    var m = document.getElementById('preview-modal');
                    var r = { found: !!m };
                    if (m) {
                        r.hiddenAttr = m.hidden;
                        r.display = getComputedStyle(m).display;
                        r.cls = m.className;
                        r.slots = m.querySelectorAll('.pm-slot').length;
                        r.holderChildren = m.querySelectorAll('.pm-holder > *').length;
                        r.hasBtn = !!document.getElementById('preview-all');
                        var b = document.getElementById('preview-all');
                        if (b) b.click();
                        r.afterClick = {
                            display: getComputedStyle(m).display,
                            slots: m.querySelectorAll('.pm-slot').length,
                            holderChildren: m.querySelectorAll('.pm-holder > *').length
                        };
                    }
                    return r;
                }"""
            )
            print(info, flush=True)
        browser.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
