export class Navigation extends Error {
	/**
	 * @param {string} target
	 * @param {import('./index.d.ts').NavigationResult} [result]
	 */
	constructor(target, result) {
		super(`Navigating to: ${target}`);
		this.name = 'Redirect';
		this.navigated = result?.navigated ?? true;
		if (result?.navigated === false) {
			this.reason = result.reason;
		}
	}
}
