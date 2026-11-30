# Architecture

## Vue d'ensemble

Next.js 16 App Router, tout en Server Components par défaut. Il n'y a pas
d'API REST/GraphQL séparée pour les écritures : les mutations passent par des
**Server Actions** (`"use server"`) appelées directement depuis les
formulaires. Les seules routes API (`src/app/api/**`) exposent des ressources
qui doivent être fetchées côté client ou par un service externe (audio Coran,
cron, données du menu du compte chargées à son ouverture).

```mermaid
flowchart LR
    subgraph Client
        Browser
    end
    subgraph "Next.js (Vercel)"
        RSC["Server Components\n(lecture)"]
        SA["Server Actions\n(écriture)"]
        API["Route Handlers\n/api/*"]
        Proxy["src/proxy.ts\n(auth gate)"]
    end
    subgraph Supabase
        Auth["Supabase Auth"]
        PG[("Postgres\n+ RLS")]
    end
    QuranAPI["api.quran.foundation"]

    Browser --> Proxy --> RSC
    Browser -- formulaires --> SA
    Browser -- fetch --> API
    RSC -- Drizzle --> PG
    SA -- Drizzle --> PG
    RSC -- getUser() --> Auth
    API --> QuranAPI
    SA -.révoque/relit.-> RSC
```

## Pourquoi `src/proxy.ts` et pas `middleware.ts`

Ce dépôt tourne sur une version de Next.js où l'ancien `middleware.ts` a été
renommé `proxy.ts` (voir `AGENTS.md` — c'est le genre de changement qui n'est
pas dans les données d'entraînement d'un LLM standard). C'est le seul point
d'entrée qui tourne sur **chaque** requête, avant même les Server Components :
il rafraîchit la session Supabase (`src/lib/supabase/proxy.ts`) et redirige
vers `/login?next=...` les visiteurs non connectés sur toutes les pages
réservées (dashboard, compte, catalogue, recherche, mémorisation). Chaque page
vérifie en plus ce que l'utilisateur a le droit de voir
(`getContentAccess()`). Voir [`auth.md`](./auth.md).

## Route groups

`src/app/` utilise deux route groups qui ne changent pas l'URL mais isolent
deux layouts et deux publics différents :

- **`(public)/`** — le site côté étudiant, avec le layout public. Ouverts
  sans compte : `/coran` et `/rejoindre` (inscription à une classe par
  code) ; l'accueil renvoie un visiteur sur `/login`. Le reste exige un compte et n'affiche que le contenu
  débloqué pour les classes de l'étudiant : `/cours`, `/thematiques`,
  `/ressources`, `/quiz` (liste et passage), `/hadiths`, `/seances`, `/recherche`,
  `/memorisation`, `/compte`. Voir
  [`domain.md`](./domain.md#accès-au-contenu).
- **`(dashboard)/dashboard/`** — l'admin, protégé par `proxy.ts` +
  une double vérification de rôle dans
  `src/app/(dashboard)/dashboard/layout.tsx` (un `viewer` qui y accède est
  renvoyé vers `/?welcome=1`, jamais informé de l'existence du dashboard). Sur
  mobile, la sidebar se replie dans un menu latéral (`dashboard-sidebar.tsx`). Une entité "Foo" y a
  systématiquement le même quatuor de pages :
  `dashboard/foo/page.tsx` (liste), `dashboard/foo/new/page.tsx` (création),
  `dashboard/foo/[id]/edit/page.tsx` (édition), plus un composant `foo-form.tsx`
  et `foo-table.tsx` partagés entre create/edit et list. Les formulaires
  passent par `useEditorForm` (`use-editor-form.tsx`) : l'édition reste sur
  la page avec un toast, la création redirige depuis l'action. `quiz` est une
  exception : une seule page, `dashboard/quiz/[id]/page.tsx`, édite ses
  questions et ses réglages en deux onglets, enregistrés ensemble (`quiz-editor.tsx`, aussi utilisé par
  `quiz/new`) ; les anciennes adresses `[id]/edit` et `[id]/questions`
  redirigent vers elle. `classes` (admin seulement) n'a pas de page `edit` :
  `dashboard/classes/[id]/page.tsx` réunit tout en onglets
  (`class-tabs.tsx`, reflétés dans l'URL par `?onglet=`) : Suivi (par
  défaut), Cours, Étudiants, et Réglages (formulaire et code d'invitation) ;
  `dashboard/classes/[id]/etudiants/[userId]/page.tsx` détaille un étudiant.
  Cours, thématiques et ressources se gèrent en arbre :
  `dashboard/cours/[id]/page.tsx` liste les thématiques du cours (réordonnables)
  et `dashboard/thematiques/[id]/page.tsx` les ressources et quiz
  (réordonnables) et les hadiths de la thématique, avec un fil d'Ariane (`breadcrumbs.tsx`). Les
  boutons « Ajouter » passent le parent en paramètre (`?cours=`, `?thematique=`)
  pour pré-remplir le formulaire, et les actions renvoient ensuite dans l'arbre
  (les hadiths seulement s'ils ont été ouverts depuis une thématique). Il n'y a
  plus de liste à plat des thématiques : `dashboard/thematiques` redirige vers
  les cours. L'accueil
  `dashboard/page.tsx` est orienté tâches : pour l'admin, « À surveiller »
  (élèves bloqués ou inactifs, quiz peu réussis, toutes classes confondues,
  voir [Classes](./domain.md#classes)), puis ce qui attend une action
  (brouillons, cours « Bientôt disponible »),
  les derniers éléments modifiés avec un lien vers leur édition, les
  prochaines séances et les classes (requêtes dans
  `src/lib/db/queries/dashboard.ts`) ; ses liens « À traiter » ouvrent les
  listes déjà filtrées (`?statut=draft`, `?statut=coming_soon`). Voir [`how-to.md`](./how-to.md) pour dupliquer ce
  pattern sur une nouvelle entité.

Chaque groupe a son propre `layout.tsx` — pas de layout racine partagé au-delà
de `src/app/layout.tsx` (police, thème, `<html>`).

## Couches côté serveur (`src/lib/`)

Le flux de données suit toujours le même sens :

```
page.tsx (Server Component)
   │  appelle
   ▼
lib/db/queries/<entité>.ts   ── lecture, aucune vérification d'auth
   │  utilise
   ▼
lib/db/index.ts (client Drizzle) ──▶ Postgres (RLS s'applique quand même)

formulaire (Client Component) ──appelle──▶ lib/actions/<entité>.ts ("use server")
                                              │
                                              ├─▶ lib/auth/get-session.ts (requireContributor/requireAdmin)
                                              ├─▶ zod: validation des champs
                                              ├─▶ Drizzle: insert/update/delete
                                              └─▶ revalidatePath(...) + redirect(...)
```

Règles implicites à connaître :

- **`lib/db/queries/*`** ne fait jamais de contrôle d'accès — c'est le rôle de
  Postgres RLS (lecture publique sur tout le contenu, voir
  [`database.md`](./database.md)) et de `lib/actions/*` pour l'écriture.
- **`lib/actions/*`** commence toujours par un `requireContributor()` ou
  `requireAdmin()` (`lib/auth/get-session.ts`) avant toute mutation — c'est une
  défense en profondeur, pas la barrière principale (RLS l'est).
- Après une mutation, l'action appelle `revalidatePath()` sur toutes les
  routes publiques qui affichent la donnée (liste dashboard + page publique +
  accueil), puis `redirect()`. Il n'y a pas de client-side cache/store séparé
  (pas de React Query, pas de Zustand) : Next revalide et rerend.

## `src/components/`

- **`components/ui/`** — primitives shadcn/ui génériques (Button, Dialog,
  Table...), pas de logique métier.
- **`components/dashboard/`** — formulaires et tables de l'admin, un fichier
  par entité (`cours-form.tsx`, `cours-table.tsx`, etc.), plus des utilitaires
  partagés (`sortable-reorder-list.tsx` pour le drag & drop d'ordre via
  `@dnd-kit`, `markdown-editor-field.tsx`).
- **`components/public/`** — le site côté étudiant : `quran-reader.tsx` (le plus
  gros composant du repo, voir [`domain.md`](./domain.md#lecteur-du-coran)),
  `quran-audio-player.tsx` (lecture + surbrillance mot-à-mot),
  `memorization-workspace.tsx` (page `/memorisation`, assemble
  `memorization-dashboard.tsx` = pourcentage et barre par statut, listes
  courtes, `juz-progress-grid.tsx` = grille des 30 juz et de leurs hizb,
  `memorization-summary.tsx` = liste des 114 sourates et
  `memorization-progress-bar.tsx` = frise verset par verset,
  `recitation-remarks-panel.tsx` = remarques de récitation de l'élève
  (mise en forme partagée avec la fiche élève dans `remark-groups.tsx`), voir
  [`domain.md`](./domain.md#lecteur-du-coran) ; la fiche élève du dashboard
  réutilise ces blocs dans `dashboard/student-memorization-column.tsx`,
  avec la carte du Qur'an `quran-map-bar.tsx`),
  `quiz-attempt.tsx` / `quiz-item.tsx` (passage de quiz),
  `roadmap-track.tsx` (feuille de route de l'accueil, voir
  [`domain.md`](./domain.md#feuille-de-route)), recherche (`search-command.tsx`),
  suivi de progression (`next-chapter-button.tsx`, `progress-ring.tsx`),
  profil (`profile-form.tsx`, utilisé par l'onboarding `/bienvenue` et les
  paramètres de `/compte`, avec `phone-field.tsx` = pays + numéro de
  téléphone), résultat d'un quiz (`quiz-result-card.tsx`).
- **`components/recitation/`** — le mode marquage du lecteur, réservé à
  l'admin : `recitation-student-picker.tsx` (choix de l'élève) et
  `recitation-marker.tsx` (carte des versets, statuts, remarques), voir
  [`domain.md`](./domain.md#lecteur-du-coran).
- **`components/layout/`** — header/footer/nav partagés entre pages publiques,
  thème (dark/light via `next-themes`).

## Rendu Coran / Tajweed

Le lecteur du Coran (`components/public/quran-reader.tsx`) fait plus de 1200
lignes car il gère : pagination façon mushaf, police QCF spécifique
(`lib/quran/qcf-font.ts`), coloration tajweed, navigation surah-à-surah,
reprise de la dernière position lue (`localStorage`), mode Zen plein écran
(`@base-ui/react/dialog`), réglages regroupés dans un tiroir sur mobile
(`quran-reader-settings.tsx`), affichage du suivi de mémorisation et des remarques de récitation (en
lecture seule pour l'élève ; mode marquage pour l'admin via la prop
`marking` et `lib/actions/recitation.ts`), et un lecteur audio
(`quran-audio-player.tsx`) branché sur `api/quran/chapter-audio/[chapter]` et
`api/quran/verse-audio/[chapter]` (timing mot-à-mot pour la surbrillance
pendant la lecture), affiché en barre plein écran fixée en bas de l'écran. Les
données viennent de l'API Quran Foundation via `lib/quran/client.ts` (OAuth2
client-credentials, jamais appelée depuis le client — voir les commentaires
du fichier). Détail fonctionnel dans
[`domain.md`](./domain.md#lecteur-du-coran).

Piège connu : le champ `pages` des chapitres de l'API sous-estime parfois la
dernière page d'une sourate (Ash-Sharh, 94, est annoncée sur la page 596 alors
que les versets 3 à 8 sont sur la 597). Le lecteur ne s'y fie donc pas : une
sourate est « complètement chargée » quand son **dernier verset** est affiché
(`chapterFullyLoaded`), et c'est la même règle qui décide du centrage des
sourates tenant sur une seule page.

## Metadata / SEO

`lib/metadata.ts` centralise la génération des `<meta>` (titre, description,
Open Graph). Le site n'a qu'**une** image de partage, `src/app/opengraph-image.tsx`
(API `ImageResponse` de Next) : le logo « طالب » en brun sur fond crème et la
description par défaut, « La plateforme de cours du programme Bayān. ». C'est
l'aperçu qui s'affiche quand on colle un lien dans WhatsApp, par exemple. Le
logo y est un tracé SVG (`lib/logo-path.ts`), pas du texte : le moteur
d'`ImageResponse` lierait mal les lettres arabes.

Le dashboard a son propre titre d'onglet pour qu'on ne le confonde pas avec
l'aperçu du site : `dashboard/layout.tsx` définit « Dashboard · Taalib » par
défaut et le modèle `%s · Dashboard`. Chaque liste de la sidebar donne son
nom (`export const metadata = { title: "Cours" }` → « Cours · Dashboard ») ;
les pages de détail gardent le titre par défaut.

Les pages réservées (cours, thématiques, hadiths, séances…) n'ont pas d'image
propre : un visiteur non connecté, donc aussi le robot d'un réseau social, est
renvoyé vers `/login`, et c'est l'aperçu de la page de connexion qui s'affiche.

- `src/app/sitemap.ts` — ne liste que les pages ouvertes à tous (accueil,
  `/coran`) : le catalogue est réservé aux étudiants. Il ne lit plus la base.
- `src/app/robots.ts` — autorise l'indexation sauf `/dashboard`, `/compte`, `/rejoindre`,
  `/login`, `/auth` et `/api`, et référence le sitemap.
- Les deux et les Open Graph utilisent `NEXT_PUBLIC_SITE_URL` : si elle n'est
  pas définie sur Vercel, les liens pointent vers `localhost`.

### Icônes et PWA

Les icônes sont des fichiers fixes, pas générés au rendu : le moteur
d'`ImageResponse` lie mal les lettres arabes. Toutes reprennent le logo en
crème (`#f5f5ed`) sur brun (`#21140f`) :

- `src/app/icon.svg` et `src/app/favicon.ico` (16, 32 et 48 px) : le seul
  « ط », lisible dans un onglet ;
- `src/app/apple-icon.png` (180 px) et `public/icon-192.png`,
  `public/icon-512.png` : le mot « طالب » ;
- `public/icon-maskable-512.png` : le même avec plus de marge, déclaré
  `purpose: "maskable"` dans `src/app/manifest.ts`, car Android rogne jusqu'à
  un cercle de 80 %.

Pour les refaire, le texte est mis en forme avec HarfBuzz (`hb-shape`, qui
choisit les formes liées des lettres), les contours des glyphes de
Scheherazade New Bold (la police du logo) sont convertis en tracés SVG avec
fontTools, puis rendus en PNG avec `sharp`. Le manifeste utilise la même
palette : écran de démarrage crème, barre de l'app brune.

## Tests

Vitest (`npm test`), exécuté aussi par la CI. Les tests vivent à côté du code
(`*.test.ts`) et **ne touchent jamais la base** : `@/lib/db`, Supabase et
`next/cache` sont simulés avec `vi.mock`. Ils couvrent la correction des quiz,
les gardes de rôle (dont un test qui vérifie que **chaque** Server Action du
dashboard refuse un utilisateur non autorisé avant de toucher la base), la
progression, la mémorisation, l'accès au contenu et la feuille de route. Voir
[`development.md`](./development.md#tests).
