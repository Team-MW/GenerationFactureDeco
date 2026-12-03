// Jours au format AAAA-MM-JJ, à l'heure de l'appareil (et non en heure universelle : après minuit, « aujourd'hui » reste le bon jour).
const pad = (n: number) => String(n).padStart(2, '0')

/** Le jour d'aujourd'hui (0), d'hier (-1), etc. */
export function dayKey(offset = 0): string {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
