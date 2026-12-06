# Outil de gestion des plannings ADOM

Petit outil en ligne de commande (Node.js) conçu pour compléter PlanInfo chez **Adom**.
Il fonctionne 100 % en local (aucun envoi sur Internet) et permet aux chefs de secteur de :

- vérifier que des fichiers `.pla` sont bien formés ;
- consulter le planning d'un domicile avec les disponibilités de ses intervenants ;
- repérer automatiquement les conflits entre plannings ;
- exporter et importer des agendas au format iCalendar (`.ics`) ;
- générer les graphiques du rapport d'activité en `.svg` ou `.png`.

---

## Installation

Prérequis : **Node.js 18+** (version LTS recommandée).

```bash
git clone <url-du-depot>
cd GL02_JBM
npm install
```

Pour vérifier que tout tourne bien :

```bash
npm test
node cli.js --help
```

Pour voir toutes les options d'une commande précise : `node cli.js <commande> --help`.

---

## Deux options utiles à connaître

- **`--tolerant`** : dans le dossier `data/` fourni, `S20_Int_Gross.pla` contient un résidu `;8h` à la fin de la ligne 18. Par défaut, l'outil bloque et indique la ligne exacte. Ajoute `--tolerant` pour ignorer ce type de résidu (avec un avertissement) et continuer.
- **`--force`** : par sécurité, aucune commande n'écrase un fichier existant (`.ics`, `.pla`, `.svg`, `.png`). Ajoute `--force` si tu veux remplacer un fichier déjà présent.

---

## Commandes principales

### Vérifier des fichiers `.pla`

```bash
node cli.js verifier data/planningDom/S20_Dom_Alberti.pla
node cli.js verifier data/
node cli.js verifier data/ --tolerant
```

### Consulter le planning d'un domicile

Affiche les prestations prévues chez un bénéficiaire, ainsi que les plages où ses intervenants sont déjà occupés ailleurs ou disponibles.

```bash
node cli.js consulter data/ --domicile Alberti --semaine 20 --tolerant
node cli.js consulter data/ --domicile Alberti --semaine 20 --jour lundi --tolerant
node cli.js consulter data/ --domicile Alberti --semaine 20 --intervenant "C. Gross" --tolerant
```

### Détecter les conflits

Cherche les doubles affectations d'un intervenant, les chevauchements au domicile et les incohérences entre un fichier domicile et un fichier intervenant.

```bash
node cli.js conflits data/ --tolerant
node cli.js conflits data/ --semaine 20 --tolerant
node cli.js conflits spec/fixtures/recette
```

### Exporter / importer au format iCalendar (`.ics`)

```bash
# Export d'un planning .pla vers .ics
node cli.js exporter-ics data/planningDom/S20_Dom_Alberti.pla --out alberti_s20.ics --annee 2026
node cli.js exporter-ics data/planningInterv/S20_Int_Gross.pla --out gross_s20.ics --annee 2026 --tolerant

# Import d'un .ics (avec détection de conflits et/ou sauvegarde en .pla)
node cli.js importer-ics agenda.ics --annee 2026 --semaine 20 --intervenant "P. Dupont" --profession Infirmier
node cli.js importer-ics gross_s20.ics --annee 2026 --semaine 20 --conflits data/ --tolerant --out S20_Int_Gross.pla
```

### Générer les graphiques (`.svg` ou `.png`)

```bash
# Nombre d'intervenants distincts par jour pour un domicile sur une semaine
node cli.js graphe-domicile data/ --semaine 20 --domicile Alberti --tolerant --out alberti_s20.svg

# Évolution du nombre d'interventions par semaine
node cli.js graphe-semaines data/ --debut 17 --fin 24 --domicile Alberti --tolerant --out alberti_s17_24.png
```

---

## Côté développeurs (projet GL02)

Projet réalisé dans le cadre de l'UE **GL02 (UTT)** à partir du cahier des charges [docs/livrable.pdf](docs/livrable.pdf).

### Organisation du repo

```text
cli.js               Point d'entrée CLI (Caporal)
src/
  model/             Modèle commun Planning (grille 7 jours x 48 créneaux)
  utils/             Parcours des fichiers, protection --force, export Vega-Lite
  pla/               Lecture, validation et écriture des fichiers .pla
  services/          Consultation d'un domicile et détection de conflits
  ical/              Export et import iCalendar (.ics) avec ical.js
  graphiques/        Calculs et specs Vega-Lite pour les deux graphiques
spec/                Tests unitaires Jasmine + jeux de recette dans spec/fixtures/
data/                Jeu de données fourni (data_SujetA)
docs/                Cahier des charges de référence (livrable.pdf)
```

### Correspondance avec les spécifications du cahier des charges

| Exigence | Module / commande |
|---|---|
| SPEC1 | `src/pla/plaParser.js` — commande `verifier` |
| SPEC2 | `src/services/consultation.js` — commande `consulter` |
| SPEC3 | `src/services/conflits.js` — commande `conflits` |
| SPEC4 | `src/ical/icalExport.js` — commande `exporter-ics` |
| SPEC5 | `src/ical/icalImport.js` — commande `importer-ics` |
| SPEC6 | `src/pla/plaWriter.js` — option `--out` de `importer-ics` |
| SPEC7 | `src/graphiques/spec7.js` — commande `graphe-semaines` |
| SPEC8 | `src/graphiques/spec8.js` — commande `graphe-domicile` |
| SPEC9 | `cli.js` et fichiers `commandes.js` / `icalCommands.js` |

Des fichiers `.pla` supplémentaires pour la recette (cas avec conflits et cas d'erreur ligne 18) sont disponibles dans `spec/fixtures/recette/` et `spec/fixtures/recette-erreurs/`.
