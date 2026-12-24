(() => {
  const day = 86400000;
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;bottom:16px;left:16px;z-index:2147483647';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `
    <style>
      section { font:13px/1.5 system-ui,sans-serif;color:#272138;background:white;
        border:1px solid #e5dfeb;border-radius:14px;padding:10px 14px;
        box-shadow:0 5px 22px #27134120;width:min(252px,calc(100vw - 64px));
        max-height:85vh;overflow:auto;font-variant-numeric:tabular-nums }
      header,footer,label,article { display:flex;align-items:center;justify-content:space-between }
      button { font:inherit;background:none;border:0;color:#762399;cursor:pointer;padding:3px }
      button:hover { background:#f6effa;border-radius:6px }
      button:disabled { color:#8a8493;cursor:default }
      #fold { font-size:17px;line-height:1 }
      article { margin:9px 0;background:#f8f4fc;border-radius:9px;padding:9px 4px }
      article div { flex:1;text-align:center;font-size:12px;color:#645c71 }
      strong { display:block;color:#702092;font-size:20px;line-height:1.35 }
      #long { color:#272138 }
      footer,small { font-size:12px;color:#675f73 }
      small { display:block;margin:5px 0 }
      small:empty { display:none }
      #note { color:#995609 }
      aside { border-top:1px solid #eee8f2;margin-top:6px;padding-top:5px }
      label { margin:6px 0 }
      input { width:138px;padding:4px;border:1px solid #d9d2e0;border-radius:5px;font:inherit }
    </style>
    <section>
      <header><b>运营助手 · 销量估算</b><button id="fold" aria-label="收起面板" aria-expanded="true">−</button></header>
      <main>
        <small id="info"></small><article aria-live="polite">
          <div>近期日均<strong id="recent">—</strong></div>
          <div><span id="period">5 天折算</span><strong id="five">—</strong></div>
          <div>长期日均<strong id="long">—</strong></div>
        </article>
        <small id="note"></small>
        <footer><span id="summary"></span><button id="settings" aria-expanded="false">详情与设置</button></footer>
        <button id="lookup" disabled>查首评，估算长期日均</button>
        <small id="status" role="status"></small>
        <aside hidden>
          <small id="sample"></small>
          <label>留评率 (%)<input id="rate" type="number" min="0.01" max="100" step="0.01" value="7.5"></label>
          <label>总评论<input id="total" type="number" min="1"></label>
          <label>首评日期<input id="first" type="date"></label>
          <small id="history"></small>
          <small>近期按留评间隔折算，长期按首评至今天数计算。留评延迟和合并评价会影响估值。</small>
        </aside>
      </main>
    </section>`;
  const get = selector => root.querySelector(selector);
  const rate = get('#rate');
  const total = get('#total');
  const first = get('#first');
  const lookup = get('#lookup');
  const dates = new Map();
  const updateProduct = mountCalculator(root);
  let product;
  let lastEstimate;
  let page;
  let ready;
  let busy;
  let cacheKey;
  let manualTotal = false;

  function reset() {
    page = location.href;
    product = updateProduct();
    dates.clear();
    ready = busy = manualTotal = false;
    total.value = first.value = get('#status').textContent = '';
    const url = new URL(page);
    cacheKey = 'first:' + url.pathname + ':' + (url.searchParams.get('piid') || '');
    const key = cacheKey;
    chrome.storage.local.get(key).then(data => {
      const saved = data[key];
      if (cacheKey === key && !first.value && !busy && saved && Date.now() - saved.time < 30 * day) {
        first.value = saved.date;
        render();
      }
    });
    render();
  }

  function render() {
    const now = new Date();
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const valid = rate.value && rate.validity.valid;
    const factor = 100 / rate.valueAsNumber;
    const times = [...dates.values()];
    const count = times.length;
    const newest = Math.max(...times);
    const oldest = Math.min(...times);
    const span = (newest - oldest) / day;
    const age = (today - newest) / day;
    const interval = span / (count - 1);
    const estimated = valid && count >= 3 && span > 0 ? factor / interval : null;
    const days = (today - first.valueAsNumber) / day + 1;
    const marked = product?.sold != null;
    if (!marked && product && estimated && age < 7 && span <= 30) {
      const signature = [product.url,estimated,rate.value,newest,count].join('|');
      if (signature !== lastEstimate) {
        lastEstimate = signature;
        chrome.storage.local.set({['estimate:'+product.url]: {
          sold: Math.round(estimated * 5), rate:rate.valueAsNumber, time:Date.now()
        }});
      }
    }
    const daily = marked ? product.sold / 5 : estimated;
    get('#info').textContent = product ? [product.sku, product.retail != null ? '$'+product.retail.toFixed(2) : '', product.rating && '★ '+product.rating, product.reviews != null ? product.reviews+' 评' : ''].filter(Boolean).join(' · ') : '';
    get('#period').textContent = marked ? '平台 5 天' : '5 天折算';
    const usable = days > 0 && total.value && total.validity.valid;
    const iso = time => new Date(time).toISOString().slice(0, 10);
    const suffix = marked ? product.plus : '';
    get('#recent').textContent = daily ? daily.toFixed(1) + suffix : '—';
    get('#five').textContent = marked ? product.sold + suffix : daily ? Math.round(daily * 5) : '—';
    get('#long').textContent = valid && usable ? (factor * total.valueAsNumber / days).toFixed(1) : '—';
    get('#summary').textContent = marked
      ? (estimated && age < 7 && span <= 30 ? '评论推算 · 5 天约 ' + Math.round(estimated * 5) + ' 件' : 'Wayfair 销量标记')
      : '评论估算 · ' + count + ' 条 · ' + (rate.value || '—') + '%';
    get('#sample').textContent = count ? iso(oldest) + ' 至 ' + iso(newest) +
      (estimated ? ' · 平均间隔 ' + interval.toFixed(2) + ' 天' : '') : '';
    get('#history').textContent = usable ? '首评至今 ' + days + ' 天' : first.value ? '请检查首评日期和总评论数' : '';
    let note = '';
    if (!valid) note = '留评率应在 0.01% 至 100% 之间';
    else if (!count) note = '等待评论加载，可在评论区选择 Latest';
    else if (!daily) note = '样本不足或集中在同一天，请展开更多最新评论';
    else if (age >= 7) note = '最新评价距今 ' + age + ' 天，近期估值可能过时';
    else if (span > 30) note = '样本横跨 ' + span + ' 天，短期变化可能被平均';
    get('#note').textContent = marked && valid ? '' : note;
    lookup.hidden = Boolean(first.value) && get('aside').hidden;
    lookup.disabled = !ready || busy;
    lookup.textContent = busy ? '正在查找…' : first.value ? '重新查首评' : '查首评，估算长期日均';
  }

  function accept(detail) {
    const data = JSON.parse(detail);
    if (data.page !== location.href) return;
    if (page !== location.href) reset();
    if (!manualTotal && Number.isInteger(data.total)) total.value = data.total;
    return data;
  }

  window.addEventListener('wayfair-review-progress', event => {
    const update = accept(event.detail);
    if (!update) return;
    if (update.ready) ready = true;
    else busy = Boolean(update.busy);
    get('#status').textContent = update.message || '';
    if (update.oldest) {
      first.value = update.oldest;
      if (first.value) chrome.storage.local.set({ [cacheKey]: { date: first.value, time: Date.now() } });
    }
    render();
  });
  window.addEventListener('wayfair-latest-review-dates', event => {
    const sample = accept(event.detail);
    if (!sample) return;
    if (!sample.continued) dates.clear();
    for (const [id, value] of sample.records) {
      const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
      if (!id || !match) continue;
      const [, month, date, year] = match.map(Number);
      const time = Date.UTC(year, month - 1, date);
      if (new Date(time).getUTCMonth() === month - 1 && new Date(time).getUTCDate() === date) dates.set(id, time);
    }
    render();
  });
  lookup.onclick = () => {
    busy = true;
    get('#status').textContent = '';
    render();
    window.dispatchEvent(new Event('wayfair-find-first-review'));
  };
  get('#fold').onclick = function () {
    const main = get('main');
    main.hidden = !main.hidden;
    this.textContent = main.hidden ? '+' : '−';
    this.setAttribute('aria-expanded', String(!main.hidden));
    this.setAttribute('aria-label', main.hidden ? '展开面板' : '收起面板');
  };
  get('#settings').onclick = function () {
    const aside = get('aside');
    aside.hidden = !aside.hidden;
    this.setAttribute('aria-expanded', String(!aside.hidden));
    this.textContent = aside.hidden ? '详情与设置' : '收起详情';
    render();
  };
  rate.oninput = () => {
    if (rate.value && rate.validity.valid) chrome.storage.local.set({ reviewRate: rate.valueAsNumber });
    render();
  };
  total.oninput = () => { manualTotal = true; render(); };
  first.oninput = render;
  reset();
  chrome.storage.local.get('reviewRate').then(({ reviewRate }) => {
    if (typeof reviewRate === 'number') rate.value = reviewRate;
    render();
  });
  document.addEventListener('DOMContentLoaded', () => {
    document.body.append(host);
    let timer;
    function refresh() {
      timer = null;
      if (page !== location.href) return reset();
      product = updateProduct();
      render();
    }
    refresh();
    window.addEventListener('wayfair-sales-ready', refresh);
    new MutationObserver(() => {
      if (!timer) timer = setTimeout(refresh, 450);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  window.setInterval(() => { if (page !== location.href) reset(); }, 500);
})();
