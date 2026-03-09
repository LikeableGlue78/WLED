/**
 * Precision Glow — UI Primitives Layer (primitives.js)
 *
 * Extends window.PG with visual / interaction helpers:
 *  - Router (hash-based page navigation)
 *  - Dial (SVG ring knob)
 *  - Liveview canvas rendering
 *  - Dynamic CSS variable updates (live color, glow)
 *  - Signal bars
 *  - Bottom sheets
 *
 * Assumes api.js has already defined window.PG.
 * Load order: api.js → primitives.js → inline script
 */
(function() {
  "use strict";

  var PG = window.PG || (window.PG = {});

  // =========================================================================
  // Router
  // =========================================================================

  var _currentPage = null;

  /**
   * Wire up hash-based navigation.
   * Called once from init().
   */
  PG.initRouter = function() {
    // Delegate nav clicks
    var nav = document.querySelector(".action-bar, nav");
    if (nav) {
      nav.addEventListener("click", function(e) {
        var item = e.target.closest("[data-page]");
        if (item) {
          e.preventDefault();
          PG.navigate(item.dataset.page);
        }
      });
    }

    // Also handle data-page links anywhere
    document.addEventListener("click", function(e) {
      var item = e.target.closest("a[data-page]");
      if (item) {
        e.preventDefault();
        PG.navigate(item.dataset.page);
      }
    });

    // Restore from hash or default to "home"
    var hash = (window.location.hash || "#home").replace(/^#/, "").trim() || "home";
    _navigateImmediate(hash);
  };

  /**
   * Navigate to a named page section.
   * @param {string} page - Page identifier matching [data-page] values and .page elements
   */
  PG.navigate = function(page) {
    _navigateImmediate(page);
    window.location.hash = "#" + page;
  };

  function _navigateImmediate(page) {
    if (_currentPage === page) return;
    _currentPage = page;

    // Update nav active state
    document.querySelectorAll("[data-page]").forEach(function(el) {
      var active = el.dataset.page === page;
      el.classList.toggle("action-bar__item--active", active);
      el.setAttribute("aria-current", active ? "page" : "false");
    });

    // Show/hide pages — IDs are "page-{name}", nav data-page values are "{name}"
    document.querySelectorAll(".page").forEach(function(el) {
      var pageId = el.dataset.pageId || (el.id || "").replace(/^page-/, "");
      var visible = pageId === page;
      el.classList.toggle("page--active", visible);
      el.style.display = visible ? "" : "none";
    });

    // Dispatch event so inline scripts can react
    document.dispatchEvent(new CustomEvent("pg:navigate", { detail: page }));
  }

  // =========================================================================
  // Dial — SVG ring control
  //
  // SVG structure expected:
  //   <svg viewBox="0 0 120 120">
  //     <circle class="dial__track" cx="60" cy="60" r="52" transform="rotate(135 60 60)" />
  //     <circle class="dial__fill"  cx="60" cy="60" r="52" transform="rotate(135 60 60)" />
  //   </svg>
  //   <div class="dial__label"></div>
  //
  //  Arc geometry:
  //    Circumference = 2π × 52 ≈ 326.73
  //    Sweep = 270° → fillable length = 326.73 × (270/360) ≈ 245.05
  //    Gap = 326.73 - 245.05 ≈ 81.68
  // =========================================================================

  var DIAL_R          = 52;
  var DIAL_CIRCUMF    = 2 * Math.PI * DIAL_R;          // 326.73
  var DIAL_SWEEP_DEG  = 270;
  var DIAL_ARC        = DIAL_CIRCUMF * (DIAL_SWEEP_DEG / 360); // 245.05
  var DIAL_GAP        = DIAL_CIRCUMF - DIAL_ARC;               // 81.68

  /**
   * Attach dial behaviour to an element with the SVG structure above.
   * @param {HTMLElement} el - Dial container
   * @param {Object} opts
   * @param {number} [opts.min=0]
   * @param {number} [opts.max=255]
   * @param {number} [opts.value=128]
   * @param {Function} [opts.format]    - Label formatter: fn(value) → string
   * @param {Function} [opts.onChange]  - Called continuously during drag
   * @param {Function} [opts.onRelease] - Called when pointer released
   * @returns {{ setValue: Function }}
   */
  PG.initDial = function(el, opts) {
    if (!el) return { setValue: function() {} };

    opts = opts || {};
    var min     = (opts.min     !== undefined) ? opts.min     : 0;
    var max     = (opts.max     !== undefined) ? opts.max     : 255;
    var value   = (opts.value   !== undefined) ? opts.value   : 128;
    var format  = opts.format   || function(v) { return Math.round(v); };
    var onChange  = opts.onChange  || function() {};
    var onRelease = opts.onRelease || function() {};

    var svgEl    = el.querySelector("svg");
    var trackEl  = svgEl && svgEl.querySelector(".dial-control__track");
    var fillEl   = svgEl && svgEl.querySelector(".dial-control__fill");
    var labelEl  = el.querySelector(".dial-control__value, .dial-control__label");

    // Set track static dasharray
    if (trackEl) {
      trackEl.style.strokeDasharray  = DIAL_ARC + " " + DIAL_GAP;
      trackEl.style.strokeDashoffset = "0";
    }

    function _setValue(v, silent) {
      v = Math.min(max, Math.max(min, v));
      value = v;

      var fraction = (max > min) ? (v - min) / (max - min) : 0;
      var filled   = fraction * DIAL_ARC;
      var empty    = DIAL_CIRCUMF - filled;

      if (fillEl) {
        fillEl.style.strokeDasharray  = filled.toFixed(2) + " " + empty.toFixed(2);
        // Offset so the fill starts from the track's start position
        fillEl.style.strokeDashoffset = "0";
      }

      if (labelEl) labelEl.textContent = format(v);
      if (!silent) onChange(v);
    }

    // Initial render
    _setValue(value, true);

    // Pointer / touch interaction
    var dragging    = false;
    var startAngle  = 0;
    var startValue  = 0;

    function _getAngleFromCenter(x, y) {
      var rect = svgEl.getBoundingClientRect();
      var cx   = rect.left + rect.width  / 2;
      var cy   = rect.top  + rect.height / 2;
      // Angle in degrees, 0° = top, clockwise
      return (Math.atan2(x - cx, -(y - cy)) * 180) / Math.PI;
    }

    function _angleToValue(angle) {
      // Dial goes from -135° (8 o'clock) to +135° (4 o'clock) = 270° range
      var clamped = Math.min(135, Math.max(-135, angle));
      return min + ((clamped + 135) / 270) * (max - min);
    }

    function _onPointerDown(e) {
      if (e.button && e.button !== 0) return;
      dragging   = true;
      var pt = _getEventPoint(e);
      startAngle = _getAngleFromCenter(pt.x, pt.y);
      startValue = value;
      el.classList.add("dial-control--active");
      svgEl.setPointerCapture && svgEl.setPointerCapture(e.pointerId);
      e.preventDefault();
    }

    function _onPointerMove(e) {
      if (!dragging) return;
      var pt     = _getEventPoint(e);
      var angle  = _getAngleFromCenter(pt.x, pt.y);
      var delta  = angle - startAngle;
      // Clamp delta to avoid wrap-around confusion
      if (delta > 135)  delta -= 270;
      if (delta < -135) delta += 270;
      var newVal = startValue + (delta / 270) * (max - min);
      _setValue(newVal, false);
      e.preventDefault();
    }

    function _onPointerUp() {
      if (!dragging) return;
      dragging = false;
      el.classList.remove("dial-control--active");
      onRelease(value);
    }

    function _getEventPoint(e) {
      if (e.touches && e.touches.length) return { x: e.touches[0].clientX, y: e.touches[0].clientY };
      return { x: e.clientX, y: e.clientY };
    }

    // Use pointer events if available, fall back to mouse/touch
    if (window.PointerEvent) {
      svgEl.addEventListener("pointerdown",  _onPointerDown,  { passive: false });
      window.addEventListener("pointermove", _onPointerMove,  { passive: false });
      window.addEventListener("pointerup",   _onPointerUp);
    } else {
      svgEl.addEventListener("mousedown",  _onPointerDown);
      window.addEventListener("mousemove", _onPointerMove);
      window.addEventListener("mouseup",   _onPointerUp);
      svgEl.addEventListener("touchstart", _onPointerDown, { passive: false });
      window.addEventListener("touchmove", _onPointerMove, { passive: false });
      window.addEventListener("touchend",  _onPointerUp);
    }

    return {
      setValue: function(v) { _setValue(v, true); }
    };
  };

  // =========================================================================
  // Hero canvas / liveview
  // =========================================================================

  var _heroCanvas = null;

  /**
   * Store reference to the hero liveview canvas.
   * @param {HTMLCanvasElement} el
   */
  PG.initHeroCanvas = function(el) {
    _heroCanvas = el;
  };

  /**
   * Render segment data to the hero canvas.
   * Used for state-based color display when no live binary frames arrive.
   * @param {Array} seg - state.seg array
   */
  PG.renderSegments = function(seg) {
    if (!_heroCanvas || !seg || !seg.length) return;
    var ctx  = _heroCanvas.getContext("2d");
    var w    = _heroCanvas.offsetWidth  || _heroCanvas.width  || 300;
    var h    = _heroCanvas.offsetHeight || _heroCanvas.height || 150;
    if (_heroCanvas.width !== w || _heroCanvas.height !== h) {
      _heroCanvas.width  = w;
      _heroCanvas.height = h;
    }

    // Use primary segment color
    var col = (seg[0] && seg[0].col && seg[0].col[0]) ? seg[0].col[0] : [255, 160, 0];
    var r   = col[0] || 0;
    var g   = col[1] || 0;
    var b   = col[2] || 0;

    var grad = ctx.createRadialGradient(w/2, h/2, 0, w/2, h/2, w/2);
    grad.addColorStop(0, "rgba(" + r + "," + g + "," + b + ",1)");
    grad.addColorStop(0.5, "rgba(" + r + "," + g + "," + b + ",0.6)");
    grad.addColorStop(1, "rgba(" + r + "," + g + "," + b + ",0)");

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  };

  /**
   * Handle a raw liveview binary frame from the WebSocket.
   * WLED liveview format: [type(1), count_hi(1), count_lo(1), R, G, B, ...]
   * @param {ArrayBuffer} buf
   */
  PG._onLiveviewFrame = function(buf) {
    if (!_heroCanvas) return;
    var raw = new Uint8Array(buf);
    if (raw.length < 4) return; // need header + at least 1 LED

    // Skip 3-byte header: [type, count_hi, count_lo]
    var n    = (raw[1] << 8) | raw[2];
    var data = raw.subarray(3);
    if (n < 1 || data.length < n * 3) return;

    var ctx = _heroCanvas.getContext("2d");
    var w   = _heroCanvas.offsetWidth  || _heroCanvas.width  || 300;
    var h   = _heroCanvas.offsetHeight || _heroCanvas.height || 150;
    if (_heroCanvas.width !== w || _heroCanvas.height !== h) {
      _heroCanvas.width  = w;
      _heroCanvas.height = h;
    }

    ctx.clearRect(0, 0, w, h);

    // Draw LEDs as a horizontal strip
    var pixW = Math.max(1, w / n);
    for (var i = 0; i < n; i++) {
      var ri = data[i * 3 + 0];
      var gi = data[i * 3 + 1];
      var bi = data[i * 3 + 2];
      ctx.fillStyle = "rgb(" + ri + "," + gi + "," + bi + ")";
      ctx.fillRect(Math.round(i * pixW), 0, Math.ceil(pixW), h);
    }

    // Extract dominant (average) color for liveview CSS vars
    var sumR = 0, sumG = 0, sumB = 0;
    for (var j = 0; j < n; j++) {
      sumR += data[j * 3];
      sumG += data[j * 3 + 1];
      sumB += data[j * 3 + 2];
    }
    _setLiveColorRgb(Math.round(sumR / n), Math.round(sumG / n), Math.round(sumB / n));
  };

  // =========================================================================
  // Live color CSS variables
  // =========================================================================

  /**
   * Extract dominant color from segment data and update CSS custom properties.
   * @param {Array} seg - state.seg array
   */
  PG.updateLiveColor = function(seg) {
    if (!seg || !seg.length) return;
    var col = (seg[0] && seg[0].col && seg[0].col[0]) ? seg[0].col[0] : [255, 160, 0];
    _setLiveColorRgb(col[0] || 0, col[1] || 0, col[2] || 0);
  };

  function _setLiveColorRgb(r, g, b) {
    var root = document.documentElement;
    root.style.setProperty("--live-color-rgb", r + "," + g + "," + b);
  }

  // =========================================================================
  // Glow intensity
  // =========================================================================

  /**
   * Compute and apply glow intensity based on brightness and power.
   * @param {number} bri - Brightness 0-255
   * @param {boolean} on  - Power state
   */
  PG.updateGlowIntensity = function(bri, on) {
    var intensity = (on && bri > 0) ? (bri / 255) : 0;
    document.documentElement.style.setProperty("--glow-intensity", intensity.toFixed(3));
  };

  // =========================================================================
  // Signal bars
  // =========================================================================

  /**
   * Update signal-bar UI element.
   * @param {HTMLElement} el     - Container with 4 .home-device__signal-bar children
   * @param {number}      signal - Signal strength 0-100 (or -100..0 in RSSI convention)
   */
  PG.renderSignalBars = function(el, signal) {
    if (!el) return;
    // Convert RSSI (negative dBm, typically -30 to -90) to 0-100 percentage
    var pct;
    if (signal < 0) {
      // RSSI: -30 = excellent, -90 = terrible
      pct = Math.max(0, Math.min(100, (signal + 90) / 60 * 100));
    } else {
      pct = signal;
    }

    var bars = el.querySelectorAll(".home-device__signal-bar");
    if (!bars.length) return;

    // 4-bar thresholds: 25%, 50%, 75%, 100%
    var thresholds = [25, 50, 75, 100];
    bars.forEach(function(bar, i) {
      var active = pct >= thresholds[i];
      bar.classList.toggle("home-device__signal-bar--active", active);
    });
  };

  // =========================================================================
  // Bottom sheets
  // =========================================================================

  /**
   * Open a bottom sheet element.
   * Wires backdrop and close button event listeners on first call.
   * @param {HTMLElement} el - .bottom-sheet element
   */
  PG.openSheet = function(el) {
    if (!el) return;
    if (!el._pgSheetInit) {
      el._pgSheetInit = true;
      // Close on backdrop click
      el.addEventListener("click", function(e) {
        if (e.target === el) PG.closeSheet(el);
      });
      // Close button
      var closeBtn = el.querySelector(".bottom-sheet__close, [data-action='close']");
      if (closeBtn) {
        closeBtn.addEventListener("click", function() { PG.closeSheet(el); });
      }
    }
    el.classList.add("bottom-sheet--open");
    // Prevent body scroll
    document.body.style.overflow = "hidden";
  };

  /**
   * Close a bottom sheet element.
   * @param {HTMLElement} el - .bottom-sheet element
   */
  PG.closeSheet = function(el) {
    if (!el) return;
    el.classList.remove("bottom-sheet--open");
    // Check if any sheets are still open before restoring scroll
    if (!document.querySelector(".bottom-sheet--open")) {
      document.body.style.overflow = "";
    }
  };

})();
