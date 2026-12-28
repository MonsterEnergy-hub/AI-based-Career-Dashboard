import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Für das fertige Programm (scripts/build_desktop.py) entstehen reine Dateien ohne Node.js-Server.
  ...(process.env.CAREEROS_EXPORT === "1" ? { output: "export" as const } : {}),
};

export default nextConfig;
