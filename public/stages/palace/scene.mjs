// Coordinates are in metres. The camera looks along +z, with x increasing to the right.
function cameraAt(path, seconds) {
  const keys = path.keys;
  const end = keys.findIndex(key => key.time > seconds);
  if (end <= 0) return end === 0 ? keys[0] : keys[keys.length - 1];
  const a = keys[end - 1], b = keys[end];
  const t = (seconds - a.time) / (b.time - a.time);
  const ease = t * t * (3 - 2 * t);
  return { x: a.x + (b.x - a.x) * ease, z: a.z + (b.z - a.z) * ease };
}

export function drawPalace(ctx, assets, path, seconds) {
  const camera = cameraAt(path, seconds);
  const project = (x, y, z) => {
    const scale = path.focalLength / (z - camera.z);
    return [480 + (x - camera.x) * scale, path.horizon + (path.cameraHeight - y) * scale];
  };
  const polygon = (points, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    points.forEach(([x,y], i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
    ctx.closePath();
    ctx.fill();
  };
  const rect = (x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x,y,w,h);
  };
  ctx.save();
  ctx.scale(ctx.canvas.width / 960, ctx.canvas.height / 540);
  const sky = ctx.createLinearGradient(0, 0, 0, path.horizon);
  sky.addColorStop(0, '#849ba3');
  sky.addColorStop(.68, '#d0d3c7');
  sky.addColorStop(1, '#f1dec1');
  rect(0,0,960,540,sky);

  // Distant ridges overlap the sky, at a slower parallax speed than the palace.
  for (let layer=0; layer<2; layer++) {
    const points = [];
    for (let x=-8; x<=968; x+=8) {
      const u = x + camera.x * (3 + layer);
      points.push([x, 244 + 12*layer + 9*Math.sin(u/76) + 5*Math.sin(u/36 + layer) + 3*Math.sin(u/19)]);
    }
    polygon([...points,[968,310],[-8,310]], layer ? '#b0b3a4' : '#bdc4b9');
  }
  const [,farY] = project(0,0,56);
  const stone = ctx.createLinearGradient(0, farY, 0, 540);
  stone.addColorStop(0,'#b2aa98');
  stone.addColorStop(.55,'#c7baa4');
  stone.addColorStop(1,'#ad9e8b');
  rect(0,farY-1,960,541-farY,stone);
  // Staggered slabs share the camera projection with the facades and posts.
  for (let row=2; row<37; row++) {
    const z=row*1.5;
    if (z-camera.z<3.2) continue;
    const halfWidth=(z+1.5-camera.z)*.76;
    const shift=(row%2)*1.65;
    const first=Math.floor((camera.x-halfWidth-shift)/3.3);
    const last=Math.ceil((camera.x+halfWidth-shift)/3.3);
    for (let col=first; col<=last; col++) {
      const x=col*3.3+shift;
      const tone=Math.sin(row*713+col*927);
      const corners=[project(x,0,z),project(x+3.3,0,z),project(x+3.3,0,z+1.5),project(x,0,z+1.5)];
      polygon(corners, tone>0 ? 'rgba(240,223,190,'+(tone*.13)+')' : 'rgba(65,55,48,'+(-tone*.08)+')');
      ctx.strokeStyle='rgba(85,75,65,.22)';
      ctx.lineWidth=.35;
      ctx.stroke();
    }
  }
  // Continuous perimeter wall and its tile coping sit behind both cutouts.
  const [,wallTop]=project(0,2.65,54);
  const [,wallFoot]=project(0,0,54);
  rect(0,wallTop,960,wallFoot-wallTop,'#a97c68');
  rect(0,wallTop-3,960,4,'#605f58');
  rect(0,wallFoot-4,960,4,'#8f8879');
  function building(image, x, z, width) {
    const [left,bottom]=project(x-width/2,0,z);
    const w=width*path.focalLength/(z-camera.z);
    const h=w*image.height/image.width;
    const shade=ctx.createRadialGradient(left+w/2,bottom,0,left+w/2,bottom,w/2);
    shade.addColorStop(0,'rgba(48,37,27,.32)');
    shade.addColorStop(1,'rgba(48,37,27,0)');
    ctx.save();
    ctx.translate(0,bottom*.97);
    ctx.scale(1,.03);
    rect(left,bottom-w/2,w,w,shade);
    ctx.restore();
    ctx.drawImage(image,left,bottom-h,w,h);
  }
  building(assets.side,-36,44,27);
  building(assets.side,36,44,27);
  building(assets.main,0,40,29);

  // Afternoon side light carries the colonnade shadow across the nearer paving.
  polygon([project(-55,0,8),project(-16.1,0,8),project(-13.8,0,12.2),project(-52.7,0,12.2)],'rgba(66,54,43,.10)');
  // West covered walk ends before the open court. Posts occlude only the first part of the shot.
  for (const x of [-49,-42.5,-36,-29.5,-23,-16.5]) {
    const [cx,foot]=project(x,0,8.5);
    const [,top]=project(x,6.4,8.5);
    const unit=path.focalLength/(8.5-camera.z);
    const radius=.24*unit;
    polygon([project(x-.24,0,8.5),project(x+.24,0,8.5),project(x+2.6,0,12.6),project(x+2.25,0,12.6)],'rgba(64,51,39,.18)');
    if(cx < -2*radius || cx > 960+2*radius) continue;
    const wood=ctx.createLinearGradient(cx-radius,0,cx+radius,0);
    wood.addColorStop(0,'#613f32');
    wood.addColorStop(.24,'#915a43');
    wood.addColorStop(.62,'#7d4938');
    wood.addColorStop(1,'#4c342b');
    rect(cx-radius,top,2*radius,foot-top-.23*unit,wood);
    rect(cx-radius*1.4,top,2.8*radius,.25*unit,'#6e4a37');
    for (const [offset,width,height,color] of [[.32,2.25,.14,'#8e8171'],[.21,2.7,.15,'#a39782'],[.08,2.9,.10,'#796f61']]) {
      rect(cx-radius*width/2,foot-offset*unit,radius*width,height*unit,color);
    }
  }
  const [beamEnd,beamTop]=project(-16.05,6.55,8.5);
  const [,beamBase]=project(0,5.95,8.5);
  if (beamEnd>0) {
    rect(0,0,beamEnd,beamTop,'#423c35');
    rect(0,beamTop,beamEnd,beamBase-beamTop,'#5e4739');
    rect(0,beamBase-3,beamEnd,3,'#967457');
  }
  ctx.restore();
}
