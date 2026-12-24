import { Badge, Button, Group, Table, Text } from '@mantine/core';
import type { Category, PayeeDefault } from '../../api/client';
import { categoriesOf, formatUpdated, KIND_LABELS, kindOf } from './payeeRules';

interface Props {
  entries: PayeeDefault[];
  categoriesById: ReadonlyMap<number, Category>;
  onEdit: (entry: PayeeDefault) => void;
  onDelete: (entry: PayeeDefault) => void;
}

/** Stored payees with their default categories (unit 2 FD §2, FR-3.2, FR-5.2). */
export function PayeeTable({ entries, categoriesById, onEdit, onDelete }: Props) {
  return (
    <Table.ScrollContainer minWidth={720}>
      <Table highlightOnHover verticalSpacing={6} data-testid="payee-table">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Payee</Table.Th>
            <Table.Th>Default categories</Table.Th>
            <Table.Th>Kind</Table.Th>
            <Table.Th>Updated</Table.Th>
            <Table.Th>Actions</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {entries.map((entry) => {
            const defaults = categoriesOf(entry.category_ids, categoriesById);
            return (
              <Table.Tr key={entry.id} data-testid={`payee-row-${entry.id}`}>
                <Table.Td>
                  <Text size="sm">{entry.display_name}</Text>
                  {entry.payee_key !== entry.display_name.toLowerCase() && (
                    <Text size="xs" c="dimmed" data-testid="payee-key">
                      {entry.payee_key}
                    </Text>
                  )}
                </Table.Td>
                <Table.Td>
                  {defaults.length === 0 ? (
                    <Text size="sm" c="dimmed">
                      No default
                    </Text>
                  ) : (
                    <Group gap={4}>
                      {defaults.map((category) => (
                        <Badge
                          key={category.id}
                          variant="light"
                          color={category.is_hidden ? 'gray' : undefined}
                          tt="none"
                          data-testid="payee-category"
                        >
                          {category.is_hidden ? `${category.name} (hidden)` : category.name}
                        </Badge>
                      ))}
                    </Group>
                  )}
                </Table.Td>
                <Table.Td>{KIND_LABELS[kindOf(entry)]}</Table.Td>
                <Table.Td>{formatUpdated(entry.updated_at)}</Table.Td>
                <Table.Td>
                  <Group gap={4} wrap="nowrap">
                    <Button
                      size="compact-sm"
                      variant="subtle"
                      aria-label={`Edit ${entry.display_name}`}
                      onClick={() => onEdit(entry)}
                    >
                      Edit
                    </Button>
                    <Button
                      size="compact-sm"
                      variant="subtle"
                      color="red"
                      aria-label={`Delete ${entry.display_name}`}
                      onClick={() => onDelete(entry)}
                    >
                      Delete
                    </Button>
                  </Group>
                </Table.Td>
              </Table.Tr>
            );
          })}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}
