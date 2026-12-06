/* 新手教程：首次进入询问是否观看，并按步骤从登录引导到自动化。
   依赖 app.js 暴露的全局 switchView，不修改业务数据。 */
(function () {
  "use strict";

  var STORAGE_KEY = "echoq.tutorial.v1";

  var steps = [
    {
      center: true,
      title: "欢迎使用应声运营",
      text:
        "这是一条从「接入账号」到「定时自动发布」的完整流水线。跟着点一遍，2 分钟就能走完整个流程。",
    },
    {
      view: "accounts",
      target: "#btn-add-account",
      title: "第 1 步 · 接入账号",
      text:
        "点这里添加抖音、小红书或公众号账号。支持手机扫码，也可以粘贴浏览器里已有的登录信息。账号是发布的前提。",
    },
    {
      view: "topics",
      target: "#btn-mine",
      title: "第 2 步 · 挖选题",
      text:
        "输入几个关键词（逗号分隔），点「开始挖掘」，软件会把值得写的话题收进选题池，随时可以挑一个开始写。",
    },
    {
      view: "studio",
      target: "#btn-generate",
      title: "第 3 步 · 写内容",
      text:
        "选中选题后回到创作台，点这里让 AI 按选题成稿。标题、正文都可以继续手动改，右侧会实时预览发布效果。",
    },
    {
      view: "studio",
      panel: "media",
      target: "#btn-cards-free",
      title: "第 4 步 · 生成配图",
      text:
        "切到「配图」步骤后点这里，一次生成封面和内页图。不满意可以换模板风格重新生成，也能一次出 3 版候选。",
    },
    {
      view: "studio",
      panel: "publish",
      target: "#btn-publish",
      title: "第 5 步 · 发布",
      text:
        "选好平台和账号后，「加入队列」按每个账号的发布节奏排队；想立刻发就点「保存到草稿箱」旁边的直接发送。发布前会自动检查登录态。",
    },
    {
      view: "schedule",
      target: "#btn-new-schedule",
      title: "第 6 步 · 自动化",
      text:
        "点「新建计划」，设定频率和时间，软件会自己找题、成稿、配图并定时发布，不用一直守着电脑。这就是从登录到自动化的闭环。",
    },
    {
      view: "home",
      center: true,
      done: true,
      title: "教程结束",
      text:
        "接下来从「接入账号」开始即可。以后想重看，点右上角的「?」就能重新打开教程；左侧边栏可以随时切换创作台、内容库和发布队列。",
    },
  ];

  var promptMask = null;
  var promptStart = null;
  var promptSkip = null;
  var promptTitle = null;
  var promptText = null;

  var overlay = null;
  var spot = null;
  var tip = null;
  var tipStep = null;
  var tipTitle = null;
  var tipText = null;
  var btnPrev = null;
  var btnNext = null;
  var btnSkip = null;

  var running = false;
  var index = 0;

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function wait(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function readState() {
    try {
      return localStorage.getItem(STORAGE_KEY) || "";
    } catch (error) {
      return "";
    }
  }

  function writeState(value) {
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch (error) {
      /* 本地存储不可用时最多每次启动询问一次，不影响使用 */
    }
  }

  /* ---------------------------------------------------------- 首次询问 */

  function ensurePrompt() {
    if (promptMask) return;
    promptMask = document.createElement("div");
    promptMask.className = "tut-mask";
    promptMask.hidden = true;
    promptMask.innerHTML =
      '<div class="tut-card" role="dialog" aria-modal="true" aria-labelledby="tut-prompt-title">' +
      '<span class="tut-badge">新手教程</span>' +
      '<h3 id="tut-prompt-title">第一次用？花 2 分钟走一遍</h3>' +
      '<p>从扫码登录账号，到选题、写内容、生成配图、发布，再到定时自动发布，一次讲清楚。不想看也可以直接跳过，不影响使用。</p>' +
      '<div class="tut-actions">' +
      '<button class="btn ghost" type="button" data-tut-prompt="skip">跳过，自己摸索</button>' +
      '<span class="tut-spacer"></span>' +
      '<button class="btn primary" type="button" data-tut-prompt="start">开始教程</button>' +
      "</div>" +
      '<span class="tut-foot">以后可以在右上角「?」里重看</span>' +
      "</div>";
    document.body.appendChild(promptMask);

    promptTitle = $("#tut-prompt-title", promptMask);
    promptText = $("p", promptMask);
    promptStart = $('[data-tut-prompt="start"]', promptMask);
    promptSkip = $('[data-tut-prompt="skip"]', promptMask);

    promptStart.addEventListener("click", function () {
      closePrompt();
      writeState("done");
      startTour();
    });
    promptSkip.addEventListener("click", function () {
      closePrompt();
      writeState("skipped");
    });
    promptMask.addEventListener("click", function (event) {
      if (event.target === promptMask) {
        closePrompt();
        writeState("skipped");
      }
    });
  }

  function showPrompt(replay) {
    if (running) return;
    ensurePrompt();
    if (replay) {
      promptTitle.textContent = "再看一遍新手教程？";
      promptText.textContent =
        "重新走一遍从登录账号到定时自动发布的完整流程，大约 2 分钟，不会改动现有内容。";
      promptSkip.textContent = "关闭";
    } else {
      promptTitle.textContent = "第一次用？花 2 分钟走一遍";
      promptText.textContent =
        "从扫码登录账号，到选题、写内容、生成配图、发布，再到定时自动发布，一次讲清楚。不想看也可以直接跳过，不影响使用。";
      promptSkip.textContent = "跳过，自己摸索";
    }
    promptMask.hidden = false;
    promptStart.focus();
  }

  function closePrompt() {
    if (promptMask) promptMask.hidden = true;
  }

  function promptIfNeeded() {
    if (readState()) return;
    // 等首屏渲染完再弹，避免和界面加载抢注意力。
    setTimeout(function () {
      showPrompt(false);
    }, 700);
  }

  /* ---------------------------------------------------------- 分步引导 */

  function ensureTour() {
    if (overlay) return;
    overlay = document.createElement("div");
    overlay.className = "tut-overlay";
    overlay.hidden = true;
    overlay.innerHTML =
      '<div class="tut-spot" hidden></div>' +
      '<div class="tut-tip" role="dialog" aria-modal="true">' +
      '<div class="tut-tip-head"><span class="tut-step"></span>' +
      '<button class="tut-close" type="button" aria-label="退出教程">×</button></div>' +
      '<h3></h3><p></p>' +
      '<div class="tut-actions">' +
      '<button class="btn ghost small" type="button" data-tut="skip">跳过教程</button>' +
      '<span class="tut-spacer"></span>' +
      '<button class="btn small" type="button" data-tut="prev">上一步</button>' +
      '<button class="btn primary small" type="button" data-tut="next">下一步</button>' +
      "</div></div>";
    document.body.appendChild(overlay);

    spot = $(".tut-spot", overlay);
    tip = $(".tut-tip", overlay);
    tipStep = $(".tut-step", overlay);
    tipTitle = $("h3", tip);
    tipText = $("p", tip);
    btnPrev = $('[data-tut="prev"]', overlay);
    btnNext = $('[data-tut="next"]', overlay);
    btnSkip = $('[data-tut="skip"]', overlay);

    btnNext.addEventListener("click", next);
    btnPrev.addEventListener("click", prev);
    btnSkip.addEventListener("click", function () {
      finishTour("skipped");
    });
    $(".tut-close", overlay).addEventListener("click", function () {
      finishTour("skipped");
    });
    overlay.addEventListener("click", function (event) {
      if (event.target === overlay && overlay.classList.contains("center")) {
        finishTour("skipped");
      }
    });
    window.addEventListener("resize", reposition);
    document.addEventListener("scroll", reposition, true);
    document.addEventListener("keydown", onKeydown);
  }

  function onKeydown(event) {
    if (!running) {
      if (promptMask && !promptMask.hidden && event.key === "Escape") {
        closePrompt();
        writeState("skipped");
      }
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      finishTour("skipped");
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      next();
    } else if (event.key === "Enter") {
      // 焦点在「下一步」按钮上时，Enter 会触发按钮原生点击，这里不要再处理一次。
      if (event.target && event.target.closest && event.target.closest(".tut-tip")) return;
      event.preventDefault();
      next();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      prev();
    }
  }

  function startTour() {
    ensureTour();
    running = true;
    index = 0;
    overlay.hidden = false;
    showStep(0);
  }

  async function showStep(target) {
    index = target;
    var step = steps[index];
    if (!step) return finishTour("done");

    tipStep.textContent = step.done
      ? "已完成"
      : step.center
        ? "准备开始"
        : "第 " + index + " / " + (steps.length - 2) + " 步";
    tipTitle.textContent = step.title;
    tipText.textContent = step.text;
    btnPrev.hidden = index === 0;
    btnSkip.hidden = !!step.done;
    btnNext.textContent = step.done ? "完成" : index === 0 ? "开始" : "下一步";

    if (step.view && typeof window.switchView === "function") {
      window.switchView(step.view);
    }
    if (step.panel) {
      var tab = document.querySelector('.studio-step[data-studio-step="' + step.panel + '"]');
      if (tab) tab.click();
    }
    await wait(90);

    var found = findTarget(step);
    if (found) {
      try {
        found.el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
      } catch (error) {
        found.el.scrollIntoView();
      }
      await wait(60);
      found = findTarget(step);
    }

    overlay.classList.toggle("center", !found);
    spot.hidden = !found;
    if (found) {
      placeSpot(found.rect);
    } else {
      tip.style.left = "";
      tip.style.top = "";
    }
    reposition();
    btnNext.focus({ preventScroll: true });
  }

  function findTarget(step) {
    if (!step.target) return null;
    var el = document.querySelector(step.target);
    if (!el) return null;
    var rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return null;
    var style = window.getComputedStyle(el);
    if (!el.offsetParent && style.position !== "fixed") return null;
    return { el: el, rect: rect };
  }

  function placeSpot(rect) {
    var pad = 6;
    spot.style.left = rect.left - pad + "px";
    spot.style.top = rect.top - pad + "px";
    spot.style.width = rect.width + pad * 2 + "px";
    spot.style.height = rect.height + pad * 2 + "px";
  }

  function reposition() {
    if (!running || !overlay || overlay.hidden) return;
    var step = steps[index];
    if (!step) return;
    if (overlay.classList.contains("center")) {
      tip.style.left = "";
      tip.style.top = "";
      return;
    }
    var found = findTarget(step);
    if (!found) {
      overlay.classList.add("center");
      spot.hidden = true;
      tip.style.left = "";
      tip.style.top = "";
      return;
    }
    placeSpot(found.rect);
    var rect = found.rect;
    var tipRect = tip.getBoundingClientRect();
    var gap = 14;
    var top = rect.bottom + gap;
    if (top + tipRect.height > window.innerHeight - 12) {
      top = rect.top - tipRect.height - gap;
    }
    top = Math.max(12, Math.min(top, window.innerHeight - tipRect.height - 12));
    var left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(12, Math.min(left, window.innerWidth - tipRect.width - 12));
    tip.style.left = Math.round(left) + "px";
    tip.style.top = Math.round(top) + "px";
  }

  function next() {
    if (!running) return;
    if (index >= steps.length - 1) return finishTour("done");
    showStep(index + 1);
  }

  function prev() {
    if (!running || index === 0) return;
    showStep(index - 1);
  }

  function finishTour(result) {
    running = false;
    if (overlay) overlay.hidden = true;
    spot && (spot.hidden = true);
    writeState(result === "done" ? "done" : "skipped");
    if (result === "done" && typeof window.switchView === "function") {
      window.switchView("home");
    }
  }

  /* ---------------------------------------------------------- 对外入口 */

  window.EchoqTutorial = {
    promptIfNeeded: promptIfNeeded,
    start: function () {
      closePrompt();
      writeState("done");
      startTour();
    },
  };

  // 右上角「?」：随时重看教程。
  document.addEventListener("click", function (event) {
    var help = event.target.closest && event.target.closest("#btn-help");
    if (!help) return;
    event.preventDefault();
    showPrompt(true);
  });
})();
