import { Problem } from './security.js';

export const PUBLICATION_PAGE_SIZE=50;

export function publicationCursor(value,max) {
  if (value===undefined) return null;
  if (typeof value!=='string' || !/^[1-9]\d{0,18}$/.test(value) || BigInt(value)>max)
    throw new Problem(400,'invalid_worker');
  return value;
}

export function publicationPage(rows,key) {
  const events=rows.slice(0,PUBLICATION_PAGE_SIZE);
  return {events,nextCursor:rows.length>PUBLICATION_PAGE_SIZE ? String(events.at(-1)[key]) : null};
}
