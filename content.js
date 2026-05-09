console.log('[BetBot] loaded');

setTimeout(function() {
  if (document.getElementById('bb-panel')) return;

  var p = document.createElement('div');
  p.id = 'bb-panel';
  p.innerHTML = '<div id="bb-shell" style="position:fixed;bottom:10px;right:10px;z-index:99999;background:black;border:2px solid lime;font-family:monospace;color:lime;border-radius:10px;width:400px;">'
    + '<div id="bb-bar" style="display:flex;align-items:center;justify-content:space-between;padding:8px 10px 6px;border-bottom:1px solid #333;">'
    + '<span><b>BET BOT</b> <span id="bb-status" style="color:red;font-size:11px;">STOPPED</span></span>'
    + '<button id="bb-collapse" type="button" title="Свернуть" style="background:#333;color:lime;border:1px solid lime;width:28px;height:24px;cursor:pointer;font-weight:bold;line-height:1;">−</button>'
    + '</div>'
    + '<div id="bb-inner" style="padding:10px 15px 15px;">'
    + '<div style="margin-bottom:8px;">Stake (£): <input id="bb-stake" type="number" step="0.01" min="0.10" value="0.10" style="width:90px;background:black;color:lime;border:1px solid lime;padding:3px 6px;font-size:14px;"></div>'
    + '<button id="bb-start" style="background:lime;color:black;padding:10px 18px;border:none;font-weight:bold;cursor:pointer;font-size:13px;">START</button> '
    + '<button id="bb-stop" style="background:red;color:white;padding:10px 18px;border:none;font-weight:bold;cursor:pointer;font-size:13px;" disabled>STOP</button> '
    + '<button id="bb-learn" style="background:#0af;color:black;padding:8px 10px;border:none;font-weight:bold;cursor:pointer;font-size:11px;" title="Если автозахват не работает — нажми и сделай 1 ручную ставку">LEARN</button> '
    + '<button id="bb-clear" style="background:#888;color:black;padding:8px 10px;border:none;font-weight:bold;cursor:pointer;font-size:11px;">CLEAR</button>'
    + '<div id="bb-tpl" style="font-size:10px;color:#0af;margin-top:8px;">Slip: <span id="bb-tplstate">—</span></div>'
    + '<div id="bb-log" style="font-size:10px;max-height:220px;overflow-y:auto;color:gray;margin-top:6px;"></div>'
    + '</div></div>';
  document.body.appendChild(p);

  var stopped = false;
  var interval = null;
  var logEl = document.getElementById('bb-log');
  var statusEl = document.getElementById('bb-status');
  var startBtn = document.getElementById('bb-start');
  var stopBtn = document.getElementById('bb-stop');
  var learnBtn = document.getElementById('bb-learn');
  var clearBtn = document.getElementById('bb-clear');
  var tplStateEl = document.getElementById('bb-tplstate');
  var stakeInp = document.getElementById('bb-stake');
  var collapseBtn = document.getElementById('bb-collapse');
  var innerEl = document.getElementById('bb-inner');
  var shellEl = document.getElementById('bb-shell');
  var barEl = document.getElementById('bb-bar');

  var slipTpl = null;
  var placeTpl = null;
  var learning = false;
  var collapsed = false;
  var lastUrl = null;
  var lastHeaders = {};

  function setCollapsed(c) {
    collapsed = c;
    innerEl.style.display = c ? 'none' : 'block';
    barEl.style.borderBottom = c ? 'none' : '1px solid #333';
    collapseBtn.textContent = c ? '+' : '-';
    collapseBtn.title = c ? 'Развернуть' : 'Свернуть';
    shellEl.style.width = c ? 'auto' : '400px';
    try { chrome.storage.local.set({ bb_collapsed: !!c }); } catch (e) {}
  }
  collapseBtn.addEventListener('click', function() { setCollapsed(!collapsed); });

  function addLog(msg, color) {
    var line = document.createElement('div');
    line.textContent = msg;
    line.style.color = color || 'gray';
    logEl.appendChild(line);
    logEl.scrollTop = logEl.scrollHeight;
    if (logEl.children.length > 80) logEl.removeChild(logEl.firstChild);
  }

  function getCookies() {
    return new Promise(function(resolve) {
      chrome.runtime.sendMessage({ action: 'getCookies' }, function(r) { resolve(r || {}); });
    });
  }

  function describeBody(bodyStr) {
    try {
      var b = JSON.parse(bodyStr);
      if (b.betDefinitions && b.betDefinitions[0]) {
        var bd = b.betDefinitions[0];
        return (bd.id || '?') + ' £' + (bd.stakePerLine != null ? bd.stakePerLine : '?');
      }
    } catch (e) {}
    return '?';
  }

  function updateTplState() {
    var src = placeTpl || slipTpl;
    var domId = findCurrentSingleId();
    if (!src) {
      tplStateEl.textContent = domId ? ('DOM ' + domId.slice(-25) + ' — нужен LEARN 1 раз') : '— нет купона';
      tplStateEl.style.color = '#f80';
    } else {
      var tag = placeTpl ? 'placeBet' : 'slip';
      var info = describeBody(src.body);
      if (domId) info += ' → DOM ' + domId.slice(-22);
      tplStateEl.textContent = tag + ': ' + info;
      tplStateEl.style.color = 'lime';
    }
    startBtn.disabled = false;
  }

  setInterval(updateTplState, 1500);

  function findPlaceBetUrl() {
    if (placeTpl && placeTpl.url) return placeTpl.url;
    if (slipTpl && slipTpl.url) {
      try {
        var u = slipTpl.url;
        var idx = u.indexOf('/spb/');
        if (idx > -1) return u.slice(0, idx) + '/spb/placeBet';
      } catch (e) {}
    }
    return 'https://www.pokerstars.uk/sports/web/gbp/spb/placeBet';
  }

  window.addEventListener('message', function(ev) {
    if (!ev.data || ev.data.__betbot !== true) return;

    if (ev.data.type === 'placeBet') {
      placeTpl = { url: ev.data.url, body: ev.data.body, headers: ev.data.headers || {}, ts: Date.now() };
      lastUrl = ev.data.url; lastHeaders = ev.data.headers || {};
      try { chrome.storage.local.set({ bb_place: placeTpl }); } catch (e) {}
      if (learning) {
        learning = false;
        learnBtn.textContent = 'LEARN';
        learnBtn.style.background = '#0af';
        addLog('LEARN: real bet captured ✓', 'lime');
      } else {
        addLog('placeBet captured ✓', 'lime');
      }
      updateTplState();
      return;
    }

    if (ev.data.type === 'slip') {
      try {
        var b = JSON.parse(ev.data.body);
        if (!b || !b.betDefinitions || !b.betDefinitions[0]) return;
      } catch (e) { return; }
      slipTpl = { url: ev.data.url, body: ev.data.body, headers: ev.data.headers || {}, ts: Date.now() };
      lastHeaders = ev.data.headers || lastHeaders;
      try { chrome.storage.local.set({ bb_slip: slipTpl }); } catch (e) {}
      updateTplState();
      return;
    }
  });

  learnBtn.addEventListener('click', function() {
    if (learning) {
      learning = false;
      learnBtn.textContent = 'LEARN';
      learnBtn.style.background = '#0af';
      addLog('Learn cancelled', '#888');
      return;
    }
    learning = true;
    learnBtn.textContent = 'WAITING...';
    learnBtn.style.background = '#ff0';
    addLog('LEARN: размести 1 реальную ставку', '#0af');
  });

  clearBtn.addEventListener('click', function() {
    placeTpl = null; slipTpl = null;
    try { chrome.storage.local.remove(['bb_place', 'bb_slip']); } catch (e) {}
    updateTplState();
    addLog('Templates cleared', '#888');
  });

  function findCurrentSingleId() {
    var ids = [];
    try {
      var els = document.querySelectorAll('*');
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        for (var j = 0; j < el.attributes.length; j++) {
          var v = el.attributes[j].value || '';
          var m = v.match(/SINGLE_\d+_\d+_\d+/g);
          if (m) {
            for (var k = 0; k < m.length; k++) {
              if (ids.indexOf(m[k]) === -1) ids.push(m[k]);
            }
          }
        }
      }
    } catch (e) {}
    return ids[0] || null;
  }

  function buildBody(stake) {
    var src = placeTpl || slipTpl;
    if (!src) return null;
    var b;
    try { b = JSON.parse(src.body); } catch (e) { return null; }

    if (!b.betDefinitions || !b.betDefinitions[0]) return null;

    b.acceptLowerOdds = true;
    b.currency = b.currency || 'GBP';

    var domId = findCurrentSingleId();
    var domParts = domId ? domId.split('_') : null;

    b.betDefinitions.forEach(function(bd) {
      bd.stakePerLine = stake;
      bd.betNo = bd.betNo != null ? bd.betNo : 0;
      bd.betType = bd.betType || 'SINGLE';

      if (domId && bd.id !== domId && bd.betType === 'SINGLE') {
        bd.id = domId;
        if (domParts && bd.legs && bd.legs[0] && bd.legs[0].betRunners && bd.legs[0].betRunners[0] && bd.legs[0].betRunners[0].runner) {
          var run = bd.legs[0].betRunners[0].runner;
          run.marketId = domParts[1] + '.' + domParts[2];
          run.selectionId = parseInt(domParts[3], 10);
        }
      }

      if (bd.legs) {
        bd.legs.forEach(function(leg) {
          if (leg.betRunners) {
            leg.betRunners.forEach(function(br) {
              if (br.runner) br.runner.runnerStatus = 'ACTIVE';
            });
          }
        });
      }
      if (!Array.isArray(bd.wallets)) bd.wallets = [];
    });

    return b;
  }

  function beginSpam() {
    if (interval) { clearInterval(interval); interval = null; }

    var stake = parseFloat(stakeInp.value);
    if (!isFinite(stake) || stake <= 0) {
      addLog('Bad stake', 'red'); return;
    }

    var bodyObj = buildBody(stake);
    if (!bodyObj) {
      addLog('Нет шаблона. Кликни исход на сайте, затем START.', 'red');
      return;
    }

    addLog('SPAM: £' + stake.toFixed(2) + '  (' + describeBody(JSON.stringify(bodyObj)) + ')', 'lime');

    var url = findPlaceBetUrl();
    var tplHeaders = (placeTpl && placeTpl.headers) || (slipTpl && slipTpl.headers) || lastHeaders || {};

    stopped = false;
    var count = 0;
    statusEl.textContent = 'RUNNING';
    statusEl.style.color = 'lime';
    startBtn.disabled = true;
    stopBtn.disabled = false;
    learnBtn.disabled = true;

    async function runTick() {
      if (stopped) {
        if (interval) clearInterval(interval);
        interval = null;
        statusEl.textContent = 'STOPPED'; statusEl.style.color = 'red';
        startBtn.disabled = false; stopBtn.disabled = true; learnBtn.disabled = false;
        return;
      }

      var liveBody = buildBody(stake);
      if (!liveBody) liveBody = bodyObj;

      var cookies = await getCookies();
      var ssoid = cookies.ssoid || '';

      count++;
      var num = count;

      liveBody.customerRef = (crypto && crypto.randomUUID) ? crypto.randomUUID() : (Date.now() + '-' + Math.random());
      var body = JSON.stringify(liveBody);

      var headers = {
        'accept': 'application/json',
        'content-type': 'application/json'
      };
      try {
        for (var k in tplHeaders) {
          var lk = k.toLowerCase();
          if (lk === 'cookie' || lk === 'host' || lk === 'content-length') continue;
          headers[k] = tplHeaders[k];
        }
      } catch (e) {}
      if (ssoid) headers['authorization'] = ssoid;

      addLog(new Date().toLocaleTimeString() + ' #' + num + ' send', '#888');

      fetch(url, {
        method: 'POST', credentials: 'include',
        headers: headers, body: body
      }).then(function(r) { return r.text(); }).then(function(t) {
        var now = new Date().toLocaleTimeString();
        if (t.indexOf('betPlaced') > -1 || t.indexOf('betReceipt') > -1 || t.indexOf('"resultCode":"OK"') > -1 || t.indexOf('SUCCESS') > -1) {
          addLog(now + ' #' + num + ' ACCEPTED!', 'lime');
        } else {
          var reason = '';
          try {
            var j = JSON.parse(t);
            reason = j.respCode || j.errorCode || j.error || '';
            if (j.result && j.result[0] && j.result[0].resultCode) reason += ' / ' + j.result[0].resultCode;
          } catch (e) {}
          if (!reason) reason = t.slice(0, 200);
          addLog(now + ' #' + num + ' rejected: ' + reason, 'orange');
          console.log('[BetBot] full response #' + num + ':', t);
        }
      }).catch(function(e) {
        addLog(new Date().toLocaleTimeString() + ' #' + num + ' err: ' + e.message, 'red');
      });
    }

    interval = setInterval(runTick, 1000);
    runTick();
  }

  startBtn.addEventListener('click', beginSpam);

  stopBtn.addEventListener('click', function() {
    stopped = true;
    if (interval) clearInterval(interval);
    interval = null;
    statusEl.textContent = 'STOPPED'; statusEl.style.color = 'red';
    startBtn.disabled = false; stopBtn.disabled = true; learnBtn.disabled = false;
  });

  try {
    chrome.storage.local.get(['bb_place', 'bb_slip', 'bb_collapsed'], function(r) {
      if (r) {
        if (r.bb_place) placeTpl = r.bb_place;
        if (r.bb_slip) slipTpl = r.bb_slip;
        if (r.bb_collapsed) setCollapsed(true);
      }
      updateTplState();
      addLog('ready', 'gray');
      addLog('Кликни исход → введи сумму → START', '#0af');
    });
  } catch (e) {
    updateTplState();
    addLog('ready', 'gray');
  }

}, 0);
