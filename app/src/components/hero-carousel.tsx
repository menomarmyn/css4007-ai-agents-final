"use client";
/**
 * Curved, endlessly drifting carousel of vacancy cards for the landing hero.
 * Geometry (in "units", 1440 across on desktop, 640 on phones) follows the inside of a cylinder:
 * centre cards are upright, edge cards grow taller with their outer edge taller than the inner one.
 * Drags 1:1 with pointer / touch, coasts with momentum, then the slow auto-scroll resumes.
 * Positions are written straight to the DOM every frame (no React re-render per frame).
 */
import { useEffect, useRef } from "react";

export type HeroCard = { role: string; place: string; source: string; match: number; bg: string; ink: string };

const PITCH = 196, SPEED = 50, N_LOOP = 10;

function quadPath(w: number, hL: number, hR: number, r: number): string {
  const H = Math.max(hL, hR);
  const tl = (H - hL) / 2, bl = (H + hL) / 2, tr = (H - hR) / 2, br = (H + hR) / 2;
  const k = (y2: number, y1: number) => (y2 - y1) / w; // slope of the top / bottom edge
  const st = k(tr, tl), sb = k(br, bl);
  return [
    `M ${r} ${tl + st * r}`,
    `L ${w - r} ${tr - st * r}`,
    `Q ${w} ${tr} ${w} ${tr + r}`,
    `L ${w} ${br - r}`,
    `Q ${w} ${br} ${w - r} ${br - sb * r}`,
    `L ${r} ${bl + sb * r}`,
    `Q 0 ${bl} 0 ${bl - r}`,
    `L 0 ${tl + r}`,
    `Q 0 ${tl} ${r} ${tl + st * r}`,
    "Z",
  ].join(" ");
}

export function HeroCarousel({ cards }: { cards: HeroCard[] }) {
  const band = useRef<HTMLDivElement>(null);
  const els = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const el = band.current;
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let offset = 0, vel = 0, dragging = false, lastX = 0, lastT = 0, prev = performance.now(), raf = 0;

    const layout = () => {
      const W = el.clientWidth, Hpx = el.clientHeight;
      const phone = W < 820;
      const span = phone ? 640 : 1440;
      const u = Math.min(W / span, Hpx / (phone ? 400 : 420));
      const cx = W / 2 / u, half = cx - 14;
      const ring = PITCH * N_LOOP;
      els.current.forEach((card, i) => {
        if (!card) return;
        let t = (((i * PITCH - offset) % ring) + ring) % ring;
        if (t > ring / 2) t -= ring;
        const x = cx + t * (1 + 0.083 * (t / half) ** 2);
        const d = Math.min(Math.abs(x - cx) / half, 1.4);
        const w = 170 + 48 * d * d;
        const qL = Math.min(Math.abs(x - w / 2 - cx) / half, 1.4), qR = Math.min(Math.abs(x + w / 2 - cx) / half, 1.4);
        const hL = 280 + 92 * qL ** 2.6, hR = 280 + 92 * qR ** 2.6;
        const H = Math.max(hL, hR);
        const cy = Hpx / 2 / u - 12 * d * d;
        card.style.width = `${w * u}px`;
        card.style.height = `${H * u}px`;
        card.style.transform = `translate(${(x - w / 2) * u}px, ${(cy - H / 2) * u}px)`;
        card.style.clipPath = `path("${quadPath(w * u, hL * u, hR * u, 15 * u)}")`;
        card.style.visibility = Math.abs(x - cx) > cx + w ? "hidden" : "visible";
      });
      return u;
    };

    let u = layout();
    const frame = (now: number) => {
      const dt = Math.min((now - prev) / 1000, 0.05);
      prev = now;
      if (!dragging) {
        offset += (SPEED + vel) * dt;
        vel *= Math.pow(0.05, dt); // momentum decays ~95% per second
      }
      u = layout();
      raf = requestAnimationFrame(frame);
    };
    if (!reduced) raf = requestAnimationFrame(frame);

    const down = (e: PointerEvent) => {
      dragging = true; lastX = e.clientX; lastT = performance.now(); vel = 0;
      el.setPointerCapture(e.pointerId); el.style.cursor = "grabbing";
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const now = performance.now(), dx = (e.clientX - lastX) / u;
      offset -= dx;
      vel = -dx / Math.max((now - lastT) / 1000, 0.008) - SPEED;
      lastX = e.clientX; lastT = now;
      if (reduced) layout();
    };
    const up = () => { dragging = false; el.style.cursor = "grab"; };
    const resize = () => { u = layout(); };

    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <div ref={band} className="hl-band" style={{ cursor: "grab", touchAction: "pan-y" }} aria-label="Примеры вакансий, которые подбирает Hiredly" role="img">
      {cards.map((c, i) => (
        <div key={i} ref={(n) => { els.current[i] = n; }} className="hl-card" style={{ background: c.bg, color: c.ink }} aria-hidden="true">
          <div className="hl-card-in">
            <span className="hl-src">{c.source}</span>
            <div className="hl-match"><b>{c.match}</b><span>% матч</span></div>
            <div><div className="hl-role">{c.role}</div><div className="hl-place">{c.place}</div></div>
          </div>
        </div>
      ))}
    </div>
  );
}
