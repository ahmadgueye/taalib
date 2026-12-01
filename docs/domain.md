# Modèle métier

## Hiérarchie de contenu

```mermaid
flowchart TD
    Cours["Cours\n(published | coming_soon)"] --> Them["Thématiques\n(ordonnées, order_index)"]
    Them --> Res["Ressources\n(video | pdf | lien | texte)\n(draft | published)"]
    Them --> Had["Hadiths\n(arabe + trad. FR + trad. Wolof)"]
    Them --> Qz["Quiz\n(qcm | vrai_faux, passing_score)"]
    Seance["Séances"] -.rattache des.-> Them
    Seance -.rattache des.-> Res
    Classe["Classes"] -.suivent des.-> Cours
```

- **Cours** — le plus haut niveau, un programme (ex: "Fiqh du jeûne"). Statut
  `published` ou `coming_soon` (`lib/cours-status.ts`) : `coming_soon` reste
  visible publiquement (annonce) mais sans contenu accessible.
- **Thématiques** — sous-sections d'un cours, ordonnées manuellement via
  `order_index` (drag & drop sur la page du cours dans le dashboard,
  `sortable-reorder-list.tsx` + `@dnd-kit`). Les ressources et les quiz d'une
  thématique s'ordonnent de la même façon, sur la page de la thématique ; un
  nouvel élément se place en fin de liste. Les quiz créés avant cet ordre
  (tous à 0) gardent leur ordre de création. Pas de statut propre — visibles dès que le cours parent l'est.
- **Ressources** — le contenu consommable dans une thématique : vidéo (URL
  externe), PDF, lien, ou texte libre (markdown, rendu par
  `markdown-content.tsx` / `text-resource-reader.tsx`). Statut
  `draft`/`published` (`lib/ressource-status.ts`) — un brouillon n'apparaît
  jamais côté public, y compris dans les requêtes de progression
  (`markRessourceCompleted` refuse une ressource non `published`, voir
  `lib/actions/progress.ts`).
- **Hadiths** — rattachés à une thématique, pas à une ressource. Toujours en
  arabe + traduction française obligatoire (`translationFr`), traduction
  wolof optionnelle (`translationWolof`) — spécificité du public visé par
  cette plateforme.
- **Rapporteurs** — table `narrators` partagée entre les hadiths (relation
  plusieurs-à-plusieurs via `hadith_narrators`, avec un `order_index` pour
  garder l'ordre de saisie). Un rapporteur est créé une fois, depuis
  `/dashboard/rapporteurs` ou directement dans le formulaire d'un hadith en
  tapant un nom absent de la liste, puis réutilisé. Nom unique sans tenir
  compte de la casse. Un rapporteur encore cité ne peut pas être supprimé
  (`onDelete: restrict`) : on le **fusionne** dans un autre depuis sa page
  d'édition pour regrouper les orthographes en double. Affichage public :
  `formatNarrators()` (`lib/narrators.ts`) → « Al-Bukhârî et Muslim ».
  La migration `0032` a repris l'ancien champ texte en le découpant sur
  « et », « & » et les virgules ; les annotations entre crochets qui s'y
  trouvaient (numéro « [7280] », degré « [Authentique] ») ont été déplacées
  à la fin de la `source` du hadith plutôt que gardées dans le nom.
- **Quiz** — rattaché à une thématique comme les ressources, statut
  `draft`/`published`. Sert à valider la compréhension (voir
  [Quiz](#quiz) plus bas) et à terminer une étape de la
  [feuille de route](#feuille-de-route). Un quiz en brouillon n'est visible ni
  sur le site ni soumissible (`submitQuizAttempt` le refuse), sinon la
  correction en révélerait les réponses.
- **Séances** — un événement daté (cours en présentiel/live) qui référence
  a posteriori les thématiques et ressources qui y ont été abordées, via les
  tables de jointure `seance_thematiques` / `seance_ressources`. Une séance
  n'est pas un conteneur qui possède du contenu : elle pointe vers du contenu
  qui existe déjà ailleurs.

Dans le dashboard, chaque formulaire d'édition (cours, thématique, ressource,
hadith, rapporteur, séance, réglages d'une classe, quiz) se comporte de la
même façon. Après « Enregistrer », on reste sur la page avec un toast (une
création, elle, mène à la page de l'élément créé) ; la barre d'enregistrement
reste collée en bas de l'écran et signale « Modifications non enregistrées ».
Un enregistrement refusé (titre déjà pris…) affiche l'erreur sans effacer la
saisie : les formulaires s'envoient sans la réinitialisation automatique de
React (`use-editor-form.tsx`). Enfin, l'éditeur prévient avant de quitter la
page avec des modifications non enregistrées (`use-leave-guard.tsx`) : un
lien interne ouvre la boîte « Quitter sans
enregistrer ? », la fermeture ou le rechargement de l'onglet l'alerte du
navigateur (la seule permise à ce moment-là). Un clic avec Cmd/Ctrl, qui
ouvre un nouvel onglet, passe sans question. Le bouton « retour » du
navigateur n'est pas intercepté.

## Progression utilisateur

`ressource_progress` (table pivot `user_id` + `ressource_id`) enregistre
qu'un utilisateur connecté a marqué une ressource comme terminée
(clic sur le bouton « suivant » en bas de la ressource,
`next-chapter-button.tsx` → `markRessourceCompleted` en
`lib/actions/progress.ts`). Il n'y a pas de décochage. C'est un simple booléen "complété ou non", pas un
pourcentage — l'agrégation (ex: barre de progression d'un cours) se calcule à
la volée en comparant le nombre de ressources publiées d'un cours au nombre
complétées par l'utilisateur (`components/public/progress-ring.tsx`,
`lib/db/queries/progress.ts`). Visible sur `/compte`.

## Page Cours

`/cours` présente chaque cours dans une grande carte (`course-card.tsx`) :
un bandeau avec son **nom en arabe** (`cours.arabic_title`, saisi dans le
dashboard, facultatif) en calligraphie ruq'a (Aref Ruqaa gras, `font-ruqaa`,
non préchargée), ou sa première lettre à défaut ; puis le titre, la
description et un statut (« Pas commencé », « En cours », « Terminé »,
« Bientôt disponible », avec le nombre de nouveautés).

Pour un étudiant, la page s'intitule « Tes cours » et suit sa feuille de
route : mêmes cours, même ordre (celui du programme de la classe), même
décompte des leçons. Chaque carte indique le nombre de thématiques, de
leçons et de quiz, la progression et un bouton « Commencer » / « Reprendre »
vers la prochaine leçon ou le prochain quiz. Le staff, sans feuille de
route, voit tout le catalogue avec les mêmes cartes, sans progression mais
avec le nombre de thématiques, de leçons et de quiz publiés
(`getAllCoursWithCounts`), sur `/cours` comme sur son accueil.

## Page compte

`/compte` s'ouvre sur « Salam, {prénom} » avec, à sa droite, les classes de l'étudiant
(`getStudentClasses`) : « En cours depuis le … » ou « Ancien élève depuis
le … » (`left_at` renseigné). Une classe dont il a été retiré n'a plus de
ligne dans `class_members` et n'apparaît donc pas ; sans aucune classe, un
lien vers `/rejoindre`. Le staff ne voit pas ce bloc. Viennent ensuite trois
onglets (deux pour le staff, sans Certificats)
(`account-tabs.tsx`), reflétés dans l'URL (`?onglet=certificats`,
`?onglet=parametres`) :

- **Progression** (par défaut) :
  - trois chiffres : leçons lues, versets maîtrisés, quiz réussis / tentés ;
  - une carte **Reprendre** : le prochain élément « à faire » de la feuille
    de route dans le cours de la dernière leçon lue (`getLastReadCoursId`),
    sinon le premier de la feuille de route. On ne connaît que les leçons
    lues, pas celles seulement ouvertes. Absente quand tout est fait, et pour
    le staff (pas de feuille de route) ;
  - les cours suivis en grille (« x / y leçons », badge « Terminé »), tirés
    de la feuille de route pour un étudiant (tous les cours de ses classes,
    même ordre et même décompte que l'accueil ; le staff voit les cours où il
    a lu quelque chose) ;
  - les quiz tentés, « À retenter » d'abord (score neutre) puis « Réussis »
    (score en vert), sous les cours ;
  - un résumé de la mémorisation du Coran (`quran-progress-card.tsx`), seul
    dans la colonne de droite : le **juz en cours** en avant (celui du
    dernier verset marqué, juz 30 sans suivi) avec ses deux hizb, puis le
    pourcentage du Qur'an entier (le même que `/memorisation`) et la
    répartition maîtrisés / en cours / à renforcer.
- **Certificats** (étudiants seulement, avec leur nombre) : un tableau, un
  certificat par ligne (thématique, cours, date, numéro, « Copier le lien »
  et lien vers la page publique), puis « Prochains certificats » : les
  thématiques en cours, avec les leçons lues et les quiz qui restent à
  réussir. Voir [Certificats](#certificats).
- **Paramètres** : le profil (`profile-form.tsx` : prénom, nom et, pour un
  étudiant, téléphone — pays et numéro, voir [`auth.md`](./auth.md) —,
  date de naissance et adresse), modifiable à tout
  moment, l'e-mail, le thème (clair, sombre ou celui de l'appareil,
  `theme-choice.tsx`) et la déconnexion. Un profil incomplet est d'abord
  envoyé sur `/bienvenue` (voir [`auth.md`](./auth.md)).

### Menu du compte

L'avatar du header ouvre le menu du compte (`account-menu.tsx`) : un menu
déroulant sur ordinateur, un tiroir qui monte du bas sur mobile (la barre
d'onglets du bas n'a pas d'accès au compte). On y trouve le nom, l'e-mail
(ordinateur), les classes et leur statut, la même carte **Reprendre** que sur
`/compte`, des raccourcis (progression, mémorisation avec son pourcentage,
paramètres) et la déconnexion. Le thème reste sur l'interrupteur du header.

Le header étant sur toutes les pages, ces données ne sont chargées qu'à
l'ouverture du menu, par `GET /api/compte/menu`.

## Quiz

Un quiz (`quiz`) appartient à une thématique et contient des questions
ordonnées (`quiz_questions`), chacune avec un barème (`points`) : 1 point
pour un QCM ou un Vrai/Faux, un barème au demi-point choisi par l'admin pour
une réponse libre ou un critère d'oral. Le **format** du quiz (`quiz.format`) dit qui le
corrige :

- **Contrôle des connaissances** (`ecrit`, défaut) — passé sur la plateforme. Questions `qcm` et
  `vrai_faux` (avec leurs choix, `quiz_choix`, un ou plusieurs marqués
  `is_correct`), corrigées à la soumission, et `reponse_libre`, rédigée par
  l'élève et notée par l'admin (voir [Copies et
  corrections](#copies-et-corrections)).
- **Évaluation orale** (`oral`) — passée **hors plateforme** : un oral avec
  l'enseignant ou une vidéo de lecture envoyée par l'élève (aucune date ni
  dépôt de fichier dans l'app ; les consignes disent comment). L'admin s'en
  sert pour préparer et noter. Voir [Évaluations orales](#évaluations-orales).
  Le libellé du format (`formatLabel`, `lib/quiz-grading.ts`) apparaît dans
  l'éditeur, au-dessus du titre de la page du quiz et dans les listes.

Chaque quiz a un seuil de réussite (`passingScore`, en % des points). Dans la suite, « quiz » désigne toutes ces
évaluations.

- **Édition (dashboard)** — `/dashboard/quiz/[id]` réunit les questions et
  les réglages du quiz (thématique, titre, statut, score minimum) en deux
  onglets, reflétés dans l'URL (`?onglet=reglages`) ; un nouveau quiz s'ouvre
  sur les réglages. Les deux onglets forment un seul formulaire
  (`quiz-editor.tsx`), enregistré
  d'un coup par `createQuiz` / `updateQuiz` (`lib/actions/quiz.ts`). Un quiz
  ne s'enregistre jamais sans au moins une question : il n'existe donc pas de
  quiz publié vide. Après un enregistrement, l'éditeur reste ouvert ; il
  prévient avant de quitter la page avec des modifications non enregistrées.
  Les questions se réordonnent, se dupliquent, se replient (repliées à
  l'ouverture de la page) ; une suppression s'annule depuis le toast. « Aperçu
  élève » ouvre le quiz tel que l'élève le verra (`QuizAttempt` avec
  `previewGrade`), corrigé sur place sans rien enregistrer.
- **Import (NotebookLM)** — « Importer », dans l'onglet Questions, ajoute
  des questions collées depuis un texte (`ImportDialog` dans
  `quiz-editor.tsx`, analyse dans `lib/quiz-import.ts`). NotebookLM n'exporte
  pas ses quiz : on copie le prompt fourni (`QUIZ_IMPORT_PROMPT`) dans son
  chat, qui génère les questions depuis les sources du notebook dans ce
  format :

  ```
  Q: Quel est le premier pilier de l'islam ?
  - [x] La Shahada
  - [ ] Le jeûne
  Explication: La Shahada est le témoignage de foi.
  ```

  Plusieurs `[x]` donnent une question à réponses multiples ; deux choix
  « Vrai » et « Faux », une question Vrai/Faux. Le texte autour, le gras,
  l'italique et la numérotation Markdown sont ignorés ; un bloc mal formé est signalé et
  laissé de côté. Les questions s'ajoutent repliées à l'éditeur, sans être
  enregistrées ; dans un nouveau quiz, le statut passe en Brouillon, pour
  relire avant de publier.
- **Génération par IA** — « Générer avec l'IA », à côté d'« Importer »,
  demande à Claude (`claude-opus-5-5`) d'écrire des questions à partir des
  leçons écrites (ressources de type `texte`) de la thématique du quiz
  (`GenerateDialog` dans `quiz-generate-dialog.tsx`, actions dans
  `lib/actions/quiz-generation.ts`, appel à l'API dans
  `lib/quiz-generation.ts`). On choisit les leçons, le nombre de questions
  (3 à 20) et une consigne facultative. Le modèle répartit les questions
  entre les leçons (au moins une par leçon quand leur nombre le permet). La
  réponse est du JSON structuré,
  filtré par les mêmes règles que l'éditeur ; les questions mal formées sont
  écartées. Elles s'ajoutent comme à l'import : repliées, non enregistrées,
  nouveau quiz en Brouillon. Le bouton n'apparaît que si `ANTHROPIC_API_KEY`
  est configurée ; les vidéos et PDF restent couverts par l'import. La
  fenêtre affiche un coût estimé avant de générer (d'après le nombre de mots
  et de questions), puis le coût réel d'après les tokens consommés
  (`lib/quiz-generation-cost.ts`, tarifs d'Opus 5.5 à mettre à jour s'ils
  changent), et un lien « Voir mon crédit » vers la facturation de la
  console Anthropic : l'API ne donne pas le solde restant. Le plafond de
  dépense se règle aussi dans la console.
  Pour une évaluation orale, le bouton devient « Préparer avec l'IA »
  (`generateOralPreparation`, `generateOral`) : Claude écrit, pour chaque
  critère, les questions à poser avec leur réponse attendue, ajoutées à ses
  « Mes questions » (`formatOralQuestions`, `lib/oral-preparation.ts`). Si
  les cases sont cochées, il propose aussi les consignes et une nouvelle
  grille de 2 à 5 critères sur 20 points, qui remplacent les actuelles ;
  sinon il reprend la grille de l'admin, dans l'ordre. Les cases sont
  cochées d'office quand consignes ou grille sont encore vides.
- **Mise à jour en place** — chaque question et chaque choix garde son id
  d'un enregistrement à l'autre (`syncQuestions`) : corriger un énoncé ou un
  choix ne touche pas aux réponses déjà données par les élèves, et l'écran de
  correction de leurs tentatives reste complet. Seul ce qui est retiré de
  l'éditeur est supprimé, avec les réponses qui s'y rattachaient (passer une
  question de QCM à Vrai/Faux remplace ses choix). Un score déjà obtenu
  n'est pas recalculé si une bonne réponse change.
- **Protéger l'historique des élèves** — retirer dans l'éditeur une
  question à laquelle des tentatives ont répondu (`getAnsweredQuestionCounts`)
  demande d'abord confirmation, en disant combien ; « Garder la question »
  annule. Supprimer un quiz (`quiz-delete-button.tsx`) annonce combien de
  tentatives et d'étudiants seront effacés (`getQuizDeletionImpact`) ; s'il
  en a et qu'il est publié, la confirmation propose « Passer en brouillon »
  (`unpublishQuiz`) : le quiz disparaît pour les étudiants, leurs tentatives
  restent. Retirer un choix déjà coché, supprimer une thématique ou un
  cours efface aussi des réponses, sans avertissement dédié pour l'instant.

- **Réglages selon le format** — l'éditeur propose le Format dans les
  Réglages, puis les types de questions permis
  (`checkQuestionsForFormat`, `lib/actions/quiz-questions.schema.ts`) :
  QCM, Vrai/Faux et Réponse libre pour un écrit ; seulement des critères
  de notation pour une évaluation orale (au moins un). L'onglet Questions
  devient « Grille », et chaque critère a un champ « Mes questions
  (privées) » (`quiz_questions.preparation`) ; la description devient « Consignes pour
  l'élève », et la limite de tentatives, « Masquer la correction »,
  l'import et l'aperçu élève disparaissent. Passer d'un format à l'autre remplace des questions encore
  vides ; le format d'un quiz déjà tenté ne change plus (`updateQuiz` le
  refuse). Le champ « Explication » sert de corrigé pour une réponse libre
  (montré à l'élève une fois noté) et de descriptif pour un critère (montré
  avec la grille).
- **Liste** — `/quiz` réunit tous les quiz débloqués de l'élève (tous les
  quiz publiés pour le staff), dans l'ordre du programme
  (`getStudentQuizzes`, `lib/db/queries/student-quizzes.ts`). Chacun a un
  statut (`lib/quiz-list.ts`) : à faire (jamais tenté), à retenter (raté,
  des tentatives restent), plus de tentative, réussi, en correction (copie
  envoyée, pas encore notée) et, pour une évaluation orale pas encore
  réussie, « Évaluation orale ». Trois filtres en
  onglets, gardés dans l'URL (`?filtre=`) et filtrés côté navigateur
  (`quiz-list-view.tsx`, sans aller-retour serveur) : « À faire » par défaut (jamais
  tentés d'abord, puis à retenter et évaluations orales à préparer, puis copies en
  correction ; son compteur est mis en avant),
  « Réussis », « Échoués » (tout quiz raté). « Quiz » est dans l'en-tête et
  dans la barre du bas sur mobile, à la place de « Recherche », avec une
  pastille orange (`quiz-count-badge.tsx`) du nombre de quiz à faire ou à
  retenter sur la plateforme (ni copie en correction, ni oral), calculé par
  le layout public (`countPendingQuizzes`) ; pas de
  pastille pour le staff, ni quand tout est fait. Elle se met à jour après
  une tentative (le quiz rafraîchit la page).
- **Passage** — `/quiz/[id]` (`quiz-attempt.tsx`) rappelle en haut le
  nombre de tentatives et le meilleur score de l'élève, avec un lien vers
  son historique (`/quiz/[id]/historique`), s'il a déjà tenté le quiz ;
  il affiche les questions,
  collecte les réponses côté client puis les soumet à `submitQuizAttempt`
  (`lib/actions/quiz-tentatives.ts`). Après « Valider », la page remonte au
  résultat (`quiz-result-card.tsx`) : un anneau de score animé, le score en
  grand et un verdict — « Quiz réussi » (vert), « Quiz déjà validé » pour
  un nouvel essai d'un quiz réussi, ou « Pas encore validé » (orange) avec
  le seuil de réussite et les tentatives restantes. « Recommencer » et
  « Voir l'historique » suivent, puis la correction.
- **Correction côté serveur uniquement** — le calcul est dans
  `gradeQuestions` (`lib/quiz-grading.ts`), partagé avec l'aperçu du
  dashboard. L'action recharge les
  `is_correct` réels depuis la base à partir des questions du quiz, jamais
  depuis le payload soumis par le client, avant de calculer le score. Une
  question à choix multiples n'est juste que si l'ensemble coché est
  **exactement** l'ensemble des bonnes réponses. Chaque passage crée une
  ligne `quiz_tentatives` (`score` et `total_points`, en points) et des
  `quiz_reponses` (choix cochés par question) — l'historique complet est
  gardé, pas seulement le meilleur score. Une question juste rapporte tout
  son barème, une question fausse 0.
- **Limite de tentatives** — facultative, dans les Réglages du quiz
  (`quiz.maxAttempts`, vide = illimité). `submitQuizAttempt` compte les
  tentatives dans la transaction (verrou par étudiant et par quiz) et refuse
  au-delà ; la page du quiz affiche les tentatives restantes (plus une fois
  le quiz réussi : elles ne concernent plus l'élève), puis se verrouille. Dans les Soumissions, « Accorder une tentative » en ajoute une
  à un étudiant (`grantQuizAttempt`, table `quiz_extra_attempts`) :
  indispensable, car un quiz non réussi bloque l'étape de la feuille de
  route. Avec une limite, l'option « Masquer la correction »
  (`quiz.hideCorrections`) ne montre que le score tant que l'étudiant n'a ni
  réussi ni épuisé ses tentatives, à la soumission comme dans l'historique
  (`canSeeCorrections`, `lib/quiz-attempts.ts`).
- **Score et seuil** — `quiz.passingScore` (0-100, défaut 80) est un seuil en
  pourcentage des points. `getQuizScores()` (`lib/db/queries/quiz-tentatives.ts`,
  résumé par `summarizeAttempts`) calcule le meilleur score obtenu par un
  utilisateur sur un quiz, **parmi ses seules tentatives corrigées** (une
  copie en attente compte comme tentative, `pendingCount`, mais pas comme
  note) ; c'est ce meilleur score qui est comparé au seuil
  (`isPassingTentative`, `lib/quiz-attempts.ts`), aussi bien pour l'affichage
  (`quiz-item.tsx`) que pour terminer une étape de la [feuille de
  route](#feuille-de-route). Les scores s'affichent au demi-point, à la
  française (`formatScore`, `lib/quiz-grading.ts`).
- **Historique (élève)** — `/compte` liste chaque quiz tenté (meilleur score,
  nombre de tentatives) et renvoie vers `/quiz/[id]/historique`, qui liste
  chronologiquement les tentatives (`getTentativesForQuiz`). Chaque tentative
  ouvre `/quiz/[id]/historique/[tentativeId]` : le détail complet (score,
  correction question par question) via `getTentativeDetail`, le tout scopé
  à l'utilisateur connecté. La correction est rendue par le composant partagé
  `QuizCorrections`, réutilisé aussi juste après la soumission dans
  `quiz-attempt.tsx`.
- **Soumissions (contributeur/admin)** — `/dashboard/quiz/[id]/soumissions`
  affiche, pour un quiz donné : tentatives totales, étudiants distincts,
  score moyen, taux de réussite, et un taux de réussite par question
  (`getQuizQuestionStats`) recalculé depuis les `is_correct` actuels —
  contrairement au `score` stocké sur la tentative (figé au moment du
  passage), ce taux par question reflète toujours le contenu actuel du quiz,
  donc peut diverger si les choix ont été modifiés après coup.
  `getQuizSubmissionStats` regroupe aussi les tentatives par étudiant (une
  ligne par élève avec son meilleur score et la date de sa dernière
  tentative, via `QuizSubmissionsTable`) ; cliquer une ligne ouvre un modal
  listant toutes ses tentatives. C'est la vue « Toutes les soumissions »,
  toutes classes confondues (utile aux Éditeurs, qui n'ont pas accès aux
  classes, et pour les comptes hors classe).
- **Soumissions d'une classe (admin)** — dans l'onglet Suivi d'une classe,
  « Par quiz » (`class-quiz-progress-table.tsx`, calcul pur
  `buildClassQuizProgress` dans `lib/class-progress.ts`) liste les quiz
  débloqués : réussi sur l'effectif, pas tenté, moyenne des meilleurs
  scores, bloqués. Chaque quiz ouvre `/dashboard/classes/[id]/quiz/[quizId]`
  (`notFound()` s'il n'est pas débloqué pour la classe) : les mêmes
  statistiques, les étudiants de la classe — y compris ceux qui n'ont pas
  tenté le quiz — avec « Accorder une tentative », et la réussite par
  question limitée à la classe (`getQuizSubmissionStats` et
  `getQuizQuestionStats` acceptent une liste d'étudiants ; seules les
  questions corrigées automatiquement ont un taux de réussite). Le suivi
  s'ouvre toujours sur « Par étudiant ». Pour une évaluation orale, la page
  liste chaque élève avec sa meilleure note et « Noter » / « Nouvelle
  session ».

### Copies et corrections

Une tentative d'un quiz écrit qui contient une **réponse libre** est
enregistrée `a_corriger` (`quiz_tentatives.status`) : `score` ne compte que
la partie corrigée automatiquement, et le texte de chaque réponse libre est
gardé dans `quiz_reponses_notees` (`answer`, `points` à null).

- **Côté élève** — la réponse libre est une zone de texte
  (`quiz-attempt.tsx`). Après « Valider », la carte « Copie envoyée »
  remplace le score ; la page du quiz dit « Ta copie est en cours de
  correction » et ne propose pas de nouvelle tentative tant qu'elle n'est
  pas notée (`submitQuizAttempt` la refuse aussi). La copie compte dans la
  limite de tentatives. Une fois notée, l'historique montre la note, le
  commentaire général et, par question, la réponse, les points, le
  commentaire et le corrigé (`QuizCorrections`). Le corrigé et les bonnes
  réponses ne sont jamais envoyés avant la correction.
- **File de correction (admin)** — `/dashboard/corrections` (lien
  « Corrections » de la sidebar admin, avec une pastille du nombre de copies,
  `countPendingCopies`) liste les copies `a_corriger`, les plus anciennes
  d'abord, filtrables par classe (`?classe=`). `/dashboard/corrections/[id]`
  résume la partie automatique puis, pour chaque réponse libre : énoncé,
  corrigé, réponse, note (0 au barème, au demi-point) et commentaire, plus un
  commentaire général. « Valider la copie » (`gradeCopy`,
  `lib/actions/quiz-corrections.ts`, réservé à l'admin, verrou par copie)
  ajoute les points à `score`, passe la tentative `corrigee` (`graded_by`,
  `graded_at`, `comment`) puis délivre le certificat si c'était la dernière
  évaluation de la thématique (`syncCertificatesForStudent`). Une copie déjà
  corrigée s'affiche telle que l'élève la voit.
- Les copies à corriger apparaissent aussi dans l'**À traiter** de
  l'accueil du dashboard (« N copies à corriger ») et de la fiche élève
  (« Corriger »), et dans les soumissions (« À corriger », « Corriger la
  copie »). Une copie en attente n'est ni réussie, ni ratée, ni bloquante
  dans le suivi de classe (`pending` dans `lib/class-progress.ts`).

### Évaluations orales

Un quiz au format `oral` (« Évaluation orale ») se passe hors plateforme. Il se note
avec une **grille** de critères (`critere_oral`, avec barème et
descriptif, montrés à l'élève). Chaque critère peut porter les **questions**
que l'admin posera pour l'évaluer (`quiz_questions.preparation`, texte
libre avec les réponses attendues), jamais montrées à l'élève : les
requêtes publiques ne lisent pas la colonne (`getQuizForAttempt` choisit
ses colonnes, `buildCorrections` ne la recopie pas).

- **Côté élève** — `/quiz/[id]` montre les consignes (description du quiz),
  la grille et le seuil, et « Cette évaluation se passe avec ton
  enseignant » tant qu'il n'est pas réussi ; aucune soumission possible
  (`submitQuizAttempt` refuse). Les sessions notées apparaissent dans
  l'historique avec la grille et le commentaire.
- **Noter (admin)** — `/dashboard/classes/[id]/quiz/[quizId]/oral/[userId]`
  (depuis la page du quiz pour la classe, la fiche élève ou « À
  surveiller ») : les consignes, puis la grille, chaque critère avec ses
  questions au-dessus de sa note, un commentaire général, et l'historique des sessions. « Enregistrer la note »
  (`recordOralSession`) crée une **session** (tentative `corrigee`) avec une
  ligne `quiz_reponses_notees` par critère (points, commentaire) ; l'élève
  doit voir l'évaluation. Repasser l'oral, sur décision
  de l'admin, crée une nouvelle session ; la meilleure compte.
- Une session saisie par l'admin n'est pas une activité de l'élève : elle ne
  compte pas dans la dernière activité (`byStudent`). Un oral n'est jamais
  « bloqué » ni « peu réussi » ; tant qu'il n'est pas réussi, il figure dans
  « Évaluations orales à noter » (`oralsToGrade`, accueil du dashboard) et
  dans l'À traiter de la fiche élève.

## Certificats

Un étudiant reçoit un **certificat** pour chaque thématique validée : la
même règle que l'étape « Terminé » de la [feuille de route](#feuille-de-route)
(tout le contenu publié débloqué, toutes les leçons lues, toutes les
évaluations réussies). Chaque évaluation programmée dans la thématique —
quiz, copie corrigée, évaluation orale — doit atteindre **son** seuil : une
évaluation sous son seuil bloque le certificat, quelle que soit la moyenne.
Une copie en attente ou un oral pas encore noté laisse la thématique en
cours. Le certificat ne porte ni note ni mention : il atteste que tout a été
validé.

- **Émission** — `issueCertificates` (`lib/db/queries/certificates.ts`)
  crée une ligne `certificates` par thématique terminée qui n'en a pas
  encore. Elle tourne dans `markRessourceCompleted` et `submitQuizAttempt`
  (via `syncCertificates`, quand une leçon lue ou un premier quiz réussi
  termine la thématique : la date est celle de la validation), dans
  `gradeCopy` et `recordOralSession` pour l'élève noté
  (`syncCertificatesForStudent`), et sur
  l'accueil et `/compte`, pour rattraper une thématique terminée sans action
  de l'étudiant (l'enseignant a retiré la dernière leçon qui restait). Le
  staff n'a pas de feuille de route, donc pas de certificat.
- **Acquis** — un certificat n'est jamais retiré : si l'enseignant ajoute
  ensuite une leçon ou un quiz, l'étape repasse « en cours » mais le
  certificat reste. Les titres (thématique, cours) et la
  liste des leçons lues et des évaluations réussies sont figés à l'émission ;
  supprimer la thématique garde le certificat (`thematique_id` passe à
  null). Seul le nom du titulaire est lu dans son profil, pour qu'une faute
  corrigée se reflète partout.
- **Numéro** — `TAA-XXXX-XXXX`, tiré au hasard (`generateCertificateCode`,
  `lib/certificates.ts`, même alphabet sans ambiguïté que les codes
  d'invitation) : on ne peut pas parcourir les certificats des autres.
- **Page publique** — `/certificats/[numéro]`, ouverte sans compte (absente
  de `PROTECTED_PREFIXES` dans `proxy.ts`) mais jamais indexée (`noindex`).
  Elle montre le certificat (`certificate-document.tsx` : bandeau aux logos
  de Taalib et de Bayān, motif, signature du fondateur (« M. Ahmad », puis « Ahmad, Fondateur Bayān »
  en écriture manuscrite stylisée, Herr Von Muellerhoff avec des lettres
  légèrement désalignées, et non sa vraie
  signature puisque la page est publique), sceau, QR code vers la page,
  en paysage A4, et en portrait sous 36rem de large pour rester lisible sur
  téléphone ; chaque version est en unités de conteneur et garde sa mise en
  page à toutes les largeurs), un bouton « Copier le lien », la liste de ce qui a été
  validé et la mention « ni diplôme reconnu par l'État, ni ijāza ». Un
  numéro inconnu, ou un titulaire sans nom, répond « Certificat
  introuvable » (`notFound()` : comme les autres pages qui streament, la
  réponse reste un 200, marqué `noindex`). Pas de PDF pour l'instant : le lien est la preuve.
  L'adresse imprimée et le QR code viennent de `NEXT_PUBLIC_SITE_URL`.
- **Accès** — sur la feuille de route, une étape validée porte « Voir le
  certificat » ; la page de la thématique, un encart « Thématique validée »
  avec « Voir mon certificat » ; `/compte`, l'onglet Certificats. Côté admin, la fiche élève liste ses
  certificats (thématique, date, lien vers la page publique). Sans nom,
  `/compte` invite à l'ajouter et ne propose pas encore les liens.
- Le logo Bayān (`public/brand/bayan-mark-*.png`) vient de bayanun.com.

## Feuille de route

L'accueil d'un étudiant est sa **feuille de route**, générée
automatiquement à partir de ses classes (`getStudentRoadmap` dans
`lib/db/queries/roadmap.ts`, rendue par `roadmap-track.tsx`) : les cours de
ses classes, dans l'ordre choisi sur la page de la classe (glisser-déposer,
`class_cours.order_index`), puis les thématiques de chaque cours dans l'ordre
du dashboard. Rien n'est saisi à la main : ajouter une thématique à un cours
l'ajoute à la feuille de route de toutes les classes qui le suivent. Un cours
suivi par deux classes de l'étudiant n'apparaît qu'une fois.

Chaque étape (une thématique) a un état :

- `upcoming` (« À venir », sablier, sans lien) : rien n'y est encore débloqué
  pour sa classe ;
- `completed` (« Terminé ») : tout son contenu publié est débloqué, toutes
  ses leçons sont lues et tous ses quiz réussis (meilleur score ≥
  `passingScore`) ;
- `active` sinon, avec un anneau de progression et « x/y leçons » qui
  comptent **toutes** les leçons publiées de l'étape, débloquées ou non :
  l'étudiant voit ce qui lui reste.

Sous le titre de chaque cours, `course-progress.tsx` résume l'avancement :
barre de progression sur toutes les leçons du cours, « x/y leçons · a/b
étapes terminées » et, quand toutes les étapes sont terminées, le badge
« Cours terminé ».

En haut de la page, une liste dépliable **« À faire »** (`todo-list.tsx`,
élément `<details>` natif) récapitule tout ce que l'étudiant a à faire.
Fermée, elle tient en une ligne : « À faire · 3 leçons et 1 quiz », avec le
nombre de nouveautés. Elle est ouverte d'office quand il y a du nouveau.
Ouverte, elle montre une ligne par thématique, dans l'ordre de la feuille
de route (plusieurs cours peuvent avancer en parallèle) : le titre de la
thématique et son cours, ce qu'il y reste à faire (« 9 leçons · 8
nouveaux ») et l'élément suivant. Toute la ligne mène à cet élément
(« Continuer », ou « Passer le quiz »). Débloquer une sourate entière
n'ajoute donc qu'une ligne. Sont comptés :

- chaque leçon débloquée et pas encore lue ;
- chaque quiz débloqué et pas encore réussi, mais seulement une fois toutes
  les leçons ouvertes de sa thématique lues.

Si tout ce qui est ouvert est fait, la ligne affiche « Tu es à jour ».

Un élément débloqué depuis moins de 7 jours (`NEW_FOR_DAYS`) et pas encore
fait est signalé **« Nouveau »**. Le résumé « À faire » compte les
nouveautés en toutes lettres, et chaque thématique qui en contient porte
une petite pastille carrée qui pulse trois fois. Sur la feuille de route, le carré
numéroté de son étape passe à la couleur principale et un halo pulse trois
fois à l'arrivée (rien si l'étudiant a demandé moins d'animations). La date
retenue est celle du plus ancien déblocage pour les classes de l'étudiant
(`getUnlockDates`), et le signal disparaît dès que la leçon est lue ou le
quiz réussi.

Le seul verrou est le déblocage par l'enseignant : il n'y a plus de
verrouillage d'une étape par le quiz de la précédente. Le staff, qui
n'appartient à aucune classe, voit à la place la liste des cours.

Cette feuille de route remplace les anciens **parcours** (chemins saisis à
la main dans le dashboard), supprimés avec leurs tables par
`0028_class_roadmap_drop_parcours.sql`.

## Recherche

`lib/actions/search.ts` + `lib/db/queries/search.ts` : recherche texte
(`ilike`) tous azimuts sur cours/thématiques/ressources/hadiths/séances en une
seule fonction `searchCatalogue()`, avec filtres optionnels par type
d'entité et par type de ressource (`lib/search-types.ts` définit
`ALL_ENTITY_TYPES` / `ALL_RESSOURCE_TYPES`, la source de vérité pour les
valeurs possibles). UI : `search-command.tsx` (palette de commande, cmdk, ⌘K) +
`/recherche` (page dédiée ; sur mobile, la loupe de l'en-tête y mène, la
barre du bas n'ayant pas d'onglet Recherche). La palette désactive le filtrage intégré de cmdk
(`shouldFilter={false}`) : le serveur filtre déjà, et un second filtrage
masquerait des résultats trouvés via la description. Limites connues : la
recherche est sensible aux accents (« priere » ne trouve pas « prière ») et ne
normalise pas l'arabe.

## Lecteur du Coran

Accessible à tous (même sans compte) sur `/coran`, indépendant du reste du contenu (pas de
lien avec `cours`/`thematiques` en base — c'est un module autonome branché
sur l'API externe Quran Foundation).

- **Données** — `lib/quran/client.ts` s'authentifie en OAuth2
  client-credentials auprès de `oauth2.quran.foundation`, puis interroge
  `apis.quran.foundation/content/api/v4`. Les routes internes
  `api/quran/pages/[page]`, `api/quran/chapter-audio/[chapter]`,
  `api/quran/verse-audio/[chapter]`, `api/quran/verse-timings/[chapter]`,
  `api/quran/recitations` exposent ces données au client sans jamais lui
  donner les credentials (`QURAN_CLIENT_ID`/`SECRET` restent server-only).
- **Rapidité du lecteur** — la page d'un verset est connue sans appel
  réseau : `lib/quran/page-starts.ts` donne le premier verset de chacune des
  604 pages (table générée une fois depuis `verses/by_page`, la pagination
  qu'affiche le lecteur) et `getVersePageNumber` (`lib/quran/verse-page.ts`)
  en déduit la page. Le texte d'une page et sa police QCF sont demandés en
  même temps, la page suivante est préchargée dès que la dernière s'affiche,
  et `api/quran/pages/[page]` est mis en cache (navigateur une semaine, CDN
  Vercel un an) : le texte du Coran ne change pas.
- **Page qui n'arrive pas** — une requête de page abandonne au bout de 15 s.
  Après un échec (réseau coupé, PWA rouverte, API en erreur), le lecteur
  affiche « La page n'a pas pu être chargée » avec un bouton « Réessayer
  maintenant », et réessaie seul : 2 s, 4 s… jusqu'à 30 s d'écart, et tout
  de suite quand le réseau revient ou que l'app repasse au premier plan.
  Côté serveur, un 401 de l'API Quran Foundation fait redemander un jeton
  et rejouer la requête une fois.
- **Rendu mushaf** — `components/public/quran-reader.tsx` reconstitue une
  page de mushaf authentique (pagination fixe façon Coran papier, pas un flux
  continu), avec la police QCF officielle (`lib/quran/qcf-font.ts`, une
  police par page servie en woff2 par le CDN de Quran Foundation) pour un
  rendu du texte arabe fidèle glyphe par glyphe.
- **Affichage** — « Lecture » (pages du mushaf, par défaut) ou « Ayah par
  ayah » (chaque verset suivi de sa traduction française). Le choix est
  retenu dans le `localStorage` (`deenshare:quran-view-mode`).
- **Taille du texte** — réglée avec les boutons − / + et retenue dans le
  `localStorage` (`deenshare:quran-font-size-rem`). Sans choix enregistré,
  elle part de 2.25rem sur ordinateur et de 1.5rem sur mobile (moins de
  640 px). Une ligne de mushaf ne passe jamais à la ligne : en mode Lecture,
  `useFitToWidth` mesure la ligne la plus large une fois les polices
  chargées et réduit la taille juste assez pour qu'elle tienne dans la
  colonne (la taille choisie devient un maximum). La mesure est refaite si
  la largeur change, par exemple en tournant le téléphone.
- **Tajweed** — coloration des règles de tajweed directement dans le texte
  rendu, avec une légende (`tajweed-legend.tsx`) expliquant chaque couleur.
- **Audio** — lecture de récitation par chapitre (`quran-audio-player.tsx`,
  affiché en barre plein écran fixée en bas de l'écran), liste de
  récitateurs disponibles via `api/quran/recitations`. Pendant la lecture, le
  verset puis le mot en cours de récitation sont surlignés dans le texte
  (`audioPlayer.activeWordPosition`) : `api/quran/verse-audio` expose les
  `segments` (triplets position/timestamp de début/fin) fournis par l'API
  Quran Foundation pour chaque verset, comparés au temps de lecture courant.
- **Navigation** — un bouton « sourate · verset » ouvre un tiroir
  (`quran-navigator.tsx`) : recherche de sourate par nom (translittéré,
  français ou arabe) ou numéro (`lib/quran/chapter-search.ts`), liste des
  114 sourates et grille des versets de la sourate en cours. Choisir une
  sourate y mène tout de suite, choisir un verset y mène et ferme le
  tiroir. Pour un utilisateur connecté, une pastille marque les sourates
  commencées (verte si toutes maîtrisées) et chaque verset prend la couleur
  de son statut de mémorisation. Tiroir à gauche avec les deux colonnes
  côte à côte sur desktop ; depuis le bas en deux étapes sur mobile.
  Navigation page suivante/précédente en gardant la continuité de lecture. La dernière page/sourate lue est mémorisée dans le
  `localStorage` du navigateur (pas en base) et reprise automatiquement à
  l'ouverture de `/coran` sans paramètre d'URL explicite.
- **Réglages sur mobile** — sous `md`, la barre collée en haut ne garde que
  le bouton de navigation et un bouton « Réglages de lecture » : affichage,
  taille du texte, tajwid (avec sa légende), progression de mémorisation
  avec « Voir mon parcours », et mode Zen passent dans un tiroir ouvert
  par le bas (`quran-reader-settings.tsx`). La progression reste visible
  sous la barre en un simple trait. Sur desktop, la barre est inchangée.
- **Mode Zen** — bascule plein écran (`ZenDialog`, `@base-ui/react/dialog`)
  qui masque tout sauf le texte et une barre minimale (retour, audio) ; l'état
  activé/désactivé est persisté en `localStorage` (`deenshare:quran-zen-mode`)
  et partagé entre les instances du lecteur ouvertes dans plusieurs onglets
  via `useSyncExternalStore`.

Chaque élève a un **suivi de mémorisation** verset par verset — statut
`en_cours`, `à renforcer` ou `maîtrisé` (table `quran_memorization`, voir
[`database.md`](./database.md)). C'est un module *séparé* de la progression
de cours (`ressource_progress`) : il ne concerne que le Coran et n'a aucun
lien avec `cours`/`thematiques`.

**Le suivi est tenu par l'admin, pas par l'élève.** Les élèves ne
remplissaient pas leur suivi eux-mêmes ; désormais l'admin le met à jour
après chaque récitation, et l'élève ne fait que le lire. Les statuts saisis
avant ce changement par les élèves sont conservés comme point de départ.

- **Mode marquage (admin)** — dans `/coran`, un admin voit le bouton
  « Marquer une récitation » (`components/recitation/recitation-student-picker.tsx`,
  rendu seulement si le rôle est `admin`, décidé côté serveur). Choisir un
  élève ouvre `/coran?eleve=<id>` : le lecteur affiche alors le suivi de cet
  élève, avec un bandeau « Tu marques pour : … » et un panneau
  (`recitation-marker.tsx`, à droite sur ordinateur, en bas sur téléphone)
  qui suit la sourate affichée. On y touche un premier puis un dernier
  verset sur la carte des versets pour choisir une plage, puis on applique
  un statut (`setVersesStatus`, un seul upsert pour toute la plage). La fiche
  élève du dashboard a un lien « Marquer une récitation » vers ce mode ;
  en retour, à côté de la barre de progression du lecteur, « Fiche de
  l'élève » ramène à cette fiche (sa classe en cours, sinon la dernière
  terminée ; pas de lien s'il n'a jamais eu de classe) au lieu de
  « Voir mon parcours ».
- **Remarques de récitation** — table `recitation_remarks`. Une remarque vise
  la sourate entière, une plage de versets, un verset, ou un **mot précis**
  (toucher un mot dans le lecteur en mode marquage). Une remarque sur un mot
  passe le verset « à renforcer » (`addRemark`, même transaction). L'admin
  peut modifier, supprimer et marquer une remarque « réglée » (ou la
  rouvrir). L'élève ne peut pas répondre. Le statut reste au niveau du
  verset : seules les remarques descendent au mot, pour ne pas toucher aux
  calculs de progression.
- **Côté élève** — le lecteur est en lecture seule : couleurs de statut, et
  mots (ou versets) visés par une remarque ouverte soulignés en pointillés ;
  les toucher ouvre la remarque. Le texte reste neutre (« Remarque de
  récitation ») : rien n'indique qui l'a écrite ni le rôle de l'auteur.
- **Vue d'ensemble** — `/memorisation` (`memorization-workspace.tsx`) tient
  sur une colonne, pensée d'abord pour le téléphone, répartie en trois
  onglets (`memorization-tabs.tsx`, l'onglet ouvert suit `?onglet=juz` ou
  `?onglet=sourates`, comme sur `/compte`). **Aperçu**, ouvert par défaut,
  regroupe les blocs 1 à 3 ; **Juz** le bloc 4 ; **Sourates** le bloc 5 :
  1. le pourcentage du Qur'an maîtrisé avec la **carte du Qur'an** et le
     nombre de versets de chaque statut (`MemorizationOverview`), suivi de
     la même carte zoomée sur le **juz en cours** (voir plus bas) ;
  2. le panneau **Remarques de récitation** (`recitation-remarks-panel.tsx` :
     regroupées par sourate, nom de la sourate une seule fois, puis pour
     chaque remarque le passage visé en étiquette cliquable vers le lecteur,
     la date courte et le texte, avec un filet rouge à gauche ; les réglées,
     filet gris, repliées en bas). Même mise en forme pour les remarques
     ouvertes de la fiche élève (`remark-groups.tsx`) ;
  3. trois courtes listes de sourates : à renforcer, proches de la
     maîtrise, reprise récente (`MemorizationShortlists`), une carte par
     ligne ;
  4. la grille **Juz et hizb** (trois juz par ligne sur téléphone) ;
  5. toutes les sourates (`memorization-summary.tsx`), de la sourate 114
     à la sourate 1 par défaut (on mémorise souvent en partant de la fin,
     ces sourates apparaissent donc en premier), triable par
     sourate, statut, versets maîtrisés ou pourcentage ; la colonne Statut
     est masquée sur téléphone.

  **Carte du Qur'an** (`quran-map-bar.tsx`, calcul dans
  `lib/quran/quran-map.ts`) : une seule barre lue de droite à gauche comme
  le mushaf, Al-Fatiha à droite et An-Nas à gauche, où chaque verset occupe
  sa place au prorata de ses mots, coloré selon son statut. Des traits fins
  séparent les 30 juz, numérotés dessous (seulement 1, 5, 10… 30 sur
  téléphone) ; survoler un juz donne son pourcentage, cliquer ouvre le
  lecteur à son début. Une plage d'un seul verset fait au moins 2 px, et
  « à renforcer » est dessiné par-dessus. **Juz en cours** (`JuzMapCard`) :
  la même barre limitée au juz du dernier verset marqué (`currentJuz`, juz
  30 par défaut, comme la carte de `/compte`), découpée par sourate (numéro
  sous la barre quand elle a la place, nom au survol, clic vers son premier
  verset du juz), avec un trait plus marqué entre les deux hizb : un
  objectif proche qui avance à chaque récitation.

  La fiche élève du dashboard reprend les blocs 1 et 3 dans sa colonne
  Mémorisation (`student-memorization-column.tsx`), sans la grille des juz,
  que les deux cartes remplacent ; leurs liens y ouvrent le lecteur en mode
  marquage pour l'élève. Pas d'anneau ni de donut : avec des bouts
  arrondis, une part minuscule y prenait la taille d'un point épais. `memorization-progress-bar.tsx` affiche une frise
  verset-par-verset (une cellule = un verset) réutilisée dans le lecteur et
  sur cette page.

### Calcul de la progression

Le pourcentage par sourate compte les **versets** maîtrisés. Partout
ailleurs (Qur'an entier, juz, hizb, carte de `/compte`, menu du compte,
suivi de classe), la progression est **au prorata des mots** : chaque verset
suivi pèse son nombre exact de mots (`lib/quran/sections.ts`,
`computeQuranProgress`). Un juz ou un hizb est **terminé** quand tous ses
versets sont maîtrisés.

Le nombre de mots de chaque verset et le premier verset des 60 hizb sont
dans `lib/quran/quran-structure.ts`, généré une fois depuis l'API Quran
Foundation par `scripts/fetch-quran-structure.ts` (le juz n regroupe les
hizb 2n − 1 et 2n). La grille Juz et hizb va du juz 30 (Amma) au juz 1 ;
chaque carte renvoie au début du juz dans le lecteur.

### Pas de révision planifiée

Il n'y a pas de rappel ni de révision planifiée par l'app : le statut
`a_renforcer` est un simple repère posé après une récitation,
repris dans la liste « À renforcer » du tableau de bord de `/memorisation`.
La révision espacée verset par verset (boîtes de Leitner, page
`/memorisation/revision`, cloche du header) a été retirée : elle demandait à
l'élève de déclarer chaque jour ce qu'il savait, ce qui était trop lourd. La
révision se fait avec l'enseignant, qui reporte le résultat de chaque
récitation dans le mode marquage décrit plus haut.

C'est le module le plus complexe du repo en volume de code (plus de 1200
lignes pour le seul composant `quran-reader.tsx`) — à isoler mentalement du
reste pour la partie lecture/audio : elle ne touche ni Drizzle ni Supabase,
seulement l'API Quran Foundation. Seuls la mémorisation (statuts par verset)
et les remarques de récitation passent par la base applicative.

## Classes

Une classe (`classes`) regroupe des étudiants du programme (`class_members`)
et suit des cours (`class_cours`) dont l'enseignant débloque les ressources
et les quiz au fil des semaines (`class_ressource_unlocks`,
`class_quiz_unlocks`). Elle ne possède aucun contenu : elle
pointe vers des cours du catalogue, comme une séance. C'est
elle qui détermine ce qu'un étudiant voit, voir
[Accès au contenu](#accès-au-contenu).

- **Gestion réservée aux admins** — `/dashboard/classes` (lien de la sidebar
  visible des seuls admins, pages en `notFound()` sinon) et
  `lib/actions/classes.ts` (`requireAdmin()` partout). Les contributeurs
  gèrent le contenu, pas les listes d'étudiants.
- **Ajout manuel** — `addClassMember` cherche un profil par e-mail
  (insensible à la casse). L'étudiant doit donc s'être connecté au moins une
  fois ; sinon l'action renvoie une erreur qui l'oriente vers le code
  d'invitation. Ajouter un ancien élève le réintègre.
- **Départ d'un étudiant** — deux façons, aucune ne supprime son compte ni
  sa progression :
  - **Retirer** (`removeClassMember`) supprime l'inscription : l'étudiant
    perd tout le contenu de la classe.
  - **Terminer** (`finishClassMember`) renseigne `left_at` : l'étudiant
    devient **ancien élève** et garde ce qui était débloqué avant cette
    date (déblocages datés par `unlocked_at`), sans les déblocages
    suivants. Il apparaît dans « Anciens élèves » sur la page de la classe,
    ne compte plus dans l'effectif, et peut être réintégré
    (`reinstateClassMember`). Refermer un élément après son départ le lui
    retire aussi.
- **Code d'invitation** — chaque classe reçoit à sa création un code de 8
  caractères (`lib/class-invite.ts`, alphabet sans 0/O ni 1/I/L pour pouvoir
  le dicter). Depuis la page de la classe, l'admin copie le lien
  `/rejoindre/[code]`, génère un nouveau code (l'ancien cesse de
  fonctionner) ou ferme les inscriptions (`invite_enabled`).
- **Cours et déblocage** — sur la page de la classe, l'admin ajoute des cours
  (`addClassCours`), puis débloque leur contenu **ressource par ressource**
  (et quiz par quiz) : une thématique peut s'étaler sur plusieurs mois, on
  ouvre en général une ressource par semaine. Pour chaque thématique :
  « Débloquer la suivante » (`unlockNextRessource`, la première ressource
  verrouillée dans l'ordre du dashboard), « Tout débloquer »
  (`unlockAllInThematique`, ressources et quiz), ou le cadenas d'un élément
  (`setRessourceUnlocked`, `setQuizUnlocked`) pour ouvrir ou refermer.
  Dans l'onglet Cours, les thématiques sont toutes repliées ; celle en cours
  de déblocage (une partie seulement est ouverte) porte un badge « En
  cours ».
  - Seuls les éléments **publiés** d'un cours suivi par la classe se
    débloquent ; un brouillon publié plus tard arrive verrouillé.
  - Une thématique sera visible pour la classe dès qu'un de ses éléments est
    débloqué ; ses **hadiths** suivent la thématique, sans déblocage propre.
  - Les déblocages sont propres à chaque classe : un même cours peut être
    suivi par plusieurs classes à des rythmes différents.
  - Retirer un cours (`removeClassCours`) efface ses déblocages pour cette
    classe : le remettre repart d'un cours entièrement verrouillé.
- **Suivi des étudiants** — sur la page de la classe, un tableau
  (`class-progress-table.tsx`, données de `getClassProgress` dans
  `lib/db/queries/class-progress.ts`, calcul pur dans `lib/class-progress.ts`)
  donne pour chaque étudiant :
  - **Leçons** : ressources lues parmi celles débloquées pour la classe
    (publiées, d'un cours encore suivi), pas sur tout le cours ;
  - **Quiz** : quiz réussis (meilleure tentative ≥ seuil du quiz) parmi ceux
    débloqués, moyenne des meilleurs scores des quiz tentés, et « N bloqués »
    en rouge pour les quiz pas réussis dont l'étudiant a épuisé les
    tentatives ;
  - **Coran** : pourcentage mémorisé, même calcul que `/memorisation` (au
    prorata des mots de chaque verset), et versets à renforcer ; c'est la mémorisation
    globale de l'étudiant, pas propre à la classe ;
  - **Dernière activité** : la plus récente entre une leçon lue et un quiz
    passé, toutes classes confondues ; signalée au-delà de 7 jours
    (`INACTIVE_AFTER_DAYS`) ou en l'absence d'activité. Les versets marqués
    et les sessions d'évaluation orale n'y comptent pas : c'est l'admin qui
    les saisit, ce n'est pas une action de l'étudiant.
  Tri par colonne, les moins avancés en leçons d'abord. Les anciens élèves
  sont repliés à part et jugés sur ce qui était débloqué avant leur départ.
  Réservé à l'admin, comme le reste de la page.
  - **À surveiller (accueil du dashboard)** — les mêmes données résumées
    pour toutes les classes (`getClassesWatchlist`, calcul pur
    `buildClassWatchlist`, affichage `class-watchlist.tsx`), seulement les
    classes qui ont quelque chose à signaler, et sans les anciens élèves :
    les étudiants bloqués sur un quiz, avec « Accorder une tentative » sur
    place ; les évaluations orales à noter (débloquées, pas encore réussies),
    vers la page de notation ; les quiz peu réussis (au moins 2 étudiants l'ont tenté
    — `STRUGGLING_MIN_ATTEMPTED` — et moins de la moitié l'a réussi), qui
    ouvrent la page du quiz pour la classe ; les étudiants inactifs depuis
    plus de 7 jours, les plus anciens d'abord. Un nouvel inscrit n'est
    signalé qu'après 7 jours sans activité depuis son arrivée. Cinq lignes au
    plus par groupe, le reste renvoie au suivi de la classe.
  - **Détail d'un étudiant** — le nom ouvre
    `/dashboard/classes/[id]/etudiants/[userId]` (`notFound()` si l'étudiant
    n'est pas membre de la classe, actif ou ancien) : ses coordonnées
    (téléphone au format international, date de naissance avec l'âge,
    adresse), « Marquer une récitation » en haut, les mêmes chiffres en
    cartes, puis un bloc **À traiter** qui n'apparaît que s'il y a quelque
    chose à faire : copies à corriger (« Corriger »), évaluations orales
    à noter (« Noter »), quiz bloqués (raté, sans tentative restante) avec
    « Accorder une tentative » (`grant-attempt-button.tsx`), inactivité,
    versets à renforcer et remarques ouvertes. Vient ensuite le bloc
    **Certificats** de l'élève. Pensée pour faire le point
    d'un coup d'œil sur ordinateur, la suite tient sur deux colonnes
    (empilées sur un écran étroit) :
    - **Cours** : un bloc par cours, ouvert par défaut et repliable, avec
      son résumé (leçons lues, quiz réussis, en rouge si un quiz est raté,
      coche quand tout est fait). Déplié : ce que l'étudiant voit de la
      classe (leçons lues avec leur date ou « à lire », quiz avec le meilleur
      score et le nombre de tentatives ou « pas tenté »).
    - **Mémorisation** : aperçu avec la carte du Qur'an, carte du juz en
      cours, remarques ouvertes et listes courtes ; chaque lien ouvre le lecteur en mode marquage pour cet
      élève (`/coran?eleve=…&sourate=…`).
- **Rejoindre** — `/rejoindre` (saisie du code, aussi deuxième étape de
  l'inscription avec `?bienvenue=1`) et `/rejoindre/[code]`. Le
  code est normalisé (majuscules, sans espaces ni tirets). Un visiteur non
  connecté est envoyé vers `/login?next=/rejoindre/CODE` et revient sur la
  page après connexion (et après l'onboarding pour un nouveau compte). L'inscription se fait par un bouton (`joinClass`,
  `lib/actions/class-join.ts`), jamais au simple chargement de la page ; elle
  est ouverte à tout utilisateur connecté et idempotente ; un ancien élève
  qui la rejoint de nouveau redevient membre actif (fermer les inscriptions
  l'en empêche).

## Accès au contenu

Le catalogue est **réservé aux étudiants du programme Bayān**. Seuls `/coran`,
`/login` et `/rejoindre` sont ouverts sans compte ; l'accueil renvoie un
visiteur sur `/login`.

- **Staff** (`admin`, `contributor`) : voit tout, comme avant.
- **Étudiant** (`viewer`) : ne voit que ce qui est débloqué pour l'une de ses
  classes (`lib/auth/content-access.ts` → `getContentAccess()`, calculé une
  fois par requête). Concrètement :
  - les **cours** suivis par ses classes, même si rien n'y est encore
    débloqué (« Le contenu de ce cours sera débloqué au fil des séances ») ;
  - les **ressources** et **quiz** publiés et débloqués ;
  - une **thématique** dès qu'un de ses éléments est débloqué, avec ses
    **hadiths** ;
  - le **programme complet** de ses cours, pour voir ce qui lui reste : la
    page d'un cours liste toutes ses thématiques (celles où rien n'est
    débloqué en « À venir », sans lien), et la page d'une thématique toutes
    ses leçons et quiz publiés (les verrouillés en « À venir », sans lien).
    D'un élément verrouillé, seuls le **titre** et le **type** partent vers
    le navigateur, jamais son contenu. Les cartes de leçon n'affichent
    d'ailleurs plus d'aperçu du texte. Le « À venir » n'apparaît que pour un
    cours d'une **classe active** (`showsUpcoming`, via
    `access.activeCoursIds`) : un ancien élève ne voit que ce qui lui avait
    été ouvert, et les pourcentages ne comptent que cela ;
  - une **séance** si elle référence au moins une thématique ou ressource
    visible, réduite à ce qui l'est ;
  - sa **feuille de route** sur l'accueil, avec les étapes pas encore
    débloquées en « À venir », voir [Feuille de route](#feuille-de-route) ;
  - pour une classe **terminée** (ancien élève), seulement ce qui était
    débloqué avant son départ : ses cours n'apparaissent que s'il y garde
    au moins un élément, et la feuille de route n'en montre que les étapes
    débloquées, sans « À venir ».
- **Visiteur** : rien. `proxy.ts` le renvoie vers `/login?next=...`.
- **Étudiant sans classe** (ou seulement ancien élève, sans contenu
  conservé) : l'accueil l'invite à saisir un code d'invitation. Inscrit dans une classe qui ne suit encore aucun cours, il
  voit « Ta classe n'a pas encore de cours » (`access.inAnyClass`).

Tout ce qui n'est pas visible répond **404** (« Page introuvable »), titre
d'onglet compris. Seul le programme d'un cours suivi en
révèle les titres, comme décrit plus haut.
La navigation d'une ressource (« chapitre suivant », examen, sommaire du
cours) ne propose que des éléments débloqués. La recherche (`/recherche` et
⌘K) filtre en SQL selon le même accès. Les Server Actions des étudiants le
vérifient aussi : `markRessourceCompleted` refuse une ressource verrouillée,
`submitQuizAttempt` un quiz verrouillé. La progression (feuille de route, pages
cours et thématique, `/compte`) compte **toutes** les leçons publiées,
débloquées ou non.

Les helpers de filtrage sont des fonctions pures dans `lib/content-access.ts`
(`canSeeCours`, `canSeeThematique`, `canSeeRessource`, `canSeeQuiz`,
`canSeeSeance`, `visibleItems`), testées dans `content-access.test.ts`. Toute
nouvelle page ou requête qui affiche du contenu doit passer par eux.

## Utilisateurs et rôles

Voir [`auth.md`](./auth.md) pour le détail — en résumé côté modèle : chaque
utilisateur authentifié a une ligne `profiles` (créée automatiquement) avec un
`role` (`admin`/`contributor`/`viewer`) qui conditionne l'accès en écriture,
et une liste de `ressource_progress` qui trace sa lecture.

Le staff (`admin` et `contributor`) passe du site au dashboard par une
bascule « Aperçu | Dashboard » (`staff-mode-switch.tsx`), dans le header du
site et en haut de la barre latérale du dashboard. Le rôle est vérifié côté
serveur : un étudiant ne la reçoit jamais.
