const fs = require('fs');
const os = require('os');
const path = require('path');
const { listPlaFiles, ensureCanWrite } = require('../src/utils/fileUtils');

describe('Socle commun - fileUtils', function () {
	it('liste les 6 fichiers .pla du dossier data/', function () {
		const dataDir = path.join(__dirname, '..', 'data');
		const files = listPlaFiles(dataDir);
		expect(files.length).toBe(6);
	});

	it('refuse un chemin inexistant', function () {
		expect(function () {
			listPlaFiles('/chemin/qui/nexiste/pas.pla');
		}).toThrow();
	});

	it('bloque l\'écrasement d\'un fichier existant sans --force (SPEC_NF4)', function () {
		const tmpFile = path.join(os.tmpdir(), 'gl02_test_' + Date.now() + '.txt');
		fs.writeFileSync(tmpFile, 'test', 'utf8');

		expect(function () {
			ensureCanWrite(tmpFile, false);
		}).toThrow();

		expect(function () {
			ensureCanWrite(tmpFile, true);
		}).not.toThrow();

		fs.unlinkSync(tmpFile);
	});
});
