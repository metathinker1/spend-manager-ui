// Categories & Tags (unit 5 Functional Design §3.1, FR-C1–C6, FR-T3).
import {
  Button,
  Checkbox,
  Group,
  Loader,
  Stack,
  Tabs,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { ApiError, type Category, type Tag } from '../../api/client';
import {
  useCategories,
  useDeleteCategory,
  useDeleteTag,
  useTags,
  useUpdateCategory,
} from '../../api/hooks';
import { notifyCatalog } from './catalogNotifications';
import {
  deleteCategoryMessage,
  deleteTagMessage,
  filterTags,
  groupCategories,
} from './catalogRules';
import { CategoryDialog, type CategoryDialogMode } from './CategoryDialog';
import { CategoryTable } from './CategoryTable';
import { ConfirmDeleteDialog } from './ConfirmDeleteDialog';
import { TagDialog } from './TagDialog';
import { TagTable } from './TagTable';

type Pending = { kind: 'category'; item: Category } | { kind: 'tag'; item: Tag };

const detailOf = (error: unknown) => (error instanceof ApiError ? error.detail : String(error));

export default function CatalogPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') === 'tags' ? 'tags' : 'categories';
  const categories = useCategories();
  const tags = useTags();

  const [categorySearch, setCategorySearch] = useState('');
  const [tagSearch, setTagSearch] = useState('');
  const [showHidden, setShowHidden] = useState(false);
  const [categoryDialog, setCategoryDialog] = useState<CategoryDialogMode | null>(null);
  const [dialogKey, setDialogKey] = useState(0);
  const [renamingTag, setRenamingTag] = useState<Tag | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Pending | null>(null);
  const [deleteError, setDeleteError] = useState<string>();

  const updateCategory = useUpdateCategory();
  const deleteCategory = useDeleteCategory();
  const deleteTag = useDeleteTag();

  const allCategories = categories.data ?? [];
  const allTags = tags.data ?? [];
  const hiddenCount = allCategories.filter((c) => c.is_hidden).length;
  const groups = groupCategories(allCategories, showHidden, categorySearch);
  const shownTags = filterTags(allTags, tagSearch);

  const openCategoryDialog = (mode: CategoryDialogMode) => {
    setDialogKey((k) => k + 1);
    setCategoryDialog(mode);
  };

  const toggleHidden = async (category: Category) => {
    const hide = !category.is_hidden;
    try {
      await updateCategory.mutateAsync({ id: category.id, update: { is_hidden: hide } });
      notifyCatalog(`Category '${category.name}' ${hide ? 'hidden' : 'shown'}`);
    } catch (error) {
      notifyCatalog(
        `Couldn't ${hide ? 'hide' : 'unhide'} '${category.name}': ${detailOf(error)}`,
        true,
      );
    }
  };

  const askDelete = (pending: Pending) => {
    setDeleteError(undefined);
    setPendingDelete(pending);
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const { kind, item } = pendingDelete;
    try {
      if (kind === 'category') await deleteCategory.mutateAsync(item.id);
      else await deleteTag.mutateAsync(item.id);
      setPendingDelete(null);
      notifyCatalog(`${kind === 'category' ? 'Category' : 'Tag'} '${item.name}' deleted`);
    } catch (error) {
      setDeleteError(detailOf(error));
    }
  };

  const loading = tab === 'categories' ? categories.isPending : tags.isPending;
  const loadError = tab === 'categories' ? categories.error : tags.error;

  return (
    <Stack gap="md">
      <Title order={2}>Categories &amp; Tags</Title>
      <Tabs
        value={tab}
        onChange={(next) =>
          setSearchParams(next === 'tags' ? { tab: 'tags' } : {}, { replace: true })
        }
      >
        <Tabs.List>
          <Tabs.Tab value="categories">Categories</Tabs.Tab>
          <Tabs.Tab value="tags">Tags</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="categories" pt="md">
          <Stack gap="sm">
            <Group justify="space-between" wrap="wrap">
              <Group gap="md" wrap="wrap">
                <TextInput
                  size="sm"
                  aria-label="Search categories"
                  placeholder="Search"
                  value={categorySearch}
                  onChange={(event) => setCategorySearch(event.currentTarget.value)}
                />
                <Checkbox
                  label={`Show hidden (${hiddenCount})`}
                  checked={showHidden}
                  onChange={(event) => setShowHidden(event.currentTarget.checked)}
                />
              </Group>
              <Button onClick={() => openCategoryDialog({ kind: 'create' })}>+ New category</Button>
            </Group>
            {loading ? (
              <Loader aria-label="Loading" />
            ) : loadError ? (
              <Text c="red">{detailOf(loadError)}</Text>
            ) : groups.length === 0 ? (
              <Text c="dimmed">
                {allCategories.length ? 'No matching categories' : 'No categories'}
              </Text>
            ) : (
              <CategoryTable
                groups={groups}
                onRename={(category) => openCategoryDialog({ kind: 'rename', category })}
                onToggleHidden={(category) => void toggleHidden(category)}
                onDelete={(item) => askDelete({ kind: 'category', item })}
                busyId={updateCategory.isPending ? updateCategory.variables.id : undefined}
              />
            )}
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="tags" pt="md">
          <Stack gap="sm">
            <TextInput
              size="sm"
              w={240}
              aria-label="Search tags"
              placeholder="Search"
              value={tagSearch}
              onChange={(event) => setTagSearch(event.currentTarget.value)}
            />
            {loading ? (
              <Loader aria-label="Loading" />
            ) : loadError ? (
              <Text c="red">{detailOf(loadError)}</Text>
            ) : shownTags.length === 0 ? (
              <Text c="dimmed">
                {allTags.length
                  ? 'No matching tags'
                  : 'No tags yet — add tags while editing a transaction'}
              </Text>
            ) : (
              <TagTable
                tags={shownTags}
                onRename={setRenamingTag}
                onDelete={(item) => askDelete({ kind: 'tag', item })}
              />
            )}
          </Stack>
        </Tabs.Panel>
      </Tabs>

      <CategoryDialog
        key={dialogKey}
        mode={categoryDialog}
        categories={allCategories}
        onClose={() => setCategoryDialog(null)}
        onSaved={(category, created) => {
          setCategoryDialog(null);
          notifyCatalog(`Category '${category.name}' ${created ? 'created' : 'renamed'}`);
        }}
      />
      <TagDialog
        key={renamingTag?.id ?? 'none'}
        tag={renamingTag}
        tags={allTags}
        onClose={() => setRenamingTag(null)}
        onSaved={(tag) => {
          setRenamingTag(null);
          notifyCatalog(`Tag '${tag.name}' renamed`);
        }}
      />
      <ConfirmDeleteDialog
        opened={pendingDelete !== null}
        title={pendingDelete?.kind === 'tag' ? 'Delete tag' : 'Delete category'}
        message={
          pendingDelete === null
            ? ''
            : pendingDelete.kind === 'tag'
              ? deleteTagMessage(pendingDelete.item)
              : deleteCategoryMessage(pendingDelete.item)
        }
        busy={deleteCategory.isPending || deleteTag.isPending}
        error={deleteError}
        onConfirm={() => void confirmDelete()}
        onClose={() => setPendingDelete(null)}
      />
    </Stack>
  );
}
