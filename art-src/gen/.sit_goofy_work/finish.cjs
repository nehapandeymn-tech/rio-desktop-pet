const {read,write,preview}=require('./png.cjs');
const src=read('../../web/assets/sit_goofy.png'), genB=read('.sit_goofy_work/body_scaled.png'),genT=read('.sit_goofy_work/tail_scaled.png');
const body={w:src.w,h:src.h,data:Buffer.from(src.data)},tail={w:src.w,h:src.h,data:Buffer.alloc(src.data.length)};
const boundary=[[450,118],[465,120],[470,125],[475,125],[485,124],[495,125],[505,128],[515,130],[521,129],[525,125],[528,120],[531,112],[533,114],[536,120],[539,125],[542,120],[544,119],[548,123],[552,127],[558,131],[563,135],[570,139],[575,145],[579,151],[583,151],[590,151],[613,151]];
function edge(y){for(let k=1;k<boundary.length;k++)if(y<=boundary[k][0]){let[a,x]=boundary[k-1],[b,z]=boundary[k];return x+(z-x)*(y-a)/(b-a);}return 151}
function mixPixel(a,ai,b,bi,t){for(let c=0;c<4;c++)a[ai+c]=Math.round(a[ai+c]*(1-t)+b[bi+c]*t)}
for(let y=450;y<613;y++)for(let x=0;x<165;x++){
 const i=(y*435+x)*4,e=edge(y);
 if(x<e){body.data[i+3]=0; // Background RGB retained but fully transparent.
 // Original visible tail; existing pixels keep their exact coordinates.
 src.data.copy(tail.data,i,i,i+4);
 }
 // Extend hidden tail root behind original rump. This is never a visible-source replacement.
 if(y>=464&&y<=530&&x>=e-16&&x<=153){let t=Math.min(1,Math.max(0,(x-(e-16))/12));mixPixel(tail.data,i,genT.data,i,t);}
}
// A narrow fill completes the rump hidden by the lower tail edge.
// Warp only the generated outer rump strip to the original join, feathering inward.
for(let y=535;y<580;y++){
 const e=edge(y),taper=Math.min(1,(y-535)/8,(580-y)/8);
 for(let x=Math.floor(e-5);x<e+11;x++){
   const i=(y*435+x)*4, gx=Math.round(x-4),gi=(y*435+gx)*4;
   const t=taper*Math.max(0,Math.min(1,(e+10-x)/8));
   if(t>0&&genB.data[gi+3])mixPixel(body.data,i,genB.data,gi,t);
 }
}
write('sit_goofy_body.png',body);write('sit_goofy_tail.png',tail);
preview(body,'.sit_goofy_work/final_body.png');preview(tail,'.sit_goofy_work/final_tail.png');
const comp={w:435,h:613,data:Buffer.from(body.data)};
// Tail is drawn behind the body.
for(let i=0;i<comp.data.length;i+=4){let a=body.data[i+3]/255,b=tail.data[i+3]/255,A=a+b*(1-a);for(let c=0;c<3;c++)comp.data[i+c]=A?Math.round((body.data[i+c]*a+tail.data[i+c]*b*(1-a))/A):0;comp.data[i+3]=Math.round(A*255)}
preview(comp,'.sit_goofy_work/composite.png');
let changes=0,outside=0;for(let y=0;y<613;y++)for(let x=0;x<435;x++){const i=(y*435+x)*4,changed=!src.data.subarray(i,i+4).equals(body.data.subarray(i,i+4));if(changed){changes++;if(!(y>=450&&x<165))outside++;}}
console.log(JSON.stringify({dimensions:[435,613],changedBodyPixels:changes,changedPixelsOutsideTailJoin:outside,bodyAlphaExtrema:[body.data.filter((_,i)=>i%4===3).reduce((a,b)=>Math.min(a,b),255),body.data.filter((_,i)=>i%4===3).reduce((a,b)=>Math.max(a,b),0)]}));
