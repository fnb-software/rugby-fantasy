// `npm run dev:local [-- -p 3107]`: the dev server on this computer only, with
// the local data folder and a sign-in without Google as an admin. It needs no
// `.env*` file, and overrides what one would set for data, sign-in and keys.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

const main = () => {
  const args = process.argv.slice(2);
  if (args.some((a) => a.startsWith('-H') || a.startsWith('--hostname'))) {
    fail('dev:local listens on 127.0.0.1 only: leave the hostname out.');
  }
  if (process.env.VERCEL) fail('dev:local is not for Vercel.');

  const dataDir = path.resolve(process.env.LOCAL_DATA_DIR || '.local-data');
  if (!existsSync(dataDir)) {
    fail(`No local data in ${dataDir}: copy .local-data/ there first.`);
  }
  const prefix = process.env.BLOB_PREFIX ?? 'dev/';
  const userId =
    process.env.LOCAL_SIGNIN_USER_ID || findUserId(dataDir, prefix);
  const guard = path.resolve(__dirname, 'blockOutward.cjs');

  const server = spawn(
    process.execPath,
    [
      require.resolve('next/dist/bin/next'),
      'dev',
      '--hostname',
      '127.0.0.1',
      ...args,
    ],
    {
      stdio: 'inherit',
      env: {
        ...process.env,
        NODE_ENV: 'development',
        // NODE_OPTIONS reads a backslash in quotes as an escape
        NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --require "${guard.replaceAll('\\', '/')}"`,
        NEXT_TELEMETRY_DISABLED: '1',
        LOCAL_SIGNIN: '1',
        LOCAL_SIGNIN_USER_ID: userId,
        LOCAL_DATA_DIR: dataDir,
        BLOB_PREFIX: prefix,
        // a new one each time: a session from here is worth nothing elsewhere
        AUTH_SECRET: randomBytes(32).toString('base64'),
        // set, even empty, so that no `.env*` file fills them in
        VERCEL: '',
        AUTH_URL: '',
        NEXTAUTH_URL: '',
        AUTH_GOOGLE_ID: '',
        AUTH_GOOGLE_SECRET: '',
        BLOB_READ_WRITE_TOKEN: '',
        ODDSPAPI_KEY: '',
        CEREBRAS_API_KEY: '',
        GROQ_API_KEY: '',
        OPENROUTER_API_KEY: '',
      },
    },
  );
  server.on('exit', (code) => process.exit(code ?? 1));
};

// the user the local players are saved for; a made-up one when there are none
const findUserId = (dataDir: string, prefix: string): string => {
  const folder = path.join(dataDir, 'players', '2027', prefix);
  const ids = existsSync(folder)
    ? readdirSync(folder)
        .filter((f) => f.endsWith('.json'))
        .map((f) => f.slice(0, -'.json'.length))
    : [];
  if (ids.length > 1) {
    fail(`Several users in ${folder}: set LOCAL_SIGNIN_USER_ID to one.`);
  }
  return ids[0] ?? 'local-admin';
};

const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};

main();
