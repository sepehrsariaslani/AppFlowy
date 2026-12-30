import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';

import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Selector } from '@astryxdesign/core/Selector';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Table, proportional } from '@astryxdesign/core/Table';
import type { TableColumn } from '@astryxdesign/core/Table';
import {
  BadgeDollarSign,
  BookOpen,
  BriefcaseBusiness,
  Code2,
  Database,
  ExternalLink,
  Eye,
  FileText,
  FolderKanban,
  FolderTree,
  GraduationCap,
  KanbanSquare,
  Megaphone,
  Pencil,
  Plus,
  Rocket,
  Sparkles,
  Tag,
  Trash2,
  Users,
  UsersRound,
  type LucideIcon,
  X,
} from 'lucide-react';

export type AdminTemplateRow = {
  id: string;
  name: string;
  description: string;
  descriptionMissing: boolean;
  previewUrl: string;
  editUrl: string;
};

export type TemplateCategory = {
  id: string;
  name: string;
  icon: string;
  bg_color: string;
  description: string;
  category_type: number;
  priority: number;
};

type TemplateCategoryForm = Omit<TemplateCategory, 'id'>;

export type AdminTemplatesCopy = {
  title: string;
  description: string;
  addHint: string;
  openApp: string;
  name: string;
  descriptionColumn: string;
  actions: string;
  search: string;
  preview: string;
  edit: string;
  none: string;
  noResults: string;
  clearSearch: string;
  totalLabel: string;
  describedLabel: string;
  needsDescriptionLabel: string;
  describedGroup: string;
  needsDescriptionGroup: string;
  readOnlyHint: string;
  categoriesTitle: string;
  categoriesDescription: string;
  addCategory: string;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  categoryDescription: string;
  categoryType: string;
  categoryUseCase: string;
  categoryFeature: string;
  categoryPriority: string;
  editCategory: string;
  deleteCategory: string;
  saveCategory: string;
  cancel: string;
  confirmDeleteTitle: string;
  confirmDeleteDescription: string;
  confirmDelete: string;
  categoriesLoading: string;
  categoriesFailed: string;
  categoriesEmpty: string;
  retryCategories: string;
  categoryNameRequired: string;
  categoryDetailsRequired: string;
  iconProject: string;
  iconEngineering: string;
  iconStartups: string;
  iconSchools: string;
  iconMarketing: string;
  iconManagement: string;
  iconHumanResources: string;
  iconSales: string;
  iconTeamMeetings: string;
  iconAi: string;
  iconDocs: string;
  iconWiki: string;
  iconDatabase: string;
  iconKanban: string;
  categorySaveFailed: string;
  categoryDeleteFailed: string;
  categorySaved: string;
  categoryDeleted: string;
  categoryActions: string;
};

type AdminTemplatesProps = {
  addUrl: string;
  categoryApiUrl: string;
  canManage: boolean;
  copy: AdminTemplatesCopy;
  rows: AdminTemplateRow[];
};

export function AdminTemplates({ addUrl, categoryApiUrl, canManage, copy, rows }: AdminTemplatesProps) {
  const [query, setQuery] = useState('');
  const [categories, setCategories] = useState<TemplateCategory[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [categoriesError, setCategoriesError] = useState(false);
  const [categoryStatus, setCategoryStatus] = useState('');
  const [isCategoryDialogOpen, setCategoryDialogOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<TemplateCategory | null>(null);
  const [deletingCategory, setDeletingCategory] = useState<TemplateCategory | null>(null);
  const [categoryForm, setCategoryForm] = useState<TemplateCategoryForm>(emptyCategoryForm);
  const [categoryError, setCategoryError] = useState('');
  const [categoryBusy, setCategoryBusy] = useState(false);

  const loadCategories = useCallback(async () => {
    if (!canManage || !categoryApiUrl) return;
    setCategoriesLoading(true);
    setCategoriesError(false);
    try {
      const response = await fetch(categoryApiUrl, {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      const payload = await response.json() as { data?: { categories?: TemplateCategory[] } };
      if (!response.ok || !Array.isArray(payload.data?.categories)) throw new Error('categories unavailable');
      setCategories(payload.data.categories);
    } catch {
      setCategoriesError(true);
    } finally {
      setCategoriesLoading(false);
    }
  }, [canManage, categoryApiUrl]);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  const openNewCategory = () => {
    setEditingCategory(null);
    setCategoryForm(emptyCategoryForm);
    setCategoryError('');
    setCategoryStatus('');
    setCategoryDialogOpen(true);
  };

  const openCategoryEditor = (category: TemplateCategory) => {
    setEditingCategory(category);
    setCategoryForm({
      name: category.name,
      icon: category.icon,
      bg_color: category.bg_color,
      description: category.description,
      category_type: category.category_type,
      priority: category.priority,
    });
    setCategoryError('');
    setCategoryStatus('');
    setCategoryDialogOpen(true);
  };

  const saveCategory = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!categoryForm.name.trim()) {
      setCategoryError(copy.categoryNameRequired);
      return;
    }
    if (!categoryForm.icon || !categoryForm.bg_color.trim() || !categoryForm.description.trim()) {
      setCategoryError(copy.categoryDetailsRequired);
      return;
    }
    setCategoryBusy(true);
    setCategoryError('');
    try {
      const response = await fetch(editingCategory ? `${categoryApiUrl}/${encodeURIComponent(editingCategory.id)}` : categoryApiUrl, {
        method: editingCategory ? 'PUT' : 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'HX-Request': 'true' },
        body: JSON.stringify({ ...categoryForm, name: categoryForm.name.trim(), icon: categoryForm.icon.trim(), bg_color: categoryForm.bg_color.trim(), description: categoryForm.description.trim() }),
      });
      if (!response.ok) throw new Error('save failed');
      await response.json();
      setCategoryDialogOpen(false);
      setCategoryStatus(copy.categorySaved);
      await loadCategories();
    } catch {
      setCategoryError(copy.categorySaveFailed);
    } finally {
      setCategoryBusy(false);
    }
  };

  const confirmCategoryDelete = async () => {
    if (!deletingCategory) return;
    setCategoryBusy(true);
    setCategoryError('');
    try {
      const response = await fetch(`${categoryApiUrl}/${encodeURIComponent(deletingCategory.id)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'HX-Request': 'true' },
      });
      if (!response.ok) throw new Error('delete failed');
      setCategories((current) => current.filter((category) => category.id !== deletingCategory.id));
      setDeletingCategory(null);
      setCategoryStatus(copy.categoryDeleted);
    } catch {
      setCategoryError(copy.categoryDeleteFailed);
    } finally {
      setCategoryBusy(false);
    }
  };
  const visibleRows = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return rows;
    return rows.filter((row) => `${row.name}\n${row.description}`.toLocaleLowerCase().includes(needle));
  }, [query, rows]);
  const describedRows = visibleRows.filter((row) => !row.descriptionMissing);
  const needsDescriptionRows = visibleRows.filter((row) => row.descriptionMissing);

  const columns: TableColumn<AdminTemplateRow>[] = [
    {
      key: 'name',
      header: copy.name,
      width: proportional(1, { minWidth: 180 }),
      renderCell: (row) => <Text weight="semibold">{row.name}</Text>,
    },
    {
      key: 'description',
      header: copy.descriptionColumn,
      width: proportional(2, { minWidth: 240 }),
      renderCell: (row) => <Text color="secondary">{row.description}</Text>,
    },
    {
      key: 'id',
      header: copy.actions,
      width: proportional(1, { minWidth: 208 }),
      renderCell: (row) => (
        <HStack gap={1} wrap="wrap">
          {row.previewUrl && (
            <Button
              href={row.previewUrl}
              icon={<Eye aria-hidden="true" size={16} />}
              label={copy.preview}
              rel="noopener noreferrer"
              size="sm"
              target="_blank"
              variant="secondary"
            />
          )}
          {canManage && row.editUrl && (
            <Button
              href={row.editUrl}
              icon={<Pencil aria-hidden="true" size={16} />}
              label={copy.edit}
              rel="noopener noreferrer"
              size="sm"
              target="_blank"
              variant="ghost"
            />
          )}
        </HStack>
      ),
    },
  ];

  const categoryColumns: TableColumn<TemplateCategory>[] = [
    {
      key: 'name',
      header: copy.categoryName,
      width: proportional(1, { minWidth: 160 }),
      renderCell: (category) => (
        <HStack align="center" gap={2}>
          {(() => {
            const Icon = categoryIconComponents[category.icon] ?? Tag;
            return <Icon aria-hidden="true" size={16} />;
          })()}
          <Text weight="semibold">{category.name}</Text>
        </HStack>
      ),
    },
    {
      key: 'category_type',
      header: copy.categoryType,
      width: proportional(1, { minWidth: 120 }),
      renderCell: (category) => <Text>{category.category_type === 1 ? copy.categoryFeature : copy.categoryUseCase}</Text>,
    },
    {
      key: 'priority',
      header: copy.categoryPriority,
      width: proportional(0.5, { minWidth: 100 }),
      renderCell: (category) => <Text>{category.priority}</Text>,
    },
    {
      key: 'description',
      header: copy.categoryDescription,
      width: proportional(2, { minWidth: 220 }),
      renderCell: (category) => <Text color="secondary">{category.description}</Text>,
    },
    {
      key: 'actions',
      header: copy.categoryActions,
      width: proportional(1, { minWidth: 180 }),
      renderCell: (category) => (
        <HStack gap={1} wrap="wrap">
          <Button icon={<Pencil aria-hidden="true" size={16} />} label={copy.editCategory} onClick={() => openCategoryEditor(category)} size="sm" variant="secondary" />
          <Button icon={<Trash2 aria-hidden="true" size={16} />} label={copy.deleteCategory} onClick={() => { setDeletingCategory(category); setCategoryError(''); }} size="sm" variant="destructive" />
        </HStack>
      ),
    },
  ];

  return (
    <section aria-labelledby="admin-templates-heading" className="console-templates" data-console-section="templates">
      <VStack gap={4}>
        <div className="console-templates-header">
          <div>
            <Heading accessibilityLevel={1} id="admin-templates-heading" level={2}>{copy.title}</Heading>
            <Text color="secondary" type="body">{copy.description}</Text>
            <Text color="secondary" size="sm" type="supporting">{canManage ? copy.addHint : copy.readOnlyHint}</Text>
          </div>
          {canManage && <Button href={addUrl} icon={<ExternalLink aria-hidden="true" size={16} />} label={copy.openApp} rel="noopener noreferrer" size="md" target="_blank" variant="primary" />}
        </div>

        <div className="console-templates-search">
          <TextInput
            autoComplete="off"
            enterKeyHint="search"
            label={copy.search}
            onChange={setQuery}
            size="md"
            type="search"
            value={query}
            width="100%"
          />
          {query && <Button icon={<X aria-hidden="true" size={16} />} label={copy.clearSearch} onClick={() => setQuery('')} size="sm" variant="secondary" />}
        </div>

        {rows.length > 0 && (
          <div aria-label={copy.title} className="console-templates-metrics" role="group">
            <Card className="console-templates-metric" padding={4}>
              <VStack gap={2}>
                <Text color="secondary" type="supporting">{copy.totalLabel}</Text>
                <Heading className="console-templates-metric-value" level={2}>{rows.length}</Heading>
              </VStack>
            </Card>
            <Card className="console-templates-metric" padding={4}>
              <VStack gap={2}>
                <Text color="secondary" type="supporting">{copy.describedLabel}</Text>
                <Heading className="console-templates-metric-value" level={2}>{rows.filter((row) => !row.descriptionMissing).length}</Heading>
              </VStack>
            </Card>
            <Card className="console-templates-metric" padding={4}>
              <VStack gap={2}>
                <Text color="secondary" type="supporting">{copy.needsDescriptionLabel}</Text>
                <Heading className="console-templates-metric-value" level={2}>{rows.filter((row) => row.descriptionMissing).length}</Heading>
              </VStack>
            </Card>
          </div>
        )}

        {visibleRows.length === 0 ? (
          <EmptyState
            description={query ? undefined : canManage ? copy.addHint : copy.readOnlyHint}
            headingLevel={3}
            isCompact
            title={query ? copy.noResults : copy.none}
          />
        ) : (
          <div className="console-template-groups">
            {describedRows.length > 0 && (
              <section aria-labelledby="admin-templates-described-heading" className="console-template-group">
                <div className="console-template-group-heading">
                  <Heading id="admin-templates-described-heading" level={3}>{copy.describedGroup}</Heading>
                  <Text color="secondary" size="sm" type="supporting">{describedRows.length}</Text>
                </div>
                <Table columns={columns} data={describedRows} density="balanced" dividers="rows" hasHover idKey="id" textOverflow="wrap" />
              </section>
            )}
            {needsDescriptionRows.length > 0 && (
              <section aria-labelledby="admin-templates-needs-description-heading" className="console-template-group">
                <div className="console-template-group-heading">
                  <Heading id="admin-templates-needs-description-heading" level={3}>{copy.needsDescriptionGroup}</Heading>
                  <Text color="secondary" size="sm" type="supporting">{needsDescriptionRows.length}</Text>
                </div>
                <Table columns={columns} data={needsDescriptionRows} density="balanced" dividers="rows" hasHover idKey="id" textOverflow="wrap" />
              </section>
            )}
          </div>
        )}

        {canManage && (
          <section aria-labelledby="admin-template-categories-heading" className="console-template-categories">
            <div className="console-template-group-heading">
              <div className="console-template-category-title">
                <FolderTree aria-hidden="true" size={20} />
                <div>
                  <Heading id="admin-template-categories-heading" level={2}>{copy.categoriesTitle}</Heading>
                  <Text color="secondary" size="sm" type="supporting">{copy.categoriesDescription}</Text>
                </div>
              </div>
              <Button icon={<Plus aria-hidden="true" size={16} />} label={copy.addCategory} onClick={openNewCategory} size="md" variant="primary" />
            </div>
            {categoryStatus && <Text role="status">{categoryStatus}</Text>}
            {categoriesLoading ? (
              <Text role="status">{copy.categoriesLoading}</Text>
            ) : categoriesError ? (
              <div className="console-template-category-error" role="alert">
                <Text>{copy.categoriesFailed}</Text>
                <Button label={copy.retryCategories} onClick={() => void loadCategories()} size="sm" variant="secondary" />
              </div>
            ) : categories.length === 0 ? (
              <EmptyState description={copy.categoriesDescription} headingLevel={3} isCompact title={copy.categoriesEmpty} />
            ) : (
              <Table columns={categoryColumns} data={categories} density="balanced" dividers="rows" hasHover idKey="id" textOverflow="wrap" />
            )}
          </section>
        )}
      </VStack>

      {isCategoryDialogOpen && (
        <Dialog isOpen onOpenChange={(open) => { if (!categoryBusy) setCategoryDialogOpen(open); }} purpose="form" width={560}>
          <DialogHeader onOpenChange={(open) => { if (!categoryBusy) setCategoryDialogOpen(open); }} title={editingCategory ? copy.editCategory : copy.addCategory} />
          <form className="console-template-category-form" onSubmit={(event) => void saveCategory(event)}>
            <TextInput isRequired label={copy.categoryName} onChange={(name) => setCategoryForm((form) => ({ ...form, name }))} value={categoryForm.name} />
            <div className="console-template-category-form-grid">
              <Selector
                label={copy.categoryIcon}
                onChange={(icon) => setCategoryForm((form) => ({ ...form, icon: icon ?? '' }))}
                options={[
                  { value: 'project', label: copy.iconProject },
                  { value: 'engineering', label: copy.iconEngineering },
                  { value: 'startups', label: copy.iconStartups },
                  { value: 'schools', label: copy.iconSchools },
                  { value: 'marketing', label: copy.iconMarketing },
                  { value: 'management', label: copy.iconManagement },
                  { value: 'human-resources', label: copy.iconHumanResources },
                  { value: 'sales', label: copy.iconSales },
                  { value: 'team-meetings', label: copy.iconTeamMeetings },
                  { value: 'ai', label: copy.iconAi },
                  { value: 'docs', label: copy.iconDocs },
                  { value: 'wiki', label: copy.iconWiki },
                  { value: 'database', label: copy.iconDatabase },
                  { value: 'kanban', label: copy.iconKanban },
                ]}
                value={categoryForm.icon}
              />
              <TextInput isRequired label={copy.categoryColor} onChange={(bg_color) => setCategoryForm((form) => ({ ...form, bg_color }))} value={categoryForm.bg_color} />
              <Selector
                label={copy.categoryType}
                onChange={(value) => setCategoryForm((form) => ({ ...form, category_type: Number(value ?? 0) }))}
                options={[{ value: '0', label: copy.categoryUseCase }, { value: '1', label: copy.categoryFeature }]}
                value={String(categoryForm.category_type)}
              />
              <TextInput inputMode="numeric" label={copy.categoryPriority} onChange={(priority) => setCategoryForm((form) => ({ ...form, priority: Number.parseInt(priority, 10) || 0 }))} value={String(categoryForm.priority)} />
            </div>
            <TextArea isRequired label={copy.categoryDescription} onChange={(description) => setCategoryForm((form) => ({ ...form, description }))} rows={3} value={categoryForm.description} />
            {categoryError && <Text className="console-template-category-alert" role="alert">{categoryError}</Text>}
            <HStack className="console-template-category-dialog-actions" gap={2} justify="end">
              <Button isDisabled={categoryBusy} label={copy.cancel} onClick={() => setCategoryDialogOpen(false)} variant="ghost" />
              <Button isDisabled={categoryBusy} label={copy.saveCategory} type="submit" variant="primary" />
            </HStack>
          </form>
        </Dialog>
      )}

      {deletingCategory && (
        <Dialog isOpen onOpenChange={(open) => { if (!open && !categoryBusy) setDeletingCategory(null); }} purpose="required" width={440}>
          <DialogHeader onOpenChange={(open) => { if (!open && !categoryBusy) setDeletingCategory(null); }} subtitle={copy.confirmDeleteDescription} title={copy.confirmDeleteTitle} />
          <Text weight="semibold">{deletingCategory.name}</Text>
          {categoryError && <Text className="console-template-category-alert" role="alert">{categoryError}</Text>}
          <HStack className="console-template-category-dialog-actions" gap={2} justify="end">
            <Button isDisabled={categoryBusy} label={copy.cancel} onClick={() => setDeletingCategory(null)} variant="ghost" />
            <Button isDisabled={categoryBusy} label={copy.confirmDelete} onClick={() => void confirmCategoryDelete()} variant="destructive" />
          </HStack>
        </Dialog>
      )}
    </section>
  );
}

const emptyCategoryForm: TemplateCategoryForm = {
  name: '',
  icon: 'project',
  bg_color: '#FFF5F5',
  description: '',
  category_type: 0,
  priority: 1,
};

const categoryIconComponents: Record<string, LucideIcon> = {
  project: FolderKanban,
  engineering: Code2,
  startups: Rocket,
  schools: GraduationCap,
  marketing: Megaphone,
  management: BriefcaseBusiness,
  'human-resources': Users,
  sales: BadgeDollarSign,
  'team-meetings': UsersRound,
  ai: Sparkles,
  docs: FileText,
  wiki: BookOpen,
  database: Database,
  kanban: KanbanSquare,
};
