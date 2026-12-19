import { Alert, Box, Button, Heading, HStack, Input, Link as ChakraLink, NativeSelect, SimpleGrid, Stack, Text, Textarea } from '@chakra-ui/react';
import { diffWords } from 'diff';
import { useState } from 'react';
import { Form, useActionData, useLoaderData, useNavigation, useSearchParams } from 'react-router';

import Empty from '../../components/Empty';
import Label from '../../components/Label';
import Link from '../../components/Link';
import ModerationTabs from '../../components/ModerationTabs';
import { PageHeader } from '../../components/Page';
import { countClaims } from '../../data/claims.server';
import { listStoppedRecords, removeSource, replaceSource, resumeUpdates, stopUpdates } from '../../data/sources.server';
import { acceptSuggestions, countSuggestions, listSuggestions, rejectSuggestions } from '../../data/suggestions.server';
import { metaT, timeAgo, useLanguage, useT } from '../../i18n';
import isAuthenticated from '../../utils/isAuthenticated.server';

// What records' pages elsewhere would change in them (#425): an admin
// accepts, corrects or rejects each, stops a record's updates, or changes
// the page that's read. The hourly Cron Trigger finds them.

const KINDS = ['organization', 'game', 'event'];
const SOURCES = ['website', 'steam', 'itch', 'bluesky'];
const SOURCE_NAMES = { steam: 'Steam', itch: 'itch.io', bluesky: 'Bluesky' };

const requireAdmin = async (request) => {
  const currentUser = await isAuthenticated(request, true);
  if (!currentUser.isAdmin) throw new Response('Not Found', { status: 404 });
  return currentUser;
};

export const loader = async ({ request }) => {
  await requireAdmin(request);
  const params = new URL(request.url).searchParams;
  const oneOf = (name, values) => (values.includes(params.get(name)) ? params.get(name) : null);
  const kind = oneOf('kind', KINDS);
  const source = oneOf('source', SOURCES);
  const page = Math.max(1, Number.parseInt(params.get('page'), 10) || 1);
  const [found, waiting, claims, stopped] = await Promise.all([
    listSuggestions({ kind, source, page }),
    countSuggestions(),
    countClaims(),
    listStoppedRecords(),
  ]);
  return { ...found, kind, source, page, waiting, claims, stopped };
};

export const action = async ({ request }) => {
  const admin = await requireAdmin(request);
  const data = await request.formData();
  const ids = data.getAll('suggestion');
  const [kind, recordId] = String(data.get('record') ?? '').split(':');
  switch (data.get('intent')) {
    case 'accept': {
      const corrections = data.has('value') && ids.length === 1 ? { [ids[0]]: String(data.get('value')) } : {};
      const { accepted, errors } = await acceptSuggestions(ids, { adminId: admin.id, corrections });
      return { done: accepted > 0 ? 'accepted' : null, count: accepted, errors };
    }
    case 'reject':
      return { done: 'rejected', count: await rejectSuggestions(ids, { adminId: admin.id }) };
    case 'stop':
      await stopUpdates(kind, recordId, { personId: admin.id });
      return { done: 'stopped' };
    case 'resume':
      await resumeUpdates(kind, recordId);
      return { done: 'resumed' };
    case 'remove-source':
      await removeSource(data.get('source'));
      return { done: 'sourceRemoved' };
    case 'replace-source':
      return (await replaceSource(data.get('source'), data.get('url')))
        ? { done: 'sourceReplaced' }
        : { errors: { [data.get('source')]: { key: 'suggestions.error.link' } } };
    default:
      throw new Response('Bad Request', { status: 400 });
  }
};

export const meta = ({ matches }) => [{ title: `${metaT(matches)('suggestions.title')} - ${metaT(matches)('admin.title')}` }];

// One side of a change: the words only it has are marked.
const Side = ({ label, parts }) => {
  const t = useT();
  return (
    <Box minW={0}>
      <Text fontSize="xs" color="muted" mb={1}>
        {label}
      </Text>
      <Text fontSize="sm" whiteSpace="pre-wrap" overflowWrap="anywhere">
        {parts ? (
          parts.map((part, i) =>
            part.added || part.removed ? (
              <Text
                as={part.added ? 'ins' : 'del'}
                key={i}
                bg={part.added ? 'green.subtle' : 'red.subtle'}
                color={part.added ? 'green.fg' : 'red.fg'}
                textDecoration={part.added ? 'none' : undefined}
              >
                {part.value}
              </Text>
            ) : (
              <span key={i}>{part.value}</span>
            )
          )
        ) : (
          <Text as="span" color="muted">
            {t('suggestions.empty')}
          </Text>
        )}
      </Text>
    </Box>
  );
};

const ErrorText = ({ error }) => {
  const t = useT();
  return error ? (
    <Text role="alert" color="fg.error" fontSize="sm">
      {error.key ? t(error.key) : error.message}
    </Text>
  ) : null;
};

const Suggestion = ({ suggestion, name, error, busy }) => {
  const { id, field, before, after } = suggestion;
  const [editing, setEditing] = useState(false);
  const t = useT();
  const label = t(`suggestions.field.${field}`);
  const parts = before ? diffWords(before, after) : [{ value: after, added: true }];
  const Control = field === 'about' ? Textarea : Input;
  return (
    <Form method="post" preventScrollReset>
      <input type="hidden" name="suggestion" value={id} />
      <Stack gap={2} py={3} borderTopWidth="1px" borderColor="rule" data-testid={`suggestion-${field}`}>
        <Text fontWeight="medium">{label}</Text>
        <SimpleGrid columns={{ base: 1, md: 2 }} gap={4}>
          <Side label={t('suggestions.before')} parts={before ? parts.filter((p) => !p.added) : null} />
          {editing ? (
            <Box>
              <Text as="label" htmlFor={`value-${id}`} display="block" fontSize="xs" color="muted" mb={1}>
                {t('suggestions.after')}
              </Text>
              <Control id={`value-${id}`} name="value" defaultValue={after} size="sm" autoFocus {...(field === 'about' ? { rows: 5 } : {})} />
            </Box>
          ) : (
            <Side label={t('suggestions.after')} parts={parts.filter((p) => !p.removed)} />
          )}
        </SimpleGrid>
        <ErrorText error={error} />
        <HStack gap={2} wrap="wrap">
          <Button type="submit" name="intent" value="accept" size="xs" disabled={busy} aria-label={t('suggestions.acceptLabel', { field: label, name })}>
            {t('suggestions.accept')}
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() => setEditing(!editing)}
            aria-label={t(editing ? 'suggestions.cancelLabel' : 'suggestions.editLabel', { field: label, name })}
          >
            {t(editing ? 'suggestions.cancel' : 'suggestions.edit')}
          </Button>
          <Button type="submit" name="intent" value="reject" size="xs" variant="outline" disabled={busy} aria-label={t('suggestions.rejectLabel', { field: label, name })}>
            {t('suggestions.reject')}
          </Button>
        </HStack>
      </Stack>
    </Form>
  );
};

const Source = ({ source, name, errors, busy }) => {
  const t = useT();
  const language = useLanguage();
  const sourceName = SOURCE_NAMES[source.source] ?? t('suggestions.website');
  return (
    <Box mt={3} data-testid="suggestion-source">
      <HStack gap={2} wrap="wrap" mb={2} fontSize="sm">
        <Label tone="neutral">{sourceName}</Label>
        <ChakraLink href={source.url} target="_blank" rel="noopener noreferrer" overflowWrap="anywhere">
          {source.url.replace(/^https?:\/\//, '').slice(0, 60)}
        </ChakraLink>
        {source.fetched_at && (
          <Text as="span" color="muted">
            {t('suggestions.read', { when: timeAgo(language, source.fetched_at) })}
          </Text>
        )}
      </HStack>
      {source.suggestions.map((suggestion) => (
        // Remounted when its values change, closing the editor.
        <Suggestion
          key={`${suggestion.id}:${suggestion.before}`}
          suggestion={suggestion}
          name={name}
          error={errors?.[suggestion.id]}
          busy={busy}
        />
      ))}
      <HStack gap={2} wrap="wrap" align="flex-start" pt={3} borderTopWidth="1px" borderColor="rule">
        {source.suggestions.length > 1 && (
          <Form method="post" preventScrollReset>
            {source.suggestions.map(({ id }) => (
              <input key={id} type="hidden" name="suggestion" value={id} />
            ))}
            <HStack gap={2}>
              <Button type="submit" name="intent" value="accept" size="xs" disabled={busy} aria-label={t('suggestions.acceptAllLabel', { name, source: sourceName })}>
                {t('suggestions.acceptAll')}
              </Button>
              <Button type="submit" name="intent" value="reject" size="xs" variant="outline" disabled={busy} aria-label={t('suggestions.rejectAllLabel', { name, source: sourceName })}>
                {t('suggestions.rejectAll')}
              </Button>
            </HStack>
          </Form>
        )}
        <Box as="details" fontSize="sm" open={errors?.[source.id] ? true : undefined}>
          <Box as="summary" cursor="pointer" py={1}>
            {t('suggestions.changeSource')}
          </Box>
          <Form method="post" preventScrollReset>
            <input type="hidden" name="source" value={source.id} />
            <HStack gap={2} wrap="wrap" mt={2}>
              <Input name="url" size="xs" width="20rem" maxW="full" defaultValue={source.url} aria-label={t('suggestions.newSource', { name })} />
              <Button type="submit" name="intent" value="replace-source" size="xs" disabled={busy}>
                {t('suggestions.replaceSource')}
              </Button>
              <Button type="submit" name="intent" value="remove-source" size="xs" variant="outline" disabled={busy}>
                {t('suggestions.removeSource')}
              </Button>
            </HStack>
            <ErrorText error={errors?.[source.id]} />
          </Form>
        </Box>
      </HStack>
    </Box>
  );
};

const Filter = ({ name, value, label, options }) => {
  const [params, setParams] = useSearchParams();
  const t = useT();
  return (
    <NativeSelect.Root size="sm" width="auto">
      <NativeSelect.Field
        aria-label={label}
        value={value ?? ''}
        onChange={(event) => {
          const next = new URLSearchParams(params);
          next.delete('page');
          if (event.target.value) next.set(name, event.target.value);
          else next.delete(name);
          setParams(next);
        }}
      >
        <option value="">{`${label}: ${t('suggestions.all')}`}</option>
        {options.map(([option, text]) => (
          <option key={option} value={option}>
            {text}
          </option>
        ))}
      </NativeSelect.Field>
      <NativeSelect.Indicator />
    </NativeSelect.Root>
  );
};

const Suggestions = () => {
  const { records, hasMore, kind, source, page, waiting, claims, stopped } = useLoaderData();
  const result = useActionData();
  const busy = useNavigation().state !== 'idle';
  const [params] = useSearchParams();
  const t = useT();
  const pageLink = (n) => {
    const next = new URLSearchParams(params);
    next.set('page', n);
    return `?${next}`;
  };
  return (
    <Box px={{ base: 4, md: 5 }} pt={{ base: 5, md: 7 }} pb={12}>
      <PageHeader eyebrow={t('admin.menu')} title={t('admin.moderation')} description={t('suggestions.description')} />
      <ModerationTabs value="suggestions" waiting={waiting} claims={claims} />

      <Box role="status">
        {result?.done && (
          <Alert.Root status="success" mb={4} data-testid="suggestions-result" role={undefined}>
            <Alert.Indicator />
            <Alert.Title>{t(`suggestions.done.${result.done}`, { count: result.count })}</Alert.Title>
          </Alert.Root>
        )}
      </Box>

      <HStack gap={2} wrap="wrap" mb={4}>
        <Filter name="kind" value={kind} label={t('suggestions.kind')} options={KINDS.map((k) => [k, t(`missionKind.${k}`)])} />
        <Filter name="source" value={source} label={t('sources.source')} options={SOURCES.map((s) => [s, SOURCE_NAMES[s] ?? t('suggestions.website')])} />
        <ChakraLink asChild fontSize="sm">
          <Link to="/admin/sources">{t('suggestions.allSources')}</Link>
        </ChakraLink>
      </HStack>

      {records.length === 0 && <Empty>{t('suggestions.none')}</Empty>}
      <Stack gap={4}>
        {records.map((record) => (
          <Box key={`${record.kind}:${record.id}`} as="section" p={4} borderWidth="1px" borderRadius="card" data-testid="suggestion-record">
            <HStack justify="space-between" align="flex-start" gap={3} wrap="wrap">
              <Heading as="h2" size="md">
                <ChakraLink asChild>
                  <Link to={record.path}>{record.name}</Link>
                </ChakraLink>
              </Heading>
              <Form method="post" preventScrollReset>
                <input type="hidden" name="record" value={`${record.kind}:${record.id}`} />
                <Button type="submit" name="intent" value="stop" size="xs" variant="outline" disabled={busy} aria-label={t('suggestions.stopLabel', { name: record.name })}>
                  {t('suggestions.stop')}
                </Button>
              </Form>
            </HStack>
            {record.sources.map((item) => (
              <Source key={item.id} source={item} name={record.name} errors={result?.errors} busy={busy} />
            ))}
          </Box>
        ))}
      </Stack>

      <HStack justify="space-between" mt={4}>
        {page > 1 ? (
          <ChakraLink asChild>
            <Link to={pageLink(page - 1)}>← {t('suggestions.previous')}</Link>
          </ChakraLink>
        ) : (
          <span />
        )}
        {hasMore && (
          <ChakraLink asChild>
            <Link to={pageLink(page + 1)}>{t('suggestions.next')} →</Link>
          </ChakraLink>
        )}
      </HStack>

      {stopped.length > 0 && (
        <Box as="section" mt={8}>
          <Heading as="h2" size="md" mb={2}>
            {t('suggestions.stoppedTitle')}
          </Heading>
          <Stack gap={2}>
            {stopped.map((record) => (
              <HStack key={`${record.kind}:${record.id}`} gap={3} data-testid="stopped-record">
                <ChakraLink asChild>
                  <Link to={record.path}>{record.name}</Link>
                </ChakraLink>
                <Form method="post" preventScrollReset>
                  <input type="hidden" name="record" value={`${record.kind}:${record.id}`} />
                  <Button type="submit" name="intent" value="resume" size="xs" variant="outline" disabled={busy} aria-label={t('suggestions.resumeLabel', { name: record.name })}>
                    {t('suggestions.resume')}
                  </Button>
                </Form>
              </HStack>
            ))}
          </Stack>
        </Box>
      )}
    </Box>
  );
};

export default Suggestions;
