/* ==========================================================================
   LANDING ATMOSPHERE — fine silver stars (index.html only)
   A few tiny DOM points; the twinkle is CSS opacity (see landing.css).
   ========================================================================== */
(() => {
  const root = document.querySelector(".atmosphere");
  const hero = document.querySelector("#hero-section");
  if (!root || !hero) return;

  // small seeded PRNG, so the sky looks the same on every visit
  const random = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  /* ------------------------------------------------------------- stars -- */

  const STAR_COLORS = ["#f3f1f7", "#f3f1f7", "#cfd0da", "#cfd0da", "#b9aed0"];

  // Preferred spots for the rayed stars; any covered by content are skipped.
  const ACCENT_SPOTS = [
    [0.335, 0.2], [0.965, 0.6], [0.3, 0.8], [0.7, 0.085], [0.465, 0.91],
    [0.95, 0.19], [0.9, 0.06], [0.12, 0.13], [0.06, 0.42], [0.8, 0.5],
  ];
  const MAX_ACCENTS = 4;

  function buildStars(width, height) {
    root.querySelector(".stars")?.remove();
    const rand = random(2026);
    const origin = hero.getBoundingClientRect();
    const boxes = (selector) =>
      [...hero.querySelectorAll(selector)]
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width && r.height)
        .map((r) => [r.left - origin.left, r.top - origin.top, r.right - origin.left, r.bottom - origin.top]);
    const isFree = (x, y, rects, pad) =>
      rects.every(([l, t, r, b]) => x < l - pad || x > r + pad || y < t - pad || y > b + pad);

    const text = boxes(".brand, .hero-name span, .hero-role, .hero-tagline, .side-nav ul, .explore");
    const collage = boxes(".piece, .sphere");
    const placed = [];
    const stars = document.createElement("div");
    stars.className = "stars";

    const add = (x, y, size, alpha, className = "") => {
      const star = document.createElement("span");
      star.className = `star ${className}`;
      // whole-pixel positions and half-pixel sizes keep the points round
      star.style.cssText =
        `left:${Math.round(x)}px;top:${Math.round(y)}px;` +
        `--size:${Math.round(size * 2) / 2}px;--alpha:${alpha.toFixed(2)};` +
        `--color:${STAR_COLORS[Math.floor(rand() * STAR_COLORS.length)]};` +
        `--period:${(7 + rand() * 9).toFixed(1)}s;--offset:${(-rand() * 16).toFixed(1)}s`;
      stars.append(star);
      placed.push([x, y]);
    };

    let accents = 0;
    for (const [u, v] of ACCENT_SPOTS) {
      if (accents === MAX_ACCENTS) break;
      const x = u * width;
      const y = v * height;
      if (!isFree(x, y, text, 16) || !isFree(x, y, collage, 6)) continue;
      add(x, y, 1.5, 0.6 + rand() * 0.2, `star--accent ${accents % 2 ? "" : "star--twinkle"}`);
      accents++;
    }

    const count = Math.round(Math.min(64, Math.max(26, (width * height) / 20000)));
    for (let i = 0, tries = 0; i < count && tries < count * 12; tries++) {
      const x = rand() * width;
      const y = rand() * height * 0.95;
      if (!isFree(x, y, text, 40)) continue;
      if (placed.some(([px, py]) => Math.hypot(px - x, py - y) < 34)) continue;
      const brightness = rand() ** 2; // mostly faint, a few brighter
      add(x, y, 1 + brightness, 0.22 + brightness * 0.5, rand() < 0.28 ? "star--twinkle" : "");
      i++;
    }
    root.append(stars);
  }

  /* ------------------------------------------------------------- setup -- */

  let builtWidth = 0;
  let builtHeight = 0;

  function build() {
    const width = hero.clientWidth;
    const height = hero.clientHeight;
    // ignore the small height changes of mobile browser toolbars
    if (width === builtWidth && Math.abs(height - builtHeight) < 120) return;
    builtWidth = width;
    builtHeight = height;

    buildStars(width, height);
  }

  function init() {
    build();
    root.classList.add("is-ready");
    let timer;
    addEventListener("resize", () => {
      clearTimeout(timer);
      timer = setTimeout(build, 200);
    });
  }

  // wait for fonts and images: star placement measures the real layout
  if (document.readyState === "complete") init();
  else addEventListener("load", init, { once: true });
})();
