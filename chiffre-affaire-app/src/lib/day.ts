// Jours au format AAAA-MM-JJ, à l'heure de l'appareil (et non en heure universelle : après minuit, « aujourd'hui » reste le bon jour).
const pad = (n: number) => String(n).padStart(2, '0')

/** Le jour d'aujourd'hui (0), d'hier (-1), etc. */
export function dayKey(offset = 0): string {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** « mercredi 2 décembre » */
export function dayLabel(key: string): string {
  const d = new Date(`${key.slice(0, 10)}T12:00:00`)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(d)
}

/** « aujourd'hui », « hier (mercredi 2 décembre) » ou « le lundi 30 novembre » */
export function dayName(key: string): string {
  if (key === dayKey(0)) return "aujourd'hui"
  if (key === dayKey(-1)) return `hier (${dayLabel(key)})`
  return `le ${dayLabel(key)}`
}

/** Jour de départ d'un formulaire : hier si l'adresse le demande (?jour=hier), sinon aujourd'hui. */
export function startDay(query: unknown): string {
  return query === 'hier' ? dayKey(-1) : dayKey(0)
}
