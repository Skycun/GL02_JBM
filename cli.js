const fs = require('fs');
const path = require('path');
require('colors');

const cli = require('@caporal/core').default;
const pkg = require('./package.json');

cli
	.name('adom')
	.version(pkg.version)
	.description('Outil en ligne de commande de gestion des plannings ADOM')

	// readme
	.command('readme', 'Afficher le contenu du fichier README.md')
	.action(({ logger }) => {
		const readmePath = path.join(__dirname, 'README.md');
		fs.readFile(readmePath, 'utf8', function (err, data) {
			if (err) {
				return logger.warn(err.message);
			}
			logger.info(data);
		});
	});

// Chargement / vérification .pla SPEC1 (Jules)
require('./src/pla/commandes').enregistrerCommandesPla(cli);
// Consultation et conflits SPEC2 et SPEC3 (Mohamed)
require('./src/services/commandes').enregistrerCommandesConsultation(cli);
// Export et import iCalendar SPEC4 et SPEC5 (Brice)
require('./src/ical/icalCommands').registerIcalCommands(cli);
// Graphiques SPEC7 et SPEC8 (Marwa)
require('./src/graphiques/commandes').enregistrerCommandesGraphiques(cli);
cli.run(process.argv.slice(2));
