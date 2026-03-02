/** @type {import('next').NextConfig} */
const useProdDistDir = process.env.NEXT_BUILD_TARGET === "production";

const nextConfig = {
  transpilePackages: ["@poker/shared", "@poker/ui"],
  distDir: useProdDistDir ? ".next-prod" : ".next",
  webpack: (config, { dev }) => {
    // Next's webpack pack cache has been unstable in this workspace during dev restarts.
    if (dev) config.cache = false;
    return config;
  }
};

export default nextConfig;
