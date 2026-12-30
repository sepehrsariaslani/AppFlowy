import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';

import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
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

type TemplateCreator = {
  id: string;
  name: string;
  avatar_url: string;
  account_links: Array<{ link_type: string; url: string }>;
  number_of_templates: number;
};

type TemplateDetails = {
  view_id: string;
  name: string;
  description: string;
  about: string;
  view_url: string;
  categories: Array<{ id: string }>;
  creator: { id: string };
  is_new_template: boolean;
  is_featured: boolean;
  related_templates: Array<{ view_id: string }>;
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
  editMetadata: string;
  templateAbout: string;
  templateViewUrl: string;
  templateCategories: string;
  templateCreator: string;
  templateNew: string;
  templateFeatured: string;
  templateRelated: string;
  templateRelatedHelp: string;
  templateLoading: string;
  templateLoadFailed: string;
  saveTemplate: string;
  templateSaved: string;
  templateSaveFailed: string;
  deleteTemplate: string;
  templateDeleteTitle: string;
  templateDeleteDescription: string;
  templateDeleted: string;
  templateDeleteFailed: string;
  creatorsTitle: string;
  creatorsDescription: string;
  addCreator: string;
  creatorName: string;
  creatorAvatar: string;
  creatorLinks: string;
  creatorLinksHelp: string;
  editCreator: string;
  saveCreator: string;
  creatorsLoading: string;
  creatorsFailed: string;
  creatorsEmpty: string;
  creatorNameRequired: string;
  creatorLinksInvalid: string;
  creatorSaved: string;
  creatorSaveFailed: string;
  creatorCount: string;
  creatorIdRequired: string;
};

type AdminTemplatesProps = {
  addUrl: string;
  categoryApiUrl: string;
  templateApiUrl?: string;
  creatorApiUrl?: string;
  canManage: boolean;
  copy: AdminTemplatesCopy;
  rows: AdminTemplateRow[];
};

export function AdminTemplates({ addUrl, categoryApiUrl, templateApiUrl = '', creatorApiUrl = '', canManage, copy, rows }: AdminTemplatesProps) {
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
  const [creators, setCreators] = useState<TemplateCreator[]>([]);
  const [creatorsLoading, setCreatorsLoading] = useState(false);
  const [creatorsError, setCreatorsError] = useState(false);
  const [creatorStatus, setCreatorStatus] = useState('');
  const [creatorDialogOpen, setCreatorDialogOpen] = useState(false);
  const [editingCreator, setEditingCreator] = useState<TemplateCreator | null>(null);
  const [creatorForm, setCreatorForm] = useState({ name: '', avatar_url: '', links: '' });
  const [creatorError, setCreatorError] = useState('');
  const [creatorBusy, setCreatorBusy] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<TemplateDetails | null>(null);
  const [templateForm, setTemplateForm] = useState({ name: '', description: '', about: '', view_url: '', category_ids: [] as string[], creator_id: '', is_new_template: false, is_featured: false, related_view_ids: '' });
  const [templateLoading, setTemplateLoading] = useState(false);
  const [templateBusy, setTemplateBusy] = useState(false);
  const [templateError, setTemplateError] = useState('');
  const [templateStatus, setTemplateStatus] = useState('');
  const [deletingTemplate, setDeletingTemplate] = useState<AdminTemplateRow | null>(null);
  const [deletedTemplateIds, setDeletedTemplateIds] = useState<string[]>([]);
  const [updatedTemplateRows, setUpdatedTemplateRows] = useState<Record<string, Partial<AdminTemplateRow>>>({});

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
  const loadCreators = useCallback(async () => {
    if (!canManage || !creatorApiUrl) return;
    setCreatorsLoading(true);
    setCreatorsError(false);
    try {
      const response = await fetch(creatorApiUrl, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
      const payload = await response.json() as { data?: { creators?: TemplateCreator[] } };
      if (!response.ok || !Array.isArray(payload.data?.creators)) throw new Error('creators unavailable');
      setCreators(payload.data.creators);
    } catch {
      setCreatorsError(true);
    } finally {
      setCreatorsLoading(false);
    }
  }, [canManage, creatorApiUrl]);

  useEffect(() => {
    void loadCreators();
  }, [loadCreators]);

  const openNewCreator = () => {
    setEditingCreator(null);
    setCreatorForm({ name: '', avatar_url: '', links: '' });
    setCreatorError('');
    setCreatorDialogOpen(true);
  };

  const openCreatorEditor = (creator: TemplateCreator) => {
    setEditingCreator(creator);
    setCreatorForm({
      name: creator.name,
      avatar_url: creator.avatar_url,
      links: creator.account_links.map((link) => `${link.link_type}|${link.url}`).join('\n'),
    });
    setCreatorError('');
    setCreatorDialogOpen(true);
  };

  const saveCreator = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const account_links = creatorForm.links.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
      const separator = line.indexOf('|');
      return separator < 1 ? null : { link_type: line.slice(0, separator).trim(), url: line.slice(separator + 1).trim() };
    });
    if (!creatorForm.name.trim()) {
      setCreatorError(copy.creatorNameRequired);
      return;
    }
    if (account_links.some((link) => !link?.link_type || !link.url)) {
      setCreatorError(copy.creatorLinksInvalid);
      return;
    }
    setCreatorBusy(true);
    setCreatorError('');
    try {
      const response = await fetch(editingCreator ? `${creatorApiUrl}/${encodeURIComponent(editingCreator.id)}` : creatorApiUrl, {
        method: editingCreator ? 'PUT' : 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'HX-Request': 'true' },
        body: JSON.stringify({ name: creatorForm.name.trim(), avatar_url: creatorForm.avatar_url.trim(), account_links }),
      });
      if (!response.ok) throw new Error('save failed');
      await response.json();
      setCreatorDialogOpen(false);
      setCreatorStatus(copy.creatorSaved);
      await loadCreators();
    } catch {
      setCreatorError(copy.creatorSaveFailed);
    } finally {
      setCreatorBusy(false);
    }
  };

  const openTemplateEditor = async (row: AdminTemplateRow) => {
    if (!templateApiUrl) return;
    setTemplateLoading(true);
    setTemplateError('');
    setTemplateStatus('');
    setEditingTemplate(null);
    try {
      const response = await fetch(`${templateApiUrl}/${encodeURIComponent(row.id)}`, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
      const payload = await response.json() as { data?: { template?: TemplateDetails } };
      const template = payload.data?.template;
      if (!response.ok || !template) throw new Error('template unavailable');
      setEditingTemplate(template);
      setTemplateForm({
        name: template.name,
        description: template.description,
        about: template.about,
        view_url: template.view_url,
        category_ids: template.categories.map((category) => category.id),
        creator_id: template.creator.id,
        is_new_template: template.is_new_template,
        is_featured: template.is_featured,
        related_view_ids: template.related_templates.map((related) => related.view_id).join('\n'),
      });
    } catch {
      setTemplateError(copy.templateLoadFailed);
    } finally {
      setTemplateLoading(false);
    }
  };

  const saveTemplate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingTemplate) return;
    if (!templateForm.creator_id) {
      setTemplateError(copy.creatorIdRequired);
      return;
    }
    setTemplateBusy(true);
    setTemplateError('');
    try {
      const related_view_ids = templateForm.related_view_ids.split(/[\r\n,]+/).map((id) => id.trim()).filter(Boolean);
      const response = await fetch(`${templateApiUrl}/${encodeURIComponent(editingTemplate.view_id)}`, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'HX-Request': 'true' },
        body: JSON.stringify({ ...templateForm, name: templateForm.name.trim(), description: templateForm.description.trim(), about: templateForm.about.trim(), view_url: templateForm.view_url.trim(), related_view_ids }),
      });
      if (!response.ok) throw new Error('save failed');
      await response.json();
      setUpdatedTemplateRows((current) => ({
        ...current,
        [editingTemplate.view_id]: {
          name: templateForm.name.trim(),
          description: templateForm.description.trim(),
          descriptionMissing: !templateForm.description.trim(),
        },
      }));
      setEditingTemplate(null);
      setTemplateStatus(copy.templateSaved);
    } catch {
      setTemplateError(copy.templateSaveFailed);
    } finally {
      setTemplateBusy(false);
    }
  };

  const confirmTemplateDelete = async () => {
    if (!deletingTemplate) return;
    setTemplateBusy(true);
    setTemplateError('');
    try {
      const response = await fetch(`${templateApiUrl}/${encodeURIComponent(deletingTemplate.id)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'HX-Request': 'true' },
      });
      if (!response.ok) throw new Error('delete failed');
      setDeletedTemplateIds((current) => [...current, deletingTemplate.id]);
      setDeletingTemplate(null);
      setTemplateStatus(copy.templateDeleted);
    } catch {
      setTemplateError(copy.templateDeleteFailed);
    } finally {
      setTemplateBusy(false);
    }
  };

  const currentRows = useMemo(() => rows
      .filter((row) => !deletedTemplateIds.includes(row.id))
      .map((row) => ({ ...row, ...updatedTemplateRows[row.id] })), [deletedTemplateIds, rows, updatedTemplateRows]);
  const visibleRows = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return currentRows.filter((row) => !needle || `${row.name}\n${row.description}`.toLocaleLowerCase().includes(needle));
  }, [currentRows, query]);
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
          {canManage && templateApiUrl && (
            <Button icon={<Pencil aria-hidden="true" size={16} />} label={copy.editMetadata} onClick={() => void openTemplateEditor(row)} size="sm" variant="secondary" />
          )}
          {canManage && templateApiUrl && (
            <Button icon={<Trash2 aria-hidden="true" size={16} />} label={copy.deleteTemplate} onClick={() => { setDeletingTemplate(row); setTemplateError(''); }} size="sm" variant="destructive" />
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

  const creatorColumns: TableColumn<TemplateCreator>[] = [
    {
      key: 'name',
      header: copy.creatorName,
      width: proportional(1, { minWidth: 180 }),
      renderCell: (creator) => <Text weight="semibold">{creator.name}</Text>,
    },
    {
      key: 'number_of_templates',
      header: copy.creatorCount,
      width: proportional(0.5, { minWidth: 120 }),
      renderCell: (creator) => <Text>{creator.number_of_templates}</Text>,
    },
    {
      key: 'actions',
      header: copy.categoryActions,
      width: proportional(0.5, { minWidth: 140 }),
      renderCell: (creator) => (
        <Button icon={<Pencil aria-hidden="true" size={16} />} label={copy.editCreator} onClick={() => openCreatorEditor(creator)} size="sm" variant="secondary" />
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
        {templateStatus && <Text role="status">{templateStatus}</Text>}
        {templateError && !editingTemplate && !deletingTemplate && <Text role="alert">{templateError}</Text>}
        {templateLoading && <Text role="status">{copy.templateLoading}</Text>}

        {currentRows.length > 0 && (
          <div aria-label={copy.title} className="console-templates-metrics" role="group">
            <Card className="console-templates-metric" padding={4}>
              <VStack gap={2}>
                <Text color="secondary" type="supporting">{copy.totalLabel}</Text>
                <Heading className="console-templates-metric-value" level={2}>{currentRows.length}</Heading>
              </VStack>
            </Card>
            <Card className="console-templates-metric" padding={4}>
              <VStack gap={2}>
                <Text color="secondary" type="supporting">{copy.describedLabel}</Text>
                <Heading className="console-templates-metric-value" level={2}>{currentRows.filter((row) => !row.descriptionMissing).length}</Heading>
              </VStack>
            </Card>
            <Card className="console-templates-metric" padding={4}>
              <VStack gap={2}>
                <Text color="secondary" type="supporting">{copy.needsDescriptionLabel}</Text>
                <Heading className="console-templates-metric-value" level={2}>{currentRows.filter((row) => row.descriptionMissing).length}</Heading>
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
          <section aria-labelledby="admin-template-creators-heading" className="console-template-categories">
            <div className="console-template-group-heading">
              <div className="console-template-category-title">
                <UsersRound aria-hidden="true" size={20} />
                <div>
                  <Heading id="admin-template-creators-heading" level={2}>{copy.creatorsTitle}</Heading>
                  <Text color="secondary" size="sm" type="supporting">{copy.creatorsDescription}</Text>
                </div>
              </div>
              <Button icon={<Plus aria-hidden="true" size={16} />} label={copy.addCreator} onClick={openNewCreator} size="md" variant="primary" />
            </div>
            {creatorStatus && <Text role="status">{creatorStatus}</Text>}
            {creatorsLoading ? (
              <Text role="status">{copy.creatorsLoading}</Text>
            ) : creatorsError ? (
              <div className="console-template-category-error" role="alert">
                <Text>{copy.creatorsFailed}</Text>
                <Button label={copy.retryCategories} onClick={() => void loadCreators()} size="sm" variant="secondary" />
              </div>
            ) : creators.length === 0 ? (
              <EmptyState description={copy.creatorsDescription} headingLevel={3} isCompact title={copy.creatorsEmpty} />
            ) : (
              <Table columns={creatorColumns} data={creators} density="balanced" dividers="rows" hasHover idKey="id" textOverflow="wrap" />
            )}
          </section>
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

      {creatorDialogOpen && (
        <Dialog isOpen onOpenChange={(open) => { if (!creatorBusy) setCreatorDialogOpen(open); }} purpose="form" width={560}>
          <DialogHeader onOpenChange={(open) => { if (!creatorBusy) setCreatorDialogOpen(open); }} title={editingCreator ? copy.editCreator : copy.addCreator} />
          <form className="console-template-category-form" onSubmit={(event) => void saveCreator(event)}>
            <TextInput isRequired label={copy.creatorName} onChange={(name) => setCreatorForm((form) => ({ ...form, name }))} value={creatorForm.name} />
            <TextInput label={copy.creatorAvatar} onChange={(avatar_url) => setCreatorForm((form) => ({ ...form, avatar_url }))} value={creatorForm.avatar_url} />
            <TextArea description={copy.creatorLinksHelp} label={copy.creatorLinks} onChange={(links) => setCreatorForm((form) => ({ ...form, links }))} rows={4} value={creatorForm.links} />
            {creatorError && <Text className="console-template-category-alert" role="alert">{creatorError}</Text>}
            <HStack className="console-template-category-dialog-actions" gap={2} justify="end">
              <Button isDisabled={creatorBusy} label={copy.cancel} onClick={() => setCreatorDialogOpen(false)} variant="ghost" />
              <Button isDisabled={creatorBusy} label={copy.saveCreator} type="submit" variant="primary" />
            </HStack>
          </form>
        </Dialog>
      )}

      {editingTemplate && (
        <Dialog isOpen onOpenChange={(open) => { if (!templateBusy) setEditingTemplate(open ? editingTemplate : null); }} purpose="form" width={720}>
          <DialogHeader onOpenChange={(open) => { if (!templateBusy) setEditingTemplate(open ? editingTemplate : null); }} title={copy.editMetadata} />
          <form className="console-template-category-form" onSubmit={(event) => void saveTemplate(event)}>
            <TextInput isRequired label={copy.name} onChange={(name) => setTemplateForm((form) => ({ ...form, name }))} value={templateForm.name} />
            <TextArea label={copy.descriptionColumn} onChange={(description) => setTemplateForm((form) => ({ ...form, description }))} rows={3} value={templateForm.description} />
            <TextArea label={copy.templateAbout} onChange={(about) => setTemplateForm((form) => ({ ...form, about }))} rows={5} value={templateForm.about} />
            <TextInput isRequired label={copy.templateViewUrl} onChange={(view_url) => setTemplateForm((form) => ({ ...form, view_url }))} value={templateForm.view_url} />
            <Selector
              label={copy.templateCreator}
              onChange={(creator_id) => setTemplateForm((form) => ({ ...form, creator_id: creator_id ?? '' }))}
              options={creators.map((creator) => ({ value: creator.id, label: creator.name }))}
              value={templateForm.creator_id}
            />
            <div className="console-template-category-form-grid">
              <CheckboxInput label={copy.templateNew} onChange={(is_new_template) => setTemplateForm((form) => ({ ...form, is_new_template }))} value={templateForm.is_new_template} />
              <CheckboxInput label={copy.templateFeatured} onChange={(is_featured) => setTemplateForm((form) => ({ ...form, is_featured }))} value={templateForm.is_featured} />
            </div>
            <div>
              <Text weight="semibold">{copy.templateCategories}</Text>
              <div className="console-template-category-form-grid">
                {categories.map((category) => (
                  <CheckboxInput
                    key={category.id}
                    label={category.name}
                    onChange={(checked) => setTemplateForm((form) => ({ ...form, category_ids: checked ? [...form.category_ids, category.id] : form.category_ids.filter((id) => id !== category.id) }))}
                    value={templateForm.category_ids.includes(category.id)}
                  />
                ))}
              </div>
            </div>
            <TextArea description={copy.templateRelatedHelp} label={copy.templateRelated} onChange={(related_view_ids) => setTemplateForm((form) => ({ ...form, related_view_ids }))} rows={3} value={templateForm.related_view_ids} />
            {templateError && <Text className="console-template-category-alert" role="alert">{templateError}</Text>}
            <HStack className="console-template-category-dialog-actions" gap={2} justify="end">
              <Button isDisabled={templateBusy} label={copy.cancel} onClick={() => setEditingTemplate(null)} variant="ghost" />
              <Button isDisabled={templateBusy} label={copy.saveTemplate} type="submit" variant="primary" />
            </HStack>
          </form>
        </Dialog>
      )}

      {deletingTemplate && (
        <Dialog isOpen onOpenChange={(open) => { if (!open && !templateBusy) setDeletingTemplate(null); }} purpose="required" width={440}>
          <DialogHeader onOpenChange={(open) => { if (!open && !templateBusy) setDeletingTemplate(null); }} subtitle={copy.templateDeleteDescription} title={copy.templateDeleteTitle} />
          <Text weight="semibold">{deletingTemplate.name}</Text>
          {templateError && <Text className="console-template-category-alert" role="alert">{templateError}</Text>}
          <HStack className="console-template-category-dialog-actions" gap={2} justify="end">
            <Button isDisabled={templateBusy} label={copy.cancel} onClick={() => setDeletingTemplate(null)} variant="ghost" />
            <Button isDisabled={templateBusy} label={copy.confirmDelete} onClick={() => void confirmTemplateDelete()} variant="destructive" />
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
