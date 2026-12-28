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

// Runs while the page is parsed, so the photo never swaps on screen. It only names the photo: the browser downloads it
// where a card shows it (.photo in globals.css), so pages without one load none.
// The last choice is remembered so that two openings in a row differ.
// An installed app often resumes without loading again: back after five minutes counts as opening it.
const pick = `(function(p){var k="background",away=0;
function next(){var l=null;try{l=localStorage.getItem(k)}catch(e){}
var c=p.map(function(_,i){return i}).filter(function(i){return String(i)!==l}),i=c[Math.floor(Math.random()*c.length)];
try{localStorage.setItem(k,i)}catch(e){}document.documentElement.style.setProperty("--photo",'url("'+p[i]+'")')}
next();
document.addEventListener("visibilitychange",function(){
if(document.hidden){away=Date.now();return}
if(away&&Date.now()-away>=300000)next();away=0})})(${JSON.stringify(PHOTOS)})`;

/** The glow behind every page, and the photo for the range card on Home: a different BYD each time the app is opened. */
export function Scene() {
  return (
    <>
      <div className="scene" aria-hidden />
      <script dangerouslySetInnerHTML={{ __html: pick }} />
    </>
  );
}
