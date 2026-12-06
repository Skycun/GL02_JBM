const fs = require('fs');
const os = require('os');
const path = require('path');
const { Planning, createCreneau } = require('../src/model/Planning');
const { chargerFichierPla } = require('../src/pla/plaParser');
const { genererTextePla, enregistrerPla } = require('../src/pla/plaWriter');

const DATA = path.join(__dirname, '..', 'data');

describe('SPEC6 - enregistrement .pla', function () {
	let dossier;
	let alberti;

	beforeEach(function () {
		dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'pla-'));
		alberti = chargerFichierPla(path.join(DATA, 'planningDom', 'S20_Dom_Alberti.pla')).planning;
	});

	afterEach(function () {
		fs.rmSync(dossier, { recursive: true, force: true });
	});

	it('génère un fichier de 50 lignes', function () {
		const lignes = genererTextePla(alberti).split('\r\n');
		expect(lignes.pop()).toBe('');
		expect(lignes.length).toBe(50);
		expect(lignes[0]).toBe('### M. Alberti -- 55 bis, rue Pinel, 99117 Tiloint');
		expect(lignes[1]).toBe('lundi;mardi;mercredi;jeudi;vendredi;samedi;dimanche');
		expect(lignes[2]).toBe('vide;vide;vide;vide;vide;vide;vide;');
	});

	it('réécrit S20_Dom_Alberti.pla à l\'identique', function () {
		const original = fs.readFileSync(path.join(DATA, 'planningDom', 'S20_Dom_Alberti.pla'), 'utf8');
		expect(genererTextePla(alberti).trim()).toBe(original.trim());
	});

	it('relit le fichier écrit sans perte (écriture puis relecture)', function () {
		const sortie = path.join(dossier, 'S21_52_Int_Gross.pla');
		const gross = chargerFichierPla(path.join(DATA, 'planningInterv', 'S21_52_Int_Gross.pla')).planning;
		enregistrerPla(gross, sortie);

		const relu = chargerFichierPla(sortie);
		expect(relu.erreurs).toEqual([]);
		expect(relu.planning.nom).toBe('C. Gross');
		expect(relu.planning.countOccupiedSlots()).toBe(gross.countOccupiedSlots());
		expect(relu.planning.getInterventions().length).toBe(gross.getInterventions().length);
	});

	it('écrit un planning construit en mémoire, sans texte brut (ex: import .ics)', function () {
		const p = new Planning('Int', 'P. Durand', 'Kinésithérapeute', 20, 20);
		p.setSlot(2, 20, createCreneau('', 'M. Alberti', '55 bis, rue Pinel, 99117 Tiloint', 'P. Durand', 'Kinésithérapeute'));
		p.setSlot(2, 21, createCreneau('', 'M. Alberti', '55 bis, rue Pinel, 99117 Tiloint', 'P. Durand', 'Kinésithérapeute'));

		const sortie = path.join(dossier, 'S20_Int_Durand.pla');
		enregistrerPla(p, sortie);
		const relu = chargerFichierPla(sortie).planning;
		expect(relu.countOccupiedSlots()).toBe(2);
		expect(relu.getSlot(2, 20).raw).toBe('M. Alberti (55 bis, rue Pinel, 99117 Tiloint)');
	});

	it('refuse un nom de fichier non conforme sans rien écrire', function () {
		const sortie = path.join(dossier, 'alberti.pla');
		expect(function () {
			enregistrerPla(alberti, sortie);
		}).toThrowError(/non conforme/);
		expect(fs.existsSync(sortie)).toBe(false);
	});

	it('refuse un nom dont le type ou les semaines ne correspondent pas au planning', function () {
		expect(function () {
			enregistrerPla(alberti, path.join(dossier, 'S20_Int_Alberti.pla'));
		}).toThrowError(/type/);
		expect(function () {
			enregistrerPla(alberti, path.join(dossier, 'S21_Dom_Alberti.pla'));
		}).toThrowError(/semaines/);
	});

	it('n\'écrase pas un fichier existant sans --force', function () {
		const sortie = path.join(dossier, 'S20_Dom_Alberti.pla');
		fs.writeFileSync(sortie, 'ancien contenu');
		expect(function () {
			enregistrerPla(alberti, sortie, false);
		}).toThrowError(/existe déjà/);
		expect(fs.readFileSync(sortie, 'utf8')).toBe('ancien contenu');
	});

	it('écrase le fichier existant avec --force', function () {
		const sortie = path.join(dossier, 'S20_Dom_Alberti.pla');
		fs.writeFileSync(sortie, 'ancien contenu');
		enregistrerPla(alberti, sortie, true);
		expect(chargerFichierPla(sortie).planning).not.toBeNull();
	});

	it('refuse une case qui casserait le format', function () {
		alberti.setSlot(4, 30, createCreneau('Ménage; jardin', 'M. Alberti', null, null, 'Ménage; jardin'));
		const sortie = path.join(dossier, 'S20_Dom_Alberti.pla');
		expect(function () {
			enregistrerPla(alberti, sortie);
		}).toThrowError(/case invalide le vendredi à 15h00/);
		expect(fs.existsSync(sortie)).toBe(false);
	});
});
