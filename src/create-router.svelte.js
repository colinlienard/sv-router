import { BROWSER, DEV } from 'esm-env';
import { flushSync, tick } from 'svelte';
import { isActive } from './helpers/is-active.js';
import { matchRoute } from './helpers/match-route.js';
import { preload, preloadOnHover } from './helpers/preload.js';
import {
	constructPath,
	constructUrl,
	getSharedLength,
	join,
	parseSearch,
	resolveRouteComponents,
	serializeSearch,
	stripBase,
	updatedLocation,
} from './helpers/utils.js';
import { validateRoutes } from './helpers/validate-routes.js';
import { Navigation } from './navigation.js';
import { syncSearchParams } from './search-params.svelte.js';

/** @type {import('./index.d.ts').Routes} */
let routes;

/** @type {{ name?: string }} */
export const base = {
	name: undefined,
};

/** @type {{ value: import('svelte').Component[] }} */
export let componentTree = $state({ value: [] });

export let location = $state({ pathname: '/', search: '', state: null, hash: '' });

if (BROWSER) {
	queueMicrotask(() => {
		const updated = updatedLocation();
		location.pathname = updated.pathname;
		location.search = updated.search;
		location.state = updated.state;
		location.hash = updated.hash;
	});
}

/** @type {{ value: Record<string, string> }} */
let params = $state({ value: {} });

let meta = $state({ value: {} });

/** @type {{ value: import('./index.d.ts').RouteSnapshot }} */
export let routeSnapshot = $state({
	value: { params: {}, pathname: '/', search: {}, state: null, hash: '', meta: {} },
});

/**
 * @type {Map<
 * 	number,
 * 	| (() => boolean | Promise<boolean>)
 * 	| { beforeUnload?(): boolean; onNavigate(): boolean | Promise<boolean> }
 * >}
 */
const navigationBlockers = new Map();

let historyIndex = 0;
let isSkipNextPopstate = false;

/** @type {AbortController | null} */
let currentNavigationController = null;
let pendingController = /** @type {AbortController | null} */ (null);

/** @type {Promise<import('./index.d.ts').NavigationResult>} */
let currentNavigationPromise = Promise.resolve({ navigated: true });

/** @param {string} basename */
function setBase(basename) {
	const url = new URL(globalThis.location.toString());
	if (basename === '#') {
		base.name = '#';
		if (!globalThis.location.href.includes('#')) {
			url.hash = '/';
			history.replaceState(
				{ _routerIndex: historyIndex, _userState: history.state ?? null },
				'',
				url.href,
			);
		}
	} else {
		base.name = (basename.startsWith('/') ? '' : '/') + basename;
		if (!url.pathname.startsWith(base.name)) {
			url.pathname = join(base.name, url.pathname);
			history.replaceState(
				{ _routerIndex: historyIndex, _userState: history.state ?? null },
				'',
				url.href,
			);
		}
	}
	Object.assign(location, updatedLocation());
}

/** @param {string | undefined} basename */
export function init(basename) {
	if (basename) {
		if (base.name === undefined) {
			setBase(basename);
		} else if (DEV && base.name !== basename && `/${basename}` !== base.name) {
			console.warn(
				'sv-router: the `base` prop on `<Router>` is ignored because a base was already set in `createRouter`.',
			);
		}
	}
	if (history.state?._routerIndex === undefined) {
		history.replaceState(
			{ _routerIndex: historyIndex, _userState: history.state ?? null },
			'',
			globalThis.location.href,
		);
	} else {
		historyIndex = history.state._routerIndex;
	}
	Object.assign(location, updatedLocation());
}

/**
 * @template {import('./index.d.ts').Routes} T
 * @param {T} r
 * @param {import('./index.d.ts').CreateRouterOptions} [options]
 * @returns {import('./index.d.ts').RouterApi<T>}
 */
export function createRouter(r, options = {}) {
	routes = r;

	if (BROWSER && options.base) {
		setBase(options.base);
	}

	if (DEV && BROWSER) {
		validateRoutes(routes);
	}

	preloadOnHover(routes);

	return {
		p: constructUrl,
		navigate,
		isActive,
		async preload(pathname) {
			await preload(routes, pathname);
		},
		resolveMeta(pathname) {
			return matchRoute(pathname, routes).meta;
		},
		route: {
			get params() {
				return params.value;
			},
			getParams(pathname) {
				if (!isActive.startsWith(pathname)) {
					throw new Error(`\`${pathname}\` does not match the current route`);
				}
				return params.value;
			},
			get pathname() {
				return /** @type {import('./index.d.ts').Path<T>} */ (stripBase(location.pathname));
			},
			get search() {
				return parseSearch(location.search);
			},
			get state() {
				return location.state;
			},
			get hash() {
				return location.hash;
			},
			get meta() {
				return meta.value;
			},
		},
	};
}

/**
 * @param {string | number} path
 * @param {import('./index.d.ts').NavigateOptions & {
 * 	params?: Record<string, string>;
 * 	search?: import('./index.d.ts').Search;
 * }} options
 */
async function navigate(path, options = {}) {
	if (typeof path === 'number') {
		history.go(path);
		return new Navigation(`History entry: ${path}`);
	}

	path = constructPath(path, options.params);
	if (base.name === '#') {
		path = path.replace('/#', '');
	} else if (options.hash && !options.hash.startsWith('#')) {
		options.hash = '#' + options.hash;
	}
	const result = await onNavigate(path, options);
	return new Navigation(
		`${path}${serializeSearch(options?.search ?? '')}${options?.hash ?? ''}`,
		result,
	);
}

/** @param {BeforeUnloadEvent} event */
export function onBeforeUnload(event) {
	for (const blocker of navigationBlockers.values()) {
		if (typeof blocker !== 'object' || !blocker.beforeUnload) continue;
		if (!blocker.beforeUnload()) {
			event.preventDefault();
		}
	}
}

/**
 * @param {string} [path]
 * @param {import('./index.d.ts').NavigateOptions} options
 */
export function onNavigate(path, options = {}) {
	const promise = runNavigation(path, options);
	currentNavigationPromise = promise;
	return promise;
}

/**
 * @param {string} [path]
 * @param {import('./index.d.ts').NavigateOptions} options
 * @returns {Promise<import('./index.d.ts').NavigationResult>}
 */
async function runNavigation(path, options = {}) {
	if (!routes) {
		throw new Error('Router not initialized: `createRouter` was not called.');
	}

	if (!path && isSkipNextPopstate) {
		isSkipNextPopstate = false;
		return { navigated: false, reason: 'superseded' };
	}

	const popstateDelta = path ? 0 : historyIndex - (history.state?._routerIndex ?? 0);
	function revertPopstate() {
		if (path || popstateDelta === 0) return;
		isSkipNextPopstate = true;
		history.go(popstateDelta);
	}

	if (navigationBlockers.size > 0) {
		for (const blocker of navigationBlockers.values()) {
			const shouldNavigate = typeof blocker === 'object' ? blocker.onNavigate : blocker;
			if (!(await shouldNavigate())) {
				revertPopstate();
				return { navigated: false, reason: 'blocker' };
			}
		}
	}

	if (pendingController && pendingController !== currentNavigationController) {
		return { navigated: false, reason: 'superseded' };
	}

	currentNavigationController?.abort();
	currentNavigationController = new AbortController();
	const { signal } = currentNavigationController;

	const matchPath = getMatchPath(path);
	const { match, layouts, hooks, meta: newMeta, params: newParams } = matchRoute(matchPath, routes);

	const navContext = path ? options : { ...options, ...updatedLocation() };
	const search = parseSearch(navContext.search);
	const hooksContext = {
		...navContext,
		pathname: matchPath,
		meta: newMeta,
		params: newParams,
		search,
	};

	let errorHooks = [];
	for (const hook of hooks) {
		if (signal.aborted) return currentNavigationPromise;
		try {
			const { beforeLoad } = hook;
			errorHooks.push(hook);
			pendingController = currentNavigationController;
			if ((await beforeLoad?.(hooksContext)) === false) {
				if (signal.aborted) return currentNavigationPromise;
				revertPopstate();
				return { navigated: false, reason: 'beforeLoad' };
			}
		} catch (error) {
			if (signal.aborted) return currentNavigationPromise;
			for (const { onError } of errorHooks) {
				void onError?.(error, hooksContext);
			}
			return { navigated: false, reason: 'error' };
		} finally {
			pendingController = null;
		}
	}

	if (!path) {
		historyIndex = history.state?._routerIndex ?? historyIndex;
	}

	let routeComponents;
	try {
		routeComponents = await resolveRouteComponents(match ? [...layouts, match] : layouts);
	} catch (error) {
		for (const { onError } of hooks) {
			void onError?.(error, hooksContext);
		}
		throw error;
	}
	if (signal.aborted) return currentNavigationPromise;

	if (path) {
		const search = serializeSearch(options.search);
		const url = new URL(globalThis.location.toString());
		url.search = search || '';
		url.hash = options.hash || '';
		if (base.name === '#') {
			url.hash = path;
		} else if (base.name && !path.startsWith(base.name)) {
			url.pathname = join(base.name, path);
		} else {
			url.pathname = path;
		}
		const historyMethod = options.replace ? 'replaceState' : 'pushState';
		if (historyMethod === 'pushState') historyIndex++;
		history[historyMethod](
			{ _routerIndex: historyIndex, _userState: options.state ?? null },
			'',
			url.href,
		);
		syncSearchParams(search);
	} else {
		syncSearchParams(globalThis.location.search);
	}

	const updateRoute = () => {
		if (signal.aborted) return;
		// Remove departing components before publishing the next route's params. For view
		// transitions, this runs after the browser has captured the outgoing DOM.
		const sharedLength = getSharedLength(componentTree.value, routeComponents);
		if (sharedLength < componentTree.value.length) {
			flushSync(() => {
				componentTree.value = componentTree.value.slice(0, sharedLength);
			});
		}
		componentTree.value = routeComponents;
		params.value = newParams;
		meta.value = newMeta;
		Object.assign(location, updatedLocation());
		routeSnapshot.value = {
			params: newParams,
			pathname: stripBase(location.pathname),
			search: parseSearch(location.search),
			state: location.state,
			hash: location.hash,
			meta: newMeta,
		};
		return tick();
	};

	if (options.viewTransition && document.startViewTransition !== undefined) {
		document.startViewTransition(updateRoute);
	} else {
		updateRoute();
	}

	if (options.scrollToTop !== false) {
		window.scrollTo({ top: 0, left: 0, behavior: options.scrollToTop });
	}

	for (const { afterLoad } of hooks) {
		void afterLoad?.(hooksContext);
	}

	return { navigated: true };
}

/** @param {string} [path] */
function getMatchPath(path) {
	let matchPath;

	if (path) {
		matchPath = path;
	} else if (base.name === '#') {
		matchPath = globalThis.location.hash.slice(1);
	} else {
		matchPath = globalThis.location.pathname;
	}

	if (base.name && matchPath.startsWith(base.name)) {
		matchPath = matchPath.slice(base.name.length) || '/';
	}

	return stripBase(matchPath);
}

/** @param {Event} event */
export function onGlobalClick(event) {
	const mouseEvent = /** @type {MouseEvent} */ (event);
	if (
		mouseEvent.button !== 0 ||
		mouseEvent.metaKey ||
		mouseEvent.ctrlKey ||
		mouseEvent.shiftKey ||
		mouseEvent.altKey ||
		mouseEvent.defaultPrevented
	)
		return;

	const anchor = /** @type {HTMLElement} */ (event.target).closest('a');
	if (
		!anchor ||
		anchor.hasAttribute('target') ||
		anchor.hasAttribute('download') ||
		!anchor.hasAttribute('href') ||
		anchor.getAttribute('href')?.startsWith('#')
	)
		return;

	const url = new URL(anchor.href);
	const currentOrigin = globalThis.location.origin;
	if (url.origin !== currentOrigin) return;

	const path = base.name === '#' ? url.hash : url.pathname;
	const hash = base.name === '#' ? undefined : url.hash;

	if (base.name && base.name !== '#' && !path.startsWith(base.name)) return;

	event.preventDefault();
	const { replace, state, scrollToTop, viewTransition } = anchor.dataset;

	let parsedState;
	if (state) {
		try {
			parsedState = JSON.parse(state);
		} catch {
			parsedState = state;
		}
	}

	onNavigate(path, {
		replace: replace === '' || replace === 'true',
		search: url.search,
		state: parsedState,
		hash,
		scrollToTop: scrollToTop === 'false' ? false : /** @type ScrollBehavior */ (scrollToTop),
		viewTransition: viewTransition === '' || viewTransition === 'true',
	});
}

let navigationBlockId = 0;
/**
 * @param {(() => boolean | Promise<boolean>)
 * 	| { beforeUnload?(): boolean; onNavigate(): boolean | Promise<boolean> }} callback
 * @returns {() => void}
 */
export function blockNavigation(callback) {
	const id = navigationBlockId++;
	navigationBlockers.set(id, callback);
	return () => {
		navigationBlockers.delete(id);
	};
}
