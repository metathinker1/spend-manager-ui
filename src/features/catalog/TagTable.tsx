import { Button, Group, Table } from '@mantine/core';
import type { Tag } from '../../api/client';

interface Props {
  tags: Tag[];
  onRename: (tag: Tag) => void;
  onDelete: (tag: Tag) => void;
}

/** Tags with line counts (no list filter for tags, so no link; unit 5 FD §3.1). */
export function TagTable({ tags, onRename, onDelete }: Props) {
  return (
    <Table highlightOnHover verticalSpacing={6} data-testid="tag-table">
      <Table.Thead>
        <Table.Tr>
          <Table.Th>Name</Table.Th>
          <Table.Th ta="right">Lines</Table.Th>
          <Table.Th>Actions</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {tags.map((tag) => (
          <Table.Tr key={tag.id} data-testid={`tag-row-${tag.id}`}>
            <Table.Td>{tag.name}</Table.Td>
            <Table.Td ta="right">{tag.line_count}</Table.Td>
            <Table.Td>
              <Group gap={4} wrap="nowrap">
                <Button
                  size="compact-sm"
                  variant="subtle"
                  aria-label={`Rename tag ${tag.name}`}
                  onClick={() => onRename(tag)}
                >
                  Rename
                </Button>
                <Button
                  size="compact-sm"
                  variant="subtle"
                  color="red"
                  aria-label={`Delete tag ${tag.name}`}
                  onClick={() => onDelete(tag)}
                >
                  Delete
                </Button>
              </Group>
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}
