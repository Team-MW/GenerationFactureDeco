"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

type Theme = "dark" | "light";
const read = (): Theme | "" => {
  const value = document.documentElement.dataset.theme;
  return value === "dark" || value === "light" ? value : "";
};

/**
 * Bouton « Mode sombre / Mode clair ». Le choix vaut pour tout le logiciel et reste retenu sur cet appareil
 * (voir app/theme.css). `native` : l'aspect d'origine de l'écran où se trouve le bouton (l'accueil est sombre,
 * les pages de travail sont claires) : sans choix enregistré, c'est lui qui est affiché.
 */
export default function ThemeToggle({ native, label = false, className = "" }: { native: Theme; label?: boolean; className?: string }) {
  const [theme, setTheme] = useState<Theme | "">("");
  useEffect(() => {
    const sync = () => setTheme(read());
    sync();
    // Plusieurs boutons peuvent être à l'écran (menu, haut de page) : ils restent d'accord.
    window.addEventListener("theme-change", sync);
    return () => window.removeEventListener("theme-change", sync);
  }, []);

  const shown: Theme = theme || native;
  const next: Theme = shown === "dark" ? "light" : "dark";
  const text = next === "dark" ? "Mode sombre" : "Mode clair";
  const toggle = () => {
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("theme", next);
    } catch {
      // Stockage indisponible : le choix vaut jusqu'au prochain chargement.
    }
    window.dispatchEvent(new Event("theme-change"));
  };
  const Icon = next === "dark" ? Moon : Sun;
  return (
    <button type="button" data-theme-bouton={next} onClick={toggle} aria-label={`Passer en ${text.toLowerCase()}`} title={`Passer en ${text.toLowerCase()}`} className={className}>
      <Icon size={label ? 16 : 18} strokeWidth={1.8} />
      {label ? text : null}
    </button>
  );
}
