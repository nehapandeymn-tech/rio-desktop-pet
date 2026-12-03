const p=require('./png.cjs');
const src=p.decode('/Users/neha/rio/web/assets/lie_wag.png'),gen=p.decode('/Users/neha/.codex/generated_images/01a23b29-a1b0-7220-be93-db2d948f53f9/exec-4d29567c-3c8e-48ec-85fb-9197fba93dc9.png');
const {w,h}=src;
const edge=[[0,420],[140,420],[170,470],[190,476],[197,478],[201,480],[205,484],[210,490],[215,497],[220,503],[225,507],[231.8,510.2],[229,503],[225.8,496.5],[232,502.5],[238,507],[245,510.3],[253,512.8],[260,514],[268,514],[276,513.5],[282,513],[287,515],[291,519]];
const poly=[[0,0],...edge.map(([y,x])=>[x,y]),[612,294],[612,414],[0,414]];
function inside(x,y){let v=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a[1]>y)!=(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])v=!v;}return v;}
function coverage(x,y){let n=0;for(let j=0;j<8;j++)for(let i=0;i<8;i++)n+=inside(x+(i+.5)/8,y+(j+.5)/8);return n/64;}
function sample(im,x,y){x=Math.max(0,Math.min(im.w-1,x));y=Math.max(0,Math.min(im.h-1,y));const x0=Math.floor(x),y0=Math.floor(y),dx=x-x0,dy=y-y0;let out=[0,0,0,0];for(let j=0;j<2;j++)for(let i=0;i<2;i++){let k=(Math.min(im.h-1,y0+j)*im.w+Math.min(im.w-1,x0+i))*4,wt=(i?dx:1-dx)*(j?dy:1-dy);for(let c=0;c<4;c++)out[c]+=im.data[k+c]*wt;}return out;}
let body={w,h,data:Buffer.from(src.data)},tail={w,h,data:Buffer.alloc(w*h*4)},mask=Buffer.alloc(w*h);
for(let y=0;y<h;y++)for(let x=0;x<w;x++){let k=(y*w+x)*4,cov=coverage(x,y);mask[y*w+x]=Math.round(cov*255);if(cov<1)body.data[k+3]=Math.round(src.data[k+3]*cov);
 if(x<420||y>293)continue;
 const factor=1+1.2*Math.max(0,Math.min(1,(y-198)/27));
 const gx=x<515?515+(x-515)*factor:x,gy=212+(y-212)*1.08;
 let g=sample(gen,(gx+.5)*gen.w/w-.5,(gy+.5)*gen.h/h-.5);
 if(y<198||x>523)g[3]=0;
 const vis=1-cov;let clear=0;for(let q=0;q<5;q++)clear+=inside(x-q,y+.5)?1:0;
 let weight=vis*Math.max(0,1-clear/5);if(y<196)weight=vis;
 let a0=g[3]/255,a1=src.data[k+3]/255*weight,ao=a1+a0*(1-a1);
 for(let c=0;c<3;c++)tail.data[k+c]=ao?Math.round((src.data[k+c]*a1+g[c]*a0*(1-a1))/ao):0;
 tail.data[k+3]=Math.round(ao*255);
}
p.encode('../lie_wag_body.png',body);p.encode('../lie_wag_tail.png',tail);
p.encode('body_preview.png',p.preview(body,2));p.encode('tail_preview.png',p.preview(tail,2));
let merged={w,h,data:Buffer.alloc(w*h*4)};for(let i=0;i<w*h;i++){let k=i*4,ab=body.data[k+3]/255,at=tail.data[k+3]/255,ao=ab+at*(1-ab);for(let c=0;c<3;c++)merged.data[k+c]=ao?Math.round((body.data[k+c]*ab+tail.data[k+c]*at*(1-ab))/ao):0;merged.data[k+3]=Math.round(ao*255);}p.encode('merged_preview.png',p.preview(merged,2));
let bad=0,changed=0;for(let i=0;i<w*h;i++){let differs=false;for(let c=0;c<4;c++)differs ||=src.data[i*4+c]!==body.data[i*4+c];if(differs){changed++;if(mask[i]===255)bad++;}}console.log(JSON.stringify({dimensions:[w,h],bodyPixelsChanged:changed,changedOutsideTailMask:bad}));
