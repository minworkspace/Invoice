export function isPublicCompanyImage(key: string) {
  return /^uploads\/(?:company-(?:logos|chops)|company-[\w-]+\/(?:logos|chops))\/[\p{L}\p{M}\p{N}_. ()-]+\.(?:png|jpe?g|gif|webp)$/iu.test(key);
}

export function isPublicCompanyImagePath(pathname: string) {
  try {
    // The middleware sees URL-encoded segments. The file route receives decoded ones.
    const segments = pathname.slice(1).split("/").map((segment) => decodeURIComponent(segment));
    if (segments.some((segment) => segment === "." || segment === ".." || /[/\\]/.test(segment))) return false;
    return isPublicCompanyImage(segments.join("/"));
  } catch {
    return false;
  }
}
