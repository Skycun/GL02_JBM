const { JOURS, NB_CRENEAUX, normalizeName } = require('../model/Planning');
const {
	getDomicile,
	getIntervenant,
	listerSemaines,
	listerFichiers,
	formaterPeriode,
	formaterPeriodes,
	formaterPlage
} = require('./outilsPlanning');

// Nom affiché de chaque type de conflit
const LIBELLES = {
	INTERVENANT_DOUBLE: 'Intervenant prévu à deux endroits',
	CHEVAUCHEMENT_DOMICILE: 'Chevauchement au domicile',
	INCOHERENCE_CROISEE: 'Incohérence domicile / intervenant'
};

// Crée un conflit d'une seule demi-heure (le regroupement se fait ensuite)
// semaine et tranche marquent le début ; semaineFin est incluse, trancheFin est exclue
function creerConflit(type, moment, personnes, plannings, message) {
	return {
		type: type,
		semaine: moment.semaine,
		semaineFin: moment.semaine,
		jour: moment.jour, // 0 = lundi ... 6 = dimanche
		tranche: moment.tranche,
		trancheFin: moment.tranche + 1,
		personnes: personnes,
		fichiers: listerFichiers(plannings),
		message: message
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
				raw: creneau.raw,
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

// Nettoie le texte d'une cellule : "Repas(Sodoxa)" et "Repas (Sodoxa)" sont identiques
function normaliserRaw(raw) {
	return normalizeName(raw).replace(/\s*\(\s*/g, '(').replace(/\s*\)/g, ')');
}

// CHEVAUCHEMENT_DOMICILE : deux prestations différentes ou deux intervenants distincts
// prévus en même temps chez le même domicile (entre fichiers Dom ou entre fichiers Int/Dom)
function chercherChevauchements(cases, moment) {
	const parDomicileDom = new Map();
	const parDomicileTous = new Map();

	for (let i = 0; i < cases.length; i++) {
		const c = cases[i];
		if (c.planning.typeVue === 'Dom') {
			const cle = normalizeName(c.planning.nom);
			if (!parDomicileDom.has(cle)) {
				parDomicileDom.set(cle, []);
			}
			parDomicileDom.get(cle).push(c);
		}
		if (c.cleDomicile) {
			if (!parDomicileTous.has(c.cleDomicile)) {
				parDomicileTous.set(c.cleDomicile, []);
			}
			parDomicileTous.get(c.cleDomicile).push(c);
		}
	}

	const conflits = [];
	const domicilesSignales = new Set();

	// 1. Chevauchement entre deux fichiers Dom du même domicile (prestations différentes)
	parDomicileDom.forEach(function (groupe, cleDom) {
		const prestations = new Map(); // texte normalisé -> texte affiché
		const intervenants = new Map(); // nom normalisé -> nom affiché
		for (let i = 0; i < groupe.length; i++) {
			const cle = normaliserRaw(groupe[i].raw);
			if (!prestations.has(cle)) {
				prestations.set(cle, groupe[i].raw);
			}
			if (groupe[i].cleIntervenant && !intervenants.has(groupe[i].cleIntervenant)) {
				intervenants.set(groupe[i].cleIntervenant, groupe[i].intervenant);
			}
		}

		if (prestations.size > 1) {
			domicilesSignales.add(cleDom);
			const nom = groupe[0].planning.nom;
			const plannings = groupe.map(function (c) {
				return c.planning;
			});
			conflits.push(creerConflit(
				'CHEVAUCHEMENT_DOMICILE',
				moment,
				[nom].concat(Array.from(intervenants.values())),
				plannings,
				'prestations différentes en même temps chez ' + nom + ' : ' +
					Array.from(prestations.values()).join(' et ')
			));
		}
	});

	// 2. Chevauchement entre intervenants distincts chez le même domicile (ex : deux fichiers Int)
	parDomicileTous.forEach(function (groupe, cleDom) {
		if (domicilesSignales.has(cleDom)) {
			return;
		}
		const intervenants = new Map(); // nom normalisé -> nom affiché
		const planningsImpliques = [];
		for (let i = 0; i < groupe.length; i++) {
			if (groupe[i].cleIntervenant) {
				if (!intervenants.has(groupe[i].cleIntervenant)) {
					intervenants.set(groupe[i].cleIntervenant, groupe[i].intervenant);
				}
				planningsImpliques.push(groupe[i].planning);
			}
		}

		if (intervenants.size > 1) {
			const nom = groupe[0].domicile;
			conflits.push(creerConflit(
				'CHEVAUCHEMENT_DOMICILE',
				moment,
				[nom].concat(Array.from(intervenants.values())),
				planningsImpliques,
				'plusieurs intervenants prévus en même temps chez ' + nom + ' : ' +
					Array.from(intervenants.values()).join(' et ')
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

// Clé d'un conflit sans son moment : deux conflits de même clé ont la même cause
function cleConflit(conflit) {
	return JSON.stringify([
		conflit.type,
		conflit.personnes.map(normalizeName),
		conflit.fichiers,
		normalizeName(conflit.message)
	]);
}

// Fusionne les conflits de même clé qui se suivent dans le temps
// Les conflits doivent être triés par ordre chronologique
function fusionner(conflits, creerCle, seSuivent, prolonger) {
	const resultat = [];
	const derniers = new Map(); // clé -> dernier conflit gardé
	for (let i = 0; i < conflits.length; i++) {
		const cle = creerCle(conflits[i]);
		const dernier = derniers.get(cle);
		if (dernier && seSuivent(dernier, conflits[i])) {
			prolonger(dernier, conflits[i]);
		} else {
			derniers.set(cle, conflits[i]);
			resultat.push(conflits[i]);
		}
	}
	return resultat;
}

// Regroupe les demi-heures consécutives d'un même conflit, le même jour
function regrouperTranches(conflits) {
	return fusionner(conflits, function (c) {
		return c.semaine + '|' + c.jour + '|' + cleConflit(c);
	}, function (a, b) {
		return a.trancheFin === b.tranche;
	}, function (a, b) {
		a.trancheFin = b.trancheFin;
	});
}

// Regroupe les semaines consécutives d'un même conflit, au même jour et à la même plage
function regrouperSemaines(conflits) {
	return fusionner(conflits, function (c) {
		return c.jour + '|' + c.tranche + '|' + c.trancheFin + '|' + cleConflit(c);
	}, function (a, b) {
		return a.semaineFin + 1 === b.semaine;
	}, function (a, b) {
		a.semaineFin = b.semaineFin;
	});
}

// Note les intervenants cités dans un Dom sans planning Int pour la semaine étudiée
function noterNonFournis(cases, index, nonFournis) {
	for (let i = 0; i < cases.length; i++) {
		const cle = cases[i].cleIntervenant;
		if (cases[i].planning.typeVue === 'Dom' && cle &&
			!index.Int.has(cle) && !nonFournis.has(cle)) {
			nonFournis.set(cle, cases[i].intervenant);
		}
	}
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
		if (semaines.length === 0) {
			throw new Error(
				'La semaine ' + semaineCible + ' n\'est couverte par aucun fichier. ' +
				'Semaines disponibles : ' + formaterPeriodes(plannings)
			);
		}
	}

	const conflits = [];
	const nonFournis = new Map(); // nom normalisé -> nom affiché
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
					...chercherChevauchements(cases, moment),
					...chercherIncoherences(cases, index, moment)
				);
				noterNonFournis(cases, index, nonFournis);
			}
		}
	}

	const infos = Array.from(nonFournis.values()).map(function (nom) {
		return nom + ' : planning individuel non fourni (non vérifié)';
	});

	return {
		conflits: regrouperSemaines(regrouperTranches(conflits)),
		infos: infos,
		semaines: semaines
	};
}

// Met en forme le résultat de detecterConflits pour l'affichage dans le terminal
function formaterConflits(resultat) {
	const lignes = [];

	for (let i = 0; i < resultat.conflits.length; i++) {
		const c = resultat.conflits[i];
		lignes.push(
			LIBELLES[c.type] + ' - S' + formaterPeriode(c.semaine, c.semaineFin) + ' - ' +
			JOURS[c.jour] + ' - ' + formaterPlage(c.tranche, c.trancheFin) + ' - ' + c.message
		);
		lignes.push('\tfichiers : ' + (c.fichiers.join(', ') || 'non renseignés'));
	}

	if (resultat.conflits.length === 0) {
		lignes.push('Aucun conflit détecté.');
	} else {
		lignes.push('Total : ' + resultat.conflits.length + ' conflit(s)');
	}

	if (resultat.infos.length > 0) {
		lignes.push('', 'Informations :');
		for (let i = 0; i < resultat.infos.length; i++) {
			lignes.push('\t' + resultat.infos[i]);
		}
	}

	return lignes.join('\n');
}

module.exports = {
	detecterConflits: detecterConflits,
	formaterConflits: formaterConflits
};
