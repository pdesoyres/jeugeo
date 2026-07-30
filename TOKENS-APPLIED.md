# Ce qui a été appliqué du relevé consolidé

Branche `theme-papier`. Point de départ : `3244d4e` (« Dress the app in cut
paper »). Source : `jeugeo-designs/TOKEN-GAPS-CONSOLIDE.md`, §4 — phase 0
entière, phase 1 entière, et le seul point 2 de la phase 2.

Un commit par étape. Les trois vérifications (`pnpm format`, `pnpm typecheck`,
`pnpm lint`) passent.

---

## Phase 0 — additions pures aux niveaux 1 et 2

Sept commits, aucun composant touché, aucun effet à l'écran. Chaque token ajouté
vaut par défaut ce que le code lisait déjà.

| Point   | Commit    | Ce qui a été ajouté                                                                                                                                                                                                                                                                                                                              |
| ------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1, 2, 3 | `61a42ec` | `--gq-color-{accent,success,danger,warning}-ink`, `--gq-color-text-on-{success,danger,warning}`, la famille `--gq-color-on-*` (une encre par surface, cartouche et `selected` compris), `--gq-color-surface-hover` / `-active`, `--gq-color-accent-active`, `--gq-color-text-faint`                                                              |
| 4       | `be632bb` | Niveau 1 : `--gq-blur-0..4`, `--gq-grid-pitch-1..3`, `--gq-grid-line-1..2`, `--gq-hatch-angle-1..3`, `--gq-tilt-1..2`. Niveau 2 : `--gq-blur-*`, `--gq-grid-pitch-fine`/`-coarse`, `--gq-grid-line`, `--gq-color-grid-*`, `--gq-hatch-{angle,step,band,ground,ink}`, `--gq-hatch` (le dégradé complet sous un nom), et la famille `--gq-weave-*` |
| 5       | `ada1c0a` | `--gq-shadow-{edge,cast}-alpha-1..4`, `--gq-shadow-cast-{offset,blur}-1..4`, les mêmes pour la famille `drop`, `--gq-highlight-rgb`, `--gq-shadow-bevel`, `--gq-shadow-well`. Les quatre composites sont réécrits à partir de ces échelles, au pixel près                                                                                        |
| 6       | `e792f5c` | Échelle de taille propre à la display (`--gq-font-size-display-1..8`), `--gq-font-weight-0`, `--gq-letter-spacing-00`, `--gq-font-variation-*`, `--gq-font-stretch-*`, `--gq-case-1..4`. Niveau 2 : `--gq-font-label`, `--gq-letter-spacing-{display,numeric}`, `--gq-case-{heading,label,data}`, `--gq-font-weight-light`                       |
| 7, 8    | `f470d24` | `--gq-icon-stroke-1..3` (sans unité), `--gq-icon-gap`, `--gq-measure-1..4` → `--gq-measure-{text,column,column-wide,page}`, `--gq-tap-target`, `--gq-space-safe-bottom`, `--gq-breakpoint-phone`/`-tablet`                                                                                                                                       |
| 9       | `8dfbd6e` | Les règles manquantes en tête de `semantic.css` — quatre, pas trois (voir plus bas)                                                                                                                                                                                                                                                              |

**Point 9, en détail.** Le rapport en demandait trois ; il y en a quatre, parce
que la règle des encres de surface (§1.8) est de la même nature que les autres et
n'était écrite nulle part :

- (a) un dérivé `color-mix` déclaré sur `:root` ne suit pas ses ingrédients
  re-pointés plus bas — c'est la sémantique de substitution des `var()` ;
- (b) corollaire : le système n'expose aucun composite paramétrable, un composite
  est une valeur finie ;
- (c) `-ink` pour `color`, la valeur nue pour `background` / `fill` ;
- (d) tout token de fond a un token d'encre du même nom, et une surface pose les
  deux ensemble.

---

## Phase 1 — le rebranchement

| Étape | Commit    | Ce que ça débloque                                                                                                                                                                                                                                                                                         |
| ----- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | `d663d88` | Les lecteurs d'un ton comme encre passent à `-ink` (`gq-message`, `gq-link`, `gq-button`, `controls.ts`, `gq-combobox`, `gq-prompt` ×3, `gq-recap` ×4, `gq-hud` ×3, `gq-account`, `gq-delete-account`). **Visible et voulu** : le score du récap était en safran-500 sur kraft crème, il est en safran-800 |
| 2     | `2abe1be` | `--gq-color-border` ne sert plus de fond : `--gq-profiles-tile-bg-hover` → `--gq-color-surface-hover` ; `--gq-toggle-track-bg` → `--gq-color-surface-active` ; `--gq-toggle-knob-bg` → `--gq-color-text-on-accent`                                                                                         |
| 3     | `aed29ca` | `--gq-control-spinner-gap` → `--gq-control-gap-waiting`, et le littéral `0.55em` remonte au niveau 1 (`--gq-icon-gap-2`) à côté des échelles d'icône. Le `gap` inconditionnel était déjà là (posé par le commit papier)                                                                                    |
| 4     | `e4e0fde` | Huit surfaces posent leur encre depuis `--gq-color-on-*` : `<gq-card>`, `<gq-page>`, `cartouche`, `<gq-hud>` + son menu, `<gq-toolbar>`, `<gq-toast>`, la liste de `<gq-combobox>`. Et `--gq-app-placeholder-color` passe à `--gq-color-on-canvas-muted` — c'était de l'encre brune sur du papier bleu     |
| 5a    | `ffaa113` | `--gq-map-correct` / `--gq-map-wrong` sur `#map`, neuf usages rebranchés. **Visible et voulu** : une zone juste avait exactement la couleur d'une zone résolue dix tours plus tôt                                                                                                                          |
| 5b    | `6d41872` | Les quatorze `!important` de `map.css` remplacés par `@layer zone, mode, state`                                                                                                                                                                                                                            |
| 6     | `ce468f3` | Le grain du shell dérive son `gap` de son `pitch` ; le hachurage de la carte devient `--gq-map-hatch: var(--gq-hatch)`                                                                                                                                                                                     |
| 7     | `4ca086c` | Les trois flous, les trois largeurs, `countPop 0.8s`, `min-width: 1ch`, six `text-transform`, `--gq-prompt-life-size`/`-radius`                                                                                                                                                                            |
| 8     | `18c9cae` | `fx.ts` lit `--gq-color-spark` au lieu de `--gq-white` ; `select.field` supprimé                                                                                                                                                                                                                           |

### Ce qui a changé à l'écran, et pourquoi c'est mieux

Trois choses seulement, toutes vérifiées en capture :

1. **Le score du récap et les chiffres d'accent** passent de safran-500 à
   safran-800. Sur kraft crème le 500 était un amber pâle sur pâle ; le 800 se
   lit. Même effet sur l'option sélectionnée du combobox, le « ✓ » de
   `<gq-account>` et le « Nouveau record du monde ! » du récap.
2. **Les quatre états d'une zone se distinguent enfin.** Avant : `correct` =
   `--gq-color-success` = vert-700 = exactement `solved` ; `wrong` = corail-700,
   à un cheveu de `missed` = corail-600. Après : `correct` = vert-500 et `wrong`
   = corail-500, c'est-à-dire les `--gq-color-zone-*` que ce thème avait écrits
   sans jamais les brancher. L'éclair est maintenant plus vif que ce qui se
   dépose. Vérifié en mode terre, mer et fleuve.
3. **Le survol du marqueur de Gibraltar en mode mer** répond au pointeur, alors
   que `.sea-mode .dot` gagnait silencieusement sur l'ordre du fichier. Effet de
   bord de `@layer`, gardé : c'est un marqueur cliquable et tout ce qui est
   cliquable sur la carte répond au pointeur.

Et une régression corrigée en passant, voir la phase 2 : `<gq-hud>` affichait
littéralement les mots « (profil actif) » dans son menu de profils.

---

## Phase 2, point 2 — garantir l'inclusion de `base`

Commit `9803d61`. **Solution retenue : une classe de base, `GqElement`
(`jeugeo-frontend/src/design-system/element.ts`), qui surcharge le hook
`finalizeStyles` de Lit pour préfixer `base` à ce que la sous-classe déclare.**
Les 34 composants passent de `extends LitElement` à `extends GqElement` et
perdent leur mention explicite de `base` (Lit dédoublonne, donc la garder ne
coûterait rien — il n'y a simplement plus de raison).

**Pourquoi celle-là plutôt qu'un test.** C'est la seule des deux qui _tient_. Un
test vérifie ce qu'il énumère, et le prochain composant n'y est pas ; surtout, il
n'y a aucun harnais de test dans ce workspace — pas de script, pas de dépendance,
rien — donc le test aurait voulu dire monter une infrastructure entière pour
vérifier une propriété qu'un type porte gratuitement. Avec `finalizeStyles`, une
sous-classe ne _peut pas_ se soustraire à `base`, quoi qu'elle écrive dans son
propre `static styles`.

**Ce qui manquait, et ce que ça cassait.** Huit composants sur trente-quatre :
`gq-hud`, `gq-card`, `gq-gate`, `gq-toolbar`, `gq-prompt`, `gq-recap`, `gq-play`,
`gq-mode-filter`. (`gq-button` et `gq-link` étaient corrects : ils héritent de
`GqControl.styles`, qui l'incluait.) La panne visible dans l'app avant ce commit :
`<gq-hud>` écrit `<span class="sr-only"> (profil actif)</span>` à côté du profil
actif, et sans règle pour le cacher les mots étaient imprimés à l'écran. Capture
avant/après faite. L'autre face — un `<svg>` dimensionné dans une boîte qui n'est
pas `border-box` déborde de sa ligne — est ce qui a donné une étoile de 150 px
dans le bandeau à trois relevés indépendants.

---

## Ce que le rapport recommandait et qui s'est révélé faux, inutile ou impossible

1. **Une bonne partie de la phase 0 était déjà faite par le thème papier.** Le
   rapport décrit l'état _d'origine_ (sombre) ; `3244d4e` avait déjà écrit
   `--gq-color-accent-ink`, `--gq-color-border-strong`, `--gq-color-zone-*`
   (jamais branchés, cf. phase 1.5), `--gq-line-height-body`,
   `--gq-color-text-on-canvas`, `--gq-icon-size*`, la famille
   `--gq-color-tint-*`, et le `--gq-control-gap` inconditionnel de la phase 1.3.
   Ce qui restait de ces points a été ajouté ; le reste ne l'a pas été deux fois.
2. **§5 est périmée sur un point : « l'app d'origine ne contient aucune `@media`
   de largeur ».** Vrai à l'origine, faux ici — `pages/components/gq-page.ts`
   porte `@media (max-width: 560px)` et `components/gq-hud.ts`
   `@media (max-width: 900px)`. Les deux constantes de point de rupture ont donc
   un référent réel. Elles restent **non opérantes** (une `@media` est évaluée
   avant que les custom properties existent) : chacune des deux `@media` porte
   maintenant un commentaire nommant le token qu'elle réénonce, ce qui est toute
   la discipline disponible.
3. **La liste des « ~13 lecteurs d'un ton comme encre » (§1.1) mélange trois
   choses qui ne sont pas de l'encre.** `--gq-tabs-underline-color` et
   `--gq-cartouche-rule-color-outer` sont des _traits_, pas des lettres : la
   règle (c) porte sur `color`, et un soulignement de 2 px veut la teinte pleine.
   Ils restent sur le ton nu. Inversement, deux qui _ressemblent_ à des fonds et
   sont bien de l'encre — `--gq-map-inset-title-color` et
   `--gq-map-distance-color` — posent un `fill` sur du texte assis sur le panneau
   **sombre** de l'inset : la coupe encre y serait invisible, ils gardent le ton
   clair. Le rebranchement en masse aurait cassé les deux.
4. **§1.2, le bug « 59 = 60 − 1 » n'existe plus.** Le thème papier a remplacé le
   graticule par un grain dont le pas était déjà un `calc(gap + thread)`. La
   _forme_ du défaut restait (le `gap` et le `thread` donnés indépendamment) et
   c'est elle qui a été corrigée : le `gap` dérive du `pitch`.
5. **§1.3 demande « les jumelles `--gq-drop-sm/md/lg` » : elles existent déjà**
   sous le nom `--gq-paper-drop-sm/md/lg`. Rien n'a été dupliqué. Et les deux
   familles **ne peuvent pas** partager une seule échelle d'offset et de flou
   sans changer de pixels : un `filter` floute la silhouette, un `box-shadow`
   floute la boîte, et il leur faut des portées différentes pour lire à la même
   hauteur. Chaque famille garde donc son échelle de cast, ce que le rapport
   présentait comme une divergence à supprimer.
6. **§2, « `--gq-field-*-compact` sans contrepartie » : à moitié faux.**
   `select.field` est bien mort et a été supprimé, mais `--gq-field-radius-compact`
   et `--gq-field-padding-compact` sont vivants — `.field.compact` les lit, et
   `<gq-input compact>` est ce que `<gq-account>` dessine pour renommer un profil
   (`pages/gq-account.ts:755`). Ils restent.
7. **§1.7, les épaisseurs d'icône ne peuvent pas être exercées ici.** La banque
   de ce thème est Phosphor en coupe `fill` : il n'y a pas un seul `stroke` à
   épaissir. `--gq-icon-stroke` / `-stroke-bold` sont déclarés avec le commentaire
   qui dit l'essentiel (tout jeu vectoriel en circulation écrit `stroke-width`
   en **attribut de présentation**, qu'aucune custom property n'atteint — il faut
   le retirer à la génération), mais rien ne les lit.
8. **Deux autres tokens de la phase 0 restent sans lecteur, et c'est assumé** :
   `--gq-measure-text` (rien dans cette app ne borne une longueur de ligne : tout
   texte est borné par sa carte) et `--gq-tilt-1..2` (aucune feuille n'est
   inclinée ici — elles sont découpées de travers à la place). Ils existent parce
   que ce sont des axes dont une direction est faite, pas parce qu'ils servent.
9. **§1.2, la famille `--gq-texture-*` « ouverte » n'a pas été créée sous ce
   nom.** Un composite mort n'aide personne : ce qui a été livré, ce sont les axes
   (`--gq-hatch-*`, `--gq-grid-*`, `--gq-weave-*`) **plus** le composite
   `--gq-hatch`, qui est lu pour de bon par `#map.sea-mode`. La leçon du rapport
   — une custom property peut porter une liste de calques `background` entière —
   est donc démontrée sur un cas vivant plutôt que déclarée sur un cas mort.
10. **La liste de fin de §4 a été essayée, pas retenue.** Voir ci-dessous.

---

## Ce qui a été essayé puis écarté

- **Donner à `--gq-color-border-subtle` une vraie valeur de filet**
  (`var(--gq-creme-300)`). Essayé, capturé, comparé sur `/account/devices`, qui
  est son seul lecteur (`pages/gq-account.ts:161`). **La différence est
  imperceptible** : les lignes sont déjà `--gq-color-surface-raised` sur
  `--gq-color-surface` et espacées, le filet n'ajoute rien. Le nom continue de
  promettre une graduation et de livrer un booléen — c'est une décision qui
  reste ouverte, pas un gain visible, donc reverté.
- **Mélanger les lavis vers `--gq-color-surface` plutôt que vers `transparent`.**
  Non fait : sur crème, `color-mix(accent 30%, transparent)` donne déjà l'ambre
  sur kraft attendu, et la correction demande de savoir _quel_ fond est dessous —
  ce qu'un token de niveau 2 ne sait pas (c'est le point 7 de la phase 2,
  `--gq-surface-current`).
- **Renommer `--gq-color-overlay` / `-scrim` en `--gq-color-veil-*`.** Non fait,
  et le reproche ne mord pas dans cette direction : les deux sont
  `rgb(var(--gq-scrim-rgb) / …)`, du bleu de la table sur la table, et ils
  assombrissent bel et bien. Le nom est exact ici.

---

## Ce qui reste ouvert

### Phase 2, les points non pris (relevés, pas décidés)

1. **Livrer le niveau 2 comme fragment `css` réutilisable, un jeu par matière.**
   C'est la seule réponse à « deux matières dans une app », et la règle (a)
   nouvellement écrite dit exactement pourquoi : re-pointer un rôle sur un hôte
   intermédiaire arrive trop tard pour les dérivés déclarés sur `:root`. Non
   décidé — c'est une duplication du niveau 2, ce que l'architecture ne prévoit
   pas.
2. **Les API qui portent de la présentation.** `<gq-page>` a déjà sa propriété
   `icon: IconName` (le thème papier l'a faite). Restent `Tab.label: string`
   (`design-system/components/gq-tabs.ts:17`), qui empêche les onglets de « Mon
   compte » de porter un picto, et `ModeGroup.icon` (`game/core/types.ts`), qui
   ferait de `game/core` → `design-system` un couplage nouveau.
3. **Un fragment `readout`** pour le couple « grand chiffre + petite unité »,
   réimplémenté à trois tailles dans `gq-stats`, `gq-recap` et `gq-hud` ; et un
   rôle de niveau 2 pour « la place qu'occupe l'état vide d'une liste » —
   `design-system/components/gq-loading.ts` porte toujours le commentaire
   « Kept equal to `--gq-message-empty-padding` by hand », sur
   `--gq-loading-padding` (le rapport le situait sur `--gq-loading-delay` ; §5 le
   corrige déjà).
4. **Un token de forme d'angle** (`--gq-corner: round | cut | stepped`), et
   sortir `--gq-radius-pill` / `-circle` de l'échelle : ce sont des _formes_
   rangées dans une graduation de douceur.
5. **`--gq-map-stroke-unit`** : les dix-huit `--gq-map-stroke-width-*` restent
   dix-huit littéraux sans unité, dont `-sea-rim: 15.6` qui est « `-sea` plus un
   cheveu » calculé à la main.
6. **`--gq-surface-current`** : la convention par laquelle un composant déclare
   son propre fond. Ce qui la rend concrète maintenant, c'est que la famille
   `--gq-color-on-*` en est la moitié manquante : on sait dire _ce qu'on écrit
   sur_ une surface, pas _quelle surface on est_.
7. **Un lint CSS.** Deux règles reposent aujourd'hui sur la seule discipline :
   interdire un nom de niveau 1 hors de `tokens/`, et interdire un ton nu sur
   `color:`. La règle (c) le dit dans `semantic.css` et rien ne la tient.
8. **Sortir la copie française de `game/engine/`** : `place.ts:171` et
   `end.ts:72,77,79,89` portent toujours 🎯🎉👏 en dur.

### Autres dettes relevées en chemin

- **`--gq-map-guess-real: var(--gq-color-success)`** (`game/styles/map.css`) est
  le dernier emprunt d'un ton de message par la carte, que §1.5 ne listait pas.
  L'épingle du lieu réel se pose sur la France pâle, où le vert-700 se lit mieux
  que le vert-500 des zones — d'où un rôle propre (`--gq-color-mark-*`) plutôt
  qu'un rebranchement mécanique.
- **`game/lib/fx.ts` lit `--gq-color-text` comme couleur de confetti.** Ce n'est
  plus une violation du sens unique (c'est du niveau 2), mais c'est de l'encre
  brune projetée sur une table bleue : le rôle voulu est probablement
  `--gq-color-on-canvas`.
- **`--gq-letter-spacing-numeric` n'est lu que par le classement.** Les
  compteurs du bandeau (`components/gq-hud.ts`, `.stat b`) gardent
  `--gq-letter-spacing-tight` : c'est une rangée de relevés, pas une colonne, et
  le resserrement y est un choix. À trancher si le bandeau devient une colonne.
- **La barre d'onglets de « Mon compte » déborde à 375 px** : `gq-tabs` est un
  `display: flex` sans `overflow-x` ni retour à la ligne, et « Supprimer » sort
  de l'écran. Antérieur à ce travail, et pas un problème de tokens — une décision
  de structure, comme le `<gq-hud>` d'aurora.
