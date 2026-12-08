import { filterRelatedSubtableIds } from '../related-subtables';

describe('filterRelatedSubtableIds', () => {
  it('keeps every available relation field when no tab filter is supplied', () => {
    expect(filterRelatedSubtableIds(['relation-a', 'relation-b', 'relation-a'])).toEqual(['relation-a', 'relation-b']);
  });

  it('keeps the available order while limiting a tab to selected fields', () => {
    expect(filterRelatedSubtableIds(['relation-a', 'relation-b', 'relation-c'], ['relation-c', 'relation-a'])).toEqual([
      'relation-a',
      'relation-c',
    ]);
  });

  it('renders no relation subtables when the Properties tab owns every linked database tab', () => {
    expect(filterRelatedSubtableIds(['relation-a', 'relation-b'], [])).toEqual([]);
  });
});
