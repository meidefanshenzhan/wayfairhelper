const discovery=(()=>{
  const stop=new Set('the by and a with for of on in to or set an inch inches pack pcs piece modern large small'.split(' '));
  const words=s=>[...new Set((s.toLowerCase().match(/[a-z]{2,}/g)||[]).filter(w=>!stop.has(w)).map(w=>w.replace(/([^s])s$/,'$1')))];
  const types=/\b(?:toy storage|toy organizers?|office chairs?|vanity chairs?|desk chairs?|area rugs?|coffee tables?|dining tables?|bookcases?|bookshel(?:f|ves)|nightstands?|sofas?|dressers?|chairs?|desks?|tables?|rugs?|cabinets?|beds?|benches?|lamps?|mirrors?|curtains?|shelving|balloons?)\b/i;
  function queries(name){
    const tokens=words(name),kind=name.match(types)?.[0].toLowerCase();
    const extras=tokens.filter(w=>!words(kind||'').includes(w));
    return [...new Set([kind ? [kind,...extras.slice(0,2)].join(' ') : tokens.slice(0,4).join(' '),kind||tokens.slice(0,2).join(' ')].filter(Boolean))];
  }
  function group(seed,row){
    const a=words(seed.name),b=words(row.name),shared=a.filter(w=>b.includes(w));
    const kind=words(seed.name.match(types)?.[0]||'');
    const same=kind.length && b.includes(kind.at(-1));
    if(!same && shared.length<2)return;
    const score=Math.round(200*shared.length/(a.length+b.length));
    const delta=seed.retail>0 && row.retail>0?Math.round(100*(row.retail/seed.retail-1)):null;
    const direct=kind.length?same && (shared.length>=2||a.length===1):score>=40;
    const label=!direct?'相关候选':delta!=null && delta<=-20?'低价竞品':'直接竞品';
    return {...row,label,score,delta,shared};
  }
  function cards(){
    const rows=[];
    for(const card of document.querySelectorAll(wf.cardSelector)){
      const link=card.matches('a[href*="/pdp/"]')?card:card.querySelector('a[href*="/pdp/"]');
      if(!link||card.closest('[hidden],[aria-hidden="true"]')||!card.getClientRects().length)continue;
      const row=wf.read(card,link.href);
      if(row?.name)rows.push({...row,ad:/\bsponsored\b/i.test(card.textContent)||/[?&](adTypeId|auctionId)=/i.test(link.href)||!!card.querySelector('[aria-label*="sponsored" i]')});
    }
    return rows;
  }
  return {queries,group,cards};
})();
if(location.hostname==='www.wayfair.com' && !location.pathname.includes('/pdp/')){
  chrome.runtime.onMessage.addListener((m,s,reply)=>{
    if(m?.research && s.url===chrome.runtime.getURL('desk.html') || m?.research && s.url?.startsWith(chrome.runtime.getURL('desk.html#'))){
      const term=new URL(location.href).searchParams.get('keyword');
      if(term!==m.research)return reply({error:'搜索页已跳转，请检查登录或验证'});
      if(/captcha|verify you are human|access denied|just a moment/i.test(document.title)) return reply({error:'遇到访问验证，已停止'});
      reply({rows:discovery.cards()});
    }
  });
}
