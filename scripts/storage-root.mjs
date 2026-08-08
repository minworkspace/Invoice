import path from "node:path";

function isInside(parent, child) {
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
    throw new Error(
      "STORAGE_ROOT is required in production and must point to a persistent directory outside the deployed app."
    );
  }

  return path.join(process.cwd(), "public");
}
