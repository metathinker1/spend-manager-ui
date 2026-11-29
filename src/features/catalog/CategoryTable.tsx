import { Anchor, Badge, Button, Group, Table, Tooltip } from '@mantine/core';
import { Link } from 'react-router';
import type { Category } from '../../api/client';
import { type CategoryGroup, deleteBlockedReason, linesHref } from './catalogRules';

interface Props {
  groups: CategoryGroup[];
  onRename: (category: Category) => void;
  onToggleHidden: (category: Category) => void;
  onDelete: (category: Category) => void;
  /** The category whose hide/unhide is in flight. */
  busyId?: number;
}

/** Categories by type with line counts and actions (unit 5 FD §3.1, P3, P6). */
export function CategoryTable({ groups, onRename, onToggleHidden, onDelete, busyId }: Props) {
  return (
    <Table.ScrollContainer minWidth={640}>
      <Table highlightOnHover verticalSpacing={6} data-testid="category-table">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Name</Table.Th>
            <Table.Th>Type</Table.Th>
            <Table.Th ta="right">Lines</Table.Th>
            <Table.Th>Hidden</Table.Th>
            <Table.Th>Actions</Table.Th>
          </Table.Tr>
        </Table.Thead>
        {groups.map((group) => (
          <Table.Tbody key={group.type} data-testid={`category-group-${group.type}`}>
            {group.categories.map((category) => {
              const blocked = deleteBlockedReason(category);
              return (
                <Table.Tr key={category.id} data-testid={`category-row-${category.id}`}>
                  <Table.Td>{category.name}</Table.Td>
                  <Table.Td>{group.label}</Table.Td>
                  <Table.Td ta="right">
                    <Anchor
                      component={Link}
                      to={linesHref(category)}
                      size="sm"
                      aria-label={`${category.line_count} ${category.line_count === 1 ? 'line' : 'lines'} in ${category.name}`}
                    >
                      {category.line_count}
                    </Anchor>
                  </Table.Td>
                  <Table.Td>
                    {category.is_hidden && (
                      <Badge size="xs" variant="light" color="gray">
                        hidden
                      </Badge>
                    )}
                  </Table.Td>
                  <Table.Td>
                    <Group gap={4} wrap="nowrap">
                      <Button
                        size="compact-sm"
                        variant="subtle"
                        aria-label={`Rename ${category.name}`}
                        onClick={() => onRename(category)}
                      >
                        Rename
                      </Button>
                      <Button
                        size="compact-sm"
                        variant="subtle"
                        aria-label={`${category.is_hidden ? 'Unhide' : 'Hide'} ${category.name}`}
                        loading={busyId === category.id}
                        onClick={() => onToggleHidden(category)}
                      >
                        {category.is_hidden ? 'Unhide' : 'Hide'}
                      </Button>
                      <Tooltip label={blocked} disabled={!blocked} withinPortal>
                        {/* A disabled button gets no pointer events; the span shows the tooltip. */}
                        <span data-testid={`delete-wrapper-${category.id}`}>
                          <Button
                            size="compact-sm"
                            variant="subtle"
                            color="red"
                            aria-label={`Delete ${category.name}`}
                            aria-description={blocked}
                            disabled={blocked !== undefined}
                            onClick={() => onDelete(category)}
                          >
                            Delete
                          </Button>
                        </span>
                      </Tooltip>
                    </Group>
                  </Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        ))}
      </Table>
    </Table.ScrollContainer>
  );
}
