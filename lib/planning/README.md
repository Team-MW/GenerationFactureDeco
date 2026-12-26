# Planning du personnel

Onglet « Planning du personnel » de l'accueil (`/planning`) : horaires de l'équipe, agenda du magasin et camions attendus.

## Lancement

Rien à installer ni à créer dans la base. Au premier affichage, le planning de départ (pôles, équipe, semaines types,
événements d'exemple) est créé tout seul ; tout se modifie ensuite dans l'application.

## Principe

- **Semaine type + modifications ponctuelles.** Chaque personne a une semaine type (une journée par jour de semaine).
  Une modification d'une date précise passe devant la semaine type ; « Revenir à la semaine type » la retire.
  Ordre de lecture d'une journée : modification ponctuelle, sinon semaine type, sinon repos.
- **Dates de présence et alternance.** Une fiche peut porter une date de début et de fin (stage, contrat court) :
  hors de ces dates la personne n'est ni au planning ni dans les statistiques. Elle peut aussi porter un rythme
  d'alternance (n semaines d'école, puis m semaines au magasin) : les semaines d'école, du lundi au vendredi, la
  journée est « École » sauf modification ponctuelle.
- **Occurrences + exceptions.** Un événement répété (chaque semaine, ou le n-ième jour du mois) n'est enregistré qu'une
  fois. Déplacer ou annuler une seule date crée une exception pour cette date ; les autres dates ne bougent pas.
  Remettre une date à sa place supprime l'exception.
- **Conventions.** Dates `AAAA-MM-JJ` manipulées en UTC, heures `HH:MM`, jours de 0 = lundi à 6 = dimanche.
- **Enregistrement.** Tout le planning est un seul document avec un numéro de version, rangé dans la table des
  paramètres (`deco_settings`, clé `planning_personnel`, ou `planning_personnel_test` en mode test) — ou dans
  `data/planning.json` en local. Une écriture n'est acceptée que si la version n'a pas changé entre-temps, sinon elle est
  rejouée sur les données à jour. Les postes ouverts vérifient la version toutes les 10 secondes.

## Fichiers

| Fichier | Rôle |
|---|---|
| `lib/planning/logic.ts` | Logique pure : dates, heures, lecture d'une journée, répétitions, alertes, binômes. |
| `lib/planning/actions.ts` | Toutes les écritures (`set_shift`, `save_event`, `move_occurrence`…), leurs contrôles et le journal. |
| `lib/planning/seed.ts` | Planning de départ. |
| `lib/planning/store.ts` | Lecture et enregistrement du document, avec le numéro de version. |
| `app/api/planning/state/route.ts` | `GET` : l'état pour une période ; `since=version` répond « rien n'a changé ». |
| `app/api/planning/action/route.ts` | `POST { type, payload }` : point d'entrée unique des écritures (400 = saisie refusée). |
| `app/api/planning/journal/route.ts` | `GET` : les 200 dernières modifications. |
| `app/planning/` | La page et son habillage. |
| `components/planning/PlanningApp.tsx` | Coquille : navigation, onglets, chargement, synchronisation. |
| `components/planning/views.tsx` | Vues Semaine, Jour, Mois, Agenda & camions, Équipe, Réglages. |
| `components/planning/modals.tsx` | Fenêtres : journée, événement ou camion, personne. |
| `components/planning/shared.tsx` | Types, couleurs et petits composants communs. |

## Étiquettes D / B et heures supplémentaires

Chaque journée travaillée peut porter une étiquette comptable `tag` (« D » ou « B ») et des heures supplémentaires `sup` (en minutes,
avec leur propre étiquette `sup_tag`, par défaut celle de la journée). Les heures supplémentaires s'ajoutent aux heures travaillées
(`workedMinutes`). `taggedMinutes` et `personStats` donnent les heures D, les heures B, les heures sup de chaque étiquette et les
heures sans étiquette : ce sont les colonnes de la page Statistiques et de son export. La page a aussi deux vues, « Statistiques D » et
« Statistiques B » : `personStats(…, only)` ne compte alors que les heures de cette étiquette (heures, jours, moyenne, dimanches).

## Intérimaire à la journée

Une personne au statut « Intérimaire » peut porter une liste `days` (dates précises, avec leurs heures). Quand elle existe, elle
remplace la semaine type, les périodes de présence et l'alternance : hors de ces dates, la personne n'est pas au planning et rien
ne se répète. Un intérimaire n'a pas de pôle à choisir mais un rôle (`job` : « Travaux »…) ; il est rangé dans la section
« Intérimaires », créée toute seule. Modifier un de ces jours depuis la semaine change directement la liste (`setShift` dans `actions.ts`).

## « Mon planning » : chacun voit ses propres horaires

`/planning/moi` est ouvert à tout compte connecté : la personne y voit ses horaires (semaine ou mois), et seulement les siens, en
consultation seule. Le planning de toute l'équipe (`/planning`) reste à la Direction et aux comptes qui ont l'espace « Planning » ; un
compte qui ne l'a pas et ouvre `/planning` arrive sur « Mon planning » (`proxy.ts`).

- **Quel planning ?** Le lien compte ↔ personne est celui du pointage (`pointage_liens`). La Direction le choisit dans « Accès de
  l'équipe », colonne « Fiche du planning » (`components/AccessBoard.tsx`), ou dans « Pointages et absences ». Tant que rien n'est
  choisi, le prénom du compte suffit s'il désigne une seule personne du planning, sans le moindre doute (`personOfAccount` dans
  `lib/pointage-absences.ts`) ; sinon la page dit de demander à la Direction. Pour la paie, en revanche, seul un lien choisi compte.
- **Ce qui est montré.** `lib/planning/my-day.ts` : heures, pause, heures supplémentaires, repos, congé, maladie, école. Jamais les
  étiquettes D / B ni les notes de la Direction. La page est calculée sur le serveur (`app/planning/moi/page.tsx`,
  `lib/planning/mine.ts`) : rien des autres personnes n'est envoyé au navigateur.

## En direct sur la maquette 3D

`/magasin` (bouton « En direct ») lit ce planning, sans jamais le modifier : `lib/magasin-equipe.ts` et `app/api/magasin/equipe/route.ts`.
Les présences affichées sont donc celles prévues ici. La place de chacun dans le magasin et ses pauses sont posées à la main sur la
maquette, rangées à part (`deco_settings`, clé `magasin_equipe`) et effacées le lendemain ; seule la place habituelle est gardée.
