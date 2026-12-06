const path = require('path');
const { chargerPlannings } = require('../pla/plaParser');
const { detecterConflits, formaterConflits } = require('./conflits');
const { consulter, formaterConsultation } = require('./consultation');

// Commandes CLI consulter (SPEC2) et conflits (SPEC3)
// Branchement dans cli.js : require('./src/services/commandes').enregistrerCommandesConsultation(cli);

// Charge un ou plusieurs dossiers/fichiers .pla sans charger deux fois le même fichier
function chargerPlanningsMultiples(chemins, options) {
	const liste = Array.isArray(chemins) ? chemins : [chemins];
	const plannings = [];
	const dejaCharges = new Set();

	for (let i = 0; i < liste.length; i++) {
		const charges = chargerPlannings(liste[i], options);
		for (let j = 0; j < charges.length; j++) {
			const cle = charges[j].fichierSource ? path.resolve(charges[j].fichierSource) : null;
			if (!cle || !dejaCharges.has(cle)) {
				if (cle) {
					dejaCharges.add(cle);
				}
				plannings.push(charges[j]);
			}
		}
	}
	return plannings;
}

// Affiche le résultat, ou une erreur en français sans trace JavaScript (SPEC9)
function executer(action, logger) {
	try {
		logger.info(action());
	} catch (err) {
		logger.error('Erreur : ' + err.message);
		process.exitCode = 1;
	}
}

function enregistrerCommandesConsultation(cli) {
	cli
		.command('consulter', 'Afficher le planning d\'un domicile et les disponibilités de ses intervenants')
		.argument('<chemin>', 'Fichier .pla ou dossier de plannings')
		.option('--domicile <nom>', 'Nom du domicile (obligatoire si le dossier en contient plusieurs)')
		.option('--semaine <numero>', 'Numéro de semaine (obligatoire si le planning couvre plusieurs semaines)', { validator: cli.NUMBER })
		.option('--jour <jour>', 'Limiter à un jour : lundi ... dimanche')
		.option('--intervenant <nom>', 'Limiter à un intervenant')
		.option('--tolerant', 'Ignorer le texte en trop après le 7e ";" (avec avertissement)', { validator: cli.BOOLEAN, default: false })
		.help('Exemple : node cli.js consulter data/ --domicile Alberti --semaine 20 --tolerant')
		.action(function ({ args, options, logger }) {
			executer(function () {
				const plannings = chargerPlannings(args.chemin, { tolerant: options.tolerant });
				return formaterConsultation(consulter(plannings, {
					domicile: options.domicile,
					semaine: options.semaine,
					jour: options.jour,
					intervenant: options.intervenant
				}));
			}, logger);
		});

	cli
		.command('conflits', 'Détecter les conflits et incohérences entre plannings')
		.argument('<chemins...>', 'Dossier(s) ou liste de fichiers .pla à contrôler')
		.option('--semaine <numero>', 'Limiter à une semaine', { validator: cli.NUMBER })
		.option('--tolerant', 'Analyser même si un fichier a du texte en trop en fin de ligne', { validator: cli.BOOLEAN, default: false })
		.help('Exemples :\n  node cli.js conflits data/ --tolerant\n  node cli.js conflits data/planningDom/S20_Dom_Alberti.pla data/planningInterv/S20_Int_Gross.pla --tolerant')
		.action(function ({ args, options, logger }) {
			executer(function () {
				const plannings = chargerPlanningsMultiples(args.chemins, { tolerant: options.tolerant });
				return formaterConflits(detecterConflits(plannings, { semaine: options.semaine }));
			}, logger);
		});

	return cli;
}

module.exports = {
	chargerPlanningsMultiples: chargerPlanningsMultiples,
	enregistrerCommandesConsultation: enregistrerCommandesConsultation
};