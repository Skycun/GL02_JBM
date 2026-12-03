const { JOURS, trancheToHoraire } = require('../model/Planning');

// Domicile concerné par une case : celui du créneau, sinon le nom du planning si c'est un Dom
function getDomicile(planning, creneau) {
	if (creneau.domicile) {
		return creneau.domicile;
	}
	return planning.typeVue === 'Dom' ? planning.nom : null;
}

// Intervenant concerné par une case : celui du créneau, sinon le nom du planning si c'est un Int
// Renvoie null si la case n'indique que la prestation (ex: "Aide ménagère")
function getIntervenant(planning, creneau) {
	if (creneau.intervenant) {
		return creneau.intervenant;
	}
	return planning.typeVue === 'Int' ? planning.nom : null;
}

// Renvoie la liste triée, sans doublon, des semaines couvertes par les plannings
function listerSemaines(plannings) {
	const semaines = new Set();
	for (let i = 0; i < plannings.length; i++) {
		const couvertes = plannings[i].getWeeks();
		for (let j = 0; j < couvertes.length; j++) {
			semaines.add(couvertes[j]);
		}
	}
	return Array.from(semaines).sort(function (a, b) {
		return a - b;
	});
}

// Renvoie les fichiers sources des plannings, sans doublon ni valeur vide
function listerFichiers(plannings) {
	const fichiers = new Set();
	for (let i = 0; i < plannings.length; i++) {
		if (plannings[i].fichierSource) {
			fichiers.add(plannings[i].fichierSource);
		}
	}
	return Array.from(fichiers);
}

// Décrit un créneau (ex: "Semaine 20, lundi 06h30-07h00")
function decrireMoment(semaine, jour, tranche) {
	return 'Semaine ' + semaine + ', ' + JOURS[jour] + ' ' +
		trancheToHoraire(tranche) + '-' + trancheToHoraire(tranche + 1);
}

module.exports = {
	getDomicile: getDomicile,
	getIntervenant: getIntervenant,
	listerSemaines: listerSemaines,
	listerFichiers: listerFichiers,
	decrireMoment: decrireMoment
};
