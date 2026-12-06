const { verifierChemin } = require('./plaParser');

// Commande CLI verifier (SPEC1)
// Branchement dans cli.js : require('./src/pla/commandes').enregistrerCommandesPla(cli);

// Construit les lignes affichées par "verifier", utilisable aussi sans la CLI (SPEC_NF1)
// Chaque ligne = { niveau: 'info' | 'warn' | 'error', texte }
function resumeVerification(bilan) {
	const lignes = [];

	bilan.plannings.forEach(function (p) {
		const vue = p.typeVue === 'Dom' ? 'domicile' : 'intervenant';
		let semaines = 'semaine ' + p.semaineDebut;
		if (p.semaineFin !== p.semaineDebut) {
			semaines = 'semaines ' + p.semaineDebut + ' à ' + p.semaineFin;
		}
		lignes.push({ niveau: 'info', texte: 'OK ' + p.fichierSource + ' : ' + vue + ' ' + p.nom + ', ' + semaines + ', ' + p.countOccupiedSlots() + ' créneaux occupés' });
	});

	bilan.avertissements.forEach(function (a) {
		lignes.push({ niveau: 'warn', texte: 'ATTENTION ' + a.fichier + ', ligne ' + a.ligne + ' : ' + a.message });
	});

	bilan.rejets.forEach(function (r) {
		r.erreurs.forEach(function (e) {
			const ligne = e.ligne ? ', ligne ' + e.ligne : '';
			lignes.push({ niveau: 'error', texte: 'REJETÉ ' + r.fichier + ligne + ' : ' + e.message });
		});
	});

	lignes.push({ niveau: 'info', texte: bilan.plannings.length + ' fichier(s) valide(s), ' + bilan.rejets.length + ' fichier(s) rejeté(s)' });
	return lignes;
}

function enregistrerCommandesPla(cli) {
	cli
		.command('verifier', 'Vérifier la conformité d\'un fichier .pla ou d\'un dossier de plannings')
		.argument('<chemin>', 'Fichier .pla ou dossier de plannings')
		.option('--tolerant', 'Ignorer le texte en trop après le 7e ";" d\'une ligne (avec un avertissement)', { validator: cli.BOOLEAN, default: false })
		.help('Exemples :\n  node cli.js verifier data/\n  node cli.js verifier data/planningInterv/S20_Int_Gross.pla --tolerant')
		.action(function ({ args, options, logger }) {
			let bilan;
			try {
				bilan = verifierChemin(args.chemin, { tolerant: options.tolerant });
			} catch (err) {
				logger.error(('Erreur : ' + err.message).red);
				process.exitCode = 1;
				return;
			}

			const couleurs = { info: 'green', warn: 'yellow', error: 'red' };
			resumeVerification(bilan).forEach(function (l) {
				logger[l.niveau](l.texte[couleurs[l.niveau]]);
			});
			if (bilan.rejets.length > 0) {
				process.exitCode = 1;
			}
		});
}

module.exports = {
	resumeVerification: resumeVerification,
	enregistrerCommandesPla: enregistrerCommandesPla
};
