/**
 * Precision Glow — WLED API Layer (api.js)
 *
 * Provides the window.PG namespace with:
 *  - WLED JSON API access (HTTP + WebSocket)
 *  - State management and event callbacks
 *  - Capability detection helpers
 *  - Node discovery
 *
 * Load order: api.js → primitives.js → inline script
 */
(function() {
  "use strict";

  // =========================================================================
  // Internal state
  // =========================================================================
  var _state   = {};    // Current WLED state
  var _info    = {};    // Current WLED info

  var _effects  = [];   // [{id, name}] array
  var _palettes = [];   // [{id, name}] array
  var _fxdata   = {};   // {index: "fxdata string"} map
  var _presets  = {};   // {id: preset} map
  var _nodes    = [];   // [{name, ip, type, vid}] array
  var _palxData = null; // Palette gradient data from /json/palx

  var _connState = "disconnected";
  var _ws       = null;
  var _wsRetryTimer = null;
  var _wsRetryDelay = 1000;
  var _wsAlive  = false;
  var _listsReady = false;

  // Callback queues
  var _onStateCbs      = [];
  var _onInfoCbs       = [];
  var _onListsReadyCbs = [];
  var _onConnectCbs    = [];
  var _onDisconnectCbs = [];
  var _onConnStateCbs  = [];

  // =========================================================================
  // Helpers
  // =========================================================================
  function _each(arr, fn) { for (var i = 0; i < arr.length; i++) { try { fn(arr[i]); } catch(e) {} } }

  function _setConnState(s) {
    if (_connState === s) return;
    _connState = s;
    _each(_onConnStateCbs, function(cb) { cb(s); });
    if (s === "connected") _each(_onConnectCbs, function(cb) { cb(); });
    if (s === "disconnected" || s === "error") _each(_onDisconnectCbs, function(cb) { cb(); });
  }

  function _dispatchState() {
    _each(_onStateCbs, function(cb) { cb(_state); });
  }

  function _dispatchInfo() {
    _each(_onInfoCbs, function(cb) { cb(_info); });
  }

  function _dispatchListsReady() {
    if (_listsReady) return;
    _listsReady = true;
    _each(_onListsReadyCbs, function(cb) { cb(); });
  }

  function _getWsURL() {
    var proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    return proto + "//" + window.location.host + "/ws";
  }

  // =========================================================================
  // WebSocket connection management
  // =========================================================================
  function _wsConnect() {
    if (_ws && (_ws.readyState === WebSocket.OPEN || _ws.readyState === WebSocket.CONNECTING)) return;

    _setConnState("connecting");

    var ws;
    try {
      ws = new WebSocket(_getWsURL());
    } catch(e) {
      _setConnState("error");
      _scheduleWsRetry();
      return;
    }

    ws.binaryType = "arraybuffer";

    ws.onopen = function() {
      _ws = ws;
      _wsRetryDelay = 1000;
      _wsAlive = true;
      _setConnState("connected");
    };

    ws.onmessage = function(e) {
      _wsAlive = true;
      if (typeof e.data === "string") {
        _handleWsMessage(e.data);
      } else if (e.data instanceof ArrayBuffer) {
        // WLED liveview binary frame — forward to primitives.js renderer
        if (typeof PG._onLiveviewFrame === "function") PG._onLiveviewFrame(e.data);
      }
    };

    ws.onerror = function() {
      // onerror is followed by onclose — handle in onclose
    };

    ws.onclose = function() {
      _ws = null;
      _wsAlive = false;
      _setConnState("disconnected");
      _scheduleWsRetry();
    };

    _ws = ws;
  }

  function _scheduleWsRetry() {
    clearTimeout(_wsRetryTimer);
    _wsRetryTimer = setTimeout(function() {
      _wsRetryTimer = null;
      _wsConnect();
    }, Math.min(_wsRetryDelay, 15000));
    _wsRetryDelay = Math.min(_wsRetryDelay * 1.5, 15000);
  }

  function _handleWsMessage(text) {
    var obj;
    try { obj = JSON.parse(text); } catch(e) { return; }

    var changed = false;
    if (obj.state) {
      _deepMerge(_state, obj.state);
      changed = true;
    }
    if (obj.info) {
      _deepMerge(_info, obj.info);
    }
    if (changed) _dispatchState();
    if (obj.info) _dispatchInfo();
  }

  function _deepMerge(target, src) {
    for (var k in src) {
      if (!src.hasOwnProperty(k)) continue;
      if (src[k] !== null && typeof src[k] === "object" && !Array.isArray(src[k]) && target[k] && typeof target[k] === "object") {
        _deepMerge(target[k], src[k]);
      } else {
        target[k] = src[k];
      }
    }
  }

  // =========================================================================
  // Initial data fetch
  // =========================================================================
  function _loadInitialData() {
    var base = window.location.protocol + "//" + window.location.host;

    // Fetch effects, palettes, fxdata, presets, state+info in parallel
    var fetches = [
      fetch(base + "/json/eff").then(function(r) { return r.ok ? r.json() : Promise.reject("eff"); }),
      fetch(base + "/json/pal").then(function(r) { return r.ok ? r.json() : Promise.reject("pal"); }),
      fetch(base + "/json/fxdata").then(function(r) { return r.ok ? r.json() : Promise.reject("fxdata"); }),
      fetch(base + "/presets.json").then(function(r) { return r.ok ? r.json() : Promise.reject("presets"); }),
    ];

    // These run in parallel, all must finish before dispatching
    fetches.forEach(function(p, i) {
      p.then(function(data) {
        switch(i) {
          case 0:
            _effects = Array.isArray(data) ? data.map(function(name, idx) {
              return { id: idx, name: name || ("Effect " + idx) };
            }) : [];
            break;
          case 1:
            _palettes = Array.isArray(data) ? data.map(function(name, idx) {
              return { id: idx, name: name || ("Palette " + idx) };
            }) : [];
            break;
          case 2:
            // fxdata is an array of strings indexed by effect id
            if (Array.isArray(data)) {
              _fxdata = {};
              for (var j = 0; j < data.length; j++) { _fxdata[j] = data[j]; }
            } else {
              _fxdata = data || {};
            }
            break;
          case 3:
            _presets = (data && typeof data === "object" && !Array.isArray(data)) ? data : {};
            break;
        }
      }).catch(function() {
        // partial failure is acceptable; lists will be empty
      });
    });

    // After all fetches settle, dispatch listsReady
    Promise.all(fetches.map(function(p) { return p.catch(function() {}); })).then(function() {
      _dispatchListsReady();
    });
  }

  // =========================================================================
  // Public API — PG namespace
  // =========================================================================
  var PG = {

    // -----------------------------------------------------------------------
    // Lifecycle
    // -----------------------------------------------------------------------

    /** Bootstrap: connect WebSocket and fetch initial data */
    init: function() {
      _loadInitialData();
      _wsConnect();
    },

    // -----------------------------------------------------------------------
    // Data access
    // -----------------------------------------------------------------------

    /** Current live state object */
    get state() { return _state; },

    /** Current live info object */
    get info() { return _info; },

    /** [{id, name}] effects array */
    effects: function() { return _effects; },

    /** [{id, name}] palettes array */
    palettes: function() { return _palettes; },

    /** {index: fxdata_string} fxdata map */
    fxdata: function() { return _fxdata; },

    /** {id: preset} presets map */
    presets: function() { return _presets; },

    /** [{name, ip, type, vid}] discovered nodes */
    nodes: function() { return _nodes; },

    // -----------------------------------------------------------------------
    // Commands
    // -----------------------------------------------------------------------

    /**
     * POST JSON to /json/state (or /json if no body).
     * @param {Object} [obj] - State command to send
     */
    requestJson: function(obj) {
      if (!obj) return;
      var url = window.location.protocol + "//" + window.location.host + "/json/state";
      return fetch(url, {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify(obj)
      }).then(function(res) {
        return res.ok ? res.json() : Promise.reject();
      }).then(function(data) {
        if (data.state) { _deepMerge(_state, data.state); _dispatchState(); }
        if (data.info)  { _deepMerge(_info,  data.info);  _dispatchInfo(); }
        return data;
      }).catch(function() {});
    },

    /**
     * Apply a state command directly (also POSTs to device).
     * Alias for requestJson for internal use.
     */
    applyCommand: function(obj) {
      return PG.requestJson(obj);
    },

    // -----------------------------------------------------------------------
    // Node discovery
    // -----------------------------------------------------------------------

    /** Fetch /json/nodes from device and return [{name, ip, type, vid}] */
    fetchNodes: function() {
      var url = window.location.protocol + "//" + window.location.host + "/json/nodes";
      return fetch(url).then(function(res) {
        return res.ok ? res.json() : Promise.reject();
      }).then(function(data) {
        _nodes = (data && Array.isArray(data.nodes)) ? data.nodes : [];
        return _nodes;
      });
    },

    // -----------------------------------------------------------------------
    // Capability detection
    // -----------------------------------------------------------------------

    /** Device has AudioReactive support */
    hasAudio: function() {
      return !!(_info && _info.u && _info.u.AudioReactive);
    },

    /** Device has 2D matrix */
    has2D: function() {
      return !!(_info && _info.leds && _info.leds.matrix);
    },

    /** Device has white channel */
    hasWhite: function() {
      return !!(_info && _info.leds && (_info.leds.wv || _info.leds.rgbw));
    },

    /** Device has RGB */
    hasRGB: function() {
      return true; // All WLED devices support RGB
    },

    /** Device has CCT */
    hasCCT: function() {
      return !!(_info && _info.leds && _info.leds.cct);
    },

    /** Get AudioReactive usermod data from info */
    audioUM: function() {
      return (_info && _info.u && _info.u.AudioReactive) || null;
    },

    // -----------------------------------------------------------------------
    // Connection
    // -----------------------------------------------------------------------

    /** Current connection state: "connected" | "connecting" | "disconnected" | "error" */
    connectionState: function() { return _connState; },

    /** Force reconnect */
    reconnect: function() {
      _wsRetryDelay = 500;
      if (_ws) { try { _ws.close(); } catch(e) {} _ws = null; }
      clearTimeout(_wsRetryTimer);
      _wsConnect();
    },

    // -----------------------------------------------------------------------
    // URL helpers
    // -----------------------------------------------------------------------

    /**
     * Build URL to WLED device endpoint.
     * @param {string} path - Endpoint path (e.g. "/json/state")
     * @returns {string}
     */
    getURL: function(path) {
      return window.location.protocol + "//" + window.location.host + (path || "");
    },

    // -----------------------------------------------------------------------
    // Palette gradient data
    // -----------------------------------------------------------------------

    /** Fetch /json/palx and cache it */
    fetchPalxData: function() {
      var url = PG.getURL("/json/palx");
      return fetch(url).then(function(res) {
        return res.ok ? res.json() : Promise.reject();
      }).then(function(data) {
        _palxData = data.p || data;
        return _palxData;
      }).catch(function() {});
    },

    /** Get cached palx data */
    getPalxData: function() { return _palxData; },

    // -----------------------------------------------------------------------
    // Event registration
    // -----------------------------------------------------------------------

    /** Called with (state) on every state update */
    onState: function(cb) { _onStateCbs.push(cb); },

    /** Called with (info) on every info update */
    onInfo: function(cb) { _onInfoCbs.push(cb); },

    /** Called once when effects, palettes, presets have all been fetched */
    onListsReady: function(cb) {
      if (_listsReady) { try { cb(); } catch(e) {} return; }
      _onListsReadyCbs.push(cb);
    },

    /** Called when WebSocket connects */
    onConnect: function(cb) { _onConnectCbs.push(cb); },

    /** Called when WebSocket disconnects or errors */
    onDisconnect: function(cb) { _onDisconnectCbs.push(cb); },

    /**
     * Called with (state) whenever connection state changes.
     * state is one of: "connected" | "connecting" | "disconnected" | "error"
     */
    onConnectionState: function(cb) { _onConnStateCbs.push(cb); },

  };

  window.PG = PG;

})();
