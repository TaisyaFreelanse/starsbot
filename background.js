chrome.runtime.onMessage.addListener(function(request, sender, sendResponse) {
  if (request.action === 'getCookies') {
    var result = {};
    
    chrome.cookies.getAll({ domain: 'www.pokerstars.uk' }, function(c1) {
      c1.forEach(function(c) { result[c.name] = c.value; });
      
      chrome.cookies.getAll({ domain: '.pokerstars.uk' }, function(c2) {
        c2.forEach(function(c) { result[c.name] = c.value; });
        sendResponse(result);
      });
    });
    
    return true;
  }
});