const { fabriquerPlanning } = require('./helpers/fabriquerPlanning');

describe('SPEC3 - Conflits', function () {
	it('fabriquerPlanning place un créneau dans la grille', function () {
		const planning = fabriquerPlanning('Dom', 'M. Alberti', 20, [
			[0, 13, 'M. Alberti', 'C. Gross', 'Infirmière']
		]);

		const creneau = planning.getSlot(0, 13);
		expect(creneau).not.toBeNull();
		expect(creneau.domicile).toBe('M. Alberti');
		expect(creneau.intervenant).toBe('C. Gross');
		expect(creneau.prestation).toBe('Infirmière');
		expect(planning.countOccupiedSlots()).toBe(1);
	});
});
