// Rename a tag (unit 5 FD §3.2, rules P1, P2).
import { Button, Group, Modal, Stack, Text, TextInput } from '@mantine/core';
import { useState } from 'react';
import { ApiError, type Tag } from '../../api/client';
import { useUpdateTag } from '../../api/hooks';
import { TAG_NAME_MAX, validateTagName } from './catalogRules';

interface Props {
  tag: Tag | null;
  tags: readonly Tag[];
  onClose: () => void;
  onSaved: (tag: Tag) => void;
}

export function TagDialog({ tag, tags, onClose, onSaved }: Props) {
  return (
    <Modal opened={tag !== null} onClose={onClose} title={tag ? `Rename tag '${tag.name}'` : ''}>
      {tag && <TagForm tag={tag} tags={tags} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  );
}

function TagForm({ tag, tags, onClose, onSaved }: Props & { tag: Tag }) {
  const [name, setName] = useState(tag.name);
  const [touched, setTouched] = useState(false);
  const [serviceError, setServiceError] = useState<string>();
  const update = useUpdateTag();
  const problem = validateTagName(name, tags, tag.id);

  const submit = async () => {
    setTouched(true);
    if (problem || update.isPending) return;
    if (name.trim() === tag.name) {
      onClose();
      return;
    }
    setServiceError(undefined);
    try {
      onSaved(await update.mutateAsync({ id: tag.id, update: { name: name.trim() } }));
    } catch (error) {
      setServiceError(error instanceof ApiError ? error.detail : String(error));
    }
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Stack gap="sm">
        <TextInput
          label="Name"
          data-autofocus
          data-testid="tag-name"
          value={name}
          maxLength={TAG_NAME_MAX + 20}
          onChange={(event) => {
            setName(event.currentTarget.value);
            setServiceError(undefined);
          }}
          error={(touched || name.trim() !== '') && problem ? problem : undefined}
        />
        {serviceError && (
          <Text size="sm" c="red" role="alert" data-testid="tag-dialog-error">
            {serviceError}
          </Text>
        )}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose} disabled={update.isPending}>
            Cancel
          </Button>
          <Button type="submit" loading={update.isPending} data-testid="tag-save">
            Rename
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
