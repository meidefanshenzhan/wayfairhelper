const supplyKey=id=>'supply:'+id;
const session=chrome.storage.session;
chrome.tabs.onRemoved.addListener(id=>session.remove(supplyKey(id)));
async function context(tab,depth=0){
  if(!tab||depth>4)return;
  const key=supplyKey(tab.id);
  const job=(await session.get(key))[key];
  if(job)return Date.now()-job.time<3600000 ? job : undefined;
  if(tab.openerTabId==null)return;
  const parent=await chrome.tabs.get(tab.openerTabId).catch(()=>null);
  const inherited=await context(parent,depth+1);
  if(inherited)await session.set({[key]:{...inherited,image:null}});
  return inherited && {...inherited,image:null};
}
async function supply(m,tab){
  if(m.action==='open'){
    if(!tab.url?.startsWith('https://www.wayfair.com/')||!/^https:\/\/www\.wayfair\.com\/.*\/pdp\//.test(m.url))return;
    const dest={alibaba:'https://www.1688.com/',taobao:'https://www.taobao.com/',pdd:'https://www.pinduoduo.com/'}[m.site];
    if(!dest)return;
    const t=await chrome.tabs.create({url:'about:blank',active:false,openerTabId:tab.id});
    await session.set({[supplyKey(t.id)]:{sku:m.sku,url:m.url,time:Date.now(),image:m.site==='alibaba'?m.image:null}});
    await chrome.tabs.update(t.id,{url:dest,active:true});
    return true;
  }
  if(m.action==='image'){
    if(!tab.url?.startsWith('https://www.wayfair.com/')||!/^https:\/\/assets\.wfcdn\.com\//.test(m.url))return;
    const res=await fetch(m.url,{credentials:'omit',signal:AbortSignal.timeout(12000)});
    if(!res.ok)return;
    const bytes=new Uint8Array(await res.arrayBuffer());
    if(bytes.length>10000000)return;
    let binary='';
    for(let i=0;i<bytes.length;i+=16384) binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
    return btoa(binary);
  }
  const job=await context(tab);
  if(!job)return;
  if(m.action==='job'){
    if(job.image)await session.set({[supplyKey(tab.id)]:{...job,image:null}});
    return job;
  }
  if(m.action==='quote' && /^https:\/\/detail\.1688\.com\/offer\/\d+\.html/.test(m.link) && Number.isFinite(m.price)&&m.price>0){
    await chrome.storage.local.set({['quote:'+job.url]:{price:m.price,link:m.link,time:Date.now()}});
    return true;
  }
}
chrome.runtime.onMessage.addListener((m,s,reply)=>{
  if(!m?.supply||!s.tab)return;
  supply(m,{...s.tab,url:s.url}).then(x=>reply(x??null),()=>reply(null));
  return true;
});
