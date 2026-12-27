import { SITE } from "@/config/site";

export const THEME_KEY = `${SITE.slug}:theme`;

/** Light unless dark was chosen here before. Runs before the first paint, so a saved dark theme never flashes light. */
export const THEME_SCRIPT = `(function(){var t;try{t=localStorage.getItem("${THEME_KEY}")}catch(e){}document.documentElement.dataset.theme=t==="dark"?"dark":"light"})()`;
