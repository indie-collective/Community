import { Box, Button, Grid, HStack, Text } from '@chakra-ui/react';
import { LuChevronLeft, LuChevronRight, LuPlus } from 'react-icons/lu';
import { useLoaderData } from 'react-router';
import Link from '../components/Link';

import { searchSite } from '../data/site.server';
import GameCard from '../components/GameCard';
import OrgCard from '../components/OrgCard';
import EventCard from '../components/EventCard';
import VenueCard from '../components/VenueCard';
import SearchMatch from '../components/SearchMatch';
import { Page, PageHeader, Section } from '../components/Page';
import { formatNumber, metaT, useLanguage, useT } from '../i18n';

// The kinds of results, in the order the page shows them (#306).
// Their names are `search.kind.<kind>`; "8 games" is `search.count.<kind>`.
const KINDS = [
  { kind: 'game', Card: GameCard },
  { kind: 'studio', Card: OrgCard },
  { kind: 'association', Card: OrgCard },
  { kind: 'event', Card: EventCard },
  { kind: 'venue', Card: VenueCard },
];
const PREVIEW_SIZE = 6;
const PAGE_SIZE = 24;

export const loader = async ({ request }) => {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get('q') ?? '').trim();
  const kind = KINDS.some((k) => k.kind === searchParams.get('kind'))
    ? searchParams.get('kind')
    : null;
  const page = Math.max(1, parseInt(searchParams.get('page'), 10) || 1);

  const found = await searchSite(
    q,
    kind
      ? { kind, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }
      : { limit: PREVIEW_SIZE }
  );
  return {
    q,
    kind,
    page,
    counts: found?.counts ?? null,
    results: found?.results ?? {},
  };
};

export const meta = ({ data, matches }) => {
  const t = metaT(matches);
  return [
    {
      title: data?.q
        ? `${t('search.quoted', { q: data.q })} | ${t('nav.search')} | Indie Collective`
        : `${t('nav.search')} | Indie Collective`,
    },
    { name: 'robots', content: 'noindex' },
  ];
};

const searchHref = ({ q, kind, page }) => {
  const params = new URLSearchParams({ q });
  if (kind) params.set('kind', kind);
  if (page > 1) params.set('page', page);
  return `/search?${params}`;
};

// All, Games, Studios, Associations, Events, with how many each has.
const Tabs = ({ q, kind, counts }) => {
  const t = useT();
  const language = useLanguage();
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const tabs = [{ kind: null, label: t('home.all'), count: total }].concat(
    KINDS.map((k) => ({ ...k, label: t(`search.kind.${k.kind}`), count: counts[k.kind] }))
  );
  return (
    <HStack as="nav" aria-label={t('search.kinds')} wrap="wrap" gap={2} mb={6}>
      {tabs.map((tab) => {
        const current = tab.kind === kind;
        return (
          <Button
            key={tab.label}
            asChild
            size="sm"
            borderRadius="full"
            variant="outline"
            // Kinds without results look quieter, still readable (#350: was
            // 60% opacity, under WCAG AA contrast).
            color={tab.count === 0 && !current ? 'muted' : undefined}
          >
            <Link
              to={searchHref({ q, kind: tab.kind })}
              aria-current={current ? 'page' : undefined}
            >
              {tab.label}{' '}
              <Text as="span" fontWeight="normal">
                {formatNumber(language, tab.count)}
              </Text>
            </Link>
          </Button>
        );
      })}
    </HStack>
  );
};

const Results = ({ kind, records }) => {
  const { Card } = KINDS.find((k) => k.kind === kind);
  return (
    <Grid
      as="ul"
      listStyleType="none"
      gap={4}
      templateColumns={['1fr', 'repeat(2, 1fr)', 'repeat(3, 1fr)']}
    >
      {records.map((record) => (
        <Box as="li" key={record.id} minW={0}>
          <Card {...record} />
          <SearchMatch kind={kind} match={record.search_match} />
        </Box>
      ))}
    </Grid>
  );
};

const Pages = ({ q, kind, page, count }) => {
  const t = useT();
  const pages = Math.ceil(count / PAGE_SIZE);
  if (pages <= 1) return null;
  return (
    <HStack as="nav" aria-label={t('search.pages')} justify="center" gap={4} mt={8}>
      <Button asChild variant="outline" size="sm" disabled={page <= 1}>
        {page > 1 ? (
          <Link to={searchHref({ q, kind, page: page - 1 })} rel="prev">
            <LuChevronLeft /> {t('search.previous')}
          </Link>
        ) : (
          <span>
            <LuChevronLeft /> {t('search.previous')}
          </span>
        )}
      </Button>
      <Text color="muted">
        {t('search.pageOf', { page, pages })}
      </Text>
      <Button asChild variant="outline" size="sm" disabled={page >= pages}>
        {page < pages ? (
          <Link to={searchHref({ q, kind, page: page + 1 })} rel="next">
            {t('search.next')} <LuChevronRight />
          </Link>
        ) : (
          <span>
            {t('search.next')} <LuChevronRight />
          </span>
        )}
      </Button>
    </HStack>
  );
};

const NoResults = ({ q }) => {
  const t = useT();
  return (
  <Box py={10} textAlign="center">
    <Text fontSize="xl" mb={2}>
      {t('search.nothing', { q })}
    </Text>
    <Text color="muted" mb={6}>
      {t('search.hint')}
    </Text>
    <Text fontWeight="semibold" mb={3}>
      {t('search.missing')}
    </Text>
    <HStack justify="center" wrap="wrap" gap={2}>
      {[
        ['/games/create', t('lists.games.add')],
        ['/orgs/create', t('home.addOrg')],
        ['/events/create', t('lists.events.add')],
      ].map(([to, label]) => (
        <Button key={to} variant="outline" size="sm" asChild>
          <Link to={to}>
            <LuPlus />
            {label}
          </Link>
        </Button>
      ))}
    </HStack>
  </Box>
  );
};

const SearchPage = () => {
  const { q, kind, page, counts, results } = useLoaderData();
  const t = useT();

  if (!counts) {
    return (
      <Page>
        <PageHeader
          title={t('nav.search')}
          description={t('search.description')}
        />
      </Page>
    );
  }

  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const current = KINDS.find((k) => k.kind === kind);

  return (
    <Page>
      <PageHeader title={t('search.resultsFor', { q })} mb={4} />
      <Tabs q={q} kind={kind} counts={counts} />

      {total === 0 ? (
        <NoResults q={q} />
      ) : current ? (
        counts[kind] === 0 ? (
          <Text color="muted">
            {t(`search.none.${current.kind}`, { q })}
          </Text>
        ) : (
          <>
            <Results kind={kind} records={results[kind]} />
            <Pages q={q} kind={kind} page={page} count={counts[kind]} />
          </>
        )
      ) : (
        KINDS.filter((k) => counts[k.kind] > 0).map((k) => (
          <Section
            key={k.kind}
            title={t(`search.kind.${k.kind}`)}
            count={counts[k.kind]}
            countLabel={t(`search.word.${k.kind}`, { count: counts[k.kind] })}
            {...(counts[k.kind] > results[k.kind].length && {
              to: searchHref({ q, kind: k.kind }),
              linkLabel: t('search.seeAll', { what: t(`search.count.${k.kind}`, { count: counts[k.kind] }) }),
            })}
          >
            <Results kind={k.kind} records={results[k.kind]} />
          </Section>
        ))
      )}
    </Page>
  );
};

export default SearchPage;
