# Outil de plannings Adom (GL02 A26, sujet A, phase 2)

Outil en ligne de commande, écrit en JavaScript (Node.js), qui complète le logiciel PlanInfo de l'association Adom. Il lit les plannings `.pla`, détecte les conflits, exporte et importe des agendas iCalendar (`.ics`) et produit les deux graphiques du rapport d'activité.

Cahier des charges de référence : `docs/livrable.pdf` (Groupe CIA, version 1.0 du 02/11/2026).

## Installation

Prérequis : Node.js 18 ou plus récent (version LTS conseillée).

```bash
git clone <url-du-depot>
cd <dossier-du-depot>
npm install
```

Le logiciel fonctionne entièrement hors ligne (SPEC_NF4). Les graphiques sont produits en `.svg` ou en `.png`.

Lancer les tests :

```bash
npm test
```

## Aide

```bash
node cli.js --help                  # liste des commandes
node cli.js help <commande>         # aide détaillée d'une commande
node cli.js <commande> --help
node cli.js readme                  # affiche ce fichier
```

Un code de retour 0 indique un succès. Un code différent de 0 indique une erreur, expliquée en français sur la sortie d'erreur.

## Commandes

Le jeu de données fourni contient une ligne mal formée (`;8h` en ligne 18 de `data/planningInterv/S20_Int_Gross.pla`). Les commandes qui lisent tout le dossier `data/` ont donc besoin de l'option `--tolerant`, sinon elles s'arrêtent sur cette erreur.

### `verifier` : charger et vérifier des fichiers .pla (SPEC1)

```bash
node cli.js verifier data/planningDom/S20_Dom_Alberti.pla
node cli.js verifier data/
node cli.js verifier data/ --tolerant
```

| Paramètre | Rôle |
|---|---|
| `<chemin>` | fichier `.pla` ou dossier (obligatoire) |
| `--tolerant` | ignore un texte en trop après le 7e `;` d'une ligne, avec un avertissement |

En mode normal, un fichier mal formé est refusé avec son nom et le numéro exact de la ligne fautive (exemple réel : `;8h` en ligne 18 de `S20_Int_Gross.pla`).

### `consulter` : planning d'un domicile et contraintes des intervenants (SPEC2)

```bash
node cli.js consulter data/ --domicile Alberti --semaine 20 --tolerant
node cli.js consulter data/ --domicile Alberti --semaine 20 --jour lundi --tolerant
node cli.js consulter data/ --domicile Alberti --semaine 20 --intervenant "C. Gross" --tolerant
```

| Paramètre | Rôle |
|---|---|
| `<chemin>` | fichier ou dossier de plannings (obligatoire) |
| `--domicile <nom>` | domicile à afficher (obligatoire si on passe un dossier) |
| `--semaine <n>` | semaine (obligatoire si les fichiers couvrent plusieurs semaines) |
| `--jour <jour>` | n'affiche qu'un jour (facultatif) |
| `--intervenant <nom>` | n'affiche qu'un intervenant (facultatif) |
| `--tolerant` | ignore un texte en trop après le 7e `;` d'une ligne, avec un avertissement (facultatif) |

### `conflits` : détection des conflits entre plannings (SPEC3)

```bash
node cli.js conflits data/ --tolerant
node cli.js conflits data/ --semaine 20 --tolerant
```

| Paramètre | Rôle |
|---|---|
| `<chemin>` | dossier(s) ou fichiers `.pla` à contrôler (obligatoire) |
| `--semaine <n>` | limite l'analyse à une semaine (facultatif) |
| `--tolerant` | analyse même si un fichier contient un résidu de fin de ligne (facultatif) |

Trois types de conflits sont recherchés : intervenant prévu à deux endroits au même créneau, deux interventions simultanées au même domicile, incohérence entre le fichier d'un domicile et celui d'un intervenant.

### `exporter-ics` : export d'un planning .pla vers iCalendar (SPEC4)

```bash
node cli.js exporter-ics data/planningInterv/S20_Int_Gross.pla --out gross_s20.ics --annee 2026
node cli.js exporter-ics data/planningDom/S21_52_Dom_Alberti.pla --out alberti_s30.ics --semaine 30 --force
```

| Paramètre | Rôle |
|---|---|
| `<chemin>` | fichier `.pla` source (obligatoire) |
| `--out <fichier.ics>` | fichier produit (obligatoire) |
| `--annee <aaaa>` | année de référence (par défaut l'année en cours) |
| `--semaine <n>` | semaine à exporter (facultatif) |
| `--force` | autorise le remplacement d'un fichier existant |

### `importer-ics` : import d'un agenda iCalendar (SPEC5)

```bash
node cli.js importer-ics agenda_libéral.ics --annee 2026 --semaine 20 --intervenant "P. Durand" --profession Kinésithérapeute
node cli.js importer-ics agenda_libéral.ics --annee 2026 --semaine 20 --conflits data/
node cli.js importer-ics agenda_libéral.ics --annee 2026 --semaine 20 --out S20_Int_Durand.pla
```

| Paramètre | Rôle |
|---|---|
| `<chemin>` | fichier `.ics` (obligatoire) |
| `--annee <aaaa>`, `--semaine <n>` | semaine à extraire (obligatoires) |
| `--intervenant <nom>`, `--profession <métier>` | si absents du fichier `.ics` |
| `--conflits <dossier>` | lance la détection de conflits avec les plannings Adom (SPEC3) |
| `--out <fichier.pla>` | enregistre le résultat au format PlanInfo (SPEC6) |
| `--force` | autorise le remplacement d'un fichier existant |

L'enregistrement `.pla` (SPEC6) produit un fichier de 50 lignes, avec un nom de la forme `S<semaine>_Dom_<nom>.pla` ou `S<semaine>_Int_<nom>.pla`.

### `graphe-semaines` : nombre d'interventions par semaine (SPEC7)

```bash
node cli.js graphe-semaines data/ --tolerant --out interventions.svg
node cli.js graphe-semaines data/ --debut 17 --fin 24 --domicile Alberti --tolerant --out alberti_S17-S24.svg
node cli.js graphe-semaines data/ --intervenant "C. Gross" --tolerant --out gross.svg --force
```

| Paramètre | Rôle |
|---|---|
| `<chemin>` | fichier `.pla` ou dossier (obligatoire) |
| `--out <fichier>` | image `.svg` ou `.png` (obligatoire) |
| `--debut <n>`, `--fin <n>` | bornes de semaines (facultatif) |
| `--domicile <nom>`, `--intervenant <nom>` | filtres (facultatif) |
| `--force` | autorise le remplacement d'un fichier existant |

Règles de calcul :
- des créneaux consécutifs identiques le même jour forment 1 intervention (1h30 de ménage = 1 intervention) ;
- une intervention présente à la fois dans le fichier du domicile et dans celui de l'intervenant n'est comptée qu'une fois. Quand le planning d'un domicile est chargé, il fait foi pour ce domicile. Les créneaux des fichiers intervenant ne sont comptés que pour les domiciles sans planning chargé ;
- avec `--intervenant`, les cellules de domicile sans nom d'intervenant (ex. `Aide ménagère`) ne sont pas comptées.

Le terminal affiche aussi le nombre d'interventions de chaque semaine et le total.

### `graphe-domicile` : intervenants distincts par jour pour un domicile (SPEC8)

```bash
node cli.js graphe-domicile data/planningDom/S20_Dom_Alberti.pla --semaine 20 --out alberti_s20.svg
node cli.js graphe-domicile data/ --semaine 20 --domicile Alberti --tolerant --out alberti_s20.svg --force
```

| Paramètre | Rôle |
|---|---|
| `<chemin>` | fichier `.pla` du domicile ou dossier (obligatoire) |
| `--semaine <n>` | semaine (obligatoire) |
| `--domicile <nom>` | domicile (obligatoire si plusieurs domiciles couvrent la semaine) |
| `--out <fichier>` | image `.svg` ou `.png` (obligatoire) |
| `--force` | autorise le remplacement d'un fichier existant |

Règles de calcul :
- une même personne venue matin et soir compte pour 1 intervenant ce jour-là ;
- un jour sans visite vaut 0 ;
- `Repas(Sodoxa)` et `Repas (Sodoxa)` désignent le même intervenant (Sodoxa) ;
- une cellule sans parenthèses (ex. `Aide ménagère`) compte pour 1 intervenant, identifié par la prestation.

Le terminal rappelle la valeur des 7 jours et le nom des intervenants.

## Protection des fichiers (SPEC_NF4)

Aucune commande n'écrase un fichier existant sans l'option `--force`. Aucune donnée n'est envoyée sur Internet.

## Fichiers de test (recette)

Les fichiers de recette sont rangés dans `spec/fixtures/` pour ne pas se mélanger au jeu de données fourni dans `data/`.

Sur le jeu de données fourni, les graphiques retrouvent les valeurs des maquettes du CdC : SPEC8 pour M. Alberti en semaine 20 donne 4, 1, 1, 1, 3, 1, 2 (figure 2) et SPEC7 pour M. Alberti de S17 à S24 donne 17, 17, 17, 19, 22, 22, 22, 22 (figure 1).


| Fichier | Contenu |
|---|---|
| `spec/fixtures/recette/planningDom/S20_Dom_Martin.pla` | domicile Mme Martin, semaine 20. Cas `Repas(Sodoxa)` sans espace, cellules `Aide ménagère` sans parenthèses, Sodoxa présent midi et soir. Valeurs SPEC8 attendues : 2, 1, 0, 2, 3, 1, 0 |
| `spec/fixtures/recette/planningDom/S21_23_Dom_Martin.pla` | même domicile, semaines 21 à 23 (période sur plusieurs semaines), un repas en plus le dimanche |
| `spec/fixtures/recette/planningDom/S20_Dom_Durand.pla` | domicile M. Durand, semaine 20 |
| `spec/fixtures/recette/planningInterv/S20_Int_Petit.pla` | intervenante C. Petit, semaine 20 |
| `spec/fixtures/recette-erreurs/S20_Int_Roux.pla` | fichier volontairement faux : `8h` après le 7e `;` en ligne 18 (SPEC1) |

Conflits prévus dans `spec/fixtures/recette` (SPEC3) :
- C. Petit est le lundi à 08h00 chez Mme Martin (07h30 à 09h00) et chez M. Durand (08h00 à 08h30) : intervenant à deux endroits ;
- incohérences croisées entre les fichiers domicile et `S20_Int_Petit.pla` : lundi chez M. Durand (08h00 côté domicile, 10h00 côté intervenant) et jeudi 07h30 chez Mme Martin (absent du fichier intervenant).

Valeurs SPEC7 attendues sur `spec/fixtures/recette` : S20 = 12, S21 = 11, S22 = 11, S23 = 11.

## Organisation du code

Le cœur métier est séparé de l'interface en ligne de commande (SPEC_NF1) :

| Dossier | Contenu |
|---|---|
| `src/model/Planning.js` | modèle commun d'un planning (grille 7 jours x 48 créneaux, regroupement en interventions) |
| `src/utils/` | utilitaires communs (liste des .pla, protection `--force`, export Vega-Lite en .svg/.png) |
| `src/graphiques/` | calculs et graphiques SPEC7 et SPEC8 |
| `spec/` | tests Jasmine, et `spec/fixtures/` pour les fichiers de recette |
| `data/` | jeu de données fourni (data_SujetA) |
| `docs/` | cahier des charges du Groupe CIA |
| `cli.js` | déclaration des commandes (Caporal) |
