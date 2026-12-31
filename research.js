(async()=>{
const $=id=>document.getElementById(id), db=chrome.storage.local;
const append=(parent,tag,text)=>{const e=document.createElement(tag);e.textContent=text;parent.append(e);return e};
function product(parent,row){
  if(row.image)append(parent,'img','').src=row.image;
  const a=append(parent,'a',row.sku+' · '+row.name);
  a.href=row.url;a.target='_blank';a.rel='noopener';
}
const records=Object.fromEntries(Object.entries(await db.get(null)).filter(([k])=>k.startsWith('pool:')));
const incoming=location.hash.slice(1);
let id,record,busy=false,cancel=false,visible=[];
const groups=['全部','高度相似','直接竞品','低价竞品','相关候选'];
function show(){
  $('history').replaceChildren();
  for(const [k,r] of Object.entries(records))$('history').add(new Option(r.seed.sku,k));
  $('history').value=id||'';
  record=records[id];
  if(record&&!record.version)record.terms=discovery.queries(record.seed.name);
  $('seed').replaceChildren();
  $('watch').value=(record?.watch||record?.terms||[]).join(', ');
  $('track').disabled=!record;
  for(const k of ['go','terms','remove','filter','download'])$(k).disabled=!record;
  $('status').textContent='';
  $('terms').value=record?.terms.join(', ')||'';
  if(record){
    product($('seed'),record.seed);
    append($('seed'),'strong',record.seed.retail?'$'+record.seed.retail:'—');
  }else $('seed').textContent='打开 Wayfair 商品详情页，点击「寻找竞品」即可开始。';
  draw();
}
const low=r=>record.seed.retail>0 && r.retail>0 && r.retail<=record.seed.retail*.8;
const category=r=>r.label==='低价竞品'?'直接竞品':r.label;
const include=(r,g)=>g==='全部'||(g==='低价竞品'?low(r):category(r)===g);
function draw(){
  $('visual').disabled=busy||!record?.rows.length;
  $('performance').textContent=record?.benchmark||'';
  const rows=record?.rows||[], chosen=$('filter').value||groups[0];
  $('filter').replaceChildren();
  for(const g of groups)$('filter').add(new Option(g+' · '+rows.filter(r=>include(r,g)).length,g));
  $('filter').value=chosen;
  visible=rows.filter(r=>include(r,chosen));
  $('lookupPool').disabled=busy||!visible.some(r=>r.sold==null);
  $('download').disabled=!visible.length;
  for(const k of ['ranks','logs','matches'])$(k).replaceChildren();
  for(const log of record?.logs||[]){
    const line=(log.display?'':'旧版未核实 · ')+log.term+'　·　'+log.rank+'　·　已读取 '+log.n+' 款　'+new Date(log.time).toLocaleString();
    append($('logs'),'div',line);
    if(log.run===(record.watchRun||record.run))append($('ranks'),'div',line);
  }
  if(!visible.length)return;
  const table=append($('matches'),'table',''),head=table.insertRow();
  for(const t of ['主图','商品 / 命中词','分组','售价','价差','平台5天','评分','评论',''])append(head,'th',t);
  for(const r of visible){
    const tr=table.insertRow(),img=tr.insertCell();
    if(r.image)append(img,'img','').src=r.image;
    const cell=tr.insertCell();product(cell,{...r,image:''});cell.append(document.createElement('br'));
    append(cell,'small','匹配 '+r.score+' 分 · '+(r.photo!=null?'图片 '+r.photo+' 分 · ':'')+r.shared.join(' · '));
    for(const v of [category(r)+(low(r)?' · 低价':''),r.retail?'$'+r.retail:null,r.delta==null?null:r.delta+'%',r.sold==null?null:r.sold+(r.plus||''),r.rating,r.reviews])tr.insertCell().textContent=v??'—';
    const save=append(tr.insertCell(),'button','收藏');
    save.onclick=async()=>{await db.set({['saved:'+r.url]:r});save.textContent='已收藏'};
  }
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function search(term){
  const url=new URL('https://www.wayfair.com/keyword.php');url.searchParams.set('keyword',term);
  const tab=await chrome.tabs.create({url:url.href,active:false});
  try{
    let prev='',stable=0,last=[];
    for(let i=0;i<35&&!cancel;i++){
      await wait(900);
      const res=await chrome.tabs.sendMessage(tab.id,{research:term}).catch(()=>null);
      if(res?.error)throw Error(res.error);
      if(!res?.rows?.length)continue;
      last=res.rows;
      const key=last.map(x=>x.sku+x.ad).join();
      stable=prev===key?stable+1:0;prev=key;
      if(stable>=3)break;
    }
    if(!last.length&&!cancel)throw Error(term+' 未读到商品，请检查搜索页加载或访问验证');
    return last;
  }finally{
    const now=await chrome.tabs.get(tab.id).catch(()=>null);
    if(now&&!now.active && now.url && discovery.matches(now.url,term))await chrome.tabs.remove(tab.id).catch(()=>{});
  }
}
async function run(monitor=false){
  const terms=[...new Set($(monitor?'watch':'terms').value.split(/[,，\n]/).map(x=>x.trim()).filter(Boolean))];
  if(!terms.length||terms.length>3)return $('status').textContent='请填写 1 至 3 个搜索词组';
  if(busy)return;
  busy=true;cancel=false;
  for(const k of ['terms','go','history','remove','watch','track'])$(k).disabled=true;
  $('visual').disabled=true;
  $('stop').hidden=false;
  $('lookupPool').disabled=true;
  if(!monitor)record.version=1;
  if(monitor){record.watch=terms;await db.set({[id]:record})}
  const pool=new Map(),run=Date.now(),seed=record.seed;
  $('filter').value=groups[0];
  let done=0;
  try{
    for(const term of terms){
      $('status').textContent='正在搜索 '+(done+1)+' / '+terms.length+' · '+term;
      const rows=await search(term);
      if(cancel)break;
      const pos=rows.findIndex(r=>r.sku===seed.sku)+1;
      const rank=pos?'第 '+pos+' 位 · '+(rows[pos-1].ad?'广告':'自然（未标广告）'):'本页未见';
      if(!monitor){
      const cache=await db.get(rows.map(r=>'official:'+r.sku));
      for(let r of rows){
        if(r.sku===seed.sku)continue;
        if(r.sold==null)r=wf.cached(r,cache['official:'+r.sku]);
        const match=discovery.group(seed,r);
        if(match&&(!pool.has(r.sku)||pool.get(r.sku).sold==null&&r.sold!=null))pool.set(r.sku,match);
      }
      }
      record.logs=[{display:true,term,rank,n:rows.length,time:Date.now(),run},...record.logs].slice(0,30);
      if(monitor)record.watchRun=run;
      else Object.assign(record,{benchmark:null,run,terms,rows:[...pool.values()].sort((a,b)=>b.score-a.score).slice(0,120)});
      await db.set({[id]:record});done++;draw();
    }
    $('status').textContent=(cancel?'已停止':'完成')+' · '+done+' 组搜索'+(monitor?' · 排名已记录':' · '+record.rows.length+' 款候选（最多 120 款）');
  }catch(e){$('status').textContent=e.message+'。保留已完成的结果。'}
  finally{busy=false;draw();$('stop').hidden=true;for(const k of ['terms','go','history','remove','watch','track'])$(k).disabled=false}
}
$('history').onchange=()=>{id=$('history').value;show()};
$('filter').onchange=draw;$('go').onclick=()=>run();$('track').onclick=()=>run(true);$('stop').onclick=()=>cancel=true;
$('visual').onclick=async()=>{
  if(busy)return;
  busy=true;cancel=false;
  const controls=['visual','filter','history','remove','go','track','lookupPool','download'];
  controls.forEach(k=>$(k).disabled=true);
  $('stop').hidden=false;
  try{
    record.benchmark=await comparePhotos(record.seed,record.rows,msg=>$('status').textContent=msg,()=>cancel);
    $('status').textContent='';
    await db.set({[id]:record});
  }catch(e){$('status').textContent=e.message}
  finally{busy=false;$('stop').hidden=true;controls.forEach(k=>$(k).disabled=false);draw()}
};
const checked=new Set();
$('lookupPool').onclick=async()=>{
  if(busy)return;
  const queue=visible.filter(r=>r.sold==null&&!checked.has(r.sku)).slice(0,10);
  if(!queue.length){checked.clear();$('status').textContent='本轮已查完，未显示不代表零销量。';return}
  busy=true;cancel=false;
  const token=crypto.randomUUID();
  $('stop').hidden=false;
  $('stop').onclick=()=>{cancel=true;chrome.runtime.sendMessage({cancel:token}).catch(()=>{})};
  const controls=['history','remove','filter','go','track','lookupPool','visual'];
  controls.forEach(k=>$(k).disabled=true);
  let hits=0;
  try{
    for(const r of queue){
      if(cancel)break;
      $('status').textContent='补查中 · '+r.sku;
      const result=await chrome.runtime.sendMessage({lookup:r.url,sku:r.sku,token});
      if(result==='stop')break;
      checked.add(r.sku);
      const k='official:'+r.sku,cache=(await db.get(k))[k];
      Object.assign(r,wf.cached(r,cache));
      if(r.sold!=null)hits++;
    }
    await db.set({[id]:record});
    $('status').textContent='本次补到 '+hits+' 款平台销量';
  }catch(e){$('status').textContent=e.message}
  finally{
    busy=false;controls.forEach(k=>$(k).disabled=false);
    $('stop').hidden=true;$('stop').onclick=()=>cancel=true;draw();
    $('lookupPool').textContent=visible.some(r=>r.sold==null&&!checked.has(r.sku))?'继续补查':'补查销量';
  }
};
$('download').onclick=()=>wf.excel(visible.map(r=>({...r,label:category(r)+(low(r)?' · 低价':'')})));
$('remove').onclick=async()=>{if(confirm('删除当前种子的竞品及排名记录？')){await db.remove(id);delete records[id];id=Object.keys(records)[0];show()}};
id=Object.keys(records)[0];
const seed=incoming && (await chrome.storage.session.get(incoming))[incoming];
if(seed?.sku && incoming.startsWith('seed:')){
  await chrome.storage.session.remove(incoming);
  history.replaceState(null,'',location.pathname);
  id='pool:'+seed.url;
  if(records[id] && !records[id].version)records[id].terms=discovery.queries(seed.name);
  records[id]={version:1,terms:discovery.queries(seed.name),rows:[],logs:[],...records[id],seed};
  await db.set({[id]:records[id]});
}
show();
if(seed?.sku)await run();
})();
