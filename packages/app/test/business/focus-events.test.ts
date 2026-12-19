import { expect, test } from 'nsh/test';
import { subscribeFocusEvents } from '../../src/tv/focus-events';

export function registerFocusEventTests() {
  test('focus events forward string identities and turn intents into undefined', () => {
    const listeners = new Map<string, (value: unknown) => void>();
    const received: (string | undefined)[] = [];
    const listen = (name: string, listener: (value: unknown) => void) => {
      listeners.set(name, listener);
      return () => {};
    };
    const stop = subscribeFocusEvents(
      listen as Parameters<typeof subscribeFocusEvents>[0],
      (value) => received.push(value),
    );

    listeners.get('focus-identity')?.(123);
    listeners.get('focus-identity')?.('search-input');
    listeners.get('focus-intent')?.('ignored-payload');

    expect(received).toEqual(['search-input', undefined]);
    stop();
  });

  test('focus event unsubscription stops both channels exactly once and is idempotent', () => {
    const stops = new Map<string, number>();
    const listen = (name: string) => {
      stops.set(name, 0);
      return () => stops.set(name, (stops.get(name) ?? 0) + 1);
    };
    const stop = subscribeFocusEvents(
      listen as Parameters<typeof subscribeFocusEvents>[0],
      () => {},
    );

    stop();
    stop();

    expect(stops.get('focus-identity')).toBe(1);
    expect(stops.get('focus-intent')).toBe(1);
  });
}
