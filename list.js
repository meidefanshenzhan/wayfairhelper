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
          <select id="source" aria-label="销量来源"><option value="official">仅平台销量</option><option value="est">仅评论估算</option><option value="all">全部商品（缺失留空）</option></select>
          <select aria-label="排序" id="sort"><option value="sold">5 天销量 ↓</option><option value="revenue">5 天销售额 ↓</option><option value="">原顺序</option></select>
          <select aria-label="筛选" id="filter"><option value="">全部商品</option><option value="reviews">高销量低评论</option><option value="rating">高销量低评分</option></select>
          <label hidden>销量 ≥ <input id="min" type="number" min="0" value="10"></label>
          <label hidden><span id="label"></span> ≤ <input id="max" type="number" step="any" min="0" value="100"></label>
          <button id="lookup" title="搜索结果页没显示 Better Hurry？商品详情页可能仍有销量标记。&#10;点击后，插件会在后台逐个查看详情页，把查到的近 5 天销量填回列表。">补查销量</button><button id="excel">带图 Excel</button><button id="copy">复制表格</button><button id="open">工作台 ↗</button>
        </nav>
        <small id="state"></small><div><table><thead><tr><th>商品</th><th>售价 $</th><th>5 天销量</th><th>5 天销售额 $</th><th>评分</th><th>评论</th><th>收藏</th></tr></thead><tbody></tbody></table></div>
        <small id="hint"></small>
      </main>
    </section>`;
  document.body.append(host);
  const get = selector=>root.querySelector(selector);
  let rows = [], visible = [], saved = {};
  let estimates = {};
  function draw() {
    const field = get('#filter').value;
    const sort = get('#sort').value;
    const source=get('#source').value;
    const products=rows.map(row=>{
      if (!desk && row.sold!=null) return row;
      return wf.cached({...row,sold:null,plus:'',revenue:null,source:'',cachedAt:null},estimates['official:'+row.sku]);
    });
    const selected=source==='est' ? rows.flatMap(row=>{
      const sample=estimates['estimate:'+row.url];
      if (!sample || Date.now()-sample.time>=86400000) return [];
      return [{...row,sold:sample.sold,plus:'',source:'评论估算 '+sample.rate+'%',estimate:sample.rate,
        revenue:row.retail==null ? null : +(sample.sold*row.retail).toFixed(2)}];
    }) : products.filter(row=>source==='all'||row.sold!=null);
    visible = selected.filter(row=>!field || (row.sold != null && row.sold >= get('#min').valueAsNumber &&
      row[field] != null && row[field] <= get('#max').valueAsNumber));
    if (sort) visible.sort((a,b)=>(b[sort] ?? -1)-(a[sort] ?? -1));
    get('b').textContent = (desk ? '竞品工作台' : '当前页') + ' · ' + rows.length + ' 款 · ' + products.filter(r=>r.sold != null && !r.estimate).length + ' 款有销量标记';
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
      const cell = tr.insertCell();
      if (row.image) {
        const img = document.createElement('img');
        img.loading = 'lazy';
        img.width = img.height = 42;
        img.style.cssText = 'vertical-align:middle;object-fit:contain;margin-right:6px';
        img.src = row.image;
        link.prepend(img);
      }
      cell.append(link);
      const quote=desk && estimates['quote:'+row.url];
      if(quote){
        const offer=document.createElement('a');
        offer.target='_blank';offer.rel='noopener';offer.href=quote.link;
        offer.textContent='1688 · ¥'+quote.price+' ↗';
        cell.append(offer);
      }
      if (row.source) cell.append(document.createElement('br'),row.source);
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
    get('#hint').textContent = !visible.length ? (source==='est' ? '暂无近 24 小时的评论估算。' : field ? '没有符合条件的商品。' : '暂无平台销量，可补查或切换至全部商品。') : '显示 '+visible.length+' 款 · '+(desk?'收藏数据来自上次记录。':'仅统计已加载商品。')+'≈ 为 24 小时内详情页评论估值，— 为缺少数据。销售额按当前售价折算。';
    get('#excel').disabled = get('#copy').disabled = !visible.length;
  }
  let lastPage=location.href;
  function scan() {
    if (lastPage!==location.href) {
      lastPage=location.href;
      attempted.clear();
      get('#state').textContent='';
      if (!token) lookup.textContent='补查销量';
    }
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
    const changes={};
    for(const row of next) {
      if(row.sold!=null && !rows.some(old=>old.url===row.url && old.sold===row.sold && old.plus===row.plus))
        changes['official:'+row.sku]={sold:row.sold,plus:row.plus,time:Date.now()};
    }
    if(Object.keys(changes).length) chrome.storage.local.set(changes);
    rows = next;
    draw();
  }
  async function load() {
    const db=chrome.storage.local;
    const data=await db.get(db.getKeys?(await db.getKeys()).filter(k=>!k.startsWith("trend:")):null);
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
  get('#source').onchange=draw;
  get('#excel').onclick = ()=>{ draw(); if(visible.length) wf.excel(visible); };
  let token;
  const attempted = new Set();
  const lookup = get('#lookup');
  lookup.hidden = desk;
  lookup.onclick = async () => {
    if (token) {
      chrome.runtime.sendMessage({cancel:token}).catch(()=>{});
      token = null;
      return;
    }
    const page = location.href;
    const candidates = rows.filter(row=>row.sold == null && !(Date.now()-estimates['official:'+row.sku]?.time < 86400000));
    const queue = [...new Map(candidates.filter(r=>!attempted.has(r.sku)).map(r=>[r.sku,r])).values()].slice(0,10);
    const status = get('#state');
    if (!queue.length) {
      status.textContent = '本轮已查完，缺少标记的商品可手动打开核实。';
      attempted.clear();
      lookup.textContent='补查销量';
      return;
    }
    const run = crypto.randomUUID();
    token = run;
    lookup.textContent = '停止补查';
    let hits = 0;
    for (const row of queue) {
      if (token !== run || location.href !== page) break;
      status.textContent = '正在后台加载 '+row.sku+' · 已找到 '+hits+' 款';
      const result = await chrome.runtime.sendMessage({lookup:row.url,sku:row.sku,token:run}).catch(()=> 'stop');
      if (result === 'stop') break;
      attempted.add(row.sku);
      if (result === 'found') hits++;
    }
    if (token && token !== run) return;
    token = null;
    const more=page===location.href && candidates.some(row=>!attempted.has(row.sku));
    lookup.textContent = more ? '继续补查' : '补查销量';
    if(!more) attempted.clear();
    status.textContent = page!==location.href ? '' : '本次补到 '+hits+' 款平台标记。'+(more?'还有商品待查。':'未显示销量不代表零销量。');
  };
  get('#copy').onclick = ()=>{ draw(); if(visible.length) wf.copy(get('#copy'),visible); };
  get('#open').onclick = ()=>chrome.runtime.sendMessage('desk');
  chrome.storage.onChanged.addListener(changes=>{
    if (Object.keys(changes).some(key=>key.startsWith('quote:') || key.startsWith('saved:') || key.startsWith('estimate:') || key.startsWith('official:'))) load();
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
  setInterval(()=>{if (!get('#main').hidden) draw();},60000);
  load();
})();
