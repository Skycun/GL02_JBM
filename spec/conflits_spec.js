const path = require('path');
const { fabriquerPlanning } = require('./helpers/fabriquerPlanning');
const { Planning, createCreneau } = require('../src/model/Planning');
const { detecterConflits, formaterConflits } = require('../src/services/conflits');
const { chargerPlanningsMultiples } = require('../src/services/commandes');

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
			semaineFin: 20,
			jour: 0,
			tranche: 13,
			trancheFin: 14,
			personnes: ['C. Gross', 'M. Alberti', 'M. Dumont'],
			fichiers: ['S20_Dom_Alberti.pla', 'S20_Dom_Dumont.pla'],
			message: 'C. Gross est prévu(e) en même temps chez M. Alberti et M. Dumont'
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

	// Crée un planning Dom de M. Alberti avec une seule case, dont le texte brut est choisi
	function domAvecRaw(raw) {
		const planning = new Planning('Dom', 'M. Alberti', '', 20, 20);
		planning.setSlot(0, 18, createCreneau(raw, 'M. Alberti', null, 'Sodoxa', 'Repas'));
		return planning;
	}

	// Crée un Dom de M. Alberti et un Int vide de C. Gross sur une période de semaines
	function incoherenceSur(semaineDebut, semaineFin, cases) {
		const dom = new Planning('Dom', 'M. Alberti', '', semaineDebut, semaineFin, 'dom.pla');
		dom.grille = fabriquerPlanning('Dom', 'M. Alberti', 1, cases).grille;
		return [dom, new Planning('Int', 'C. Gross', '', semaineDebut, semaineFin, 'int.pla')];
	}

	it('détecte deux prestations différentes au même domicile (CHEVAUCHEMENT_DOMICILE)', function () {
		const a = fabriquerPlanning('Dom', 'M. Alberti', 20, [
			[4, 18, 'M. Alberti', 'A. Marie', 'Ménage']
		]);
		const b = fabriquerPlanning('Dom', 'M Alberti', 20, [
			[4, 18, 'M Alberti', 'K. Virre', 'AuxDeVie'],
			[4, 19, 'M Alberti', 'K. Virre', 'AuxDeVie']
		]);

		const res = detecterConflits([a, b], {});
		expect(res.conflits.length).toBe(1);
		expect(res.conflits[0].type).toBe('CHEVAUCHEMENT_DOMICILE');
		expect(res.conflits[0].tranche).toBe(18);
		expect(res.conflits[0].trancheFin).toBe(19);
		expect(res.conflits[0].personnes).toEqual(['M. Alberti', 'A. Marie', 'K. Virre']);
		expect(res.conflits[0].message).toContain('Ménage (A. Marie) et AuxDeVie (K. Virre)');
	});

	it('détecte deux intervenants différents au même domicile dans deux fichiers Int (CHEVAUCHEMENT_DOMICILE)', function () {
		const gross = fabriquerPlanning('Int', 'C. Gross', 20, [
			[0, 16, 'M. Alberti', 'C. Gross', 'Infirmière']
		]);
		const durand = fabriquerPlanning('Int', 'P. Durand', 20, [
			[0, 16, 'M Alberti', 'P. Durand', 'Kinésithérapeute']
		]);
		gross.fichierSource = 'S20_Int_Gross.pla';
		durand.fichierSource = 'S20_Int_Durand.pla';

		const res = detecterConflits([gross, durand], {});
		expect(res.conflits.length).toBe(1);
		expect(res.conflits[0].type).toBe('CHEVAUCHEMENT_DOMICILE');
		expect(res.conflits[0].personnes).toEqual(['M. Alberti', 'C. Gross', 'P. Durand']);
		expect(res.conflits[0].message).toContain('C. Gross et P. Durand');
	});

	it('charge plusieurs fichiers ou dossiers sans doublon avec chargerPlanningsMultiples', function () {
		const dom = path.join(__dirname, '..', 'data', 'planningDom', 'S20_Dom_Alberti.pla');
		const interv = path.join(__dirname, '..', 'data', 'planningInterv', 'S20_Int_Gross.pla');
		const plannings = chargerPlanningsMultiples([dom, interv, dom], { tolerant: true });
		expect(plannings.length).toBe(2);
	});

	it('ne signale pas de chevauchement pour la même prestation', function () {
		const plannings = [domAvecRaw('Repas(Sodoxa)'), domAvecRaw('Repas (Sodoxa)')];
		expect(detecterConflits(plannings, {}).conflits).toEqual([]);
	});

	it('ne signale pas de chevauchement si les semaines sont différentes', function () {
		const a = fabriquerPlanning('Dom', 'M. Alberti', 20, [[0, 18, 'M. Alberti', 'A. Marie', 'Ménage']]);
		const b = fabriquerPlanning('Dom', 'M. Alberti', 21, [[0, 18, 'M. Alberti', 'K. Virre', 'AuxDeVie']]);
		expect(detecterConflits([a, b], {}).conflits).toEqual([]);
	});

	it('regroupe les demi-heures consécutives en une plage', function () {
		const res = detecterConflits(incoherenceSur(20, 20, [
			[0, 15, 'M. Alberti', 'C. Gross', 'Infirmière'],
			[0, 16, 'M. Alberti', 'C. Gross', 'Infirmière'],
			[0, 17, 'M. Alberti', 'C. Gross', 'Infirmière'],
			[0, 20, 'M. Alberti', 'C. Gross', 'Infirmière'],
			[1, 15, 'M. Alberti', 'C. Gross', 'Infirmière']
		]), {});

		const plages = res.conflits.map(function (c) {
			return [c.jour, c.tranche, c.trancheFin];
		});
		expect(plages).toEqual([[0, 15, 18], [0, 20, 21], [1, 15, 16]]);
		expect(formaterConflits(res)).toContain('07h30-09h00');
	});

	it('regroupe les semaines consécutives en une seule ligne', function () {
		const cases = [
			[0, 15, 'M. Alberti', 'C. Gross', 'Infirmière'],
			[0, 16, 'M. Alberti', 'C. Gross', 'Infirmière']
		];
		const plannings = incoherenceSur(21, 52, cases);
		const res = detecterConflits(plannings, {});
		expect(res.conflits.length).toBe(1);
		expect(res.conflits[0].semaine).toBe(21);
		expect(res.conflits[0].semaineFin).toBe(52);
		expect(formaterConflits(res)).toContain('S21-52');

		// Semaines non consécutives : deux lignes
		const trou = incoherenceSur(1, 2, cases).concat(incoherenceSur(5, 6, cases));
		expect(detecterConflits(trou, {}).conflits.length).toBe(2);
	});

	it('signale à part les intervenants sans planning individuel', function () {
		const a = fabriquerPlanning('Dom', 'M. Alberti', 20, [
			[0, 22, 'M. Alberti', 'Sodoxa', 'Repas'],
			[1, 22, 'M. Alberti', 'Sodoxa', 'Repas'],
			[2, 22, 'M. Alberti', null, 'Aide ménagère'],
			[0, 13, 'M. Alberti', 'C. Gross', 'Infirmière']
		]);
		const gross = fabriquerPlanning('Int', 'C. Gross', 20, [[0, 13, 'M. Alberti', 'C. Gross', null]]);

		const res = detecterConflits([a, gross], {});
		expect(res.conflits).toEqual([]);
		expect(res.infos).toEqual(['Sodoxa : planning individuel non fourni (non vérifié)']);
	});

	it('signale un intervenant dont le planning Int ne couvre pas la semaine', function () {
		const a = fabriquerPlanning('Dom', 'M. Alberti', 20, [[0, 13, 'M. Alberti', 'C. Gross', 'Infirmière']]);
		const gross = fabriquerPlanning('Int', 'C. Gross', 21, []);
		expect(detecterConflits([a, gross], {}).infos.length).toBe(1);
	});

	it('refuse une semaine non couverte en listant les semaines disponibles', function () {
		const plannings = [
			new Planning('Dom', 'M. Alberti', '', 21, 52),
			new Planning('Dom', 'M. Alberti', '', 20, 20),
			new Planning('Dom', 'M. Alberti', '', 1, 19),
			new Planning('Int', 'C. Gross', '', 1, 19)
		];
		expect(function () {
			detecterConflits(plannings, { semaine: 53 });
		}).toThrowError(
			'La semaine 53 n\'est couverte par aucun fichier. Semaines disponibles : 1-19, 20, 21-52'
		);
	});

	it('met en forme les conflits, le total et les infos', function () {
		const plannings = incoherenceSur(20, 20, [
			[0, 13, 'M. Alberti', 'C. Gross', 'Infirmière'],
			[0, 22, 'M. Alberti', 'Sodoxa', 'Repas']
		]);
		expect(formaterConflits(detecterConflits(plannings, {})).split('\n')).toEqual([
			'Incohérence domicile / intervenant - S20 - lundi - 06h30-07h00 - le planning de ' +
				'M. Alberti prévoit C. Gross, mais le planning de C. Gross ne l\'indique pas',
			'\tfichiers : dom.pla, int.pla',
			'Total : 1 conflit(s)',
			'',
			'Informations :',
			'\tSodoxa : planning individuel non fourni (non vérifié)'
		]);
	});

	it('affiche "Aucun conflit détecté." s\'il n\'y en a pas', function () {
		const res = detecterConflits([fabriquerPlanning('Dom', 'M. Alberti', 20, [])], {});
		expect(formaterConflits(res)).toBe('Aucun conflit détecté.');
	});
});
