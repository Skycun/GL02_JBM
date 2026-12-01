const JOURS = [
	'lundi',
	'mardi',
	'mercredi',
	'jeudi',
	'vendredi',
	'samedi',
	'dimanche'
];

const NB_CRENEAUX = 48;

// Remplace les accents courants et nettoie les espaces/points pour comparer 2 noms facilement
// Exemple : "Mme. Val" et "Mme Val" donnent tous les deux "mme val"
function normalizeName(texte) {
	if (!texte) {
		return '';
	}

	let res = texte.toLowerCase().trim();
	res = res.replace(/[éèêë]/g, 'e');
	res = res.replace(/[àâä]/g, 'a');
	res = res.replace(/[îï]/g, 'i');
	res = res.replace(/[ôö]/g, 'o');
	res = res.replace(/[ùûü]/g, 'u');
	res = res.replace(/ç/g, 'c');
	res = res.replace(/\./g, ' ');
	res = res.replace(/\s+/g, ' ');
	return res.trim();
}

// Convertit un numéro de tranche (0 à 48) en horaire lisible (ex: 15 -> "07h30")
function trancheToHoraire(tranche) {
	const totalMinutes = tranche * 30;
	const heures = Math.floor(totalMinutes / 60);
	const minutes = totalMinutes % 60;

	let hh = String(heures);
	if (heures < 10) {
		hh = '0' + hh;
	}
	let mm = String(minutes);
	if (minutes < 10) {
		mm = '0' + mm;
	}

	return hh + 'h' + mm;
}

// Crée un objet créneau standard (même structure pour un fichier Dom et un fichier Int)
function createCreneau(raw, domicile, adresse, intervenant, prestation) {
	return {
		raw: raw || '',
		domicile: domicile || null,
		adresse: adresse || null,
		intervenant: intervenant || null,
		prestation: prestation || null
	};
}

// Vérifie si deux créneaux correspondent à la même intervention
function sameCreneau(a, b) {
	if (!a || !b) {
		return false;
	}
	return (
		normalizeName(a.domicile) === normalizeName(b.domicile) &&
		normalizeName(a.intervenant) === normalizeName(b.intervenant) &&
		normalizeName(a.prestation) === normalizeName(b.prestation)
	);
}

// Renvoie le nom de l'intervenant, ou la prestation si aucun nom n'est indiqué (ex: "Aide ménagère")
function getIntervenantLabel(creneau) {
	if (!creneau) {
		return null;
	}
	if (creneau.intervenant) {
		return creneau.intervenant;
	}
	if (creneau.prestation) {
		return creneau.prestation;
	}
	return creneau.raw;
}

// Classe Planning : représente un planning (Dom ou Int) chargé en mémoire
class Planning {
	constructor(typeVue, nom, info, semaineDebut, semaineFin, fichierSource) {
		if (typeVue !== 'Dom' && typeVue !== 'Int') {
			throw new Error('typeVue invalide : attendu "Dom" ou "Int"');
		}
		if (!nom) {
			throw new Error('Le nom du planning est obligatoire');
		}
		if (semaineFin === undefined || semaineFin === null) {
			semaineFin = semaineDebut;
		}
		if (semaineDebut < 1 || semaineFin > 53 || semaineDebut > semaineFin) {
			throw new Error('Période de semaines invalide (attendu entre 1 et 53)');
		}

		this.typeVue = typeVue; // 'Dom' ou 'Int'
		this.nom = nom.trim(); // Nom issu de l'en-tête ###
		this.info = info ? info.trim() : ''; // Adresse (Dom) ou profession (Int)
		this.semaineDebut = semaineDebut;
		this.semaineFin = semaineFin;
		this.fichierSource = fichierSource || null;

		// Création d'une grille vide de 7 jours x 48 créneaux (null = vide)
		this.grille = [];
		for (let j = 0; j < JOURS.length; j++) {
			const jour = [];
			for (let t = 0; t < NB_CRENEAUX; t++) {
				jour.push(null);
			}
			this.grille.push(jour);
		}
	}

	// Vérifie si le planning couvre une semaine donnée
	coversWeek(semaine) {
		return semaine >= this.semaineDebut && semaine <= this.semaineFin;
	}

	// Renvoie la liste des numéros de semaines couvertes (ex: [1, 2, 3])
	getWeeks() {
		const weeks = [];
		for (let s = this.semaineDebut; s <= this.semaineFin; s++) {
			weeks.push(s);
		}
		return weeks;
	}

	// Lit une case de la grille (jourIndex : 0..6, tranche : 0..47)
	getSlot(jourIndex, tranche) {
		return this.grille[jourIndex][tranche];
	}

	// Remplit une case de la grille
	setSlot(jourIndex, tranche, creneau) {
		this.grille[jourIndex][tranche] = creneau;
	}

	// Compte le nombre total de créneaux occupés sur la semaine
	countOccupiedSlots() {
		let count = 0;
		for (let j = 0; j < JOURS.length; j++) {
			for (let t = 0; t < NB_CRENEAUX; t++) {
				if (this.grille[j][t] !== null) {
					count++;
				}
			}
		}
		return count;
	}

	// Regroupe les créneaux consécutifs identiques en interventions continues
	// Si jourIndex est donné (0..6), ne renvoie que ce jour ; sinon toute la semaine
	getInterventions(jourIndex) {
		const interventions = [];

		let jourDebut = 0;
		let jourFin = JOURS.length - 1;
		if (jourIndex !== undefined) {
			jourDebut = jourIndex;
			jourFin = jourIndex;
		}

		for (let j = jourDebut; j <= jourFin; j++) {
			let t = 0;
			while (t < NB_CRENEAUX) {
				const current = this.grille[j][t];
				if (current === null) {
					t++;
				} else {
					const debut = t;
					while (t + 1 < NB_CRENEAUX && sameCreneau(current, this.grille[j][t + 1])) {
						t++;
					}
					const fin = t + 1;

					interventions.push({
						jourIndex: j,
						jour: JOURS[j],
						trancheDebut: debut,
						trancheFin: fin,
						heureDebut: trancheToHoraire(debut),
						heureFin: trancheToHoraire(fin),
						nbCreneaux: fin - debut,
						creneau: current
					});

					t++;
				}
			}
		}

		return interventions;
	}
}

module.exports = {
	Planning: Planning,
	JOURS: JOURS,
	NB_CRENEAUX: NB_CRENEAUX,
	normalizeName: normalizeName,
	trancheToHoraire: trancheToHoraire,
	createCreneau: createCreneau,
	sameCreneau: sameCreneau,
	getIntervenantLabel: getIntervenantLabel
};
