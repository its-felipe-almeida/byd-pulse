/** Cookie with the place, in the list of photos, of the one for the next opening. It says nothing about the person. */
export const PHOTO_COOKIE = "byd_photo";
/** Set by proxy.ts when the browser opens Home itself, the one page that starts with the photo. */
export const PAGE_PHOTO = "x-byd-page-photo";

/** The photo for this opening: the one left in the cookie or, without a valid one, any. */
export function pickPhoto(saved: string | undefined, count: number): number {
  const i = /^\d{1,3}$/.test(saved ?? "") ? Number(saved) : count;
  return i < count ? i : Math.floor(Math.random() * count);
}

/**
 * Runs while the page is parsed, so the photo never swaps on screen. It only names the photo: a page without a card
 * that shows it (.photo in globals.css) downloads none. The next one is chosen here and never repeats this one.
 * An installed app often resumes without loading again: back after five minutes counts as opening it.
 */
export const photoBoot = (photos: string[], first: number) => `(function(p,i){var away=0;
function show(){document.documentElement.style.setProperty("--photo",'url("'+p[i]+'")');
i=(i+1+Math.floor(Math.random()*(p.length-1)))%p.length;
document.cookie="${PHOTO_COOKIE}="+i+"; path=/; max-age=31536000; samesite=lax"+(location.protocol==="https:"?"; secure":"")}
show();
document.addEventListener("visibilitychange",function(){
if(document.hidden){away=Date.now();return}
if(away&&Date.now()-away>=300000)show();away=0})})(${JSON.stringify(photos)},${first})`;
