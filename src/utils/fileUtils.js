const fs = require('fs');
const path = require('path');

// Liste tous les fichiers .pla d'un chemin (fichier unique ou dossier)
function listPlaFiles(inputPath) {
	if (!inputPath || !fs.existsSync(inputPath)) {
		throw new Error('Chemin introuvable : ' + inputPath);
	}

	const stats = fs.statSync(inputPath);

	// Cas 1 : l'utilisateur a donné un seul fichier
	if (stats.isFile()) {
		if (!inputPath.toLowerCase().endsWith('.pla')) {
			throw new Error('Le fichier fourni n\'est pas un fichier .pla : ' + inputPath);
		}
		return [inputPath];
	}

	// Cas 2 : l'utilisateur a donné un dossier (on parcourt aussi les sous-dossiers)
	const results = [];
	const dossiersAExplorer = [inputPath];

	while (dossiersAExplorer.length > 0) {
		const dossierCourant = dossiersAExplorer.shift();
		const noms = fs.readdirSync(dossierCourant);

		for (let i = 0; i < noms.length; i++) {
			const cheminComplet = path.join(dossierCourant, noms[i]);
			const info = fs.statSync(cheminComplet);

			if (info.isDirectory()) {
				dossiersAExplorer.push(cheminComplet);
			} else if (noms[i].toLowerCase().endsWith('.pla')) {
				results.push(cheminComplet);
			}
		}
	}

	results.sort();

	if (results.length === 0) {
		throw new Error('Aucun fichier .pla trouvé dans le dossier : ' + inputPath);
	}

	return results;
}

// Vérifie SPEC_NF4 : interdit d'écraser un fichier existant si force n'est pas true
function ensureCanWrite(outPath, force) {
	if (!outPath) {
		throw new Error('Le chemin de sortie est obligatoire.');
	}
	if (fs.existsSync(outPath) && !force) {
		throw new Error(
			'Le fichier existe déjà : ' + outPath + '. Ajoutez --force pour le remplacer.'
		);
	}

	const parentDir = path.dirname(outPath);
	if (parentDir && !fs.existsSync(parentDir)) {
		fs.mkdirSync(parentDir, { recursive: true });
	}
}

module.exports = {
	listPlaFiles: listPlaFiles,
	ensureCanWrite: ensureCanWrite
};
