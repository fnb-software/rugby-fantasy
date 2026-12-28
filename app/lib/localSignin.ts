// The sign-in without Google, for agents and for trying pages on this computer
// (`npm run dev:local`). It is a bypass: it gives an admin session to whoever
// asks, so it exists only under all the conditions of `isLocalSigninEnabled`.

type LocalSigninEnv = {
  VERCEL?: string;
  NODE_ENV?: string;
  LOCAL_DATA_DIR?: string;
  LOCAL_SIGNIN?: string;
};

export const isLocalSigninEnabled = (env: LocalSigninEnv): boolean =>
  !env.VERCEL &&
  env.NODE_ENV === 'development' &&
  Boolean(env.LOCAL_DATA_DIR) &&
  env.LOCAL_SIGNIN === '1';

// each variable by name: `next build` writes NODE_ENV's value into the code, so
// a build refuses whatever it is started with
export const localSigninEnabled = (): boolean =>
  isLocalSigninEnabled({
    VERCEL: process.env.VERCEL,
    NODE_ENV: process.env.NODE_ENV,
    LOCAL_DATA_DIR: process.env.LOCAL_DATA_DIR,
    LOCAL_SIGNIN: process.env.LOCAL_SIGNIN,
  });

// A browser cannot forge these, so a page under another name that resolves to
// this computer (DNS rebinding) is refused. A hand-written request can: keeping
// other computers out is up to the address the server listens on.
export const isLoopbackRequest = (headers: Headers): boolean => {
  const forwarded = headers.get('x-forwarded-host');
  return (
    isLoopbackHost(headers.get('host')) &&
    (forwarded === null || isLoopbackHost(forwarded))
  );
};

const isLoopbackHost = (host: string | null): boolean =>
  /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host ?? '');
