const path = require('path');
const { exportPlaFileToIcs } = require('./icalExport');
const { importIcsFile } = require('./icalImport');
const { formaterConflits } = require('../services/conflits');

// Commandes CLI exporter-ics (SPEC4) et importer-ics (SPEC5)

// Formate le message de confirmation après un export .ics
function formatExportSummary(result) {
	const weekText = result.weeks.length === 1
		? 'semaine ' + result.weeks[0]
		: 'semaines ' + result.weeks[0] + ' à ' + result.weeks[result.weeks.length - 1];

	return (
		'Export iCalendar réussi : ' +
		result.eventCount +
		' événement(s) exporté(s) (' +
		weekText +
		', année ' +
		result.year +
		') -> ' +
		path.resolve(result.outPath)
	);
}

// Formate le récapitulatif après un import .ics (avec conflits et/ou sauvegarde .pla éventuels)
function formatImportSummary(result) {
	const planning = result.planning;
	const viewLabel = planning.typeVue === 'Dom' ? 'domicile' : 'intervenant';
	const lines = [
		'Import iCalendar réussi : ' +
		result.eventCount +
		' événement(s) et ' +
		result.slotCount +
		' créneau(x) importé(s) (' +
		viewLabel +
		' ' +
		planning.nom +
		', semaine ' +
		planning.semaineDebut +
		').'
	];

	if (result.conflitsResult) {
		lines.push('', 'Rapport de conflits :', formaterConflits(result.conflitsResult));
	}

	if (result.savedPath) {
		lines.push('', 'Planning enregistré au format PlanInfo : ' + path.resolve(result.savedPath));
	}

	return lines.join('\n');
}

function registerIcalCommands(cli) {
	cli
		.command('exporter-ics', 'SPEC4 : exporter un planning .pla vers le format iCalendar (.ics)')
		.argument('<chemin>', 'Chemin du fichier .pla source')
		.option('--out <fichier>', 'Chemin du fichier .ics de sortie', { required: true })
		.option('--annee <annee>', 'Année de référence (par défaut l\'année en cours)', { validator: cli.NUMBER })
		.option('--semaine <numero>', 'Semaine cible à exporter', { validator: cli.NUMBER })
		.option('--tolerant', 'Ignorer le texte en trop après le 7e ";" (avec avertissement)', {
			validator: cli.BOOLEAN,
			default: false
		})
		.option('--force', 'Autoriser le remplacement d\'un fichier .ics existant', {
			validator: cli.BOOLEAN,
			default: false
		})
		.help(
			'Exemples :\n' +
			'  node cli.js exporter-ics data/planningDom/S20_Dom_Alberti.pla --out alberti_s20.ics --annee 2026\n' +
			'  node cli.js exporter-ics data/planningInterv/S20_Int_Gross.pla --out gross_s20.ics --annee 2026 --tolerant --force'
		)
		.action(function ({ args, options, logger }) {
			try {
				const result = exportPlaFileToIcs(args.chemin, options.out, {
					year: options.annee,
					week: options.semaine,
					tolerant: options.tolerant,
					force: options.force
				});

				for (let i = 0; i < result.warnings.length; i++) {
					const warn = result.warnings[i];
					logger.warn(('ATTENTION ligne ' + warn.ligne + ' : ' + warn.message).yellow);
				}

				logger.info(formatExportSummary(result).green);
			} catch (err) {
				logger.error(('Erreur : ' + err.message).red);
				process.exitCode = 1;
			}
		});

	cli
		.command('importer-ics', 'SPEC5 : importer un agenda iCalendar (.ics), vérifier les conflits ou enregistrer en .pla')
		.argument('<chemin>', 'Chemin du fichier .ics à importer')
		.option('--annee <annee>', 'Année à extraire', { validator: cli.NUMBER, required: true })
		.option('--semaine <numero>', 'Numéro de semaine à extraire (1 à 53)', { validator: cli.NUMBER, required: true })
		.option('--intervenant <nom>', 'Nom de l\'intervenant (si absent du fichier .ics)')
		.option('--profession <metier>', 'Profession de l\'intervenant (si absente du fichier .ics)')
		.option('--conflits <dossier>', 'Dossier ou fichier de plannings Adom pour détecter les conflits (SPEC3)')
		.option('--out <fichier>', 'Chemin de sauvegarde au format .pla (SPEC6)')
		.option('--tolerant', 'Accepter un résidu de fin de ligne dans le dossier --conflits', {
			validator: cli.BOOLEAN,
			default: false
		})
		.option('--force', 'Autoriser le remplacement d\'un fichier .pla existant', {
			validator: cli.BOOLEAN,
			default: false
		})
		.help(
			'Exemples :\n' +
			'  node cli.js importer-ics agenda.ics --annee 2026 --semaine 20 --intervenant "P. Dupont" --profession Infirmier\n' +
			'  node cli.js importer-ics agenda.ics --annee 2026 --semaine 20 --conflits data/ --tolerant\n' +
			'  node cli.js importer-ics agenda.ics --annee 2026 --semaine 20 --out S20_Int_Dupont.pla --force'
		)
		.action(function ({ args, options, logger }) {
			try {
				const result = importIcsFile(args.chemin, {
					year: options.annee,
					week: options.semaine,
					intervenant: options.intervenant,
					profession: options.profession,
					conflitsPath: options.conflits,
					outPath: options.out,
					tolerant: options.tolerant,
					force: options.force
				});

				for (let i = 0; i < result.warnings.length; i++) {
					logger.warn(('ATTENTION : ' + result.warnings[i]).yellow);
				}

				logger.info(formatImportSummary(result));
			} catch (err) {
				logger.error(('Erreur : ' + err.message).red);
				process.exitCode = 1;
			}
		});

	return cli;
}

module.exports = {
	formatExportSummary: formatExportSummary,
	formatImportSummary: formatImportSummary,
	registerIcalCommands: registerIcalCommands
};
