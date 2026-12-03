import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { searchOutlineTitles } from '@/components/app/search/title-search';
import { useAppOutline } from '@/components/app/app.hooks';
import ViewList from '@/components/app/search/ViewList';
import { defaultSearchFilters, hasSearchFilters, indexSearchOutline, matchesSearchFilters, type SearchFilters } from './search-filters';

function TitleMatch ({
  onClose,
  searchValue,
  filters = defaultSearchFilters,
}: {
  onClose: () => void;
  searchValue: string;
  filters?: SearchFilters;
}) {
  const outline = useAppOutline();
  const { t } = useTranslation();

  const views = useMemo(() => {
    if (!outline) return [];
    const index = indexSearchOutline(outline);
    const candidates = !searchValue.trim() && hasSearchFilters(filters) ? [...index.pages.values()] : searchOutlineTitles(outline, searchValue);
    return candidates.filter(view => matchesSearchFilters(view, filters, index));
  }, [outline, searchValue, filters]);

  return (
    <ViewList
      loading={false}
      views={views}
      title={t('navigationSearch.title')}
      query={searchValue}
      selectionKey={JSON.stringify([searchValue, filters])}
      onClose={onClose}
    />
  );
}

export default TitleMatch;