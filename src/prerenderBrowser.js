// There is no browser during the build. Two pages ask for these while they draw; the answers are those of a first visit.
globalThis.window ??= globalThis;
globalThis.location ??= new URL('http://localhost/');
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key) => (key.includes('open') ? '1' : null), setItem() {}, removeItem() {} } });
