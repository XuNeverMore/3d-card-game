/**
 * 把一张图片贴到一个四边形上（离线预览用）。
 *
 * 透视投影后的卡牌是一个梯形，Canvas 2D 只有仿射变换，所以要把四边形切成两个三角形，
 * 每个三角形单独解一个仿射矩阵。
 *
 * 注意：**源三角形必须和目标三角形一一对应**，不能随便取图片的两个对角三角形 ——
 * 那会把画面沿对角线撕开（踩过一次：卡面上半部和下半部对不上）。
 * 这里的做法是：把四边形按 p0-p1-p2 / p0-p2-p3 切，源图也按同样的顺序取 uv 三角形。
 */
export function drawQuad(ctx, img, pts) {
  const [p0, p1, p2, p3] = pts;
  const iw = img.width;
  const ih = img.height;

  /**
   * 三角形裁切路径向外扩 0.8px：两个三角形共用一条对角线，
   * 裁切边缘各留半像素抗锯齿缝隙，不重叠就会出现一条淡淡的对角细线。
   * 只用扩后的多边形裁切，贴图矩阵仍按原始三点解，画面不会变形。
   */
  const expand = (pt, cx, cy, d = 0.8) => {
    const vx = pt[0] - cx;
    const vy = pt[1] - cy;
    const len = Math.hypot(vx, vy) || 1;
    return [pt[0] + (vx / len) * d, pt[1] + (vy / len) * d];
  };

  const drawTri = (a, b, c, ua, ub, uc) => {
    const denom = (ub[0] - ua[0]) * (uc[1] - ua[1]) - (uc[0] - ua[0]) * (ub[1] - ua[1]);
    if (Math.abs(denom) < 1e-6) return;
    const a11 = ((b[0] - a[0]) * (uc[1] - ua[1]) - (c[0] - a[0]) * (ub[1] - ua[1])) / denom;
    const a21 = ((b[1] - a[1]) * (uc[1] - ua[1]) - (c[1] - a[1]) * (ub[1] - ua[1])) / denom;
    const a12 = ((c[0] - a[0]) * (ub[0] - ua[0]) - (b[0] - a[0]) * (uc[0] - ua[0])) / denom;
    const a22 = ((c[1] - a[1]) * (ub[0] - ua[0]) - (b[1] - a[1]) * (uc[0] - ua[0])) / denom;
    ctx.save();
    const cx = (a[0] + b[0] + c[0]) / 3;
    const cy = (a[1] + b[1] + c[1]) / 3;
    const ea = expand(a, cx, cy);
    const eb = expand(b, cx, cy);
    const ec = expand(c, cx, cy);
    ctx.beginPath();
    ctx.moveTo(ea[0], ea[1]);
    ctx.lineTo(eb[0], eb[1]);
    ctx.lineTo(ec[0], ec[1]);
    ctx.closePath();
    ctx.clip();
    ctx.transform(a11, a21, a12, a22, a[0] - a11 * ua[0] - a12 * ua[1], a[1] - a21 * ua[0] - a22 * ua[1]);
    ctx.drawImage(img, 0, 0, iw, ih);
    ctx.restore();
  };

  // 卡面 UV：左上(0,0) 右上(1,0) 右下(1,1) 左下(0,1)
  const u0 = [0, 0];
  const u1 = [iw, 0];
  const u2 = [iw, ih];
  const u3 = [0, ih];
  drawTri(p0, p1, p2, u0, u1, u2);
  drawTri(p0, p2, p3, u0, u2, u3);
}
