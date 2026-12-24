(() => {
  const desk = location.protocol === 'chrome-extension:';
  const host = document.createElement('div');
  const root = host.attachShadow({mode:'closed'});
  if (!desk) host.style.cssText='position:fixed;left:16px;bottom:16px;z-index:2147483646';
  root.innerHTML = `
    <style>
      section{font:13px/1.5 system-ui;color:#292437;background:white;padding:12px 16px;
        box-shadow:0 4px 20px #27134120;border:1px solid #e5dfeb;border-radius:14px;max-width:calc(100vw - 70px)}
      header,nav{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      header{justify-content:space-between}
      button,select,input{font:inherit;border:1px solid #ded6e4;background:white;padding:5px 8px;border-radius:7px;color:#682184}
      button{cursor:pointer}button:hover{background:#f7effc}
      input{width:52px}
      #copy{background:#702092;color:white}
      nav{margin:12px 0}
      div{max-height:52vh;overflow:auto}
      table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
      td,th{text-align:right;white-space:nowrap;padding:8px;border-bottom:1px solid #eee9f3}
      th{position:sticky;top:0;background:#f8f4fc}
      td:first-child,th:first-child{text-align:left}
      a{color:#632181;display:block;max-width:300px;overflow:hidden;text-overflow:ellipsis;text-decoration:none}
      small{display:block;color:#665b73;margin-top:8px}
    </style>
    <section>
      <header><b></b><button id="toggle">展开</button></header>
      <main hidden>
        <nav>
          <select aria-label="排序" id="sort"><option value="sold">5 天销量 ↓</option><option value="revenue">5 天销售额 ↓</option><option value="">原顺序</option></select>
          <select aria-label="筛选" id="filter"><option value="">全部商品</option><option value="reviews">高销量低评论</option><option value="rating">高销量低评分</option></select>
          <label hidden>销量 ≥ <input id="min" type="number" min="0" value="10"></label>
          <label hidden><span id="label"></span> ≤ <input id="max" type="number" step="any" min="0" value="100"></label>
          <button id="copy">复制表格</button><button id="open">工作台 ↗</button>
        </nav>
        <div><table><thead><tr><th>商品</th><th>售价 $</th><th>5 天销量</th><th>5 天销售额 $</th><th>评分</th><th>评论</th><th>收藏</th></tr></thead><tbody></tbody></table></div>
        <small></small>
      </main>
    </section>`;
  document.body.append(host);
  const get = selector=>root.querySelector(selector);
  let rows = [], visible = [], saved = {};
  let estimates = {};
  function draw() {
    const field = get('#filter').value;
    const sort = get('#sort').value;
    const products = rows.map(row => {
      const sample = estimates['estimate:'+row.url];
      if (row.sold != null || !sample || Date.now()-sample.time >= 86400000) return row;
      return {...row, sold:sample.sold, estimate:sample.rate,
        revenue:row.retail == null ? null : +(sample.sold * row.retail).toFixed(2)};
    });
    visible = products.filter(row=>!field || (row.sold != null && row.sold >= get('#min').valueAsNumber &&
      row[field] != null && row[field] <= get('#max').valueAsNumber));
    if (sort) visible.sort((a,b)=>(b[sort] ?? -1)-(a[sort] ?? -1));
    get('b').textContent = (desk ? '竞品工作台' : '当前页') + ' · ' + rows.length + ' 款 · ' + rows.filter(r=>r.sold != null).length + ' 款有销量标记';
    if (get('main').hidden) return;
    const body = get('tbody');
    body.replaceChildren();
    for (const row of visible) {
      const tr = body.insertRow();
      const link = document.createElement('a');
      link.href = row.url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = row.sku+' '+row.name;
      link.title = row.name;
      tr.insertCell().append(link);
      for (const key of ['retail','sold','revenue','rating','reviews']) {
        const suffix = ['sold','revenue'].includes(key) ? row.plus : '';
        tr.insertCell().textContent = row[key] == null ? '—' : (row.estimate && ['sold','revenue'].includes(key) ? '≈' : '')+String(row[key])+suffix;
      }
      const button = document.createElement('button');
      const id = 'saved:'+row.url;
      button.textContent = saved[id] ? '★' : '☆';
      button.title = saved[id] ? '取消收藏' : '收藏商品';
      button.onclick = ()=>saved[id] ? chrome.storage.local.remove(id) : chrome.storage.local.set({[id]:rows.find(item=>item.url===row.url)});
      tr.insertCell().append(button);
    }
    get('small').textContent = '显示 '+visible.length+' 款 · '+(desk?'收藏数据来自上次记录。':'仅统计已加载商品。')+'≈ 为 24 小时内详情页评论估值，— 为缺少数据。销售额按当前售价折算。';
    get('#copy').disabled = !visible.length;
  }
  function scan() {
    const products = new Map();
    for (const card of document.querySelectorAll(wf.cardSelector)) {
      const link = card.matches('a[href*="/pdp/"]') ? card : card.querySelector('a[href*="/pdp/"]');
      if (!link) continue;
      const row = wf.read(card,link.href);
      if (row && products.get(row.url)?.sold == null) products.set(row.url,row);
    }
    host.hidden = !products.size;
    const next = [...products.values()];
    if (JSON.stringify(rows) === JSON.stringify(next)) return;
    rows = next;
    draw();
  }
  async function load() {
    const data = await chrome.storage.local.get(null);
    estimates = data;
    saved = Object.fromEntries(Object.entries(data).filter(([k])=>k.startsWith('saved:')));
    if (desk) rows = Object.values(saved);
    draw();
  }
  get('#toggle').onclick = function () {
    get('main').hidden = !get('main').hidden;
    this.textContent = get('main').hidden ? '展开' : '收起';
    draw();
  };
  get('#filter').onchange = function () {
    for (const label of root.querySelectorAll('label')) label.hidden = !this.value;
    get('#label').textContent = this.value === 'rating' ? '评分' : '评论';
    get('#max').value = this.value === 'rating' ? 4.2 : 100;
    draw();
  };
  for (const selector of ['#min','#max','#sort']) get(selector).oninput = draw;
  get('#copy').onclick = ()=>wf.copy(get('#copy'),visible);
  get('#open').onclick = ()=>chrome.runtime.sendMessage('desk');
  chrome.storage.onChanged.addListener(changes=>{
    if (Object.keys(changes).some(key=>key.startsWith('saved:') || key.startsWith('estimate:'))) load();
  });
  if (desk) {
    get('#toggle').hidden = get('#open').hidden = true;
    get('main').hidden = false;
  } else {
    scan();
    let timer;
    new MutationObserver(()=>{
      if (!timer) timer = setTimeout(()=>{timer=null;scan();},700);
    }).observe(document.body,{childList:true,subtree:true,characterData:true});
  }
  load();
})();
