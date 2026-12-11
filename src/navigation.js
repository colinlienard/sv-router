export class Navigation extends Error {
	constructor(
		/** @type {string} target */
		target,
		/** @type {{ wasBlockedBy?: 'beforeLoad' | 'blocker' }} */
		{ wasBlockedBy } = {},
	) {
		super(`Navigating to: ${target}`);
		this.name = 'Redirect';
		this.wasBlockedBy = wasBlockedBy;
	}
}
