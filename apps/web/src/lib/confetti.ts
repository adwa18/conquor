"use client";

/**
 * Lightweight, zero-dependency HTML5 Canvas Confetti explosion engine.
 * Perfect for celebration on victory, Dobe, and streak bonuses.
 */

export function fireConfetti(durationMs = 3000) {
  if (typeof window === "undefined") return;

  let canvas = document.getElementById("conquor-confetti-canvas") as HTMLCanvasElement;
  if (!canvas) {
    canvas = document.createElement("canvas");
    canvas.id = "conquor-confetti-canvas";
    canvas.style.position = "fixed";
    canvas.style.top = "0";
    canvas.style.left = "0";
    canvas.style.width = "100vw";
    canvas.style.height = "100vh";
    canvas.style.pointerEvents = "none";
    canvas.style.zIndex = "9999";
    document.body.appendChild(canvas);
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const width = (canvas.width = window.innerWidth);
  const height = (canvas.height = window.innerHeight);

  const colors = [
    "#ffd700", // Gold
    "#ff4500", // Orange Red
    "#10b981", // Emerald
    "#3b82f6", // Blue
    "#ec4899", // Pink
    "#a855f7", // Purple
    "#ffffff", // White
  ];

  interface Particle {
    x: number;
    y: number;
    w: number;
    h: number;
    vx: number;
    vy: number;
    rotation: number;
    rotationSpeed: number;
    color: string;
    opacity: number;
  }

  const particles: Particle[] = [];
  const particleCount = 120;

  for (let i = 0; i < particleCount; i++) {
    particles.push({
      x: width / 2 + (Math.random() - 0.5) * 200,
      y: height * 0.4 + (Math.random() - 0.5) * 100,
      w: Math.random() * 8 + 6,
      h: Math.random() * 6 + 4,
      vx: (Math.random() - 0.5) * 12,
      vy: Math.random() * -10 - 5,
      rotation: Math.random() * 360,
      rotationSpeed: (Math.random() - 0.5) * 10,
      color: colors[Math.floor(Math.random() * colors.length)]!,
      opacity: 1,
    });
  }

  const startTime = Date.now();
  let animId: number;

  function render() {
    const elapsed = Date.now() - startTime;
    if (elapsed > durationMs) {
      if (ctx) ctx.clearRect(0, 0, width, height);
      return;
    }

    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);

    particles.forEach((p) => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.35; // gravity
      p.rotation += p.rotationSpeed;
      p.vx *= 0.98; // air resistance

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate((p.rotation * Math.PI) / 180);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = Math.max(0, 1 - elapsed / durationMs);
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    });

    animId = requestAnimationFrame(render);
  }

  render();
}
