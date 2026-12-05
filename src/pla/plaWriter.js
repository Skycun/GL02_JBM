const fs = require('fs');
const path = require('path');
const { JOURS, NB_CRENEAUX, trancheToHoraire } = require('../model/Planning');
const { ensureCanWrite } = require('../utils/fileUtils');
const { lireNomFichier, lireCellule, estAdresse, LIGNE_JOURS } = require('./plaParser');

// SPEC6 : enregistrement d'un Planning au format PlanInfo (.pla)

// Texte à écrire dans une case : le texte d'origine si on l'a (fichier .pla chargé),
// sinon on le reconstruit (planning issu d'un import .ics par exemple)
function texteCellule(creneau, typeVue) {
	if (creneau.raw) {
		return creneau.raw.trim();
	}
	if (typeVue === 'Dom') {
		const prestation = creneau.prestation || '';
		return creneau.intervenant ? prestation + ' (' + creneau.intervenant + ')' : prestation;
	}
	return (creneau.domicile || '') + ' (' + (creneau.adresse || '') + ')';
}

// Génère les 50 lignes du fichier (fins de ligne CRLF comme les fichiers de PlanInfo)
function genererTextePla(planning) {
	const lignes = [];
	lignes.push('### ' + planning.nom + ' -- ' + planning.info);
	lignes.push(LIGNE_JOURS);

	for (let t = 0; t < NB_CRENEAUX; t++) {
		let ligne = '';
		for (let j = 0; j < JOURS.length; j++) {
			const creneau = planning.getSlot(j, t);
			ligne += (creneau ? texteCellule(creneau, planning.typeVue) : 'vide') + ';';
		}
		lignes.push(ligne);
	}
	return lignes.join('\r\n') + '\r\n';
}

// Liste tout ce qui empêche d'écrire ce planning dans ce fichier (liste vide si tout va bien)
function verifierAvantEcriture(planning, cheminSortie) {
	const problemes = [];

	const infosNom = lireNomFichier(cheminSortie);
	if (!infosNom) {
		problemes.push('nom de fichier "' + path.basename(cheminSortie) + '" non conforme (attendu S<semaine>_Dom_<nom>.pla ou S<semaine>_Int_<nom>.pla)');
		return problemes;
	}
	if (infosNom.typeVue !== planning.typeVue) {
		problemes.push('le planning est de type ' + planning.typeVue + ' mais le nom de fichier indique ' + infosNom.typeVue);
	}
	if (infosNom.semaineDebut !== planning.semaineDebut || infosNom.semaineFin !== planning.semaineFin) {
		problemes.push('les semaines du nom de fichier ne correspondent pas à celles du planning');
	}

	if (!planning.info || /[;\r\n]/.test(planning.nom + planning.info)) {
		problemes.push('en-tête impossible à écrire : nom ou ' + (planning.typeVue === 'Dom' ? 'adresse' : 'profession') + ' manquant ou contenant ";"');
	} else if (planning.typeVue === 'Dom' && !estAdresse(planning.info)) {
		problemes.push('adresse du domicile invalide : "' + planning.info + '"');
	}

	// chaque case doit pouvoir être relue par le parseur
	for (let j = 0; j < JOURS.length; j++) {
		for (let t = 0; t < NB_CRENEAUX; t++) {
			const creneau = planning.getSlot(j, t);
			if (creneau) {
				const texte = texteCellule(creneau, planning.typeVue);
				if (texte === 'vide' || !lireCellule(texte, planning.typeVue, planning.nom, planning.info)) {
					problemes.push('case invalide le ' + JOURS[j] + ' à ' + trancheToHoraire(t) + ' : "' + texte + '"');
				}
			}
		}
	}
	return problemes;
}

// Écrit le planning dans cheminSortie. Sans force, refuse d'écraser un fichier existant (SPEC_NF4).
// Lève une erreur sans rien écrire si le nom ou le contenu ne sont pas conformes.
function enregistrerPla(planning, cheminSortie, force) {
	const problemes = verifierAvantEcriture(planning, cheminSortie);
	if (problemes.length > 0) {
		throw new Error('Enregistrement annulé : ' + problemes.join(' ; '));
	}
	ensureCanWrite(cheminSortie, force);
	fs.writeFileSync(cheminSortie, genererTextePla(planning), 'utf8');
	return cheminSortie;
}

module.exports = {
	genererTextePla: genererTextePla,
	verifierAvantEcriture: verifierAvantEcriture,
	enregistrerPla: enregistrerPla
};
