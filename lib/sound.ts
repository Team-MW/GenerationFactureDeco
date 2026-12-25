/**
 * Petits sons du pointage (navigateur) : un bip aigu quand le scan est bon, un son grave quand il est refusé.
 * Fabriqués sur place (aucun fichier à charger). Le téléphone vibre en même temps quand il sait le faire.
 */
type AudioCtor = typeof AudioContext;
let context: AudioContext | null = null;

/**
 * Prépare le son. À appeler pendant un geste (un clic sur un bouton) : les téléphones n'autorisent un site
 * à faire du bruit qu'à partir d'un geste de la personne.
 */
export function armSound(): void {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
    if (!Ctor) return;
    context ??= new Ctor();
    if (context.state === "suspended") void context.resume();
  } catch {
    // Pas de son sur cet appareil : le pointage marche quand même.
  }
}

function tone(frequency: number, at: number, length: number, type: OscillatorType, volume: number): void {
  if (!context) return;
  const start = context.currentTime + at;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  // Montée et descente très courtes : pas de « clac » au début ni à la fin.
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + length + 0.02);
}

/** « ok » : deux notes qui montent. « error » : deux notes graves. */
export function beep(kind: "ok" | "error"): void {
  try {
    armSound();
    if (kind === "ok") {
      tone(880, 0, 0.11, "sine", 0.3);
      tone(1320, 0.12, 0.18, "sine", 0.3);
    } else {
      tone(200, 0, 0.15, "square", 0.18);
      tone(150, 0.19, 0.24, "square", 0.18);
    }
    navigator.vibrate?.(kind === "ok" ? 120 : [80, 60, 80]);
  } catch {
    // Son ou vibration refusés : sans importance.
  }
}
