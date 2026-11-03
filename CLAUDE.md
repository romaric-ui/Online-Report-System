# CLAUDE.md

Application Next.js 15 (App Router) + Tailwind 3 de gestion de chantier BTP, utilisée par des conducteurs de travaux sur ordinateur et tablette.

## Environnement et conventions

- **Base de données** : MySQL local sous WAMP, base `onlinereports` (`localhost`, `root`). Ignorer la configuration Aiven de `lib/database.js`.
- **Migrations** : fichiers numérotés dans `database/migrations/` (dernière : `020_journal_securite.sql`), à reporter aussi dans `database/schema.sql` quand la table y figure (il ne contient que les tables historiques : rapports, comptes, codes, messages). La base locale fait foi : `008_hse.sql` déclarait une gravité en majuscules jamais utilisée, corrigée par 018. Ne jamais les exécuter soi-même : donner le SQL, l'utilisateur le lance dans phpMyAdmin.
- **Git** : un seul commit par lot de travail, message en français, **sans ligne `Co-Authored-By` ni aucune mention de Claude**. Ne pas pousser sans demande explicite.
- **Échanges** : répondre directement aux questions ; limiter les commandes à valider quand l'information est déjà connue.

## Tests

- Vitest : `npm test` (une passe), `npm run test:watch` (relance à chaque modification). Configuration dans `vitest.config.mjs` (fuseau fixé à `Africa/Porto-Novo`, UTC+1, pour les dates).
- Fichiers dans `tests/`, en miroir du code (`tests/lib/droits.test.js` pour `lib/droits.js`). Pas de vraie base : la connexion et la session sont simulées (`vi.mock`).
- `tests/lib/` : fonctions pures et services (droits, ENUM, dates, codes, limites, jeton). `tests/api/` : routes appelées directement (sans serveur Next), une par domaine : chantier et modules, HSE, pointage, équipe/matériel, documents/photos, entreprise (ouvriers, matériel, export, tableau de bord), compte (invitations, profil), auth (connexion, Google, révocation, middleware), admin.
- Outils : `tests/helpers/api.js` (`requete`, `contexte`, `sessionMembre(rôle, entreprise, id)`, `sessionAdmin`, `lire`), `tests/helpers/chantiers.js` (chantier 5 = entreprise 1, chantier 6 = entreprise 2), `tests/helpers/fausse-connexion.js` (connexion mysql simulée, `query` / `execute`, réponses par motif de SQL, `trouver`).
- Pour chaque route : 401 sans session, 403 pour un rôle insuffisant ou une autre entreprise, refus d'un identifiant enfant d'un autre chantier ou d'une valeur hors ENUM. Pièges : `beforeEach(() => { x.mockReset(); })` avec accolades (sinon Vitest prend le mock renvoyé pour une fonction de nettoyage) ; une route qui importe `lib/admin.js` ou `options.js` doit avoir `next-auth` et `options.js` simulés.
- Une faille ou un bug corrigé s'accompagne d'un test qui l'aurait détecté.

## Fichiers envoyés

- **Fichiers de chantier** (photos, documents) : jamais dans `public/`. Ils passent par `lib/fichiers.js` (`enregistrerFichier`, `supprimerFichier`), rangés dans `storage/uploads/` (ou `UPLOADS_DIR`), et sont servis par `/api/fichiers/[...chemin]`, qui exige une session et l'appartenance à l'entreprise du chantier. Les adresses en base gardent la forme `/uploads/chantiers/...`, redirigées vers cette route par `next.config.ts`.
- **Extension** : toujours déduite du type MIME vérifié (`extensionImage`), jamais du nom envoyé. Pas de SVG.
- Avatars et logos restent publics dans `public/uploads/` (non sensibles). `storage/` et `public/uploads/` sont exclus de Git.

## Authentification

- **Connexion** : NextAuth (`src/app/api/auth/[...nextauth]/options.js`), credentials + Google, session JWT. Il n'y a pas d'autre route de connexion.
- **Codes à 6 chiffres** (vérification d'email, mot de passe oublié) : tout passe par `lib/auth-codes.js` (génération `crypto`, 5 essais max par code, colonne `tentatives`). Un code est toujours lié au compte qui porte l'email : ne jamais accepter un `userId` venu du client.
- **Limites de tentatives** : `await rateLimitCheck(clé, max, fenêtre)` et `getClientIp()` dans `lib/security.js`, réglages dans `lib/security-config.js`. Compteurs en base (table `LimiteTentative`, clé stockée en HMAC), partagés par toutes les instances ; base indisponible = tentative refusée. `getClientIp` lit `x-forwarded-for` en partant de la fin (le début est écrit par le client), selon `PROXYS_DE_CONFIANCE` (1 par défaut, proxy Hostinger ; à confirmer en production avec le journal « Connexion refusée », champs `ip` et `xff`) ; jamais le premier élément ni `x-real-ip`. Toute action sensible limitée par IP l'est aussi par email ou par compte quand c'est possible.
- **Emails** : tous les envois passent par `lib/email-service.js` (transporteur unique, délai de 15 s, gabarit PROJECTRA, textes échappés). Les fonctions renvoient `{ success }` et ne lèvent pas : l'appelant décide quoi afficher. Ne pas recréer de transporteur nodemailer ailleurs.
- **Contrôles d'accès des API** : tout identifiant reçu (tâche, dépense, lot, journal, membre assigné…) est vérifié comme appartenant au chantier ou à l'entreprise de la session, pas seulement le chantier de l'URL. Le chantier de l'URL se lit et se vérifie avec `parseChantierId(params)` et `verifyChantierAcces(chantierId, session)` de `lib/tenant.js` (404 inexistant, 403 autre entreprise ou chantier non affecté au chef), à ne pas recopier dans les routes (un test refuse tout appel direct à `verifyChantierEntreprise` sous `src/app/api`) ; `/api/fichiers` et l'export répondent 404 dans tous les cas pour ne rien révéler (`peutVoirChantier`). Les droits par rôle entreprise vivent dans `lib/droits.js` (`DROITS`), seule source : l'API appelle `requireRole(session, DROITS.x)`, les pages masquent les actions avec `useDroits()` (AppKit) : `const peut = useDroits(); peut('gererChantier')`. `gererEntreprise` (rôle 1) : ouvriers, matériel, équipe, invitations, paramètres, logo, abonnement ; `supprimerChantier` (1) ; `gererChantier` (1, 2) : chantier, tâches, lots, planning, journal, documents, photos, import, affectation d'ouvriers et de matériel au chantier, traitement HSE (statut d'incident, checklists, stock sécurité) ; `declarerIncident` (1 à 4) ; `suivreBudget` (1, 2, 3) : budget en lecture et saisie de dépenses ; `gererBudget` (1) : budget prévisionnel et validation ; `pointer` (1, 2, 3). Une action refusée par l'API ne s'affiche pas. Données de coût (budget, dépenses, taux horaires des ouvriers) : jamais renvoyées sans `suivreBudget`, y compris dans le tableau de bord (`budget_*` à null, `budget_par_mois` vide), les fiches ouvriers (`masquerTauxHoraire`) et l'export (`DROIT_MODULE_EXPORT` : budget, équipe, pointage) ; le rapport hebdo est réservé à `suivreBudget`.
- **Chefs de chantier** (rôle 2) : limités aux chantiers qui leur sont affectés (table `ChantierMembre`, migration 019 ; `ROLES_LIMITES_AUX_CHANTIERS` dans `lib/droits.js`). L'admin et le conducteur voient tous les chantiers de l'entreprise. Toute requête qui liste ou agrège des chantiers ajoute `filtreChantiersVisibles(session, colonne)` (liste, tableau de bord, rapport hebdo). Un chef qui crée un chantier en devient membre ; l'admin affecte et retire les chefs depuis l'onglet Équipe du chantier (`ChefsChantier.jsx`, `/api/chantiers/[id]/chefs`, cible : chef actif de la même entreprise) ; retirer un membre de l'entreprise efface ses affectations.
- **Invitations** : l'acceptation consomme l'invitation et écrit le compte dans une seule transaction (`UPDATE … WHERE statut = 'en_attente'`, 409 si elle n'est plus valable). Un compte qui appartient déjà à une entreprise ne peut pas en rejoindre une autre (409) : son administrateur doit d'abord le retirer.
- **Profil** (`/api/profil`) : seuls les champs envoyés sont modifiés ; les champs de l'entreprise exigent `gererEntreprise` (la page ne les envoie que pour l'admin). Changement de mot de passe limité (`profil-mdp:<id>`, réglages `login`).
- **Valeurs ENUM** : `lib/enums.js` (`ENUMS`, `valeurEnum(liste, valeur, { requis, champ })`) est la seule liste côté API, vérifiée contre les migrations (dernière définition de la colonne) et contre les listes des formulaires (`HseKit`, `FormulaireMateriel`, `FormulaireOuvrier`) par `tests/lib/enums.test.js`. Toute valeur ENUM reçue passe par `valeurEnum` (MySQL enregistrerait vide une valeur inconnue). Une nouvelle valeur s'ajoute à la migration, à `schema.sql` et à `ENUMS`.
- **Pointage** (présence d'un jour) : refusé pour une date à venir ou inexistante, pour un ouvrier d'une autre entreprise ou non affecté au chantier à cette date (`pointageRepo.estAffecte`) ; absent ou congé sans heures, départ après l'arrivée. Un second pointage du même jour remplace le premier (`pointageRepo.enregistrer`).
- **Redirection après connexion** : `homeUrlFor()` dans `lib/auth-redirect.js`, seule règle à utiliser.
- **Session** : le jeton relit le compte en base au plus une fois par minute. Un compte bloqué perd son identité de session, et le middleware le déconnecte (`?error=ACCOUNT_BLOCKED`). Même chose quand le mot de passe change (profil, mot de passe oublié, liaison Google) : le jeton garde une empreinte du hash (`empreinteMotDePasse`), toute session ouverte avant est révoquée (`revoked`, `?error=PASSWORD_CHANGED`), celle qui a fait le changement comprise. Le middleware réserve aussi `/admin/*` aux admins (sans session : renvoi vers `/admin-login`, seule page de connexion admin).
- **Middleware** : `src/middleware.js` (il doit rester dans `src/`, sinon Next l'ignore sans prévenir). Vérifier dans `.next/server/middleware-manifest.json` qu'il est bien compilé. Seuls les fichiers de `public/` passent sans contrôle par leur extension (`FICHIER_STATIQUE`) : ne pas revenir à « tout chemin contenant un point ».
- **En-têtes de sécurité** : définis dans `lib/entetes-securite.js` seulement, posés par le middleware sur les pages, les API (plus `Cache-Control: no-store`, sauf `/api/fichiers`) et les redirections. CSP à nonce par requête : aucun `'unsafe-inline'` ni `'unsafe-eval'` dans `script-src` en production ; un script écrit dans la page doit porter `nonce` (lu par `headers().get('x-nonce')`, voir `layout.tsx`), d'où des pages toutes dynamiques. Un domaine externe (image, script, API) s'ajoute à `politiqueContenu`. En production : HSTS 2 ans et redirection 308 vers HTTPS quand le proxy signale `x-forwarded-proto: http` (`adresseHttps`, jamais pour localhost).
- **Connexion Google** : refusée si Google n'a pas confirmé l'adresse. Liée à un compte existant jamais vérifié, elle efface son mot de passe (il a pu être choisi par quelqu'un d'autre que le propriétaire de l'email). Connexion par identifiants : un email inconnu fait quand même une comparaison bcrypt (`HASH_FACTICE`), pour ne pas révéler les comptes par le temps de réponse.
- **Journal de sécurité** (OWASP A09) : `journaliser(type, { session, request, userId, entrepriseId, cibleId, ip, detail })` de `lib/journal-securite.js`, table `JournalSecurite` (migration 020), types dans `EVENEMENTS` (niveau `info` ou `alerte`). Ne lève jamais. Déjà tracés : connexions (réussies, échouées, compte bloqué), refus 403 (automatique dans `errorResponse` quand il reçoit `request`), premier refus de chaque limite de tentatives, mots de passe changés ou réinitialisés, liaison Google, actions du back-office sur les comptes, invitations, rôles et retraits de membres, chefs affectés ou retirés. Toute nouvelle action sensible s'y ajoute (nouveau type dans `EVENEMENTS`). Jamais de mot de passe, code, jeton ni email dans `detail`. Dans les tests, `conn.metier()` ignore l'écriture du journal.
- **Doublons** : une violation de clé unique (`ER_DUP_ENTRY`) devient un 409 dans `errorResponse` (`lib/api-response.js`).
- **Connexion après vérification d'email** : `/api/auth/verify-otp` remet un jeton à usage unique (`lib/jeton-connexion.js`, table `JetonConnexion`, 5 minutes, seul le sha256 est stocké), échangé par `signIn('jeton', { token })`. Jamais de mot de passe dans `sessionStorage` ni dans l'URL.
- **Pages de connexion** : `/verify-otp` est la seule page de saisie du code (`/verify-email` y redirige), `/reset-password` le seul parcours de mot de passe oublié (`/forgot-password` le réexporte). Elles utilisent les briques de `src/app/components/auth/AuthKit.jsx` (`AuthShell`, `Champ`, `ChampMotDePasse`, `CodeSixChiffres`, `Etapes`, `Alerte`) ; les règles de mot de passe côté client (`erreurMotDePasse`) reprennent `validatePassword()`.

## Système de design

Direction : sobre, professionnel, dense mais lisible. Palette BTP : gris ardoise + orange sécurité.

### Où vivent les tokens
- `src/app/globals.css` : variables CSS (palette, polices, espacements, rôles `--sb-*` de la sidebar avec leur version sombre sous `[data-theme="dark"]`).
- `tailwind.config.js` : les mêmes tokens exposés en classes Tailwind.
- `src/app/layout.tsx` : chargement des polices via `next/font/google` (variables `--font-barlow`, `--font-barlow-condensed`, `--font-plex-mono`).
- Le mode sombre est piloté par `data-theme="dark"` sur `<html>` (voir `ThemeToggle.jsx`), pas par `prefers-color-scheme`. Un script en ligne dans `layout.tsx` l'applique avant le premier affichage.

### Palette
| Token Tailwind | Valeur | Usage |
|---|---|---|
| `ardoise-900` | `#1C2329` | Texte principal sur fond clair, boutons secondaires |
| `ardoise-500` | `#5C6873` | Texte secondaire sur fond clair |
| `ardoise-100` / `ardoise-50` | `#E3E7EA` / `#F4F6F7` | Bordures, fond de la sidebar |
| `securite` | `#EF5B0C` | Accent orange sécurité sur fond clair |
| `orange-vif` | `#FF7426` | Accent sur fond sombre, boutons principaux |
| `nuit` / `nuit-2` / `nuit-3` | `#0B0F13` / `#12181E` / `#1A2128` | Fonds sombres (landing, cartes sombres) |
| `craie` / `craie-2` / `craie-3` | `#ECEFF1` / `#A7B0B8` / `#76818B` | Texte sur fond sombre (principal / secondaire / discret) |
| `beton` / `beton-2` | `#E6E9EB` / `#F2F4F5` | Sections claires de la landing |
| `sb-*` | variables CSS | Rôles de la sidebar, basculent clair/sombre automatiquement |
| `app-*` | variables CSS | Rôles du contenu de l'app (`app-bg`, `app-surface`, `app-subtle`, `app-border`, `app-text`, `app-muted`, `app-faint`, `app-accent`, `app-on-accent`, `app-accent-soft`, `app-accent-text`, `app-danger`, `app-success`…), basculent clair/sombre |
| `--st-*` | variables CSS | Couleurs de statut, utilisées par `StatutBadge.jsx` |

Les couleurs de marque sont en hex dans la config Tailwind (et non en `var()`) pour que les modificateurs d'opacité fonctionnent (`bg-nuit/90`, `bg-securite/10`). Seuls les rôles `sb-*` et `app-*` passent par des variables, car ils changent avec le thème : les modificateurs d'opacité (`bg-app-accent/10`) n'y fonctionnent pas, utiliser les variantes `-soft`.

### Pages de l'app (hors landing)
- Le mode sombre est choisi par l'utilisateur et doit fonctionner partout : n'utiliser que les rôles `app-*` (jamais `slate`, `gray`, `blue`, `bg-white`…).
- Statuts de tâches et de chantiers : toujours `StatutBadge` (À faire / Planifié ardoise, En cours orange, En attente / En pause ambre, Terminé vert, En retard / Annulé rouge).
- Boutons et champs : classes globales `btn btn-primary`, `btn btn-soft`, `btn-danger`, `input-neu`, `select-neu`, `textarea-neu`, `input-neu-label`, `card-neu` (noms hérités, désormais au style BTP).
- Briques de contenu : `src/app/components/app/AppKit.jsx` (`EnTetePage`, `Panneau`, `Kpi` / `GrilleKpi`, `EtatVide`, `Chargement`, `Progression`, `Champ`, `Priorite`, `Pastille` (couleur de statut), `Etiquette` (catégorie neutre), `Alerte`, `useFenetreSaisie`, `dateSaisie`). `FenetreAbonnement.jsx` : modal « Passez au plan Pro » des comptes particuliers.
- Dates : une colonne DATE arrive de l’API en UTC (« 2026-01-14T23:00:00Z » pour le 15) ; pour un `<input type="date">` ou la date du jour, toujours `dateSaisie()`, jamais `.slice(0, 10)` ni `toISOString()`. Côté serveur, `jourLocal()` et `jourDecale()` de `lib/dates.js` (mysql2 renvoie une DATE comme un `Date` à minuit heure locale). Exceptions voulues : `rapport-auto`, `import-taches-service.js` (dates Excel en UTC), webhook Stripe.
- Champs : `.input-neu`, `.select-neu`, `.textarea-neu` sont dans `@layer components` de `globals.css`, donc `pl-10`, `pr-12`, `w-auto`, `h-11`… les ajustent. Ne pas les ressortir de ce layer.
- **Formulaires : toujours dans `Modal`, jamais sur une page entière** (choix de l'utilisateur ; ne pas retirer un modal existant). `useFenetreSaisie()` gère l'ouverture et demande confirmation avant de fermer une saisie commencée (le formulaire appelle `onModifie`). `FormulaireOuvrier` et `FormulaireMateriel` servent à la création et, avec la prop `ouvrier` / `materiel`, à la modification et à la suppression. Un formulaire utilisé à plusieurs endroits vit dans son composant : `components/chantier/Formulaire{Checklist,Incident,Chantier}.jsx`, `components/ressources/Formulaire{Ouvrier,Materiel}.jsx`. Depuis un modal d'affectation, créer l'élément manquant dans le même modal puis le présélectionner (onglets Équipe et Matériel).
- **Nouveau chantier** : modal unique monté dans `AppLayout` (`components/chantier/NouveauChantier.jsx`), ouvert de partout par `ouvrirNouveauChantier()`. Les anciennes adresses `/chantiers/nouveau`, `/equipes/nouveau`, `/materiel/nouveau` redirigent vers la liste avec `?nouveau=1` ou `?ajout=1`, qui ouvre le modal.
- Pages d'un chantier : `src/app/chantiers/[id]/layout.jsx` fournit `AppLayout`, l'en-tête du chantier (fil d'Ariane, statut, progression) et la barre d'onglets défilante (liste `ONGLETS`). Les sous-pages ne remettent ni `AppLayout`, ni bouton retour, ni contrôle de session ; elles lisent le chantier avec `useChantier()` (`components/chantier/ChantierContext.jsx`) et appellent `recharger()` après une modification qui change l'en-tête.
- Pages Sécurité HSE (`chantiers/[id]/securite/*`) : libellés, badges (gravité, statut d'incident ou de checklist, score) et navigation interne `NavHse` dans `components/chantier/HseKit.jsx`. Les valeurs suivent les ENUM de la base (`008_hse.sql`, `013_hse_stock.sql`, reprises dans `lib/enums.js`) : ne pas proposer de valeur absente de l'ENUM.
- **Back-office** (`/admin/*`) : `src/app/admin/layout.jsx` fournit `AdminLayout` (`components/admin/AdminLayout.jsx`, barre latérale propre à l'administration avec compteurs de rapports en attente et de messages non lus ; appeler `rafraichirCompteursAdmin()` après une action qui les change). Briques dans `components/admin/AdminKit.jsx` (`STATUT_RAPPORT`, `STATUT_MESSAGE`, `Confirmation`, `Pagination`, `Info`, `Avatar`). Création de compte dans un modal de la page Utilisateurs (`FormulaireCompte.jsx`) ; `/admin/create-admin` y redirige. Les pages ne refont pas de contrôle de session (middleware + API). `Message.statut` suit l'ENUM `non_lu` / `lu` / `repondu` ; la réponse est stockée dans `Message.reponse`. Texte saisi inséré dans un email : toujours `echapperHtml()` (`lib/security.js`). Destinataire d'une réponse : lu en base à partir de `id_message`, jamais envoyé par le navigateur.
- **API du back-office** (`/api/admin/*`) : toujours `await requireAdmin()` de `lib/admin.js` (401 sans session ou session vidée d'un compte bloqué, 403 hors admin plateforme), jamais une copie locale. Identifiants reçus : `validateId()` (chiffres uniquement, « 12abc » refusé). Blocage et suppression passent par `compteModifiable()` : refusés sur son propre compte et sur un autre admin de la plateforme ; suppression refusée pour le seul admin d'une entreprise (409), son blocage reste possible. L'email d'un autre admin n'est pas modifiable (sinon « mot de passe oublié » donnerait son compte). La page Utilisateurs n'affiche pas ces actions sur les lignes admin. Suppression d'un compte : rapports et compte dans une transaction. Messages envoyés à l'équipe (`POST /api/admin/messages`, ouvert aux membres) : sujet 200 et contenu 5 000 caractères au plus, 5 envois par 10 minutes et par compte (chaque envoi part par email).
- Contraste vérifié (AA, 4,5:1) pour tous les rôles texte et statuts, en clair et en sombre.

### Polices
- **Barlow** (`font-ui`, police par défaut du `body`) : texte courant et titres. Titres en 600, interlignage serré (`leading-[0.95]` à `[1.08]`), approche négative (`tracking-[-0.02em]` à `[-0.035em]`).
- **Barlow Condensed** (`font-display`) : réservée au logotype texte (aujourd'hui « SGTEC », à passer en « PROJECTRA ») et aux titres de groupes de la sidebar, en majuscules espacées.
- **IBM Plex Mono** (`font-data`) : surtitres et métadonnées (repères « 02 / 06 », emails, petites étiquettes en majuscules).
- Tailles : les échelles `text-xs` et `text-sm` ont été remontées à 13 px et 15 px pour la lisibilité. Ne pas descendre sous 12 px. Sidebar : `text-ui-xs` 12, `text-ui-sm` 14, `text-ui-base` 15.

### Espacements et formes
- Grille de 4 px. Lignes de menu de 40 px (`h-sb-item`), assez hautes pour le tactile sur tablette.
- Sidebar : rayon 4 px (`rounded-sb`), largeur 250 px (`w-sb`, liée à `md:ml-[250px]` dans `AppLayout.jsx`).
- Landing : boutons et puces en pilule (`rounded-full`), cartes en `rounded-2xl` / `rounded-3xl`.

### Règles
- **À éviter :** dégradés violets, ombres partout (séparer avec des bordures fines), polices par défaut (Arial, Inter), couleurs arc-en-ciel par élément.
- Un seul élément signature par écran :
  - Sidebar : la bande « balisage de chantier » (classe `.sb-hazard`) qui marque la page active. L'orange n'apparaît que sur l'élément actif.
  - Landing : le hero plein écran en 4 sections (`LandingHero.jsx`, repères « 0X / 04 », fondu enchaîné et zoom lent via `.lh-media` / `.lh-copy`) et les repères de chapitre « 0X / 06 » des sections suivantes, de la galerie (01) à la FAQ (06) (composants `Eyebrow` / `SectionHeading` de `LandingKit.jsx`). Si on ajoute ou retire une section, mettre à jour `CHAPTERS`.
- Texte sur un bouton orange : toujours sombre (`text-nuit` / `sb-on-accent`), comme la signalétique de chantier. Jamais de blanc sur orange (contraste insuffisant).
- Séparer avec des bordures fines (`border-white/[0.09]` sur fond sombre, `border-ardoise-900/10` sur fond clair) plutôt qu'avec des ombres. La trame `gap-px` sur un fond de bordure sert aux grilles.
- Accessibilité :
  - Focus clavier visible (`.lk-focus` sur la landing, `focus-visible:outline-sb-accent` dans la sidebar).
  - Animations coupées avec `prefers-reduced-motion`.
  - `aria-current`, `aria-expanded` et `aria-label` sur la navigation et les menus.
- Animations : uniquement la montée du hero au chargement (`.lk-rise`) et l'apparition au scroll (`Reveal`, `.lk-reveal`). Pas d'orbes, de particules ou d'effets qui suivent la souris.
- Rédaction : français, phrases à la casse normale, verbes d'action sur les boutons (« Démarrer gratuitement », « Envoyez-nous un message »). Espace insécable avant « ? », « ! », « : ».

### Points ouverts
- Marque : la plateforme s'appelle **PROJECTRA** (en majuscules ; logo `public/logo_projectra.png`, fond blanc, affiché dans une pastille blanche). Les mentions « SGTEC » et « Société de Gestion des Travaux… » restent à remplacer.
- Landing, dans l'ordre : `LandingHero` (4 sections plein écran, chacune avec sa composition), `LandingGallery`, `LandingFeatures`, `LandingFeatureShowcase`, `LandingTestimonials`, `LandingPricing`, `LandingFAQ`, `LandingCTA`. Les fichiers de `public/images/` gardent leur nom d'origine (« Capture d'écran … ») : les référencer avec `encodeURI`.
- Les photos de `public/images/` sont des captures d'écran provisoires (basse définition, droits non vérifiés, filigrane rogné sur 164750) : à remplacer avant la mise en ligne.

### Reste à faire (technique)
- **Noms de tables** : toujours comme dans `schema.sql` et les migrations (`Tache`, `Chantier`…), jamais en minuscules : ça passe sous Windows (`lower_case_table_names = 1`), pas sur un MySQL Linux.
- **Réglages de rapport des comptes particuliers** : aucune colonne ne les stocke (`Utilisateur` n'a ni couleur ni pied de page) et les PDF particuliers ne les lisent pas. La page Paramètres est donc en lecture seule pour eux (et pour les membres non-admin d'une entreprise). À construire avec le plan Pro (migration + lecture dans le PDF).
- **Tests automatisés** : phase 4 terminée pour les routes (chantier, entreprise, compte, auth, middleware, admin). Restent, facultatifs : une vraie base de test (requêtes SQL réellement exécutées) et l'intégration continue (`npm test` à chaque push). Point noté pour plus tard : pointage par l'ouvrier lui-même.
- **Stripe** (reporté).
