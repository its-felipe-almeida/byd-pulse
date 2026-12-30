import { io } from "next/cache";
import { cookies, headers } from "next/headers";
import { preload } from "react-dom";
import dolphin from "@/assets/backgrounds/dolphin.webp";
import sealFront from "@/assets/backgrounds/seal-front.webp";
import sealRear from "@/assets/backgrounds/seal-rear.webp";
import sealSide from "@/assets/backgrounds/seal-side.webp";
import sealStudio from "@/assets/backgrounds/seal-studio.webp";
import sealSunset from "@/assets/backgrounds/seal-sunset.webp";
import sealTailLight from "@/assets/backgrounds/seal-tail-light.webp";
import sealUCountry from "@/assets/backgrounds/seal-u-country.webp";
import sealURoad from "@/assets/backgrounds/seal-u-road.webp";
import steeringWheel from "@/assets/backgrounds/steering-wheel.webp";
import { PAGE_PHOTO, PHOTO_COOKIE, photoBoot, pickPhoto } from "./scene-photo";

/** Darkened copies, so white text reads on all of them. Sources in src/assets/backgrounds/CREDITS.md. */
const PHOTOS = [dolphin, sealFront, sealRear, sealSide, sealStudio, sealSunset, sealTailLight, sealUCountry, sealURoad, steeringWheel].map((p) => p.src);

/** The glow behind every page, and the photo for the range card on Home: a different BYD each time the app is opened. */
export async function Scene() {
  const [saved, sent] = [await cookies(), await headers()];
  await io(); // the photo can be a random one: chosen for each opening, never ahead of time
  const photo = pickPhoto(saved.get(PHOTO_COOKIE)?.value, PHOTOS.length);
  // The card is the largest thing on Home: its photo is asked for with the page, not after the styles.
  if (sent.has(PAGE_PHOTO)) preload(PHOTOS[photo], { as: "image", fetchPriority: "high" });
  return (
    <>
      <div className="scene" aria-hidden />
      <script dangerouslySetInnerHTML={{ __html: photoBoot(PHOTOS, photo) }} />
    </>
  );
}
