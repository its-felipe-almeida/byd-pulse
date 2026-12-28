/**
 * What moves on the public page: the glow behind it, the texts that appear letter by letter, the button in the bar and
 * the photo. All of it follows how far the page is scrolled, `q`, in screens. The elements are marked with data-lp.
 */

type Rgb = [number, number, number];
const WHITE: Rgb = [255, 255, 255];

/** The page, the glow over it and the letters, in each theme. `page`, `rim` and `core` are --page, --glow-3 and --glow-1 in globals.css. */
type Theme = { page: Rgb; rim: Rgb; core: Rgb; ghost: Rgb; accent: Rgb; ink: Rgb; name: Rgb };
const LIGHT: Theme = { page: WHITE, rim: [210, 218, 255], core: [143, 213, 241], ghost: WHITE, accent: [63, 124, 255], ink: [11, 29, 58], name: [91, 124, 240] };
const DARK: Theme = { page: [10, 20, 38], rim: [24, 41, 90], core: [29, 82, 133], ghost: [92, 135, 186], accent: [143, 230, 244], ink: [243, 247, 255], name: [143, 213, 241] };

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => {
  const x = clamp(v);
  return x * x * (3 - 2 * x);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const mixRgb = (a: Rgb, b: Rgb, k: number): Rgb => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

// ------------------------------------------------------------------ glow

/** The bowl of light: how low it reaches, half its width and how soft its edge is, in screen heights. */
type Bowl = { tip: number; half: number; soft: number };

/** The bowl at each scroll position. From the third screen on it covers everything. */
const BOWLS: [q: number, tip: number, half: number, soft: number][] = [
  [0, 0.3, 0.34, 0.22],
  [0.03, 0.45, 0.38, 0.26],
  [0.08, 0.65, 0.38, 0.22],
  [0.18, 0.8, 0.38, 0.22],
  [0.4, 0.95, 0.38, 0.19],
  [0.66, 1.05, 0.46, 0.16],
  [0.87, 1.05, 0.66, 0.13],
  [1.15, 1.1, 0.9, 0.1],
  [1.43, 1.3, 1.6, 0.1],
  [1.8, 2.4, 3, 0.1],
];
const FLOODED = 1.8;
/** Above the screen, before the page opens. */
const HIDDEN: Bowl = { tip: -0.45, half: 0.3, soft: 0.1 };

function mixBowl(a: Bowl, b: Bowl, k: number): Bowl {
  return { tip: mix(a.tip, b.tip, k), half: mix(a.half, b.half, k), soft: mix(a.soft, b.soft, k) };
}

function bowlAt(q: number): Bowl {
  const next = BOWLS.findIndex((b) => b[0] > q);
  const [b, a] = next === -1 ? [BOWLS[BOWLS.length - 1], BOWLS[BOWLS.length - 1]] : [BOWLS[next], BOWLS[Math.max(0, next - 1)]];
  const k = b[0] === a[0] ? 0 : clamp((q - a[0]) / (b[0] - a[0]));
  return { tip: mix(a[1], b[1], k), half: mix(a[2], b[2], k), soft: mix(a[3], b[3], k) };
}

const EDGE_POINTS = 48;
/** Rounds the bottom of the bowl, which would otherwise end in a point. */
const ROUND = 0.25;
const SHALLOWEST = 0.02;

/** Draws the bowl on a tiny canvas. The browser stretches it over the screen, and that is what makes it so soft. */
function drawBowl(ctx: CanvasRenderingContext2D, image: ImageData, bowl: Bowl, aspect: number, { page, rim, core }: Theme) {
  const { width: w, height: h, data } = image;
  // A bowl that ends above the screen is the shallowest one, moved up.
  const tip = Math.max(bowl.tip, SHALLOWEST);
  const up = tip - bowl.tip;
  const wall = (y: number) => bowl.half * aspect * Math.pow(Math.max(0, 1 - y / tip), 0.72);
  const ys = Array.from({ length: EDGE_POINTS }, (_, i) => mix(-0.3, tip, i / (EDGE_POINTS - 1)));
  const xs = ys.map(wall);
  for (let row = 0; row < h; row++) {
    const y = (row + 0.5) / h + up;
    const inside = y < tip ? wall(y) : -1;
    // Both sides are the same, so only one is worked out.
    for (let col = 0; col < w / 2; col++) {
      const x = (0.5 - (col + 0.5) / w) * aspect;
      let nearest = Infinity;
      for (let i = 1; i < EDGE_POINTS; i++) {
        const dx = xs[i] - xs[i - 1];
        const dy = ys[i] - ys[i - 1];
        const k = clamp(((x - xs[i - 1]) * dx + (y - ys[i - 1]) * dy) / (dx * dx + dy * dy || 1));
        const ex = x - xs[i - 1] - k * dx;
        const ey = y - ys[i - 1] - k * dy;
        nearest = Math.min(nearest, ex * ex + ey * ey);
      }
      const distance = Math.sqrt(nearest) * (x < inside ? -1 : 1) - ROUND;
      const g = 1 - smooth((distance + bowl.soft) / (2 * bowl.soft));
      const [r, gr, b] = g < 0.38 ? mixRgb(page, rim, smooth(g / 0.38)) : mixRgb(rim, core, smooth((g - 0.38) / 0.62));
      for (const at of [row * w + col, row * w + w - 1 - col]) {
        data[at * 4] = r;
        data[at * 4 + 1] = gr;
        data[at * 4 + 2] = b;
        data[at * 4 + 3] = 255;
      }
    }
  }
  ctx.putImageData(image, 0, 0);
}

// ------------------------------------------------------------------ letters

/** `name` is for the letters marked with data-accent. */
type Look = { spread: number; ghost: Rgb; accent: Rgb; final: Rgb; name?: Rgb };
const ON_DARK: Look = { spread: 0.35, ghost: [92, 111, 146], accent: [143, 230, 244], final: WHITE };

/** Shows a text up to `p`, from 0 to 1. Each letter comes out of a blur, turns blue and ends in its own colour. */
function letters(box: Element | null, look: Look) {
  const chars = [...(box?.querySelectorAll<HTMLElement>(".lp-char") ?? [])];
  let last = -1;
  return (p: number) => {
    if (p === last) return;
    last = p;
    chars.forEach((c, i) => {
      const t = clamp((p * (1 + look.spread) - i / chars.length) / look.spread);
      const appear = clamp(t / 0.35);
      const tint = clamp((t - 0.35) / 0.35);
      const settle = clamp((t - 0.7) / 0.3);
      const blur = t < 0.35 ? mix(8, 1.5, appear) : mix(1.5, 0, tint);
      const color = settle ? mixRgb(look.accent, c.dataset.accent === undefined ? look.final : (look.name ?? look.final), settle) : mixRgb(look.ghost, look.accent, tint);
      c.style.opacity = String(appear);
      c.style.color = `rgb(${color.map(Math.round).join(" ")})`;
      c.style.filter = blur && appear ? `blur(${blur.toFixed(2)}px)` : "";
    });
  };
}

// ------------------------------------------------------------------ page

const INTRO_DELAY = 250;
const INTRO = 1050;
const HEADLINE_TIME = 1250;

/** Starts everything and returns how to stop it. `intro` plays the opening; without it the page is already open. */
export function startMotion(root: HTMLElement, { dark, intro, onButton, onOpened }: { dark: boolean; intro: boolean; onButton: (shown: boolean) => void; onOpened: () => void }) {
  const find = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-lp="${name}"]`);
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const theme = dark ? DARK : LIGHT;
  const look = { ghost: theme.ghost, accent: theme.accent, final: theme.ink, name: theme.name };
  const headline = letters(find("headline"), { ...look, spread: 0.35 });
  const statement = letters(find("statement"), { ...look, spread: 0.16 });
  const panelTitle = letters(find("panel-title"), ON_DARK);
  const [statementBox, panel, row, photo] = [find("statement"), find("panel"), find("row"), find("photo")];
  const canvas = find<HTMLCanvasElement>("glow");
  const ctx = canvas?.getContext("2d") ?? null;
  const image = ctx && canvas ? ctx.createImageData(canvas.width, canvas.height) : null;

  let q = 0;
  let button: boolean | null = null;
  const onScroll = () => {
    const height = window.innerHeight;
    q = window.scrollY / height;
    const shown = clamp((q - 0.56) / 2.03);
    const risen = clamp((q - 0.69) / 0.74);
    statement(still ? 1 : shown);
    if (statementBox) statementBox.style.transform = still ? "" : `translateY(${(0.205 * (1 - risen) ** 2 * height).toFixed(1)}px)`;
    if (button !== shown > 0.4) onButton((button = shown > 0.4));

    const top = (panel?.getBoundingClientRect().top ?? 0) / height;
    const read = still ? 1 : clamp((0.8 - top) / 0.65);
    panelTitle(read);
    row?.classList.toggle("on", read > 0.92);
    if (photo) photo.style.transform = still ? "" : `scale(${(1.08 - 0.08 * clamp(1 - top)).toFixed(4)})`;
  };

  const opening = intro && !still;
  let opened = !opening;
  let now = opened ? bowlAt(window.scrollY / window.innerHeight) : HIDDEN;
  let started = 0;
  let before = 0;
  let flooded = false;
  let frame = 0;
  headline(opened ? 1 : 0);
  if (opened) onOpened();

  const draw = (time: number) => {
    frame = requestAnimationFrame(draw);
    started ||= time;
    const age = time - started;
    const target = bowlAt(q);
    if (!opened) {
      now = mixBowl(HIDDEN, target, smooth((age - INTRO_DELAY) / INTRO));
      headline(clamp(age / HEADLINE_TIME));
      if (age >= INTRO_DELAY + INTRO) {
        opened = true;
        onOpened();
      }
    } else {
      // The same inertia on every screen: 12% of the way in each sixtieth of a second.
      now = mixBowl(now, target, still ? 1 : 1 - 0.88 ** ((time - before) / 16.7));
    }
    before = time;
    // One flat colour until the page comes back up.
    if (flooded && q >= FLOODED) return;
    flooded = q >= FLOODED && now.tip > 2.35;
    if (!ctx || !image) return;
    const drift = still ? { tip: 0, half: 0 } : { tip: Math.sin(time * 0.00033 + 1.3) * 0.02, half: Math.sin(time * 0.0005) * 0.015 };
    drawBowl(ctx, image, { tip: now.tip + drift.tip, half: now.half + drift.half, soft: now.soft }, window.innerWidth / window.innerHeight, theme);
  };

  onScroll();
  frame = requestAnimationFrame(draw);
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", onScroll);
  };
}
