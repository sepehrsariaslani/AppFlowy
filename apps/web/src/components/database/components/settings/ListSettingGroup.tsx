import { useTranslation } from 'react-i18next';

import {
  useClearGroupByFieldDispatch,
  useGroupByFieldDispatch,
  useSetListGroupVisibilityDispatch,
  useToggleListHideEmptyGroups,
  useUpdateDateGroupConditionDispatch,
} from '@/application/database-yjs';
import { useUpdateNumberGroupConfigurationDispatch } from '@/application/database-yjs/dispatch';
import { DatabaseViewLayout } from '@/application/types';
import {
  DatabaseSettingGroup,
  useDatabaseSettingGrouping,
  useGroupableProperties,
} from '@/components/database/components/settings/GridSettingGroup';
import { useListGrouping } from '@/components/database/list/ListGroupingContext';
import { useListDisplaySettings } from '@/components/database/list/useListDisplaySettings';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { Switch } from '@/components/ui/switch';

function ListSettingGroup() {
  const { t } = useTranslation();
  const { showIcon, showCover, editableIcon, editableCover, setShowIcon, setShowCover } = useListDisplaySettings();
  const grouping = useListGrouping();
  const groupBy = useGroupByFieldDispatch();
  const clearGrouping = useClearGroupByFieldDispatch();
  const toggleHideEmpty = useToggleListHideEmptyGroups();
  const setVisibility = useSetListGroupVisibilityDispatch(grouping.groupId, grouping.fieldId);
  const updateDateCondition = useUpdateDateGroupConditionDispatch();
  const updateNumberConfiguration = useUpdateNumberGroupConfigurationDispatch();
  const properties = useGroupableProperties();
  const settingGrouping = useDatabaseSettingGrouping(grouping);

  return (
    <>
      <DropdownMenuItem
        role='menuitemcheckbox'
        aria-checked={showIcon}
        data-testid='list-settings-show-icon'
        disabled={!editableIcon}
        onSelect={(event) => {
          event.preventDefault();
          setShowIcon(!showIcon);
        }}
      >
        <span>{t('list.showPageIcons')}</span>
        <Switch
          aria-hidden
          checked={showIcon}
          className='pointer-events-none ml-auto rtl:ml-0 rtl:mr-auto'
          disabled={!editableIcon}
          tabIndex={-1}
        />
      </DropdownMenuItem>
      <DropdownMenuItem
        role='menuitemcheckbox'
        aria-checked={showCover}
        data-testid='list-settings-show-cover'
        disabled={!editableCover}
        onSelect={(event) => {
          event.preventDefault();
          setShowCover(!showCover);
        }}
      >
        <span>{t('list.showPageCovers')}</span>
        <Switch
          aria-hidden
          checked={showCover}
          className='pointer-events-none ml-auto rtl:ml-0 rtl:mr-auto'
          disabled={!editableCover}
          tabIndex={-1}
        />
      </DropdownMenuItem>
      <DatabaseSettingGroup
        clearGrouping={clearGrouping}
        groupBy={groupBy}
        grouping={settingGrouping}
        layout={DatabaseViewLayout.List}
        properties={properties}
        setVisibility={setVisibility}
        testIdPrefix='list'
        toggleHideEmpty={toggleHideEmpty}
        updateDateCondition={updateDateCondition}
        updateNumberConfiguration={updateNumberConfiguration}
      />
    </>
  );
}

export default ListSettingGroup;
