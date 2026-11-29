import { Box, Button, Grid, HStack, Link as ChakraLink, List, Stack, Tabs, Text } from '@chakra-ui/react';
import { Form, useLoaderData, useNavigate } from 'react-router';

import Label from '../../components/Label';
import Link from '../../components/Link';
import { PageHeader, Section } from '../../components/Page';
import PersonLink from '../../components/PersonLink';
import { countGaps, listGapRecords, listMissionFlags, resolveFlag } from '../../data/missions.server';
import isAuthenticated from '../../utils/isAuthenticated.server';
import { FLAG_REASONS, GAPS, MISSION_KINDS, gapOf } from '../../utils/missions';
import { formatNumber, metaT, useLanguage, useT } from '../../i18n';

// What's missing (#339): the same gaps as missions, counted by kind, each
// listed in full, and what members flagged on missions.

const requireAdmin = async (request) => {
  const currentUser = await isAuthenticated(request, true);
  if (!currentUser.isAdmin) throw new Response('Not Found', { status: 404 });
};

export const loader = async ({ request }) => {
  await requireAdmin(request);
  const params = new URL(request.url).searchParams;
  const kind = MISSION_KINDS.includes(params.get('kind')) ? params.get('kind') : 'game';
  const gap = gapOf(kind, params.get('gap')) ?? GAPS[kind][0];
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [counts, list, flags] = await Promise.all([countGaps(), listGapRecords(kind, gap.key, { page }), listMissionFlags()]);
  return { counts, kind, gap: gap.key, page, ...list, flags };
};

export const action = async ({ request }) => {
  await requireAdmin(request);
  const data = await request.formData();
  await resolveFlag(data.get('person'), data.get('kind'), data.get('record'));
  return { resolved: true };
};

export const meta = ({ matches }) => [{ title: `${metaT(matches)('missing.title')} - ${metaT(matches)('admin.title')}` }];


const Missing = () => {
  const { counts, kind, gap, page, records, hasMore, flags } = useLoaderData();
  const navigate = useNavigate();
  const t = useT();
  const language = useLanguage();
  return (
    <Box px={{ base: 4, md: 5 }} pt={{ base: 5, md: 7 }} pb={12}>
      <PageHeader
        eyebrow={t('admin.menu')}
        title={t('missing.title')}
        description={t('missing.description')}
      />

      {flags.length > 0 && (
        <Section title={t('missing.flagged')}>
          <Stack gap={2}>
            {flags.map((flag) => (
              <HStack key={`${flag.person_id}:${flag.record_id}`} gap={3} wrap="wrap" data-testid="mission-flag">
                <Label tone="neutral">{FLAG_REASONS.some(([value]) => value === flag.reason) ? t(`flag.${flag.reason}`) : flag.reason}</Label>
                <ChakraLink asChild>
                  <Link to={flag.path}>{flag.name}</Link>
                </ChakraLink>
                <Text fontSize="sm" color="muted">
                  {t('missing.by')} <PersonLink username={flag.username} />
                </Text>
                <Form method="post">
                  <input type="hidden" name="person" value={flag.person_id} />
                  <input type="hidden" name="kind" value={flag.kind} />
                  <input type="hidden" name="record" value={flag.record_id} />
                  <Button type="submit" size="xs" variant="outline">
                    {t('missing.dealtWith')}
                  </Button>
                </Form>
              </HStack>
            ))}
          </Stack>
        </Section>
      )}

      <Tabs.Root value={kind} onValueChange={({ value }) => navigate(`?kind=${value}`)} mb={4}>
        <Tabs.List>
          {MISSION_KINDS.map((value) => (
            <Tabs.Trigger key={value} value={value}>
              {t(`missionKind.${value}`)}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
      </Tabs.Root>
      <Grid templateColumns={['repeat(2, 1fr)', 'repeat(3, 1fr)', 'repeat(5, 1fr)']} gap={2} mb={6}>
        {GAPS[kind].map((item) => (
          <Button
            key={item.key}
            asChild
            variant="outline"
            aria-pressed={item.key === gap}
            size="sm"
            justifyContent="space-between"
          >
            <Link to={`?kind=${kind}&gap=${item.key}`} data-testid={`gap-${item.key}`}>
              {t(`gap.${kind}.${item.key}`)}{' '}
              <Text as="span" color="muted" fontWeight="400" ms={2}>
                {formatNumber(language, counts[kind][item.key])}
              </Text>
            </Link>
          </Button>
        ))}
      </Grid>
      <List.Root ps={5} gap={1}>
        {records.map((record) => (
          <List.Item key={record.id}>
            <ChakraLink asChild>
              <Link to={record.path}>{record.name}</Link>
            </ChakraLink>
          </List.Item>
        ))}
      </List.Root>
      <HStack justify="space-between" mt={4}>
        {page > 1 ? <Link to={`?kind=${kind}&gap=${gap}&page=${page - 1}`}>← {t('admin.newer')}</Link> : <span />}
        {hasMore && <Link to={`?kind=${kind}&gap=${gap}&page=${page + 1}`}>{t('admin.older')} →</Link>}
      </HStack>
    </Box>
  );
};

export default Missing;
