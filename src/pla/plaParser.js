const fs = require('fs');
const path = require('path');
const { Planning, JOURS, NB_CRENEAUX, createCreneau } = require('../model/Planning');
const { listPlaFiles } = require('../utils/fileUtils');

// SPEC1 : chargement et vérification des fichiers .pla (grammaire ABNF 4.3.1 du livrable)

const NB_LIGNES = 2 + NB_CRENEAUX;
const LIGNE_JOURS = JOURS.join(';');

const REGEX_NOM = /^S(\d{1,2})(?:_(\d{1,2}))?_(Dom|Int)_([\p{L}0-9-]+)\.pla$/u;
const REGEX_ENTETE = /^### ([^;]+?) -- ([^;]+)$/;
// ex: 55 bis, rue Pinel, 99117 Tiloint
const REGEX_ADRESSE = /^\d+(?: (?:bis|ter))?, [^;]+, \d{5} [^,;\d]+$/;
// ex: "Infirmière (C. Gross)", "Aide ménagère", "Repas(Sodoxa)"
const REGEX_CELLULE_DOM = /^([^;()]+?)\s*(?:\(([^;()]+)\))?$/;
// ex: "M. Jeannot (5, rue Parnas, 99117 Tiloint)"
const REGEX_CELLULE_INT = /^([^;()]+?)\s*\(([^;()]+)\)$/;

// Lit le type de vue et les semaines dans le nom du fichier (ex: S1_19_Int_Gros.pla)
// Renvoie null si le nom n'est pas conforme
function lireNomFichier(cheminFichier) {
	const m = path.basename(cheminFichier).match(REGEX_NOM);
	if (!m) {
		return null;
	}
	const debut = Number(m[1]);
	const fin = m[2] ? Number(m[2]) : debut;
	if (debut < 1 || fin > 53 || debut > fin) {
		return null;
	}
	return { typeVue: m[3], semaineDebut: debut, semaineFin: fin, identifiant: m[4] };
}

function estAdresse(texte) {
	return REGEX_ADRESSE.test(texte.trim());
}

// Transforme le texte d'une cellule en créneau, ou renvoie null si la cellule est mal formée
// En Dom : domicile = le bénéficiaire du fichier ; en Int : intervenant = la personne du fichier
function lireCellule(texte, typeVue, nom, info) {
	if (typeVue === 'Dom') {
		const m = texte.match(REGEX_CELLULE_DOM);
		if (!m) {
			return null;
		}
		return createCreneau(texte, nom, info, m[2] ? m[2].trim() : null, m[1]);
	}

	const m = texte.match(REGEX_CELLULE_INT);
	if (!m || !estAdresse(m[2])) {
		return null;
	}
	return createCreneau(texte, m[1], m[2].trim(), nom, info);
}

// Vérifie une ligne de créneaux (lignes 3 à 50) et renvoie ses 7 cellules, ou null en cas d'erreur
function lireLigneCreneaux(ligne, numLigne, entete, typeVue, options, resultat) {
	const morceaux = ligne.split(';');
	if (morceaux.length < 8) {
		resultat.erreurs.push({ ligne: numLigne, message: (morceaux.length - 1) + ' point-virgules trouvés au lieu de 7' });
		return null;
	}

	// tout ce qui suit le 7e ';' (ex: "8h" dans S20_Int_Gross.pla)
	const enTrop = morceaux.slice(7).join(';');
	if (enTrop.trim() !== '') {
		if (!options.tolerant) {
			resultat.erreurs.push({ ligne: numLigne, message: 'texte en trop après le 7e point-virgule : "' + enTrop + '"' });
			return null;
		}
		resultat.avertissements.push({ ligne: numLigne, message: 'texte ignoré après le 7e point-virgule : "' + enTrop + '"' });
	}

	const cellules = [];
	let ok = true;
	for (let j = 0; j < JOURS.length; j++) {
		const texte = morceaux[j].trim();
		let creneau = null;

		if (texte === '') {
			resultat.erreurs.push({ ligne: numLigne, message: 'cellule du ' + JOURS[j] + ' vide (mettre "vide")' });
			ok = false;
		} else if (texte !== 'vide') {
			creneau = entete ? lireCellule(texte, typeVue, entete.nom, entete.info) : lireCellule(texte, typeVue, '', '');
			if (!creneau) {
				resultat.erreurs.push({ ligne: numLigne, message: 'cellule du ' + JOURS[j] + ' mal formée : "' + texte + '"' });
				ok = false;
			}
		}
		cellules.push(creneau);
	}
	return ok ? cellules : null;
}

// Analyse le contenu d'un fichier .pla
// options.tolerant : accepte un texte en trop après le 7e ';' (avec un avertissement)
// Renvoie { planning, erreurs, avertissements } ; planning vaut null s'il y a au moins une erreur
function analyserTexte(texte, cheminFichier, options) {
	options = options || {};
	const resultat = { planning: null, erreurs: [], avertissements: [] };

	const infosNom = lireNomFichier(cheminFichier);
	if (!infosNom) {
		resultat.erreurs.push({ ligne: null, message: 'nom de fichier non conforme (attendu S<semaine>_Dom_<nom>.pla ou S<semaine>_Int_<nom>.pla)' });
		return resultat;
	}
	const typeVue = infosNom.typeVue;

	const lignes = texte.replace(/^\uFEFF/, '').split(/\r?\n/);
	// une ou plusieurs lignes vides à la fin ne sont pas des erreurs
	while (lignes.length > 0 && lignes[lignes.length - 1].trim() === '') {
		lignes.pop();
	}

	if (lignes.length < NB_LIGNES) {
		resultat.erreurs.push({ ligne: lignes.length + 1, message: 'fichier incomplet : ' + lignes.length + ' lignes au lieu de ' + NB_LIGNES });
	} else if (lignes.length > NB_LIGNES) {
		resultat.erreurs.push({ ligne: NB_LIGNES + 1, message: 'lignes en trop, le fichier doit faire ' + NB_LIGNES + ' lignes' });
	}

	// Ligne 1 : ### Nom -- Adresse (Dom) ou ### Nom -- Profession (Int)
	let entete = null;
	const m = (lignes[0] || '').trim().match(REGEX_ENTETE);
	if (!m) {
		const attendu = typeVue === 'Dom' ? 'Adresse' : 'Profession';
		resultat.erreurs.push({ ligne: 1, message: 'en-tête invalide (attendu "### Nom -- ' + attendu + '")' });
	} else if (typeVue === 'Dom' && !estAdresse(m[2])) {
		resultat.erreurs.push({ ligne: 1, message: 'adresse du domicile invalide : "' + m[2] + '"' });
	} else {
		entete = { nom: m[1].trim(), info: m[2].trim() };
	}

	// Ligne 2 : les 7 jours
	if (lignes.length > 1) {
		const jours = lignes[1].trim();
		if (jours !== LIGNE_JOURS && jours !== LIGNE_JOURS + ';') {
			resultat.erreurs.push({ ligne: 2, message: 'ligne des jours invalide (attendu "' + LIGNE_JOURS + '")' });
		}
	}

	// Lignes 3 à 50 : tranche t = ligne - 3
	const grille = [];
	const derniere = Math.min(lignes.length, NB_LIGNES);
	for (let i = 2; i < derniere; i++) {
		grille.push(lireLigneCreneaux(lignes[i], i + 1, entete, typeVue, options, resultat));
	}

	if (resultat.erreurs.length > 0) {
		return resultat;
	}

	const planning = new Planning(typeVue, entete.nom, entete.info, infosNom.semaineDebut, infosNom.semaineFin, cheminFichier);
	for (let t = 0; t < NB_CRENEAUX; t++) {
		for (let j = 0; j < JOURS.length; j++) {
			planning.setSlot(j, t, grille[t][j]);
		}
	}
	resultat.planning = planning;
	return resultat;
}

function chargerFichierPla(cheminFichier, options) {
	let texte;
	try {
		texte = fs.readFileSync(cheminFichier, 'utf8');
	} catch (err) {
		throw new Error('Fichier illisible : ' + cheminFichier);
	}
	return analyserTexte(texte, cheminFichier, options);
}

// Vérifie un fichier .pla ou tous les .pla d'un dossier (sous-dossiers compris)
// Renvoie { plannings, rejets: [{ fichier, erreurs }], avertissements: [{ fichier, ligne, message }] }
function verifierChemin(chemin, options) {
	const fichiers = listPlaFiles(chemin);
	const bilan = { plannings: [], rejets: [], avertissements: [] };

	for (let i = 0; i < fichiers.length; i++) {
		const res = chargerFichierPla(fichiers[i], options);
		res.avertissements.forEach(function (a) {
			bilan.avertissements.push({ fichier: fichiers[i], ligne: a.ligne, message: a.message });
		});
		if (res.planning) {
			bilan.plannings.push(res.planning);
		} else {
			bilan.rejets.push({ fichier: fichiers[i], erreurs: res.erreurs });
		}
	}
	return bilan;
}

// Version simple pour les autres commandes : renvoie les plannings,
// ou lève une erreur avec le fichier et la ligne si un fichier est mal formé
function chargerPlannings(chemin, options) {
	const bilan = verifierChemin(chemin, options);
	if (bilan.rejets.length > 0) {
		const rejet = bilan.rejets[0];
		const erreur = rejet.erreurs[0];
		const ligne = erreur.ligne ? ', ligne ' + erreur.ligne : '';
		throw new Error(path.basename(rejet.fichier) + ligne + ' : ' + erreur.message + ' (option --tolerant possible si c\'est du texte en fin de ligne)');
	}
	return bilan.plannings;
}

module.exports = {
	lireNomFichier: lireNomFichier,
	lireCellule: lireCellule,
	estAdresse: estAdresse,
	analyserTexte: analyserTexte,
	chargerFichierPla: chargerFichierPla,
	verifierChemin: verifierChemin,
	chargerPlannings: chargerPlannings,
	LIGNE_JOURS: LIGNE_JOURS,
	NB_LIGNES: NB_LIGNES
};
