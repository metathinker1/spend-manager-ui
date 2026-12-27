// Initialize defaults from the transactions: preview, select, apply (unit 2 FD §2, FR-3.7).
import {
  Badge,
  Button,
  Checkbox,
  Group,
  Loader,
  Modal,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { useState } from 'react';
import { ApiError, type Category, type PayeeDefaultProposal } from '../../api/client';
import { useApplyInitialization, useInitializePreview } from '../../api/hooks';
import { QueryErrorPanel } from '../../app/QueryErrorPanel';
import { notifyCatalog } from '../catalog/catalogNotifications';
import { categoryNames, initialSelection, initializeMessage } from './payeeRules';

interface Props {
  opened: boolean;
  categoriesById: ReadonlyMap<number, Category>;
  onClose: () => void;
}

export function InitializePanel({ opened, categoriesById, onClose }: Props) {
  return (
    <Modal opened={opened} onClose={onClose} title="Initialize from transactions" size="xl">
      {opened && <PanelBody categoriesById={categoriesById} onClose={onClose} />}
    </Modal>
  );
}

function PanelBody({ categoriesById, onClose }: Omit<Props, 'opened'>) {
  const preview = useInitializePreview(true);
  const apply = useApplyInitialization();
  // R5: seeded once from the first preview that arrives.
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [error, setError] = useState<string>();

  if (preview.isPending) return <Loader aria-label="Loading" />;
  if (preview.error) {
    return <QueryErrorPanel error={preview.error} onRetry={() => void preview.refetch()} />;
  }

  const { proposals, new_count, changed_count, unchanged_count } = preview.data;
  const chosen = selected ?? initialSelection(proposals);
  const newOnes = proposals.filter((p) => p.status === 'new');
  const changed = proposals.filter((p) => p.status === 'changed');

  const setKeys = (keys: string[], on: boolean) => {
    const next = new Set(chosen);
    for (const key of keys) {
      if (on) next.add(key);
      else next.delete(key);
    }
    setSelected(next);
  };

  const submit = async () => {
    setError(undefined);
    try {
      const result = await apply.mutateAsync([...chosen]);
      notifyCatalog(initializeMessage(result));
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : String(err));
    }
  };

  return (
    <Stack gap="md">
      <Text size="sm" data-testid="payee-init-summary">
        {new_count} new · {changed_count} changed · {unchanged_count} already up to date
      </Text>
      {proposals.length === 0 ? (
        <Text c="dimmed" data-testid="payee-init-empty">
          Defaults are up to date with your transactions.
        </Text>
      ) : (
        <>
          <ProposalSection
            title="New"
            kind="new"
            proposals={newOnes}
            chosen={chosen}
            categoriesById={categoriesById}
            onToggle={setKeys}
          />
          <ProposalSection
            title="Changed"
            kind="changed"
            proposals={changed}
            chosen={chosen}
            categoriesById={categoriesById}
            onToggle={setKeys}
          />
        </>
      )}
      {error && (
        <Text size="sm" c="red" role="alert" data-testid="payee-init-error">
          {error}
        </Text>
      )}
      <Group justify="flex-end" gap="xs">
        <Button variant="default" onClick={onClose} disabled={apply.isPending}>
          Cancel
        </Button>
        {proposals.length > 0 && (
          <Button
            onClick={() => void submit()}
            loading={apply.isPending}
            disabled={chosen.size === 0}
            data-testid="payee-init-apply"
          >
            Apply {chosen.size} selected
          </Button>
        )}
      </Group>
    </Stack>
  );
}

interface SectionProps {
  title: string;
  kind: 'new' | 'changed';
  proposals: PayeeDefaultProposal[];
  chosen: ReadonlySet<string>;
  categoriesById: ReadonlyMap<number, Category>;
  onToggle: (keys: string[], on: boolean) => void;
}

function ProposalSection({
  title,
  kind,
  proposals,
  chosen,
  categoriesById,
  onToggle,
}: SectionProps) {
  if (proposals.length === 0) return null;
  const keys = proposals.map((p) => p.payee_key);
  const count = keys.filter((k) => chosen.has(k)).length;
  return (
    <Stack gap={4} data-testid={`payee-init-${kind}`}>
      <Group gap="sm">
        <Checkbox
          aria-label={`Select all ${title.toLowerCase()}`}
          checked={count === keys.length}
          indeterminate={count > 0 && count < keys.length}
          onChange={(event) => onToggle(keys, event.currentTarget.checked)}
        />
        <Title order={5}>
          {title} ({proposals.length})
        </Title>
      </Group>
      <Table.ScrollContainer minWidth={600} mah={320}>
        <Table verticalSpacing={4} stickyHeader>
          <Table.Thead>
            <Table.Tr>
              <Table.Th w={40} />
              <Table.Th>Payee</Table.Th>
              {kind === 'changed' && <Table.Th>Current</Table.Th>}
              <Table.Th>Proposed</Table.Th>
              <Table.Th ta="right">Lines</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {proposals.map((p) => (
              <Table.Tr key={p.payee_key} data-testid={`payee-proposal-${p.payee_key}`}>
                <Table.Td>
                  <Checkbox
                    aria-label={`Select ${p.display_name}`}
                    checked={chosen.has(p.payee_key)}
                    onChange={(event) => onToggle([p.payee_key], event.currentTarget.checked)}
                  />
                </Table.Td>
                <Table.Td>
                  <Text size="sm">{p.display_name}</Text>
                  <Text size="xs" c="dimmed">
                    {p.payee_key}
                  </Text>
                </Table.Td>
                {kind === 'changed' && (
                  <Table.Td>{categoryNames(p.current_category_ids, categoriesById)}</Table.Td>
                )}
                <Table.Td>
                  {categoryNames(p.proposed_category_ids, categoriesById)}
                  {p.has_splits && (
                    <Badge ml={6} size="xs" variant="outline" tt="none">
                      splits
                    </Badge>
                  )}
                </Table.Td>
                <Table.Td ta="right">{p.categorized_line_count}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </Stack>
  );
}
