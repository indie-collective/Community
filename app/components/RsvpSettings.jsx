import { Alert, Button, Checkbox, Heading, Stack, Text } from '@chakra-ui/react';
import { Form, useNavigation } from 'react-router';

import { useT } from '../i18n';

const RESULTS = { connected: 'success', off: 'success', failed: 'error', account: 'error', scope: 'error', kept: 'error' };

const Check = ({ name, children }) => (
  <Checkbox.Root name={name} value="yes" size="sm">
    <Checkbox.HiddenInput />
    <Checkbox.Control />
    <Checkbox.Label>{children}</Checkbox.Label>
  </Checkbox.Root>
);

/**
 * On the profile: saving RSVPs to the member's own account (#428), off until
 * they choose it, knowing it's public. `result` is how their last choice went.
 */
const RsvpSettings = ({ status, failing, saved, profileHidden, result }) => {
  const t = useT();
  const busy = useNavigation().state !== 'idle';
  const connected = status === 'connected';
  return (
    <Stack as="section" alignSelf="stretch" gap={3} aria-labelledby="rsvps">
      <Heading as="h4" size="sm" id="rsvps">
        {t('rsvps.title')}
      </Heading>
      {RESULTS[result] && (
        <Alert.Root status={RESULTS[result]} role="status">
          <Alert.Indicator />
          <Alert.Title>{t(`rsvps.result.${result}`)}</Alert.Title>
        </Alert.Root>
      )}
      {status === 'lost' && (
        <Alert.Root status="warning">
          <Alert.Indicator />
          <Alert.Title>{t('rsvps.lost')}</Alert.Title>
        </Alert.Root>
      )}
      <Text fontSize="sm" color="muted">
        {t(connected ? 'rsvps.on' : 'rsvps.help')}
      </Text>
      {connected && failing && <Text fontSize="sm">{t('rsvps.failing')}</Text>}

      {!connected && (
        <Form method="post" action="/profile/rsvps">
          <Stack gap={3} align="flex-start">
            <Alert.Root status="warning">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>{t('rsvps.public')}</Alert.Title>
                {profileHidden && <Alert.Description>{t('rsvps.hidden')}</Alert.Description>}
              </Alert.Content>
            </Alert.Root>
            <Check name="all">{t('rsvps.all')}</Check>
            <Button type="submit" name="intent" value="connect" size="sm" disabled={busy}>
              {t(status === 'lost' ? 'rsvps.reconnect' : 'rsvps.connect')}
            </Button>
          </Stack>
        </Form>
      )}

      {(connected || status === 'lost') && (
        <Form method="post" action="/profile/rsvps">
          <Stack gap={3} align="flex-start">
            {connected && saved > 0 && <Check name="delete">{t('rsvps.delete', { count: saved })}</Check>}
            <Button type="submit" name="intent" value="disconnect" size="sm" variant="outline" disabled={busy}>
              {t('rsvps.disconnect')}
            </Button>
          </Stack>
        </Form>
      )}
    </Stack>
  );
};

export default RsvpSettings;
