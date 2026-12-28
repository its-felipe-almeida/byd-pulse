/** localStorage key with the last height of Home's first texts on a phone, and the width of the window it was for. */
const HERO_KEY = "byd-hero";

/** Runs in <head>: keeps that room from the start, so that the cards below don't move when the car's data arrives. */
export const HERO_BOOT = `try{var h=(localStorage.getItem("${HERO_KEY}")||"").split(":");if(h[0]===String(innerWidth)&&h[1]>0&&h[1]<900)document.documentElement.style.setProperty("--hero-h",+h[1]+"px")}catch(e){}`;

export function saveHeroHeight(height: number): void {
  try {
    localStorage.setItem(HERO_KEY, `${innerWidth}:${Math.round(height)}`);
  } catch {}
}
