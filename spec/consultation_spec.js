const { Planning } = require('../src/model/Planning');
const { fabriquerPlanning } = require('./helpers/fabriquerPlanning');
const { consulter, formaterConsultation } = require('../src/services/consultation');

describe('SPEC2 - Consultation', function () {
	let plannings;

	beforeEach(function () {
		plannings = [
			fabriquerPlanning('Dom', 'M. Alberti', 20, [
				[0, 13, 'M. Alberti', 'C. Gross', 'Infirmière'],
				[0, 22, 'M. Alberti', 'Sodoxa', 'Repas'],
				[1, 22, 'M. Alberti', null, 'Aide ménagère'],
				[4, 17, 'M. Alberti', 'A. Marie', 'Ménage'],
				[4, 18, 'M. Alberti', 'A. Marie', 'Ménage'],
				[4, 19, 'M. Alberti', 'A. Marie', 'Ménage']
			]),
			fabriquerPlanning('Dom', 'M. Dumont', 20, [
				[4, 30, 'M. Dumont', 'A. Marie', 'Ménage'],
				[0, 20, 'M. Dumont', 'C. Gross', 'Infirmière']
			]),
			fabriquerPlanning('Int', 'C. Gross', 20, [
				[0, 13, 'M. Alberti', 'C. Gross', null],
				[0, 15, 'Mme. Val', 'C. Gross', null],
				[0, 16, 'Mme Val', 'C. Gross', null]
			])
		];
	});

	// Transforme des plages en tableaux simples à comparer
	function simplifier(plages) {
		return plages.map(function (p) {
			return [p.trancheDebut, p.trancheFin, p.texte];
		});
	}

	it('regroupe une intervention sur plusieurs demi-heures', function () {
		const res = consulter(plannings, { domicile: 'M. Alberti' });
		const vendredi = res.jours[4].interventions;
		expect(res.semaine).toBe(20);
		expect(vendredi.length).toBe(1);
		expect(vendredi[0].nbCreneaux).toBe(3);
		expect(formaterConsultation(res)).toContain('08h30-10h00 : Ménage (A. Marie)');
	});

	it('trouve le domicile par nom normalisé, exact sinon contenu', function () {
		expect(consulter(plannings, { domicile: 'm alberti' }).domicile).toBe('M. Alberti');
		expect(consulter(plannings, { domicile: 'alberti' }).domicile).toBe('M. Alberti');

		// Le nom exact l'emporte même s'il est contenu dans un autre
		plannings.push(fabriquerPlanning('Dom', 'M. Alberti Junior', 20, []));
		expect(consulter(plannings, { domicile: 'M Alberti' }).domicile).toBe('M. Alberti');
	});

	it('prend l\'unique domicile si aucun nom n\'est donné', function () {
		expect(consulter([plannings[0]], {}).domicile).toBe('M. Alberti');
	});

	it('relève les plages occupées ailleurs et les plages libres', function () {
		const gross = consulter(plannings, { domicile: 'Alberti' }).intervenants[0];
		expect(gross.nom).toBe('C. Gross');
		expect(gross.fourni).toBe(true);

		// Mme Val vient du planning Int, M. Dumont de l'autre planning Dom
		const lundi = gross.jours[0];
		expect(lundi.occupeAilleurs.length).toBe(2);
		expect(simplifier(lundi.occupeAilleurs)[1]).toEqual([20, 21, 'M. Dumont']);

		// 06h30 (chez M. Alberti) n'est pas libre non plus
		const libres = lundi.libres.map(function (p) {
			return [p.trancheDebut, p.trancheFin];
		});
		expect(libres).toEqual([[12, 13], [14, 15], [17, 20], [21, 42]]);
		expect(gross.jours[1].libres[0].trancheDebut).toBe(12);
		expect(gross.jours[1].libres[0].trancheFin).toBe(42);
	});

	it('indique "planning individuel non fourni" et les autres Dom connus', function () {
		const res = consulter(plannings, { domicile: 'Alberti' });
		const marie = res.intervenants[2];
		expect(marie.nom).toBe('A. Marie');
		expect(marie.fourni).toBe(false);
		expect(simplifier(marie.jours[4].occupeAilleurs)).toEqual([[30, 31, 'M. Dumont']]);
		expect(marie.jours[4].libres).toBeNull();

		const texte = formaterConsultation(res);
		expect(texte).toContain('Sodoxa : planning individuel non fourni');
		expect(texte).toContain('A. Marie : planning individuel non fourni');
	});

	it('considère le planning Int d\'une autre semaine comme non fourni', function () {
		plannings[2] = fabriquerPlanning('Int', 'C. Gross', 21, []);
		const res = consulter(plannings, { domicile: 'Alberti', semaine: 20 });
		expect(res.intervenants[0].fourni).toBe(false);
	});

	it('filtre par jour', function () {
		const res = consulter(plannings, { domicile: 'Alberti', jour: 'Vendredi' });
		expect(res.jours.length).toBe(1);
		expect(res.jours[0].jour).toBe('vendredi');
		expect(res.intervenants.length).toBe(3);
		expect(res.intervenants[0].jours.length).toBe(1);
	});

	it('filtre par intervenant', function () {
		const res = consulter(plannings, { domicile: 'Alberti', intervenant: 'gross' });
		expect(res.intervenants.length).toBe(1);
		expect(res.jours[0].interventions.length).toBe(1);
		expect(res.jours[0].interventions[0].creneau.intervenant).toBe('C. Gross');
		expect(res.jours[4].interventions).toEqual([]);
	});

	it('met en forme la consultation', function () {
		const res = consulter(plannings, { domicile: 'Alberti', jour: 'lundi', intervenant: 'C. Gross' });
		expect(formaterConsultation(res).split('\n')).toEqual([
			'Domicile : M. Alberti - Semaine 20',
			'',
			'Interventions :',
			'\tlundi',
			'\t\t06h30-07h00 : Infirmière (C. Gross)',
			'',
			'Intervenants :',
			'\tC. Gross',
			'\t\tlundi',
			'\t\t\toccupé ailleurs : 07h30-08h30 chez Mme. Val, 10h00-10h30 chez M. Dumont',
			'\t\t\tlibre : 06h00-06h30, 07h00-07h30, 08h30-10h00, 10h30-21h00'
		]);
	});

	it('refuse un domicile introuvable, ambigu ou manquant en listant les domiciles', function () {
		const liste = 'Domiciles disponibles : M. Alberti, M. Dumont';
		expect(function () {
			consulter(plannings, { domicile: 'Inconnu' });
		}).toThrowError('Domicile introuvable : Inconnu. ' + liste);
		expect(function () {
			consulter(plannings, { domicile: 'M' });
		}).toThrowError('Domicile ambigu : M. ' + liste);
		expect(function () {
			consulter(plannings, {});
		}).toThrowError('Précisez --domicile. ' + liste);
	});

	it('demande la semaine si le domicile en couvre plusieurs', function () {
		const dom = new Planning('Dom', 'M. Alberti', '', 1, 19);
		expect(function () {
			consulter([dom], { domicile: 'Alberti' });
		}).toThrowError('Précisez --semaine pour M. Alberti. Semaines disponibles : 1-19');
		expect(consulter([dom], { semaine: 7 }).semaine).toBe(7);
	});

	it('refuse une semaine absente en listant les semaines disponibles', function () {
		expect(function () {
			consulter(plannings, { domicile: 'Alberti', semaine: 53 });
		}).toThrowError('La semaine 53 n\'existe pas pour M. Alberti. Semaines disponibles : 20');
	});

	it('refuse un jour ou un intervenant inconnu', function () {
		expect(function () {
			consulter(plannings, { domicile: 'Alberti', jour: 'lundredi' });
		}).toThrowError(/Jour inconnu : lundredi/);
		expect(function () {
			consulter(plannings, { domicile: 'Alberti', intervenant: 'Personne' });
		}).toThrowError(/Intervenant introuvable : Personne.*C. Gross/);
	});
});
