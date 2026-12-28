// The API stores money as whole santim (100 santim = 1 birr).
export function formatEtb(santim) {
  return `${(santim / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`;
}

// Turns what a person typed (birr) into santim. Empty or invalid gives null.
export function birrToSantim(text) {
  const value = String(text ?? '').trim();
  if (value === '') return null;
  const birr = Number(value);
  return Number.isFinite(birr) && birr >= 0 ? Math.round(birr * 100) : null;
}

export const formatDate = (value) =>
  new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Addis_Ababa' });
