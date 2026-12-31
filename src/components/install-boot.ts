/** What the browser leaves on window about installing the app. */
export interface InstallWindow {
  /** Chrome's offer to install, kept until it is used. */
  bydInstall?: Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
  bydInstalled?: boolean;
}

/** Sent on window when any of it changes. */
export const INSTALL_CHANGED = "byd-install";

/** Runs in <head>: Chrome may offer to install before the page's own code is ready, and it only does so once. */
export const INSTALL_BOOT = `(function(){function say(){dispatchEvent(new Event("${INSTALL_CHANGED}"))}
addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.bydInstall=e;say()});
addEventListener("appinstalled",function(){window.bydInstall=undefined;window.bydInstalled=true;say()})})()`;
