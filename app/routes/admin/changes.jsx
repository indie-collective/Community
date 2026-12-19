import {
  Alert,
  Box,
  Button,
  Field,
  HStack,
  Input,
  Link as ChakraLink,
  Stack,
  Table,
  Text,
} from '@chakra-ui/react';
import { useEffect, useState } from 'react';
import { Form, useActionData, useLoaderData, useNavigation, useSearchParams } from 'react-router';

import Label from '../../components/Label';
import Link from '../../components/Link';
import ModerationTabs from '../../components/ModerationTabs';
import { PageHeader } from '../../components/Page';
import PersonLink from '../../components/PersonLink';
import { changeLogSize, listModerationChanges, undoAllSince, undoChange } from '../../data/changes.server';
import { setRole } from '../../data/people.server';
import { countClaims } from '../../data/claims.server';
import { countSuggestions } from '../../data/suggestions.server';
import isAuthenticated from '../../utils/isAuthenticated.server';
import { formatNumber, metaT, timeAgo, translate, useLanguage, useT } from '../../i18n';
import { languageOf } from '../../i18n/language';

// Moderation (#309): every change, newest first, to undo one, or everything
// someone did since a time, and to restrict them.

const requireAdmin = async (request) => {
  const currentUser = await isAuthenticated(request, true);
  if (!currentUser.isAdmin) throw new Response('Not Found', { status: 404 });
  return currentUser;
};

export const loader = async ({ request }) => {
  await requireAdmin(request);
  const params = new URL(request.url).searchParams;
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [found, size, waiting, claims] = await Promise.all([
    listModerationChanges({ username: params.get('person') || null, page }),
    changeLogSize(),
    countSuggestions(),
    countClaims(),
  ]);
  return { ...found, page, size, waiting, claims };
};

export const action = async ({ request }) => {
  const admin = await requireAdmin(request);
  const data = await request.formData();
  const language = languageOf(request);
  const t = (key, values) => translate(language, key, values);
  switch (data.get('intent')) {
    case 'undo': {
      const { status } = await undoChange(data.get('change'), {
        adminId: admin.id,
        force: data.get('force') === 'on',
      });
      return {
        undo: data.get('change'),
        message:
          status === 'undone'
            ? t('moderation.undone')
            : status === 'conflict'
              ? t('moderation.conflict')
              : t('moderation.cantUndo'),
        conflict: status === 'conflict',
      };
    }
    case 'undo-all': {
      // The admin's local time: the browser sends its offset from UTC.
      const offset = Number(data.get('tz_offset')) || 0;
      const since = new Date(new Date(`${data.get('since')}Z`).getTime() + offset * 60000);
      if (Number.isNaN(since.getTime())) return { message: t('moderation.chooseSince') };
      const { undone, skipped } = await undoAllSince(data.get('person'), since, { adminId: admin.id });
      return { message: t('moderation.undid', { count: undone }), skipped };
    }
    case 'restrict':
      await setRole(data.get('person'), 'restricted');
      return { message: t('moderation.restricted') };
    default:
      throw new Response('Bad Request', { status: 400 });
  }
};

export const meta = ({ matches }) => [{ title: `${metaT(matches)('admin.moderation')} - ${metaT(matches)('admin.title')}` }];

const OPERATIONS = {
  create: ['moderation.added', 'green'],
  update: ['moderation.changed', 'blue'],
  delete: ['moderation.deleted', 'red'],
};

const kb = (bytes, language) => `${formatNumber(language, Math.round((bytes ?? 0) / 1024))} KB`;

const Moderation = () => {
  const { changes, hasMore, person, page, size, waiting, claims } = useLoaderData();
  const actionData = useActionData();
  const navigation = useNavigation();
  const t = useT();
  const language = useLanguage();
  const [params] = useSearchParams();
  const pageLink = (n) => {
    const next = new URLSearchParams(params);
    next.set('page', n);
    return `?${next}`;
  };
  const busy = navigation.state !== 'idle';
  // Minutes from the admin's time to UTC, for "since" (known in the browser).
  const [offset, setOffset] = useState(0);
  useEffect(() => setOffset(new Date().getTimezoneOffset()), []);

  return (
    <Box px={{ base: 4, md: 5 }} pt={{ base: 5, md: 7 }} pb={12}>
      <PageHeader
        eyebrow={t('admin.menu')}
        title={person ? t('moderation.by', { username: person.username }) : t('admin.moderation')}
        description={t('moderation.description')}
      />

      <ModerationTabs value="changes" waiting={waiting} claims={claims} />

      {/* #340: how much room the log takes, by format. */}
      <Text fontSize="sm" color="muted" mb={4} data-testid="log-size">
        {size.length === 0
          ? t('moderation.logEmpty')
          : size
              .map(({ format, rows, bytes }) =>
                t(format === 2 ? 'moderation.compact' : 'moderation.full', { count: rows, size: kb(bytes, language) })
              )
              .join(' · ')}
      </Text>

      {actionData?.message && (
        <Alert.Root status={actionData.conflict ? 'warning' : 'info'} mb={4} data-testid="moderation-result">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{actionData.message}</Alert.Title>
            {actionData.skipped?.length > 0 && (
              <Alert.Description>
                {t('moderation.skipped')}{' '}
                {actionData.skipped.map((change, i) => (
                  <span key={change.id}>
                    {i > 0 && ', '}
                    {change.record ? (
                      <ChakraLink asChild>
                        <Link to={change.record.path}>{change.record.name}</Link>
                      </ChakraLink>
                    ) : (
                      change.record_id
                    )}
                  </span>
                ))}
              </Alert.Description>
            )}
          </Alert.Content>
        </Alert.Root>
      )}

      {person && (
        <Stack direction={{ base: 'column', md: 'row' }} gap={4} mb={6} align={{ md: 'flex-end' }}>
          <Form method="post">
            <input type="hidden" name="person" value={person.id} />
            <input type="hidden" name="tz_offset" value={offset} />
            <HStack align="flex-end">
              <Field.Root>
                <Field.Label htmlFor="since">{t('moderation.undoAllSinceLabel')}</Field.Label>
                <Input id="since" name="since" type="datetime-local" required size="sm" />
              </Field.Root>
              <Button type="submit" name="intent" value="undo-all" size="sm" colorPalette="orange" loading={busy}>
                {t('moderation.undoAllSince')}
              </Button>
            </HStack>
          </Form>
          {person.role !== 'restricted' && person.role !== 'admin' && (
            <Form method="post">
              <input type="hidden" name="person" value={person.id} />
              <Button type="submit" name="intent" value="restrict" size="sm" variant="outline">
                {t('moderation.restrict', { username: person.username })}
              </Button>
            </Form>
          )}
          <ChakraLink asChild fontSize="sm">
            <Link to="/admin/changes">{t('moderation.everyone')}</Link>
          </ChakraLink>
        </Stack>
      )}

      <Table.ScrollArea>
        <Table.Root size="sm">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{t('filters.when')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('moderation.who')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('moderation.what')}</Table.ColumnHeader>
              <Table.ColumnHeader />
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {changes.map((change) => {
              const verb = t(OPERATIONS[change.operation][0]);
              return (
                <Table.Row key={change.id} data-testid="change">
                  <Table.Cell whiteSpace="nowrap" color="muted">
                    <time dateTime={new Date(change.created_at).toISOString()}>
                      {timeAgo(language, change.created_at)}
                    </time>
                  </Table.Cell>
                  <Table.Cell>
                    {change.author ? (
                      <HStack gap={2}>
                        <PersonLink username={change.author.username} />
                        {!person && (
                          <ChakraLink asChild fontSize="xs" color="muted">
                            <Link to={`?person=${encodeURIComponent(change.author.username)}`}>{t('moderation.allTheirs')}</Link>
                          </ChakraLink>
                        )}
                      </HStack>
                    ) : (
                      <Text color="muted">{t('moderation.unknown')}</Text>
                    )}
                  </Table.Cell>
                  <Table.Cell>
                    <HStack gap={2} wrap="wrap">
                      <Label tone="neutral">{change.undo_of ? t('moderation.undidLabel') : verb}</Label>
                      <Text as="span" color="muted">
                        {change.kind}
                      </Text>
                      {change.record ? (
                        <ChakraLink asChild>
                          <Link to={change.record.path}>{change.record.name}</Link>
                        </ChakraLink>
                      ) : (
                        <Text as="span">{change.record_id}</Text>
                      )}
                      {change.record?.deleted && <Label tone="coral">{t('moderation.deleted')}</Label>}
                      {change.fields?.length > 0 && change.operation === 'update' && (
                        <Text as="span" fontSize="xs" color="muted">
                          {change.fields.join(', ')}
                        </Text>
                      )}
                      {change.source_url && (
                        <ChakraLink href={change.source_url} target="_blank" rel="noopener noreferrer" fontSize="xs">
                          {t('moderation.fromSource', { source: change.source_url.replace(/^https?:\/\//, '').slice(0, 40) })}
                        </ChakraLink>
                      )}
                    </HStack>
                  </Table.Cell>
                  <Table.Cell textAlign="end">
                    <Form method="post">
                      <input type="hidden" name="change" value={change.id} />
                      {actionData?.conflict && actionData.undo === change.id && (
                        <input type="hidden" name="force" value="on" />
                      )}
                      <Button
                        type="submit"
                        name="intent"
                        value="undo"
                        size="xs"
                        variant="outline"
                        aria-label={t('moderation.undoLabel', { verb, name: change.record?.name ?? change.record_id })}
                      >
                        {actionData?.conflict && actionData.undo === change.id ? t('moderation.undoAnyway') : t('moderation.undo')}
                      </Button>
                    </Form>
                  </Table.Cell>
                </Table.Row>
              );
            })}
          </Table.Body>
        </Table.Root>
      </Table.ScrollArea>

      <HStack justify="space-between" mt={4}>
        {page > 1 ? (
          <ChakraLink asChild>
            <Link to={pageLink(page - 1)}>← {t('admin.newer')}</Link>
          </ChakraLink>
        ) : (
          <span />
        )}
        {hasMore && (
          <ChakraLink asChild>
            <Link to={pageLink(page + 1)}>{t('admin.older')} →</Link>
          </ChakraLink>
        )}
      </HStack>
    </Box>
  );
};

export default Moderation;
