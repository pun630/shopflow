export function createHeroToastEngine({ art, hero, image, background, cta, actorCanvas, trailCanvas }) {
  const texture = image;
const backdrop=background;
const W=1672,H=941, PI=Math.PI, TAU=PI*2, rad=PI/180;
const textureScaleX=texture.width/W, textureScaleY=texture.height/H;
const cap=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
const lerp=(a,b,t)=>a+(b-a)*t;
const seeded=(seed=24)=>()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
const fluffRandom=seeded(1853);
const fluffProfile=Array.from({length:640},(_,j)=>({
  row:Math.floor(fluffRandom()*53),flip:j%3===0?-1:1,distance:fluffRandom()*10,
  splay:(fluffRandom()-.5)*7,dx:fluffRandom()*9+2,dy:fluffRandom()*10+1
}));

  const scene = actorCanvas;
  const stage2 = scene.getContext("2d", { alpha: true });
  const goldTrail = trailCanvas;
  const fx = goldTrail.getContext("2d");
  let trailPath = [];
  if (!stage2 || !fx) throw new Error("Hero animation canvas is unavailable.");
const local=(w=W,h=H)=>{const el=document.createElement('canvas');el.width=w;el.height=h;return el.getContext('2d')};
const parts={};
const shape=s=>new Path2D(s);
const fill=(c,path,color)=>{c.fillStyle=color;c.fill(typeof path==='string'?shape(path):path)};
function gradient(g,stops){stops.forEach(([at,color])=>g.addColorStop(at,color));return g}
function halo(c,x,y,rx,ry,center,edge,rotation=0){
  c.save();c.translate(x,y);c.rotate(rotation);c.scale(rx,ry);
  c.fillStyle=gradient(c.createRadialGradient(0,0,0,0,0,1),[[0,center],[1,edge]]);
  c.fillRect(-1,-1,2,2);c.restore()
}
function pivot(c,x,y,angle,s=1){c.translate(x,y);c.rotate(angle*rad);c.scale(s,s);c.translate(-x,-y)}
function fillSoftMask(context,mask,fuzz){
  context.save();
  context.fillStyle='#fff';
  if(!fuzz){context.fill(mask);context.restore();return}
  if(typeof context.filter==='string'){
    context.filter='blur('+fuzz+'px)';
    context.fill(mask);
  }else{
    context.shadowColor='rgba(255,255,255,.85)';
    context.shadowBlur=fuzz*2;
    context.fill(mask);
    context.shadowBlur=0;
    context.fill(mask);
  }
  context.restore();
}
function sprite(name,x,y,w,h,outline,fuzz=0,src=texture){
  const img=local(w,h);
  img.translate(-x,-y);
  const mask=shape(outline);
  fillSoftMask(img,mask,fuzz);
  img.globalCompositeOperation='source-in';
  img.drawImage(src,x*textureScaleX,y*textureScaleY,w*textureScaleX,h*textureScaleY,x,y,w,h);
  img.globalCompositeOperation='source-over';
  parts[name]={img:img.canvas,x,y};
  return img;
}
function paint(c,name){const p=parts[name];c.drawImage(p.img,p.x,p.y)}
function scenery(){
  if(!backdrop)throw new Error('Clean Hero background plate is unavailable.');
  const back=local();
  back.drawImage(backdrop,0,0,W,H);
  return back.canvas;
}
function makeParts(){
  parts.back=scenery();fabric();
  sprite('lowerBody',575,700,460,145,
    'M590 746 Q584 731 593 720 Q601 710 618 712 L990 712 Q1008 714 1017 730 Q1025 750 1018 772 Q1013 792 996 801 Q980 810 962 805 Q945 800 931 802 Q913 806 902 819 Q887 829 865 825 Q845 823 832 810 Q820 800 808 801 Q795 802 783 815 Q767 828 745 826 Q724 825 710 811 Q699 800 686 803 Q666 812 648 807 Q623 803 607 785 Q591 769 590 746Z',3.5);
  sprite('feet',605,774,414,118,
    'M633 799 Q649 790 678 797 Q708 799 728 819 Q747 833 784 831 Q806 831 823 840 Q842 828 870 825 Q894 827 914 808 Q933 794 965 798 Q989 800 1000 816 Q1010 830 999 844 Q986 860 960 864 Q923 872 886 869 Q850 870 823 858 Q800 876 769 875 Q727 877 692 868 Q649 865 625 844 Q613 832 617 815 Q619 805 633 799Z',1.7);
  sprite('torso',510,448,575,384,
    'M609 547 Q657 497 707 478 L861 480 L1018 508 L1041 579 L1042 647 L1050 679 L1041 677 Q1075 745 1012 816 L613 819 Q573 813 555 755 Q538 733 542 705 L548 668 L542 656 Q546 629 566 614 L592 579 Z',1.5);
  sprite('bib',538,467,390,326,
    'M706 482 Q716 502 712 540 Q683 610 642 607 L595 599 L573 612 Q551 620 543 655 L551 678 L543 713 Q546 752 602 754 L748 771 L836 679 L903 551 L842 533 L750 536 L746 481Z',1.1);
  sprite('leftPaw',851,477,228,208,
    'M884 527 Q891 505 932 509 Q965 515 1003 532 Q1055 545 1051 604 Q1049 657 999 654 Q952 652 915 625 Q881 607 876 562 Q874 541 884 527Z',1.25);
  sprite('head',611,200,490,358,
    'M644 409 Q645 363 699 312 C691 271 730 224 777 226 Q809 226 826 254 Q895 250 959 287 C995 246 1078 289 1067 358 Q1065 379 1052 394 Q1077 478 1030 534 Q998 528 964 516 Q920 502 890 511 C850 528 764 514 711 480 Q660 450 644 409Z',1.8);
  sprite('grip',410,259,227,191,
    'M452 293 Q455 273 512 286 Q581 297 575 313 L572 324 Q598 323 606 343 L598 349 Q580 335 570 344 L569 352 Q589 338 608 362 Q612 370 614 391 Q605 422 575 423 Q561 422 555 418 Q546 431 483 416 Q441 409 439 394 Q431 371 452 293Z',.7);
  sprite('handle',564,319,59,54,
    'M570 324 Q609 323 611 363 L600 355 Q598 335 570 340 Z',.64);
}

// A two-bone arm with a camera-facing wrist, elbow pole, and a softly curved plush sleeve.
const norm=v=>Math.hypot(...v), dot=(a,b)=>a.reduce((s,n,i)=>s+n*b[i],0), times=(v,s)=>v.map(n=>n*s);
const plus=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i]);
function poseArm(p){
  const s=[663+p.bx,526+p.by,0], h=[p.gripX,p.gripY,p.gripDepth+14];
  const delta=sub(h,s), L=norm(delta), u=times(delta,1/L);
  const outside=[-.84,.57,-.24], pole=sub(outside,times(u,dot(outside,u)));
  const reach=Math.max(107,L*.501);
  const joint=plus(plus(s,times(u,L/2)),times(pole,Math.sqrt(reach*reach-L*L/4)/norm(pole)));
  return {s,h,joint};
}
function sleeve(c,p) {
  const {s,h,joint}=poseArm(p);
  const rings=[];
  for(let j=0;j<=52;j++){
    const q=j/52,v=1-q;
    const ctr=s.map((a,i)=>v*v*a+2*v*q*joint[i]+q*q*h[i]);
    const dx=(joint[0]-s[0])*v+(h[0]-joint[0])*q, dy=(joint[1]-s[1])*v+(h[1]-joint[1])*q;
    const span=Math.hypot(dx,dy);
    rings.push({x:ctr[0],y:ctr[1],z:ctr[2],nx:dy/span,ny:-dx/span,
      rad:(69-21*q*q+3*Math.sin(q*PI))*(1+ctr[2]/2800)});
  }
  const boundary=new Path2D();
  for (const a of rings){boundary.moveTo(a.x+a.rad,a.y);boundary.arc(a.x,a.y,a.rad,0,TAU)}
  c.save();c.clip(boundary);
  c.save();c.translate(joint[0],joint[1]);c.rotate((p.lift-1)*.72);
  c.fillStyle=c.createPattern(parts.coat,'repeat');
  c.fillRect(-360,-340,720,680);c.restore();
  // Key light on the outward edge and reflected amber on the lower side.
  const nx=(h[1]-s[1])/Math.max(1,Math.hypot(h[1]-s[1],h[0]-s[0])),ny=-(h[0]-s[0])/Math.max(1,Math.hypot(h[1]-s[1],h[0]-s[0]));
  const mid=rings[26];
  const g=gradient(c.createLinearGradient(mid.x+nx*68,mid.y+ny*68,mid.x-nx*78,mid.y-ny*78),[[0,'#fff8dfc4'],[.14,'#fff8e755'],[.32,'#fce4c634'],[.63,'#bf713711'],[1,'#9e481849']]);
  c.fillStyle=g;c.fillRect(370,250,430,530);
  halo(c,h[0]-8,h[1]+16,88,78,'#884015cb','#ad642000',-.4);
  halo(c,s[0]+52,s[1]-17,83,78,'#71310948','#ae692000',.25);
  c.restore();
  c.save();
  const fluff=new Path2D();
  for(const sample of fluffProfile){
    const row=rings[sample.row];
    const {x,y,rad:R}=row;
    const nx=row.nx*sample.flip,ny=row.ny*sample.flip;
    const d=R-sample.distance,a=x+nx*d,b=y+ny*d;
    const dx=nx*sample.dx-ny*sample.splay,dy=ny*sample.dy+nx*sample.splay;
    fluff.moveTo(a,b);fluff.quadraticCurveTo(a+.55*dx,b+.3*dy,a+dx,b+dy);
  }
  c.strokeStyle='#fff6d85e';c.lineWidth=.95;c.stroke(fluff);
  c.restore();
}

function eyelid(c,x,y,isRight,shut){
  if(shut<.10)return;
  c.save();c.translate(x,y);c.rotate(12*rad);if(!isRight)c.scale(-1,1);
  const w=isRight?25:22, h=isRight?24:21;
  c.drawImage(isRight?parts.rightLid:parts.leftLid,-47,-43);
  const a=lerp(.21,.16,shut),b=lerp(.81,.16,shut);
  const q=lerp(-1.85,-.57,shut),d=lerp(1.06,-.57,shut);
  c.save();c.beginPath();c.moveTo(-w,h*a);c.quadraticCurveTo(0,h*q*1.25,w,h*a);
  c.lineTo(w,h*b);c.quadraticCurveTo(0,h*d*1.25,-w,h*b);c.closePath();c.clip();
  if(!isRight)c.scale(-1,1);c.rotate(-12*rad);c.translate(-x,-y);
  c.drawImage(texture,(x-44)*textureScaleX,(y-44)*textureScaleY,88*textureScaleX,88*textureScaleY,x-44,y-44,88,88);c.restore();
  c.beginPath();c.moveTo(-w*.88,(h*a));c.quadraticCurveTo(0,h*q*1.25,w*.88,h*a);
  c.lineWidth=5.4;c.lineCap='round';c.strokeStyle='#4b2618';c.stroke();
  c.restore()
}
function bodyPose(c,p){
  c.translate(p.bx,p.by);pivot(c,805,780,p.bodyRoll,1-.00066*p.by);
}
function head(c,p){
  c.save();
  bodyPose(c,p);c.translate(p.headX,p.headY);pivot(c,850,455,p.tilt);
  c.shadowColor='rgba(84,38,6,.2)'; c.shadowBlur=10; c.shadowOffsetY=5;paint(c,'head');
  c.shadowColor='transparent';c.shadowBlur=0;c.shadowOffsetY=0;
  eyelid(c,760,347,false,cap(p.eyes+p.wink));
  eyelid(c,903,383,true,p.eyes);
  c.restore()
}
function mug(c,p){
  // The mug and the three curled fingers are rigid on the hand. Its specular follows the glaze.
  c.save();const s=1+(p.gripDepth-10)/1360;
  c.translate(p.gripX,p.gripY);c.rotate(p.pitch*rad);c.scale(s,s);c.translate(-580,-382);
  halo(c,566,406,60,42,'#89441094','#89441000',-.22);
  paint(c,'handle');paint(c,'grip');
  if(p.t<1.82){
    c.save();c.clip(shape('M453 291 Q516 289 571 314 L551 405 Q500 383 438 385Z'));
    const shift=410+210*beat(p.t,.63,1.27);
    c.fillStyle=gradient(c.createLinearGradient(shift-30,300,shift+3,338),[[0,'#fffbd500'],[.48,'#fffae59c'],[1,'#fff6dd00']]);
    c.fillRect(419,270,185,154);c.restore()
  }
  c.restore();
}
function drawActor(c,p){
  c.save();c.translate(-.5,-.5);c.drawImage(parts.back,0,0);
  c.save();bodyPose(c,p);paint(c,'lowerBody');c.restore();
  c.save();bodyPose(c,p);paint(c,'torso');collar(c);c.restore();
  c.save();bodyPose(c,p);paint(c,'feet');c.restore();
  sleeve(c,p);
  c.save();bodyPose(c,p);paint(c,'bib');c.restore();
  head(c,p);
  c.save();bodyPose(c,p);pivot(c,1021,601,-3.6*p.up+2*p.nod);paint(c,'leftPaw');c.restore();
  mug(c,p);
  c.restore()
}

function fabric(){
  // Sample the coat of the existing plush for the articulated arm and closed eyelids.
  const tile=local(112,112);
  for(const i of [0,1])for(const j of [0,1]){
    tile.save();tile.translate(i*112,j*112);tile.scale(i?-1:1,j?-1:1);
    tile.drawImage(texture,578*textureScaleX,426*textureScaleY,56*textureScaleX,56*textureScaleY,0,0,56,56);tile.restore()
  }
  const second=local(112,112);second.drawImage(tile.canvas,0,0);
  tile.globalAlpha=.44;tile.fillStyle=tile.createPattern(second.canvas,'repeat');tile.translate(31,19);tile.fillRect(-31,-19,112,112);
  parts.coat=tile.canvas;
  for(const side of ['left','right']){
    const lid=local(94,86);
    lid.drawImage(texture,802*textureScaleX,282*textureScaleY,86*textureScaleX,77*textureScaleY,0,0,94,86);
    lid.fillStyle=side==='left'?'#ffe9cb39':'#e3a96c0a';lid.fillRect(0,0,94,86);
    lid.globalCompositeOperation='destination-in';
    lid.fillStyle=gradient(lid.createRadialGradient(47,43,0,47,43,41),[[0,'#000'],[.68,'#000'],[.96,'#0000']]);lid.fillRect(0,0,94,86);
    parts[side+'Lid']=lid.canvas;
  }
}
function collar(c){
  // A short collar under the jaw hides only the part of the neck revealed by the nod.
  c.save();
  c.clip(shape('M686 471 Q713 447 778 442 Q784 441 965 432 Q1027 456 1015 552 Q964 534 922 524 L855 525 L838 523 L820 539 L746 536 L716 479 L662 544 Q669 492 686 471Z'));
  c.fillStyle=c.createPattern(parts.coat,'repeat');c.fillRect(635,406,420,146);
  c.fillStyle=gradient(c.createLinearGradient(0,468,0,536),[[0,'#783b1784'],[.72,'#ab694127'],[1,'#fff2e03d']]);
  c.fillRect(635,406,420,146);c.restore()
}
// The arm travels forward, then up. A small counter-rotation at the wrist keeps the cup level.
const ease=x=>x*x*(3-2*x);
function beat(t,a,b){return ease(cap((t-a)/(b-a)))}
function gesture(t,full) {
  const load=beat(t,.06,.34)*(1-beat(t,.34,.78)), lift=beat(t,.295,1.04), arc=Math.sin(Math.PI*lift);
  const round=Math.sin(Math.PI*beat(t,.53,1.46)), sway=Math.sin(Math.PI*beat(t,.83,1.76));
  const settle=beat(t,1.30,2.24), up=beat(t,.34,1.0)-settle, slow=beat(t,.49,1.32);
  const nod=beat(t,1.29,1.53)-beat(t,1.53,1.9);
  const wait=beat(t,2.2,3.25), breathe=wait*Math.sin((t-2.2)*1.65), heft=full?1:.66;
  const blink=(at,d=.19)=>beat(t,at,at+d*.38)*(1-beat(t,at+d*.55,at+d));
  const eyes=0;
  const wink=blink(1.20,.39);
  const bx=3-3*lift+2*load+5*round, by=5*(1-lift)+9*load-10*up+4*nod+breathe;
  return {t,bx,by,
    bodyRoll:1.3*(1-lift)+load*.5+1.2*up,
    headX:-6*(1-slow)-4*load+12*up*heft+2*nod,
    headY:10*(1-lift)+11*load-12*round*heft+7*nod+1.8*breathe,
    tilt:-10*(1-slow)-3*load+4.6*heft*sway-2.4*nod+.5*breathe,
    gripX:580+74*(1-lift)+3*load-63*arc+4*up+5*nod,
    gripY:382+164*(1-lift)+12*load-23*up*heft+4*nod+1.1*breathe,
    gripDepth:60*(1-lift)+92*arc+75*heft*up,
    pitch:-10*(1-lift)-1.7*load+4.8*arc+4.5*round-3*sway+1.8*nod,
    lift,arc,round,up,eyes,wink,breathe,nod,full
  };
}
const twinkler=seeded(2701);
const spray=Array.from({length:29},(_,i)=>({
  a:(161+twinkler()*151)*rad,delay:twinkler()*.18,
  radius:66+twinkler()*122,size:i%5===0?6+twinkler()*7:1.8+twinkler()*3.5,
  life:.5+twinkler()*.68,seed:twinkler()*TAU
}));
const mote=Array.from({length:22},(_,i)=>({
  x:i<15?199+twinkler()*443:1130+twinkler()*390,y:150+twinkler()*554,
  phase:twinkler()*TAU,speed:1.08+twinkler(),size:1.2+twinkler()*3.3
}));
function rim(p){
  const k=1+(p.gripDepth-10)/1360, s=Math.sin(p.pitch*rad), c=Math.cos(p.pitch*rad);
  return (x,y)=>[p.gripX+((x-580)*c-(y-382)*s)*k,p.gripY+((y-382)*c+(x-580)*s)*k];
}
const starShape=shape('M0 -1C.095 -.24 .15 -.15 .84 0C.15 .14 .095 .24 0 1C-.11 .24 -.16 .15 -.84 0C-.16 -.15 -.11 -.24 0 -1');
function spark(c,x,y,size,alpha,angle,white=false){
  if(size<.14||alpha<.01)return;
  c.save();c.globalAlpha*=Math.min(1,alpha);c.translate(x,y);c.rotate(angle);
  halo(c,0,0,size*2.25,size*2.25,'#ffde61d1','#ffe76000');
  c.scale(size,size);fill(c,starShape,white?'#fffee6':'#c9871f');
  c.scale(.71,.71);fill(c,starShape,white?'#fff':'#fff4bd');c.restore()
}
function ember(c,x,y,r,a,cream=false){
  if(a<.01||r<.1)return;
  c.save();c.globalAlpha*=Math.min(1,a);c.beginPath();c.arc(x,y,r,0,TAU);
  c.fillStyle=cream?'#fffce3':'#f8b12e';c.fill();c.restore()
}
function tea(c,t,p){
  const point=rim(p),moving=cap(p.arc*.84+Math.abs(p.up)*.22);
  for(let k=0;k<3;k++){
    const cycle=t/(3.36+.18*k)+[.35,.025,.728][k];
    const u=cycle%1, alpha=Math.sin(u*PI)**1.35*(1-.7*moving);
    if(alpha<.01)continue;
    const [x,y]=point(483+k*22,285+k*3);
    c.save();c.translate(x,y);c.scale(k%2?-.85:.93,1);
    const a=9*Math.sin(2.4*t+k),b=10*Math.cos(1.72*t+k*1.4);
    c.translate(0,-u*u*60);c.scale(.58+.6*u,.43+.85*u);c.globalAlpha=alpha*.92;
    const g=gradient(c.createLinearGradient(0,0,0,-143),[[0,'#fffce900'],[.21,'#fffbeeac'],[.49,'#fffff5c2'],[.8,'#fffee87c'],[1,'#ffffec00']]);
    c.beginPath();c.moveTo(0,3);c.bezierCurveTo(20+a,-33,-38+b,-46,-8+a,-77);c.bezierCurveTo(19+b,-104,-10+a,-121,-20,-149);
    c.bezierCurveTo(-4+a,-131,34+b,-110,4+a,-73);c.bezierCurveTo(-21+b,-44,25+a,-30,0,3);
    c.fillStyle=g;c.shadowBlur=8;c.shadowColor='#fffce8';c.fill();c.shadowBlur=0;c.globalAlpha*=.52;
    c.strokeStyle=g;c.lineWidth=5;c.stroke();c.restore()
  }
}
function atmosphere(c,t,p){
  const sun=beat(t,.35,1.05)*(1-beat(t,1.1,2.15));
  c.save();c.globalCompositeOperation='screen';
  const f=.5+.5*Math.sin(t*1.23+.7);
  halo(c,1570,223,120+64*f,120+48*f,'rgba(255,217,109,'+(.43+.28*f)+')','#ffad2a00');
  if(p.full){
    halo(c,250,195,405,462,'rgba(255,227,136,'+(.14+.17*sun)+')','#ffdd5b00');
    for(const dot of mote){
      const a=dot.phase+t*dot.speed,b=1.3*a;
      const x=dot.x+Math.sin(b*.57)*21,y=dot.y-42*Math.sin(a*.34);
      const amp=(.42+.37*sun)*Math.pow(Math.abs(Math.cos(a*.61)),3);
      ember(c,x,y,dot.size,amp,true);
      if(amp>.26)halo(c,x,y,dot.size*4,dot.size*4,'rgba(255,218,85,'+amp+')','#efae2900');
    }
  }
  c.restore();
  tea(c,t,p)
}

function toast(c,t,p){
  if(t<.55||t>2.75)return;
  const point=rim(p), [x,y]=point(454,288);
  const glow=beat(t,.64,.99)*(1-beat(t,1.03,1.7));
  halo(c,x,y,146*glow+1,139*glow+1,'rgba(255,209,78,'+.5*glow+')','#ffc33b00');
  const glint=beat(t,.78,1.015)*(1-beat(t,1.05,1.55));
  spark(c,x,y,glint*(p.full?45:29),glint,t*.48-.31);
  if(!p.full)return;
  if(glint>.1){
    c.save();c.globalCompositeOperation='screen';c.globalAlpha=.67*glint;
    halo(c,x,y,106,6,'#fff2acfa','#f5b14e00',.11);
    halo(c,x,y,10,62,'#fff3d16f','#fff6d900',.16);
    c.restore();
  }
  const ray=beat(t,.85,1.05),fade=beat(t,1.035,1.38);
  for(let i=0;i<3;i++){
    const a=(205+i*27)*rad;
    const start=37+fade*43,end=38+ray*(i===1?53:38);
    if(start>=end||ray<.01)continue;
    c.save();c.globalAlpha=ray*(1-fade);c.strokeStyle='#fff7c4';c.lineWidth=5.2;
    c.lineCap='round';c.shadowColor='#df982e';c.shadowBlur=6;c.beginPath();c.moveTo(x+Math.cos(a)*start,y+Math.sin(a)*start);c.lineTo(x+Math.cos(a)*end,y+Math.sin(a)*end);c.stroke();c.restore();
  }
  for(const [i,d] of spray.entries()){
    const u=(t-.93-d.delay)/d.life;
    if(u<=0||u>=1)continue;
    const force=1-(1-u)**2.8;
    const px=x+(20+d.radius*force)*Math.cos(d.a)+22*u*u;
    const py=y+(10+d.radius*force)*Math.sin(d.a)+85*u*u;
    const a=Math.sin(PI*u**.79)*(.87+.13*Math.cos(12*u+d.seed));
    if(i%5===0)spark(c,px,py,d.size*a,a,1.4*u+d.seed,i%2===0);
    else ember(c,px,py,d.size*(1-.38*u),a,i%3!==0);
  }
  const accel=beat(t,1.26,1.39)*(1-beat(t,1.4,1.64));
  const [cx,cy]=point(566,308);
  spark(c,cx,cy,16*accel,accel,-.11,true)
}
function starFlight(t){
  if(t<.91||t>2.92)return;
  // A single glint runs through the empty margin between the photo and the call to action.
  const path=trailPath;
  const point=v=>{
    const mid=v<.5?0:3, u=cap(v*2-(mid===3?1:0)),w=1-u;
    return [0,1].map(axis=>w*w*w*path[mid][axis]+3*w*w*u*path[mid+1][axis]+3*w*u*u*path[mid+2][axis]+u*u*u*path[mid+3][axis])
  };
  let q=cap((t-1.03)/1.15);
  const x=1-(1-q)**1.52,y=cap(x-.38+.38*beat(t,2.12,2.48));
  const opacity=beat(t,1.05,1.24)*(1-beat(t,2.16,2.57));
  if(opacity<=.002)return;
  fx.save();fx.lineCap='round';
  for(let i=0;i<36;i++){
    const u=i/36, pt=point(lerp(y,x,u)),to=point(lerp(y,x,u+1/36));
    fx.globalAlpha=(u**1.5)*opacity*.91;
    fx.beginPath();fx.lineWidth=.6+1.36*u;fx.strokeStyle='#e1a439';
    fx.moveTo(...pt);fx.lineTo(...to);fx.stroke();
    if(i%2===0)ember(fx,pt[0]+Math.sin(i*11)*5,pt[1]+Math.cos(i*3)*6*(1-u),1.2,1,i%3===0);
  }
  fx.restore();
  const pt=point(x);
  spark(fx,...pt,(window.innerWidth<=680?8:11)+beat(t,2,2.16)*(window.innerWidth<=680?5:9),opacity,t*2.11);
}
function renderCel(t){
  const p=gesture(t,true);
  drawActor(stage2,p);
  atmosphere(stage2,t,p);
  toast(stage2,t,p);
  const trailActive=t>=.91&&t<=2.92;
  if(trailActive){fx.clearRect(0,0,hero.clientWidth,hero.clientHeight);if(p.full)starFlight(t)}
  else if(trailVisible){fx.clearRect(0,0,hero.clientWidth,hero.clientHeight);trailVisible=false}
  if(trailActive)trailVisible=true
}

let trailVisible=false;
  function resize() {
    const heroRect = hero.getBoundingClientRect();
    const artRect = art.getBoundingClientRect();
    const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    const backingWidth = Math.min(W, Math.max(640, Math.ceil(artRect.width * dpr)));
    const backingHeight = Math.round(backingWidth * H / W);
    if (scene.width !== backingWidth || scene.height !== backingHeight) {
      scene.width = backingWidth;
      scene.height = backingHeight;
    }
    stage2.setTransform(backingWidth / W, 0, 0, backingWidth / W, 0, 0);
    goldTrail.width = Math.ceil(heroRect.width * dpr);
    goldTrail.height = Math.ceil(heroRect.height * dpr);
    fx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!heroRect.width || !artRect.width) return;
    const cover = Math.max(artRect.width / W, artRect.height / H);
    const cropX = (artRect.width - W * cover) * 0.53;
    const cropY = (artRect.height - H * cover) * 0.58;
    const [mugX, mugY] = rim(gesture(1.08, true))(454, 288);
    const startX = artRect.left - heroRect.left + cropX + mugX * cover;
    const startY = artRect.top - heroRect.top + cropY + mugY * cover;
    const targetRect = cta.getBoundingClientRect();
    const endX = targetRect.right - heroRect.left - 4;
    const endY = targetRect.top - heroRect.top + targetRect.height * 0.5;
    if (window.innerWidth <= 680) {
      const right = heroRect.width - 13;
      trailPath = [
        [startX, startY],
        [startX + Math.max(34, (right - startX) * 0.48), startY + 32],
        [right, endY + 94],
        [right - 4, endY + 29],
        [right - 38, endY + 8],
        [endX + 42, endY],
        [endX, endY],
      ];
    } else {
      trailPath = [
        [startX, startY],
        [startX + 18, startY + 105],
        [endX + 168, endY + 74],
        [endX + 91, endY + 12],
        [endX + 61, endY + 5],
        [endX + 22, endY],
        [endX, endY],
      ];
    }
  }
let lastRenderTime=-1;
function render(time) {
    if(time<lastRenderTime)lastRenderTime=-1;
    if(time>=3.25&&lastRenderTime>=0&&time-lastRenderTime<1/30)return;
    lastRenderTime=time;
    renderCel(time);
    scene.__heroToastFrameVersion = (scene.__heroToastFrameVersion || 0) + 1;
  }
  resize();
  makeParts();
  return { render, resize };
}
