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
const groups=['全部','直接竞品','低价竞品','相关候选'];
function show(){
  $('history').replaceChildren();
  for(const [k,r] of Object.entries(records))$('history').add(new Option(r.seed.sku,k));
  $('history').value=id||'';
  record=records[id];
  $('seed').replaceChildren();
  for(const k of ['go','terms','remove','filter','download'])$(k).disabled=!record;
  $('status').textContent='';
  $('terms').value=record?.terms.join(', ')||'';
  if(record){
    product($('seed'),record.seed);
    append($('seed'),'strong',record.seed.retail?'$'+record.seed.retail:'—');
  }else $('seed').textContent='打开 Wayfair 商品详情页，点击「寻找竞品」即可开始。';
  draw();
}
function draw(){
  const rows=record?.rows||[], chosen=$('filter').value||groups[0];
  $('filter').replaceChildren();
  for(const g of groups)$('filter').add(new Option(g+' · '+rows.filter(r=>g===groups[0]||r.label===g).length,g));
  $('filter').value=chosen;
  visible=rows.filter(r=>chosen===groups[0]||r.label===chosen);
  $('download').disabled=!visible.length;
  for(const k of ['ranks','logs','matches'])$(k).replaceChildren();
  for(const log of record?.logs||[]){
    const line=log.term+'　·　'+log.rank+'　·　已读取 '+log.n+' 款　'+new Date(log.time).toLocaleString();
    append($('logs'),'div',line);
    if(log.run===record.run)append($('ranks'),'div',line);
  }
  if(!visible.length)return;
  const table=append($('matches'),'table',''),head=table.insertRow();
  for(const t of ['主图','商品 / 命中词','分组','售价','价差','平台5天','评分','评论',''])append(head,'th',t);
  for(const r of visible){
    const tr=table.insertRow(),img=tr.insertCell();
    if(r.image)append(img,'img','').src=r.image;
    const cell=tr.insertCell();product(cell,{...r,image:''});cell.append(document.createElement('br'));
    append(cell,'small',r.shared.join(' · '));
    for(const v of [r.label,r.retail?'$'+r.retail:null,r.delta==null?null:r.delta+'%',r.sold==null?null:r.sold+(r.plus||''),r.rating,r.reviews])tr.insertCell().textContent=v??'—';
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
    for(let i=0;i<24&&!cancel;i++){
      await wait(900);
      const res=await chrome.tabs.sendMessage(tab.id,{research:term}).catch(()=>null);
      if(res?.error)throw Error(res.error);
      if(!res?.rows?.length)continue;
      last=res.rows;
      const key=last.map(x=>x.sku).join();
      stable=prev===key?stable+1:0;prev=key;
      if(stable>=3)break;
    }
    if(!last.length&&!cancel)throw Error('未读到商品，请检查搜索页加载或访问验证');
    return last;
  }finally{
    const now=await chrome.tabs.get(tab.id).catch(()=>null);
    if(now&&!now.active && now.url===url.href)await chrome.tabs.remove(tab.id).catch(()=>{});
  }
}
async function run(){
  const terms=[...new Set($('terms').value.split(/[,，\n]/).map(x=>x.trim()).filter(Boolean))];
  if(!terms.length||terms.length>3)return $('status').textContent='请填写 1 至 3 个搜索词组';
  if(busy)return;
  busy=true;cancel=false;
  for(const k of ['terms','go','history','remove'])$(k).disabled=true;
  $('stop').hidden=false;
  const pool=new Map(),run=Date.now(),seed=record.seed;
  $('filter').value=groups[0];
  let done=0;
  try{
    for(const term of terms){
      $('status').textContent='正在搜索 '+(done+1)+' / '+terms.length+' · '+term;
      const rows=await search(term);
      if(cancel)break;
      const ranks=[false,true].map(ad=>rows.filter(r=>r.ad===ad).findIndex(r=>r.sku===seed.sku)+1);
      const rank=[ranks[0]?'非广告位约第 '+ranks[0]+' 位':'',ranks[1]?'广告第 '+ranks[1]+' 位':''].filter(Boolean).join(' / ')||'样本内未见';
      const cache=await db.get(rows.map(r=>'official:'+r.sku));
      for(let r of rows){
        if(r.sku===seed.sku)continue;
        if(r.sold==null)r=wf.cached(r,cache['official:'+r.sku]);
        const match=discovery.group(seed,r);
        if(match&&(!pool.has(r.sku)||pool.get(r.sku).sold==null&&r.sold!=null))pool.set(r.sku,match);
      }
      record.logs=[{term,rank,n:rows.length,time:Date.now(),run},...record.logs].slice(0,30);
      Object.assign(record,{run,terms,rows:[...pool.values()].sort((a,b)=>b.score-a.score).slice(0,120)});
      await db.set({[id]:record});done++;draw();
    }
    $('status').textContent=(cancel?'已停止':'完成')+' · '+done+' 组搜索 · '+record.rows.length+' 款候选（最多 120 款）';
  }catch(e){$('status').textContent=e.message+'。保留已完成的结果。'}
  finally{busy=false;$('stop').hidden=true;for(const k of ['terms','go','history','remove'])$(k).disabled=false}
}
$('history').onchange=()=>{id=$('history').value;show()};
$('filter').onchange=draw;$('go').onclick=run;$('stop').onclick=()=>cancel=true;
$('download').onclick=()=>wf.excel(visible);
$('remove').onclick=async()=>{if(confirm('删除当前种子的竞品及排名记录？')){await db.remove(id);delete records[id];id=Object.keys(records)[0];show()}};
id=Object.keys(records)[0];
const seed=incoming && (await chrome.storage.session.get(incoming))[incoming];
if(seed?.sku && incoming.startsWith('seed:')){
  await chrome.storage.session.remove(incoming);
  history.replaceState(null,'',location.pathname);
  id='pool:'+seed.url;
  records[id]={terms:discovery.queries(seed.name),rows:[],logs:[],...records[id],seed};
  await db.set({[id]:records[id]});
}
show();
if(seed?.sku)await run();
})();
