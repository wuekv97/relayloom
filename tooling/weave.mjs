// Rebuild the static ribbon layer on Chromium canvas with a fixed seed.

import { writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const b = await chromium.launch();
const page = await b.newPage();
const output = await page.evaluate(() => {
  const canvas = document.createElement("canvas"),
    W = 1100,
    H = 232,
    D = 2;
  canvas.width = W * D;
  canvas.height = H * D;
  const c = canvas.getContext("2d");
  c.scale(D, D);
  let seed = 444444;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const { sin, cos, exp, pow, min, max } = Math;
  const glow = (x, y, r, s, col, opacity = 1) => {
    c.save();
    c.translate(x, y);
    c.scale(r, s);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, col);
    g.addColorStop(1, col + "00");
    c.fillStyle = g;
    c.globalAlpha = opacity;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  };
  c.fillStyle = "#101017";
  c.fillRect(0, 0, W, H);
  c.globalCompositeOperation = "lighter";
  glow(625, 163, 425, 253, "#342260", 0.66);
  glow(830, 17, 260, 161, "#4822c8", 0.25);
  glow(1017, 240, 235, 216, "#18176d", 0.5);
  function draw(layer, s, t) {
    // weighted offsets along the section of a twisted ribbon
    const x = -70 + 1260 * t,
      a = s - 0.5;
    let y, z;
    if (layer === 1) {
      y =
        167 -
        106 * sin((x - 464) / 104) * (0.28 + 0.7 * exp(-((x - 820) ** 2) / 110000)) +
        (x - 680) * -0.24;
      const twist = (x - 950) / 120;
      y += a * 146 * sin(twist) + 12 * pow(2 * a, 2) * cos(twist);
      z = 130 * cos((x - 650) / 125) + a * 130 * cos(twist);
    } else if (layer === 2) {
      y = 137 - 84 * sin((x - 640) / 114) - (x - 645) * 0.05;
      const twist = (x - 703) / 102;
      y += a * 102 * sin(twist) + 20 * pow(a * 2, 2) * cos(twist);
      z = 120 * cos((x - 515) / 130) + a * 100 * cos(twist);
    } else {
      y = 137 + 69 * sin((x - 700) / 120) - (x - 780) * 0.18;
      const twist = (x - 500) / 176;
      y += a * 94 * sin(twist) + 20 * pow(2 * a, 2) * cos(twist);
      z = -200 * cos((x - 935) / 131) + a * 100 * cos(twist);
    }
    return [x, y, z];
  }
  const bands = [
    { n: 48, lr: 3, hue: [44, 45, 139] },
    { n: 46, lr: 2, hue: [127, 74, 249] },
    { n: 58, lr: 1, hue: [143, 107, 254] },
  ];
  const rgb = (colors, factor) =>
    "rgb(" + colors.map((ch) => min(255, max(0, Math.round(ch * factor)))).join(",") + ")";
  for (const { n, lr, hue } of bands) {
    const paths = Array.from({ length: n + 1 }, (_, i) => {
      const s = i / n,
        p = new Path2D();
      const offset = rng();
      for (let j = 0; j <= 230; j++) {
        const [x, y] = draw(lr, s, j / 230);
        const b = y + 0.2 * sin(x / 40 + offset);
        j ? p.lineTo(x, b) : p.moveTo(x, b);
      }
      return p;
    });
    c.save();
    c.globalCompositeOperation = "source-over";
    const shade = new Path2D(paths[0]);
    for (let j = 230; j >= 0; j--) {
      const [x, y] = draw(lr, 1, j / 230);
      shade.lineTo(x, y);
    }
    shade.closePath();
    c.fillStyle = "#120d30";
    c.globalAlpha = lr === 1 ? 0.96 : 0.81;
    c.fill(shade);
    c.restore();
    for (let i = 0; i < paths.length; i++) {
      const path = paths[i],
        s = i / n;
      const g = c.createLinearGradient(0, 0, W, 0);
      const noise = 0.38 + 0.66 * rng();
      for (let j = 0; j <= 60; j++) {
        const t = j / 60,
          x = W * t;
        const spec = (l, b) => exp(-((x - l) ** 2) / (b * b));
        const h =
          lr === 1
            ? spec(680 + s * 100, 64) + 0.7 * spec(951 - s * 88, 36)
            : lr === 2
              ? spec(830 - s * 150, 48) + 0.8 * spec(1020 + s * 120, 70)
              : spec(584 - s * 80, 50) * 0.43;
        const mod =
          lr === 1
            ? 0.7 * spec(918, 220) + 0.4 * spec(628, 125)
            : lr === 2
              ? 0.8 * spec(730, 137) + 0.35 * spec(1070, 98)
              : 0.5 * spec(580, 250);
        const q =
          (0.26 + 0.32 * sin(s * 4.9 - 1.35) + 0.36 * (s < 0.04 || s > 0.96 ? 1 : 0.2) + 0.4 * h) *
          noise;
        const colors = hue.map((ch, k) => ch * (mod * q + 0.16) + [180, 220, 180][k] * h * q * 0.63);
        g.addColorStop(t, rgb(colors, lr === 3 ? 0.6 : 1));
      }
      c.strokeStyle = g;
      c.globalAlpha = 0.95;
      c.lineWidth = 0.85 + (i % 6 === 0 ? 0.37 : 0);
      c.stroke(path);
      c.globalAlpha = 0.13;
      c.lineWidth = 3.5;
      c.stroke(path);
      c.globalAlpha = 0.025;
      c.lineWidth = 8;
      c.stroke(path);
      if (i % 7 === 0) {
        c.globalAlpha = 0.7;
        c.setLineDash([rng() * 47 + 7, rng() * 239 + 132]);
        c.lineDashOffset = rng() * 90;
        c.lineWidth = 0.9;
        c.stroke(path);
        c.setLineDash([]);
      }
    }
  }
  c.globalAlpha = 1;
  for (let i = 0; i < 47; i++) {
    const lr = 1 + (i % 3),
      s = i % 2 ? rng() * 0.16 - 0.17 : 1 + rng() * 0.14,
      alpha = rng() ** 2 * 0.56;
    const p = new Path2D();
    for (let j = 0; j <= 300; j++) {
      const [x, y] = draw(lr, s, j / 300),
        offset = s < 0 ? -1 : 1;
      if (j) p.lineTo(x, y + offset * 7);
      else p.moveTo(x, y + offset * 7);
    }
    c.strokeStyle = ["#a183fc", "#875dfd", "#7479f5"][lr - 1];
    c.globalAlpha = alpha;
    c.lineWidth = rng() * 0.8 + 0.17;
    c.setLineDash([rng() * 12 + 20, rng() * 90 + 99]);
    c.lineDashOffset = rng() * 90;
    c.stroke(p);
    c.globalAlpha = alpha * 0.3;
    c.setLineDash([]);
    c.stroke(p);
  }
  c.globalAlpha = 1;
  for (let i = 0; i < 450; i++) {
    const x = 210 + rng() * 950,
      y = H * rng(),
      size = rng() ** 8;
    glow(x, y, 0.4 + 0.85 * size, 0.4 + 0.85 * size, "#dbceff", 0.19 + 0.57 * size);
    if (size > 0.94) glow(x, y, 6, 6, "#744dff", 0.42);
  }
  c.globalCompositeOperation = "source-over";
  const mask = c.createLinearGradient(0, 0, W, 0);
  mask.addColorStop(0, "#17171f");
  mask.addColorStop(0.21, "#16161e");
  mask.addColorStop(0.35, "#16161ed4");
  mask.addColorStop(0.56, "#10101700");
  c.fillStyle = mask;
  c.fillRect(0, 0, W, H);
  const data = c.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < data.data.length; i += 4) {
    const noise = (rng() + rng() - 1) * 4.3;
    for (let j = 0; j < 3; j++) data.data[i + j] += noise;
  }
  c.putImageData(data, 0, 0);
  return canvas.toDataURL("image/webp", 0.93);
});
writeFileSync(process.argv[2] ?? "public/weave.webp", Buffer.from(output.split(",")[1], "base64"));
await b.close();
