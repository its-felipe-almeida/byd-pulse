import dolphin from "@/assets/backgrounds/dolphin.jpg";
import sealFront from "@/assets/backgrounds/seal-front.jpg";
import sealRear from "@/assets/backgrounds/seal-rear.jpg";
import sealSide from "@/assets/backgrounds/seal-side.jpg";
import sealStudio from "@/assets/backgrounds/seal-studio.jpg";
import sealSunset from "@/assets/backgrounds/seal-sunset.jpg";
import sealTailLight from "@/assets/backgrounds/seal-tail-light.jpg";
import sealUCountry from "@/assets/backgrounds/seal-u-country.jpg";
import sealURoad from "@/assets/backgrounds/seal-u-road.jpg";
import steeringWheel from "@/assets/backgrounds/steering-wheel.jpg";

/** Darkened copies, so white text reads on all of them. Sources in src/assets/backgrounds/CREDITS.md. */
const PHOTOS = [dolphin, sealFront, sealRear, sealSide, sealStudio, sealSunset, sealTailLight, sealUCountry, sealURoad, steeringWheel].map((p) => p.src);

// Runs while the page is parsed, so only the chosen photo downloads and it never swaps on screen.
// The last choice is remembered so that two loads in a row differ.
const pick = `(function(p){var k="background",l=null;try{l=localStorage.getItem(k)}catch(e){}
var c=p.map(function(_,i){return i}).filter(function(i){return String(i)!==l}),i=c[Math.floor(Math.random()*c.length)];
try{localStorage.setItem(k,i)}catch(e){}
document.getElementById("scene").style.backgroundImage='url("'+p[i]+'")'})(${JSON.stringify(PHOTOS)})`;

/** The photo behind every page: a different BYD on each page load. */
export function Scene() {
  return (
    <>
      <div id="scene" className="scene" aria-hidden suppressHydrationWarning />
      <script dangerouslySetInnerHTML={{ __html: pick }} />
    </>
  );
}
