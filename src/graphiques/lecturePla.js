const fs = require('fs');
const path = require('path');
const { Planning, createCreneau } = require('../model/Planning');
const { listPlaFiles } = require('../utils/fileUtils');

// LECTURE PROVISOIRE des fichiers .pla pour les graphiques (SPEC7 et SPEC8).
// Le vrai chargement avec vérification stricte et --tolerant (SPEC1) est fait par
// Jules sur feat/planinfo-pla. Quand il est mergé, il suffit de remplacer
// chargerPlannings() par son chargeur dans src/graphiques/commandes.js :
// les graphiques utilisent seulement des objets Planning.

const REGEX_NOM = /^S(\d{1,2})(?:_(\d{1,2}))?_(Dom|Int)_([A-Za-z0-9-]+)\.pla$/;

// Récupère le type de vue et les semaines depuis le nom du fichier (ex: S1_19_Dom_Alberti.pla)
function lireNomFichier(cheminFichier) {
	const nom = path.basename(cheminFichier);
	const m = nom.match(REGEX_NOM);
	if (!m) {
		throw new Error('Nom de fichier .pla non conforme : ' + nom);
	}
	const debut = Number(m[1]);
	const fin = m[2] ? Number(m[2]) : debut;
	return { typeVue: m[3], semaineDebut: debut, semaineFin: fin };
}

// Découpe "texte (parenthèse)", accepte aussi "Repas(Sodoxa)" sans espace
function decouperCellule(cellule) {
	const texte = cellule.trim();
	const m = texte.match(/^(.*?)\s*\((.*)\)\s*$/);
	if (m) {
		return { avant: m[1].trim(), parenthese: m[2].trim() };
	}
	return { avant: texte, parenthese: null };
}

// Transforme une cellule du fichier en créneau (null si "vide")
function lireCellule(planning, cellule) {
	if (!cellule || cellule.trim() === '' || cellule.trim().toLowerCase() === 'vide') {
		return null;
	}
	const morceaux = decouperCellule(cellule);
	if (planning.typeVue === 'Dom') {
		// ex: "Infirmière (C. Gross)" ou "Aide ménagère" (intervenant non nommé)
		return createCreneau(cellule.trim(), planning.nom, planning.info, morceaux.parenthese, morceaux.avant);
	}
	// ex: "M. Jeannot (5, rue Parnas, 99117 Tiloint)"
	return createCreneau(cellule.trim(), morceaux.avant, morceaux.parenthese, planning.nom, planning.info);
}

// Lit un fichier .pla et renvoie un objet Planning
function lireFichierPla(cheminFichier) {
	const infosNom = lireNomFichier(cheminFichier);
	const lignes = fs.readFileSync(cheminFichier, 'utf8').replace(/^﻿/, '').split(/\r?\n/);

	const entete = lignes[0] || '';
	if (!entete.startsWith('###')) {
		throw new Error(path.basename(cheminFichier) + ', ligne 1 : en-tête ### attendu');
	}
	const morceauxEntete = entete.replace(/^###\s*/, '').split(' -- ');
	const nom = morceauxEntete[0];
	const info = morceauxEntete.slice(1).join(' -- ');

	const planning = new Planning(
		infosNom.typeVue,
		nom,
		info,
		infosNom.semaineDebut,
		infosNom.semaineFin,
		cheminFichier
	);

	// Lignes 3 à 50 : une tranche de 30 min par ligne, 7 cellules séparées par ';'
	for (let t = 0; t < 48; t++) {
		const cellules = (lignes[t + 2] || '').split(';');
		for (let j = 0; j < 7; j++) {
			planning.setSlot(j, t, lireCellule(planning, cellules[j]));
		}
	}
	return planning;
}

// Charge un fichier .pla ou tous les .pla d'un dossier
function chargerPlannings(chemin) {
	const fichiers = listPlaFiles(chemin);
	const plannings = [];
	for (let i = 0; i < fichiers.length; i++) {
		plannings.push(lireFichierPla(fichiers[i]));
	}
	return plannings;
}

module.exports = {
	chargerPlannings: chargerPlannings,
	lireFichierPla: lireFichierPla,
	lireCellule: lireCellule,
	decouperCellule: decouperCellule
};
