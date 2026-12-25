function sourcing(el,calculate,getItem) {
  const send=(action,data)=>chrome.runtime.sendMessage({supply:true,action,...data});
  let chosen='',url='';
  const status=el('findStatus');
  function gallery(){
    const images=new Set([getItem()?.image]);
    for(const img of document.querySelectorAll('[data-clio-id^="MediaTrayImage::"] img,[data-name="MediaTray"] img')){
      if(!/verified|badge|logo/i.test(img.alt))images.add(img.currentSrc||img.src);
    }
    el('photos').replaceChildren();
    for(const src of images){
      if(!/^https:\/\/assets\.wfcdn\.com\//.test(src))continue;
      const img=document.createElement('img');
      img.src=src;img.width=img.height=42;
      const button=document.createElement('button');
      button.append(img);
      button.onclick=()=>{chosen=src;gallery()};
      if(src===(chosen||getItem()?.image))button.style.outline='2px solid #762399';
      el('photos').append(button);
    }
  }
  el('choose').onclick=()=>{el('photos').hidden=!el('photos').hidden;gallery()};
  for(const button of el('sites').querySelectorAll('[data-site]'))button.onclick=async()=>{
    const item=getItem(),src=chosen||item?.image;
    if(!src)return status.textContent='未读取到主图，请先选图';
    status.textContent='正在准备图片…';
    try{
      const raw=await send('image',{url:src});
      if(!raw)throw Error();
      const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(raw),c=>c.charCodeAt(0))]));
      const canvas=document.createElement('canvas');
      const scale=Math.min(1,850/Math.max(bitmap.width,bitmap.height));
      canvas.width=bitmap.width*scale;canvas.height=bitmap.height*scale;
      canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
      bitmap.close();
      const blob=await new Promise(resolve=>canvas.toBlob(resolve));
      if(item.url!==getItem()?.url)return;
      await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
      status.textContent='图片已复制，在平台搜图入口粘贴即可';
      if(!await send('open',{site:button.dataset.site,url:item.url,sku:item.sku,image:canvas.toDataURL().split(',')[1]}))status.textContent='已复制图片，请手动打开平台';
    }catch{status.textContent='图片复制失败，请检查剪贴板权限或换图重试'}
  };
  el('bind').onclick=async()=>{
    const link=el('offer').value.trim().match(/^https:\/\/detail\.1688\.com\/offer\/\d+\.html/)?.[0];
    const price=el('cost').valueAsNumber;
    if(!url||!link||!(price>0)||el('currency').value!=='CNY')return status.textContent='请选 CNY、填写单价并粘贴 1688 商品链接';
    await chrome.storage.local.set({['quote:'+url]:{link,price,time:Date.now()}});
    status.textContent='已关联货源';
  };
  el('unbind').onclick=()=>chrome.storage.local.remove('quote:'+url);
  function fill(q){
    el('offer').value=q?.link||'';
    if(!q) {el('cost').value='';status.textContent='已解除关联'}
    el('quote').hidden=!q;
    if(q){
      el('quote').href=q.link;
      el('quote').textContent='1688 货源 ↗ · ¥'+q.price;
      el('currency').value='CNY';
      el('cost').value=q.price;
    }
    calculate();
  }
  chrome.storage.onChanged.addListener((data,area)=>{
    if(area==='local' && data['quote:'+url]) fill(data['quote:'+url].newValue);
  });
  return item=>{
    if(item.url===url)return;
    url=item.url;chosen='';el('offer').value='';status.textContent='';
    el('photos').hidden=true;el('quote').hidden=true;
    const key='quote:'+url;
    chrome.storage.local.get(key).then(data=>{if(item.url===url && !el('cost').value && data[key])fill(data[key])});
  };
}
