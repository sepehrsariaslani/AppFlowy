export function normalizePersianSearch(value: string) {
  return value.normalize('NFKC').toLowerCase()
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u064B-\u065F\u0640]/g, '')
    .replace(/[\u200c\u200d\s]+/g, ' ')
    .trim();
}
