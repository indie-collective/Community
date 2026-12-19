import { Alert, Button, Dialog, HStack, Portal, Text } from '@chakra-ui/react';
import { Form, useNavigation } from 'react-router';

import { useT } from '../i18n';
import DialogClose from './DialogClose';
import Link from './Link';

const RESULTS = { verified: 'success', pending: 'info', left: 'info', account: 'error', none: 'error', failed: 'error' };

/** "This is my studio" (#426): how to claim an organisation's page. */
export const ClaimDialog = ({ org, isOpen, onClose }) => {
  const t = useT();
  const busy = useNavigation().state !== 'idle';
  const { id, name, bsky_handle: handle } = org;
  return (
    <Dialog.Root open={isOpen} onOpenChange={(e) => !e.open && onClose()}>
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content>
            <Dialog.Header>{t('claim.title', { name })}</Dialog.Header>
            <DialogClose />
            <Dialog.Body>
              {handle ? (
                <>
                  <Text mb={3}>{t('claim.how', { handle })}</Text>
                  <Text color="muted" fontSize="sm">
                    {t('claim.what')}
                  </Text>
                </>
              ) : (
                <Text>{t('claim.noHandle')}</Text>
              )}
            </Dialog.Body>
            <Dialog.Footer>
              {handle ? (
                <Form method="post" action={`/org/${id}/claim`}>
                  <Button type="submit" name="intent" value="claim" disabled={busy}>
                    {t('claim.continue')}
                  </Button>
                </Form>
              ) : (
                <Button asChild>
                  <Link to={`/org/${id}/edit`}>{t('claim.addHandle')}</Link>
                </Button>
              )}
              <Button variant="ghost" onClick={onClose}>
                {t('actions.cancel')}
              </Button>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
};

/**
 * On an organisation's page, for a member who claimed it: where their claim
 * (`{ status, shown }`) is, and what they can do; and how claiming just went
 * (`result`).
 */
export const ClaimStatus = ({ org, claim, verified, result }) => {
  const t = useT();
  const busy = useNavigation().state !== 'idle';
  const { id, name, bsky_handle: handle } = org;
  const said = RESULTS[result] && !(claim && ['verified', 'pending'].includes(result));
  return (
    <>
      {said && (
        <Alert.Root status={RESULTS[result]} role="status" mb={5}>
          <Alert.Indicator />
          <Alert.Title>{t(`claim.result.${result}`, { handle: handle ?? '', name })}</Alert.Title>
        </Alert.Root>
      )}
      {claim && (
        <Alert.Root status={claim.status === 'verified' && !verified ? 'warning' : 'info'} mb={5} data-testid="my-claim">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t(claim.status === 'verified' ? 'claim.represent' : 'claim.waiting', { name })}</Alert.Title>
            {claim.status === 'verified' && !verified && <Alert.Description>{t('claim.changed')}</Alert.Description>}
            <Form method="post" action={`/org/${id}/claim`} preventScrollReset>
              <HStack gap={2} mt={2} wrap="wrap">
                {claim.status === 'verified' && (
                  <>
                    <input type="hidden" name="shown" value={claim.shown ? 'off' : 'on'} />
                    <Button type="submit" name="intent" value="show" size="sm" variant="outline" disabled={busy}>
                      {t(claim.shown ? 'claim.hide' : 'claim.show')}
                    </Button>
                  </>
                )}
                <Button type="submit" name="intent" value="leave" size="sm" variant="outline" disabled={busy}>
                  {t(claim.status === 'verified' ? 'claim.leave' : 'claim.withdraw')}
                </Button>
              </HStack>
            </Form>
          </Alert.Content>
        </Alert.Root>
      )}
    </>
  );
};
