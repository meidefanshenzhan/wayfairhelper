const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function search(term,stopped=()=>false){
  const url=new URL('https://www.wayfair.com/keyword.php');url.searchParams.set('keyword',term);
  const tab=await chrome.tabs.create({url:url.href,active:false});
  try{
    let prev='',stable=0,last=[];
    for(let i=0;i<35&&!stopped();i++){
      await wait(900);
      const res=await chrome.tabs.sendMessage(tab.id,{research:term}).catch(()=>null);
      if(res?.error)throw Error(res.error);
      if(!res?.rows?.length)continue;
      last=res.rows;
      const key=last.map(x=>x.sku+x.ad).join();
      stable=prev===key?stable+1:0;prev=key;
      if(stable>=3)break;
    }
    if(!last.length&&!stopped())throw Error(term+' 未读到商品，请检查搜索页加载或访问验证');
    return last;
  }finally{
    const now=await chrome.tabs.get(tab.id).catch(()=>null);
    if(now&&!now.active && now.url && discovery.matches(now.url,term))await chrome.tabs.remove(tab.id).catch(()=>{});
  }
}
const rankDB=chrome.storage.local, dayMs=86400000;
function rankHistory(pool,stored=[]){
  const unique=new Map();
  for(const log of [...(pool?.logs||[]),...stored]){
    if(log.display && Date.now()-log.time<365*dayMs)unique.set(log.term+'|'+log.time,log);
  }
  return [...unique.values()].sort((a,b)=>b.time-a.time);
}
async function saveRank(id,seed,term,rows,run,source){
  const pos=rows.findIndex(r=>r.sku===seed.sku)+1;
  const {ad,retail,sold,plus,rating,reviews,discount}=rows[pos-1]||{};
  const rank=pos?'第 '+pos+' 位 · '+(ad?'广告':'自然（未标广告）'):'本页未见';
  const log={display:true,term,rank,n:rows.length,time:Date.now(),run,source,retail,sold,plus,rating,reviews,discount};
  return navigator.locks.request(id,async()=>{
    const k='trend:'+id,data=await rankDB.get([id,k]);
    if(!data[id])throw Error('该种子已删除');
    await rankDB.set({[k]:rankHistory(data[id],[...(data[k]||[]),log])});
    return log;
  });
}
async function clearRanks(id){
  await navigator.locks.request(id,async()=>{
    await chrome.alarms.clear('timer:'+id);
    await rankDB.remove([id,'timer:'+id,'trend:'+id]);
  });
}
