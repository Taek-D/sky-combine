import type { NextConfig } from 'next';

// GitHub Pages serves a project site under /<repo-name>/. The Pages workflow sets
// BASE_PATH=/<repo-name>; local builds leave it empty and serve from the root.
const basePath = process.env.BASE_PATH || '';

const nextConfig: NextConfig = {
  output: 'export',
  trailingSlash: true,
  basePath,
  assetPrefix: basePath || undefined,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  images: { unoptimized: true },
  turbopack: { root: __dirname },
};

export default nextConfig;
