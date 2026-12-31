import {games} from './arcade.js';
export function draw(c,s,now){
 const pi=Math.PI,colors=games[s.game].colors,age=now-(s.fx?.at??0);
 const rect=(x,y,w,h,col,r=0)=>{c.fillStyle=col;c.beginPath();c.roundRect(x,y,w,h,r);c.fill()};
 const dot=(x,y,r,col)=>{c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,2*pi);c.fill()};
 const txt=(t,x,y,size,col='#fff')=>{c.textAlign='center';c.fillStyle=col;c.font='900 '+size+'px Arial';c.fillText(t,x,y)};
 const line=(x,y,X,Y,col,w)=>{c.strokeStyle=col;c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke()};
 const sky=(a,b)=>{const g=c.createLinearGradient(0,0,0,500);g.addColorStop(0,a);g.addColorStop(1,b);rect(0,0,480,500,g)};
 c.save();c.setTransform(c.canvas.width/480,0,0,c.canvas.height/500,0,0);
 if(s.game==='carrera'){
  sky('#252238','#111220');
  const shift=s.phase==='active'?now*.22%60:0;
  for(let i=0;i<4;i++){
   const x=72+i*112,col=colors[i],boost=age<700&&s.fx.lane===i;
   rect(x-54,0,108,500,col+'0e');
   for(let j=0;j<8;j++)line(x-45+j*13,0,x-45+j*13,500,'#ffffff04',2);
   if(i>0)for(let j=-1;j<9;j++)rect(x-57,j*60+shift,3,29,'#ffffff55');
   for(let j=0;j<8;j++)for(let k=0;k<2;k++)rect(x-56+j*14,22+k*14,14,14,(j+k)%2?'#131120':'#ede9f6');
   const y=382-s.distance[i]*.31;
   c.save();c.translate(x,y);
   if(boost||s.phase==='active')for(const a of [-14,14]){
    c.shadowBlur=20;c.shadowColor=col;
    for(let j=0;j<10;j++)rect(a-5+j*.4,42+j*(boost?5:2),10-j*.8,7,col+Math.floor(240-j*21).toString(16),3)
   }
   c.shadowBlur=0;rect(-29,-40,58,94,'#080a15a8',16);
   for(const a of [-28,17])for(const b of [-30,17])rect(a,b,11,23,'#080911',3);
   rect(-24,-48,48,94,col,13);rect(-19,-43,38,84,'#10162a',10);
   rect(-18,-44,36,26,col,5);rect(-4,-47,8,28,'#19192b');
   rect(-15,-14,30,15,'#598297',5);rect(-15,3,30,22,col,4);txt(i+1,0,20,19,'#111322');
   rect(-27,34,54,7,col,2);for(const a of [-21,12]){rect(a,-44,9,5,'#fff',2);rect(a,42,9,4,'#ff3f45',2)}
   c.restore();rect(x-52,441,104,59,'#11131f',9);txt(games.carrera.commands[i],x,466,19,col);txt(Math.floor(s.distance[i])+' m',x,489,18);
  }
  for(const x of [0,470])for(let j=-1;j<18;j++)rect(x,j*30+shift,10,30,j%2?'#fff':'#ff475e');
 }else if(s.game==='penales'){
  sky('#081c36','#197962');
  for(let j=0;j<420;j++)dot((j*71)%480,12+Math.floor(100*(1+Math.sin(j*38.57)*9999%1)/2),2+j%3,['#4c82ac','#feefba','#bfe6ef','#255276'][j%4]);
  for(let i=0;i<10;i++)rect(0,115+i*40,480,40,i%2?'#128957':'#108253');
  line(0,326,480,326,'#d5ffeea1',4);dot(240,415,6,'#fff');
  rect(27,93,426,173,'#072731a3');
  for(let i=0;i<29;i++)line(30+i*15,95,30+i*15,264,'#ffffff42',1);
  for(let i=0;i<12;i++)line(30,98+i*15,450,98+i*15,'#ffffff42',1);
  for(const x of [27,453])rect(x-5,88,10,181,'white');rect(22,87,436,10,'white');
  const active=age<1450,t=active?Math.min(1,age/480):0;
  const x=240+(active?s.fx.keeper-1:0)*142*t;
  c.save();c.translate(x,205-30*t);c.rotate((x-240)*.007);
  for(const a of [-1,1]){line(0,8,21*a,50,'#14263b',13);line(0,-12,42*a,-32,'#ffd139',13);dot(42*a,-32,10,'#fff')}
  rect(-19,-23,38,42,'#ffd139',7);txt('1',0,7,21,'#112034');dot(0,-39,15,'#c77948');rect(-14,-54,28,10,'#141926',5);c.restore();
  const bx=240+(active?s.fx.lane-1:0)*142*t,by=409-(active&&s.fx.save?238:274)*t;
  dot(bx,by,24-10*t,'white');dot(bx,by,9-4*t,'#112035');
  for(let i=0;i<5;i++)dot(bx+Math.cos(i*1.257+t*6)*(19-8*t),by+Math.sin(i*1.257+t*6)*(19-8*t),5-2*t,'#112035');
  if(active&&t===1)txt(s.fx.save?'¡ATAJÓ!':'¡GOL!',240,315,44,'#eaff60');
  games.penales.commands.forEach((v,i)=>{rect(10+i*160,446,140,44,'#072c2c',10);txt(v,80+i*160,476,22,'#ddff83')})
 }else{
  sky('#100d34','#492277');
  for(let j=0;j<160;j++)dot(j*71%480,(j*23+now*.009*(1+j%3))%500,j%5===0?1.8:.8,'#ddd9ff99');
  dot(420,91,85,'#ad66ef');dot(434,78,80,'#522a93');
  for(let i=0;i<3;i++){
   const x=80+i*160;
   rect(x-78,0,156,500,'#0a103c55');
   if(age<420&&s.fx.lane===i){c.shadowBlur=25;c.shadowColor='#5efde0';rect(x-4,0,8,410,s.fx.hit?'#afffec':'#de8cff');c.shadowBlur=0}
   c.save();c.translate(x,408);
   for(let j=-1;j<=1;j++){rect(j*18-8,0,16,32,'#755cff',7);rect(j*18-10,-8,20,30,'#cac6ff',7)}
   rect(-13,-38,26,55,'#52fce0',12);rect(-7,-28,14,21,'#191449',7);c.restore();txt(i+1,x,481,31,'#80ffe7')
  }
  for(const r of s.rocks){
   const y=(now-r.born)*.048,x=80+r.lane*160;
   c.save();c.translate(x,y);for(let i=0;i<8;i++)dot(0,-i*8,26-i*3,'#ff723c33');
   c.rotate(now*.002);dot(0,0,28,'#ff9258');dot(2,4,24,'#ad385b');dot(9,0,7,'#742051');dot(-9,9,5,'#742051');c.restore()
  }
 }
 if(now-s.celebration?.at<2200)for(let i=0;i<90;i++)rect(i*73%480,((now-s.celebration.at)*.31+i*127)%520,6,10,['#ffd047','#fd60bd','#7dffe2'][i%3]);
 c.restore()
}
