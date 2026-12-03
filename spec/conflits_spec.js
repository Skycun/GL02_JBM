const { fabriquerPlanning } = require('./helpers/fabriquerPlanning');
const { detecterConflits } = require('../src/services/conflits');

describe('SPEC3 - Conflits', function () {
	it('fabriquerPlanning place un créneau dans la grille', function () {
		const planning = fabriquerPlanning('Dom', 'M. Alberti', 20, [
			[0, 13, 'M. Alberti', 'C. Gross', 'Infirmière']
		]);

		const creneau = planning.getSlot(0, 13);
		expect(creneau).not.toBeNull();
		expect(creneau.domicile).toBe('M. Alberti');
		expect(creneau.intervenant).toBe('C. Gross');
		expect(creneau.prestation).toBe('Infirmière');
		expect(planning.countOccupiedSlots()).toBe(1);
	});

	it('refuse une liste de plannings vide', function () {
		expect(function () {
			detecterConflits([], {});
		}).toThrowError('Aucun fichier .pla valide à analyser.');
	});

	it('détecte un intervenant prévu chez deux domiciles (INTERVENANT_DOUBLE)', function () {
		const alberti = fabriquerPlanning('Dom', 'M. Alberti', 20, [
			[0, 13, 'M. Alberti', 'C. Gross', 'Infirmière']
		]);
		const dumont = fabriquerPlanning('Dom', 'M. Dumont', 20, [
			[0, 13, 'M. Dumont', 'C.  GROSS', 'Infirmière']
		]);
		alberti.fichierSource = 'S20_Dom_Alberti.pla';
		dumont.fichierSource = 'S20_Dom_Dumont.pla';

		const res = detecterConflits([alberti, dumont], {});
		expect(res.semaines).toEqual([20]);
		expect(res.conflits).toEqual([{
			type: 'INTERVENANT_DOUBLE',
			semaine: 20,
			jour: 0,
			tranche: 13,
			personnes: ['C. Gross', 'M. Alberti', 'M. Dumont'],
			fichiers: ['S20_Dom_Alberti.pla', 'S20_Dom_Dumont.pla'],
			message: 'Semaine 20, lundi 06h30-07h00 : C. Gross est prévu(e) en même temps ' +
				'chez M. Alberti et M. Dumont'
		}]);
	});

	it('combine un planning Dom et un planning Int pour INTERVENANT_DOUBLE', function () {
		// Domicile et intervenant absents des cases : ce sont les noms des plannings qui comptent
		const alberti = fabriquerPlanning('Dom', 'M. Alberti', 20, [
			[0, 13, null, 'C. Gross', 'Infirmière']
		]);
		const gross = fabriquerPlanning('Int', 'C. Gross', 20, [
			[0, 13, 'M. Dumont', null, null]
		]);

		const doubles = detecterConflits([alberti, gross], {}).conflits.filter(function (c) {
			return c.type === 'INTERVENANT_DOUBLE';
		});
		expect(doubles.length).toBe(1);
		expect(doubles[0].personnes).toEqual(['C. Gross', 'M. Alberti', 'M. Dumont']);
	});

	it('ne confond pas "Mme. Val" et "Mme Val" avec deux domiciles', function () {
		const val = fabriquerPlanning('Dom', 'Mme Val', 20, [
			[0, 15, 'Mme Val', 'C. Gross', 'Infirmière']
		]);
		const gross = fabriquerPlanning('Int', 'C. Gross', 20, [
			[0, 15, 'Mme. Val', 'C. Gross', null]
		]);
		expect(detecterConflits([val, gross], {}).conflits).toEqual([]);
	});

	it('ignore les cases sans intervenant nommé', function () {
		const alberti = fabriquerPlanning('Dom', 'M. Alberti', 20, [
			[0, 13, 'M. Alberti', null, 'Aide ménagère']
		]);
		const dumont = fabriquerPlanning('Dom', 'M. Dumont', 20, [
			[0, 13, 'M. Dumont', null, 'Aide ménagère']
		]);
		expect(detecterConflits([alberti, dumont], {}).conflits).toEqual([]);
	});

	it('détecte une intervention du Dom absente de l\'Int (INCOHERENCE_CROISEE)', function () {
		const alberti = fabriquerPlanning('Dom', 'M. Alberti', 20, [
			[4, 13, 'M. Alberti', 'C. Gross', 'Infirmière']
		]);
		const gross = fabriquerPlanning('Int', 'C. Gross', 20, []);

		const res = detecterConflits([alberti, gross], {});
		expect(res.conflits.length).toBe(1);
		expect(res.conflits[0].type).toBe('INCOHERENCE_CROISEE');
		expect(res.conflits[0].jour).toBe(4);
		expect(res.conflits[0].tranche).toBe(13);
		expect(res.conflits[0].personnes).toEqual(['C. Gross', 'M. Alberti']);
		expect(res.conflits[0].message).toContain('le planning de M. Alberti prévoit C. Gross');
	});

	it('détecte une intervention de l\'Int absente du Dom (INCOHERENCE_CROISEE)', function () {
		const alberti = fabriquerPlanning('Dom', 'M. Alberti', 20, []);
		const gross = fabriquerPlanning('Int', 'C. Gross', 20, [
			[4, 13, 'M. Alberti', 'C. Gross', null]
		]);

		const res = detecterConflits([alberti, gross], {});
		expect(res.conflits.length).toBe(1);
		expect(res.conflits[0].type).toBe('INCOHERENCE_CROISEE');
		expect(res.conflits[0].personnes).toEqual(['C. Gross', 'M. Alberti']);
		expect(res.conflits[0].message).toContain('prévoit une intervention chez M. Alberti');
	});

	it('ne vérifie rien si les fichiers ne couvrent pas la même semaine', function () {
		const alberti = fabriquerPlanning('Dom', 'M. Alberti', 20, [
			[0, 13, 'M. Alberti', 'C. Gross', 'Infirmière']
		]);
		const gross = fabriquerPlanning('Int', 'C. Gross', 21, [
			[0, 13, 'M. Dumont', 'C. Gross', null]
		]);

		const res = detecterConflits([alberti, gross], {});
		expect(res.semaines).toEqual([20, 21]);
		expect(res.conflits).toEqual([]);
	});

	it('limite la recherche à la semaine demandée', function () {
		const alberti = fabriquerPlanning('Dom', 'M. Alberti', 20, [
			[0, 13, 'M. Alberti', 'C. Gross', 'Infirmière']
		]);
		const gross20 = fabriquerPlanning('Int', 'C. Gross', 20, []);
		const gross21 = fabriquerPlanning('Int', 'C. Gross', 21, []);
		const plannings = [alberti, gross20, gross21];

		expect(detecterConflits(plannings, { semaine: 20 }).conflits.length).toBe(1);
		expect(detecterConflits(plannings, { semaine: 21 }).conflits).toEqual([]);
		expect(detecterConflits(plannings, { semaine: 21 }).semaines).toEqual([21]);
	});
});
