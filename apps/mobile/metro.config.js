// Bundle from this app, not the monorepo root: native builds pass a relative entry file (index.js).
process.env.EXPO_NO_METRO_WORKSPACE_ROOT ??= "1";
const { getDefaultConfig } = require("expo/metro-config");
const config = getDefaultConfig(__dirname);
const path = require("node:path");
config.watchFolders = [path.resolve(__dirname, "../..")];
const defaultResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === "jose" || moduleName.startsWith("jose/")) {
    return context.resolveRequest(
      { ...context, unstable_conditionNames: ["browser", "require", "import"] },
      moduleName,
      platform,
    );
  }
  return defaultResolveRequest
    ? defaultResolveRequest(context, moduleName, platform)
    : context.resolveRequest(context, moduleName, platform);
};
// NativeWind v5 compiles global.css (Tailwind 4 + our theme tokens) for native and web.
const { withNativewind } = require("nativewind/metro");
module.exports = withNativewind(config, { inlineRem: 16 });
