const path = require('path');
const { JOURS, normalizeName, getIntervenantLabel } = require('../model/Planning');

// SPEC8 : nombre d'intervenants distincts par jour pour un domicile sur une semaine

const JOURS_AFFICHES = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

// Texte "M. Alberti (semaines 1 à 19)" pour les messages d'erreur
function decrirePlanning(p) {
	if (p.semaineDebut === p.semaineFin) {
		return p.nom + ' (semaine ' + p.semaineDebut + ')';
	}
	return p.nom + ' (semaines ' + p.semaineDebut + ' à ' + p.semaineFin + ')';
}

// Choisit le planning du domicile pour la semaine demandée
// domicile peut être omis si un seul domicile couvre la semaine
function trouverPlanningDomicile(plannings, semaine, domicile) {
	const doms = plannings.filter(function (p) {
		return p.typeVue === 'Dom';
	});
	if (doms.length === 0) {
		throw new Error('Aucun planning de domicile (fichier _Dom_) chargé.');
	}

	let candidats = doms;
	if (domicile) {
		const cible = normalizeName(domicile);
		candidats = doms.filter(function (p) {
			const fichier = normalizeName(path.basename(p.fichierSource || ''));
			return normalizeName(p.nom).includes(cible) || fichier.includes(cible);
		});
		if (candidats.length === 0) {
			throw new Error(
				'Domicile "' + domicile + '" introuvable. Domiciles disponibles : ' +
					doms.map(decrirePlanning).join(', ')
			);
		}
	}

	const pourSemaine = candidats.filter(function (p) {
		return p.coversWeek(Number(semaine));
	});
	if (pourSemaine.length === 0) {
		throw new Error(
			'Semaine ' + semaine + ' introuvable pour ce domicile. Disponible : ' +
				candidats.map(decrirePlanning).join(', ')
		);
	}

	const noms = [];
	pourSemaine.forEach(function (p) {
		if (noms.indexOf(p.nom) === -1) {
			noms.push(p.nom);
		}
	});
	if (noms.length > 1) {
		throw new Error(
			'Plusieurs domiciles couvrent la semaine ' + semaine + ', précisez --domicile parmi : ' + noms.join(', ')
		);
	}
	return pourSemaine[0];
}

// Compte les intervenants distincts de chaque jour (lundi -> dimanche)
// Une personne venue matin et soir compte pour 1, un jour sans visite vaut 0
// Une case sans nom d'intervenant (ex: "Aide ménagère") compte pour 1, identifiée par la prestation
function intervenantsParJour(planningDomicile) {
	const resultat = [];
	for (let j = 0; j < JOURS.length; j++) {
		const vus = {};
		const noms = [];
		const interventions = planningDomicile.getInterventions(j);
		for (let i = 0; i < interventions.length; i++) {
			const label = getIntervenantLabel(interventions[i].creneau);
			const cle = normalizeName(label);
			if (!vus[cle]) {
				vus[cle] = true;
				noms.push(label);
			}
		}
		resultat.push({ jour: JOURS_AFFICHES[j], nombre: noms.length, intervenants: noms });
	}
	return resultat;
}

// Spécification Vega-Lite du diagramme en barres
function specVegaLiteSpec8(planningDomicile, semaine, valeurs) {
	const max = Math.max.apply(null, valeurs.map(function (v) { return v.nombre; }).concat([1]));
	const source = path.basename(planningDomicile.fichierSource || '');
	return {
		$schema: 'https://vega.github.io/schema/vega-lite/v4.json',
		title: {
			text: 'Nombre d\'intervenants par jour - Domicile : ' + planningDomicile.nom + ' (Semaine S' + semaine + ')',
			subtitle: (planningDomicile.info ? planningDomicile.info + ' | ' : '') + 'Source : ' + source
		},
		width: 420,
		height: 260,
		data: { values: valeurs.map(function (v) { return { jour: v.jour, nombre: v.nombre }; }) },
		encoding: {
			x: {
				field: 'jour',
				type: 'nominal',
				sort: JOURS_AFFICHES,
				title: 'Jour de la semaine (Semaine S' + semaine + ')',
				axis: { labelAngle: 0 }
			},
			y: {
				field: 'nombre',
				type: 'quantitative',
				title: 'Nb intervenants',
				scale: { domain: [0, max + 1] },
				axis: { tickMinStep: 1 }
			}
		},
		layer: [
			{ mark: { type: 'bar', color: '#9b8fd6' } },
			{ mark: { type: 'text', dy: -6 }, encoding: { text: { field: 'nombre', type: 'quantitative' } } }
		]
	};
}

// Rappel des 7 valeurs dans le terminal
function resumeSpec8(planningDomicile, semaine, valeurs) {
	const lignes = ['Intervenants distincts par jour - ' + planningDomicile.nom + ' - semaine ' + semaine];
	valeurs.forEach(function (v) {
		let ligne = '  ' + (v.jour + '         ').slice(0, 9) + ' : ' + v.nombre;
		if (v.nombre > 0) {
			ligne += ' (' + v.intervenants.join(', ') + ')';
		}
		lignes.push(ligne);
	});
	return lignes.join('\n');
}

module.exports = {
	JOURS_AFFICHES: JOURS_AFFICHES,
	trouverPlanningDomicile: trouverPlanningDomicile,
	intervenantsParJour: intervenantsParJour,
	specVegaLiteSpec8: specVegaLiteSpec8,
	resumeSpec8: resumeSpec8
};
