import { Badge, Group, Text } from '@mantine/core';
import type { TagRef } from '../../../api/client';

/** Read-mode tags of one line: light badges, or a dimmed "—" (unit 4 FD §3). */
export function TagList({ tags }: { tags: TagRef[] | undefined }) {
  if (!tags?.length) {
    return (
      <Text size="sm" c="dimmed" aria-label="No tags">
        —
      </Text>
    );
  }
  return (
    <Group gap={4} wrap="wrap">
      {tags.map((tag) => (
        <Badge key={tag.id} size="sm" variant="light" tt="none">
          {tag.name}
        </Badge>
      ))}
    </Group>
  );
}
