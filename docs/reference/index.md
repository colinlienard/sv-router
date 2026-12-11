---
title: API Reference
description: Full API reference for sv-router — createRouter, navigate, p, isActive, route, searchParams, blockNavigation, hooks, and more.
outline: [2, 4]
---

# sv-router

## Functions

### `createRouter(routes, options?)`

Sets up a new router instance with the given routes configuration.

**Parameters:**

- `routes` - An object mapping paths to components or nested routes
- `options` - (Optional) Router options
  - `base` - The base path that is prepended to every URL, or `'#'` for hash-based routing

**Returns:** A router API object with the following properties:

- [`p`](#p-path-params) - Path constructor
- [`navigate`](#navigate-path-options) - Navigation function
- [`isActive`](#isactive-path-params) - Route activation checker
- [`preload`](#preload-path) - Preload route components
- [`route`](#route) - Current route information

#### `p(path, params?)`

Constructs a path with type-safe parameter substitution.

**Parameters:**

- `path` - The route path
- `options` - (Optional) Navigation options
  - `params` - Parameters to substitute in the path
  - `search` - Query string
  - `hash` - URL hash fragment

**Returns:** A string representing the constructed path

#### `navigate(path, options?)`

Programmatically navigate to a route. Returns a promise that resolves once the navigation is complete, including any redirects triggered by `beforeLoad` hooks and lazy-loaded route components.

**Parameters:**

- `path | number` - Either:
  - A string path to navigate to, or
  - A number representing steps to navigate in history (negative for back, positive for forward)
- `options` - (Optional) Navigation options
  - `replace` - Replace current history entry instead of pushing
  - `search` - Query string
  - `state` - History state to save
  - `hash` - URL hash fragment
  - `scrollToTop` - Scroll behavior (`"auto" | "instant" | "smooth" | false`)
  - `viewTransition` - Enable view transition (`boolean`)
  - `params` - Parameters to substitute in the path

**Returns:** `Promise<Navigation>` - Resolves when the full navigation (including redirects and code splitting) is complete. Its `navigated` is `true` when the navigation went through. Otherwise it is `false` and `reason` says why: `"blocker"` when a [navigation blocker](#blocknavigation-callback) stopped it, `"beforeLoad"` when a `beforeLoad` hook returned `false`, `"error"` when a `beforeLoad` hook threw, and `"superseded"` when it was dropped for a navigation still running its `beforeLoad` hooks. A navigation that a later one aborted, including a redirect, resolves with the later one's result

#### `isActive(path, params?)`

Checks if a given path is currently active.

**Parameters:**

- `path` - The route to check
- `params` - (Optional) Parameters to substitute in the path

**Returns:** Boolean indicating if the route is active

**Methods:**

- `startsWith(path: string, params?: Record<string, string | number>): boolean` - Returns true if the current route starts with the given path and parameters.

#### `preload(path)`

Preload route components.

**Parameters:**

- `path` - The route to preload

**Returns:** Promise that resolves when the route components are preloaded

#### `route`

An object containing information about the current route.

**Properties:**

- `params` - Non-strict parameters from the current route
- `getParams(pathname: string)` - Strict parameters from the current route
- `pathname` - Current path
- `search` - Query string portion of the URL
- `state` - History state
- `hash` - Hash fragment of the URL

### `blockNavigation(callback)`

Blocks navigation as long as the callback returns `false`.

**Parameters:**

- `callback` - Either:
  - A function `() => boolean | Promise<boolean>` that returns `true` to allow navigation or `false` to block it. Can be async.
  - An object with:
    - `beforeUnload?()` - (Optional) Synchronous function called on tab close/refresh. Returns `false` to prevent unloading. If not provided, tab close is not blocked.
    - `onNavigate()` - Function called on in-app navigation. Returns `boolean | Promise<boolean>`, `true` to allow, `false` to block. Can be async.

**Returns:** A cleanup function that removes the blocker.

> [!NOTE]
> Multiple blockers can be registered simultaneously. Navigation is blocked if any blocker returns `false`.

### `isActiveLink`

A Svelte attachment that adds a class to anchors when their `href` matches the current route.

**Parameters:**

- `options` - (Optional) Configuration object
  - `className` - The class to add when active (defaults to `is-active`)
  - `startsWith` - Whether to match the start of the path (defaults to `false`)

## Components

### `<Router />`

The component that renders the current route.

This component will automatically render the component that matches the current URL path. It uses the routes configuration provided to `createRouter()` to determine which component to render.

## Variables

### `searchParams`

A reactive URL search parameters object that updates the URL when changed.

**Properties and Methods:**

- All standard [`URLSearchParams`](https://developer.mozilla.org/en-US/docs/Web/API/URLSearchParams) methods (`get`, `set`, `has`, `delete`, etc.)
  - `options` - (Optional) For `append`, `delete`, `set` and `sort`
    - `replace` - Wheter to create a new entry in the history stack (defaults to `false`)

## Types

### `RouteProps<Path>` and `LayoutProps<Path>`

The props every route and layout component receives. `LayoutProps` adds `children`.

```svelte
<script lang="ts">
	import type { RouteProps } from 'sv-router';

	let { route }: RouteProps<'/posts/:slug'> = $props();
</script>

<h1>{route.params.slug}</h1>
```

**Properties of `route`:**

- `params` - The parameters of the route, typed from the given path
- `pathname` - The pathname
- `search` - The query string
- `state` - The history state
- `hash` - The URL hash fragment
- `meta` - The meta data

Unlike the global `route`, this is the route the component was rendered for: it does not change to the next route while the component is leaving, e.g. during its out transition.

### `Hooks`

Configuration object for route lifecycle hooks.

**Properties:**

- `beforeLoad?(context): void | boolean | Promise<void | boolean>` - A function called before the route is loaded. You can throw a `navigate` call to redirect, or return `false` to cancel the navigation and stay on the current route.
- `afterLoad?(context): void | Promise<void>` - A function called after the route is loaded.
- `onPreload?(context): void | Promise<void>` - A function called when the route is preloaded.
- `onError?(error, context): void | Promise<void>` - A function called when route components fail to load or beforeLoad hooks throw an error.

**Context Parameter:**

All hook functions receive a context object with the following properties:

- `pathname` - The current pathname
- `replace` - Whether this is a replace navigation (optional)
- `search` - The query string (optional)
- `state` - The history state (optional)
- `hash` - The URL hash fragment (optional)
- `meta` - The meta data
