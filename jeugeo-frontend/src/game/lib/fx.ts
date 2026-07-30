// Celebration overlay: confetti on a personal best, a fireworks barrage on a
// world record (or the manual "F" shortcut). Plain canvas particles.
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  rot: number;
  vrot: number;
  size: number;
  color: string;
  life: number;
  decay: number;
  shape: "rect" | "star" | "circle";
}

// The one element outside the shell, and outside anybody's shadow root.
const fx = document.querySelector("#fx") as HTMLCanvasElement;
const fxc = fx.getContext("2d") as CanvasRenderingContext2D;
let fxParticles: Particle[] = [];
let fxRAF: number | null = null;

/**
 * A design token, resolved.
 *
 * Canvas is the one surface in the app that CSS cannot paint: a particle carries
 * a colour string, not a rule a variable could be substituted into. So the
 * tokens are read off the document root at the moment a celebration starts —
 * which is what keeps the confetti part of the theme instead of a palette
 * hard-coded here and drifting from the rest.
 *
 * Every name asked for below is level 2, and has to be: this function is the one
 * place in the app where reaching past it into a level-1 ramp compiles, runs and
 * looks fine, so nothing but the discipline stops it. The fallbacks are hex
 * literals because there is nothing left to fall back *to* — they only ever
 * apply if the stylesheet itself failed to load.
 */
function token(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

export function fxResize(): void {
  fx.width = window.innerWidth;
  fx.height = window.innerHeight;
}

function fxStep(): void {
  fxc.clearRect(0, 0, fx.width, fx.height);
  fxParticles = fxParticles.filter((p) => p.life > 0 && p.y < fx.height + 60);
  for (const p of fxParticles) {
    p.vy += p.g;
    p.vx *= 0.992;
    p.x += p.vx;
    p.y += p.vy;
    p.rot += p.vrot;
    p.life -= p.decay;
    fxc.globalAlpha = Math.max(0, Math.min(1, p.life));
    fxc.fillStyle = p.color;
    if (p.shape === "rect") {
      fxc.save();
      fxc.translate(p.x, p.y);
      fxc.rotate(p.rot);
      fxc.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
      fxc.restore();
    } else if (p.shape === "star") {
      // 5-point star with a soft glow, for the firework finale
      fxc.save();
      fxc.shadowColor = p.color;
      fxc.shadowBlur = p.size * 2.5;
      drawStar(fxc, p.x, p.y, p.size * 1.8, p.rot);
      fxc.restore();
    } else {
      fxc.beginPath();
      fxc.arc(p.x, p.y, p.size, 0, 6.283);
      fxc.fill();
    }
  }
  fxc.globalAlpha = 1;
  if (fxParticles.length) {
    fxRAF = requestAnimationFrame(fxStep);
  } else {
    fxRAF = null;
    fx.style.display = "none";
  }
}

function fxStart(): void {
  fx.style.display = "block";
  if (!fxRAF) fxRAF = requestAnimationFrame(fxStep);
}

function P(o: Partial<Particle>): Particle {
  return Object.assign(
    {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      g: 0.12,
      rot: 0,
      vrot: 0,
      size: 6,
      color: token("--gq-color-spark", "#fff"),
      life: 1,
      decay: 0.01,
      shape: "rect" as const,
    },
    o,
  );
}

// Draw a filled 5-point star centered at (x,y), outer radius r, rotated by rot.
function drawStar(
  c2d: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rot: number,
): void {
  c2d.beginPath();
  for (let i = 0; i < 5; i++) {
    const ao = rot + (i * 2 * Math.PI) / 5 - Math.PI / 2;
    const ai = ao + Math.PI / 5;
    if (i === 0) c2d.moveTo(x + Math.cos(ao) * r, y + Math.sin(ao) * r);
    else c2d.lineTo(x + Math.cos(ao) * r, y + Math.sin(ao) * r);
    c2d.lineTo(x + Math.cos(ai) * r * 0.45, y + Math.sin(ai) * r * 0.45);
  }
  c2d.closePath();
  c2d.fill();
}

export function launchConfetti(): void {
  // The app's own tones, so a change of palette carries into the celebration.
  const colors = [
    token("--gq-color-accent", "#e3a23b"),
    token("--gq-color-accent-hover", "#f3bf63"),
    token("--gq-color-success", "#4fa885"),
    token("--gq-color-danger", "#cc5c44"),
    token("--gq-color-land", "#dcc4a2"),
    token("--gq-color-text", "#f3e9d6"),
  ];
  for (let i = 0; i < 150; i++)
    fxParticles.push(
      P({
        x: Math.random() * fx.width,
        y: -20 - Math.random() * fx.height * 0.4,
        vx: (Math.random() - 0.5) * 4,
        vy: 2 + Math.random() * 3,
        rot: Math.random() * 6.28,
        vrot: (Math.random() - 0.5) * 0.35,
        size: 6 + Math.random() * 7,
        color: colors[i % colors.length]!,
        decay: 0.006,
        shape: "rect",
      }),
    );
  fxStart();
}

function fwBurst(cx: number, cy: number, scale = 1): void {
  const hue = Math.floor(Math.random() * 360),
    n = Math.round(64 * scale), // denser ring
    spread = 2 + Math.random() * 3.8;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283,
      sp = (spread + Math.random() * 1.5) * scale;
    fxParticles.push(
      P({
        x: cx,
        y: cy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        g: 0.045,
        size: (2.4 + Math.random() * 1.6) * scale,
        decay: 0.012,
        shape: "circle",
        color: `hsl(${hue + Math.random() * 40},100%,${60 + Math.random() * 15}%)`,
      }),
    );
  }
  // A handful of twinkling stars flung out further than the sparks.
  const stars = Math.round(10 * scale);
  for (let i = 0; i < stars; i++) {
    const a = Math.random() * 6.283,
      sp = (3 + Math.random() * 4) * scale;
    fxParticles.push(
      P({
        x: cx,
        y: cy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        g: 0.03,
        size: (3 + Math.random() * 3) * scale,
        rot: Math.random() * 6.28,
        vrot: (Math.random() - 0.5) * 0.4,
        decay: 0.009,
        shape: "star",
        color: `hsl(${hue + Math.random() * 50},100%,${70 + Math.random() * 12}%)`,
      }),
    );
  }
}

export function launchFireworks(): void {
  // A big opening burst, then a longer barrage that ends on a star finale.
  fwBurst(fx.width * 0.5, fx.height * 0.3, 1.8);
  fxStart();
  let n = 0;
  const total = 12;
  const t = setInterval(() => {
    const last = ++n >= total;
    // 1–2 simultaneous bursts each tick; bigger ones near the finale.
    const bursts = Math.random() < 0.5 ? 2 : 1;
    for (let b = 0; b < bursts; b++) {
      fwBurst(
        fx.width * (0.12 + Math.random() * 0.76),
        fx.height * (0.14 + Math.random() * 0.42),
        last ? 2.2 : 1 + Math.random() * 0.6,
      );
    }
    fxStart();
    if (last) clearInterval(t);
  }, 360);
}
