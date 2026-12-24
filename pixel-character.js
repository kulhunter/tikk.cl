// Pixel character sprite adapted from the user's own kulhunter/ludumbar repository.
function drawPixelRect(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.floor(x), Math.floor(y), w, h);
}

function drawPixelCompanion(ctx, x, y, pose = 'idle', frame = 0, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  const skin = '#FFCC80';
  const cap = '#1A237E';
  const capBadge = '#F8D820';
  const vest = '#E52521';
  const shirt = '#FFFFFF';
  const pants = '#0020A8';
  const shoes = '#801800';
  const hair = '#5D4037';
  const gold = '#F8D820';

  if (pose === 'idle') {
    const bob = frame % 2 === 0 ? 0 : 1;
    
    drawPixelRect(ctx, 4, 1 + bob, 12, 4, cap);
    drawPixelRect(ctx, 2, 4 + bob, 15, 3, cap);
    drawPixelRect(ctx, 9, 2 + bob, 2, 2, capBadge);

    drawPixelRect(ctx, 3, 6 + bob, 2, 4, hair);
    drawPixelRect(ctx, 14, 6 + bob, 2, 4, hair);

    drawPixelRect(ctx, 4, 6 + bob, 10, 6, skin);
    
    if (frame === 3) {
      drawPixelRect(ctx, 6, 8 + bob, 2, 1, '#000');
      drawPixelRect(ctx, 11, 8 + bob, 2, 1, '#000');
    } else {
      drawPixelRect(ctx, 6, 7 + bob, 2, 3, '#000');
      drawPixelRect(ctx, 11, 7 + bob, 2, 3, '#000');
      drawPixelRect(ctx, 6, 7 + bob, 1, 1, '#FFF');
      drawPixelRect(ctx, 11, 7 + bob, 1, 1, '#FFF');
    }

    drawPixelRect(ctx, 8, 8 + bob, 3, 2, skin);
    drawPixelRect(ctx, 6, 10 + bob, 7, 2, hair);

    drawPixelRect(ctx, 4, 12 + bob, 11, 7, vest);
    drawPixelRect(ctx, 8, 12 + bob, 3, 4, shirt);
    drawPixelRect(ctx, 9, 14 + bob, 1, 1, '#000');

    drawPixelRect(ctx, 2, 13 + bob, 2, 4, vest);
    drawPixelRect(ctx, 2, 17 + bob, 2, 2, skin);
    drawPixelRect(ctx, 15, 13 + bob, 2, 4, vest);
    drawPixelRect(ctx, 15, 17 + bob, 2, 2, skin);

    drawPixelRect(ctx, 16, 15 + bob, 4, 5, gold);
    drawPixelRect(ctx, 16, 14 + bob, 4, 1, '#FFFFFF');

    drawPixelRect(ctx, 5, 19 + bob, 9, 3, pants);
    drawPixelRect(ctx, 4, 22, 4, 3, shoes);
    drawPixelRect(ctx, 11, 22, 4, 3, shoes);

  } else if (pose === 'run') {
    const f = frame % 4;
    const legOffset = (f === 0 || f === 2) ? 0 : (f === 1 ? 3 : -3);
    const armAngle = f === 1 || f === 3 ? 2 : -2;

    drawPixelRect(ctx, 4, 1, 12, 4, cap);
    drawPixelRect(ctx, 2, 4, 15, 3, cap);
    drawPixelRect(ctx, 9, 2, 2, 2, capBadge);

    drawPixelRect(ctx, 3, 6, 2, 4, hair);
    drawPixelRect(ctx, 4, 6, 10, 6, skin);
    drawPixelRect(ctx, 7, 7, 2, 3, '#000');
    drawPixelRect(ctx, 12, 7, 2, 3, '#000');
    drawPixelRect(ctx, 7, 10, 6, 2, hair);

    drawPixelRect(ctx, 4, 12, 11, 7, vest);
    drawPixelRect(ctx, 8, 12, 3, 4, shirt);

    drawPixelRect(ctx, 2, 12 + armAngle, 3, 4, vest);
    drawPixelRect(ctx, 1, 16 + armAngle, 3, 2, skin);
    drawPixelRect(ctx, 14, 12 - armAngle, 3, 4, vest);
    drawPixelRect(ctx, 15, 16 - armAngle, 3, 2, skin);

    drawPixelRect(ctx, 5, 19, 9, 3, pants);
    drawPixelRect(ctx, 3 + legOffset, 22, 5, 3, shoes);
    drawPixelRect(ctx, 11 - legOffset, 22, 5, 3, shoes);

  } else if (pose === 'jump') {
    drawPixelRect(ctx, 4, 0, 12, 4, cap);
    drawPixelRect(ctx, 2, 3, 15, 3, cap);
    drawPixelRect(ctx, 9, 1, 2, 2, capBadge);

    drawPixelRect(ctx, 4, 5, 10, 6, skin);
    drawPixelRect(ctx, 6, 6, 2, 3, '#000');
    drawPixelRect(ctx, 11, 6, 2, 3, '#000');
    drawPixelRect(ctx, 6, 9, 7, 2, hair);

    drawPixelRect(ctx, 4, 11, 11, 7, vest);
    drawPixelRect(ctx, 8, 11, 3, 4, shirt);

    drawPixelRect(ctx, 1, 8, 3, 5, vest);
    drawPixelRect(ctx, 1, 6, 3, 3, skin);
    drawPixelRect(ctx, 15, 8, 3, 5, vest);
    drawPixelRect(ctx, 15, 6, 3, 3, skin);

    drawPixelRect(ctx, 4, 18, 11, 3, pants);
    drawPixelRect(ctx, 2, 20, 5, 4, shoes);
    drawPixelRect(ctx, 12, 20, 5, 4, shoes);

  } else if (pose === 'cheer') {
    drawPixelRect(ctx, 4, 1, 12, 4, cap);
    drawPixelRect(ctx, 2, 4, 15, 3, cap);
    drawPixelRect(ctx, 9, 2, 2, 2, capBadge);

    drawPixelRect(ctx, 4, 6, 10, 6, skin);
    drawPixelRect(ctx, 6, 7, 2, 2, '#000');
    drawPixelRect(ctx, 11, 7, 2, 2, '#000');
    drawPixelRect(ctx, 7, 9, 5, 2, '#D32F2F');

    drawPixelRect(ctx, 4, 12, 11, 7, vest);
    drawPixelRect(ctx, 15, 8, 3, 5, vest);
    drawPixelRect(ctx, 15, 5, 3, 3, skin);
    drawPixelRect(ctx, 14, 1, 5, 5, '#F8D820');

    drawPixelRect(ctx, 5, 19, 9, 3, pants);
    drawPixelRect(ctx, 3, 22, 5, 3, shoes);
    drawPixelRect(ctx, 11, 22, 5, 3, shoes);
  }

  ctx.restore();
}


let pixelCompanionFrame=0,pixelCompanionPose='idle',pixelCompanionTimer=null;
function mountLudiSprite(){
 const canvas=document.getElementById('ludiCanvas');if(!canvas)return;
 const ctx=canvas.getContext('2d');if(!ctx)return;
 if(pixelCompanionTimer)clearInterval(pixelCompanionTimer);
 const render=()=>{ctx.clearRect(0,0,canvas.width,canvas.height);pixelCompanionFrame=(pixelCompanionFrame+1)%4;drawPixelCompanion(ctx,canvas.width/2-50,14,pixelCompanionPose,pixelCompanionFrame,4.5)};
 render();pixelCompanionTimer=setInterval(render,220);
}
window.mountLudiSprite=mountLudiSprite;
window.setLudiPose=function(pose){pixelCompanionPose=pose||'idle';setTimeout(()=>{pixelCompanionPose='idle'},1200)};
document.addEventListener('DOMContentLoaded',mountLudiSprite);
