async function comparePhotos(seed,rows,progress,stop){
  const start=performance.now(),worker=new Worker('vision-worker.js');
  let seq=0,ms=0,hits=0,done=0,net=0;
  const jobs=new Map(),features=new Map(),cache=chrome.storage.local;
  worker.onmessage=({data:d})=>{ms+=d.ms||0;jobs.get(d.id)?.(d.f);jobs.delete(d.id)};
  const urls=[...new Set([seed,...rows].map(r=>r.image).filter(Boolean))],total=urls.length;
  // Bound the number of locally cached embeddings without touching saved products.
  if(cache.getKeys){
    const keys=(await cache.getKeys()).filter(k=>k.startsWith('vision1:'));
    if(keys.length>900)await cache.remove(keys.slice(0,keys.length-800));
  }
  const key=u=>'vision1:'+u,old=await cache.get(urls.map(key));
  async function pump(){
    while(urls.length&&!stop()){
      const u=urls.shift();
      try{
        if(old[key(u)]){features.set(u,old[key(u)]);hits++;continue}
        if(!/^https:\/\/assets\.wfcdn\.com\//i.test(u))continue;
        const t=performance.now();
        const res=await fetch(u,{credentials:'omit',signal:AbortSignal.timeout(12000)});
        if(!res.ok)continue;
        const blob=await res.blob();net+=performance.now()-t;
        const f=await new Promise(resolve=>{
          const id=++seq,timeout=setTimeout(()=>{jobs.delete(id);resolve()},15000);
          jobs.set(id,value=>{clearTimeout(timeout);resolve(value)});
          worker.postMessage({id,blob});
        });
        if(f){features.set(u,f);await cache.set({[key(u)]:f})}
      }catch{}finally{progress('主图分析 '+(++done)+' / '+total+' · 缓存 '+hits)}
    }
  }
  try{await Promise.all(Array.from({length:5},pump))}finally{worker.terminate()}
  if(stop())return '已停止，已计算的图片可复用';
  const a=features.get(seed.image);
  if(!a)throw Error('种子主图读取失败，请刷新商品页重新寻找竞品');
  let count=0;
  for(const r of rows){
    const b=features.get(r.image);
    if(!b)continue;
    count++;
    r.baseScore??=r.score;r.baseLabel??=r.label;
    r.photo=Math.min(100,Math.round(a.reduce((sum,v,i)=>sum+v*b[i],0)/1e6));
    r.score=Math.round(.55*r.baseScore+.45*r.photo);
    r.label=r.photo>=90&&r.baseScore>=70?'高度相似':r.baseLabel==='低价竞品'?'直接竞品':r.baseLabel;
  }
  rows.sort((a,b)=>b.score-a.score);
  return '已分析 '+count+' / '+rows.length+' 款 · 总耗时 '+((performance.now()-start)/1000).toFixed(2)+' 秒 · 推理 '+(ms/1000).toFixed(2)+' 秒 · 图片请求累计 '+(net/1000).toFixed(1)+' 秒（并行） · 缓存 '+hits+' 张';
}
