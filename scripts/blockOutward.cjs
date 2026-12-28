// Loaded into the `npm run dev:local` server: its requests to other computers
// fail, so a page or a button there reaches no outside service.
const send = globalThis.fetch;
const LOCAL = ['localhost', '127.0.0.1', '[::1]'];

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.protocol.startsWith('http') && !LOCAL.includes(url.hostname)) {
    // the host only: a path or query can hold a key
    throw new Error(`dev:local blocks requests to ${url.hostname}`);
  }
  return send(input, init);
};
