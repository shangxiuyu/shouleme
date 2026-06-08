import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

/** @type {import('next').NextConfig} */
const nextConfig = {
  // 固定工作区根目录，避免误用上层目录的 lockfile
  turbopack: { root: dirname(fileURLToPath(import.meta.url)) },
  // better-sqlite3 是原生模块，别打包，运行时由 Node require
  serverExternalPackages: ["better-sqlite3"],
};

export default nextConfig;
