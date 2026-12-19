/**
 * Node smoke test for client.js — no browser, no DSH runtime needed.
 *
 * It does exactly what the web client's module loader does: hand the bundle a
 * `window.__ModuleLoader__.load({id, factory})` sink, then call the returned
 * plugin's `apply(ctx)` against a minimal fake ctx that records what the
 * plugin registers. This proves the bundle contract (`inject` / `apply` and
 * no stray top-level `export`) and the remote wiring of the pill, which is
 * otherwise only exercised in a live browser.
 *
 * Run: node --test test/
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8');

function loadPlugin() {
  let loaded;
  const sandbox = { window: { __ModuleLoader__: { load(module) { loaded = module; } } }, console };
  vm.runInNewContext(source, sandbox, { filename: 'client.js' });
  assert.ok(loaded, 'bundle must call window.__ModuleLoader__.load');
  assert.equal(loaded.id, '@local/dsh-agent-team-toggle');
  assert.equal(typeof loaded.factory, 'function');
  const fakeReact = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useCallback: (fn) => fn,
    useEffect: () => {},
    useRef: (v) => ({ current: v }),
    useState: (v) => [v, () => {}],
    useSyncExternalStore: (sub, get) => get(),
  };
  const plugin = loaded.factory((id) => {
    assert.equal(id, 'react');
    return fakeReact;
  });
  return plugin;
}

function makeCtx(agentTeams) {
  const registrations = [];
  const localeRegistrations = [];
  const effects = [];
  const ctx = {
    effect(fn, label) {
      effects.push(label);
      const dispose = fn();
      return typeof dispose === 'function' ? dispose : () => {};
    },
    locale: {
      register(ns, dict) {
        localeRegistrations.push({ ns, dict });
        return () => {};
      },
    },
    inject(deps, callback) {
      assert.deepEqual([...deps], ['remote', 'remote.agentTeams']);
      const scope = {
        remote: { agentTeams },
        effect(fn) {
          const dispose = fn();
          return typeof dispose === 'function' ? dispose : () => {};
        },
        slots: {
          inject(slotName, fn) {
            const dispose = fn();
            return typeof dispose === 'function' ? dispose : () => {};
          },
          register(spec, component) {
            registrations.push({ spec, component });
            return () => {};
          },
        },
      };
      callback(scope);
    },
  };
  return { ctx, registrations, localeRegistrations, effects };
}

test('bundle contract: factory returns a plugin with inject + apply', () => {
  const plugin = loadPlugin();
  assert.deepEqual([...plugin.inject], ['slots', 'locale']);
  assert.equal(typeof plugin.apply, 'function');
});

test('apply registers one dictionary and both slot entries under the locale namespace', () => {
  const plugin = loadPlugin();
  const { ctx, registrations, localeRegistrations, effects } = makeCtx({ setEnabled: async () => ({ ok: true }) });
  plugin.apply(ctx);

  assert.equal(localeRegistrations.length, 1);
  assert.equal(localeRegistrations[0].ns, 'agent-team-toggle');
  assert.ok(localeRegistrations[0].dict.zh['pill.label']);
  assert.ok(localeRegistrations[0].dict.en['pill.label']);
  assert.ok(effects.some((label) => typeof label === 'string' && label.includes('dictionaries')));

  assert.deepEqual(registrations.map((r) => r.spec.name), ['conversation.input.left', 'shell.overlay']);
  for (const { spec } of registrations) {
    assert.equal(spec.id, 'agent-team-toggle');
    assert.equal(spec.locale, 'agent-team-toggle');
    assert.equal(spec.order, 30);
  }
});

test('pill runtime: selectTeamMode maps remote results to null / message', async () => {
  const calls = [];
  const agentTeams = {
    async setEnabled(sessionId, enabled) {
      calls.push([sessionId, enabled]);
      return { ok: true };
    },
  };
  const plugin = loadPlugin();
  const { ctx, registrations } = makeCtx(agentTeams);
  plugin.apply(ctx);
  const pill = registrations.find((r) => r.spec.name === 'conversation.input.left');
  const runtime = pill.spec.inject('sess-1');

  assert.equal(await runtime.selectTeamMode('sess-1', true), null);
  assert.deepEqual(calls, [['sess-1', true]]);

  agentTeams.setEnabled = async () => ({ ok: false, error: { message: 'nope' } });
  assert.equal(await runtime.selectTeamMode('sess-1', false), 'nope');

  agentTeams.setEnabled = async () => { throw new Error('transport down'); };
  assert.equal(await runtime.selectTeamMode('sess-1', false), 'transport down');
});

test('dialog request round-trips through the overlay store', () => {
  const plugin = loadPlugin();
  const { ctx, registrations } = makeCtx({ setEnabled: async () => ({ ok: true }) });
  plugin.apply(ctx);
  const pill = registrations.find((r) => r.spec.name === 'conversation.input.left').spec.inject('sess-1');
  const overlay = registrations.find((r) => r.spec.name === 'shell.overlay').spec.inject();

  assert.equal(overlay.dialog.getSnapshot(), null);
  pill.requestDisable('sess-1');
  // The store value is created inside the vm realm, so compare by value shape.
  const request = overlay.dialog.getSnapshot();
  assert.deepEqual(Object.keys(request), ['sessionId']);
  assert.equal(request.sessionId, 'sess-1');
  overlay.cancelDialog();
  assert.equal(overlay.dialog.getSnapshot(), null);
});
