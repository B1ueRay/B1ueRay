const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");
/** "@/…" is the code shared with the server (../src): texts, catalogue, search and listing rules. "~/…" is this app. */
const config = getDefaultConfig(__dirname), shared = path.resolve(__dirname, "../src"), own = path.join(__dirname, "src");
config.watchFolders = [...(config.watchFolders ?? []), shared];
config.resolver.nodeModulesPaths = [path.join(__dirname, "node_modules")];
config.resolver.resolveRequest = (ctx, name, platform) => {
  // Server code must never reach the phone
  if (name === "server-only" || name.startsWith("drizzle-orm")) throw new Error(`${ctx.originModulePath} imports server code (${name})`);
  const full = name.startsWith("@/") ? path.join(shared, name.slice(2)) : name.startsWith("~/") ? path.join(own, name.slice(2)) : name;
  return ctx.resolveRequest(ctx, full, platform);
};
module.exports = config;
