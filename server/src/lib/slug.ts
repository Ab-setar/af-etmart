// Lowercase letters, digits and dashes. Returns "" for text with no Latin letters.
export const slugify = (text: string, max = 60): string =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
