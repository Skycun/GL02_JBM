const fs = require('fs');
const os = require('os');
const path = require('path');
const {
	lireNomFichier,
	lireCellule,
	analyserTexte,
	chargerFichierPla,
	verifierChemin,
	chargerPlannings
} = require('../src/pla/plaParser');

const DATA = path.join(__dirname, '..', 'data');
const S20_DOM = path.join(DATA, 'planningDom', 'S20_Dom_Alberti.pla');
const S20_INT = path.join(DATA, 'planningInterv', 'S20_Int_Gross.pla');

// Lignes du fichier S20_Dom_Alberti.pla, pour fabriquer des variantes avec une erreur
function lignesAlberti() {
	return fs.readFileSync(S20_DOM, 'utf8').split('\r\n');
}

describe('SPEC1 - nom des fichiers .pla', function () {

	it('lit une semaine seule ou une plage de semaines', function () {
		expect(lireNomFichier('S20_Dom_Alberti.pla')).toEqual({ typeVue: 'Dom', semaineDebut: 20, semaineFin: 20, identifiant: 'Alberti' });
		expect(lireNomFichier('data/planningInterv/S1_19_Int_Gros.pla')).toEqual({ typeVue: 'Int', semaineDebut: 1, semaineFin: 19, identifiant: 'Gros' });
		expect(lireNomFichier('S20_Dom_Béranger.pla')).toEqual({ typeVue: 'Dom', semaineDebut: 20, semaineFin: 20, identifiant: 'Béranger' });
	});

	it('refuse les noms non conformes', function () {
		expect(lireNomFichier('Alberti.pla')).toBeNull();
		expect(lireNomFichier('S20_Ben_Alberti.pla')).toBeNull();
		expect(lireNomFichier('S20_Dom_Alberti.txt')).toBeNull();
		expect(lireNomFichier('S30_20_Dom_Alberti.pla')).toBeNull();
		expect(lireNomFichier('S0_Dom_Alberti.pla')).toBeNull();
		expect(lireNomFichier('S54_Dom_Alberti.pla')).toBeNull();
	});
});

describe('SPEC1 - cellules', function () {

	it('lit les cellules domicile avec ou sans intervenant', function () {
		const c1 = lireCellule('Infirmière (C. Gross)', 'Dom', 'M. Alberti', '55 bis, rue Pinel, 99117 Tiloint');
		expect(c1.prestation).toBe('Infirmière');
		expect(c1.intervenant).toBe('C. Gross');
		expect(c1.domicile).toBe('M. Alberti');

		const c2 = lireCellule('Aide ménagère', 'Dom', 'M. Alberti', '');
		expect(c2.prestation).toBe('Aide ménagère');
		expect(c2.intervenant).toBeNull();

		// pas d'espace avant la parenthèse
		const c3 = lireCellule('Repas(Sodoxa)', 'Dom', 'M. Alberti', '');
		expect(c3.prestation).toBe('Repas');
		expect(c3.intervenant).toBe('Sodoxa');
	});

	it('lit les cellules intervenant (bénéficiaire + adresse)', function () {
		const c = lireCellule('M. Jeannot (5, rue Parnas, 99117 Tiloint)', 'Int', 'C. Gross', 'Infirmière');
		expect(c.domicile).toBe('M. Jeannot');
		expect(c.adresse).toBe('5, rue Parnas, 99117 Tiloint');
		expect(c.intervenant).toBe('C. Gross');
		expect(c.prestation).toBe('Infirmière');
	});

	it('refuse les cellules mal formées', function () {
		expect(lireCellule('Soins (C. Gross', 'Dom', 'M. Alberti', '')).toBeNull();
		expect(lireCellule('Infirmière (C. Gross)', 'Int', 'C. Gross', 'Infirmière')).toBeNull();
		expect(lireCellule('M. Jeannot', 'Int', 'C. Gross', 'Infirmière')).toBeNull();
	});
});

describe('SPEC1 - fichiers de data/', function () {

	it('charge S20_Dom_Alberti.pla', function () {
		const res = chargerFichierPla(S20_DOM);
		expect(res.erreurs).toEqual([]);
		const p = res.planning;
		expect(p.typeVue).toBe('Dom');
		expect(p.nom).toBe('M. Alberti');
		expect(p.info).toBe('55 bis, rue Pinel, 99117 Tiloint');
		expect(p.countOccupiedSlots()).toBe(24);
		expect(p.getSlot(0, 13).intervenant).toBe('C. Gross');
	});

	it('garde le nom de l\'en-tête quand le nom du fichier diffère (Gros / C. Gross)', function () {
		const res = chargerFichierPla(path.join(DATA, 'planningInterv', 'S1_19_Int_Gros.pla'));
		expect(res.planning.nom).toBe('C. Gross');
		expect(res.planning.info).toBe('Infirmière');
		expect(res.planning.getWeeks().length).toBe(19);
	});

	it('rejette S20_Int_Gross.pla en mode normal à la ligne 18', function () {
		const res = chargerFichierPla(S20_INT);
		expect(res.planning).toBeNull();
		expect(res.erreurs.length).toBe(1);
		expect(res.erreurs[0].ligne).toBe(18);
		expect(res.erreurs[0].message).toContain('8h');
	});

	it('accepte S20_Int_Gross.pla en mode --tolerant avec un avertissement', function () {
		const res = chargerFichierPla(S20_INT, { tolerant: true });
		expect(res.erreurs).toEqual([]);
		expect(res.avertissements.length).toBe(1);
		expect(res.avertissements[0].ligne).toBe(18);
		// la cellule de la ligne 18 est quand même lue
		expect(res.planning.getSlot(0, 15).domicile).toBe('Mme. Val');
	});

	it('vérifie tout le dossier data/', function () {
		let bilan = verifierChemin(DATA);
		expect(bilan.plannings.length).toBe(5);
		expect(bilan.rejets.length).toBe(1);
		expect(path.basename(bilan.rejets[0].fichier)).toBe('S20_Int_Gross.pla');

		bilan = verifierChemin(DATA, { tolerant: true });
		expect(bilan.plannings.length).toBe(6);
		expect(bilan.rejets.length).toBe(0);
		expect(bilan.avertissements.length).toBe(1);
	});

	it('chargerPlannings lève une erreur avec le fichier et la ligne', function () {
		expect(function () {
			chargerPlannings(DATA);
		}).toThrowError(/S20_Int_Gross\.pla, ligne 18/);
		expect(chargerPlannings(DATA, { tolerant: true }).length).toBe(6);
	});

	it('signale un chemin introuvable', function () {
		expect(function () {
			verifierChemin('dossier/qui/existe/pas');
		}).toThrowError(/Chemin introuvable/);
	});
});

describe('SPEC1 - erreurs de format', function () {

	it('accepte les fins de ligne Unix (LF)', function () {
		const res = analyserTexte(lignesAlberti().join('\n'), 'S20_Dom_Alberti.pla');
		expect(res.erreurs).toEqual([]);
		expect(res.planning.countOccupiedSlots()).toBe(24);
	});

	it('signale un fichier qui ne fait pas 50 lignes', function () {
		let res = analyserTexte(lignesAlberti().slice(0, 40).join('\r\n'), 'S20_Dom_Alberti.pla');
		expect(res.planning).toBeNull();
		expect(res.erreurs[0].ligne).toBe(41);

		const lignes = lignesAlberti();
		lignes.push('vide;vide;vide;vide;vide;vide;vide;');
		res = analyserTexte(lignes.join('\r\n'), 'S20_Dom_Alberti.pla');
		expect(res.planning).toBeNull();
		expect(res.erreurs[0].ligne).toBe(51);
	});

	it('signale un en-tête ou une ligne des jours incorrects', function () {
		let lignes = lignesAlberti();
		lignes[0] = '## M. Alberti -- 55 bis, rue Pinel, 99117 Tiloint';
		let res = analyserTexte(lignes.join('\r\n'), 'S20_Dom_Alberti.pla');
		expect(res.erreurs[0].ligne).toBe(1);

		lignes = lignesAlberti();
		lignes[0] = '### M. Alberti -- rue Pinel';
		res = analyserTexte(lignes.join('\r\n'), 'S20_Dom_Alberti.pla');
		expect(res.erreurs[0].ligne).toBe(1);

		lignes = lignesAlberti();
		lignes[1] = 'lundi;mardi;mercredi;jeudi;vendredi;samedi';
		res = analyserTexte(lignes.join('\r\n'), 'S20_Dom_Alberti.pla');
		expect(res.erreurs.length).toBe(1);
		expect(res.erreurs[0].ligne).toBe(2);
	});

	it('signale un jour manquant, une cellule vide ou mal formée avec le bon numéro de ligne', function () {
		const lignes = lignesAlberti();
		lignes[9] = 'vide;vide;vide;vide;vide;vide;';
		lignes[19] = 'vide;;vide;vide;vide;vide;vide;';
		lignes[29] = 'vide;vide;Soins (C. Gross;vide;vide;vide;vide;';
		const res = analyserTexte(lignes.join('\r\n'), 'S20_Dom_Alberti.pla');
		expect(res.planning).toBeNull();
		expect(res.erreurs.map(e => e.ligne)).toEqual([10, 20, 30]);
	});

	it('ne tolère que le texte en fin de ligne en mode --tolerant', function () {
		const lignes = lignesAlberti();
		lignes[9] = 'vide;vide;vide;vide;vide;vide;';
		const res = analyserTexte(lignes.join('\r\n'), 'S20_Dom_Alberti.pla', { tolerant: true });
		expect(res.planning).toBeNull();
		expect(res.erreurs[0].ligne).toBe(10);
	});

	it('refuse un nom de fichier non conforme', function () {
		const res = analyserTexte(lignesAlberti().join('\r\n'), 'alberti.pla');
		expect(res.planning).toBeNull();
		expect(res.erreurs[0].ligne).toBeNull();
	});

	it('ignore les lignes vides en fin de fichier', function () {
		const res = analyserTexte(lignesAlberti().join('\r\n') + '\r\n\r\n', 'S20_Dom_Alberti.pla');
		expect(res.erreurs).toEqual([]);
	});

	it('ne lit que les .pla d\'un dossier', function () {
		const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'pla-'));
		fs.copyFileSync(S20_DOM, path.join(dossier, 'S20_Dom_Alberti.pla'));
		fs.writeFileSync(path.join(dossier, 'notes.txt'), 'pas un planning');
		const bilan = verifierChemin(dossier);
		expect(bilan.plannings.length).toBe(1);
		fs.rmSync(dossier, { recursive: true, force: true });
	});
});
