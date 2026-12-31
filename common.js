const wf = (() => {
  const sales = new Map();
  const soldPattern = /([\d,]+)(\+?)\s*sold\s+in\s+(?:the (?:last |past )?)?5\s*days/i;
  window.addEventListener('wayfair-sales-message', ({detail}) => {
    const {page, sku, message} = JSON.parse(detail);
    const match = message.match(soldPattern);
    if (page !== location.href || !match || !sku) return;
    sales.set(sku.toUpperCase(), match);
    window.dispatchEvent(new Event('wayfair-sales-ready'));
  });
  const cardSelector = '[data-test-id="ListingCard"],[data-listing-card-index],[data-testid="ListingCard"]';
  const number = value => value ? Number(value.replaceAll(',', '')) : null;
  const compact = value => value?.replace(/\s+/g, ' ').trim() || '';
  function read(element, url, detail = false) {
    const link = new URL(url, location.href);
    const sku = link.pathname.match(/([a-z]+\d+)\.html/i)?.[1]?.toUpperCase();
    if (!sku || link.hostname !== 'www.wayfair.com') return;
    const variant = link.searchParams.get('piid');
    link.search = variant ? '?piid=' + encodeURIComponent(variant) : '';
    link.hash = '';
    const query = selector => element.querySelector(selector);
    const title = query(detail ? '[data-rtl-id="listingHeaderNameHeading"],h1' : '[data-test-id="ListingCard-ListingCardName-Text"],h2,h3');
    let price = query(detail ? '[data-test-id="PricingFull-leadPrice"]' :
      '[data-test-id="StandardPricingPrice-SALE"],[data-test-id="StandardPricingPrice-PRIMARY"],[data-test-id="PriceDisplay"]');
    let area = element;
    if (detail) {
      if (!title) return;
      if (!price) {
        price = [...element.querySelectorAll('[data-test-id="PriceDisplay"],[itemprop="price"]')].find(node =>
          !node.closest(cardSelector + ',del,s') && (title.compareDocumentPosition(node) & 4));
      }
      area = title;
      while (area.parentElement && !area.contains(price) && area.parentElement !== document.body) area = area.parentElement;
      if (!price || area.querySelector(cardSelector)) area = title.parentElement;
    }
    const text = compact(area.innerText || area.textContent);
    const accessible = compact([...area.querySelectorAll('[aria-label]')].map(el => el.ariaLabel || el.getAttribute('aria-label')).join(' '));
    const badge = (text + ' ' + accessible + ' ' + compact(area.textContent)).match(soldPattern) || sales.get(sku);
    const reviews = compact(query('[data-rtl-id="reviewsRatingReviewCount"]')?.textContent) || text;
    const rating = (text + ' ' + accessible).match(/([0-5]\.\d+)\s*(?:out of 5|stars)/i);
    const name = compact(title?.textContent || query('img')?.alt || query('a[href*="/pdp/"]')?.getAttribute('aria-label'));
    const dollars = compact(price?.textContent || (detail ? '' : text)).match(/\$\s*([\d,]+(?:\.\d{1,2})?)/);
    const sold = number(badge?.[1]);
    const retail = number(dollars?.[1] || price?.getAttribute('content'));
    return {
      sku, image:imageUrl(element,detail), url:link.href, name, retail, sold, plus:badge?.[2] || '',
      rating:number(rating?.[1]),
      reviews:number(reviews.match(/([\d,]+)\s*(?:reviews?|total votes)/i)?.[1] || reviews.match(/\(([\d,]+)\)/)?.[1]),
      revenue:sold != null && retail != null ? Math.round(sold * retail * 100) / 100 : null
    };
  }

  function specs(sku) {
    const values = {};
    const specKey = /^(Table|Chair|Overall Dimensions|Pile Height|Overall Product Weight|Package Weight|Shipping Weight|Package Dimensions|Shipping Dimensions)$/i;
    for (const script of document.scripts) {
      if (script.src || !script.textContent.includes('ListingVariantStructuredDimension')) continue;
      const text = script.textContent.replaceAll('\\"','"');
      for (const match of text.matchAll(/"key":"([^"]+)","value":"([^"]+)"/g)) {
        if (!specKey.test(match[1])) continue;
        const owner = text.slice(match.index,match.index+3000).match(/"sku":"([^"]+)"/i);
        if (owner?.[1].toUpperCase() === sku) values[match[1]] = match[2];
      }
    }
    for (const row of document.querySelectorAll('tr,dt,[data-test-id*="imension"]')) {
      if (row.closest(cardSelector)) continue;
      const label = row.matches('dt') ? row : row.firstElementChild;
      const key = compact(label?.textContent);
      if (specKey.test(key)) {
        const value = compact(label.nextElementSibling?.textContent);
        if (value) values[key] = value;
      }
    }
    const dimensions = value => [...(value || '').matchAll(/([\d.]+)\s*(?:''|"|″|in\b|cm\b)/gi)].map(m=>Number(m[1])*(/cm/i.test(m[0]) ? 1 : 2.54));
    const box = dimensions(values['Package Dimensions'] || values['Shipping Dimensions']);
    const gross = values['Package Weight'] || values['Shipping Weight'];
    const weight = gross || values['Overall Product Weight'] || '';
    const mass = weight.match(/(\d+(?:\.\d+)?)\s*(lb|kg)/i);
    const overall = dimensions(values['Overall Dimensions']);
    const sides = box.length === 3 ? box : overall;
    const parts = [];
    for (const [key,label] of Object.entries({'Overall Dimensions':'产品',Table:'桌子',Chair:'椅子'})) {
      const sizes = dimensions(values[key]);
      if (!sizes.length) continue;
      const axes = [...values[key].matchAll(/\b([HLWD])\b/gi)].map(m=>m[1].toUpperCase());
      if (sizes.length !== 3) {
        const labels = { L:'长', W:'宽', H:'高', D:'深' };
        const names = axes.length === sizes.length ? axes.map(axis=>labels[axis]).join('×') : '原序';
        parts.push(label + ' ' + names + ' ' + sizes.map(n=>n.toFixed(1)).join(' × ') + ' cm');
        continue;
      }
      const order = axes.includes('L') ? ['L',axes.includes('W') ? 'W' : 'D','H'] : ['D','W','H'];
      const sorted = order.every(axis=>axes.includes(axis));
      const lengths = sorted ? order.map(axis=>sizes[axes.indexOf(axis)]) : sizes;
      parts.push(label + (sorted ? ' 长×宽×高 ' : ' 原序 ') + lengths.map(n=>n.toFixed(1)).join(' × ') + ' cm');
    }
    const pile = dimensions(values['Pile Height'])[0];
    if (pile != null) parts.push('绒高 ' + (pile * 10).toFixed(1) + ' mm');
    return {
      parts,
      box:box.length === 3 ? box.map(n=>n.toFixed(1)).join(' × ') : '',
      net:values['Overall Product Weight'] || '',
      cm:dimensions(values['Overall Dimensions']).map(x=>x.toFixed(1)).join(' × '),
      kg:mass ? +(Number(mass[1]) * (/lb/i.test(mass[2]) ? 0.45359237 : 1)).toFixed(3) : null,
      gross:Boolean(gross),
      packaged:box.length === 3,
      volume:sides.length===3 ? +(sides.reduce((a,b)=>a*b)/1e6).toFixed(5) : null
    };
  }

  function imageUrl(element,detail) {
    const selector = detail ? '[data-clio-id^="MediaTrayImage::"] img,[data-name="MediaTray"] img' : 'img';
    let best = '', score = -1;
    for (const img of element.querySelectorAll(selector)) {
      const url = [img.currentSrc,img.dataset.src,img.src].find(x=>/^https:\/\/assets\.wfcdn\.com\//i.test(x));
      if (!url || /wayfair[+%\s_-]*(?:20)?verified|badge|logo|swatch|icon\b/i.test(img.alt+' '+url.split('/').pop())) continue;
      const size = Math.max(img.width,img.naturalWidth,Number(url.match(/resize-[hw](\d+)/)?.[1]||0));
      if (size && size < 100) continue;
      const rank = Math.min(size,600)+(img.alt ? 50 : 0);
      if (rank > score) { best=url; score=rank; }
      if (detail) break;
    }
    return best || (detail && element.querySelector('meta[property="og:image"]')?.content) || '';
  }

  function cached(row,hit) {
    if (!hit || hit.sold == null || Date.now()-hit.time >= 86400000 || !hit.time) return row;
    return {...row,sold:hit.sold,plus:hit.plus || '',cachedAt:hit.time,
      source:'平台缓存 · '+new Date(hit.time).toLocaleString(),
      revenue:row.retail == null ? null : +(row.retail*hit.sold).toFixed(2)};
  }

  function listing() {
    const text = el => compact(el?.textContent);
    function context(el) {
      try { return JSON.parse(el.dataset.clioContext || '{}'); } catch { return {}; }
    }
    const variants = [];
    const selected = [];
    for (const group of document.querySelectorAll('[data-clio-id^="MarketplaceListingChoiceCategory::"],[data-test-id="pdp-ch-categoryComponent"]')) {
      const label = context(group).optionCategory || text(group).split(':')[0];
      const names = new Set();
      for (const choice of group.querySelectorAll('[data-clio-id^="MarketplaceListingChoice::"],option,[data-optionid-id]')) {
        const name = context(choice).optionName || choice.querySelector('img')?.alt || text(choice);
        if (name) names.add(name.replace(/\s+selected$/i,''));
      }
      if (names.size) variants.push(label+'：'+[...names].join(' / '));
      const current = group.querySelector('[aria-checked="true"],[aria-pressed="true"],option:checked');
      selected.push(current ? label+'：'+(current.querySelector('img')?.alt || text(current)) : text(group).slice(0,150));
    }
    const about = text(document.querySelector('[data-name="RomanceCopy"],[data-clio-id^="RomanceCopy::"]')).replace(/^About This Product\s*/i,'');
    const features = [...document.querySelectorAll('[data-name="FeatureBullets"] li,[data-clio-id^="FeatureBullets::"] li')].map(text).filter(Boolean);
    const specs = [];
    for (const term of document.querySelectorAll('[data-name="DescriptionSection"] dt,dl[data-hb-id="DescriptionList"] dt')) {
      if (term.nextElementSibling?.matches('dd')) specs.push(text(term)+'：'+text(term.nextElementSibling));
    }
    return {selected:selected.join('\n'),variants:variants.join('\n'),about,features:[...new Set(features)],specs:[...new Set(specs)].join('\n')};
  }

  function table(rows,detail) {
    const headers = ['SKU','商品','售价 USD','评分','评论数','5天销量','5天销售额估算 USD','链接','销量来源','主图链接'];
    const extra = detail ? listing() : null;
    const grouped=rows.some(r=>r.label && r.shared);
    if(grouped)headers.push('竞品分组','与种子价差','共同词','匹配分','主图分');
    if (extra) headers.push('当前选项','变体选项','About This Product',...extra.features.map((_,i)=>'Feature '+(i+1)),'Specifications');
    const data = rows.map(item=>{
      const source = item.estimate ? '评论估算 '+item.estimate+'%' : item.sold == null ? '暂无' : item.source || '页面标记';
      const marked = n => n == null ? '' : item.plus ? n+'+' : n;
      const values = [item.sku,item.name,item.retail,item.rating,item.reviews,marked(item.sold),marked(item.revenue),item.url,source,item.image || ''];
      if(grouped)values.push(item.label||'',item.delta==null?'':item.delta+'%',item.shared?.join(' / ')||'',item.score??'',item.photo??'');
      if (extra) values.push(extra.selected,extra.variants,extra.about,...extra.features,extra.specs);
      return values;
    });
    return [headers,...data];
  }

  async function copy(button, rows, detail=false) {
    const lines = table(rows,detail).map(row=>row.map(cell=>{
      const value = String(cell ?? '').replace(/\r?\n/g,' | ').replace(/\t/g,' ');
      return /^[=+@-]/.test(value) ? "'" + value : value;
    }).join('\t'));
    const label = button.textContent;
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      button.textContent = '已复制 ' + rows.length + ' 条';
    } catch { button.textContent = '请允许剪贴板写入'; }
    setTimeout(()=>button.textContent=label,1800);
  }
  async function excel(rows,detail=false) {
    const ok = await chrome.runtime.sendMessage({exportRows:table(rows,detail)}).catch(()=>false);
    if (!ok) alert('无法创建导出页，请重新加载扩展后再试。');
  }
  return {cached,cardSelector,read,specs,copy,excel,table};
})();
