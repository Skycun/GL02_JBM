// Calcul des dates de semaines ISO 8601 (partagé par l'export et l'import .ics)

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function pad2(value) {
	return value < 10 ? '0' + value : String(value);
}

// Renvoie le nombre de semaines ISO d'une année (52 ou 53)
function getIsoWeeksInYear(year) {
	const jan1Day = new Date(Date.UTC(year, 0, 1)).getUTCDay();
	const dec31Day = new Date(Date.UTC(year, 11, 31)).getUTCDay();
	// Une année ISO compte 53 semaines si le 1er janvier ou le 31 décembre est un jeudi (4)
	return (jan1Day === 4 || dec31Day === 4) ? 53 : 52;
}

// Renvoie la date UTC (à 00h00) du lundi de la semaine ISO demandée
function getMondayOfIsoWeek(year, week) {
	if (!Number.isInteger(year) || year < 1970 || year > 2999) {
		throw new Error('Année invalide : ' + year + ' (attendu un entier, ex : 2026).');
	}
	const maxWeeks = getIsoWeeksInYear(year);
	if (!Number.isInteger(week) || week < 1 || week > maxWeeks) {
		throw new Error(
			'Numéro de semaine invalide : ' + week + ' (l\'année ' + year + ' compte ' + maxWeeks + ' semaines).'
		);
	}

	// Le 4 janvier appartient toujours à la semaine ISO 1
	const jan4 = new Date(Date.UTC(year, 0, 4));
	const jan4IsoDay = (jan4.getUTCDay() + 6) % 7; // 0 = lundi ... 6 = dimanche
	const week1Monday = new Date(Date.UTC(year, 0, 4 - jan4IsoDay));
	return new Date(week1Monday.getTime() + (week - 1) * 7 * MS_PER_DAY);
}

module.exports = {
	MS_PER_DAY: MS_PER_DAY,
	pad2: pad2,
	getIsoWeeksInYear: getIsoWeeksInYear,
	getMondayOfIsoWeek: getMondayOfIsoWeek
};
