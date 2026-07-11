// A caller's shell may export NODE_ENV=development. Vite intentionally keeps
// an explicit value, so normalize it before importing the bundler to guarantee
// React's production runtime in release artifacts.
process.env.NODE_ENV = 'production';

const { build } = await import('vite');

await build({ mode: 'production' });
