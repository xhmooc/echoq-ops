# encoding: utf-8
"""深挖弹层不可见的真实原因：完整计算样式。"""
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

FILM = Path(r"D:\Projects\EchoQ-Ops\promo-video\film")


def main() -> int:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1920, "height": 1080})
        page.goto((FILM / "index.html").as_uri(), wait_until="domcontentloaded", timeout=60000)
        page.wait_for_timeout(6000)
        for fr in page.frames:
            if "preview=1" not in fr.url:
                continue
            info = fr.evaluate(
                """() => {
                    var m = document.getElementById('preview-modal');
                    var cs = getComputedStyle(m);
                    var out = { modal: {
                        display: cs.display, position: cs.position, zIndex: cs.zIndex,
                        visibility: cs.visibility, opacity: cs.opacity,
                        clipPath: cs.clipPath || cs.webkitClipPath,
                        transform: cs.transform, filter: cs.filter,
                        bg: cs.backgroundColor, inset: [cs.top, cs.right, cs.bottom, cs.left]
                    } };
                    // 逐层向上查祖先是否创建了包含块/裁剪
                    var anc = [];
                    var el = m.parentElement;
                    while (el && el !== document.documentElement) {
                        var a = getComputedStyle(el);
                        if (a.transform !== 'none' || a.filter !== 'none' || a.display === 'none' ||
                            a.visibility !== 'visible' || parseInt(a.zIndex) < 0 || a.clipPath !== 'none') {
                            anc.push({ cls: (el.className || el.id || el.tagName).toString().slice(0, 40),
                                       transform: a.transform, filter: a.filter, display: a.display,
                                       vis: a.visibility, z: a.zIndex, clip: a.clipPath });
                        }
                        el = el.parentElement;
                    }
                    out.ancestors = anc;
                    var slot = m.querySelector('.pm-slot');
                    if (slot) {
                        var scs = getComputedStyle(slot);
                        out.slot = { display: scs.display, opacity: scs.opacity, transform: scs.transform,
                                     rect: (function(){ var r = slot.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })() };
                    }
                    return out;
                }"""
            )
            import json
            print(json.dumps(info, ensure_ascii=False, indent=1), flush=True)
        browser.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
