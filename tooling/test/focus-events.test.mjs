import assert from 'node:assert/strict';
import test from 'node:test';

const { subscribeFocusEvents } = await import('../../packages/app/src/tv/focus-events.ts');

test('focus events forward string identities and turn intents into undefined', () => {
  const listeners = new Map();
  const received = [];
  const listen = (name, listener) => {
    listeners.set(name, listener);
    return () => {};
  };
  const stop = subscribeFocusEvents(listen, (value) => received.push(value));

  listeners.get('focus-identity')(123);
  listeners.get('focus-identity')('search-input');
  listeners.get('focus-intent')('ignored-payload');

  assert.deepEqual(received, ['search-input', undefined]);
  stop();
});

test('focus event unsubscription stops both channels exactly once and is idempotent', () => {
  const stops = new Map();
  const listen = (name) => {
    stops.set(name, 0);
    return () => stops.set(name, stops.get(name) + 1);
  };
  const stop = subscribeFocusEvents(listen, () => {});

  stop();
  stop();

  assert.equal(stops.get('focus-identity'), 1);
  assert.equal(stops.get('focus-intent'), 1);
});
