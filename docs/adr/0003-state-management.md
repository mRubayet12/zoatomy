# ADR 0003: State management

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

The UI (React) and the 3D engine (three.js via R3F) share state: selection, visibility, camera
requests, loading. The render loop must not trigger React re-renders (§4.3).

## Decision

- **Zustand stores** in `apps/web/src/state/`, one per concern: `speciesStore`, `selectionStore`,
  `visibilityStore`, `cameraStore`, `loadingStore`, `uiStore`. Each exposes typed actions;
  components never mutate state directly.
- **UI → store → engine.** UI components read and write stores. Engine modules subscribe with
  `store.subscribe(...)` / `getState()` and change three.js objects directly, then call
  `invalidate()` (render on demand). UI code never touches three.js objects.
- **Camera commands are requests.** `cameraStore.request({type: "view" | "focus" | "reset"})`
  records a command with a sequence number; the engine's `CameraDirector` carries it out.
- **Derived state is pure and tested.** `resolveVisibility()` combines system state, per-node
  overrides and isolation into the final visibility of one structure. It has its own unit tests
  covering the multi-system rule (FR-SYS-06), inheritance (FR-SYS-05) and isolation (FR-SEL-08/10).
- **Catalog lookups** (`data/catalogIndex.ts`) are built once per catalog and cached in a WeakMap.
  They are not stored in Zustand, so `state/` stays independent of `data/`.
- Only per-viewer conveniences (panel widths and open state) are kept in `localStorage`, through
  a wrapper that never throws.

## Alternatives considered

- **Redux Toolkit:** more boilerplate, no benefit at this size.
- **React context:** re-renders consumers on every change; bad for the render loop.
- **Jotai/Valtio:** fine, but Zustand's `getState()` in `useFrame` is the established R3F pattern.

## Consequences

Stores are easy to test in isolation (see `visibilityStore.test.ts`). Engine code has to unsubscribe
on unmount; every engine subscription is created in a `useEffect` that returns its cleanup.
