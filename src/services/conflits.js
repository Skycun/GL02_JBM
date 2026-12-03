const { JOURS, NB_CRENEAUX, normalizeName } = require('../model/Planning');
const {
	getDomicile,
	getIntervenant,
	listerSemaines,
	listerFichiers,
	decrireMoment
} = require('./outilsPlanning');

// Crée un conflit ; le message est précédé de la semaine, du jour et de l'horaire
function creerConflit(type, moment, personnes, plannings, texte) {
	return {
		type: type,
		semaine: moment.semaine,
		jour: moment.jour, // 0 = lundi ... 6 = dimanche
		tranche: moment.tranche,
		personnes: personnes,
		fichiers: listerFichiers(plannings),
		message: decrireMoment(moment.semaine, moment.jour, moment.tranche) + ' : ' + texte
	};
}

// Range les plannings d'un type donné par nom normalisé
function indexerParNom(plannings, typeVue) {
	const index = new Map();
	for (let i = 0; i < plannings.length; i++) {
		if (plannings[i].typeVue === typeVue) {
			const cle = normalizeName(plannings[i].nom);
			if (!index.has(cle)) {
				index.set(cle, []);
			}
			index.get(cle).push(plannings[i]);
		}
	}
	return index;
}

// Relève les cases occupées de tous les plannings pour un jour et une tranche
function releverCases(plannings, jour, tranche) {
	const cases = [];
	for (let i = 0; i < plannings.length; i++) {
		const creneau = plannings[i].getSlot(jour, tranche);
		if (creneau !== null) {
			const domicile = getDomicile(plannings[i], creneau);
			const intervenant = getIntervenant(plannings[i], creneau);
			cases.push({
				planning: plannings[i],
				domicile: domicile,
				intervenant: intervenant,
				cleDomicile: normalizeName(domicile),
				cleIntervenant: normalizeName(intervenant)
			});
		}
	}
	return cases;
}

// INTERVENANT_DOUBLE : un même intervenant est prévu chez plusieurs domiciles au même créneau
function chercherIntervenantsDoubles(cases, moment) {
	const parIntervenant = new Map();
	for (let i = 0; i < cases.length; i++) {
		// Sans intervenant ou sans domicile connu, on ne peut rien comparer
		if (cases[i].cleIntervenant && cases[i].cleDomicile) {
			const cle = cases[i].cleIntervenant;
			if (!parIntervenant.has(cle)) {
				parIntervenant.set(cle, []);
			}
			parIntervenant.get(cle).push(cases[i]);
		}
	}

	const conflits = [];
	parIntervenant.forEach(function (groupe) {
		const domiciles = new Map(); // nom normalisé -> nom affiché
		for (let i = 0; i < groupe.length; i++) {
			if (!domiciles.has(groupe[i].cleDomicile)) {
				domiciles.set(groupe[i].cleDomicile, groupe[i].domicile);
			}
		}

		if (domiciles.size > 1) {
			const noms = Array.from(domiciles.values());
			const plannings = groupe.map(function (c) {
				return c.planning;
			});
			conflits.push(creerConflit(
				'INTERVENANT_DOUBLE',
				moment,
				[groupe[0].intervenant].concat(noms),
				plannings,
				groupe[0].intervenant + ' est prévu(e) en même temps chez ' + noms.join(' et ')
			));
		}
	});
	return conflits;
}

// INCOHERENCE_CROISEE : le planning Dom et le planning Int ne disent pas la même chose
// Si l'un des deux plannings n'est pas chargé pour la semaine, rien n'est vérifié
function chercherIncoherences(cases, index, moment) {
	const conflits = [];

	// Cases par planning, pour savoir ce que dit l'autre planning à ce créneau
	const caseDuPlanning = new Map();
	for (let i = 0; i < cases.length; i++) {
		caseDuPlanning.set(cases[i].planning, cases[i]);
	}

	for (let i = 0; i < cases.length; i++) {
		const c = cases[i];
		const estDom = c.planning.typeVue === 'Dom';
		const autres = estDom ? index.Int.get(c.cleIntervenant) : index.Dom.get(c.cleDomicile);
		if (!autres) {
			continue;
		}

		const monNom = normalizeName(c.planning.nom);
		for (let j = 0; j < autres.length; j++) {
			const autreCase = caseDuPlanning.get(autres[j]);
			const nomVuParAutre = autreCase
				? (estDom ? autreCase.cleDomicile : autreCase.cleIntervenant)
				: '';

			if (nomVuParAutre !== monNom) {
				const planningDom = estDom ? c.planning : autres[j];
				const planningInt = estDom ? autres[j] : c.planning;
				const texte = estDom
					? 'le planning de ' + planningDom.nom + ' prévoit ' + planningInt.nom +
						', mais le planning de ' + planningInt.nom + ' ne l\'indique pas'
					: 'le planning de ' + planningInt.nom + ' prévoit une intervention chez ' +
						planningDom.nom + ', mais le planning de ' + planningDom.nom + ' ne l\'indique pas';
				conflits.push(creerConflit(
					'INCOHERENCE_CROISEE',
					moment,
					[planningInt.nom, planningDom.nom],
					[planningDom, planningInt],
					texte
				));
			}
		}
	}
	return conflits;
}

// Cherche les conflits entre plannings, sur toutes les semaines couvertes
// ou seulement sur options.semaine si elle est donnée
function detecterConflits(plannings, options) {
	if (!plannings || plannings.length === 0) {
		throw new Error('Aucun fichier .pla valide à analyser.');
	}

	const semaineCible = options ? options.semaine : undefined;
	let semaines = listerSemaines(plannings);
	if (semaineCible !== undefined && semaineCible !== null) {
		semaines = semaines.filter(function (s) {
			return s === semaineCible;
		});
	}

	const conflits = [];
	for (let i = 0; i < semaines.length; i++) {
		const semaine = semaines[i];
		const actifs = plannings.filter(function (p) {
			return p.coversWeek(semaine);
		});
		const index = {
			Dom: indexerParNom(actifs, 'Dom'),
			Int: indexerParNom(actifs, 'Int')
		};

		for (let jour = 0; jour < JOURS.length; jour++) {
			for (let tranche = 0; tranche < NB_CRENEAUX; tranche++) {
				const moment = { semaine: semaine, jour: jour, tranche: tranche };
				const cases = releverCases(actifs, jour, tranche);
				conflits.push(
					...chercherIntervenantsDoubles(cases, moment),
					...chercherIncoherences(cases, index, moment)
				);
			}
		}
	}

	return { conflits: conflits, infos: [], semaines: semaines };
}

module.exports = {
	detecterConflits: detecterConflits
};
