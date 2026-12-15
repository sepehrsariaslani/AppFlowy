'use client';

import { GroupByCategoryTemplateList, TemplateCategory, TemplateSummary } from '@/lib/interface';
import { getSearchResults } from '@/lib/templateAPI';
import { hasTemplateSlug, useTemplateSlugs } from './template-slug-context';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';

export interface TemplatesContextType {
  searchText: string;
  setSearchText: (searchText: string) => void;
  loading: boolean;
  searchError: boolean;
  categories: TemplateCategory[];
  homepageTemplates?: GroupByCategoryTemplateList;
  categoryTemplates?: TemplateSummary[];
  selectedCategoryId?: string;
  searchResults: TemplateSummary[];
}

export const TemplatesContext = createContext<TemplatesContextType | null>(null);

export const TemplatesProvider = ({
  children,
  categories,
  homepageTemplates,
  categoryTemplates,
  selectedCategoryId,
}: {
  children: React.ReactNode;
  categories: TemplateCategory[];
  homepageTemplates?: GroupByCategoryTemplateList;
  categoryTemplates?: TemplateSummary[];
  selectedCategoryId?: string;
}) => {
  const [searchText, setSearchTextValue] = useState('');
  const [settled, setSettled] = useState<{
    query: string; categoryId?: string; results: TemplateSummary[]; failed: boolean;
  }>();
  const currentSearch = searchText && settled?.query === searchText && settled.categoryId === selectedCategoryId
    ? settled
    : undefined;
  const loading = Boolean(searchText && !currentSearch);
  const searchError = currentSearch?.failed ?? false;
  const slugs = useTemplateSlugs();
  const setSearchText = (next: string) => {
    if (next === searchText) return;
    setSettled(undefined);
    setSearchTextValue(next);
  };

  // Drop templates the router would not resolve (currently: unpublished ones, which the
  // API still returns) here, once, so counts, empty states and grids all see the same list.
  const visible = useMemo(() => {
    const isLive = hasTemplateSlug(slugs);

    return {
      homepageTemplates: homepageTemplates && {
        featured_templates: homepageTemplates.featured_templates.filter(isLive),
        new_templates: homepageTemplates.new_templates.filter(isLive),
        template_groups: homepageTemplates.template_groups.map((group) => ({
          ...group,
          templates: group.templates.filter(isLive),
        })),
      },
      categoryTemplates: categoryTemplates?.filter(isLive),
      searchResults: currentSearch?.results.filter(isLive) ?? [],
    };
  }, [slugs, homepageTemplates, categoryTemplates, currentSearch]);

  useEffect(() => {
    if (!searchText) return;
    let current = true;
    const timeout = window.setTimeout(async () => {
      try {
        const results = await getSearchResults({
          name_contains: searchText,
          category_id: selectedCategoryId,
        });
        if (current) setSettled({ query: searchText, categoryId: selectedCategoryId, results, failed: false });
      } catch {
        if (current) setSettled({ query: searchText, categoryId: selectedCategoryId, results: [], failed: true });
      }
    }, 300);

    return () => {
      current = false;
      window.clearTimeout(timeout);
    };
  }, [searchText, selectedCategoryId]);

  return (
    <TemplatesContext.Provider
      value={{
        loading,
        searchError,
        searchText,
        setSearchText,
        categories,
        homepageTemplates: visible.homepageTemplates,
        searchResults: visible.searchResults,
        categoryTemplates: visible.categoryTemplates,
        selectedCategoryId,
      }}
    >
      {children}
    </TemplatesContext.Provider>
  );
};

export function useTemplatesContext() {
  const context = useContext(TemplatesContext);

  if (!context) {
    throw new Error('useTemplateContext must be used within a TemplateProvider');
  }

  return context;
}
