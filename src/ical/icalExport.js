const fs = require('fs');
const path = require('path');
const ICAL = require('ical.js');
const { normalizeName } = require('../model/Planning');
const { ensureCanWrite } = require('../utils/fileUtils');
const { chargerFichierPla } = require('../pla/plaParser');
const { MS_PER_DAY, getMondayOfIsoWeek } = require('./isoWeek');

const PRODID = '-//Adom//GL02-JBM//FR';
const DEFAULT_TZID = 'Europe/Paris';
const MS_PER_SLOT = 30 * 60 * 1000;

// Construit l'UID unique d'un événement à partir du planning et de son créneau
function buildEventUid(planning, year, week, intervention) {
	const slug = normalizeName(planning.nom).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'adom';
	return (
		'adom-' + year + '-S' + week +
		'-j' + intervention.jourIndex +
		'-t' + intervention.trancheDebut + '-t' + intervention.trancheFin +
		'-' + planning.typeVue.toLowerCase() + '-' + slug + '@adom.local'
	);
}

// Construit le titre (SUMMARY) d'un événement selon la vue Dom ou Int
function buildEventSummary(planning, creneau) {
	if (planning.typeVue === 'Dom') {
		if (creneau.raw) {
			return creneau.raw.trim();
		}
		if (creneau.prestation && creneau.intervenant) {
			return creneau.prestation + ' (' + creneau.intervenant + ')';
		}
		return creneau.prestation || creneau.intervenant || 'Intervention';
	}
	return creneau.domicile || creneau.raw || 'Intervention';
}

// Construit le lieu (LOCATION) si une adresse est disponible
function buildEventLocation(planning, creneau) {
	if (creneau.adresse) {
		return creneau.adresse;
	}
	return planning.typeVue === 'Dom' && planning.info ? planning.info : null;
}

// Construit la description lisible (DESCRIPTION) d'un événement
function buildEventDescription(planning, creneau) {
	const parts = [];
	if (creneau.prestation) {
		parts.push('Prestation : ' + creneau.prestation);
	}
	if (creneau.intervenant) {
		parts.push('Intervenant : ' + creneau.intervenant);
	}
	if (creneau.domicile) {
		parts.push('Domicile : ' + creneau.domicile);
	}
	return parts.join('\n');
}

// Convertit une Date UTC (représentant l'heure locale) en propriété DTSTART/DTEND avec TZID
function createDateTimeProperty(name, dateUtc) {
	const prop = new ICAL.Property(name);
	prop.setParameter('tzid', DEFAULT_TZID);
	prop.setValue(new ICAL.Time({
		year: dateUtc.getUTCFullYear(),
		month: dateUtc.getUTCMonth() + 1,
		day: dateUtc.getUTCDate(),
		hour: dateUtc.getUTCHours(),
		minute: dateUtc.getUTCMinutes(),
		second: dateUtc.getUTCSeconds(),
		isDate: false
	}));
	return prop;
}

// Vérifie que la semaine demandée fait bien partie des semaines couvertes par le planning
function resolveTargetWeeks(planning, week) {
	if (week === undefined || week === null) {
		return planning.getWeeks();
	}

	const targetWeek = Number(week);
	if (!Number.isInteger(targetWeek) || !planning.coversWeek(targetWeek)) {
		const period = planning.semaineDebut === planning.semaineFin
			? 'semaine ' + planning.semaineDebut
			: 'semaines ' + planning.semaineDebut + ' à ' + planning.semaineFin;
		throw new Error(
			'La semaine ' + week + ' ne fait pas partie des semaines couvertes par ce planning (' + period + ').'
		);
	}
	return [targetWeek];
}

// Génère le contenu iCalendar (.ics) d'un Planning via ical.js (SPEC4, RFC 5545 / RFC 6868)
// options : { year, week, dtstamp }
function buildIcsContent(planning, options) {
	if (!planning) {
		throw new Error('Le planning à exporter est obligatoire.');
	}

	const opts = options || {};
	const year = opts.year !== undefined && opts.year !== null
		? Number(opts.year)
		: new Date().getFullYear();

	const weeks = resolveTargetWeeks(planning, opts.week);
	const interventions = planning.getInterventions();
	if (interventions.length === 0) {
		throw new Error('Aucune intervention à exporter dans ce planning.');
	}

	const vcal = new ICAL.Component('vcalendar');
	vcal.updatePropertyWithValue('version', '2.0');
	vcal.updatePropertyWithValue('prodid', PRODID);
	vcal.updatePropertyWithValue('calscale', 'GREGORIAN');
	vcal.updatePropertyWithValue(
		'x-wr-calname',
		'Planning ' + (planning.typeVue === 'Dom' ? 'domicile ' : 'intervenant ') + planning.nom
	);
	vcal.updatePropertyWithValue('x-adom-vue', planning.typeVue);
	vcal.updatePropertyWithValue('x-adom-nom', planning.nom);
	if (planning.info) {
		vcal.updatePropertyWithValue('x-adom-info', planning.info);
	}

	const dtstampTime = ICAL.Time.fromJSDate(opts.dtstamp || new Date(), true);
	let eventCount = 0;

	for (let w = 0; w < weeks.length; w++) {
		const weekNumber = weeks[w];
		const mondayUtc = getMondayOfIsoWeek(year, weekNumber);

		for (let i = 0; i < interventions.length; i++) {
			const intervention = interventions[i];
			const dayStartMs = mondayUtc.getTime() + intervention.jourIndex * MS_PER_DAY;
			const startDate = new Date(dayStartMs + intervention.trancheDebut * MS_PER_SLOT);
			const endDate = new Date(dayStartMs + intervention.trancheFin * MS_PER_SLOT);

			const vevent = new ICAL.Component('vevent');
			vevent.updatePropertyWithValue('uid', buildEventUid(planning, year, weekNumber, intervention));
			vevent.updatePropertyWithValue('dtstamp', dtstampTime);
			vevent.addProperty(createDateTimeProperty('dtstart', startDate));
			vevent.addProperty(createDateTimeProperty('dtend', endDate));
			vevent.updatePropertyWithValue('summary', buildEventSummary(planning, intervention.creneau));

			const location = buildEventLocation(planning, intervention.creneau);
			if (location) {
				vevent.updatePropertyWithValue('location', location);
			}

			const description = buildEventDescription(planning, intervention.creneau);
			if (description) {
				vevent.updatePropertyWithValue('description', description);
			}

			vcal.addSubcomponent(vevent);
			eventCount++;
		}
	}

	return {
		// ical.js gère CRLF, l'échappement RFC 5545/6868 et le pliage à 75 octets UTF-8
		content: vcal.toString() + '\r\n',
		eventCount: eventCount,
		weeks: weeks,
		year: year
	};
}

// Exporte un objet Planning vers un fichier .ics sur le disque (respecte SPEC_NF4)
function exportPlanningToIcs(planning, outPath, options) {
	const opts = options || {};
	if (!outPath) {
		throw new Error('Le chemin de sortie .ics (--out) est obligatoire.');
	}

	const built = buildIcsContent(planning, opts);
	ensureCanWrite(outPath, opts.force);
	fs.writeFileSync(outPath, built.content, 'utf8');

	return {
		outPath: outPath,
		eventCount: built.eventCount,
		weeks: built.weeks,
		year: built.year
	};
}

// Charge un fichier .pla (SPEC1) puis l'exporte en fichier .ics (SPEC4)
function exportPlaFileToIcs(plaPath, outPath, options) {
	const opts = options || {};
	if (!plaPath || !fs.existsSync(plaPath)) {
		throw new Error('Fichier .pla introuvable : ' + plaPath);
	}
	if (!fs.statSync(plaPath).isFile()) {
		throw new Error('Veuillez fournir un seul fichier .pla en entrée : ' + plaPath);
	}

	const loaded = chargerFichierPla(plaPath, { tolerant: opts.tolerant });
	if (!loaded.planning) {
		const firstError = loaded.erreurs[0];
		const lineInfo = firstError.ligne ? ', ligne ' + firstError.ligne : '';
		throw new Error(
			path.basename(plaPath) +
			lineInfo +
			' : ' +
			firstError.message +
			' (option --tolerant possible si c\'est du texte en fin de ligne)'
		);
	}

	const exported = exportPlanningToIcs(loaded.planning, outPath, opts);
	return {
		outPath: exported.outPath,
		eventCount: exported.eventCount,
		weeks: exported.weeks,
		year: exported.year,
		warnings: loaded.avertissements,
		planning: loaded.planning
	};
}

module.exports = {
	PRODID: PRODID,
	buildEventUid: buildEventUid,
	buildIcsContent: buildIcsContent,
	exportPlanningToIcs: exportPlanningToIcs,
	exportPlaFileToIcs: exportPlaFileToIcs
};
