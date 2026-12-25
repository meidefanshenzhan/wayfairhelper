(async()=>{
  const send=action=>chrome.runtime.sendMessage({supply:true,action});
  const job=await send('job');
  if(!job)return;
  const host=document.createElement('div');
  host.style.cssText='position:fixed;bottom:20px;left:16px;z-index:2147483647';
  const root=host.attachShadow({mode:'closed'});
  root.innerHTML='<style>div{font:13px/1.7 system-ui;background:white;border:1px solid #ded6e4;border-radius:12px;padding:12px;color:#44225a;box-shadow:0 4px 18px #0002}button{cursor:pointer;background:#762399;color:white;border:none;border-radius:6px;padding:6px}input{width:88px;padding:4px}</style><div><button style="float:right">×</button><b></b><p></p></div>';
  const box=root.querySelector('div'),note=root.querySelector('p');
  root.querySelector('button').onclick=()=>host.remove();
  root.querySelector('b').textContent='Wayfair · '+job.sku+'　';
  const detail=location.href.match(/^https:\/\/detail\.1688\.com\/offer\/\d+\.html/);
  if(detail){
    note.textContent='选中单价或手填，核对规格和起批量';
    const input=document.createElement('input'),button=document.createElement('button');
    input.type='number';input.step='any';input.placeholder='元 / 件';
    document.addEventListener('mouseup',()=>{
      const price=String(getSelection()).trim().replace(/^[¥￥]\s*/,'');
      if(/^\d+(\.\d+)?$/.test(price))input.value=price;
    });
    button.textContent='采用此采购价';
    button.onclick=async()=>{
      if(!(input.valueAsNumber>0))return note.textContent='请填写有效单价';
      const ok=await chrome.runtime.sendMessage({supply:true,action:'quote',link:detail[0],price:input.valueAsNumber});
      note.textContent=ok?'已回填，请返回 Wayfair 查看':'关联已失效，请重新发起找货';
    };
    box.append('¥ ',input,' ',button);
  }else if(job.image && location.hostname==='www.1688.com'){
    note.textContent='图片已复制，可在搜图入口粘贴';
    let tries=0;
    const timer=setInterval(()=>{
      const field=[...document.querySelectorAll('input[type=file][accept*="image"]')].find(x=>x.closest('[class*="search" i],[id*="search" i],[class*="imageSearch" i]'));
      if(++tries>=16||field||!host.isConnected)clearInterval(timer);
      if(!field||!host.isConnected)return;
      const dt=new DataTransfer();
      dt.items.add(new File([Uint8Array.from(atob(job.image),c=>c.charCodeAt(0))],'product.png',{type:'image/png'}));
      field.files=dt.files;
      field.dispatchEvent(new Event('change',{bubbles:true}));
      note.textContent='已尝试搜图，未跳转可在搜图入口粘贴';
    },500);
  }else return;
  document.body.append(host);
})();
