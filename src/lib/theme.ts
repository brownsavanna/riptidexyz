import { SITE } from "@/config/site";

export const THEME_KEY = `${SITE.slug}:theme`;

/** Runs before the first paint so a saved dark theme never flashes light. */
export const THEME_SCRIPT = `(function(){var t;try{t=localStorage.getItem("${THEME_KEY}")}catch(e){}if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t})()`;
