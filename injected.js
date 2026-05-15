(function () {
  function send(kind, payload) {
    window.postMessage({
      source: "monitor_rastreamento",
      kind,
      origin: location.hostname,
      ...payload
    }, "*");
  }

  // ---------- Web Storage ----------
  const origSetItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    const api = this === window.localStorage ? "localStorage" : "sessionStorage";
    send("storage_write", {
      api,
      key: key === undefined ? "(sem chave)" : String(key),
      size: value === undefined ? 0 : String(value).length
    });
    return origSetItem.apply(this, arguments);
  };

  // ---------- IndexedDB ----------
  const origOpen = indexedDB.open.bind(indexedDB);
  indexedDB.open = function (name, version) {
    send("idb_open", { dbName: name });
    return origOpen(name, version);
  };

  // ---------- Canvas fingerprinting ----------
  const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
  HTMLCanvasElement.prototype.toDataURL = function () {
    send("fingerprint", {
      method: "canvas.toDataURL",
      detail: { w: this.width, h: this.height }
    });
    return origToDataURL.apply(this, arguments);
  };

  const origGetImageData = CanvasRenderingContext2D.prototype.getImageData;
  CanvasRenderingContext2D.prototype.getImageData = function () {
    send("fingerprint", { method: "canvas.getImageData", detail: {} });
    return origGetImageData.apply(this, arguments);
  };

  // ---------- WebGL fingerprinting ----------
  function wrapGetParameter(proto) {
    if (!proto) return;
    const orig = proto.getParameter;
    proto.getParameter = function (p) {
      // 37445 = UNMASKED_VENDOR_WEBGL, 37446 = UNMASKED_RENDERER_WEBGL
      if (p === 37445 || p === 37446) {
        send("fingerprint", { method: "webgl.debug_renderer", detail: { param: p } });
      }
      return orig.apply(this, arguments);
    };
  }
  wrapGetParameter(window.WebGLRenderingContext?.prototype);
  wrapGetParameter(window.WebGL2RenderingContext?.prototype);

  // ---------- AudioContext fingerprinting ----------
  const AC = window.AudioContext || window.webkitAudioContext;
  if (AC) {
    const origOsc = AC.prototype.createOscillator;
    AC.prototype.createOscillator = function () {
      send("fingerprint", { method: "audio.createOscillator", detail: {} });
      return origOsc.apply(this, arguments);
    };

    const origComp = AC.prototype.createDynamicsCompressor;
    AC.prototype.createDynamicsCompressor = function () {
      send("fingerprint", { method: "audio.createDynamicsCompressor", detail: {} });
      return origComp.apply(this, arguments);
    };
  }
})();