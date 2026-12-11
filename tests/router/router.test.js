import { render, screen, waitFor } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { beforeEach, vi } from 'vitest';
import { base, blockNavigation, onBeforeUnload } from '../../src/create-router.svelte.js';
import { searchParams } from '../../src/search-params.svelte.js';
import App, {
	afterLoadMock,
	beforeLoadMock,
	cancelledAfterLoadMock,
	cancelLoadMock,
	deferredBeforeLoadMock,
	isActive,
	layoutRouteMock,
	navigate,
	onErrorMock,
	onPreloadMock,
	outsideState,
	paramsBeforeLoadMock,
	resolveMeta,
	route,
	routePropMock,
	routePropReader,
	userPageParamsMock,
} from './App.test.svelte';

window.scrollTo = vi.fn();

describe('router', () => {
	beforeEach(() => {
		location.pathname = '/';
		location.search = '';
		location.hash = '';
		history.replaceState(null, '', location.href);
		base.name = undefined;
	});

	it('should render the index route on page load', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
	});

	it('should render another route on page load', async () => {
		location.pathname = '/about';
		render(App);
		await waitFor(() => {
			expect(screen.getByText('About Us')).toBeInTheDocument();
		});
	});

	it('should navigate to another route', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		await userEvent.click(screen.getByText('About'));
		expect(location.pathname).toBe('/about');
		await waitFor(() => {
			expect(screen.getByText('About Us')).toBeInTheDocument();
		});
	});

	it('should not intercept a click with a modifier key held', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const link = screen.getByText('About');
		for (const modifier of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey']) {
			const event = new MouseEvent('click', { bubbles: true, cancelable: true, [modifier]: true });
			link.dispatchEvent(event);
			expect(event.defaultPrevented).toBe(false);
		}
		expect(screen.getByText('Welcome')).toBeInTheDocument();
	});

	it('should not intercept a non-primary mouse button click', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const link = screen.getByText('About');
		const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 1 });
		link.dispatchEvent(event);
		expect(event.defaultPrevented).toBe(false);
		expect(screen.getByText('Welcome')).toBeInTheDocument();
	});

	it('should not intercept a click whose default was already prevented', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const link = screen.getByText('About');
		link.addEventListener('click', (event) => event.preventDefault());
		await userEvent.click(link);
		expect(screen.getByText('Welcome')).toBeInTheDocument();
	});

	it('should navigate to another route programmatically', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		navigate('/about');
		await waitFor(() => {
			expect(location.pathname).toBe('/about');
			expect(screen.getByText('About Us')).toBeInTheDocument();
		});
	});

	it('should navigate to the catch-all page', async () => {
		location.pathname = '/not-found';
		render(App);
		await waitFor(() => {
			expect(screen.getByText('404')).toBeInTheDocument();
		});
	});

	it('should not navigate if anchor has a target attribute', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const externalLink = screen.getByText('External');
		externalLink.addEventListener('click', (e) => e.preventDefault());
		await userEvent.click(externalLink);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
	});

	it('should match with a dynamic route', async () => {
		location.pathname = '/user/123';
		render(App);
		await waitFor(() => {
			expect(screen.getByText('User page 123')).toBeInTheDocument();
		});
		expect(route.params).toEqual({ id: '123' });

		await userEvent.click(screen.getByText('User 456'));
		expect(location.pathname).toBe('/user/456');
		await waitFor(() => {
			expect(screen.getByText('User page 456')).toBeInTheDocument();
		});
		expect(route.params).toEqual({ id: '456' });
	});

	it('should not rerun the previous route with the params of a suspending route', async () => {
		location.pathname = '/user/123';
		render(App);
		await waitFor(() => {
			expect(screen.getByText('User page 123')).toBeInTheDocument();
		});
		userPageParamsMock.mockClear();

		const navigation = navigate('/suspending');
		await new Promise((resolve) => setTimeout(resolve, 10));
		outsideState.count++;
		await navigation;
		await waitFor(() => {
			expect(screen.getByText('Suspending Page')).toBeInTheDocument();
		});
		expect(userPageParamsMock).not.toHaveBeenCalled();
	});

	it('should preserve the outgoing DOM and params until the view transition update', async () => {
		location.pathname = '/user/123';
		render(App);
		await waitFor(() => {
			expect(screen.getByText('User page 123')).toBeInTheDocument();
		});
		userPageParamsMock.mockClear();

		/** @type {(() => void | Promise<void>) | undefined} */
		let updateRoute;
		const previousStartViewTransition = Object.getOwnPropertyDescriptor(
			document,
			'startViewTransition',
		);
		Object.defineProperty(document, 'startViewTransition', {
			configurable: true,
			value: vi.fn((update) => {
				updateRoute = update;
				return {};
			}),
		});

		await navigate('/suspending', { viewTransition: true });
		expect(document.startViewTransition).toHaveBeenCalledOnce();
		expect(screen.getByText('User page 123')).toBeInTheDocument();
		expect(route.params).toEqual({ id: '123' });
		expect(userPageParamsMock).not.toHaveBeenCalled();

		await updateRoute?.();
		outsideState.count++;
		await waitFor(() => {
			expect(screen.getByText('Suspending Page')).toBeInTheDocument();
		});
		expect(userPageParamsMock).not.toHaveBeenCalled();
		expect(route.params).toEqual({});

		if (previousStartViewTransition) {
			Object.defineProperty(document, 'startViewTransition', previousStartViewTransition);
		}
	});

	it('should show active page', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Home')).toHaveClass('is-active');
			expect(isActive('/')).toBe(true);
			expect(isActive('/about')).toBe(false);
		});
		await userEvent.click(screen.getByText('About'));
		await waitFor(() => {
			expect(screen.getByText('About')).toHaveClass('is-active');
			expect(isActive('/')).toBe(false);
			expect(isActive('/about')).toBe(true);
		});
	});

	it('should redirect to the correct basename', async () => {
		render(App, { base: 'my-app' });
		expect(location.pathname).toBe('/my-app');
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
	});

	it('should navigate with the correct basename', async () => {
		render(App, { base: 'my-app' });
		await userEvent.click(screen.getByText('About'));
		expect(location.pathname).toBe('/my-app/about');
		await waitFor(() => {
			expect(screen.getByText('About Us')).toBeInTheDocument();
		});
	});

	it('should not intercept links outside the base path', async () => {
		render(App, { base: 'my-app' });
		await waitFor(() => expect(screen.getByText('Welcome')).toBeInTheDocument());
		const outsideLink = screen.getByText('Outside Base');
		expect(outsideLink.closest('a')).toHaveAttribute('href', '/outside-base');
		await userEvent.click(outsideLink);
		expect(location.pathname).toBe('/outside-base');
	});

	it('should scroll to top after navigation', async () => {
		render(App);
		/** @type {ReturnType<typeof vi.fn>} */ (window.scrollTo).mockClear();
		await userEvent.click(screen.getByText('About'));
		expect(window.scrollTo).toHaveBeenCalledWith({
			top: 0,
			left: 0,
			behavior: undefined,
		});
	});

	it('should navigate in beforeLoad', async () => {
		render(App);
		await waitFor(async () => {
			await userEvent.click(screen.getByText('Protected'));
		});
		expect(location.pathname).toBe('/');
	});

	it('should cancel the navigation when beforeLoad returns false', async () => {
		cancelLoadMock.mockClear();
		cancelledAfterLoadMock.mockClear();
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		await userEvent.click(screen.getByText('Cancelled'));
		expect(cancelLoadMock).toHaveBeenCalled();
		expect(location.pathname).toBe('/');
		expect(screen.getByText('Welcome')).toBeInTheDocument();
		expect(cancelledAfterLoadMock).not.toHaveBeenCalled();
	});

	it('should cancel a programmatic navigation when beforeLoad returns false', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		await navigate('/cancelled');
		expect(location.pathname).toBe('/');
		expect(screen.getByText('Welcome')).toBeInTheDocument();
	});

	it('should resolve navigate as navigated when the navigation completes', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const navigation = await navigate('/about');
		expect(navigation.navigated).toBe(true);
		expect(location.pathname).toBe('/about');
	});

	it('should resolve navigate as not navigated for beforeLoad when beforeLoad returns false', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const navigation = await navigate('/cancelled');
		expect(navigation).toMatchObject({ navigated: false, reason: 'beforeLoad' });
	});

	it('should resolve navigate as navigated when beforeLoad redirects', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		await navigate('/about');
		const navigation = await navigate('/protected');
		expect(navigation.navigated).toBe(true);
		expect(location.pathname).toBe('/');
	});

	it('should resolve navigate as not navigated for an error when beforeLoad throws', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const navigation = await navigate('/error-hook');
		expect(navigation).toMatchObject({ navigated: false, reason: 'error' });
		expect(location.pathname).toBe('/');
	});

	it('should resolve navigate as not navigated for superseded when dropped during a pending beforeLoad', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const { promise: beforeLoadGate, resolve: resolveBeforeLoad } = Promise.withResolvers();
		deferredBeforeLoadMock.mockReturnValueOnce(beforeLoadGate);
		const deferred = navigate('/deferred');
		const about = navigate('/about');
		const dropped = navigate('/metadata');
		resolveBeforeLoad(true);
		await expect(dropped).resolves.toMatchObject({ navigated: false, reason: 'superseded' });
		await expect(about).resolves.toMatchObject({ navigated: true });
		await deferred;
		expect(location.pathname).toBe('/about');
	});

	it('should not cancel the navigation when beforeLoad returns true', async () => {
		cancelLoadMock.mockReturnValueOnce(/** @type {any} */ (true));
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		await userEvent.click(screen.getByText('Cancelled'));
		await waitFor(() => {
			expect(location.pathname).toBe('/cancelled');
			expect(screen.getByText('Cancelled Page')).toBeInTheDocument();
		});
	});

	it('should await the full redirect chain when navigate triggers a redirect', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		await navigate('/protected');
		expect(location.pathname).toBe('/');
		expect(screen.getByText('Welcome')).toBeInTheDocument();
	});

	it('should navigate to the latest route even after navigate in before load', async () => {
		render(App);
		await userEvent.click(screen.getByText('Slow Protected'));
		await userEvent.click(screen.getByText('About'));
		await new Promise((resolve) => setTimeout(resolve, 200));
		expect(location.pathname).toBe('/about');
	});

	it('should resolve navigate when a link click supersedes it', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const { promise: beforeLoadGate, resolve: resolveBeforeLoad } = Promise.withResolvers();
		deferredBeforeLoadMock.mockReturnValueOnce(beforeLoadGate);
		const navigation = navigate('/deferred');
		await userEvent.click(screen.getByText('About'));
		resolveBeforeLoad(true);
		await expect(navigation).resolves.toBeDefined();
		await waitFor(() => {
			expect(location.pathname).toBe('/about');
			expect(screen.getByText('About Us')).toBeInTheDocument();
		});
	});

	it('should resolve navigate when a popstate navigation supersedes it', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const { promise: beforeLoadGate, resolve: resolveBeforeLoad } = Promise.withResolvers();
		deferredBeforeLoadMock.mockReturnValueOnce(beforeLoadGate);
		const navigation = navigate('/deferred');
		history.replaceState(history.state, '', '/about');
		dispatchEvent(new PopStateEvent('popstate'));
		resolveBeforeLoad(true);
		await expect(navigation).resolves.toBeDefined();
		await waitFor(() => {
			expect(screen.getByText('About Us')).toBeInTheDocument();
		});
	});

	it('should handle search params', async () => {
		location.search = '?foo=bar&baz=qux';
		render(App);

		// Check initial search params
		await waitFor(() => {
			expect(searchParams.get('foo')).toBe('bar');
			expect(searchParams.get('baz')).toBe('qux');
		});

		// Update search params
		searchParams.set('foo', 'updated');
		expect(location.search).toBe('?foo=updated&baz=qux');

		// Delete a param
		searchParams.delete('baz');
		expect(location.search).toBe('?foo=updated');

		// Navigate with search params
		await userEvent.click(screen.getByText('About'));
		await waitFor(() => {
			expect(screen.getByText('About Us')).toBeInTheDocument();
		});
	});

	it('should preload on hover', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Lazy')).toBeInTheDocument();
		});
		await userEvent.hover(screen.getByText('Lazy'));
		await waitFor(() => {
			expect(onPreloadMock).toHaveBeenCalled();
		});
	});

	it('should navigate to a lazy route', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		await userEvent.click(screen.getByText('Lazy'));
		await waitFor(() => {
			expect(location.pathname).toBe('/lazy');
			expect(screen.getByText('Lazy Page')).toBeInTheDocument();
		});
	});

	it('should have metadata', async () => {
		location.pathname = '/metadata';
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Metadata Page')).toBeInTheDocument();
			expect(route.meta).toEqual({ title: 'Metadata Page' });
		});
	});

	it('should resolve metadata for a given path', () => {
		expect(resolveMeta('/metadata')).toEqual({ title: 'Metadata Page' });
	});

	it('should resolve empty metadata for a route with no meta', () => {
		expect(resolveMeta('/about')).toEqual({});
	});

	it('should pass current search, hash, and state to beforeLoad on initial load', async () => {
		beforeLoadMock.mockClear();
		location.pathname = '/initial-load';
		location.search = '?foo=bar&n=1';
		location.hash = '#section';
		history.replaceState({ user: 'data' }, '', location.href);

		render(App);

		await waitFor(() => {
			expect(screen.getByText('Initial Load Page')).toBeInTheDocument();
		});
		expect(beforeLoadMock).toHaveBeenCalledWith(
			expect.objectContaining({
				pathname: '/initial-load',
				search: { foo: 'bar', n: 1 },
				hash: '#section',
				state: { user: 'data' },
			}),
		);
	});

	it('should pass current search, hash, and state to beforeLoad on popstate navigation', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});

		beforeLoadMock.mockClear();
		location.pathname = '/initial-load';
		location.search = '?foo=bar&n=1';
		location.hash = '#section';
		history.replaceState({ user: 'data' }, '', location.href);
		dispatchEvent(new PopStateEvent('popstate'));

		await waitFor(() => {
			expect(screen.getByText('Initial Load Page')).toBeInTheDocument();
		});
		expect(beforeLoadMock).toHaveBeenCalledWith(
			expect.objectContaining({
				pathname: '/initial-load',
				search: { foo: 'bar', n: 1 },
				hash: '#section',
				state: { user: 'data' },
			}),
		);
	});

	it('should pass the incoming route params to beforeLoad', async () => {
		paramsBeforeLoadMock.mockClear();
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		await navigate('/hooked/:id', { params: { id: '42' } });
		await waitFor(() => {
			expect(screen.getByText('Hooked Page')).toBeInTheDocument();
		});
		expect(paramsBeforeLoadMock).toHaveBeenCalledWith(
			expect.objectContaining({ pathname: '/hooked/42', params: { id: '42' } }),
		);
	});

	it('should call onError when beforeLoad throws a non-Navigation error', async () => {
		onErrorMock.mockClear();
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		await navigate('/error-hook');
		expect(onErrorMock).toHaveBeenCalledWith(
			expect.objectContaining({ message: 'Hook failed' }),
			expect.objectContaining({ pathname: '/error-hook' }),
		);
		expect(screen.getByText('Welcome')).toBeInTheDocument();
	});

	it('should throw when calling getParams with a non-matching path', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		expect(() => route.getParams('/about')).toThrow('does not match the current route');
	});

	it('should return params when calling getParams with a parent path', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		await navigate('/post/:id/comments', { params: { id: '123' } });
		await waitFor(() => {
			expect(screen.getByText('Post Comments')).toBeInTheDocument();
		});
		expect(route.getParams('/post/:id')).toEqual({ id: '123' });
		expect(route.getParams('/post/:id/comments')).toEqual({ id: '123' });
	});

	it('should call afterLoad hook after navigation', async () => {
		afterLoadMock.mockClear();
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		await userEvent.click(screen.getByText('After Load'));
		await waitFor(() => {
			expect(screen.getByText('After Load Page')).toBeInTheDocument();
		});
		expect(afterLoadMock).toHaveBeenCalledWith(
			expect.objectContaining({ pathname: '/after-load' }),
		);
	});

	it('should pass the route to a route component', async () => {
		location.pathname = '/route-prop/1';
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Route prop 1')).toBeInTheDocument();
		});
		expect(routePropMock).toHaveBeenLastCalledWith('/route-prop/1', '1', '/route-prop/1');
	});

	it('should update the route of a component that stays mounted', async () => {
		layoutRouteMock.mockClear();
		location.pathname = '/route-prop/1';
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Route prop 1')).toBeInTheDocument();
		});
		await navigate('/route-prop/:id', { params: { id: '2' } });
		await waitFor(() => {
			expect(screen.getByText('Route prop 2')).toBeInTheDocument();
		});
		expect(layoutRouteMock).toHaveBeenLastCalledWith('/route-prop/2');
	});

	it('should not update a component that is leaving', async () => {
		location.pathname = '/route-prop/1';
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Route prop 1')).toBeInTheDocument();
		});
		routePropMock.mockClear();
		await navigate('/about');
		await waitFor(() => {
			expect(screen.getByText('About Us')).toBeInTheDocument();
		});
		expect(screen.getByText('Route prop 1')).toBeInTheDocument();
		await waitFor(() => {
			expect(screen.queryByText('Route prop 1')).not.toBeInTheDocument();
		});
		expect(routePropMock).not.toHaveBeenCalled();
	});

	it('should keep the route of a component that is leaving', async () => {
		location.pathname = '/route-prop/1';
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Route prop 1')).toBeInTheDocument();
		});
		await navigate('/about');
		await waitFor(() => {
			expect(screen.getByText('About Us')).toBeInTheDocument();
		});
		expect(screen.getByText('Route prop 1')).toBeInTheDocument();
		expect(route.pathname).toBe('/about');
		expect(routePropReader.read()).toBe('/route-prop/1 1');
		await waitFor(() => {
			expect(screen.queryByText('Route prop 1')).not.toBeInTheDocument();
		});
	});
});

describe('router (hash-based)', () => {
	beforeEach(() => {
		location.pathname = '/';
		location.search = '';
		location.hash = '#/';
		base.name = '#';
	});

	it('should render the index route on page load', async () => {
		render(App, { base: '#' });
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
	});

	it('should render another route on page load', async () => {
		location.hash = '#/about';
		render(App, { base: '#' });
		await waitFor(() => {
			expect(screen.getByText('About Us')).toBeInTheDocument();
		});
	});

	it('should navigate to another route', async () => {
		render(App, { base: '#' });
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		await userEvent.click(screen.getByText('About'));
		expect(location.hash).toBe('#/about');
		await waitFor(() => {
			expect(screen.getByText('About Us')).toBeInTheDocument();
		});
	});

	it('should navigate to another route programmatically', async () => {
		render(App, { base: '#' });
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		navigate('/about');
		await waitFor(() => {
			expect(location.hash).toBe('#/about');
			expect(screen.getByText('About Us')).toBeInTheDocument();
		});
	});

	it('should match with a dynamic route', async () => {
		location.hash = '#/user/123';
		render(App, { base: '#' });
		await waitFor(() => {
			expect(screen.getByText('User page 123')).toBeInTheDocument();
		});
		expect(route.params).toEqual({ id: '123' });

		await userEvent.click(screen.getByText('User 456'));
		expect(location.hash).toBe('#/user/456');
		await waitFor(() => {
			expect(screen.getByText('User page 456')).toBeInTheDocument();
		});
		expect(route.params).toEqual({ id: '456' });
	});

	it('should show active page', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Home')).toHaveClass('is-active');
			expect(isActive('/')).toBe(true);
			expect(isActive('/about')).toBe(false);
		});
		await userEvent.click(screen.getByText('About'));
		await waitFor(() => {
			expect(screen.getByText('About')).toHaveClass('is-active');
			expect(isActive('/')).toBe(false);
			expect(isActive('/about')).toBe(true);
		});
	});

	it('should navigate to a lazy route', async () => {
		render(App, { base: '#' });
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		await userEvent.click(screen.getByText('Lazy'));
		await waitFor(() => {
			expect(location.hash).toBe('#/lazy');
			expect(screen.getByText('Lazy Page')).toBeInTheDocument();
		});
	});

	it('should strip /#  from path in hash mode navigate', async () => {
		render(App, { base: '#' });
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		await navigate('/about');
		expect(location.hash).toBe('#/about');
		expect(location.hash).not.toContain('/#');
	});
});

describe('router (navigation options)', () => {
	beforeEach(() => {
		location.pathname = '/';
		location.search = '';
		location.hash = '';
		history.replaceState(null, '', location.href);
		base.name = undefined;
	});

	it('should navigate with history.go when passing a number', async () => {
		const goSpy = vi.spyOn(history, 'go');
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		await navigate(-1);
		expect(goSpy).toHaveBeenCalledWith(-1);
		goSpy.mockRestore();
	});

	it('should navigate with a hash option', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		await navigate('/about', { hash: 'section' });
		expect(location.pathname).toBe('/about');
		expect(location.hash).toBe('#section');
	});

	it('should navigate with replace option', async () => {
		const replaceStateSpy = vi.spyOn(history, 'replaceState');
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		await navigate('/about', { replace: true });
		expect(replaceStateSpy).toHaveBeenCalled();
		replaceStateSpy.mockRestore();
	});

	it('should navigate with state', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		await navigate('/about', { state: { foo: 'bar' } });
		expect(route.state).toEqual({ foo: 'bar' });
	});

	it('should not navigate on anchor with download attribute', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const link = document.createElement('a');
		link.href = '/about';
		link.download = '';
		link.textContent = 'Download';
		document.body.append(link);
		await userEvent.click(link);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		link.remove();
	});

	it('should not navigate on anchor with hash-only href', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const link = document.createElement('a');
		link.setAttribute('href', '#section');
		link.textContent = 'Hash Link';
		document.body.append(link);
		await userEvent.click(link);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		link.remove();
	});

	it('should navigate with data-state on link', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const link = document.createElement('a');
		link.href = '/about';
		link.textContent = 'Stateful';
		link.dataset.state = JSON.stringify({ custom: true });
		document.body.append(link);
		await userEvent.click(link);
		await waitFor(() => {
			expect(screen.getByText('About Us')).toBeInTheDocument();
		});
		expect(route.state).toEqual({ custom: true });
		link.remove();
	});

	it('should not scroll to top when scrollToTop is false', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		/** @type {ReturnType<typeof vi.fn>} */ (window.scrollTo).mockClear();
		await navigate('/about', { scrollToTop: false });
		expect(window.scrollTo).not.toHaveBeenCalled();
	});

	it('should handle non-JSON data-state as a string', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const link = document.createElement('a');
		link.href = '/about';
		link.textContent = 'String State';
		link.dataset.state = 'plain-string';
		document.body.append(link);
		await userEvent.click(link);
		await waitFor(() => {
			expect(screen.getByText('About Us')).toBeInTheDocument();
		});
		expect(route.state).toBe('plain-string');
		link.remove();
	});
});

describe('blockNavigation', () => {
	beforeEach(() => {
		location.pathname = '/';
		location.search = '';
		location.hash = '';
		history.replaceState(null, '', location.href);
		base.name = undefined;
	});

	it('should block link navigation when callback returns false', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const clear = blockNavigation(() => false);
		await userEvent.click(screen.getByText('About'));
		await waitFor(() => {
			expect(location.pathname).toBe('/');
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		clear();
	});

	it('should block link navigation when one of callbacks returns false', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const clear = blockNavigation(() => false);
		const clear2 = blockNavigation(() => true);
		await userEvent.click(screen.getByText('About'));
		await waitFor(() => {
			expect(location.pathname).toBe('/');
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		clear();
		clear2();
	});

	it('should block link navigation when async callback returns false', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const clear = blockNavigation(async () => {
			return await new Promise((resolve) => {
				setTimeout(() => resolve(false), 250);
			});
		});
		await userEvent.click(screen.getByText('About'));
		await waitFor(() => {
			expect(location.pathname).toBe('/');
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		clear();
	});

	it('should allow link navigation when async callback returns true', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const clear = blockNavigation(async () => {
			return await new Promise((resolve) => {
				setTimeout(() => resolve(true), 250);
			});
		});
		await userEvent.click(screen.getByText('About'));
		await waitFor(() => {
			expect(location.pathname).toBe('/about');
			expect(screen.getByText('About Us')).toBeInTheDocument();
		});
		clear();
	});

	it('should block link navigation when object callback returns false after promise resolves', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const clear = blockNavigation({
			beforeUnload() {
				return true;
			},
			async onNavigate() {
				return await new Promise((resolve) => {
					setTimeout(() => resolve(false), 250);
				});
			},
		});
		await userEvent.click(screen.getByText('About'));
		await waitFor(() => {
			expect(location.pathname).toBe('/');
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		clear();
	});

	it('should block programmatic navigation when callback returns false', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const clear = blockNavigation(() => false);
		navigate('/about');
		await waitFor(() => {
			expect(location.pathname).toBe('/');
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		clear();
	});

	it('should allow navigation when callback returns true', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const clear = blockNavigation(() => true);
		await userEvent.click(screen.getByText('About'));
		await waitFor(() => {
			expect(location.pathname).toBe('/about');
			expect(screen.getByText('About Us')).toBeInTheDocument();
		});
		clear();
	});

	it('should allow navigation when all callbacks return true', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const clear = blockNavigation(() => true);
		const clear2 = blockNavigation(() => true);
		await userEvent.click(screen.getByText('About'));
		await waitFor(() => {
			expect(location.pathname).toBe('/about');
			expect(screen.getByText('About Us')).toBeInTheDocument();
		});
		clear();
		clear2();
	});

	it('should allow navigation when callback returns true after promise resolves', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const clear = blockNavigation({
			beforeUnload() {
				return true;
			},
			async onNavigate() {
				return await new Promise((resolve) => {
					setTimeout(() => resolve(true), 250);
				});
			},
		});
		await userEvent.click(screen.getByText('About'));
		await waitFor(() => {
			expect(location.pathname).toBe('/about');
			expect(screen.getByText('About Us')).toBeInTheDocument();
		});
		clear();
	});

	it('should unblock navigation after cleanup function is called', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const clear = blockNavigation(() => false);
		await userEvent.click(screen.getByText('About'));
		await waitFor(() => {
			expect(location.pathname).toBe('/');
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		clear();
		await userEvent.click(screen.getByText('About'));
		await waitFor(() => {
			expect(location.pathname).toBe('/about');
			expect(screen.getByText('About Us')).toBeInTheDocument();
		});
	});

	it('should not add extra history entries on programmatic navigation with blockers', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const clear = blockNavigation(() => true);
		const before = history.length;
		navigate('/about');
		await waitFor(() => {
			expect(location.pathname).toBe('/about');
			expect(screen.getByText('About Us')).toBeInTheDocument();
		});
		expect(history.length).toBe(before + 1);
		clear();
	});

	it('should block popstate navigation when callback returns false', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		await userEvent.click(screen.getByText('About'));
		await waitFor(() => {
			expect(location.pathname).toBe('/about');
		});
		const clear = blockNavigation(() => false);
		dispatchEvent(new PopStateEvent('popstate'));
		await waitFor(() => {
			expect(location.pathname).toBe('/about');
			expect(screen.getByText('About Us')).toBeInTheDocument();
		});
		clear();
	});

	it('should not corrupt history when blocking popstate back navigation', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		await userEvent.click(screen.getByText('About'));
		await waitFor(() => {
			expect(location.pathname).toBe('/about');
		});
		const lengthBefore = history.length;
		const clear = blockNavigation(() => false);
		history.back();
		await waitFor(() => {
			expect(location.pathname).toBe('/about');
			expect(screen.getByText('About Us')).toBeInTheDocument();
		});
		expect(history.length).toBe(lengthBefore);
		clear();
	});

	it('should allow popstate navigation after blocker returns true', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		await userEvent.click(screen.getByText('About'));
		await waitFor(() => {
			expect(location.pathname).toBe('/about');
		});
		const clear = blockNavigation(() => true);
		// Simulate back navigation: change URL and dispatch popstate with previous index
		const prevIndex = (history.state?._routerIndex ?? 1) - 1;
		history.replaceState({ _routerIndex: prevIndex, _userState: null }, '', '/');
		dispatchEvent(new PopStateEvent('popstate'));
		await waitFor(() => {
			expect(location.pathname).toBe('/');
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		clear();
	});

	it('should call event.preventDefault when object blocker beforeUnload returns false', () => {
		const clear = blockNavigation({
			beforeUnload() {
				return false;
			},
			onNavigate() {
				return true;
			},
		});
		const event = new Event('beforeunload');
		event.preventDefault = vi.fn();
		onBeforeUnload(/** @type {BeforeUnloadEvent} */ (event));
		expect(event.preventDefault).toHaveBeenCalled();
		clear();
	});

	it('should not call event.preventDefault when object blocker beforeUnload returns true', () => {
		const clear = blockNavigation({
			beforeUnload() {
				return true;
			},
			onNavigate() {
				return true;
			},
		});
		const event = new Event('beforeunload');
		event.preventDefault = vi.fn();
		onBeforeUnload(/** @type {BeforeUnloadEvent} */ (event));
		expect(event.preventDefault).not.toHaveBeenCalled();
		clear();
	});

	it('should ignore function-form blockers in onBeforeUnload', () => {
		const clear = blockNavigation(() => false);
		const event = new Event('beforeunload');
		event.preventDefault = vi.fn();
		onBeforeUnload(/** @type {BeforeUnloadEvent} */ (event));
		expect(event.preventDefault).not.toHaveBeenCalled();
		clear();
	});

	it('should ignore async function-form blockers in onBeforeUnload', () => {
		const clear = blockNavigation(async () => false);
		const event = new Event('beforeunload');
		event.preventDefault = vi.fn();
		onBeforeUnload(/** @type {BeforeUnloadEvent} */ (event));
		expect(event.preventDefault).not.toHaveBeenCalled();
		clear();
	});

	it('should block popstate forward navigation when callback returns false', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		await userEvent.click(screen.getByText('About'));
		await waitFor(() => {
			expect(location.pathname).toBe('/about');
		});
		// Go back first
		const prevIndex = (history.state?._routerIndex ?? 1) - 1;
		history.replaceState({ _routerIndex: prevIndex, _userState: null }, '', '/');
		dispatchEvent(new PopStateEvent('popstate'));
		await waitFor(() => {
			expect(location.pathname).toBe('/');
		});
		// Now block forward navigation
		const clear = blockNavigation(() => false);
		const nextIndex = (history.state?._routerIndex ?? 0) + 1;
		history.replaceState({ _routerIndex: nextIndex, _userState: null }, '', '/about');
		dispatchEvent(new PopStateEvent('popstate'));
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		clear();
	});

	it('should resolve navigate as not navigated for a blocker when the blocker returns false', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const clear = blockNavigation(() => false);
		const navigation = await navigate('/about');
		expect(navigation).toMatchObject({ navigated: false, reason: 'blocker' });
		expect(location.pathname).toBe('/');
		clear();
	});

	it('should resolve navigate as navigated when every blocker allows the navigation', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		const clear = blockNavigation(() => true);
		const navigation = await navigate('/about');
		expect(navigation.navigated).toBe(true);
		expect(location.pathname).toBe('/about');
		clear();
	});

	it('should restore the previous entry when beforeLoad cancels a popstate navigation', async () => {
		render(App);
		await waitFor(() => {
			expect(screen.getByText('Welcome')).toBeInTheDocument();
		});
		await userEvent.click(screen.getByText('About'));
		await waitFor(() => {
			expect(location.pathname).toBe('/about');
		});
		const goSpy = vi.spyOn(history, 'go').mockImplementation(() => {});
		const prevIndex = (history.state?._routerIndex ?? 1) - 1;
		history.replaceState({ _routerIndex: prevIndex, _userState: null }, '', '/cancelled');
		dispatchEvent(new PopStateEvent('popstate'));
		await waitFor(() => {
			expect(goSpy).toHaveBeenCalledWith(1);
		});
		expect(screen.getByText('About Us')).toBeInTheDocument();
		history.replaceState({ _routerIndex: prevIndex + 1, _userState: null }, '', '/about');
		dispatchEvent(new PopStateEvent('popstate'));
		goSpy.mockRestore();
	});
});

describe('router (dynamic routes)', () => {
	beforeEach(() => {
		location.pathname = '/';
		location.search = '';
		location.hash = '';
		history.replaceState(null, '', location.href);
		base.name = undefined;
	});

	it('should navigate to a dynamically added route and fall back when removed', async () => {
		const {
			default: DynamicApp,
			navigate: nav,
			setYoloRoute,
		} = await import('./DynamicRoutes.test.svelte');

		render(DynamicApp);
		await waitFor(() => {
			expect(screen.getByText('Not Found')).toBeInTheDocument();
		});

		// Navigate to /foo — should work since it's in the initial routes
		await nav('/foo');
		await waitFor(() => {
			expect(screen.getByText('Foo Page')).toBeInTheDocument();
		});

		// /yolo is not defined yet — should show catch-all
		await nav('/yolo');
		await waitFor(() => {
			expect(screen.getByText('Not Found')).toBeInTheDocument();
		});

		// Dynamically add /yolo
		setYoloRoute(true);
		await nav('/yolo');
		await waitFor(() => {
			expect(screen.getByText('Yolo Page')).toBeInTheDocument();
		});

		// Navigate away and back to confirm it still works
		await nav('/bar');
		await waitFor(() => {
			expect(screen.getByText('Bar Page')).toBeInTheDocument();
		});
		await nav('/yolo');
		await waitFor(() => {
			expect(screen.getByText('Yolo Page')).toBeInTheDocument();
		});

		// Dynamically remove /yolo
		setYoloRoute(false);
		await nav('/yolo');
		await waitFor(() => {
			expect(screen.getByText('Not Found')).toBeInTheDocument();
		});
	});
});
