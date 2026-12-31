const trends=(()=>{
  const $=id=>document.getElementById(id);
  const day=t=>{const d=new Date(t);return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/dayMs};
  const pos=l=>Number(l?.rank.match(/\d+/)?.[0])||null;
  const norm=s=>s.trim().toLowerCase().replace(/\s+/g,' ');
  const colors=['#74249c','#00786d','#bc5205'];
  let active,pool,logs=[],generation=0;
  function render(){
    const today=day(Date.now()),start=today-Number($('period').value)+1;
    const terms=[...new Set((pool.watch||pool.terms).map(norm))];
    const selected=$('single').value;
    const keys=selected?[selected]:terms;
    const plot=$('plot'),summary=$('ranks');
    plot.replaceChildren();summary.replaceChildren();
    const series=[];
    for(const [i,term] of terms.entries()){
      const list=logs.filter(l=>norm(l.term)===term),[last,prev]=list;
      const diff=pos(last)&&pos(prev)?pos(prev)-pos(last):null;
      const best=list.filter(l=>day(l.time)>=today-6).map(pos).filter(Boolean);
      const line=document.createElement('div');
      line.style.cssText='margin:6px 0;color:'+colors[i];
      line.textContent=term+'　'+(last?last.rank+'　'+(diff===null?'':diff>0?'↑ '+diff:diff<0?'↓ '+(-diff):'持平')+
        (best.length?'　7 天最佳 #'+Math.min(...best):'')+'　· 已读 '+last.n+' 款　'+new Date(last.time).toLocaleString():'暂无记录');
      summary.append(line);
    }
    for(const key of keys){
      const dates=new Map();
      for(const l of logs)if(norm(l.term)===key && day(l.time)>=start&&!dates.has(day(l.time)))dates.set(day(l.time),l);
      series.push({color:colors[terms.indexOf(key)]||colors[0],dates});
    }
    const points=series.flatMap(s=>[...s.dates.values()]);
    if(!points.length){plot.textContent='所选时段暂无记录';return}
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 960 230');svg.style.cssText='display:block;width:100%;max-height:300px';
    svg.setAttribute('aria-label','关键词排名，越靠上排名越高');
    plot.append(svg);
    function add(parent,tag,attrs,text){
      const n=document.createElementNS(svg.namespaceURI,tag);
      for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
      if(text!=null)n.textContent=text;
      parent.append(n);return n;
    }
    const max=Math.max(5,...points.map(pos)),left=start;
    const x=d=>55+875*(d-left)/(today-left),y=p=>p?16+145*(p-1)/(max-1):188;
    for(let i=0;i<=4;i++){
      const p=Math.round(1+(max-1)*i/4);
      add(svg,'line',{x1:50,x2:940,y1:y(p),y2:y(p),stroke:'#ece7f2'});
      add(svg,'text',{x:8,y:y(p)+5,fill:'#70617c'},'#'+p);
    }
    add(svg,'text',{x:6,y:193,fill:'#70617c'},'未见');
    const ticks=Math.min(7,today-left);
    for(let i=0;i<=ticks;i++){
      const d=left+Math.round(i*(today-left)/ticks);
      add(svg,'text',{x:x(d),y:220,'text-anchor':'middle',fill:'#70617c'},new Date(d*dayMs).toISOString().slice(5));
    }
    for(const {color,dates} of series){
      for(const [d,l] of dates){
        const p=pos(l),before=pos(dates.get(d-1));
        if(p&&before)add(svg,'line',{x1:x(d-1),y1:y(before),x2:x(d),y2:y(p),stroke:color,'stroke-width':2});
        const node=add(svg,'g',{transform:'translate('+x(d)+' '+y(p)+')',fill:color,stroke:color});
        add(node,'title',{},l.term+' · '+new Date(l.time).toLocaleString()+' · '+l.rank+' · 已读 '+l.n+' 款');
        if(!p)add(node,'path',{d:'M-4 -4L4 4M4 -4L-4 4','stroke-width':2});
        else if(l.rank.includes('· 广告'))add(node,'path',{d:'M0 -6L6 0L0 6L-6 0Z'});
        else add(node,'circle',{r:4});
      }
    }
  }
  async function update(id,record){
    const seq=++generation,changed=id!==active;
    active=id;pool=record;
    $('trend').hidden=!pool;
    if(!pool)return;
    const k='timer:'+id,h='trend:'+id,data=await rankDB.get([k,h]);
    if(seq!==generation)return;
    logs=rankHistory(pool,data[h]);
    const timer=data[k];
    $('frequency').value=String(timer?.hours||0);
    $('timerInfo').textContent=timer?'按已保存的监控词逐个打开后台搜索页 · 下次预计 '+new Date(timer.next).toLocaleString()+' '+(timer.note||''):'开启后按已保存的监控词逐个打开后台搜索页，需 Chrome 运行。';
    const selected=changed?'':$('single').value;
    const terms=new Set([...(pool.watch||pool.terms).map(norm),...logs.map(l=>norm(l.term))]);
    $('single').replaceChildren(new Option('当前监控词',''),...[...terms].map(t=>new Option(t,t)));
    if(terms.has(selected))$('single').value=selected;
    $('rankExport').disabled=!logs.length;
    render();
  }
  $('period').onchange=$('single').onchange=render;
  $('frequency').onchange=async()=>{
    const id=active,k='timer:'+id,hours=Number($('frequency').value);
    await navigator.locks.request(id,async()=>{
      if(!(await rankDB.get(id))[id])return;
      await chrome.alarms.clear(k);
      await rankDB.remove(k);
      if(hours){
        const next=Date.now()+hours*3600000;
        await chrome.alarms.create(k,{when:next,periodInMinutes:hours*60});
        await rankDB.set({[k]:{hours,next,token:crypto.randomUUID()}});
      }
    });
    update(active,pool);
  };
  $('rankExport').onclick=()=>chrome.runtime.sendMessage({exportRows:[
    ['查询时间','SKU','关键词','排名','展示类型','已读取款数','查询方式','售价 USD','平台5天销量','评论数','评分','折扣 %'],
    ...logs.map(l=>[new Date(l.time).toLocaleString(),pool.seed.sku,l.term,pos(l),l.rank.split('· ').pop(),l.n,l.source||'历史',l.retail,l.plus?l.sold+l.plus:l.sold,l.reviews,l.rating,l.discount?Number(l.discount):null])
  ]});
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==='local'&&active&&(changes['trend:'+active]||changes['timer:'+active]))update(active,pool);
  });
  return update;
})();
