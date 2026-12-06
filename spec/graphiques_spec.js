const fs = require('fs');
const os = require('os');
const path = require('path');
const { Planning, createCreneau } = require('../src/model/Planning');
const { chargerPlannings } = require('../src/pla/plaParser');
const spec7 = require('../src/graphiques/spec7');
const spec8 = require('../src/graphiques/spec8');
const { grapheDomicile, grapheSemaines } = require('../src/graphiques/commandes');

const DATA = path.join(__dirname, '..', 'data');
const RECETTE = path.join(__dirname, 'fixtures', 'recette');
const ERREURS = path.join(__dirname, 'fixtures', 'recette-erreurs');

// data/planningInterv/S20_Int_Gross.pla contient ";8h" en ligne 18 (donnée fournie) :
// le dossier data/ ne se charge qu'en mode tolérant.
const TOLERANT = { tolerant: true };

// Créneau de domicile à partir du texte d'une case, ex : "Infirmière (C. Gross)" ou "Aide ménagère"
function creneauDomicile(p, texte) {
	const m = texte.match(/^(.*?)\s*\((.*)\)\s*$/);
	if (m) {
		return createCreneau(texte, p.nom, p.info, m[2].trim(), m[1].trim());
	}
	return createCreneau(texte, p.nom, p.info, null, texte);
}

// Petit planning de domicile construit à la main : cases = [jour, debut, fin, texte]
function domicileManuel(nom, cases) {
	const p = new Planning('Dom', nom, '', 20, 20, 'S20_Dom_Test.pla');
	cases.forEach(function (c) {
		for (let t = c[1]; t < c[2]; t++) {
			p.setSlot(c[0], t, creneauDomicile(p, c[3]));
		}
	});
	return p;
}

describe('Graphiques - chargement des plannings (parseur SPEC1)', function () {
	it('refuse le dossier data/ en mode normal, avec le fichier et la ligne', function () {
		expect(function () {
			chargerPlannings(DATA);
		}).toThrowError(/S20_Int_Gross\.pla[\s\S]*18/);
	});

	it('charge le dossier data/ en mode tolérant', function () {
		expect(chargerPlannings(DATA, TOLERANT).length).toBe(6);
	});

	it('signale le fichier de recette mal formé (ligne 18)', function () {
		expect(function () {
			chargerPlannings(ERREURS);
		}).toThrowError(/S20_Int_Roux\.pla[\s\S]*18/);
	});
});

describe('SPEC8 - intervenants distincts par jour', function () {
	it('compte 1 la personne venue matin et soir, et 0 un jour sans visite', function () {
		const p = domicileManuel('Test', [
			[0, 15, 18, 'Infirmière (C. Gross)'],
			[0, 24, 25, 'Repas(Sodoxa)'],
			[0, 38, 39, 'Repas (Sodoxa)']
		]);
		const v = spec8.intervenantsParJour(p);
		expect(v.length).toBe(7);
		expect(v[0].nombre).toBe(2);
		expect(v[2].nombre).toBe(0);
	});

	it('retrouve les valeurs de la figure 2 du CdC (M. Alberti, semaine 20)', function () {
		const p = spec8.trouverPlanningDomicile(chargerPlannings(DATA, TOLERANT), 20, 'Alberti');
		const nombres = spec8.intervenantsParJour(p).map(function (v) { return v.nombre; });
		expect(nombres).toEqual([4, 1, 1, 1, 3, 1, 2]);
	});

	it('donne les valeurs attendues sur le fichier de recette S20_Dom_Martin.pla', function () {
		const p = spec8.trouverPlanningDomicile(chargerPlannings(RECETTE), 20, 'Martin');
		const nombres = spec8.intervenantsParJour(p).map(function (v) { return v.nombre; });
		expect(nombres).toEqual([2, 1, 0, 2, 3, 1, 0]);
	});

	it('choisit le fichier qui couvre la semaine demandée', function () {
		const p = spec8.trouverPlanningDomicile(chargerPlannings(DATA, TOLERANT), 30, 'Alberti');
		expect(path.basename(p.fichierSource)).toBe('S21_52_Dom_Alberti.pla');
	});

	it('signale un domicile ou une semaine introuvable', function () {
		const plannings = chargerPlannings(DATA, TOLERANT);
		expect(function () {
			spec8.trouverPlanningDomicile(plannings, 20, 'Inconnu');
		}).toThrowError(/introuvable/);
		expect(function () {
			spec8.trouverPlanningDomicile(plannings, 53, 'Alberti');
		}).toThrowError(/Semaine 53 introuvable/);
	});

	it('demande --domicile si plusieurs domiciles couvrent la semaine', function () {
		expect(function () {
			spec8.trouverPlanningDomicile(chargerPlannings(RECETTE), 20);
		}).toThrowError(/précisez --domicile/);
	});
});

describe('SPEC7 - interventions par semaine', function () {
	it('retrouve les valeurs de la figure 1 du CdC (M. Alberti, S17 à S24)', function () {
		const v = spec7.interventionsParSemaine(chargerPlannings(DATA, TOLERANT), { debut: 17, fin: 24, domicile: 'Alberti' });
		expect(v.map(function (x) { return x.nombre; })).toEqual([17, 17, 17, 19, 22, 22, 22, 22]);
	});

	it('ne compte pas deux fois une intervention présente dans le fichier Dom et le fichier Int', function () {
		const dom = new Planning('Dom', 'M. Alberti', '', 20, 20);
		const int = new Planning('Int', 'C. Gross', 'Infirmière', 20, 20);
		for (let t = 15; t < 18; t++) {
			dom.setSlot(0, t, createCreneau('Infirmière (C. Gross)', 'M. Alberti', null, 'C. Gross', 'Infirmière'));
			int.setSlot(0, t, createCreneau('M. Alberti (55 bis)', 'M. Alberti', '55 bis', 'C. Gross', 'Infirmière'));
		}
		expect(spec7.interventionsParSemaine([dom, int])).toEqual([{ semaine: 20, nombre: 1 }]);
	});

	it('donne les valeurs attendues sur le dossier de recette', function () {
		const v = spec7.interventionsParSemaine(chargerPlannings(RECETTE));
		expect(v).toEqual([
			{ semaine: 20, nombre: 12 },
			{ semaine: 21, nombre: 11 },
			{ semaine: 22, nombre: 11 },
			{ semaine: 23, nombre: 11 }
		]);
	});

	it('applique les filtres --domicile et --intervenant', function () {
		const plannings = chargerPlannings(RECETTE);
		expect(spec7.interventionsParSemaine(plannings, { fin: 20, domicile: 'Durand' })).toEqual([{ semaine: 20, nombre: 2 }]);
		expect(spec7.interventionsParSemaine(plannings, { fin: 20, intervenant: 'C. Petit' })).toEqual([{ semaine: 20, nombre: 4 }]);
	});

	it('refuse des bornes incohérentes ou sans donnée', function () {
		const plannings = chargerPlannings(DATA, TOLERANT);
		expect(function () {
			spec7.interventionsParSemaine(plannings, { debut: 30, fin: 10 });
		}).toThrowError(/Bornes/);
		expect(function () {
			spec7.interventionsParSemaine(plannings, { debut: 53, fin: 53 });
		}).toThrowError(/Aucune intervention/);
	});
});

describe('Graphiques - export des images', function () {
	let dossier;

	beforeEach(function () {
		dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'gl02_graphes_'));
	});

	afterEach(function () {
		fs.rmSync(dossier, { recursive: true, force: true });
	});

	it('crée le SVG de SPEC8 puis refuse de l\'écraser sans --force', function (done) {
		const out = path.join(dossier, 'alberti.svg');
		const params = { chemin: DATA, tolerant: true, semaine: 20, domicile: 'Alberti', out: out };
		grapheDomicile(params)
			.then(function () {
				expect(fs.readFileSync(out, 'utf8')).toContain('<svg');
				expect(function () {
					grapheDomicile(params);
				}).toThrowError(/--force/);
				done();
			})
			.catch(done.fail);
	});

	it('crée le PNG de SPEC7', function (done) {
		const out = path.join(dossier, 'semaines.png');
		grapheSemaines({ chemin: DATA, tolerant: true, debut: 17, fin: 24, domicile: 'Alberti', out: out })
			.then(function () {
				expect(fs.statSync(out).size).toBeGreaterThan(0);
				done();
			})
			.catch(done.fail);
	});

	it('refuse une extension non supportée', function (done) {
		grapheSemaines({ chemin: DATA, tolerant: true, out: path.join(dossier, 'g.jpg') })
			.then(function () {
				done.fail('aurait dû échouer');
			})
			.catch(function (err) {
				expect(err.message).toMatch(/non supportée/);
				done();
			});
	});
});
