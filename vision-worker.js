// MobileNet v1 alpha .25, quantized kernels + fused batch normalization.
// NHWC, SAME padding, ReLU6. No classification layer.
function layers(buffer){
  let offset=0,c=3;
  const steps=[];
  function add(n,stride,depth=false,first=false){
    const len=depth?9*c:first?27*n:c*n;
    const q=new Int8Array(buffer,offset,len);offset+=len;
    const scale=new Float32Array(buffer,offset,n);offset+=4*n;
    const bias=new Float32Array(buffer,offset,n);offset+=4*n;
    steps.push({w:Float32Array.from(q,(x,i)=>x*scale[i%n]),bias,n,stride,depth,first,c});
    c=n;
  }
  add(8,2,false,true);
  [16,32,32,64,64,128,128,128,128,128,128,256,256].forEach((n,i)=>{
    add(c,[1,3,5,11].includes(i)?2:1,true);add(n,1);
  });
  if(offset!==buffer.byteLength)throw Error('模型不完整');
  return steps;
}
function infer(x,size,model){
  for(const {w,bias,n,stride,depth,first,c} of model){
    const side=size/stride,y=new Float32Array(side*side*n);
    for(let p=0;p<side*side;p++){
      const o=p*n;
      if(!first&&!depth){
        for(let k=0;k<c;k++){
          const v=x[p*c+k];if(!v)continue;
          for(let j=0;j<n;j++)y[o+j]+=v*w[k*n+j];
        }
      }else{
        const top=Math.floor(p/side)*stride+stride-2,left=p%side*stride+stride-2;
        for(let h=0;h<3;h++)for(let a=0;a<3;a++){
          const r=top+h,b=left+a;
          if(r<0||b<0||r>=size||b>=size)continue;
          const base=(r*size+b)*c,k=(h*3+a)*c;
          if(depth){for(let j=0;j<c;j++)y[o+j]+=x[base+j]*w[k+j]}
          else for(let l=0;l<c;l++)for(let j=0;j<n;j++)y[o+j]+=x[base+l]*w[(k+l)*n+j];
        }
      }
      for(let j=0;j<n;j++)y[o+j]=Math.min(6,Math.max(0,y[o+j]+bias[j]));
    }
    size=side;x=y;
  }
  const f=new Float32Array(256);
  x.forEach((v,i)=>f[i%256]+=v);
  const norm=Math.hypot(...f);
  if(!norm)throw Error('无特征');
  return Array.from(f,v=>Math.round(10000*v/norm));
}
let model;
self.onmessage=async({data:{id,blob}})=>{
  try{
    if(!model)model=layers(await (await fetch('mobilenet.bin')).arrayBuffer());
    const im=await createImageBitmap(blob);
    const ctx=new OffscreenCanvas(224,224).getContext('2d');
    ctx.drawImage(im,0,0,224,224);im.close();
    const pixels=ctx.getImageData(0,0,224,224).data,x=new Float32Array(224*224*3);
    for(let i=0;i<x.length;i++)x[i]=pixels[i+Math.floor(i/3)]/127.5-1;
    const start=performance.now(),f=infer(x,224,model);
    postMessage({id,f,ms:performance.now()-start});
  }catch(e){postMessage({id,error:e.message})}
};
