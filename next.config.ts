import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';

export default function createNextConfig(phase: string): NextConfig {
  return {
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? '.next-dev' : '.next',
    reactStrictMode: true,
    productionBrowserSourceMaps: false,
    eslint: {
      ignoreDuringBuilds: true,
    },
    typescript: {
      ignoreBuildErrors: true,
    },
    // Allow access to remote image placeholder.
    images: {
      remotePatterns: [
        {
          protocol: 'https',
          hostname: 'picsum.photos',
          port: '',
          pathname: '/**', // This allows any path under the hostname
        },
      ],
    },
    output: 'standalone',
    serverExternalPackages: ['nodemailer'],
    outputFileTracingExcludes: {
      '*': [
        '.next-dev/**',
        '.git/**',
        'node_modules/@swc/**',
        'node_modules/eslint/**',
        'node_modules/eslint-config-next/**',
        'node_modules/@typescript-eslint/**',
        'node_modules/typescript/**',
        'node_modules/@firebase/eslint-plugin-security-rules/**',
      ],
    },
    transpilePackages: ['motion'],
    experimental: {
      optimizePackageImports: ['lucide-react', 'recharts', 'motion'],
      webpackMemoryOptimizations: true,
    },
    onDemandEntries: {
      maxInactiveAge: 1000 * 60 * 60,
      pagesBufferLength: 10,
    },
    webpack: (config, { dev }) => {
      config.output = {
        ...config.output,
        chunkLoadTimeout: 120000,
      };
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      if (dev && process.env.DISABLE_HMR === 'true') {
        config.watchOptions = {
          ignored: /.*/,
        };
      }
      return config;
    },
  };
}

