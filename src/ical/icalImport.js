const fs = require('fs');
const path = require('path');
const ICAL = require('ical.js');
const {
	Planning,
	JOURS,
	trancheToHoraire,
	createCreneau,
	sameCreneau
} = require('../model/Planning');
const { lireCellule, verifierChemin } = require('../pla/plaParser');
const { enregistrerPla } = require('../pla/plaWriter');
const { detecterConflits } = require('../services/conflits');
const { MS_PER_DAY, pad2, getMondayOfIsoWeek } = require('./isoWeek');

// Formate un décalage en millisecondes depuis 00h00 en horaire lisible (ex : "08h10")
function formatExactTime(offsetMs) {
	const totalMinutes = Math.floor(offsetMs / 60000);
	const hours = Math.floor(totalMinutes / 60);
	const minutes = totalMinutes % 60;
	return pad2(hours) + 'h' + pad2(minutes);
}

// Convertit un ICAL.Time en timestamp UTC déterministe (indépendant du fuseau de la machine)
function icalTimeToUtcMs(icalTime) {
	return Date.UTC(
		icalTime.year,
		icalTime.month - 1,
		icalTime.day,
		icalTime.isDate ? 0 : icalTime.hour,
		icalTime.isDate ? 0 : icalTime.minute,
		icalTime.isDate ? 0 : icalTime.second
	);
}

// Parse un texte .ics via ical.js et vérifie la structure minimale attendue (SPEC5 1.a)
function parseIcsEvents(icsText) {
	if (typeof icsText !== 'string' || icsText.trim() === '') {
		throw new Error('Fichier .ics vide ou invalide.');
	}

	const cleanedText = icsText.replace(/^\uFEFF/, '');
	let jcalData;
	try {
		jcalData = ICAL.parse(cleanedText);
	} catch (err) {
		throw new Error('Fichier .ics corrompu (structure VCALENDAR/VEVENT invalide) : ' + err.message);
	}

	const vcal = new ICAL.Component(jcalData);
	if (vcal.name !== 'vcalendar') {
		throw new Error('Fichier .ics corrompu : bloc BEGIN:VCALENDAR manquant.');
	}

	const version = vcal.getFirstPropertyValue('version');
	if (!version || String(version).trim() !== '2.0') {
		throw new Error('Fichier .ics invalide : propriété VERSION:2.0 manquante ou non supportée.');
	}

	const vevents = vcal.getAllSubcomponents('vevent');
	const events = [];

	for (let i = 0; i < vevents.length; i++) {
		const vevent = vevents[i];
		const dtstart = vevent.getFirstPropertyValue('dtstart');
		const dtend = vevent.getFirstPropertyValue('dtend');

		if (!dtstart || !dtend) {
			throw new Error('Fichier .ics corrompu : propriété DTSTART ou DTEND manquante dans un VEVENT.');
		}

		const startMs = icalTimeToUtcMs(dtstart);
		const endMs = icalTimeToUtcMs(dtend);
		if (endMs <= startMs) {
			throw new Error('Fichier .ics corrompu : DTEND est antérieur ou égal à DTSTART.');
		}

		const summary = vevent.getFirstPropertyValue('summary');
		const location = vevent.getFirstPropertyValue('location');
		const description = vevent.getFirstPropertyValue('description');

		events.push({
			uid: vevent.getFirstPropertyValue('uid') || null,
			startMs: startMs,
			endMs: endMs,
			summary: summary ? String(summary).trim() : '',
			location: location ? String(location).trim() : '',
			description: description ? String(description).trim() : ''
		});
	}

	return {
		vcal: vcal,
		events: events
	};
}

// Détermine la vue (Dom ou Int), le nom et l'info (adresse ou profession) du Planning
function resolvePlanningMeta(vcal, options) {
	const hasExplicitIntervenant = Boolean(options.intervenant || options.profession);
	const rawVue = String(vcal.getFirstPropertyValue('x-adom-vue') || '').trim();
	const typeVue = (!hasExplicitIntervenant && rawVue === 'Dom') ? 'Dom' : 'Int';

	const xNom = String(vcal.getFirstPropertyValue('x-adom-nom') || '').trim();
	const xInfo = String(vcal.getFirstPropertyValue('x-adom-info') || '').trim();
	const xCalName = String(vcal.getFirstPropertyValue('x-wr-calname') || '').trim();

	if (typeVue === 'Dom') {
		return {
			typeVue: 'Dom',
			nom: xNom || 'Domicile',
			info: xInfo
		};
	}

	const fallbackName = options.sourceFile
		? path.basename(options.sourceFile, path.extname(options.sourceFile))
		: 'Intervenant';

	return {
		typeVue: 'Int',
		nom: (options.intervenant ? options.intervenant.trim() : '') || xNom || xCalName || fallbackName,
		info: (options.profession ? options.profession.trim() : '') || xInfo || 'Professionnel libéral'
	};
}

// Convertit un événement iCalendar en créneau Planning
function buildCreneauFromEvent(event, planning) {
	const summary = event.summary || 'Intervention';

	if (planning.typeVue === 'Dom') {
		const parsed = lireCellule(summary, 'Dom', planning.nom, planning.info);
		if (parsed) {
			return parsed;
		}
		return createCreneau(summary, planning.nom, planning.info, null, summary);
	}

	const domicile = summary;
	const adresse = event.location || null;
	const raw = adresse ? domicile + ' (' + adresse + ')' : domicile;
	return createCreneau(raw, domicile, adresse, planning.nom, planning.info);
}

// Importe le contenu texte d'un fichier .ics dans un Planning sur une semaine donnée (SPEC5)
// options : { year, week, intervenant, profession, sourceFile }
function importIcsContent(icsText, options) {
	const opts = options || {};
	if (opts.year === undefined || opts.year === null) {
		throw new Error('L\'année (--annee) est obligatoire pour importer un fichier .ics.');
	}
	if (opts.week === undefined || opts.week === null) {
		throw new Error('Le numéro de semaine (--semaine) est obligatoire pour importer un fichier .ics.');
	}

	const year = Number(opts.year);
	const week = Number(opts.week);
	const weekStartMs = getMondayOfIsoWeek(year, week).getTime();
	const weekEndMs = weekStartMs + 7 * MS_PER_DAY;

	const parsed = parseIcsEvents(icsText);
	const meta = resolvePlanningMeta(parsed.vcal, opts);
	const planning = new Planning(
		meta.typeVue,
		meta.nom,
		meta.info,
		week,
		week,
		opts.sourceFile || null
	);

	const warnings = [];
	let importedEventCount = 0;

	for (let i = 0; i < parsed.events.length; i++) {
		const event = parsed.events[i];

		// Ne retient que les événements qui chevauchent la semaine demandée
		if (event.endMs <= weekStartMs || event.startMs >= weekEndMs) {
			continue;
		}

		importedEventCount++;
		const clampedStartMs = Math.max(event.startMs, weekStartMs);
		const clampedEndMs = Math.min(event.endMs, weekEndMs);
		const creneau = buildCreneauFromEvent(event, planning);

		for (let dayIndex = 0; dayIndex < JOURS.length; dayIndex++) {
			const dayStartMs = weekStartMs + dayIndex * MS_PER_DAY;
			const dayEndMs = dayStartMs + MS_PER_DAY;

			const segStartMs = Math.max(clampedStartMs, dayStartMs);
			const segEndMs = Math.min(clampedEndMs, dayEndMs);
			if (segEndMs <= segStartMs) {
				continue;
			}

			const startOffsetMs = segStartMs - dayStartMs;
			const endOffsetMs = segEndMs - dayStartMs;
			const startMinutes = startOffsetMs / 60000;
			const endMinutes = endOffsetMs / 60000;

			const startSlot = Math.floor(startMinutes / 30);
			const endSlot = Math.ceil(endMinutes / 30);

			if (startMinutes % 30 !== 0 || endMinutes % 30 !== 0) {
				warnings.push(
					'Événement "' + (event.summary || 'sans titre') + '" (' +
					JOURS[dayIndex] + ' ' + formatExactTime(startOffsetMs) + '-' + formatExactTime(endOffsetMs) +
					') ne tombe pas sur une demi-heure : tranches englobantes retenues (' +
					trancheToHoraire(startSlot) + '-' + trancheToHoraire(endSlot) + ').'
				);
			}

			for (let slot = startSlot; slot < endSlot; slot++) {
				const existing = planning.getSlot(dayIndex, slot);
				if (existing !== null && !sameCreneau(existing, creneau)) {
					warnings.push(
						'Chevauchement interne dans le fichier .ics le ' + JOURS[dayIndex] +
						' à ' + trancheToHoraire(slot) + ' : "' + existing.raw +
						'" remplacé par "' + creneau.raw + '".'
					);
				}
				planning.setSlot(dayIndex, slot, creneau);
			}
		}
	}

	return {
		planning: planning,
		eventCount: importedEventCount,
		slotCount: planning.countOccupiedSlots(),
		warnings: warnings
	};
}

// Charge les plannings Adom d'un dossier pour --conflits en récupérant les avertissements --tolerant
function loadAdomPlanningsForConflicts(conflitsPath, tolerant) {
	const report = verifierChemin(conflitsPath, { tolerant: tolerant });
	if (report.rejets.length > 0) {
		const rejected = report.rejets[0];
		const firstError = rejected.erreurs[0];
		const lineInfo = firstError.ligne ? ', ligne ' + firstError.ligne : '';
		throw new Error(
			path.basename(rejected.fichier) + lineInfo + ' : ' + firstError.message +
			' (option --tolerant possible si c\'est du texte en fin de ligne)'
		);
	}
	return report;
}

// Lit un fichier .ics sur le disque, l'importe et lance optionnellement --conflits et/ou --out
function importIcsFile(icsPath, options) {
	const opts = options || {};
	if (!icsPath || !fs.existsSync(icsPath)) {
		throw new Error('Fichier .ics introuvable : ' + icsPath);
	}

	let icsText;
	try {
		icsText = fs.readFileSync(icsPath, 'utf8');
	} catch (err) {
		throw new Error('Fichier .ics illisible : ' + icsPath);
	}

	const imported = importIcsContent(icsText, {
		year: opts.year,
		week: opts.week,
		intervenant: opts.intervenant,
		profession: opts.profession,
		sourceFile: icsPath
	});

	const allWarnings = imported.warnings.slice();
	let conflitsResult = null;
	let savedPath = null;

	if (opts.conflitsPath) {
		const report = loadAdomPlanningsForConflicts(opts.conflitsPath, opts.tolerant);
		for (let i = 0; i < report.avertissements.length; i++) {
			const warn = report.avertissements[i];
			allWarnings.push(path.basename(warn.fichier) + ', ligne ' + warn.ligne + ' : ' + warn.message);
		}
		conflitsResult = detecterConflits(report.plannings.concat([imported.planning]), {
			semaine: Number(opts.week)
		});
	}

	if (opts.outPath) {
		savedPath = enregistrerPla(imported.planning, opts.outPath, opts.force);
	}

	return {
		planning: imported.planning,
		eventCount: imported.eventCount,
		slotCount: imported.slotCount,
		warnings: allWarnings,
		conflitsResult: conflitsResult,
		savedPath: savedPath
	};
}

module.exports = {
	parseIcsEvents: parseIcsEvents,
	importIcsContent: importIcsContent,
	importIcsFile: importIcsFile
};
