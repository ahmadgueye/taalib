# Checklist de validation manuelle

Modèle réutilisable : à dérouler sur l'app locale (voir
[`development.md`](./development.md)) avant une mise en production
importante. Pour chaque ligne, noter OK / Bug / Bizarre (+ une phrase).
Tester d'abord sur **desktop**, puis une passe rapide en fenêtre étroite
(≈ 400 px) pour anticiper le mobile. Copier ce fichier (ou cocher une copie)
plutôt que d'y écrire les résultats : il doit rester vierge.

Boîte mail de test (liens magiques) : http://127.0.0.1:54324
Studio (changer un rôle dans `public.profiles`) : http://127.0.0.1:54323

## 0. Préparation
- [ ] Docker lancé, `npm run db:local:start` OK
- [ ] http://localhost:3000 s'affiche avec le contenu attendu (copie de la prod
      ou seed)

## 1. Visiteur non connecté
- [ ] `/` redirige vers `/login` (sans `?next=`), qui présente Taalib et
      s'intitule « Connexion ou inscription »
- [ ] `/cours`, `/thematiques/...`, `/ressources/...`, `/quiz/...`,
      `/hadiths`, `/seances`, `/recherche` redirigent vers
      `/login?next=...`, et on revient sur la page après connexion
- [ ] `/coran` : liste des sourates, lecture, audio (bandeau en bas), mode
      Zen, changement de récitateur
- [ ] Sourates à cheval sur deux pages : **94** (Ash-Sharh, 8 versets) s'affiche
      en entier ; 114 (une page) et 2 (nombreuses pages) se chargent bien
- [ ] `/compte`, `/memorisation`, `/dashboard` redirigent vers `/login`
- [ ] Thème clair/sombre, navigation, pied de page, page 404
- [ ] `/sitemap.xml` (accueil et `/coran` seulement) et `/robots.txt`
      répondent

## 2. Connexion
- [ ] `/login` : saisir un e-mail → message « Un lien de connexion… »
- [ ] Lien reçu dans Mailpit → arrivée sur `/bienvenue` (nouveau compte) :
      prénom, nom, téléphone, date de naissance, adresse, tous obligatoires ;
      un téléphone invalide affiche une erreur sans effacer la saisie
- [ ] Téléphone : Sénégal (+221) par défaut ; le sélecteur met en tête
      Sénégal, France, Mali, Côte d'Ivoire, Mauritanie, Gambie, Guinée ; la
      recherche trouve « cote » (Côte d'Ivoire) et « 33 » (France seule) ;
      le numéro se met en forme en tapant et s'efface sans bloquer sur les
      espaces ; taper « +33… » bascule le pays ; enregistré en
      `+221771234567` en base
- [ ] Étudiant sans classe : après le formulaire, « Dernière étape : ta
      classe » (`/rejoindre?bienvenue=1`) ; « Je n'ai pas encore de code »
      mène à l'accueil, qui redemande le code
- [ ] Étudiant déjà dans une classe : après le formulaire, retour vers la
      page demandée (ex. partir de `/memorisation`)
- [ ] Étudiant inscrit avec seulement un nom complet : renvoyé sur
      `/bienvenue` depuis l'accueil, prénom et nom pré-remplis
- [ ] Compte staff sans nom : `/bienvenue` ne demande que prénom et nom
- [ ] Fiche de l'étudiant dans le dashboard (admin) : téléphone, date de
      naissance avec l'âge, adresse
- [ ] Déconnexion puis reconnexion avec le même e-mail
- [ ] Un compte neuf est `viewer` : il n'a aucun message d'attente ni
      indication de dashboard ; `/dashboard` le renvoie vers l'accueil avec le
      toast « Bienvenue sur Taalib ! »

## 3. Apprenant connecté (rôle viewer)
Inscrire le compte dans une classe qui suit au moins un cours, et débloquer
quelques ressources et un quiz depuis `/dashboard/classes`.
- [ ] Sans classe : l'accueil propose de rejoindre une classe, `/cours` est vide
- [ ] Dans une classe qui ne suit aucun cours : « Ta classe n'a pas encore de
      cours », sans bouton « Rejoindre »
- [ ] Accueil « Ma feuille de route » : les cours de la classe dans l'ordre
      choisi sur la page de la classe, chacun avec ses thématiques ; une
      thématique sans rien de débloqué est « À venir » (sablier, pas de
      lien) ; « x/y leçons » compte toutes les leçons ; une étape tout lue,
      tout débloquée et quiz réussi passe « Terminé » ; sous chaque cours,
      barre « x/y leçons · a/b étapes terminées », et « Cours terminé » quand
      toutes les étapes le sont
- [ ] Avec classe : `/cours` (« Tes cours ») ne montre que les cours de la
      classe, dans l'ordre du programme ; chaque carte a son bandeau (nom
      arabe en ruq'a, ou première lettre), statut et nouveautés, contenu
      (thématiques, leçons, quiz), progression identique à l'accueil et
      bouton « Commencer » / « Reprendre » ; un cours sans leçon affiche « Le
      contenu s'ouvrira au fil des séances »
- [ ] Page d'un cours : toutes ses thématiques, celles sans rien de débloqué
      en « À venir » (pointillés, sablier, pas de lien) ; pourcentages sur
      toutes les leçons
- [ ] Page d'une thématique : toutes ses leçons et quiz publiés, les
      verrouillés en « À venir » sans lien (vérifier dans le code de la page
      que leur contenu n'y est pas) ; « x % » sur toutes les leçons, comme la
      feuille de route ; aucune carte de leçon n'affiche d'aperçu du texte
- [ ] Ancien élève (inscription terminée dans le dashboard) : plus aucun
      « À venir » sur les pages cours et thématique, seulement ce qui lui
      avait été ouvert, pourcentages compris
- [ ] Ouvrir l'URL d'une ressource, d'un quiz ou d'un cours non débloqué →
      « Page introuvable », titre d'onglet générique
- [ ] Sur la dernière ressource débloquée : pas de « chapitre suivant » vers
      une ressource verrouillée
- [ ] `/quiz` : uniquement les quiz débloqués ; « À faire » ouvert par
      défaut avec son compteur mis en avant, jamais tentés d'abord ;
      « Réussis » et « Échoués » (un quiz sans tentative restante y dit de
      demander une tentative à l'enseignant) ; le filtre reste dans l'URL
- [ ] Pastille orange sur « Quiz » (en-tête et barre mobile) avec le nombre
      de quiz à faire ou à retenter ; elle baisse après un quiz réussi et
      disparaît quand tout est fait ; jamais pour le staff
- [ ] Mobile : la barre du bas montre Accueil, Cours, Quiz, Qur'an, Hadiths ;
      la loupe de l'en-tête ouvre `/recherche`
- [ ] Recherche, ⌘K et `/recherche` : uniquement du contenu débloqué ; mot
      français avec accent, mot arabe, filtre par type (la recherche est
      sensible aux accents, c'est une limite connue)
- [ ] `/hadiths`, `/seances` : uniquement ce qui touche au
      contenu débloqué
- [ ] Débloquer une ressource côté enseignant → elle apparaît pour l'étudiant
      au rechargement ; la reverrouiller → elle disparaît
- [ ] Une ressource de chaque type (vidéo, PDF, lien, texte) s'affiche
- [ ] Terminer une ressource : on la marque comme terminée **en cliquant sur le
      bouton « suivant » en bas de la page** (pas de décochage)
- [ ] Progression d'un cours / d'une thématique (anneau, compteur) mise à jour
- [ ] `/compte` : progression globale cohérente ; onglets « Progression » et
      « Paramètres » (l'URL suit, `?onglet=parametres` rouvre le bon onglet) ;
      carte Coran : juz en cours (juz 30 sans suivi) avec ses deux hizb, et
      « Qur'an entier » au même pourcentage que `/memorisation` ; nom modifiable,
      puis retour sur
      « Paramètres »
- [ ] Quiz : répondre faux → score et corrections (bonnes réponses révélées
      seulement après envoi)
- [ ] Quiz : compteur « n/N répondues » et barre ; « Valider » avec une
      question sans réponse → elle est surlignée, scroll dessus, rien n'est
      envoyé ; vrai/faux = un seul choix (boutons), QCM = cases à cocher
- [ ] `/cours/[slug]` : progression globale, bouton « Commencer »/« Reprendre »
      vers la prochaine leçon ou le prochain quiz ; « Tu es à jour » si tout
      est fait
- [ ] Quiz : répondre juste ≥ seuil → badge de réussite
- [ ] Quiz : question à choix multiples (partiellement juste = faux)
- [ ] Rejouer un quiz : le meilleur score est conservé
- [ ] `/compte` : section Quiz listant les quiz tentés (meilleur score,
      nombre de tentatives) ; cliquer ouvre `/quiz/[id]/historique`
- [ ] `/quiz/[id]/historique` : liste chronologique des tentatives (date,
      score) ; cliquer une tentative ouvre son détail avec la correction
      complète
- [ ] Quiz écrit avec une réponse libre : zone de texte ; « Valider » →
      carte « Copie envoyée », pas de score ni de correction ; la page du
      quiz dit « Ta copie est en cours de correction » et ne propose pas de
      recommencer ; `/quiz` la range « En correction » (hors pastille) ;
      l'historique la montre « En correction »
- [ ] Après correction par l'admin : note en points (ex. 7,5/10),
      commentaire général et, par réponse libre, ta réponse, la note, le
      commentaire et le corrigé ; on peut recommencer s'il reste des
      tentatives
- [ ] Évaluation orale débloquée : `/quiz` l'affiche « Évaluation orale »
      avec « Voir les consignes » ; un quiz porte « Contrôle des
      connaissances » au-dessus de son titre ; la page montre les
      consignes et la grille (critères, points, descriptif), **jamais** la
      questions préparées par l'enseignant, et aucun formulaire ; après la
      note, « Voir mes résultats » montre la grille notée
- [ ] Certificat : n'arrive qu'une fois toutes les évaluations de la
      thématique réussies (copie corrigée et oral compris) ; un oral sous le
      seuil laisse la thématique « en cours » ; le certificat n'affiche ni
      note ni mention
- [ ] Mémorisation (élève) : le lecteur affiche les couleurs de statut mais
      toucher un verset ne change rien ; `/memorisation` n'a plus de champ
      de saisie
- [ ] Mode marquage (admin) : dans `/coran`, « Marquer une récitation » →
      choisir un élève → bandeau « Tu marques pour : … » et panneau de
      marquage ; le bouton n'apparaît pas pour un élève ni un contributeur,
      et `/coran?eleve=<id>` ouvert par un élève affiche son propre suivi
- [ ] Carte des versets : toucher 1 puis 25 → « Maîtrisé » colore la plage
      dans la carte et le lecteur ; « Effacer » la remet à zéro ; changer de
      sourate dans le lecteur met la carte à jour
- [ ] Toucher un mot dans le lecteur → remarque « Verset N, mot M » → le
      verset passe « à renforcer » ; côté élève le mot est souligné et le
      toucher ouvre la remarque
- [ ] Remarque sur une plage et sur toute la sourate ; modifier, supprimer,
      marquer réglée puis rouvrir ; côté élève, `/memorisation` les liste par
      sourate et par verset, les réglées repliées en bas
- [ ] Fiche élève du dashboard : « Marquer une récitation » ouvre le mode
      marquage pour cet élève ; dans ce mode, « Fiche de l'élève » (à côté
      de la barre de progression) y ramène, et aucun lien vers le parcours
      de l'admin n'apparaît
- [ ] Marquer un verset « à renforcer » → sa sourate apparaît dans la liste
      « À renforcer » de `/memorisation` ; plus de cloche dans le header ni de
      page `/memorisation/revision` (404)
- [ ] `/memorisation` sur téléphone (375 px) : sans défilement horizontal ;
      onglets Aperçu (pourcentage et barre, remarques, listes courtes), Juz
      et Sourates ; l'URL suit l'onglet (`?onglet=juz`) et un rechargement
      le garde ; une part minuscule (1 verset à
      renforcer) reste un trait fin dans la barre
- [ ] `/memorisation`, Aperçu : carte du Qur'an sous le pourcentage
      (Al-Fatiha à droite, An-Nas à gauche), puis « Juz N en cours » : le
      juz du dernier verset marqué (juz 30 sans marquage), découpé par
      sourate avec un trait entre ses deux hizb ; marquer un verset de ce
      juz le colore à sa place ; une sourate ou un juz ouvre le lecteur
- [ ] `/memorisation` : grille Juz et hizb du juz 30 au juz 1 ; marquer
      tout un juz « Maîtrisé » → coche et compteur « juz terminés » ; une
      carte renvoie au début du juz dans le lecteur ; la fiche élève du
      dashboard montre la carte du Qur'an à la place
- [ ] Rafraîchir la page : tout est conservé

## 4. Contributeur / administrateur
Passer le compte en `contributor` puis `admin` dans Studio
(`public.profiles` → `role`).
- [ ] `/dashboard` : accessible, statistiques cohérentes
- [ ] Bascule « Aperçu | Dashboard » : dans le header du site (icônes seules
      sur mobile) et en haut de la barre latérale du dashboard, pour admin et
      contributeur ; absente pour un étudiant
- [ ] Cours : créer, modifier, supprimer ; statut `coming_soon` ↔ `published` ;
      champ « Nom en arabe » (facultatif) affiché en ruq'a sur `/cours`
- [ ] Thématiques : créer, glisser-déposer pour réordonner, supprimer
- [ ] Éditeurs (cours, thématique, ressource, hadith, rapporteur, séance,
      classe, quiz) : modifier un champ puis cliquer un lien de la sidebar
      ouvre « Quitter sans enregistrer ? » ; « Rester sur la page » garde la
      saisie ; sans modification, aucune question ; « Enregistrer » garde la
      page ouverte avec un toast (le fil d'Ariane suit un renommage) ; un
      titre déjà pris affiche l'erreur sans effacer ce qui a été tapé
- [ ] Ressources : créer chaque type (vidéo, PDF upload, lien, texte
      markdown), brouillon invisible côté public, réordonner
- [ ] Hadiths : créer avec arabe + FR obligatoire, wolof optionnel
- [ ] Rapporteurs : choisir plusieurs rapporteurs existants dans le
      formulaire d'un hadith, en créer un nouveau en tapant son nom ;
      `/dashboard/rapporteurs` : renommer, fusionner deux orthographes (les
      hadiths suivent), suppression refusée tant qu'il est cité
- [ ] Quiz : sur la page d'une thématique, glisser-déposer un quiz change
      son ordre (toast « Ordre mis à jour. »), repris dans la feuille de
      route et la page publique de la thématique ; un nouveau quiz se place
      en dernier
- [ ] Quiz : onglets « Questions » (par défaut) et « Réglages », l'URL suit
      (`?onglet=reglages`) ; un nouveau quiz s'ouvre sur « Réglages » ;
      modifier un réglage puis enregistrer depuis l'onglet Questions le garde
- [ ] Quiz : créer (réglages et questions sur la même page), ajouter questions
      QCM et vrai/faux, plusieurs bonnes réponses, brouillon invisible et non
      soumissible côté public
- [ ] Quiz : après « Enregistrer », on reste sur la page avec un toast ;
      quitter avec des modifications non enregistrées demande confirmation ;
      réordonner, dupliquer, replier une question ; supprimer puis
      « Annuler » dans le toast ; « Aperçu élève » permet de répondre et de
      voir la correction sans rien enregistrer
- [ ] Quiz avec des tentatives : retirer une question déjà répondue demande
      confirmation (« Garder la question » ne change rien) ; la corbeille de
      la liste des quiz ou d'une thématique annonce « N tentatives de M
      étudiants seront supprimées » et propose « Passer en brouillon »
      (quiz publié) ; sans tentative, la confirmation simple
- [ ] Quiz → « Importer » : « Copier le prompt NotebookLM » copie le prompt ;
      coller une réponse au format `Q:` / `- [x]` affiche le nombre de
      questions reconnues et les blocs ignorés ; « Ajouter » les place
      repliées dans l'éditeur, sans enregistrer ; un nouveau quiz passe en
      Brouillon
- [ ] Quiz → « Générer avec l'IA » (visible seulement avec
      `ANTHROPIC_API_KEY`) : liste les leçons écrites de la thématique ;
      sans thématique ou sans leçon écrite, un message l'explique ; le coût
      estimé suit les leçons cochées et le nombre de questions ; « Voir mon
      crédit » ouvre la facturation Anthropic ; « Générer » renvoie des
      questions fidèles aux leçons, avec leur coût réel ; « Ajouter » les
      place repliées dans l'éditeur, sans enregistrer
- [ ] Quiz avec « Nombre de tentatives maximum » à 2 : l'élève voit « Ce quiz
      est limité à 2 tentatives », puis « Il te reste 1 tentative » (le
      message disparaît dès que le quiz est réussi) ; après la
      2e, le quiz est verrouillé (et une soumission forcée est refusée) ;
      dans les Soumissions, la colonne affiche « 2 / 2 » et « Accorder une
      tentative » débloque une 3e
- [ ] Après « Valider », la page remonte à la carte de résultat : verte
      avec « Quiz réussi » au-dessus du seuil, orange avec « Pas encore
      validé », le seuil et les tentatives restantes en dessous
- [ ] Même quiz avec « Masquer la correction » : après un échec avec des
      tentatives restantes, seul le score s'affiche (soumission et
      historique) ; la correction apparaît après une réussite ou la
      dernière tentative
- [ ] Quiz déjà tenté par un élève : corriger une faute dans un énoncé puis
      enregistrer → la correction détaillée de sa tentative
      (`/quiz/[id]/historique/...`) est toujours complète
- [ ] Réglages d'un quiz : Format (Contrôle des connaissances /
      Évaluation orale) ; en Évaluation orale,
      l'onglet devient « Grille », chaque critère avec un champ « Mes
      questions (privées) », « Ajouter un critère » et « Préparer avec
      l'IA », sans choix du type,
      import, aperçu, limite de tentatives ni masquage ; un QCM n'a pas de champ Points ; enregistrer un oral sans critère → erreur ;
      un barème à 1,25 → erreur ; changer le format d'un quiz déjà tenté →
      refusé
- [ ] Oral → « Préparer avec l'IA » : cases « consignes » et « grille »
      cochées seulement si elles sont vides ; l'aperçu groupe les questions
      par critère ; « Ajouter à l'oral » ajoute les questions numérotées
      (avec « → » réponse attendue) aux « Mes questions » de chaque
      critère (grille gardée) ou remplace la grille ; rien n'est enregistré
      avant « Enregistrer »
- [ ] Quiz écrit : type « Réponse libre » (énoncé, points, corrigé, sans
      choix) ; l'aperçu élève affiche « Copie envoyée »
- [ ] Admin : « Corrections » dans la sidebar avec la pastille du nombre de
      copies ; la liste (plus anciennes d'abord, filtre par classe) ouvre une
      copie : partie automatique résumée, réponse de l'élève, corrigé, note
      au demi-point et commentaire ; une note hors barème est refusée ;
      « Valider la copie » → retour à la liste, pastille décrémentée ; la
      copie corrigée se rouvre en lecture seule
- [ ] Admin : page d'un oral pour une classe → « Noter » ; la page de
      notation montre les consignes et la grille, chaque critère avec ses
      questions ; enregistrer →
      nouvelle session dans l'historique ; la dernière activité de l'élève
      ne change pas
- [ ] Séances : créer avec thématiques et ressources rattachées
- [ ] Classes : avec deux cours, glisser-déposer « Ordre de la feuille de
      route » → l'ordre change sur l'accueil des étudiants
- [ ] Page d'une classe : s'ouvre sur l'onglet « Suivi » ; changer d'onglet
      met à jour l'URL (`?onglet=cours`…) et un rechargement le conserve ;
      ajouter un étudiant ou enregistrer les réglages garde l'onglet ouvert
- [ ] Utilisateurs (admin) : section « Équipe » ; ajouter par e-mail un
      compte existant (Éditeur ou Admin) → il passe dans l'équipe ; un
      e-mail inconnu ou déjà dans l'équipe donne un message clair ; changer
      un rôle ; impossible de retirer le dernier admin ; « Retirer l'accès »
      absent sur sa propre ligne, et sur une autre le compte repasse dans
      « Comptes »
- [ ] Utilisateurs : « Qui peut faire quoi ? » ouvre le tableau des droits
      (Compte, Éditeur, Admin)
- [ ] Utilisateurs : section « Comptes » en lecture seule, recherche par nom
      ou e-mail, liens vers la fiche de l'élève dans chacune de ses classes
- [ ] Accueil du dashboard : plus de ligne « en attente d'autorisation »
- [ ] Accueil du dashboard (admin) : « À surveiller » liste, par classe,
      les étudiants bloqués sur un quiz (« Accorder une tentative » les
      retire de la liste), les quiz peu réussis (lien vers la page du quiz
      pour la classe) et les inactifs depuis plus de 7 jours ; un ancien
      élève n'y figure jamais ; sans rien à signaler : « Rien à signaler
      dans tes classes. » ; absent pour un contributeur
- [ ] Classe → Suivi s'ouvre sur « Par étudiant » (même après un
      rechargement) ; « Par quiz » : chaque quiz débloqué avec réussi /
      effectif, pas tenté, moyenne, bloqués ;
      un quiz ouvre ses soumissions pour la classe : étudiants de la classe
      seulement, ceux qui n'ont pas tenté en « Pas tenté », « Accorder une
      tentative », réussite par question ; le fil d'Ariane ramène à la
      classe ; un quiz verrouillé pour la classe → 404
- [ ] Quiz → icône « Soumissions » (« Toutes les soumissions ») : stats (tentatives, étudiants, score
      moyen, taux de réussite), réussite par question, une ligne par étudiant
      (meilleur score, dernière tentative) ; cliquer une ligne ouvre un modal
      avec toutes ses tentatives
- [ ] Classes (admin) : créer une classe → un code d'invitation est généré ;
      « Copier le lien », « Nouveau code » (l'ancien lien affiche « Code
      invalide »), fermer/rouvrir les inscriptions
- [ ] Classes : ajouter un cours ; dans une thématique, « Débloquer la
      suivante » ouvre les ressources dans l'ordre (badge « Depuis le … ») ;
      cadenas pour ouvrir/refermer une ressource ou un quiz ; « Tout
      débloquer » ; retirer le cours puis le remettre → tout est de nouveau
      « À venir »
- [ ] Classes : ajouter un étudiant par e-mail (compte existant) ; e-mail
      inconnu → message d'erreur ; ajouter deux fois → « déjà membre » ;
      retirer un étudiant → il ne voit plus rien de la classe ; « Terminer »
      → il passe dans « Anciens élèves », garde les ressources déjà
      débloquées mais pas celles débloquées ensuite ; « Réintégrer » → il
      voit de nouveau tout
- [ ] Classes : « Suivi des étudiants » → leçons lues sur les ressources
      débloquées de la classe, quiz réussis sur les quiz débloqués (avec la
      moyenne), pourcentage du Coran identique à celui de l'étudiant sur
      `/memorisation` ; « Jamais » ou plus de 7 jours sans activité → en
      orange avec ⚠ ; marquer des versets pour un élève ne change pas sa
      « Dernière activité » ; tri par colonne ; anciens élèves repliés,
      affichables ;
      un quiz limité raté sans tentative restante → « 1 bloqué » en rouge
- [ ] Cliquer un nom → détail de l'étudiant : mêmes chiffres ; sur
      ordinateur, Cours à gauche et Mémorisation à droite ; chaque cours est
      ouvert par défaut avec son résumé (leçons, quiz) et se replie au clic ;
      leçons lues (avec la date) ou « à lire », quiz avec meilleur score ou
      « pas tenté » ;
      lien retour vers la classe ; un étudiant d'une autre classe → 404
- [ ] Fiche élève : une copie à corriger et un oral pas encore réussi
      apparaissent dans « À traiter » (« Corriger », « Noter ») ; le bloc
      « Certificats » liste ses certificats (date, lien) ;
      accueil du dashboard : « N copies à corriger » dans À traiter et
      « Évaluations orales à noter » dans À surveiller
- [ ] Bloc « À traiter » absent quand tout va bien ; un quiz bloqué y
      apparaît avec « Accorder une tentative », qui le débloque (le
      « bloqué » disparaît du Suivi), et son cours affiche
      « 2/2 tentatives » en rouge ; versets à renforcer, remarques ouvertes
      et inactivité y sont aussi signalés
- [ ] Colonne Mémorisation : carte du Qur'an (Al-Fatiha à droite, An-Nas à
      gauche ; marquer 1:1–1:7 colore l'extrémité droite, 114:1–114:6
      l'extrémité gauche ; un verset à renforcer reste visible en rouge),
      carte du juz en cours, remarques ouvertes et listes courtes ; un lien
      (juz ou sourate des cartes,
      remarque, sourate) ouvre `/coran?eleve=…` sur le bon verset, en mode
      marquage pour cet élève
- [ ] `/rejoindre/[code]` déconnecté → « Se connecter », puis retour sur la
      page après connexion ; « Rejoindre la classe » → « Tu fais partie de
      cette classe » ; code saisi en minuscules ou avec tiret accepté sur
      `/rejoindre`
- [ ] Un contributeur ne voit pas / ne peut pas ouvrir `/dashboard/utilisateurs`
      ni `/dashboard/classes`
- [ ] Un viewer qui tape l'URL `/dashboard/...` est renvoyé vers l'accueil

## 5. Qualité transversale
- [ ] Aucune erreur rouge dans la console du navigateur sur les pages visitées
- [ ] Temps de chargement acceptable (rien > 2–3 s en local)
- [ ] Texte arabe correct partout (hadiths, Coran, recherche, titres)
- [ ] Partage : coller un lien dans WhatsApp affiche le bon titre et la bonne
      image (nécessite `NEXT_PUBLIC_SITE_URL` en production)
- [ ] Textes en français sans faute, messages d'erreur compréhensibles
- [ ] Navigation clavier de base (Tab, Entrée, Échap dans les dialogues)
- [ ] Passe étroite ≈ 400 px : menu, tab bar, lecteur Coran, quiz utilisables
- [ ] `/coran` sur mobile : la barre du haut tient sur une ligne ; le bouton
      Réglages ouvre un tiroir (affichage, taille, tajwid et sa légende,
      progression et « Voir mon parcours » si connecté, mode Zen)
- [ ] `/coran` : le bouton « sourate · verset » ouvre le tiroir de
      navigation (à gauche sur desktop, en bas sur mobile) ; recherche par
      nom, numéro ou en arabe ; choisir un verset y mène et ferme le tiroir ;
      couleurs de mémorisation sur les versets si connecté
- [ ] `/coran` : ouvrir une sourate jamais lue s'affiche en moins d'une
      seconde ; en mode Lecture la page suivante est déjà prête au
      défilement ; `/coran?sourate=5&verset=90` arrive bien sur le verset 90
- [ ] `/coran` en mode avion le temps d'ouvrir une sourate sur plusieurs
      pages : message « La page n'a pas pu être chargée », puis la suite
      s'affiche seule une fois le réseau revenu (y compris en PWA)

## 6. Ce qu'il manque / ce qui frustre (libre)
Noter tout ce qu'on cherche sans le trouver, tout ce qui demande trop de
clics, et ce que les élèves demanderaient en premier.
