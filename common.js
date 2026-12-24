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
      sku, url:link.href, name, retail, sold, plus:badge?.[2] || '',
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

  async function copy(button, rows) {
    const fields = ['sku','name','retail','rating','reviews','sold','revenue','url'];
    const cells = ['SKU','商品','售价 USD','评分','评论数','5天标记销量','5天销售额估算 USD','链接'];
    cells.push('销量来源');
    const lines = [cells.join('\t')];
    for (const item of rows) {
      lines.push(fields.map(key => {
        let value = String(item[key] ?? '').replace(/[\t\r\n]/g,' ');
        if (value && ['sold','revenue'].includes(key)) value += item.plus;
        return /^[=+@-]/.test(value) ? "'" + value : value;
      }).concat(item.estimate ? '评论估算 '+item.estimate+'%' : item.sold == null ? '暂无' : '页面标记').join('\t'));
    }
    const label = button.textContent;
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      button.textContent = '已复制 ' + rows.length + ' 条';
    } catch { button.textContent = '请允许剪贴板写入'; }
    setTimeout(()=>button.textContent=label,1800);
  }
  return { cardSelector, read, specs, copy };
})();
