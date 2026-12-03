const fs=require('fs');
const sharp=require('/Users/neha/.codex/visualizations/2026/11/10/01a1c533-80e0-7b63-8e1f-c7a689b63d31/work-journal/node_modules/.pnpm/sharp@0.34.5/node_modules/sharp');
const dir='/Users/neha/rio/art-src/gen',w=527,h=431;
async function mask(path,blur=0){let s=sharp(Buffer.from(`<svg width="${w}" height="${h}"><path d="${path}" fill="white"/></svg>`));if(blur)s=s.blur(blur);return (await s.ensureAlpha().raw().toBuffer());}
(async()=>{
const src=await sharp('/Users/neha/rio/web/assets/turn_side.png').ensureAlpha().raw().toBuffer();
const gen=await sharp(dir+'/.turn_side_work/body_generated.png').ensureAlpha().raw().toBuffer();
// The extraction follows the left edge of the overlapping hindquarter fur.
const tailPath='M 0 192 L 65 185 Q 89 168 109 165 Q 123 168 123 180 Q 111 192 103 205 Q 93 218 89 234 L 88 240 Q 84 247 78 250 Q 79 254 88 259 Q 84 271 88 282 L 89 284 Q 85 296 80 304 L 86 305 L 86 310 L 88 313 L 82 318 Q 76 321 74 331 Q 65 344 55 350 L 50 356 L 53 369 L 0 379 Z';
const tm=await mask(tailPath);
const tail=Buffer.alloc(src.length);
for(let i=0;i<src.length;i+=4){src.copy(tail,i,i,i+3);tail[i+3]=Math.round(src[i+3]*tm[i+3]/255);if(!tail[i+3])tail.fill(0,i,i+4);}
// Replace only the tail/rump region. The whole remaining canvas is copied byte for byte.
const patchPath='M 0 174 L 76 174 Q 92 161 112 166 L 121 185 L 111 221 L 112 274 L 106 301 L 88 323 L 0 323 Z';
const pm=await mask(patchPath,2.5);
const body=Buffer.from(src);const edited=Buffer.alloc(w*h);
for(let y=0;y<h;y++)for(let x=0;x<w;x++){
const i=(y*w+x)*4;let t=pm[i+3]>=250?1:pm[i+3]/255;
// Stop the new painted area at the original leg; fade the seam inside the fur.
if(y>312)t*=Math.max(0,(326-y)/14);
if(t>0){const a0=src[i+3]/255,a1=gen[i+3]/255,a=a0*(1-t)+a1*t;for(let c=0;c<3;c++)body[i+c]=a?Math.round((src[i+c]*a0*(1-t)+gen[i+c]*a1*t)/a):src[i+c];body[i+3]=Math.round(a*255);edited[y*w+x]=1;}
// Remove the lower tail using its source silhouette, retaining the original leg contour.
if(y>=312 && y<=368){let bound=y<328?88-(y-312)*0.75:(y<350?76:76-(y-350)*0.14);if(x<bound){body[i+3]=0;edited[y*w+x]=1;}}
}
await sharp(body,{raw:{width:w,height:h,channels:4}}).png().toFile(dir+'/turn_side_body.png');
await sharp(tail,{raw:{width:w,height:h,channels:4}}).png().toFile(dir+'/turn_side_tail.png');
let changedOutside=0,changed=0;for(let p=0;p<w*h;p++){let diff=false;for(let c=0;c<4;c++)if(body[p*4+c]!==src[p*4+c])diff=true;if(diff){changed++;if(!edited[p])changedOutside++;}}
console.log({dimensions:[w,h],changedBodyPixels:changed,changedOutsideEditMask:changedOutside});
fs.writeFileSync(dir+'/.turn_side_work/edit_mask.raw',edited);
for(const [name,b] of [['body',body],['tail',tail]])await sharp(b,{raw:{width:w,height:h,channels:4}}).flatten({background:'#808080'}).png().toFile(dir+'/.turn_side_work/'+name+'_preview.png');
const composite=await sharp(body,{raw:{width:w,height:h,channels:4}}).composite([{input:tail,raw:{width:w,height:h,channels:4}}]).flatten({background:'#808080'}).png().toBuffer();await sharp(composite).toFile(dir+'/.turn_side_work/combined_preview.png');
})();
