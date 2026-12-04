import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3"],
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/v1/:path*",
        headers: [
          { key: "x-content-type-options", value: "nosniff" },
          { key: "cache-control", value: "no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;
