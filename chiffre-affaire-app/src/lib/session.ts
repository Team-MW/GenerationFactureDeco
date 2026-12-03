// Session du compte (Clerk). Les pages du logiciel la renouvellent toutes seules ; cet écran est une application à part,
// il doit donc le faire lui-même. Sinon la session expire au bout d'une minute et le serveur refuse les enregistrements.
type ClerkLike = { load: () => Promise<void>; session?: { getToken: (options?: { skipCache?: boolean }) => Promise<string | null> } | null }

let starting: Promise<ClerkLike | null> | null = null

function start(): Promise<ClerkLike | null> {
  starting ??= (async () => {
    const answer = await fetch('/api/chiffre-affaire/compte').then((r) => r.json())
    const key: string | null = answer?.clerk ?? null
    // Comptes éteints (seul le code d'accès protège le site) : rien à renouveler.
    if (!key) return null
    // L'adresse du service de comptes est écrite dans la clé publique.
    const host = atob(key.split('_')[2] ?? '').replace(/\$$/, '')
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = `https://${host}/npm/@clerk/clerk-js@6/dist/clerk.browser.js`
      script.async = true
      script.crossOrigin = 'anonymous'
      script.setAttribute('data-clerk-publishable-key', key)
      script.onload = () => resolve()
      script.onerror = () => reject(new Error('script de compte indisponible'))
      document.head.appendChild(script)
    })
    const clerk = (window as unknown as { Clerk?: ClerkLike }).Clerk
    if (!clerk) return null
    await clerk.load()
    return clerk
  })().catch((error) => {
    console.error('Session du compte :', error)
    starting = null
    return null
  })
  return starting
}

/** Jeton de session à jour, à joindre à chaque appel au serveur (null si les comptes sont éteints ou injoignables). */
export async function sessionToken(fresh = false): Promise<string | null> {
  const clerk = await start()
  try {
    return (await clerk?.session?.getToken(fresh ? { skipCache: true } : undefined)) ?? null
  } catch {
    return null
  }
}

/** À appeler à l'ouverture de l'écran : la session commence à se renouveler tout de suite. */
export const keepSession = () => void start()
