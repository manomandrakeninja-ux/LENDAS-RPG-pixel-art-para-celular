// Original 48px furniture, drawn once at native scale. No per-frame work.
const ink='#201628',pine='#733c30',oak='#b96939',sun='#ebac59',gold='#ffd579',white='#fff1ca',iron='#4d495b',steel='#9593a0',aqua='#43d6c9',red='#b33741';
const cache=new Map();
function surface(width,height) {
  const canvas=document.createElement('canvas');
  canvas.width=width; canvas.height=height;
  const c=canvas.getContext('2d');
  c.imageSmoothingEnabled=false;
  const r=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
  const frame=(x,y,w,h,color,light=sun)=>{
    r(x,y,w,h,ink);r(x+1,y+1,w-2,h-2,color);r(x+1,y+1,w-2,1,light);
  };
  const oval=(x,y,rx,ry,color)=>{
    for(let j=-ry;j<=ry;j++){
      const span=Math.round(rx*Math.sqrt(1-j*j/(ry+.35)**2));
      r(x-span,y+j,2*span+1,1,color);
    }
  };
  const pot=(x,y,color)=>{
    oval(x,y,4,5,ink);oval(x,y,3,4,color);r(x-2,y-2,1,3,white);
    frame(x-3,y-7,7,4,pine);r(x-2,y-5,5,1,oak);
  };
  return {canvas,r,frame,oval,pot};
}

export function furnitureArt(id) {
  if(cache.has(id)) return cache.get(id);
  const {canvas,r,frame,oval,pot}=surface(48,48);
  const stand=()=>{
    for(const x of [5,36]){
      frame(x,31,6,15,pine);r(x+1,35,1,8,oak);frame(x-1,42,8,4,oak);
    }
    frame(3,23,42,13,pine);
    for(const y of [24,27,30]){r(4,y,40,2,oak);r(6,y,11,1,sun);}
    frame(2,32,44,4,oak);
  };
  const flame=(x,y)=>{
    oval(x,y,5,5,'#c72b22');r(x-3,y-9,3,9,'#ff651a');r(x+2,y-7,2,9,'#ff9020');
    oval(x,y+1,3,4,'#ffae19');r(x-1,y-1,2,6,white);r(x+2,y-12,1,2,gold);
  };
  if(id==='rest'||id==='meal') {
    for(let i=0;i<9;i++){
      const x=i>2?5:13;
      for(let j=x;j<47-x;j+=10) frame(j,1+i*5,10,6,(j+i)%3?iron:'#695969',steel);
    }
    frame(2,15,44,6,pine);r(4,17,40,1,oak);frame(2,41,44,5,iron,steel);
    r(11,25,26,16,ink);r(14,22,20,5,ink);r(17,21,14,5,ink);
    for(const x of [13,22])frame(x,37,13,4,pine,'#f75823');
    if(id==='rest'){
      flame(17,34);flame(30,33);flame(23,31);
      pot(10,10,red);r(32,9,3,6,white);r(33,5,1,4,gold);r(39,11,2,4,white);r(39,8,1,3,gold);
    }else{
      flame(21,36);flame(27,36);
      for(const x of [15,32])r(x,19,1,13,steel);
      oval(24,29,11,7,ink);oval(24,29,9,6,iron);oval(24,26,10,3,steel);oval(24,26,9,2,red);
      r(16,29,2,3,steel);r(20,26,2,1,gold);r(27,25,2,2,'#99d441');
      for(const x of [20,25,30])for(let i=0;i<10;i++)r(x+Math.round(Math.sin(i)),14+i,2,1,'#f6ecda99');
      for(const x of [8,39]){r(x,6,1,9,sun);oval(x,12,2,3,x===8?steel:red);}
    }
  }else if(id==='journal'||id==='warDesk'){
    if(id==='journal'){
      frame(5,4,38,21,pine);r(8,7,32,14,ink);
      for(let i=0;i<7;i++){const h=8+i%3*2;frame(8+i*4,21-h,5,h,[red,'#357577',oak][i%3]);}
      frame(5,20,38,5,oak);
    }else{
      frame(4,3,4,34,oak);r(8,4,15,10,red);r(8,14,9,2,red);r(12,6,2,6,gold);r(10,8,6,2,gold);
    }
    stand();frame(13,35,20,7,pine);r(21,37,4,2,gold);
    r(10,23,22,8,sun);r(11,22,20,8,white);
    for(let i=0;i<5;i++){r(12+i*3,27-i%3,3,1,pine);r(12+i*3,24,2,1,oak);}
    oval(28,28,2,2,red);pot(37,26,iron);
    for(let i=0;i<9;i++)r(37+Math.floor(i/2),20-i,i<4?1:3,1,white);
  }else if(id==='news'||id==='ration'||id==='iron'){
    frame(5,4,38,40,pine);r(8,8,32,33,'#381f29');
    for(const y of [3,40])frame(3,y,42,5,oak);
    if(id==='news'){
      for(const [x,y] of [[9,10],[24,19],[12,25],[28,9]]){
        frame(x,y,11,13,gold,white);r(x+5,y+1,2,2,red);
        for(let i=0;i<3;i++)r(x+2,y+4+i*2,7-i,1,oak);
      }
    }else if(id==='ration'){
      for(const y of [16,28])frame(6,y,36,4,oak);
      for(const x of [13,24,35]){pot(x,23,x===13?red:'#689364');pot(x,36,x===24?oak:steel);}
      for(const x of [16,32]){oval(x,12,7,3,sun);for(let j=-4;j<=4;j+=4)r(x+j,10,2,3,oak);}
    }else{
      for(const x of [13,24,35]){
        frame(x-2,7,5,31,steel);r(x-1,8,1,21,white);r(x,6,1,2,white);
        frame(x-5,27,11,4,oak,gold);r(x-1,31,3,6,red);r(x-1,37,3,2,gold);
      }
      oval(32,34,10,10,ink);oval(32,34,9,9,steel);oval(32,34,7,7,'#30527b');oval(32,34,4,4,sun);oval(32,33,2,2,gold);
    }
  }else if(id==='herbs'){
    stand();frame(7,35,34,9,pine);r(8,36,32,2,oak);r(22,37,4,4,gold);
    frame(4,19,9,16,oak);pot(8,16,'#629337');pot(38,26,red);
    r(22,6,3,23,ink);r(23,7,1,21,sun);r(13,9,21,2,sun);oval(23,7,2,2,gold);
    for(const x of [14,32]){
      for(let i=0;i<10;i++){r(x-i/2|0,10+i,1,1,gold);r(x+(i>>1),10+i,1,1,gold);}
      oval(x,20,5,2,oak);r(x-5,19,11,1,gold);
    }
  }else if(id==='brew'){
    stand();frame(6,25,18,6,iron);flame(15,24);
    oval(15,17,10,9,ink);oval(15,17,9,8,oak);oval(13,15,6,5,sun);oval(11,14,2,2,white);
    frame(12,4,7,8,oak);r(13,4,22,4,pine);r(14,4,20,2,sun);r(32,6,3,17,oak);
    for(const y of [9,13,17])frame(27,y,14,4,oak,gold);
    pot(33,27,aqua);r(32,20,3,4,white);pot(23,28,'#8863dc');
  }else if(id==='bed'){
    frame(5,3,4,44,pine);frame(3,2,42,5,oak);
    for(const x of [14,37])r(x,7,2,7,iron);
    frame(8,13,36,27,pine);frame(10,15,32,23,'#352739',oak);
    r(13,21,2,13,sun);r(37,25,2,9,sun);r(15,24,8,4,white);r(23,23,14,6,red);r(15,29,22,2,sun);
    r(30,18,6,1,gold);r(30,21,6,1,gold);r(32,20,2,1,gold);
  }
  cache.set(id,canvas);
  return canvas;
}

export function roomBackdrop(room,flags,regions) {
  const {canvas,r,frame,oval,pot}=surface(224,160);
  r(0,0,224,160,'#422329');
  for(let y=0;y<160;y+=6){
    for(let x=-((y*7)%34);x<224;x+=34){
      const n=(x+137+y*3)%7;
      r(x,y,33,5,y<36?'#572e2b':['#925038','#7f422f','#78402e'][n%3]);
      r(x,y,33,1,y<36?pine:'#b06a40');r(x+n*2,y+3,12,1,'#461d2333');r(x+1,y+2,1,1,pine);
    }
  }
  for(const y of [0,32]) frame(0,y,224,5,pine,oak);
  for(const x of [2,73,145,215]) frame(x,0,7,39,pine,oak);
  for(const x of [11,183]){
    frame(x,4,29,26,pine);frame(x+3,7,23,20,'#324074','#706ac2');
    oval(x+18,13,4,4,white);oval(x+20,11,4,4,'#324074');
    r(x+13,6,2,21,pine);r(x+3,16,23,2,pine);frame(x-1,27,31,4,oak);
  }
  const color={house:'#8f2c42',market:'#275075',tavern:'#276151'}[room];
  frame(56,62,112,78,color);r(59,65,106,72,sun);r(61,67,102,68,color);
  for(let x=64;x<164;x+=8)for(const y of [71,131]){r(x,y,5,1,sun);r(x+2,y-2,1,5,gold);}
  for(let i=0;i<25;i++){
    const w=24-Math.abs(i-12)*2;
    r(112-w,89+i,w*2,1,'#310e2733');
    for(const side of [-1,1])r(112+side*w,89+i,2,1,'#edb05a');
  }
  for(const x of [67,156])for(let j=0;j<5;j++){
    const y=81+j*10;r(x,y,3,3,sun);r(x+1,y+1,1,1,ink);
  }
  for(const x of [74,146]){
    frame(x,13,5,12,iron);r(x+1,14,3,7,gold);
    for(let i=18;i>=1;i--)oval(x+2,17,i,i,'#ffac2e0b');
  }
  if(room==='house'){
    frame(5,87,38,56,pine);frame(8,91,32,47,white);frame(12,93,24,10,'#e0b681',white);
    frame(8,104,32,32,red);r(10,109,28,2,gold);frame(4,134,40,8,oak);
    r(10,113,2,20,'#762139');r(36,111,2,22,'#db6145');r(14,128,21,2,sun);
    for(let j=0;j<7;j++){r(23-j,114+j,3,1,gold);r(23+j,114+j,3,1,gold);}
    for(const x of [4,39]){frame(x,84,6,14,oak);frame(x,131,6,13,oak);oval(x+2,132,3,3,sun);}
    frame(174,90,46,47,pine);frame(171,86,52,6,oak);
    for(let i=0;i<3;i++)frame(173,103+i*13,48,4,oak);
    for(const x of [175,216])frame(x,132,5,8,pine);
    regions.forEach((region,i)=>{
      const x=181+i%4*10,y=102+Math.floor(i/4)*13;
      frame(x-5,y-10,11,12,ink,oak);
      if(flags['trail_'+region]!=null){
        const color=[gold,aqua,red,'#a0d454','#57a2ff',white,'#a079ed','#eb7640'][i%8];
        oval(x,y-4,2+i%2,4,color);r(x-1,y-6,1,3,white);r(x-3,y,7,1,sun);
      }
    });
  }else if(room==='tavern'){
    for(const x of [30,193]){
      oval(x,124,21,7,ink);oval(x,121,21,7,pine);oval(x,118,21,7,oak);
      pot(x-8,116,red);oval(x+7,117,7,3,white);oval(x+7,116,6,2,sun);
      for(const z of [x-14,x+12])frame(z-6,133,13,9,pine);
    }
  }else for(const x of [12,190]){frame(x,107,23,25,pine);frame(x-2,114,27,5,oak);frame(x-1,128,25,5,oak);
    for(let j=1;j<4;j++)r(x+5*j,119,1,8,oak);
    pot(x+6,111,aqua);pot(x+16,110,red);}
  return canvas.toDataURL();
}
