async function thumbnail(url) {
  if (!/^https:\/\/assets\.wfcdn\.com\//i.test(url)) return;
  const response = await fetch(url, {credentials:'omit',signal:AbortSignal.timeout(10000)});
  if (!response.ok) return;
  const image = await createImageBitmap(await response.blob());
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 160;
  const context = canvas.getContext('2d');
  context.fillStyle = 'white';
  context.fillRect(0,0,160,160);
  const scale = 160 / Math.max(image.width,image.height);
  const w = image.width*scale, h = image.height*scale;
  context.drawImage(image,(160-w)/2,(160-h)/2,w,h);
  image.close();
  return canvas.toDataURL('image/jpeg',0.85);
}

async function download() {
  const id = location.hash.slice(1);
  const data = (await chrome.storage.session.get(id))[id];
  if (!data) throw new Error('请回到商品页或列表重新导出');
  await chrome.storage.session.remove(id);
  const [headers,...rows] = data;
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Wayfair',{views:[{state:'frozen',ySplit:1,xSplit:2}]});
  const historyOnly=headers[0]==="查询时间";
  const head = sheet.addRow(historyOnly?headers:['主图',...headers]);
  head.height = 25;
  head.eachCell((cell,i)=>{
    sheet.getColumn(i).width = historyOnly?([25,18,36,14,25][i-1]||17):[16,17,45,14,10,12,16,22,36,20,35][i-1] || 48;
    cell.font = {bold:true,color:{argb:'FFFFFFFF'}};
    cell.fill = {type:'pattern',pattern:'solid',fgColor:{argb:'FF642180'}};
  });
  const imageIndex = headers.indexOf('主图链接');
  let missing = 0;
  const images = new Map();
  const urls = [...new Set(rows.map(row=>row[imageIndex]).filter(Boolean))];
  let completed=0;
  async function worker() {
    while (urls.length) {
      const url=urls.shift();
      images.set(url,await thumbnail(url).catch(()=>null));
      progress.textContent='正在加载主图 '+(++completed)+' / '+count;
    }
  }
  const count=urls.length;
  await Promise.all(Array.from({length:Math.min(count,5)},worker));
  for (const [index, values] of rows.entries()) {
    progress.textContent = '正在写入第 '+(index+1)+' / '+rows.length+' 款';
    const row = sheet.addRow(historyOnly?values:['',...values]);
    row.height = historyOnly?22:headers.length > 10 ? 180 : 78;
    row.eachCell(cell => {
      cell.alignment = {vertical:'middle',wrapText:true};
      if (typeof cell.value === 'string' && /^https:\/\//.test(cell.value)) {
        cell.value = {text:cell.value,hyperlink:cell.value};
      }
    });
    const base64 = images.get(values[imageIndex]);
    if (base64) {
      const image = book.addImage({base64,extension:'jpeg'});
      sheet.addImage(image,{tl:{col:0.05,row:index+1.03},ext:{width:94,height:94},editAs:'oneCell'});
    } else if(!historyOnly)missing++;
  }
  const link = document.querySelector('a');
  link.href = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  link.download = 'Wayfair-'+Date.now()+'.xlsx';
  link.hidden = false;
  link.click();
  progress.textContent = '已导出 '+rows.length+(historyOnly?' 条记录。':' 款。')+(missing ? missing+' 张主图未嵌入，详见主图链接列。':'')+'可关闭本页。';
}
const progress = document.querySelector('#progress');
download().catch(error=>progress.textContent=error.message);
