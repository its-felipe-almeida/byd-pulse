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
// The last choice is remembered so that two openings in a row differ. The login page has no photo, so it loads none.
// An installed app often resumes without loading again: back after five minutes counts as opening it.
const pick = `(function(p){var k="background",away=0;
function next(){var l=null;try{l=localStorage.getItem(k)}catch(e){}
var c=p.map(function(_,i){return i}).filter(function(i){return String(i)!==l}),i=c[Math.floor(Math.random()*c.length)];
try{localStorage.setItem(k,i)}catch(e){}return p[i]}
function show(u){document.getElementById("scene").style.backgroundImage='url("'+u+'")'}
function plain(){return /^\\/login\\/?$/.test(location.pathname)}
if(!plain())show(next());
document.addEventListener("visibilitychange",function(){
if(document.hidden){away=Date.now();return}
if(away&&!plain()&&Date.now()-away>=300000){var m=new Image();m.onload=function(){show(m.src)};m.src=next()}away=0})})(${JSON.stringify(PHOTOS)})`;

/** The photo behind every page but the login one: a different BYD each time the app is opened. */
export function Scene() {
  return (
    <>
      <div id="scene" className="scene" aria-hidden suppressHydrationWarning />
      <script dangerouslySetInnerHTML={{ __html: pick }} />
    </>
  );
}
