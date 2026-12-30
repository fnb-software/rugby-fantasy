/* eslint-disable @typescript-eslint/no-require-imports -- Next config is CommonJS. */
const { validatedInstallRoot } = require('./scripts/installLayout.cjs');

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
    root: validatedInstallRoot(__dirname),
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
