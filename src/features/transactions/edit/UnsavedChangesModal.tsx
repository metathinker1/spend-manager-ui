import { Button, Group, Modal, Text } from '@mantine/core';

interface Props {
  opened: boolean;
  payee: string;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onKeepEditing: () => void;
}

/** Asked before leaving a row edit with unsaved changes (unit 2 FD §3.1, NFR-4). */
export function UnsavedChangesModal({
  opened,
  payee,
  saving,
  onSave,
  onDiscard,
  onKeepEditing,
}: Props) {
  return (
    <Modal
      opened={opened}
      onClose={onKeepEditing}
      title={`Save changes to ${payee}?`}
      data-testid="unsaved-changes-modal"
    >
      <Text size="sm" mb="md">
        This transaction has changes that aren&apos;t saved yet.
      </Text>
      <Group justify="flex-end" gap="xs">
        <Button variant="default" onClick={onKeepEditing}>
          Keep editing
        </Button>
        <Button variant="light" color="red" onClick={onDiscard}>
          Discard
        </Button>
        <Button onClick={onSave} loading={saving}>
          Save
        </Button>
      </Group>
    </Modal>
  );
}
