import { Alert, Button, HStack } from '@chakra-ui/react';
import { Form } from 'react-router';

import { useT } from '../i18n';
import Link from './Link';

/**
 * On the page of an event the member is going to (#428): asks once whether to
 * save it to their own account, or says that access to it ended.
 */
const RsvpNotice = ({ notice, path }) => {
  const t = useT();
  const lost = notice === 'lost';
  return (
    <Alert.Root status={lost ? 'warning' : 'info'} mb={5} data-testid="rsvp-notice">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>{t(lost ? 'rsvps.lost' : 'rsvps.ask')}</Alert.Title>
        <HStack gap={2} mt={2} wrap="wrap">
          <Button asChild size="sm">
            <Link to="/profile#rsvps">{t(lost ? 'rsvps.reconnect' : 'rsvps.more')}</Link>
          </Button>
          {!lost && (
            <Form method="post" action="/profile/rsvps">
              <input type="hidden" name="back" value={path} />
              <Button type="submit" name="intent" value="decline" size="sm" variant="outline">
                {t('rsvps.decline')}
              </Button>
            </Form>
          )}
        </HStack>
      </Alert.Content>
    </Alert.Root>
  );
};

export default RsvpNotice;
