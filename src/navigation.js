export class Navigation extends Error {
	constructor(
		/** @type {string} target */
		target,
		/** @type {false | { reason: 'beforeLoad' | 'blocker' }} */
		stopped = false,
	) {
		super(`Navigating to: ${target}`);
		this.name = 'Redirect';
		this.stopped = stopped;
	}
}
