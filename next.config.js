/* eslint-disable @typescript-eslint/no-require-imports -- Next config is CommonJS. */
const { execFileSync } = require('node:child_process');
const path = require('node:path');

// Turbopack must see the validated main checkout's node_modules when this
// config is loaded from a nested worktree. Outside that layout, keep the
// normal project root (and work in exports without .git).
function sharedInstallRoot() {
  try {
    const commonDir = execFileSync(
      'git',
      [
        '-C',
        __dirname,
        'rev-parse',
        '--path-format=absolute',
        '--git-common-dir',
      ],
      { encoding: 'utf8' }
    ).trim();
    const mainRoot = path.resolve(commonDir, '..');
    const relative = path.relative(
      path.join(mainRoot, '.claude', 'worktrees'),
      __dirname
    );
    const nested =
      relative !== '' &&
      relative !== '..' &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative);
    return nested ? mainRoot : __dirname;
  } catch {
    return __dirname;
  }
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Next would otherwise write its own instructions into AGENTS.md on `next dev`
  // and ask agents to upgrade it
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  turbopack: {
    root: sharedInstallRoot(),
    rules: {
      '*.mzn': {
        loaders: ['raw-loader'],
        as: '*.js',
      },
    },
  },
  webpack: (
    config,
    { buildId, dev, isServer, defaultLoaders, nextRuntime, webpack }
  ) => {
    config.module.rules.push({
      test: /\.mzn/,
      type: 'asset/source',
    });
    return config;
  },
};

module.exports = nextConfig;
