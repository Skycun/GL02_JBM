const { trancheToHoraire } = require('../model/Planning');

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

// Décrit une période de semaines (ex: "20" ou "21-52")
function formaterPeriode(semaineDebut, semaineFin) {
	if (semaineDebut === semaineFin) {
		return String(semaineDebut);
	}
	return semaineDebut + '-' + semaineFin;
}

// Liste les périodes des plannings, triées et sans doublon (ex: "1-19, 20, 21-52")
function formaterPeriodes(plannings) {
	const tries = plannings.slice().sort(function (a, b) {
		return a.semaineDebut - b.semaineDebut || a.semaineFin - b.semaineFin;
	});
	const periodes = new Set();
	for (let i = 0; i < tries.length; i++) {
		periodes.add(formaterPeriode(tries[i].semaineDebut, tries[i].semaineFin));
	}
	return Array.from(periodes).join(', ');
}

// Décrit une plage horaire, trancheFin étant exclue (ex: 15 et 18 -> "07h30-09h00")
function formaterPlage(trancheDebut, trancheFin) {
	return trancheToHoraire(trancheDebut) + '-' + trancheToHoraire(trancheFin);
}

module.exports = {
	getDomicile: getDomicile,
	getIntervenant: getIntervenant,
	listerSemaines: listerSemaines,
	listerFichiers: listerFichiers,
	formaterPeriode: formaterPeriode,
	formaterPeriodes: formaterPeriodes,
	formaterPlage: formaterPlage
};
