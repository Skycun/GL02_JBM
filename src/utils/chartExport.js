const fs = require('fs');
const path = require('path');
const vg = require('vega');
const vegalite = require('vega-lite');
const { Resvg } = require('@resvg/resvg-js');
const { ensureCanWrite } = require('./fileUtils');

// Exporte un graphique Vega-Lite vers un fichier .svg ou .png
function renderVegaLiteToFile(vlSpec, outPath, force) {
	const ext = path.extname(outPath).toLowerCase();
	if (ext !== '.svg' && ext !== '.png') {
		return Promise.reject(
			new Error('Extension non supportée (' + ext + '). Utilisez .svg ou .png.')
		);
	}

	ensureCanWrite(outPath, force);

	const vgSpec = vegalite.compile(vlSpec).spec;
	const runtime = vg.parse(vgSpec);
	const view = new vg.View(runtime).renderer('svg').background('#FFFFFF').run();

	return view.toSVG().then(function (svg) {
		if (ext === '.svg') {
			fs.writeFileSync(outPath, svg, 'utf8');
		} else {
			const resvg = new Resvg(svg, { background: '#FFFFFF' });
			const pngData = resvg.render();
			fs.writeFileSync(outPath, pngData.asPng());
		}
		view.finalize();
		return outPath;
	});
}

module.exports = {
	renderVegaLiteToFile: renderVegaLiteToFile
};
