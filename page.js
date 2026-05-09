(function() {
  if (window.__betbotHooked) return;
  window.__betbotHooked = true;

  function isSlipBody(body) {
    return typeof body === 'string' && body.indexOf('"betDefinitions"') > -1;
  }

  function send(type, data) {
    try { window.postMessage(Object.assign({ __betbot: true, type: type }, data), '*'); } catch (e) {}
  }

  function classify(url) {
    if (!url) return null;
    if (url.indexOf('/placeBet') > -1) return 'placeBet';
    if (url.indexOf('/spb/') > -1) return 'slip';
    return null;
  }

  function headersToObj(h) {
    var out = {};
    try {
      if (!h) return out;
      if (h.forEach) { h.forEach(function(v, k) { out[k] = v; }); return out; }
      if (typeof h === 'object') { for (var k in h) out[k] = h[k]; }
    } catch (e) {}
    return out;
  }

  var origFetch = window.fetch;
  window.fetch = function(input, init) {
    try {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      var method = (init && init.method) || (input && input.method) || 'GET';
      var kind = classify(url);
      if (kind && String(method).toUpperCase() === 'POST') {
        var body = init && init.body;
        if (typeof body === 'string' && (kind === 'placeBet' || isSlipBody(body))) {
          send(kind, { url: url, body: body, headers: headersToObj(init && init.headers) });
        }
      }
    } catch (e) {}
    return origFetch.apply(this, arguments);
  };

  var OrigXHR = window.XMLHttpRequest;
  var origOpen = OrigXHR.prototype.open;
  var origSend = OrigXHR.prototype.send;
  var origSetHeader = OrigXHR.prototype.setRequestHeader;
  OrigXHR.prototype.open = function(method, url) {
    this.__bb_method = method;
    this.__bb_url = url;
    this.__bb_headers = {};
    return origOpen.apply(this, arguments);
  };
  OrigXHR.prototype.setRequestHeader = function(k, v) {
    try { this.__bb_headers[k] = v; } catch (e) {}
    return origSetHeader.apply(this, arguments);
  };
  OrigXHR.prototype.send = function(body) {
    try {
      var kind = classify(this.__bb_url);
      if (kind && String(this.__bb_method).toUpperCase() === 'POST' && typeof body === 'string' && (kind === 'placeBet' || isSlipBody(body))) {
        send(kind, { url: this.__bb_url, body: body, headers: this.__bb_headers || {} });
      }
    } catch (e) {}
    return origSend.apply(this, arguments);
  };

  console.log('[BetBot] page hook installed');
})();
