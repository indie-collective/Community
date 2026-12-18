import { Alert, Box, Button, HStack, Input, Link as ChakraLink, Table, Text } from '@chakra-ui/react';
import { Form, useActionData, useLoaderData, useNavigation } from 'react-router';

import Label from '../../components/Label';
import Link from '../../components/Link';
import { PageHeader } from '../../components/Page';
import { listRecentSources, refreshSources } from '../../data/sources.server';
import isAuthenticated from '../../utils/isAuthenticated.server';
import { eventPath, gamePath, orgPath } from '../../utils/slug';
import { metaT, timeAgo, useLanguage, useT } from '../../i18n';

// Outside sources (#338): what was read lately, what was taken from it, and
// what failed. What they suggest is in /admin/suggestions (#425). The hourly Cron Trigger does it; this runs it now.

const PATHS = { game: gamePath, organization: orgPath, event: eventPath };

const requireAdmin = async (request) => {
  const currentUser = await isAuthenticated(request, true);
  if (!currentUser.isAdmin) throw new Response('Not Found', { status: 404 });
};

export const loader = async ({ request }) => {
  await requireAdmin(request);
  return { sources: await listRecentSources() };
};

export const action = async ({ request }) => {
  await requireAdmin(request);
  // One record's ("organization:<id>"), or the stalest.
  const [kind, id] = ((await request.formData()).get('record') ?? '').split(':');
  return refreshSources(
    ['game', 'organization', 'event'].includes(kind) && id ? { only: { kind, id } } : { limit: 20 }
  );
};

export const meta = ({ matches }) => [{ title: `${metaT(matches)('admin.sources')} - ${metaT(matches)('admin.title')}` }];

const Sources = () => {
  const { sources } = useLoaderData();
  const result = useActionData();
  const navigation = useNavigation();
  const t = useT();
  const language = useLanguage();
  return (
    <Box px={{ base: 4, md: 5 }} pt={{ base: 5, md: 7 }} pb={12}>
      <PageHeader
        eyebrow={t('admin.menu')}
        title={t('sources.title')}
        description={t('sources.description')}
      />
      {result && (
        <Alert.Root status="info" mb={4} data-testid="sources-result">
          <Alert.Indicator />
          <Alert.Title>
            {t('sources.result', { linked: result.linked, read: result.read, suggested: result.suggested })}
          </Alert.Title>
        </Alert.Root>
      )}
      <ChakraLink asChild mb={4}>
        <Link to="/admin/suggestions">{t('sources.seeSuggestions')}</Link>
      </ChakraLink>
      <Form method="post">
        <HStack mb={4} gap={2} wrap="wrap">
          <Button type="submit" size="sm" loading={navigation.state !== 'idle'}>
            {t('sources.readNow')}
          </Button>
          <Input name="record" size="sm" width="22rem" placeholder={t('sources.onePlaceholder')} aria-label={t('sources.record')} />
        </HStack>
      </Form>
      <Table.ScrollArea>
        <Table.Root size="sm">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{t('sources.record')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('sources.source')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('sources.read')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('sources.filled')}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {sources.map((source) => (
              <Table.Row key={source.id} data-testid="source">
                <Table.Cell>
                  {source.record ? (
                    <ChakraLink asChild>
                      <Link to={PATHS[source.kind](source.record)}>{source.record.name}</Link>
                    </ChakraLink>
                  ) : (
                    <Text color="muted">{t('sources.gone')}</Text>
                  )}
                </Table.Cell>
                <Table.Cell>
                  <Label tone="neutral" mr={2}>{source.source}</Label>
                  <ChakraLink href={source.url} target="_blank" rel="noopener noreferrer" fontSize="sm">
                    {source.url.replace(/^https?:\/\//, '').slice(0, 60)}
                  </ChakraLink>
                </Table.Cell>
                <Table.Cell color={source.error ? 'fg.error' : 'muted'} fontSize="sm">
                  {source.error ?? (source.fetched_at ? timeAgo(language, source.fetched_at) : t('sources.notYet'))}
                </Table.Cell>
                <Table.Cell fontSize="sm">{source.filled.join(', ') || '—'}</Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      </Table.ScrollArea>
    </Box>
  );
};

export default Sources;
