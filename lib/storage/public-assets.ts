export function isPublicCompanyImage(key: string) {
  return /^uploads\/(?:company-(?:logos|chops)|company-[\w-]+\/(?:logos|chops))\/[\w.-]+\.(?:png|jpe?g|gif|webp)$/i.test(key);
}
