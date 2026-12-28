/** localStorage key of the theme chosen in Settings. Nothing there means the system's. */
const THEME_KEY = "byd-theme";

/** The page behind everything, --page in globals.css: the browser paints its own bars with it. */
export const PAGE_COLOR = { light: "#ffffff", dark: "#0a1426" };

export type ThemeChoice = "system" | "light" | "dark";

/**
 * Runs in <head>, before anything is painted, so that a page never appears in the other theme first. It leaves on <html>
 * the choice (data-theme-choice) and the theme it gives (data-theme), and follows the system and the other tabs.
 */
export const THEME_BOOT = `(function(){var d=document.documentElement,m=matchMedia("(prefers-color-scheme: dark)"),c=null,b=document.createElement("meta");
b.name="theme-color";document.head.appendChild(b);
function show(){var t=c==="dark"||(c!=="light"&&m.matches)?"dark":"light";d.dataset.themeChoice=c==="dark"||c==="light"?c:"system";d.dataset.theme=t;b.content=${JSON.stringify(PAGE_COLOR)}[t]}
function read(){try{c=localStorage.getItem("${THEME_KEY}")}catch(e){}show()}
window.bydTheme=function(n){c=n;try{if(n==="system")localStorage.removeItem("${THEME_KEY}");else localStorage.setItem("${THEME_KEY}",n)}catch(e){}show()};
read();m.addEventListener("change",show);addEventListener("storage",read)})()`;
