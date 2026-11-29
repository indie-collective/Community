import {
  Box,
  Grid,
  Link as ChakraLink,
  SimpleGrid,
  Stack,
  Text,
} from '@chakra-ui/react';
import { redirect, useLoaderData } from 'react-router';
import Link from '../components/Link';

import { countPlaces, getCountryOverview } from '../data/countries.server';
import isAuthenticated from '../utils/isAuthenticated.server';
import countryNames from '../assets/countries.json';
import { Page, PageHeader, Section } from '../components/Page';
import EventGrid from '../components/EventGrid';
import VenueCard from '../components/VenueCard';
import GameCard from '../components/GameCard';
import Empty, { EmptyAction } from '../components/Empty';
import { pageMeta } from '../utils/meta';
import { associationsByCity, citiesOf } from '../utils/countryOverview';
import countryMaps from '../assets/countryMaps.json';
import CountryMap from '../components/CountryMap';
import CityList from '../components/CityList';
import { SubscribeMenu } from '../components/CalendarMenus';
import FollowButton from '../components/FollowButton';
import { isFollowing } from '../data/notifications.server';
import { orgPath } from '../utils/slug';
import { countryName, formatNumber, metaLanguage, translate, useLanguage, useT } from '../i18n';

// A country page is the overview of its indie scene, for newcomers and
// peers, and for search (#258). /places is for exploring on a map.
export const loader = async ({ request, params }) => {
  if (!params.code) {
    return redirect('/countries');
  }

  const countryCode = params.code.toUpperCase();

  // A country exists here once something is placed in it.
  const places = countryNames[countryCode] ? await countPlaces(countryCode) : 0;
  if (places === 0) {
    throw new Response('Not Found', { status: 404 });
  }

  const [
    { orgs, gameCount, recentGames, eventCount, upcomingEvents, venues },
    currentUser,
  ] = await Promise.all([
    getCountryOverview(countryCode),
    isAuthenticated(request),
  ]);

  const associations = orgs.filter((org) => org.type === 'association');
  const cities = citiesOf(orgs);

  return {
    country: {
      code: countryCode,
      name: countryNames[countryCode],
      counts: {
        studios: orgs.filter((org) => org.type === 'studio').length,
        associations: associations.length,
        games: gameCount,
        events: eventCount,
        cities: cities.length,
      },
      cities,
      hasMap: countryMaps.includes(countryCode),
      associations: associationsByCity(associations).map(
        ({ city, associations: list }) => ({
          city,
          associations: list.map(({ id, name }) => ({ id, name })),
        })
      ),
      recentGames,
      upcomingEvents,
      venues,
    },
    currentUser,
    // #343
    following: await isFollowing(currentUser?.id, 'country', countryCode),
  };
};

export const meta = ({ data, matches, location }) => {
  const language = metaLanguage(matches);
  const t = (key, values) => translate(language, key, values);
  if (!data?.country) return [{ title: t('country.notFound') }];
  const { code, counts } = data.country;
  const name = countryName(language, code) ?? data.country.name;
  return pageMeta(matches, {
    title: t('country.metaTitle', { name }),
    description: t('country.metaDescription', {
      name,
      studios: t('search.count.studio', { count: counts.studios }),
      associations: t('search.count.association', { count: counts.associations }),
      cities: t('country.cities', { count: counts.cities }),
      games: t('search.count.game', { count: counts.games }),
    }),
    path: location.pathname,
  });
};

const MoreLink = ({ to, children }) => (
  <ChakraLink asChild textDecoration="underline">
    <Link to={to}>{children}</Link>
  </ChakraLink>
);

// Associations are listed for the cities with the most first; the rest fold.
const FIRST_CITIES = 12;

const AssociationGroups = ({ groups }) => {
  const t = useT();
  return (
  <Grid
    templateColumns="repeat(auto-fill, minmax(min(100%, 10rem), 1fr))"
    columnGap={8}
    rowGap={5}
  >
    {groups.map(({ city, associations: list }) => (
      <Box key={city ?? '—'}>
        <Text fontWeight="semibold" mb={1}>
          {city ?? t('country.elsewhere')}
        </Text>
        <Stack as="ul" listStyle="none" gap={0.5}>
          {list.map((association) => (
            <li key={association.id}>
              <ChakraLink asChild>
                <Link to={orgPath(association)}>{association.name}</Link>
              </ChakraLink>
            </li>
          ))}
        </Stack>
      </Box>
    ))}
  </Grid>
  );
};

const CountryPage = () => {
  const { country, currentUser, following } = useLoaderData();
  const t = useT();
  const language = useLanguage();
  const {
    code,
    counts,
    cities,
    hasMap,
    associations,
    recentGames,
    upcomingEvents,
    venues,
  } = country;
  const name = countryName(language, code) ?? country.name;

  const stats = [
    [counts.studios, 'search.word.studio', `/studios?country=${code}`],
    [counts.associations, 'search.word.association', `/associations?country=${code}`],
    [counts.games, 'search.word.game', `/games?country=${code}`],
    [counts.events, 'country.upcomingWord', `/events?country=${code}`],
  ];

  return (
    <Page>
      <PageHeader
        eyebrow={t('country.kind')}
        title={t('country.title', { name })}
        actions={
          <>
            {currentUser && <FollowButton type="country" id={code} following={following} />}
            {/* #342: its events in a calendar app, and what's new there. */}
            <SubscribeMenu
              calendarPath={`/country/${code.toLowerCase()}/calendar.ics`}
              feedPath={`/feed.xml?country=${code}`}
            />
          </>
        }
      />

      <SimpleGrid
        as="ul"
        listStyle="none"
        columns={{ base: 2, md: 4 }}
        gap={3}
        mb={12}
      >
        {stats.map(([value, word, to]) => (
          <Box as="li" key={word}>
            <ChakraLink
              asChild
              display="block"
              h="100%"
              p={4}
              borderRadius="card"
              borderWidth="1px"
              bg="bg.panel"
              _hover={{
                textDecoration: 'none',
                borderColor: 'border.emphasized',
              }}
            >
              <Link to={to}>
                <Text fontSize="3xl" fontWeight="bold" lineHeight="1">
                  {formatNumber(language, value)}
                </Text>
                <Text color="muted" mt={1}>
                  {t(word, { count: value })}
                </Text>
              </Link>
            </ChakraLink>
          </Box>
        ))}
      </SimpleGrid>

      {hasMap && cities.some((city) => city.lat != null) ? (
        <Section title={t('country.where', { name })}>
          <CountryMap code={code} name={name} cities={cities} />
        </Section>
      ) : (
        <Section title={t('country.citiesTitle')}>
          <CityList cities={cities} />
        </Section>
      )}

      <Section
        title={t('nav.associations')}
        aside={
          counts.associations > 0 && (
            <MoreLink to={`/associations?country=${code}`}>
              {t('country.allAssociations', { name })}
            </MoreLink>
          )
        }
      >
        {associations.length > 0 ? (
          <>
            <AssociationGroups groups={associations.slice(0, FIRST_CITIES)} />
            {associations.length > FIRST_CITIES && (
              // Still in the HTML, for search; only folded away on screen.
              <Box as="details" mt={5}>
                <Box as="summary" cursor="pointer" textDecoration="underline">
                  {t('country.moreCities', { count: associations.length - FIRST_CITIES })}
                </Box>
                <Box mt={5}>
                  <AssociationGroups
                    groups={associations.slice(FIRST_CITIES)}
                  />
                </Box>
              </Box>
            )}
          </>
        ) : (
          <Empty
            action={
              currentUser && (
                <EmptyAction to="/orgs/create?type=association">{t('lists.association.add')}</EmptyAction>
              )
            }
          >
            {t('country.noAssociations', { name })}
          </Empty>
        )}
      </Section>

      {recentGames.length > 0 && (
        <Section
          title={t('country.games', { name })}
          aside={
            <MoreLink to={`/games?country=${code}`}>
              {t('country.allGames', { count: counts.games })}
            </MoreLink>
          }
        >
          <Grid
            gap={3}
            templateColumns={[
              'repeat(2, 1fr)',
              'repeat(2, 1fr)',
              'repeat(3, 1fr)',
              'repeat(4, 1fr)',
            ]}
          >
            {recentGames.map((game) => (
              <Box minW={0} key={game.id}>
                <GameCard {...game} />
              </Box>
            ))}
          </Grid>
        </Section>
      )}

      <Section
        title={t('atlas.upcomingEvents')}
        aside={
          <MoreLink to={`/events?country=${code}`}>
            {t('country.allEvents', { name })}
          </MoreLink>
        }
      >
        {upcomingEvents.length > 0 ? (
          <EventGrid events={upcomingEvents} />
        ) : (
          <Empty
            picture
            action={currentUser && <EmptyAction to="/events/create">{t('lists.events.add')}</EmptyAction>}
          >
            {t('country.noEvents', { name })}
          </Empty>
        )}
      </Section>

      {venues.length > 0 && (
        <Section title={t('venue.venues')}>
          <Grid
            gap={3}
            templateColumns={['1fr', 'repeat(2, 1fr)', 'repeat(3, 1fr)']}
          >
            {venues.map((venue) => (
              <Box minW={0} key={venue.id}>
                <VenueCard {...venue} />
              </Box>
            ))}
          </Grid>
        </Section>
      )}
    </Page>
  );
};

export default CountryPage;
