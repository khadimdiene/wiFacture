// Partagé avec la mise en page racine (composant serveur) : pas de « use client » ici.
export const THEME_KEY = "wf-theme";

/** Script exécuté avant l'affichage : évite le flash blanc quand le mode sombre est choisi. */
export const THEME_BOOT_SCRIPT = `try{if(localStorage.getItem("${THEME_KEY}")==="dark"&&!/^\\/(login|register|reset-password|boutique|legal|solutions)?(\\/|$)/.test(location.pathname)){var h=document.documentElement;h.classList.add("dark");h.style.colorScheme="dark"}}catch(e){}`;
