import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@react-pdf/renderer", "nodemailer"],
  turbopack: { root: __dirname },
  devIndicators: false,
  // Anciennes adresses (avant la page d'accueil) : redirigées vers l'espace Lenbox.
  async redirects() {
    return [
      ...["factures", "import"].map((page) => ({ source: `/${page}`, destination: `/lenbox/${page}`, permanent: false })),
      // Les paramètres sont communs à tout le logiciel.
      { source: "/lenbox/parametres", destination: "/parametres", permanent: false },
    ];
  },
  // Application « chiffre d'affaires » (fichiers tout prêts dans public/chiffre-affaire) : toutes ses adresses ouvrent sa page.
  async rewrites() {
    return [
      { source: "/chiffre-affaire", destination: "/chiffre-affaire/index.html" },
      { source: "/chiffre-affaire/:path*", destination: "/chiffre-affaire/index.html" },
      // Maquette 3D du magasin (fichiers tout prêts dans public/magasin).
      { source: "/magasin", destination: "/magasin/index.html" },
    ];
  },
  // Les fichiers source et le logo doivent accompagner les fonctions serveur une fois déployé.
  outputFileTracingIncludes: { "/**": ["./data/**/*"] },
  // Les PDF déjà générés en local n'ont pas à être embarqués : ils sont recréés à la demande.
  outputFileTracingExcludes: { "/**": ["./factures/**/*", "./*.xlsx", "./*.png"] },
};

export default nextConfig;
