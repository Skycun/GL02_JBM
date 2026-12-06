const path = require('path');
const { chargerPlannings } = require('../pla/plaParser');
const spec7 = require('./spec7');
const spec8 = require('./spec8');
const { renderVegaLiteToFile } = require('../utils/chartExport');

// Commandes CLI graphe-domicile (SPEC8) et graphe-semaines (SPEC7)
// Branchement dans cli.js : require('./src/graphiques/commandes').enregistrerCommandesGraphiques(cli);

// SPEC8, utilisable aussi sans la CLI (SPEC_NF1)
function grapheDomicile(params) {
	const plannings = chargerPlannings(params.chemin, { tolerant: params.tolerant });
	const planning = spec8.trouverPlanningDomicile(plannings, params.semaine, params.domicile);
	const valeurs = spec8.intervenantsParJour(planning);
	const vlSpec = spec8.specVegaLiteSpec8(planning, params.semaine, valeurs);
	return renderVegaLiteToFile(vlSpec, params.out, params.force).then(function (fichier) {
		return spec8.resumeSpec8(planning, params.semaine, valeurs) + '\nGraphique enregistré : ' + path.resolve(fichier);
	});
}

// SPEC7, utilisable aussi sans la CLI (SPEC_NF1)
function grapheSemaines(params) {
	const plannings = chargerPlannings(params.chemin, { tolerant: params.tolerant });
	const options = {
		debut: params.debut,
		fin: params.fin,
		domicile: params.domicile,
		intervenant: params.intervenant
	};
	const valeurs = spec7.interventionsParSemaine(plannings, options);
	const vlSpec = spec7.specVegaLiteSpec7(valeurs, options);
	return renderVegaLiteToFile(vlSpec, params.out, params.force).then(function (fichier) {
		return spec7.resumeSpec7(valeurs, options) + '\nGraphique enregistré : ' + path.resolve(fichier);
	});
}

// Affiche le résultat, ou une erreur en français sans trace JavaScript (SPEC9)
function executer(action, logger) {
	return Promise.resolve()
		.then(action)
		.then(function (texte) {
			logger.info(texte);
		})
		.catch(function (err) {
			logger.error('Erreur : ' + err.message);
			process.exitCode = 1;
		});
}

function enregistrerCommandesGraphiques(cli) {
	cli
		.command('graphe-domicile', 'SPEC8 : graphique du nombre d\'intervenants distincts par jour pour un domicile et une semaine')
		.argument('<chemin>', 'Fichier .pla du domicile ou dossier de plannings')
		.option('--semaine <numero>', 'Numéro de semaine (1 à 53)', { validator: cli.NUMBER, required: true })
		.option('--domicile <nom>', 'Nom du domicile (obligatoire si plusieurs domiciles couvrent la semaine)')
		.option('--out <fichier>', 'Image à produire (.svg ou .png)', { required: true })
		.option('--tolerant', 'Accepte un texte en trop après le 7e ";" d\'une ligne (ex : ";8h")', { validator: cli.BOOLEAN, default: false })
		.option('--force', 'Remplacer le fichier de sortie s\'il existe déjà', { validator: cli.BOOLEAN, default: false })
		.help('Exemple : node cli.js graphe-domicile data/ --semaine 20 --domicile Alberti --tolerant --out alberti_s20.svg')
		.action(function (ctx) {
			return executer(function () {
				return grapheDomicile({
					chemin: ctx.args.chemin,
					semaine: ctx.options.semaine,
					domicile: ctx.options.domicile,
					tolerant: ctx.options.tolerant,
					out: ctx.options.out,
					force: ctx.options.force
				});
			}, ctx.logger);
		});

	cli
		.command('graphe-semaines', 'SPEC7 : graphique du nombre d\'interventions par semaine')
		.argument('<chemin>', 'Fichier .pla ou dossier de plannings')
		.option('--out <fichier>', 'Image à produire (.svg ou .png)', { required: true })
		.option('--debut <semaine>', 'Première semaine affichée', { validator: cli.NUMBER })
		.option('--fin <semaine>', 'Dernière semaine affichée', { validator: cli.NUMBER })
		.option('--domicile <nom>', 'Ne compter que les interventions de ce domicile')
		.option('--intervenant <nom>', 'Ne compter que les interventions de cet intervenant')
		.option('--tolerant', 'Accepte un texte en trop après le 7e ";" d\'une ligne (ex : ";8h")', { validator: cli.BOOLEAN, default: false })
		.option('--force', 'Remplacer le fichier de sortie s\'il existe déjà', { validator: cli.BOOLEAN, default: false })
		.help('Exemple : node cli.js graphe-semaines data/ --debut 17 --fin 24 --domicile Alberti --tolerant --out semaines.svg')
		.action(function (ctx) {
			return executer(function () {
				return grapheSemaines({
					chemin: ctx.args.chemin,
					debut: ctx.options.debut,
					fin: ctx.options.fin,
					domicile: ctx.options.domicile,
					intervenant: ctx.options.intervenant,
					tolerant: ctx.options.tolerant,
					out: ctx.options.out,
					force: ctx.options.force
				});
			}, ctx.logger);
		});

	return cli;
}

module.exports = {
	enregistrerCommandesGraphiques: enregistrerCommandesGraphiques,
	grapheDomicile: grapheDomicile,
	grapheSemaines: grapheSemaines
};
