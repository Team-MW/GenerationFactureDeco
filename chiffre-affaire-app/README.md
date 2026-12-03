# Application « Chiffre d'affaires »

Petite application (Vue) ouverte par le bouton « Chiffre d'affaires » de l'accueil, à l'adresse `/chiffre-affaire`.
Elle vient de l'ancien projet séparé `ChiffreAffaireDecoShop`, repris tel quel : seul l'accès aux données a changé.

- Les saisies passent par le logiciel de gestion : `app/api/chiffre-affaire/route.ts` → `lib/ca.ts` → table `deco_ca`
  (script `DB/09_chiffre_affaires.sql`). Aucune clé de base de données dans le navigateur.
- Ce dossier contient le code source. Le site sert la version construite, rangée dans `public/chiffre-affaire/`.

Après une modification du code de ce dossier :

```
cd chiffre-affaire-app
npm install
npm run build      # réécrit public/chiffre-affaire/
```

puis enregistrer aussi `public/chiffre-affaire/` dans git.
