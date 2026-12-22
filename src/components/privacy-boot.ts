/** localStorage key of the privacy mode (eye button on Agora). */
export const PRIVATE_KEY = "byd-private";

/** Runs in <head>, before anything is painted: a reload never shows the data first. */
export const PRIVATE_BOOT = `try{if(localStorage.getItem("${PRIVATE_KEY}")==="1")document.documentElement.dataset.private="1"}catch(e){}`;
