// But : créer un objet Planning en mémoire pour les tests, sans lire de fichier .pla.
//
// Paramètres :
// - typeVue : 'Dom' ou 'Int'
// - nom : nom du bénéficiaire (Dom) ou de l'intervenant (Int)
// - semaine : numéro de la semaine couverte (1 à 53)
// - cases : liste de [jour (0-6), tranche (0-47), domicile, intervenant, prestation]
//
// Exemple : C. Gross chez M. Alberti, le lundi de 06h30 à 07h00 en semaine 20
// const planning = fabriquerPlanning('Dom', 'M. Alberti', 20, [
// 	[0, 13, 'M. Alberti', 'C. Gross', 'Infirmière']
// ]);

const { Planning, createCreneau } = require('../../src/model/Planning');

function fabriquerPlanning(typeVue, nom, semaine, cases) {
	const planning = new Planning(typeVue, nom, '', semaine, semaine);

	for (let i = 0; i < cases.length; i++) {
		const [jour, tranche, domicile, intervenant, prestation] = cases[i];
		// Texte brut proche de celui d'un vrai fichier (pas d'adresse, les tests n'en ont pas besoin)
		let raw = domicile;
		if (typeVue === 'Dom') {
			raw = intervenant ? prestation + ' (' + intervenant + ')' : prestation;
		}
		const creneau = createCreneau(raw, domicile, null, intervenant, prestation);
		planning.setSlot(jour, tranche, creneau);
	}

	return planning;
}

module.exports = {
	fabriquerPlanning: fabriquerPlanning
};
