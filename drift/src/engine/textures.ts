import * as THREE from "three";

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

function noise(g: CanvasRenderingContext2D, w: number, h: number, base: [number, number, number], amp: number, count: number, size = 2): void {
  g.fillStyle = `rgb(${base.join(",")})`;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < count; i++) {
    const v = (Math.random() - 0.5) * amp;
    g.fillStyle = `rgba(${base.map((b) => Math.max(0, Math.min(255, b + v))).join(",")},0.9)`;
    const s = Math.random() * size + 0.5;
    g.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
}

function tex(c: HTMLCanvasElement, repeat = 1, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function asphaltTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(512, 512);
  noise(g, 512, 512, [58, 58, 60], 40, 60000, 2);
  // трещины и заплатки
  g.strokeStyle = "rgba(20,20,20,0.5)";
  for (let i = 0; i < 12; i++) {
    g.lineWidth = Math.random() * 2;
    g.beginPath();
    let x = Math.random() * 512;
    let y = Math.random() * 512;
    g.moveTo(x, y);
    for (let k = 0; k < 8; k++) {
      x += (Math.random() - 0.5) * 60;
      y += (Math.random() - 0.5) * 60;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  for (let i = 0; i < 6; i++) {
    g.fillStyle = `rgba(${30 + Math.random() * 20},${30 + Math.random() * 20},${32},0.5)`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 40 + Math.random() * 80, 30 + Math.random() * 60);
  }
  return tex(c);
}

export function roadTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 512);
  noise(g, 256, 512, [52, 52, 55], 36, 30000, 2);
  g.fillStyle = "rgba(230,230,220,0.85)";
  for (let y = 0; y < 512; y += 128) g.fillRect(124, y, 8, 64);
  g.fillStyle = "rgba(230,230,220,0.7)";
  g.fillRect(6, 0, 5, 512);
  g.fillRect(245, 0, 5, 512);
  return tex(c);
}

export function parkingTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(512, 512);
  noise(g, 512, 512, [62, 62, 64], 40, 50000, 2);
  g.fillStyle = "rgba(235,235,225,0.7)";
  for (let x = 0; x < 512; x += 64) g.fillRect(x, 0, 4, 180);
  for (let x = 0; x < 512; x += 64) g.fillRect(x, 332, 4, 180);
  return tex(c);
}

export function concreteTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(512, 512);
  noise(g, 512, 512, [128, 126, 120], 30, 50000, 3);
  g.strokeStyle = "rgba(60,60,60,0.5)";
  g.lineWidth = 2;
  for (let i = 0; i <= 512; i += 128) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke();
  }
  return tex(c);
}

export function grassTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(512, 512);
  noise(g, 512, 512, [70, 86, 48], 50, 80000, 3);
  return tex(c);
}

export function dirtTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(512, 512);
  noise(g, 512, 512, [92, 82, 66], 46, 80000, 3);
  return tex(c);
}

export function facadeTexture(kind: string): { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const [c, g] = canvas(256, 256);
  const [e, ge] = canvas(256, 256);
  const base: [number, number, number] = kind === "house" ? [150, 132, 112] : kind === "garages" ? [110, 112, 108] : kind === "retail" ? [190, 192, 196] : [124, 128, 132];
  noise(g, 256, 256, base, 26, 12000, 3);
  ge.fillStyle = "#000";
  ge.fillRect(0, 0, 256, 256);
  if (kind === "garages") {
    for (let x = 8; x < 256; x += 64) {
      g.fillStyle = `rgb(${70 + Math.random() * 40},${60 + Math.random() * 30},${50})`;
      g.fillRect(x, 70, 48, 180);
      g.strokeStyle = "rgba(0,0,0,0.4)";
      for (let y = 80; y < 250; y += 12) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + 48, y); g.stroke(); }
    }
  } else {
    for (let y = 16; y < 256; y += 64) {
      for (let x = 12; x < 256; x += 48) {
        g.fillStyle = "rgba(30,38,48,0.95)";
        g.fillRect(x, y, 26, 34);
        if (Math.random() < 0.35) {
          ge.fillStyle = Math.random() < 0.5 ? "#ffcf7a" : "#bfe0ff";
          ge.fillRect(x, y, 26, 34);
        }
      }
    }
  }
  return { map: tex(c), emissive: tex(e) };
}

export function stripeTexture(a: string, b: string): THREE.CanvasTexture {
  const [c, g] = canvas(64, 64);
  g.fillStyle = a;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = b;
  for (let i = -64; i < 64; i += 16) {
    g.beginPath();
    g.moveTo(i, 64); g.lineTo(i + 8, 64); g.lineTo(i + 72, 0); g.lineTo(i + 64, 0);
    g.fill();
  }
  return tex(c);
}

export function labelTexture(text: string, color = "#ffffff", bg = "rgba(0,0,0,0.55)"): THREE.CanvasTexture {
  const [c, g] = canvas(512, 128);
  g.fillStyle = bg;
  g.beginPath();
  g.roundRect(4, 4, 504, 120, 20);
  g.fill();
  g.font = "bold 52px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = color;
  g.fillText(text, 256, 66, 480);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
