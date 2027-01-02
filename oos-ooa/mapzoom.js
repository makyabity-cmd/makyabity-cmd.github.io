/* マップの拡大・縮小。拡大しても印（アイテムなど）と文字の大きさは変えない */
(function () {
  "use strict";
  var MAX = 8, STEP = 1.5;
  var MAPS = "figure.map > svg, .cmapbody svg, svg.seachart";
  var LABEL = ".exl, .lb, .rl, .gl";
  var MARK = "a, .tmk, .lkm, .ent, .dr-bw, .swm, .mk, .mc, .mg, .mgs, .mh, .mf, .me, .mq, .mshop, " + LABEL;
  var coarse = window.matchMedia && matchMedia("(pointer:coarse)").matches;
  var en = /^en/i.test(document.documentElement.lang || "");
  var T = en ? {
    grp: "Map zoom", hint: coarse ? "Pinch to zoom, drag to move" : "Scroll the wheel on the map to zoom, drag to move",
    out: "Zoom out", inn: "Zoom in", reset: "Reset"
  } : {
    grp: "マップの拡大・縮小", hint: coarse ? "2本指で拡大・縮小、1本指で動かせます" : "マップの上でホイールを回すと拡大・縮小、ドラッグで動かせます",
    out: "縮小", inn: "拡大", reset: "元に戻す"
  };
  var css = ".zmbar{display:flex;flex-wrap:wrap;align-items:center;gap:6px;justify-content:flex-end;margin:2px 0 6px;font-size:13px;font-weight:400;color:var(--muted,#666)}" +
    ".zmbar button{min-width:40px;min-height:36px;padding:0 10px;font:inherit;font-size:16px;font-weight:700;line-height:1;color:inherit;background:var(--chip,#eee);border:1px solid var(--line,#ccc);border-radius:8px;cursor:pointer}" +
    ".zmbar button.zr{font-size:13px;font-weight:400}" +
    ".zmbar button:disabled{opacity:.45;cursor:default}" +
    ".zmbar button:focus-visible{outline:2px solid var(--accent,#2a6);outline-offset:2px}" +
    ".zmbar .zp{min-width:3.2em;text-align:right;font-variant-numeric:tabular-nums}" +
    ".zmbar .zh{margin-right:auto}" +
    ".zmbar .zb{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}" +
    "svg[data-zm]{touch-action:pan-x pan-y}" +
    "svg.zin .gl{paint-order:stroke;stroke:#fff;stroke-width:4px;stroke-linejoin:round}" +
    "svg.zin{cursor:grab}svg.zdrag{cursor:grabbing;user-select:none;-webkit-user-select:none}" +
    ".lkm[data-lk]{cursor:pointer}.lkm[data-lk]:hover circle{stroke-width:2.6}.lkring{fill:none!important;stroke:#e0002a!important;stroke-width:3!important;stroke-dasharray:none!important;pointer-events:none;animation:lkp .6s ease-in-out infinite alternate}@keyframes lkp{from{opacity:1}to{opacity:.25}}@media (prefers-reduced-motion:reduce){.lkring{animation:none}}" +
    "@media print{.zmbar{display:none}}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  var LIVE = [], SAVED = {};

  function init(svg) {
    if (svg.parentNode && svg.parentNode.closest && svg.parentNode.closest("svg")) { svg.setAttribute("data-zm", "0"); return; }
    var vb = (svg.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number);
    if (vb.length !== 4 || !(vb[2] > 0) || !(vb[3] > 0)) { svg.setAttribute("data-zm", "0"); return; }
    svg.setAttribute("data-zm", "1");
    var Z = { x0: vb[0], y0: vb[1], w0: vb[2], h0: vb[3], x: vb[0], y: vb[1], w: vb[2], h: vb[3] };
    /* 作り直されたマップでも拡大したままにする */
    var base = (svg.getAttribute("aria-label") || "") + "|" + vb.join(" ") + "|" + (svg.getAttribute("data-mi") || ""), n = 0;
    for (var i = 0; i < LIVE.length; i++) if (LIVE[i].svg.isConnected && LIVE[i].base === base) n++;
    var key = base + "|" + n, sv = SAVED[key];
    if (sv) { Z.x = sv.x; Z.y = sv.y; Z.w = sv.w; }

    var bar = document.createElement("div"); bar.className = "zmbar"; bar.setAttribute("role", "group"); bar.setAttribute("aria-label", T.grp);
    bar.innerHTML = '<span class="zh">' + T.hint + '</span><span class="zb"><button type="button" class="zo" aria-label="' + T.out + '">−</button><span class="zp" aria-live="polite">100%</span>' +
      '<button type="button" class="zi" aria-label="' + T.inn + '">＋</button><button type="button" class="zr">' + T.reset + '</button></span>';
    svg.parentNode.insertBefore(bar, svg);
    var bo = bar.querySelector(".zo"), bi = bar.querySelector(".zi"), br = bar.querySelector(".zr"), lp = bar.querySelector(".zp");
    var GLM = null, touched = false, nomark = svg.classList.contains("seachart"), small = coarse && Math.min(window.innerWidth, window.innerHeight) < 600;

    /* 印は拡大しない（スマホでは押しやすいように1.5倍までは一緒に大きくする） */
    function marks() {
      if (nomark) return;
      var one = Z.w >= Z.w0 - 1e-6;
      if (one && !touched) return;
      var z = Z.w0 / Z.w, k = 1 / z;
      if (small) k = Math.min(1, 1.5 / z);
      if (k > 0.999) k = 1;
      var l = svg.querySelectorAll(MARK);
      for (var i = 0; i < l.length; i++) {
        var el = l[i], up = el.parentNode && el.parentNode.closest ? el.parentNode.closest(MARK) : null;
        if (up && svg.contains(up)) continue;
        if (el._zskip) continue;
        if (el._zo === undefined) el._zo = el.getAttribute("transform") || "";
        if (!el._zc) {
          var b; try { b = el.getBBox(); } catch (e) { b = null; }
          if (!b || (!b.width && !b.height)) continue;
          if (Math.max(b.width, b.height) > (el.matches(LABEL) ? 0.5 : 0.1) * Math.max(Z.w0, Z.h0)) { el._zskip = true; continue; }
          el._zc = [b.x + b.width / 2, b.y + b.height / 2];
        }
        /* マス目の見出し（A・B…と数字）は、拡大しても上と左のふちに残す */
        var tx = el._zc[0], ty = el._zc[1];
        if (el._gh === undefined) el._gh = (!el._zo && el.parentNode === svg && el.matches(".gl")) ? 1 : 0;
        if (el._gh) {
          if (GLM === null) {
            GLM = { x: Infinity, y: Infinity };
            var gl = svg.querySelectorAll(".gl");
            for (var j = 0; j < gl.length; j++) { var gb; try { gb = gl[j].getBBox(); } catch (e2) { gb = null; } if (!gb) continue; GLM.x = Math.min(GLM.x, gb.x + gb.width / 2); GLM.y = Math.min(GLM.y, gb.y + gb.height / 2); }
          }
          if (el._gk === undefined) { el._gk = Math.abs(ty - GLM.y) < 3 ? "c" : (Math.abs(tx - GLM.x) < 3 ? "r" : ""); if (el._gk) svg.appendChild(el); }
          if (el._gk === "c") ty = Z.y + (el._zc[1] - Z.y0) * (Z.w / Z.w0);
          else if (el._gk === "r") tx = Z.x + (el._zc[0] - Z.x0) * (Z.w / Z.w0);
          if (el._gk) {
            var kk = Z.w / Z.w0;
            if (kk > 0.999) el.removeAttribute("transform");
            else el.setAttribute("transform", "translate(" + tx + " " + ty + ") scale(" + kk + ") translate(" + (-el._zc[0]) + " " + (-el._zc[1]) + ")");
            continue;
          }
        }
        if (k === 1) { if (el._zo) el.setAttribute("transform", el._zo); else el.removeAttribute("transform"); }
        else el.setAttribute("transform", (el._zo ? el._zo + " " : "") + "translate(" + el._zc[0] + " " + el._zc[1] + ") scale(" + k + ") translate(" + (-el._zc[0]) + " " + (-el._zc[1]) + ")");
      }
      touched = !one;
    }
    function apply(user) {
      Z.w = Math.min(Z.w0, Math.max(Z.w0 / MAX, Z.w)); Z.h = Z.w * Z.h0 / Z.w0;
      Z.x = Math.min(Z.x0 + Z.w0 - Z.w, Math.max(Z.x0, Z.x)); Z.y = Math.min(Z.y0 + Z.h0 - Z.h, Math.max(Z.y0, Z.y));
      var one = Z.w >= Z.w0 - 1e-6;
      if (one) { Z.x = Z.x0; Z.y = Z.y0; Z.w = Z.w0; Z.h = Z.h0; }
      svg.setAttribute("viewBox", Z.x + " " + Z.y + " " + Z.w + " " + Z.h);
      svg.classList.toggle("zin", !one);
      lp.textContent = Math.round(Z.w0 / Z.w * 100) + "%";
      bo.disabled = br.disabled = one; bi.disabled = Z.w <= Z.w0 / MAX + 1e-6;
      marks();
      if (one) delete SAVED[key]; else SAVED[key] = { x: Z.x, y: Z.y, w: Z.w };
      if (user && typeof window.closePop === "function") { try { window.closePop(); } catch (e) { } }
    }
    function pt(cx, cy) { var m = svg.getScreenCTM(); if (!m) return null; var p = svg.createSVGPoint(); p.x = cx; p.y = cy; return p.matrixTransform(m.inverse()); }
    function zoomAt(f, cx, cy) {
      var p = (cx === undefined) ? null : pt(cx, cy); if (!p) p = { x: Z.x + Z.w / 2, y: Z.y + Z.h / 2 };
      var nw = Math.min(Z.w0, Math.max(Z.w0 / MAX, Z.w / f)), k = nw / Z.w;
      Z.x = p.x - (p.x - Z.x) * k; Z.y = p.y - (p.y - Z.y) * k; Z.w = nw; apply(true);
    }
    bi.addEventListener("click", function () { zoomAt(STEP); });
    bo.addEventListener("click", function () { zoomAt(1 / STEP); });
    br.addEventListener("click", function () { Z.w = Z.w0; apply(true); });

    svg.addEventListener("wheel", function (e) {
      if (!e.deltaY) return;
      /* いちばん引いた状態でさらに引く向きは、ページのスクロールにまかせる */
      if (e.deltaY > 0 && Z.w >= Z.w0 - 1e-6) return;
      e.preventDefault();
      var pinch = e.ctrlKey || e.metaKey;
      zoomAt(Math.exp(-e.deltaY * (e.deltaMode ? 0.06 : (pinch ? 0.01 : 0.002))), e.clientX, e.clientY);
    }, { passive: false });

    /* マウス・ペン：拡大中はドラッグで動かす */
    var md = null, dragged = false;
    svg.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "touch" || e.button !== 0 || Z.w >= Z.w0) return;
      var m = svg.getScreenCTM(); if (!m) return;
      md = { id: e.pointerId, cx: e.clientX, cy: e.clientY, x: Z.x, y: Z.y, s: m.a, on: false }; dragged = false;
    });
    svg.addEventListener("pointermove", function (e) {
      if (!md || e.pointerId !== md.id) return;
      var dx = e.clientX - md.cx, dy = e.clientY - md.cy;
      if (!md.on) { if (Math.abs(dx) + Math.abs(dy) < 5) return; md.on = true; dragged = true; svg.classList.add("zdrag"); try { svg.setPointerCapture(md.id); } catch (er) { } }
      Z.x = md.x - dx / md.s; Z.y = md.y - dy / md.s; apply(true);
    });
    function mup(e) { if (!md || e.pointerId !== md.id) return; if (md.on) { svg.classList.remove("zdrag"); try { svg.releasePointerCapture(md.id); } catch (er) { } } md = null; }
    svg.addEventListener("dragstart", function (e) { if (Z.w < Z.w0) e.preventDefault(); });
    svg.addEventListener("pointerup", mup); svg.addEventListener("pointercancel", mup);
    svg.addEventListener("click", function (e) { if (dragged) { dragged = false; e.stopPropagation(); e.preventDefault(); } }, true);

    /* タッチ：2本指で拡大・縮小、拡大中は1本指で動かす */
    var tg = null;
    function dist(a, b) { return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); }
    svg.addEventListener("touchstart", function (e) {
      var m = svg.getScreenCTM(); if (!m) return;
      if (e.touches.length === 2) {
        var a = e.touches[0], b = e.touches[1], cx = (a.clientX + b.clientX) / 2, cy = (a.clientY + b.clientY) / 2;
        tg = { k: 2, d: dist(a, b) || 1, w: Z.w, p: pt(cx, cy), s: m.a, cl: m.a * Z.x + m.e, ct: m.d * Z.y + m.f }; e.preventDefault();
      } else if (e.touches.length === 1 && Z.w < Z.w0) {
        tg = { k: 1, cx: e.touches[0].clientX, cy: e.touches[0].clientY, x: Z.x, y: Z.y, s: m.a, mode: "" };
      } else tg = null;
    }, { passive: false });
    svg.addEventListener("touchmove", function (e) {
      if (!tg) return;
      if (tg.k === 2 && e.touches.length === 2) {
        e.preventDefault();
        var a = e.touches[0], b = e.touches[1], cx = (a.clientX + b.clientX) / 2, cy = (a.clientY + b.clientY) / 2;
        Z.w = Math.min(Z.w0, Math.max(Z.w0 / MAX, tg.w * tg.d / (dist(a, b) || 1)));
        /* はじめに指の間にあった場所が、今の指の間に来るようにする */
        var s = tg.s * tg.w / Z.w;
        Z.x = tg.p.x - (cx - tg.cl) / s; Z.y = tg.p.y - (cy - tg.ct) / s; apply(true);
      } else if (tg.k === 1 && e.touches.length === 1) {
        var dx = e.touches[0].clientX - tg.cx, dy = e.touches[0].clientY - tg.cy;
        if (!tg.mode) {
          if (Math.abs(dx) + Math.abs(dy) < 4) return;
          var vert = Math.abs(dy) > Math.abs(dx) * 1.5, top = Z.y <= Z.y0 + 1e-6, bot = Z.y + Z.h >= Z.y0 + Z.h0 - 1e-6;
          tg.mode = (vert && ((dy > 0 && top) || (dy < 0 && bot))) ? "page" : "pan";
        }
        if (tg.mode !== "pan") return;
        if (e.cancelable) e.preventDefault();
        Z.x = tg.x - dx / tg.s; Z.y = tg.y - dy / tg.s; apply(true);
      }
    }, { passive: false });
    function tend(e) { if (e.touches.length === 0) tg = null; else if (tg && tg.k === 2) tg = null; }
    svg.addEventListener("touchend", tend); svg.addEventListener("touchcancel", tend);
    svg.addEventListener("gesturestart", function (e) { e.preventDefault(); });

    /* 拡大中なら、指定した場所が真ん中に来るように動かす */
    svg._zmCenter = function (x, y) { if (Z.w < Z.w0 - 1e-6) { Z.x = x - Z.w / 2; Z.y = y - Z.h / 2; apply(); } };
    LIVE.push({ svg: svg, base: base, marks: marks, zoomed: function () { return Z.w < Z.w0 - 1e-6; } });
    apply();
  }

  /* 記号の相手の場所を見せて光らせる */
  window.lkmShow = function (el) {
    if (!el) return;
    scan();
    var svg = el.closest("svg"), c = el.querySelector(".lkm circle, .ent rect") || el.querySelector("circle,rect");
    if (!svg || !c) { el.scrollIntoView({ block: "center", behavior: "smooth" }); return; }
    var b = c.getBBox(), cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    if (svg._zmCenter) svg._zmCenter(cx, cy);
    var r = el.getBoundingClientRect();
    if (r.top < 70 || r.bottom > window.innerHeight - 20 || r.left < 0 || r.right > window.innerWidth) el.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
    var old = document.querySelectorAll(".lkring"); for (var i = 0; i < old.length; i++) old[i].remove();
    var g = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    g.setAttribute("class", "lkring"); g.setAttribute("cx", cx); g.setAttribute("cy", cy); g.setAttribute("r", 11);
    el.appendChild(g); setTimeout(function () { g.remove(); }, 4000);
  };
  var queued = false;
  function scan() {
    queued = false;
    var l = document.querySelectorAll(MAPS), i;
    for (i = 0; i < l.length; i++) if (!l[i].hasAttribute("data-zm")) init(l[i]);
    for (i = LIVE.length - 1; i >= 0; i--) { if (!LIVE[i].svg.isConnected) LIVE.splice(i, 1); else if (LIVE[i].zoomed()) LIVE[i].marks(); }
  }
  function queue() { if (!queued) { queued = true; (window.requestAnimationFrame || setTimeout)(scan); } }
  function start() {
    scan();
    if (window.MutationObserver) new MutationObserver(queue).observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", queue);
    document.addEventListener("toggle", queue, true);
    document.addEventListener("click", function () { setTimeout(queue, 0); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
/* ゲーム切り替えに神々のトライフォースを足す */
(function(){var c=document.currentScript,b=c?new URL("../alttp/",c.src).href:"/alttp/";function f(){var g=document.querySelector(".gameswitch");if(!g||g.querySelector('a[href*="alttp/"]'))return;var s=[].filter.call(g.querySelectorAll("a"),function(a){return !a.hasAttribute("aria-current")}).pop();if(!s)return;var e=document.documentElement.lang==="en",a=s.cloneNode(false);a.href=b+(e?"en/":"")+"index.html";a.textContent=e?"A Link to the Past":"神々のトライフォース";g.appendChild(a)}if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",f);else f()})();

/* 上の「ほかのゲーム」に夢をみる島を足す（HTMLに無いページだけ） */
(function () {
  var g = document.querySelector(".gameswitch"); if (!g) return;
  var L = [].slice.call(g.querySelectorAll("a")), t, i, h;
  for (i = 0; i < L.length; i++) { h = L[i].getAttribute("href") || ""; if (/(^|\/)la\//.test(h)) return; if (/(^|\/)tww\//.test(h)) t = L[i]; }
  if (!t) return;
  var o = L.filter(function (a) { return !a.hasAttribute("aria-current"); })[0], a = document.createElement("a");
  a.style.cssText = o.style.cssText; a.href = t.getAttribute("href").replace("tww/", "la/");
  a.textContent = /^en/i.test(document.documentElement.lang || "") ? "Link's Awakening" : "夢をみる島";
  g.appendChild(a);
})();

/* 上のタブに夢をみる島（Switch）を足す（HTMLに無いページだけ） */
(function () {
  var c = document.currentScript; if (!c) return;
  var en = /^en/i.test(document.documentElement.lang || "");
  var u = new URL(en ? "../la-switch/en/index.html" : "../la-switch/index.html", c.src).href;
  function f() {
    var g = document.querySelector(".gameswitch"); if (!g || g.querySelector('a[href*="la-switch/"]')) return;
    var L = [].slice.call(g.querySelectorAll("a")), o = L.filter(function (a) { return !a.hasAttribute("aria-current"); })[0], i, a;
    for (i = 0; i < L.length; i++) { if (L[i].textContent === "夢をみる島") L[i].textContent = "夢をみる島（GB・DX）"; if (L[i].textContent === "Link's Awakening") L[i].textContent = "Link's Awakening (GB/DX)"; }
    a = document.createElement("a"); a.style.cssText = o.style.cssText; a.href = u; a.textContent = en ? "Link's Awakening (Switch)" : "夢をみる島（Switch）"; g.appendChild(a);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", f); else f();
})();
