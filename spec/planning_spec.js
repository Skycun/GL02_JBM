const {
	Planning,
	normalizeName,
	trancheToHoraire,
	createCreneau,
	getIntervenantLabel
} = require('../src/model/Planning');

describe('Socle commun - Planning', function () {
	let planning;

	beforeEach(function () {
		planning = new Planning(
			'Dom',
			'M. Alberti',
			'55 bis, rue Pinel, 99117 Tiloint',
			20,
			20
		);
	});

	it('initialise une grille vide de 7 jours x 48 créneaux', function () {
		expect(planning.grille.length).toBe(7);
		expect(planning.grille[0].length).toBe(48);
		expect(planning.countOccupiedSlots()).toBe(0);
	});

	it('rejette un typeVue ou une période de semaines invalide', function () {
		expect(function () {
			new Planning('Autre', 'Test', '', 1, 1);
		}).toThrow();

		expect(function () {
			new Planning('Dom', 'Test', '', 25, 10);
		}).toThrow();
	});

	it('vérifie les semaines couvertes', function () {
		const multi = new Planning('Dom', 'M. Alberti', '', 1, 19);
		expect(multi.coversWeek(1)).toBe(true);
		expect(multi.coversWeek(19)).toBe(true);
		expect(multi.coversWeek(20)).toBe(false);
		expect(multi.getWeeks().length).toBe(19);
	});

	it('normalise les noms pour comparer entre fichiers', function () {
		expect(normalizeName('Mme. Val')).toBe(normalizeName('Mme Val'));
		expect(normalizeName('Infirmière')).toBe(normalizeName('Infirmiere'));
		expect(normalizeName('  C.  Gross ')).toBe('c gross');
	});

	it('convertit une tranche (0..48) en horaire lisible', function () {
		expect(trancheToHoraire(0)).toBe('00h00');
		expect(trancheToHoraire(15)).toBe('07h30');
		expect(trancheToHoraire(48)).toBe('24h00');
	});

	it('regroupe les créneaux consécutifs identiques en une seule intervention', function () {
		const menage = createCreneau(
			'Ménage (A. Marie)',
			'M. Alberti',
			'55 bis, rue Pinel, 99117 Tiloint',
			'A. Marie',
			'Ménage'
		);

		// Vendredi (index 4), tranches 18, 19, 20 = 09h00 à 10h30
		planning.setSlot(4, 18, menage);
		planning.setSlot(4, 19, menage);
		planning.setSlot(4, 20, menage);

		expect(planning.countOccupiedSlots()).toBe(3);

		const interventions = planning.getInterventions(4);
		expect(interventions.length).toBe(1);
		expect(interventions[0].jour).toBe('vendredi');
		expect(interventions[0].heureDebut).toBe('09h00');
		expect(interventions[0].heureFin).toBe('10h30');
		expect(interventions[0].nbCreneaux).toBe(3);
	});

	it('renvoie la prestation si aucun intervenant nommé n\'est présent', function () {
		const aide = createCreneau('Aide ménagère', 'M. Alberti', null, null, 'Aide ménagère');
		expect(getIntervenantLabel(aide)).toBe('Aide ménagère');
	});
});
