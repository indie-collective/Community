import { Alert, Box, Button, HStack, Link as ChakraLink, Table, Text } from '@chakra-ui/react';
import { Form, useActionData, useLoaderData, useNavigation } from 'react-router';

import Empty from '../../components/Empty';
import Label from '../../components/Label';
import Link from '../../components/Link';
import { PageHeader } from '../../components/Page';
import { eventRecordsStatus, setPublishing, syncEventRecords } from '../../data/eventRecords.server';
import { metaT, timeAgo, useLanguage, useT } from '../../i18n';
import isAuthenticated from '../../utils/isAuthenticated.server';

// Our events as AT Protocol records (#429): start or pause publishing them,
// and see what's published, waiting or failed. The hourly Cron Trigger does
// it; an admin can do some now.

const requireAdmin = async (request) => {
  const currentUser = await isAuthenticated(request, true);
  if (!currentUser.isAdmin) throw new Response('Not Found', { status: 404 });
};

export const loader = async ({ request }) => {
  await requireAdmin(request);
  return eventRecordsStatus();
};

export const action = async ({ request }) => {
  await requireAdmin(request);
  switch ((await request.formData()).get('intent')) {
    case 'start':
      await setPublishing(true);
      return { message: 'started' };
    case 'pause':
      await setPublishing(false);
      return { message: 'paused' };
    case 'publish':
      return { message: 'result', ...(await syncEventRecords({ limit: 20 })) };
    default:
      throw new Response('Bad Request', { status: 400 });
  }
};

export const meta = ({ matches }) => [{ title: `${metaT(matches)('admin.eventRecords')} - ${metaT(matches)('admin.title')}` }];

// A record's public address, readable in a browser.
const recordUrl = (uri) => `https://pdsls.dev/${uri}`;

const EventRecords = () => {
  const { configured, publishing, account_error: accountError, waiting, records } = useLoaderData();
  const result = useActionData();
  const busy = useNavigation().state !== 'idle';
  const t = useT();
  const language = useLanguage();
  return (
    <Box px={{ base: 4, md: 5 }} pt={{ base: 5, md: 7 }} pb={12}>
      <PageHeader eyebrow={t('admin.menu')} title={t('admin.eventRecords')} description={t('eventRecords.description')} />

      {!configured && (
        <Alert.Root status="warning" mb={4}>
          <Alert.Indicator />
          <Alert.Title>{t('eventRecords.notConfigured')}</Alert.Title>
        </Alert.Root>
      )}
      {accountError && (
        <Alert.Root status="error" mb={4}>
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t('eventRecords.accountError')}</Alert.Title>
            <Alert.Description overflowWrap="anywhere">{accountError}</Alert.Description>
          </Alert.Content>
        </Alert.Root>
      )}
      <Box role="status">
        {result && (
          <Text mb={4} data-testid="event-records-result">
            {t(`eventRecords.${result.message}`, { done: result.done, failed: result.failed, left: result.left })}
          </Text>
        )}
      </Box>

      <Form method="post">
        <HStack gap={3} wrap="wrap" mb={5}>
          <Label tone={publishing ? 'sun' : 'neutral'} data-testid="event-records-state">
            {t(publishing ? 'eventRecords.on' : 'eventRecords.off')}
          </Label>
          <Button type="submit" name="intent" value={publishing ? 'pause' : 'start'} size="sm" variant={publishing ? 'outline' : undefined} disabled={busy || !configured}>
            {t(publishing ? 'eventRecords.pause' : 'eventRecords.start')}
          </Button>
          {publishing && (
            <Button type="submit" name="intent" value="publish" size="sm" disabled={busy || waiting === 0}>
              {t('eventRecords.publishNow')}
            </Button>
          )}
          <Text color="muted" fontSize="sm">
            {t('eventRecords.waiting', { count: waiting })}
          </Text>
        </HStack>
      </Form>

      {records.length === 0 ? (
        <Empty>{t('eventRecords.none')}</Empty>
      ) : (
        <Table.ScrollArea>
          <Table.Root size="sm">
            <Table.Header>
              <Table.Row>
                <Table.ColumnHeader>{t('eventRecords.event')}</Table.ColumnHeader>
                <Table.ColumnHeader>{t('eventRecords.starts')}</Table.ColumnHeader>
                <Table.ColumnHeader>{t('eventRecords.state')}</Table.ColumnHeader>
                <Table.ColumnHeader>{t('eventRecords.record')}</Table.ColumnHeader>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {records.map((record) => (
                <Table.Row key={record.event_id} data-testid="event-record">
                  <Table.Cell>
                    {record.path ? (
                      <ChakraLink asChild>
                        <Link to={record.path}>{record.name}</Link>
                      </ChakraLink>
                    ) : (
                      <Text color="muted">{t('eventRecords.gone')}</Text>
                    )}
                  </Table.Cell>
                  <Table.Cell whiteSpace="nowrap">{record.starts_at ? new Date(record.starts_at).toISOString().slice(0, 10) : '—'}</Table.Cell>
                  <Table.Cell>
                    <Text>{t(`eventRecords.action.${record.action ?? 'none'}`)}</Text>
                    {record.error && (
                      <Text color="fg.error" fontSize="xs" overflowWrap="anywhere" maxW="28rem">
                        {record.error}
                      </Text>
                    )}
                  </Table.Cell>
                  <Table.Cell whiteSpace="nowrap">
                    {record.uri ? (
                      <ChakraLink href={recordUrl(record.uri)} target="_blank" rel="noopener noreferrer" aria-label={t('eventRecords.seeLabel', { when: timeAgo(language, record.published_at), name: record.name ?? t('eventRecords.gone') })}>
                        {t('eventRecords.see', { when: timeAgo(language, record.published_at) })}
                      </ChakraLink>
                    ) : (
                      '—'
                    )}
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Root>
        </Table.ScrollArea>
      )}
    </Box>
  );
};

export default EventRecords;
