const fs = require('fs');
const os = require('os');
const path = require('path');
const { Planning, createCreneau } = require('../src/model/Planning');
const { chargerFichierPla } = require('../src/pla/plaParser');
const { getIsoWeeksInYear, getMondayOfIsoWeek } = require('../src/ical/isoWeek');
const {
	buildIcsContent,
	exportPlanningToIcs,
	exportPlaFileToIcs
} = require('../src/ical/icalExport');
const {
	parseIcsEvents,
	importIcsContent,
	importIcsFile
} = require('../src/ical/icalImport');

const CRLF = '\r\n';
const MAX_LINE_OCTETS = 75;
const DATA_DIR = path.join(__dirname, '..', 'data');
const S20_DOM_ALBERTI = path.join(DATA_DIR, 'planningDom', 'S20_Dom_Alberti.pla');
const S20_INT_GROSS = path.join(DATA_DIR, 'planningInterv', 'S20_Int_Gross.pla');
const S21_52_INT_GROSS = path.join(DATA_DIR, 'planningInterv', 'S21_52_Int_Gross.pla');

describe('iCalendar - semaines ISO 8601', function () {
	it('calcule correctement le lundi d\'une semaine ISO', function () {
		expect(getIsoWeeksInYear(2026)).toBe(53);
		expect(getIsoWeeksInYear(2025)).toBe(52);

		// En 2026, le 1er janvier est un jeudi : la semaine 1 commence le lundi 29 décembre 2025
		expect(getMondayOfIsoWeek(2026, 1).toISOString().slice(0, 10)).toBe('2025-12-29');
		// Semaine 20 de 2026 : lundi 11 mai 2026
		expect(getMondayOfIsoWeek(2026, 20).toISOString().slice(0, 10)).toBe('2026-05-11');
	});

	it('rejette une semaine 53 pour une année de 52 semaines', function () {
		expect(function () {
			getMondayOfIsoWeek(2025, 53);
		}).toThrowError(/52 semaines/);
	});
});

describe('SPEC4 - Export iCalendar (.ics)', function () {
	let tempDir;

	beforeEach(function () {
		tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gl02_ical_export_'));
	});

	afterEach(function () {
		fs.rmSync(tempDir, { recursive: true, force: true });
	});

	it('exporte S20_Dom_Alberti.pla en respectant CRLF, 75 octets UTF-8 et le regroupement des créneaux', function () {
		const outPath = path.join(tempDir, 'alberti_s20.ics');
		const result = exportPlaFileToIcs(S20_DOM_ALBERTI, outPath, { year: 2026 });

		// 24 créneaux regroupés en 19 interventions sur la semaine 20
		expect(result.eventCount).toBe(19);
		expect(result.weeks).toEqual([20]);

		const rawContent = fs.readFileSync(outPath, 'utf8');
		expect(rawContent.endsWith(CRLF)).toBe(true);
		expect(rawContent.replace(/\r\n/g, '')).not.toContain('\n');

		const physicalLines = rawContent.split(CRLF);
		for (let i = 0; i < physicalLines.length; i++) {
			expect(Buffer.byteLength(physicalLines[i], 'utf8')).toBeLessThanOrEqual(MAX_LINE_OCTETS);
		}

		expect(rawContent).toContain('BEGIN:VCALENDAR\r\n');
		expect(rawContent).toContain('VERSION:2.0\r\n');
		expect(rawContent).toContain('END:VCALENDAR\r\n');
		// Lundi S20 2026 = 11 mai 2026, tranche 13 = 06h30-07h00
		expect(rawContent).toContain('DTSTART;TZID=Europe/Paris:20260511T063000');
		expect(rawContent).toContain('DTEND;TZID=Europe/Paris:20260511T07000');
		// Vendredi 15 mai 2026 : 4 créneaux Ménage (A. Marie) regroupés en 08h30-10h30
		expect(rawContent).toContain('DTSTART;TZID=Europe/Paris:20260515T083000');
		expect(rawContent).toContain('DTEND;TZID=Europe/Paris:20260515T103000');
	});

	it('plie les longues lignes accentuées à 75 octets UTF-8 maximum', function () {
		const planning = new Planning('Int', 'C. Élodie-Béranger', 'Infirmière spécialisée en gériatrie', 20, 20);
		planning.setSlot(
			0,
			16,
			createCreneau(
				'Mme Éléonore de Saint-Exupéry (55 bis, boulevard de la République-Française, 99117 Tiloint)',
				'Mme Éléonore de Saint-Exupéry',
				'55 bis, boulevard de la République-Française, 99117 Tiloint',
				'C. Élodie-Béranger',
				'Infirmière spécialisée en gériatrie'
			)
		);

		const built = buildIcsContent(planning, { year: 2026 });
		const physicalLines = built.content.split(CRLF);
		expect(physicalLines.some(function (l) { return l.startsWith(' '); })).toBe(true);
		for (let i = 0; i < physicalLines.length; i++) {
			expect(Buffer.byteLength(physicalLines[i], 'utf8')).toBeLessThanOrEqual(MAX_LINE_OCTETS);
		}
	});

	it('gère un créneau en fin de journée (23h30-24h00 -> 00h00 le lendemain)', function () {
		const planning = new Planning('Int', 'P. Durand', 'Infirmier', 20, 20);
		planning.setSlot(
			0,
			47,
			createCreneau('M. Alberti (55 bis, rue Pinel, 99117 Tiloint)', 'M. Alberti', '55 bis, rue Pinel, 99117 Tiloint', 'P. Durand', 'Infirmier')
		);

		const built = buildIcsContent(planning, { year: 2026 });
		expect(built.content).toContain('DTSTART;TZID=Europe/Paris:20260511T233000');
		expect(built.content).toContain('DTEND;TZID=Europe/Paris:20260512T000000');
	});

	it('refuse une semaine hors de la période couverte par le fichier .pla', function () {
		const outPath = path.join(tempDir, 'erreur.ics');
		expect(function () {
			exportPlaFileToIcs(S20_DOM_ALBERTI, outPath, { year: 2026, week: 25 });
		}).toThrowError(/semaine 25/i);
		expect(fs.existsSync(outPath)).toBe(false);
	});

	it('refuse d\'écraser un fichier .ics existant sans --force et l\'autorise avec --force (SPEC_NF4)', function () {
		const outPath = path.join(tempDir, 'alberti_s20.ics');
		fs.writeFileSync(outPath, 'EXISTANT', 'utf8');

		expect(function () {
			exportPlaFileToIcs(S20_DOM_ALBERTI, outPath, { year: 2026, force: false });
		}).toThrowError(/--force/);
		expect(fs.readFileSync(outPath, 'utf8')).toBe('EXISTANT');

		exportPlaFileToIcs(S20_DOM_ALBERTI, outPath, { year: 2026, force: true });
		expect(fs.readFileSync(outPath, 'utf8')).toContain('BEGIN:VCALENDAR');
	});

	it('exporte S20_Int_Gross.pla en mode --tolerant avec avertissement ligne 18', function () {
		const outPath = path.join(tempDir, 'gross_s20.ics');
		expect(function () {
			exportPlaFileToIcs(S20_INT_GROSS, outPath, { year: 2026 });
		}).toThrowError(/ligne 18/);

		const result = exportPlaFileToIcs(S20_INT_GROSS, outPath, { year: 2026, tolerant: true });
		expect(result.eventCount).toBe(5);
		expect(result.warnings.length).toBe(1);
		expect(result.warnings[0].ligne).toBe(18);
	});
});

describe('SPEC5 - Import iCalendar (.ics)', function () {
	let tempDir;

	beforeEach(function () {
		tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gl02_ical_import_'));
	});

	afterEach(function () {
		fs.rmSync(tempDir, { recursive: true, force: true });
	});

	it('importe les événements d\'une semaine en dépliant les lignes et en décodant RFC 5545 / RFC 6868', function () {
		const icsText = [
			'BEGIN:VCALENDAR',
			'VERSION:2.0',
			'PRODID:-//Libéral//Test//FR',
			'BEGIN:VTIMEZONE',
			'TZID:Europe/Paris',
			'END:VTIMEZONE',
			'BEGIN:VEVENT',
			'UID:evt-1@test',
			'DTSTAMP:20260501T080000Z',
			'DTSTART;TZID=Europe/Paris:20260511T080000',
			'DTEND;TZID=Europe/Paris:20260511T093000',
			'SUMMARY;X-NOTE=Note ^\'urgente^\' ^^ ok:Mme Élodie',
			'  Martin',
			'LOCATION:12\\, rue des Lilas\\, 99117 Tiloint',
			'BEGIN:VALARM',
			'ACTION:DISPLAY',
			'TRIGGER:-PT15M',
			'END:VALARM',
			'END:VEVENT',
			'BEGIN:VEVENT',
			'UID:evt-autre-semaine@test',
			'DTSTAMP:20260501T080000Z',
			'DTSTART:20260518T100000',
			'DTEND:20260518T110000',
			'SUMMARY:M. Autre',
			'END:VEVENT',
			'END:VCALENDAR',
			''
		].join(CRLF);

		const result = importIcsContent(icsText, {
			year: 2026,
			week: 20,
			intervenant: 'P. Dupont',
			profession: 'Kinésithérapeute'
		});

		expect(result.eventCount).toBe(1);
		expect(result.slotCount).toBe(3);
		expect(result.warnings).toEqual([]);
		expect(result.planning.nom).toBe('P. Dupont');
		expect(result.planning.info).toBe('Kinésithérapeute');

		const slot = result.planning.getSlot(0, 16);
		expect(slot.domicile).toBe('Mme Élodie Martin');
		expect(slot.adresse).toBe('12, rue des Lilas, 99117 Tiloint');
	});

	it('arrondit aux tranches de 30 min englobantes avec un avertissement (SPEC5 3.a)', function () {
		const icsText = [
			'BEGIN:VCALENDAR',
			'VERSION:2.0',
			'PRODID:-//Test//FR',
			'BEGIN:VEVENT',
			'UID:evt-arrondi@test',
			'DTSTAMP:20260501T080000Z',
			'DTSTART:20260511T081000',
			'DTEND:20260511T085000',
			'SUMMARY:M. Alberti',
			'LOCATION:55 bis\\, rue Pinel\\, 99117 Tiloint',
			'END:VEVENT',
			'END:VCALENDAR',
			''
		].join(CRLF);

		const result = importIcsContent(icsText, {
			year: 2026,
			week: 20,
			intervenant: 'P. Dupont',
			profession: 'Infirmier'
		});

		// 08h10-08h50 -> tranches englobantes 08h00-09h00 (tranches 16 et 17)
		expect(result.slotCount).toBe(2);
		expect(result.planning.getSlot(0, 15)).toBeNull();
		expect(result.planning.getSlot(0, 16)).not.toBeNull();
		expect(result.planning.getSlot(0, 17)).not.toBeNull();
		expect(result.planning.getSlot(0, 18)).toBeNull();
		expect(result.warnings.length).toBe(1);
		expect(result.warnings[0]).toContain('08h10-08h50');
		expect(result.warnings[0]).toContain('08h00-09h00');
	});

	it('rejette un fichier .ics corrompu (balises manquantes ou DTEND avant DTSTART)', function () {
		expect(function () {
			parseIcsEvents('VERSION:2.0\r\nEND:VCALENDAR\r\n');
		}).toThrowError(/corrompu/);

		expect(function () {
			parseIcsEvents(
				'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nDTSTART:20260511T080000\r\nDTEND:20260511T090000\r\nEND:VCALENDAR\r\n'
			);
		}).toThrowError(/corrompu/);

		expect(function () {
			parseIcsEvents(
				'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nDTSTART:20260511T100000\r\nDTEND:20260511T090000\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n'
			);
		}).toThrowError(/DTEND/);
	});

	it('détecte un conflit avec un dossier Adom (--conflits) et enregistre en .pla (--out)', function () {
		const icsPath = path.join(tempDir, 'gross_conflit.ics');
		const icsText = [
			'BEGIN:VCALENDAR',
			'VERSION:2.0',
			'PRODID:-//Test//FR',
			'BEGIN:VEVENT',
			'UID:evt-conflit@test',
			'DTSTAMP:20260501T080000Z',
			'DTSTART:20260511T063000',
			'DTEND:20260511T070000',
			'SUMMARY:M. Dumont',
			'LOCATION:7\\, rue Tierce\\, 99120 Yers',
			'END:VEVENT',
			'END:VCALENDAR',
			''
		].join(CRLF);
		fs.writeFileSync(icsPath, icsText, 'utf8');

		const outPla = path.join(tempDir, 'S20_Int_Gross.pla');
		const result = importIcsFile(icsPath, {
			year: 2026,
			week: 20,
			intervenant: 'C. Gross',
			profession: 'Infirmière',
			conflitsPath: S20_DOM_ALBERTI,
			outPath: outPla
		});

		expect(result.conflitsResult).not.toBeNull();
		const types = result.conflitsResult.conflits.map(function (c) {
			return c.type;
		});
		expect(types).toContain('INTERVENANT_DOUBLE');

		expect(result.savedPath).toBe(outPla);
		const reloaded = chargerFichierPla(outPla);
		expect(reloaded.erreurs).toEqual([]);
		expect(reloaded.planning.countOccupiedSlots()).toBe(1);
		expect(reloaded.planning.getSlot(0, 13).domicile).toBe('M. Dumont');
	});
});

describe('SPEC_NF2 - Aller-retour .pla -> .ics -> .pla', function () {
	let tempDir;

	beforeEach(function () {
		tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gl02_ical_roundtrip_'));
	});

	afterEach(function () {
		fs.rmSync(tempDir, { recursive: true, force: true });
	});

	it('conserve fidèlement un planning Domicile (S20_Dom_Alberti.pla)', function () {
		const original = chargerFichierPla(S20_DOM_ALBERTI).planning;
		const icsPath = path.join(tempDir, 'S20_Dom_Alberti.ics');
		const plaOutPath = path.join(tempDir, 'S20_Dom_Alberti.pla');

		exportPlanningToIcs(original, icsPath, { year: 2026 });
		const imported = importIcsFile(icsPath, { year: 2026, week: 20, outPath: plaOutPath });

		expect(imported.warnings).toEqual([]);
		const reloaded = chargerFichierPla(plaOutPath);
		expect(reloaded.erreurs).toEqual([]);
		expect(reloaded.planning.typeVue).toBe('Dom');
		expect(reloaded.planning.nom).toBe(original.nom);
		expect(reloaded.planning.info).toBe(original.info);
		expect(reloaded.planning.countOccupiedSlots()).toBe(original.countOccupiedSlots());
		expect(reloaded.planning.getInterventions().length).toBe(original.getInterventions().length);

		const originalText = fs.readFileSync(S20_DOM_ALBERTI, 'utf8').trim();
		const roundTripText = fs.readFileSync(plaOutPath, 'utf8').trim();
		expect(roundTripText).toBe(originalText);
	});

	it('conserve fidèlement un planning Intervenant (S20_Int_Gross.pla et S21_52_Int_Gross.pla)', function () {
		const original = chargerFichierPla(S20_INT_GROSS, { tolerant: true }).planning;
		const icsPath = path.join(tempDir, 'S20_Int_Gross.ics');
		const plaOutPath = path.join(tempDir, 'S20_Int_Gross.pla');

		exportPlaFileToIcs(S20_INT_GROSS, icsPath, { year: 2026, tolerant: true });
		importIcsFile(icsPath, { year: 2026, week: 20, outPath: plaOutPath });

		const reloaded = chargerFichierPla(plaOutPath);
		expect(reloaded.erreurs).toEqual([]);
		expect(reloaded.planning.typeVue).toBe('Int');
		expect(reloaded.planning.nom).toBe('C. Gross');
		expect(reloaded.planning.info).toBe('Infirmière');
		expect(reloaded.planning.countOccupiedSlots()).toBe(original.countOccupiedSlots());
		expect(reloaded.planning.getInterventions().length).toBe(original.getInterventions().length);

		const icsS30 = path.join(tempDir, 'S30_Int_Gross.ics');
		const plaS30 = path.join(tempDir, 'S30_Int_Gross.pla');
		exportPlaFileToIcs(S21_52_INT_GROSS, icsS30, { year: 2026, week: 30 });
		importIcsFile(icsS30, { year: 2026, week: 30, outPath: plaS30 });

		const reloadedS30 = chargerFichierPla(plaS30);
		expect(reloadedS30.erreurs).toEqual([]);
		expect(reloadedS30.planning.countOccupiedSlots()).toBe(9);
	});
});
