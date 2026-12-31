function mountCalculator(root) {
  const tools = document.createElement('div');
  tools.innerHTML = `
    <style>
      summary {cursor:pointer;color:#762399;padding:5px 0;font-weight:600}
      details {border-top:1px solid #eee8f2;margin-top:5px}
      select {font:inherit;border:1px solid #d9d2e0;border-radius:5px;padding:4px}
      .tools {display:flex;justify-content:space-between;align-items:center}
      .tools button {font-size:12px}
      output {display:block;color:#702092;font-weight:650;padding:4px 0}
    </style>
    <div class="tools"><button id="copy">复制详情</button><button id="excel">带图 Excel</button><button id="save">☆ 收藏</button><button id="discover">寻找竞品</button><button id="desk">工作台</button></div>
    <details><summary>产品与包装规格</summary>
      <small id="dimensions" style="white-space:pre-line;line-height:1.9"></small>
    </details>
    <details><summary>利润估算 · USD</summary>
      <label>零售价<input id="price" type="number" min="0" step="any"></label>
      <label>售价倍数<input id="multiple" type="number" min="0.01" step="any" value="1.5"></label>
      <output id="supply"></output>
      <div class="tools" id="sites"><button id="choose">选图</button><button data-site="alibaba" title="复制图片并尝试上传至 1688 搜图">1688 找货</button><button data-site="taobao" title="复制图片并打开淘宝">淘宝</button><button data-site="pdd" title="复制图片并打开拼多多">拼多多</button></div>
      <div id="photos" hidden></div><small id="findStatus"></small>
      <a id="quote" hidden target="_blank" rel="noopener" style="color:#762399"></a>
      <label>采购成本<select id="currency"><option>USD</option><option>CNY</option></select><input style="width:94px"  id="cost" type="number" min="0" step="any" placeholder="每件 USD"></label>
      <div id="exchange" hidden><label>1 USD ≈ ¥<input type="number" id="fx" min="0.001" step="any" value="6.6"></label><small id="usd"></small></div>
      <details><summary>关联 1688 货源</summary><input id="offer" placeholder="粘贴 1688 商品链接"><button id="bind">保存</button><button id="unbind">解除</button><small>保存上方人民币单价和链接</small></details>
      <label>头程计费<select id="mode"><option value="kg">按重量 · kg</option><option value="volume">按体积 · m³</option></select></label>
      <label><span id="quantity"></span><input id="amount" type="number" min="0" step="any"></label>
      <small id="origin"></small>
      <label><span id="unit"></span><input id="freight" type="number" min="0" step="any" placeholder="填写后记住"></label>
      <label>其他费用<input id="other" type="number" min="0" step="any" placeholder="0.00"></label>
      <output id="profit"></output>
    </details>
    <details><summary>单位换算</summary>
      <small id="spec"></small>
      <label>换算方向<select id="convert"><option>in → cm</option><option>cm → in</option><option>lb → kg</option><option>kg → lb</option></select></label>
      <input id="value" style="width:94%" placeholder="如 71.1 inch 或 20 lb">
      <output id="converted"></output>
    </details>`;
  root.querySelector('main').append(tools);
  const el = id => tools.querySelector('#'+id);
  const settings = {fx:6.6,multiple:1.5,mode:'kg',convert:'in → cm'};
  let item, spec, key, currentPage;
  let manualAmount = false;
  let manualPrice = false;
  const money = n => '$' + n.toFixed(2);
  function calculate() {
    const price = el('price').valueAsNumber;
    const multiple = el('multiple').valueAsNumber;
    const supply = price / multiple;
    const valid = price > 0 && multiple > 0;
    el('supply').textContent = valid ? '供货价 ' + money(supply) : '请填写售价和倍数';
    const amount = el('amount').valueAsNumber;
    const rate = el('freight').valueAsNumber;
    const yuan=el('currency').value==='CNY';
    el('exchange').hidden=!yuan;
    el('cost').placeholder=yuan?'每件 CNY':'每件 USD';
    const fx=yuan?el('fx').valueAsNumber:1;
    const cost=fx>0?el('cost').valueAsNumber/fx:NaN;
    el('usd').textContent=!(fx>0)?'请填写汇率':(cost>=0?'折合 '+money(cost)+' · ':'')+'手动汇率，非实时';
    const other = el('other').valueAsNumber;
    const shipping = amount * rate;
    let result = amount > 0 && rate >= 0 ? '头程 ' + money(shipping) : '请补充头程数据';
    if (valid && amount > 0 && rate >= 0 && cost >= 0 && el('other').validity.valid) {
      const profit = supply - cost - shipping - (other || 0);
      result += ' · 利润 ' + money(profit) + ' (' + (100*profit/supply).toFixed(1) + '%)';
    }
    el('profit').textContent = result;
  }
  function mode() {
    const type = el('mode').value;
    const kg = type === 'kg';
    el('quantity').textContent = kg ? '重量 kg' : '体积 m³';
    el('unit').textContent = kg ? 'USD / kg' : 'USD / m³';
    if (!manualAmount) el('amount').value = spec?.[type] ?? '';
    el('freight').value = settings[type] ?? '';
    el('origin').textContent = !spec?.[type] ? '请填写包装数据' : kg && !spec.gross ? '按产品净重估算，可改为包装毛重' : '按页面包装数据估算';
    if (!kg && spec?.volume && !spec.packaged) el('origin').textContent = '按成品外形估算，拆装家具请改填包装体积';
    if (manualAmount) el('origin').textContent = '手动输入';
    calculate();
  }
  function convert() {
    const match = el('value').value.trim().match(/^(\d*\.?\d+)\s*(inch(?:es)?|in|cm|lbs?|kg|"|英寸|厘米|磅|公斤)?$/i);
    const units = ['cm','in','kg','lb'];
    const aliases = {inch:0,inches:0,in:0,'"':0,英寸:0,cm:1,厘米:1,lb:2,lbs:2,磅:2,kg:3,公斤:3};
    const i = aliases[match?.[2]?.toLowerCase()] ?? el('convert').selectedIndex;
    const factor = [2.54,1/2.54,0.45359237,1/0.45359237][i];
    el('converted').textContent = match ? +(match[1]*factor).toFixed(3)+' '+units[i] : '';
  }
  tools.oninput = ({target}) => {
    const id = target.id;
    if (id === 'price') manualPrice = Boolean(target.value);
    if (id === 'amount') manualAmount = Boolean(target.value);
    if (id === 'mode') manualAmount = false;
    if (id === 'convert' || id === 'value') convert();
    if (id === 'mode') mode();
    if (id === 'amount' || id === 'mode') el('origin').textContent = id === 'amount' ? '手动输入' : el('origin').textContent;
    if (['fx','multiple','mode','convert','freight'].includes(id)) {
      const field = id === 'freight' ? el('mode').value : id;
      if (target.tagName === 'SELECT') settings[field] = target.value;
      else if (target.validity.valid && target.value) settings[field] = target.valueAsNumber;
      else delete settings[field];
      chrome.storage.local.set({calculator:settings});
    }
    calculate();
  };
  chrome.storage.local.get('calculator').then(({calculator})=>{
    Object.assign(settings,calculator);
    for (const id of ['fx','multiple','mode','convert']) el(id).value = settings[id];
    mode();
  });
  el('discover').onclick=async()=>{
    if(item && !await chrome.runtime.sendMessage({seed:{...item,about:document.querySelector('[data-name=RomanceCopy],[data-clio-id^=\"RomanceCopy::\"]')?.textContent?.slice(0,1200)}}).catch(()=>false))alert('无法打开竞品工作台，请重新加载插件');
  };
  el('desk').onclick = ()=>chrome.runtime.sendMessage('desk');
  el('copy').onclick = ()=>wf.copy(el('copy'),[item],true);
  el('excel').onclick = ()=>wf.excel([item],true);
  el('save').onclick = async ()=>{
    if (!item) return;
    const saved = (await chrome.storage.local.get(key))[key];
    if (saved) await chrome.storage.local.remove(key);
    else await chrome.storage.local.set({[key]:item});
    el('save').textContent = saved ? '☆ 收藏' : '★ 已收藏';
  };
  const syncSource=sourcing(el,calculate,()=>item);
  let cacheKey, cachedSale;
  function refreshCache(value) {
    cachedSale=value;
    window.dispatchEvent(new Event('wayfair-sales-ready'));
  }
  chrome.storage.onChanged.addListener((changes,area)=>{
    if (area==='local' && changes[cacheKey]) refreshCache(changes[cacheKey].newValue);
  });
  function update() {
    let next = wf.read(document,location.href,true);
    if (currentPage !== location.href) {
      currentPage = location.href;
      item = spec = null;
      manualAmount = manualPrice = false;
      for (const id of ['cost','price','other','amount']) el(id).value = '';
      el('save').textContent = '☆ 收藏';
      el('spec').textContent = '';
      el('dimensions').textContent = '';
      calculate();
    }
    el('excel').disabled = el('copy').disabled = el('save').disabled = el('discover').disabled = !next;
    if (!next) return null;
    const saleKey='official:'+next.sku;
    if (saleKey!==cacheKey) {
      cacheKey=saleKey;
      cachedSale=null;
      chrome.storage.local.get(saleKey).then(data=>{
        if (cacheKey===saleKey && data[saleKey] && !cachedSale) refreshCache(data[saleKey]);
      });
    }
    if (next.sold==null) next=wf.cached(next,cachedSale);
    if (!manualPrice && (!item || item.retail !== next.retail)) el('price').value = next.retail ?? '';
    const updated = wf.specs(next.sku);
    if (!item || JSON.stringify(updated) !== JSON.stringify(spec)) {
      key = 'saved:'+next.url;
      spec = updated;
      el('dimensions').textContent = [
        ...(spec.parts.length ? spec.parts : ['产品尺寸未提供']),
        '净重 ' + (spec.net ? spec.net + (!spec.gross && spec.kg ? ' · ' + spec.kg + ' kg' : '') : '未提供'),
        spec.box ? '包装原序 ' + spec.box + ' cm · ' + spec.volume + ' m³' : '包装尺寸及体积未提供',
        '毛重 ' + (spec.gross && spec.kg ? spec.kg + ' kg' : '未提供')
      ].join('\n');
      el('spec').textContent = [spec.cm && spec.cm+' cm',spec.kg && spec.kg+' kg'].filter(Boolean).join(' · ');
      mode();
    }
    if (JSON.stringify(item) !== JSON.stringify(next)) {
      if (!next.cachedAt && next.sold != null && (item?.cachedAt || item?.plus !== next.plus || item?.sold !== next.sold || item?.url !== next.url)) {
        chrome.storage.local.set({['official:'+next.sku]:{sold:next.sold,plus:next.plus,time:Date.now()}})
          .then(()=>chrome.runtime.sendMessage({found:next.sku})).catch(()=>{});
      }
      item = next;
      syncSource(item);
      const id = key;
      chrome.storage.local.get(id).then(data=>{
        if (id !== key || !data[id]) return;
        el('save').textContent = '★ 已收藏';
        if (next.retail != null) chrome.storage.local.set({[id]:next});
      });
      calculate();
    }
    return next;
  }
  return update;
}
