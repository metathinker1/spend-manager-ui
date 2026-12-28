import { Button, Group, Modal, Text } from '@mantine/core';
import type { DiscardRequest } from './useSplitRun';
import { transactionsText } from './usePayeeCategorize';

interface Props {
  request: DiscardRequest | null;
  onDiscard: () => void;
  onKeep: () => void;
}

/** Asked before leaving the split workflow with entered amounts (L1). */
export function DiscardDraftsModal({ request, onDiscard, onKeep }: Props) {
  return (
    <Modal
      opened={request !== null}
      onClose={onKeep}
      title="Discard entered amounts?"
      data-testid="discard-drafts-modal"
    >
      <Text size="sm" mb="md">
        Discard entered amounts for {transactionsText(request?.count ?? 0)}?
      </Text>
      <Group justify="flex-end" gap="xs">
        <Button variant="default" onClick={onKeep}>
          Keep editing
        </Button>
        <Button color="red" onClick={onDiscard}>
          Discard
        </Button>
      </Group>
    </Modal>
  );
}
