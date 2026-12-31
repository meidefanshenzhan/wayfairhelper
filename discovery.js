const discovery=(()=>{
  const stop=new Set('the by and a with for of on in to or set an inch inches pack pcs piece modern large small'.split(' '));
  const words=s=>[...new Set((s.toLowerCase().replaceAll('organiser','organizer').match(/[a-z]{2,}/g)||[]).filter(w=>!stop.has(w)).map(w=>w.replace(/([^s])s$/,'$1')))];
  const types=/\b(?:toy storage|toy organizers?|office chairs?|vanity chairs?|desk chairs?|area rugs?|coffee tables?|dining tables?|bookcases?|bookshel(?:f|ves)|nightstands?|sofas?|dressers?|chairs?|desks?|tables?|rugs?|cabinets?|beds?|benches?|lamps?|mirrors?|curtains?|shelving|balloons?)\b/i;
  function queries(name){
    const tokens=words(name),kind=name.replace(/organiser/ig,'organizer').match(types)?.[0].toLowerCase();
    if(/toy (organizer|storage)/i.test(kind))return ['toy organizer','toy storage','toy organizer with bins'];
    const extras=tokens.filter(w=>!words(kind||'').includes(w));
    return [...new Set([kind ? [kind,...extras.filter(w=>/^(wood|wooden|metal|plastic|velvet|storage|kid|office|swivel|fabric|bin|outdoor|washable)$/.test(w)).slice(0,2)].join(' ') : tokens.slice(0,4).join(' '),kind||tokens.slice(0,2).join(' ')].filter(Boolean))];
  }
  function group(seed,row){
    const a=words(seed.name),b=words(row.name),shared=a.filter(w=>b.includes(w));
    const kind=words(seed.name.match(types)?.[0]||'');
    const same=kind.length && b.includes(kind.at(-1));
    if(!same && shared.length<2)return;
    let score=Math.round(200*shared.length/(a.length+b.length));
    const delta=seed.retail>0 && row.retail>0?Math.round(100*(row.retail/seed.retail-1)):null;
    let direct=kind.length?same && (shared.length>=2||a.length===1):score>=40;
    if(/toy (organizer|storage)/i.test(seed.name)){
      const t=row.name.toLowerCase();
      if(/toy cage|plush toy cage|wooden zoo|replacement bins|hammock/.test(t)||!b.includes('toy')&&!/kids?.*bin/.test(t))return;
      const bins=t.match(/(\d+)\s+(?:(?:removable|plastic|fabric|storage|toy)\s+)*bins?\b/);
      const width=x=>Number(x.match(/(\d+(?:\.\d+)?)\s*(?:"|”|''|inch(?:es)?)\s*(?:w\b|wide|toy)/i)?.[1]);
      const sw=width(seed.name+' '+(seed.about||'')),rw=width(t);
      const count=Number((seed.name+' '+(seed.about||'')).match(/(\d+)\s+(?:(?:plastic|storage|toy)\s+)*bins?\b/i)?.[1]);
      const bin=b.includes('bin')||b.includes('basket');
      const alt=/reading nook|bench|wall.mount|wardrobe|plushies|toy chest|stuffed animal/.test(t)&&(!bin||/bench|reading nook|wall.mount/.test(t));
      const wide=sw&&rw&&Math.abs(rw/sw-1)>.25;
      const diff=count&&bins&&(+bins[1]>count*2||+bins[1]<count/2);
      direct=bin&&!alt&&!wide&&!diff&&b.includes('toy');
      score=20+(bin?24:0)+(same?10:0)+(b.includes('toy')?8:0)-(alt?25:0);
      if(/wood|pine|plywood/.test(t)&&/wood/i.test(seed.name)){score+=8;shared.push('木质')}
      if(rw){shared.push(rw+' 英寸宽');if(sw)score+=wide?-15:15}
      if(bins){shared.push(bins[1]+' 盒');if(count)score+=diff?-15:Math.abs(count-bins[1])<=2?15:5}
      if(alt)shared.push('结构不同');
      score=Math.max(0,Math.min(100,score));
    }
    const label=!direct?'相关候选':delta!=null && row.retail<=seed.retail*.8?'低价竞品':'直接竞品';
    return {...row,label,score,delta,shared};
  }
  function cards(){
    const rows=[];
    const cutoff=[...document.querySelectorAll('h2,h3,[role=heading]')].find(h=>/^(recently viewed|you may also like|customers also viewed|recommended for you)$/i.test(h.textContent.trim()));
    const seen=new Set();
    for(const card of document.querySelectorAll(wf.cardSelector)){
      if(cutoff && (cutoff.compareDocumentPosition(card)&4))break;
      if(card.closest('[aria-roledescription="carousel" i],[id^="carousel-"],[aria-label="Items Scroller" i]')||card.querySelector('[href*="-l350-k~"]') && /see similar/i.test(card.innerText)&&!/quickview/i.test(card.innerText))continue;
      const link=card.matches('a[href*="/pdp/"]')?card:card.querySelector('a[href*="/pdp/"]');
      if(!link||card.closest('[hidden],[aria-hidden="true"]')||!card.getClientRects().length)continue;
      if(seen.has(link))continue;
      seen.add(link);
      const row=wf.read(card,link.href);
      if(row?.sku)rows.push({...row,ad:/\bsponsored\b/i.test(card.innerText)||!!card.querySelector('[aria-label*="sponsored" i]')});
    }
    return rows;
  }
  function matches(href,term){
    const u=new URL(href),norm=x=>x?.trim().toLowerCase().replace(/\s+/g,' ');
    return u.origin==='https://www.wayfair.com' && !u.pathname.includes('/pdp/') && norm(u.searchParams.get('keyword')||u.searchParams.get('redir'))===norm(term);
  }
  return {queries,group,cards,matches};
})();
if(location.hostname==='www.wayfair.com' && !location.pathname.includes('/pdp/')){
  chrome.runtime.onMessage.addListener((m,s,reply)=>{
    if(m?.research && s.url===chrome.runtime.getURL('desk.html') || m?.research && s.url?.startsWith(chrome.runtime.getURL('desk.html#'))){
      const term=new URL(location.href).searchParams.get('keyword');
      if(!discovery.matches(location.href,m.research))return reply({error:'搜索页已跳转，请检查登录或验证'});
      if(/captcha|verify you are human|access denied|just a moment/i.test(document.title)) return reply({error:'遇到访问验证，已停止'});
      reply({rows:discovery.cards()});
    }
  });
}
