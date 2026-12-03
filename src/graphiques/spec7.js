const { normalizeName } = require('../model/Planning');

// SPEC7 : nombre d'interventions par semaine
//
// - créneaux consécutifs identiques d'un même jour = 1 intervention (Planning.getInterventions)
// - une intervention présente dans le fichier du domicile ET dans celui de l'intervenant
//   n'est comptée qu'une fois : quand le planning d'un domicile est chargé pour une semaine,
//   c'est lui qui fait foi pour ce domicile. Les créneaux des fichiers intervenant ne sont
//   comptés que chez les domiciles sans planning chargé. Une différence entre les deux
//   fichiers relève de SPEC3 (détection des conflits), pas du graphique.

// Filtre souple sur un nom ("Gros" trouve "C. Gross")
function correspond(valeur, filtre) {
	if (!filtre) {
		return true;
	}
	const a = normalizeName(valeur);
	const b = normalizeName(filtre);
	return a === b || a.includes(b) || (a.length >= 3 && b.includes(a));
}

// Toutes les interventions d'une semaine, sans doublon Dom / Int
function interventionsDeLaSemaine(plannings, semaine) {
	const actifs = plannings.filter(function (p) {
		return p.coversWeek(semaine);
	});
	const domicilesAvecPlanning = {};
	actifs.forEach(function (p) {
		if (p.typeVue === 'Dom') {
			domicilesAvecPlanning[normalizeName(p.nom)] = true;
		}
	});

	const resultat = [];
	actifs.forEach(function (p) {
		p.getInterventions().forEach(function (inter) {
			if (p.typeVue === 'Int' && domicilesAvecPlanning[normalizeName(inter.creneau.domicile)]) {
				return;
			}
			resultat.push(inter);
		});
	});
	return resultat;
}

// Nombre d'interventions par semaine, options : { debut, fin, domicile, intervenant }
// Renvoie [{ semaine: 17, nombre: 17 }, ...]
function interventionsParSemaine(plannings, options) {
	options = options || {};
	const semaines = [];
	plannings.forEach(function (p) {
		p.getWeeks().forEach(function (s) {
			if (semaines.indexOf(s) === -1) {
				semaines.push(s);
			}
		});
	});
	if (semaines.length === 0) {
		throw new Error('Aucun planning chargé.');
	}

	const debut = options.debut !== undefined ? Number(options.debut) : Math.min.apply(null, semaines);
	const fin = options.fin !== undefined ? Number(options.fin) : Math.max.apply(null, semaines);
	if (!Number.isInteger(debut) || !Number.isInteger(fin) || debut < 1 || fin > 53 || debut > fin) {
		throw new Error('Bornes de semaines invalides (1 <= --debut <= --fin <= 53).');
	}

	const resultat = [];
	for (let s = debut; s <= fin; s++) {
		if (semaines.indexOf(s) === -1) {
			continue; // semaine absente des fichiers : pas de barre
		}
		const liste = interventionsDeLaSemaine(plannings, s).filter(function (inter) {
			const c = inter.creneau;
			if (!correspond(c.domicile, options.domicile)) {
				return false;
			}
			// avec --intervenant, une case sans nom d'intervenant ("Aide ménagère") n'est pas comptée
			if (options.intervenant && !(c.intervenant && correspond(c.intervenant, options.intervenant))) {
				return false;
			}
			return true;
		});
		resultat.push({ semaine: s, nombre: liste.length });
	}

	const total = resultat.reduce(function (somme, r) { return somme + r.nombre; }, 0);
	if (total === 0) {
		throw new Error('Aucune intervention trouvée sur les semaines ' + debut + ' à ' + fin + ' avec ces filtres.');
	}
	return resultat;
}

function perimetre(options) {
	const morceaux = [];
	if (options.domicile) {
		morceaux.push('Domicile ' + options.domicile);
	}
	if (options.intervenant) {
		morceaux.push('Intervenant ' + options.intervenant);
	}
	return morceaux.length > 0 ? morceaux.join(' | ') : 'Tous les plannings chargés';
}

// Spécification Vega-Lite du diagramme en barres (semaines en abscisse)
function specVegaLiteSpec7(valeurs, options) {
	options = options || {};
	const etiquettes = valeurs.map(function (v) { return 'S' + v.semaine; });
	const max = Math.max.apply(null, valeurs.map(function (v) { return v.nombre; }).concat([1]));
	return {
		$schema: 'https://vega.github.io/schema/vega-lite/v4.json',
		title: {
			text: 'Évolution du nombre d\'interventions par semaine (S' + valeurs[0].semaine +
				' à S' + valeurs[valeurs.length - 1].semaine + ')',
			subtitle: 'Périmètre : ' + perimetre(options) + ' | Unité : interventions fusionnées'
		},
		width: Math.max(300, 32 * valeurs.length),
		height: 260,
		data: { values: valeurs.map(function (v) { return { semaine: 'S' + v.semaine, nombre: v.nombre }; }) },
		encoding: {
			x: {
				field: 'semaine',
				type: 'ordinal',
				sort: etiquettes,
				title: 'Numéro de semaine (année civile)',
				axis: { labelAngle: 0 }
			},
			y: {
				field: 'nombre',
				type: 'quantitative',
				title: 'Nb interventions',
				scale: { domain: [0, max + 1] },
				axis: { tickMinStep: 1 }
			}
		},
		layer: [
			{ mark: { type: 'bar', color: '#6fa8dc' } },
			{ mark: { type: 'text', dy: -6 }, encoding: { text: { field: 'nombre', type: 'quantitative' } } }
		]
	};
}

// Petit récapitulatif chiffré pour le terminal
function resumeSpec7(valeurs, options) {
	options = options || {};
	const total = valeurs.reduce(function (somme, v) { return somme + v.nombre; }, 0);
	const lignes = ['Interventions par semaine - ' + perimetre(options)];
	valeurs.forEach(function (v) {
		lignes.push('  S' + v.semaine + ' : ' + v.nombre);
	});
	lignes.push('  Total : ' + total + ' intervention(s) sur ' + valeurs.length + ' semaine(s)');
	return lignes.join('\n');
}

module.exports = {
	interventionsDeLaSemaine: interventionsDeLaSemaine,
	interventionsParSemaine: interventionsParSemaine,
	specVegaLiteSpec7: specVegaLiteSpec7,
	resumeSpec7: resumeSpec7
};
