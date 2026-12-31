async function restoreTimers(){
  const data=await rankDB.get(null);
  for(const [key,t] of Object.entries(data)){
    if(key.startsWith('timer:pool:') && t.hours && !await chrome.alarms.get(key)){
      await chrome.alarms.create(key,{when:Math.max(Date.now()+60000,t.next),periodInMinutes:t.hours*60});
    }
  }
}
chrome.runtime.onStartup.addListener(restoreTimers);
chrome.runtime.onInstalled.addListener(restoreTimers);
chrome.alarms.onAlarm.addListener(({name:key})=>{
  if(!key.startsWith('timer:pool:'))return;
  navigator.locks.request('automatic-ranks',async()=>{
    const id=key.slice(6),data=await rankDB.get([id,key]),pool=data[id],timer=data[key];
    if(!pool||!timer)return chrome.alarms.clear(key);
    const current=async()=>(await rankDB.get(key))[key]?.token===timer.token;
    const run=Date.now();
    try{
      for(const term of pool.watch||pool.terms){
        if(!await current())return;
        const rows=await search(term);
        if(!await current())return;
        await saveRank(id,pool.seed,term,rows,run,'定时');
      }
      timer.note='已完成';
    }catch(e){timer.note='暂停本轮 · '+e.message}
    await navigator.locks.request(id,async()=>{
      if(await current())await rankDB.set({[key]:{...timer,note:new Date().toLocaleString()+' '+timer.note,next:(await chrome.alarms.get(key))?.scheduledTime||Date.now()+timer.hours*3600000}});
    });
  });
});
