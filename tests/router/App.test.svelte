<script module lang="ts">
	import { createRawSnippet } from 'svelte';
	import { vi } from 'vitest';
	import { createRouter } from '../../src/create-router.svelte.js';
	import Router from '../../src/Router.svelte';
	import Layout from './Layout.test.svelte';
	import RouteProp from './RouteProp.test.svelte';
	import Suspending from './Suspending.test.svelte';
	import UserPage from './UserPage.test.svelte';

	export const onPreloadMock = vi.fn();
	export const onErrorMock = vi.fn();
	export const afterLoadMock = vi.fn();
	export const beforeLoadMock = vi.fn();
	export const cancelLoadMock = vi.fn(() => false);
	export const cancelledAfterLoadMock = vi.fn();
	export const paramsBeforeLoadMock = vi.fn();
	export const deferredBeforeLoadMock = vi.fn();
	export const userPageParamsMock = vi.fn();
	export const routePropMock = vi.fn();
	export const routePropReader = {
		read: () => '',
		searchParams: (): URLSearchParams | null => null,
	};
	export const layoutRouteMock = vi.fn();
	export const outsideState = $state({ count: 0 });

	export const { p, navigate, isActive, preload, resolveMeta, route } = createRouter({
		'/': createRawSnippet(() => ({ render: () => '<h1>Welcome</h1>' })),
		'/about': createRawSnippet(() => ({ render: () => '<h1>About Us</h1>' })),
		'/user/:id': UserPage,
		'/route-prop/:id': RouteProp,
		'/post/:id': {
			'/': createRawSnippet(() => ({ render: () => '<h1>Post Page</h1>' })),
			'/comments': createRawSnippet(() => ({ render: () => '<h1>Post Comments</h1>' })),
		},
		'/metadata': {
			'/': createRawSnippet(() => ({ render: () => '<h1>Metadata Page</h1>' })),
			meta: { title: 'Metadata Page' },
		},
		'/protected': {
			'/': createRawSnippet(() => ({ render: () => '<h1>Protected Page</h1>' })),
			hooks: {
				beforeLoad() {
					throw navigate('/');
				},
			},
		},
		'/slow-protected': {
			'/': createRawSnippet(() => ({ render: () => '<h1>Protected Page</h1>' })),
			hooks: {
				async beforeLoad() {
					await new Promise((resolve) => setTimeout(resolve, 100));
					throw navigate('/');
				},
			},
		},
		'/deferred': {
			'/': createRawSnippet(() => ({ render: () => '<h1>Deferred Page</h1>' })),
			hooks: { beforeLoad: deferredBeforeLoadMock },
		},
		'/suspending': Suspending,
		'/lazy': {
			'/': () => import('./Lazy.test.svelte'),
			hooks: { onPreload: onPreloadMock },
		},
		'/error-hook': {
			'/': createRawSnippet(() => ({ render: () => '<h1>Error Hook Page</h1>' })),
			hooks: {
				beforeLoad() {
					throw new Error('Hook failed');
				},
				onError: onErrorMock,
			},
		},
		'/after-load': {
			'/': createRawSnippet(() => ({ render: () => '<h1>After Load Page</h1>' })),
			hooks: { afterLoad: afterLoadMock },
		},
		'/initial-load': {
			'/': createRawSnippet(() => ({ render: () => '<h1>Initial Load Page</h1>' })),
			hooks: { beforeLoad: beforeLoadMock },
		},
		'/cancelled': {
			'/': createRawSnippet(() => ({ render: () => '<h1>Cancelled Page</h1>' })),
			hooks: { beforeLoad: cancelLoadMock, afterLoad: cancelledAfterLoadMock },
		},
		'/hooked': {
			'/:id': createRawSnippet(() => ({ render: () => '<h1>Hooked Page</h1>' })),
			hooks: { beforeLoad: paramsBeforeLoadMock },
		},
		'*': createRawSnippet(() => ({ render: () => '<h1>404</h1>' })),
		layout: Layout,
	});
</script>

<script lang="ts">
	let { base }: { base?: string } = $props();
</script>

<Router {base} />
