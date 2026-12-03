const { JOURS, NB_CRENEAUX, normalizeName } = require('../model/Planning');
const {
	getDomicile,
	getIntervenant,
	listerSemaines,
	formaterPeriodes,
	formaterPlage
} = require('./outilsPlanning');

// Les plages libres sont cherchées entre 06h00 et 21h00
const TRANCHE_LIBRE_DEBUT = 12;
const TRANCHE_LIBRE_FIN = 42; // exclue

// Cherche un nom dans une Map (nom normalisé -> nom affiché) : d'abord exact, sinon contenu
// Renvoie la liste des clés trouvées
function chercherNom(noms, recherche) {
	const cle = normalizeName(recherche);
	if (noms.has(cle)) {
		return [cle];
	}
	return Array.from(noms.keys()).filter(function (nom) {
		return cle !== '' && nom.includes(cle);
	});
}

// Renvoie les plannings Dom du domicile demandé
// Sans nom, on prend l'unique domicile chargé
function trouverDomicile(plannings, domicile) {
	const doms = plannings.filter(function (p) {
		return p.typeVue === 'Dom';
	});
	const noms = new Map();
	for (let i = 0; i < doms.length; i++) {
		const cle = normalizeName(doms[i].nom);
		if (!noms.has(cle)) {
			noms.set(cle, doms[i].nom);
		}
	}
	if (noms.size === 0) {
		throw new Error('Aucun planning de domicile à consulter.');
	}

	const liste = 'Domiciles disponibles : ' + Array.from(noms.values()).join(', ');
	let cles = Array.from(noms.keys());
	if (domicile) {
		cles = chercherNom(noms, domicile);
		if (cles.length === 0) {
			throw new Error('Domicile introuvable : ' + domicile + '. ' + liste);
		}
		if (cles.length > 1) {
			throw new Error('Domicile ambigu : ' + domicile + '. ' + liste);
		}
	} else if (cles.length > 1) {
		throw new Error('Précisez --domicile. ' + liste);
	}

	return doms.filter(function (p) {
		return normalizeName(p.nom) === cles[0];
	});
}

// Vérifie la semaine demandée, ou prend l'unique semaine couverte
function choisirSemaine(doms, semaine) {
	const semaines = listerSemaines(doms);
	const liste = 'Semaines disponibles : ' + formaterPeriodes(doms);

	if (semaine === undefined || semaine === null) {
		if (semaines.length > 1) {
			throw new Error('Précisez --semaine pour ' + doms[0].nom + '. ' + liste);
		}
		return semaines[0];
	}
	if (!semaines.includes(semaine)) {
		throw new Error(
			'La semaine ' + semaine + ' n\'existe pas pour ' + doms[0].nom + '. ' + liste
		);
	}
	return semaine;
}

// Renvoie les numéros des jours à afficher (toute la semaine sans filtre)
function choisirJours(jour) {
	if (!jour) {
		return [0, 1, 2, 3, 4, 5, 6];
	}
	const index = JOURS.indexOf(normalizeName(jour));
	if (index === -1) {
		throw new Error('Jour inconnu : ' + jour + '. Jours possibles : ' + JOURS.join(', '));
	}
	return [index];
}

// Liste les intervenants nommés du domicile (nom normalisé -> nom affiché)
function listerIntervenants(doms) {
	const noms = new Map();
	for (let i = 0; i < doms.length; i++) {
		const interventions = doms[i].getInterventions();
		for (let k = 0; k < interventions.length; k++) {
			const nom = getIntervenant(doms[i], interventions[k].creneau);
			if (nom && !noms.has(normalizeName(nom))) {
				noms.set(normalizeName(nom), nom);
			}
		}
	}
	return noms;
}

// Renvoie les interventions d'un jour au domicile, par heure de début et sans doublon
// clesGardees (facultatif) : ne garde que ces intervenants
function releverInterventions(doms, jour, clesGardees) {
	const resultat = [];
	const dejaVues = new Set();
	for (let i = 0; i < doms.length; i++) {
		const interventions = doms[i].getInterventions(jour);
		for (let k = 0; k < interventions.length; k++) {
			const inter = interventions[k];
			const nom = normalizeName(getIntervenant(doms[i], inter.creneau));
			const cle = [
				inter.trancheDebut, inter.trancheFin, nom, normalizeName(inter.creneau.prestation)
			].join('|');
			if (!dejaVues.has(cle) && (!clesGardees || clesGardees.includes(nom))) {
				dejaVues.add(cle);
				resultat.push(inter);
			}
		}
	}
	return resultat.sort(function (a, b) {
		return a.trancheDebut - b.trancheDebut;
	});
}

// Regroupe les tranches consécutives de même texte normalisé en plages (null = pas de plage)
function regrouperEnPlages(valeurs) {
	const plages = [];
	let t = 0;
	while (t < valeurs.length) {
		const debut = t;
		while (t < valeurs.length && normalizeName(valeurs[t]) === normalizeName(valeurs[debut])) {
			t++;
		}
		if (valeurs[debut] !== null) {
			plages.push({ trancheDebut: debut, trancheFin: t, texte: valeurs[debut] });
		}
	}
	return plages;
}

// Relève, pour un intervenant et un jour, ses plages occupées ailleurs et ses plages libres
function releverDisponibilites(actifs, cleIntervenant, cleDomicile, jour, fourni) {
	const ailleurs = [];
	const libres = [];

	for (let t = 0; t < NB_CRENEAUX; t++) {
		const domiciles = new Map(); // nom normalisé -> nom affiché
		let occupe = false;

		for (let i = 0; i < actifs.length; i++) {
			const creneau = actifs[i].getSlot(jour, t);
			if (creneau === null ||
				normalizeName(getIntervenant(actifs[i], creneau)) !== cleIntervenant) {
				continue;
			}
			occupe = true;
			// Sans domicile connu, on garde le texte brut
			const nom = getDomicile(actifs[i], creneau) || creneau.raw || 'lieu non précisé';
			const cle = normalizeName(nom);
			if (cle !== cleDomicile && !domiciles.has(cle)) {
				domiciles.set(cle, nom);
			}
		}

		ailleurs.push(domiciles.size > 0 ? Array.from(domiciles.values()).join(' et ') : null);
		// Un créneau pris au domicile consulté n'est pas libre non plus
		const dansHoraires = t >= TRANCHE_LIBRE_DEBUT && t < TRANCHE_LIBRE_FIN;
		libres.push(dansHoraires && !occupe ? 'libre' : null);
	}

	return {
		jour: JOURS[jour],
		occupeAilleurs: regrouperEnPlages(ailleurs),
		libres: fourni ? regrouperEnPlages(libres) : null
	};
}

// Consulte un domicile : ses interventions et les contraintes de ses intervenants
// options : domicile, semaine (nombre), jour ('lundi'...'dimanche'), intervenant
function consulter(plannings, options) {
	const opts = options || {};
	const domsDuDomicile = trouverDomicile(plannings, opts.domicile);
	const semaine = choisirSemaine(domsDuDomicile, opts.semaine);
	const jours = choisirJours(opts.jour);

	const actifs = plannings.filter(function (p) {
		return p.coversWeek(semaine);
	});
	const doms = domsDuDomicile.filter(function (p) {
		return p.coversWeek(semaine);
	});
	const cleDomicile = normalizeName(doms[0].nom);

	// Le filtre par jour ne change pas la liste : on garde les intervenants de toute la semaine
	const noms = listerIntervenants(doms);
	let cles = Array.from(noms.keys());
	if (opts.intervenant) {
		cles = chercherNom(noms, opts.intervenant);
		if (cles.length === 0) {
			throw new Error(
				'Intervenant introuvable : ' + opts.intervenant + '. Intervenants du domicile : ' +
				(Array.from(noms.values()).join(', ') || 'aucun')
			);
		}
	}

	return {
		domicile: doms[0].nom,
		adresse: doms[0].info,
		semaine: semaine,
		jours: jours.map(function (j) {
			return {
				jour: JOURS[j],
				interventions: releverInterventions(doms, j, opts.intervenant ? cles : null)
			};
		}),
		intervenants: cles.map(function (cle) {
			const fourni = actifs.some(function (p) {
				return p.typeVue === 'Int' && normalizeName(p.nom) === cle;
			});
			return {
				nom: noms.get(cle),
				fourni: fourni,
				jours: jours.map(function (j) {
					return releverDisponibilites(actifs, cle, cleDomicile, j, fourni);
				})
			};
		})
	};
}

// Décrit une intervention (ex: "Infirmière (C. Gross)")
function decrireIntervention(creneau) {
	if (creneau.prestation && creneau.intervenant) {
		return creneau.prestation + ' (' + creneau.intervenant + ')';
	}
	return creneau.prestation || creneau.intervenant || creneau.raw;
}

// Met en forme le résultat de consulter pour l'affichage dans le terminal
function formaterConsultation(resultat) {
	const adresse = resultat.adresse ? ' (' + resultat.adresse + ')' : '';
	const lignes = [
		'Domicile : ' + resultat.domicile + adresse + ' - Semaine ' + resultat.semaine,
		'',
		'Interventions :'
	];

	resultat.jours.forEach(function (j) {
		lignes.push('\t' + j.jour);
		j.interventions.forEach(function (inter) {
			lignes.push(
				'\t\t' + formaterPlage(inter.trancheDebut, inter.trancheFin) + ' : ' +
				decrireIntervention(inter.creneau)
			);
		});
		if (j.interventions.length === 0) {
			lignes.push('\t\taucune intervention');
		}
	});

	lignes.push('', 'Intervenants :');
	if (resultat.intervenants.length === 0) {
		lignes.push('\taucun intervenant nommé');
	}
	resultat.intervenants.forEach(function (intervenant) {
		lignes.push('\t' + intervenant.nom + (intervenant.fourni ? '' : ' : planning individuel non fourni'));
		intervenant.jours.forEach(function (j) {
			// Sans planning Int, on n'affiche que les jours où un autre Dom cite l'intervenant
			if (!intervenant.fourni && j.occupeAilleurs.length === 0) {
				return;
			}
			lignes.push('\t\t' + j.jour);
			const occupe = j.occupeAilleurs.map(function (p) {
				return formaterPlage(p.trancheDebut, p.trancheFin) + ' chez ' + p.texte;
			});
			lignes.push('\t\t\toccupé ailleurs : ' + (occupe.join(', ') || 'non'));
			if (j.libres) {
				const libres = j.libres.map(function (p) {
					return formaterPlage(p.trancheDebut, p.trancheFin);
				});
				lignes.push('\t\t\tlibre : ' + (libres.join(', ') || 'non'));
			}
		});
	});

	return lignes.join('\n');
}

module.exports = {
	consulter: consulter,
	formaterConsultation: formaterConsultation
};
