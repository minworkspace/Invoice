import path from "path";

const DEFAULT_PRODUCTION_STORAGE_DIR = "invoice-app-storage";

function isInside(parent: string, child: string) {
  const relative = path.relative(parent, child);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

export function resolveStorageRoot() {
  const configuredRoot = process.env.STORAGE_ROOT?.trim();

  if (configuredRoot) {
    if (process.env.NODE_ENV === "production" && !path.isAbsolute(configuredRoot)) {
      throw new Error("STORAGE_ROOT must be an absolute path in production.");
    }

    const resolvedRoot = path.resolve(configuredRoot);
    if (process.env.NODE_ENV === "production" && isInside(process.cwd(), resolvedRoot)) {
      throw new Error("STORAGE_ROOT must be outside the deployed application directory.");
    }

    return resolvedRoot;
  }

  if (process.env.NODE_ENV === "production") {
    const homeDir = process.env.HOME?.trim();
    if (!homeDir) {
      throw new Error("STORAGE_ROOT is required in production when HOME is unavailable.");
    }

    const fallbackRoot = path.join(homeDir, DEFAULT_PRODUCTION_STORAGE_DIR);
    if (isInside(process.cwd(), fallbackRoot)) {
      throw new Error("Production storage must be outside the deployed application directory.");
    }

    return fallbackRoot;
  }

  return path.join(process.cwd(), "public");
}
