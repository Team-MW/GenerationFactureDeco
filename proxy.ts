import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import type { NextFetchEvent, NextRequest } from "next/server";
import { ACCESS_COOKIE, accessPassword, accessToken } from "./lib/access";
import { ACCOUNT_PATH, CLERK_ON } from "./lib/clerk";
import { canOpen, type Access } from "./lib/roles";
import { accessOfUser, accessWithoutAccounts } from "./lib/roles-server";

const PUBLIC_FILES = new Set(["/icon.png", "/apple-icon.png", "/icon-192.png", "/icon-512.png", "/manifest.webmanifest", "/sw.js", "/chiffre-affaire/manifest.json", "/chiffre-affaire/logo.jpeg", "/api/chiffre-affaire/compte"]);

/** Ce que tout le monde peut ouvrir sans compte ni code. */
function isPublic(pathname: string): boolean {
  // Icônes et fiche d'installation : le téléphone les demande avant toute connexion.
  if (PUBLIC_FILES.has(pathname)) return true;
  // Page de signature du bon de commande : ouverte au client, protégée par le jeton secret du lien.
  if (pathname.startsWith("/signer/") || pathname.startsWith("/api/signer/")) return true;
  // Rappels de pointage : tâche de fond lancée par Vercel, protégée par son secret (CRON_SECRET).
  if (pathname === "/api/rappels") return true;
  // Désinscription des e-mails du magasin : ouverte au client, protégée par le jeton du lien reçu.
  return pathname.startsWith("/desinscription/");
}

/**
 * Accès par personne : chacun n'ouvre que les espaces qui lui ont été donnés (voir lib/roles.ts).
 * Une page refusée renvoie à l'accueil, qui ne montre que les tuiles autorisées ; une API refusée répond 403.
 */
function accessGate(access: Access, request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (canOpen(access, pathname)) return null;
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Vous n'avez pas accès à cette partie du logiciel." }, { status: 403 });
  // Le planning de toute l'équipe est fermé à ce compte : il voit le sien.
  if (pathname === "/planning") return NextResponse.redirect(new URL("/planning/moi", request.url));
  const home = new URL("/", request.url);
  home.searchParams.set("refus", "1");
  return NextResponse.redirect(home);
}

/** Dernière barrière : le code d'accès à 4 chiffres. */
async function codeGate(request: NextRequest) {
  const password = accessPassword();
  if (!password) return NextResponse.next();
  const { pathname, search } = request.nextUrl;
  if (pathname === "/connexion") return NextResponse.next();
  if (request.cookies.get(ACCESS_COOKIE)?.value === (await accessToken(password))) return NextResponse.next();

  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Accès refusé." }, { status: 401 });
  const login = new URL("/connexion", request.url);
  if (pathname !== "/") login.searchParams.set("retour", pathname + search);
  return NextResponse.redirect(login);
}

/** Première barrière : être connecté avec son compte. Ensuite l'accès de ce compte, puis le code. */
const withAccounts = clerkMiddleware(async (auth, request) => {
  const { pathname, search } = request.nextUrl;
  if (isPublic(pathname)) return NextResponse.next();
  const onAccountPage = pathname === ACCOUNT_PATH || pathname.startsWith(`${ACCOUNT_PATH}/`);
  const { userId } = await auth();
  if (!userId) {
    if (onAccountPage) return NextResponse.next();
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Accès refusé." }, { status: 401 });
    const signIn = new URL(ACCOUNT_PATH, request.url);
    if (pathname !== "/" && pathname !== "/connexion") signIn.searchParams.set("redirect_url", pathname + search);
    return NextResponse.redirect(signIn);
  }
  // Déjà connecté : la page de connexion n'a plus rien à montrer.
  if (onAccountPage) return NextResponse.redirect(new URL("/", request.url));
  return accessGate(await accessOfUser(userId), request) ?? codeGate(request);
});

/** Bloque toute page et toute API tant que la personne n'est pas connectée (compte, accès de ce compte, puis code d'accès). */
export default async function proxy(request: NextRequest, event: NextFetchEvent) {
  if (CLERK_ON) return withAccounts(request, event);
  if (isPublic(request.nextUrl.pathname)) return NextResponse.next();
  return accessGate(accessWithoutAccounts(), request) ?? codeGate(request);
}

export const config = {
  // Tout sauf les fichiers internes de Next (scripts, images optimisées, rechargement à chaud en développement)
  // et l'habillage de l'application « chiffre d'affaires » et les scripts de la maquette 3D (sans aucune donnée client) :
  // contrôlés un par un, il arrivait que la mise en forme soit refusée et que la page s'affiche brute.
  matcher: ["/((?!_next/|__nextjs|favicon.ico|chiffre-affaire/assets/|magasin/code/).*)"],
};
