const SPAM = [/buy followers/i, /free followers/i, /crypto airdrop/i, /whatsapp\s*\+?\d{8,}/i];

export function isSpam(text: string): boolean {
  return SPAM.some((pattern) => pattern.test(text));
}
