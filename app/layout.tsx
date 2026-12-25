import { ClerkProvider } from "@clerk/nextjs";
import { frFR } from "@clerk/localizations";
import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import ConfirmDialog from "@/components/ConfirmDialog";
import NavProgress from "@/components/NavProgress";
import { Toaster } from "@/components/orders/SectionShell";
import { TestBanner } from "@/components/TestMode";
import { CLERK_ON } from "@/lib/clerk";
import { currentScope } from "@/lib/orders/store";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "DECOSHOP · Gestion",
  description: "Gestion des commandes et facturation Lenbox",
  // Ajoutée à l'écran d'accueil du téléphone, l'application s'ouvre en plein écran sous son nom.
  appleWebApp: { capable: true, title: "DECOSHOP", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Pas de zoom accidentel : zoomée, la page se met à glisser sur le côté.
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const page = (
    <>
      <NavProgress />
      <ConfirmDialog />
      <Toaster />
      {(await currentScope()) === "test" ? <TestBanner /> : null}
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </>
  );
  return (
    // Le thème choisi (sombre ou clair) est lu avant le premier affichage : pas d'éclair de la mauvaise couleur.
    <html lang="fr" className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{var t=localStorage.getItem("theme");if(t==="dark"||t==="light")document.documentElement.setAttribute("data-theme",t)}catch(e){}})()` }} />
      </head>
      <body className="flex h-dvh flex-col overflow-hidden font-sans">
        {/* Comptes utilisateurs : seulement si les clés Clerk sont configurées. */}
        {CLERK_ON ? (
          <ClerkProvider localization={frFR} signInUrl="/compte" afterSignOutUrl="/compte">
            {page}
          </ClerkProvider>
        ) : (
          page
        )}
      </body>
    </html>
  );
}
