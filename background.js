importScripts('discovery.js','ranking.js','schedule.js');
importScripts('supply-worker.js');
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.seed?.sku && sender.url?.startsWith('https://www.wayfair.com/')) {
    const key='seed:'+crypto.randomUUID();
    chrome.storage.session.set({[key]:message.seed})
      .then(()=>chrome.tabs.create({url:chrome.runtime.getURL('desk.html#'+key)}))
      .then(()=>respond(true),()=>respond(false));
    return true;
  }
  if (message === 'desk') chrome.runtime.openOptionsPage();
  if (message?.exportRows) {
    const id = crypto.randomUUID();
    chrome.storage.session.set({[id]: message.exportRows})
      .then(() => chrome.tabs.create({url: chrome.runtime.getURL('export.html#'+id)}))
      .then(() => respond(true), () => respond(false));
    return true;
  }
  if (message?.lookup) {
    const url = new URL(message.lookup);
    if (url.origin !== 'https://www.wayfair.com' || !url.pathname.includes('/pdp/')) return;
    chrome.tabs.create({url:url.href, active:false}).then(tab => {
      let done = false;
      const finish = async result => {
        if (done) return;
        done = true;
        clearTimeout(timeout);
        chrome.runtime.onMessage.removeListener(listen);
        chrome.tabs.onRemoved.removeListener(removed);
        const current = await chrome.tabs.get(tab.id).catch(()=>null);
        if (current && !current.active && (!current.url || current.url === url.href)) {
          await chrome.tabs.remove(tab.id).catch(()=>{});
        }
        respond(result);
      };
      function listen(data, from) {
        if (from.tab?.id === tab.id && data?.found === message.sku) finish('found');
        if (from.tab?.id === sender.tab?.id && data?.cancel === message.token) finish('stop');
      }
      function removed(id) {
        if (id === tab.id || id === sender.tab?.id) finish('stop');
      }
      const timeout = setTimeout(()=>finish('timeout'), 15000);
      chrome.runtime.onMessage.addListener(listen);
      chrome.tabs.onRemoved.addListener(removed);
    },()=>respond('stop'));
    return true;
  }
});
