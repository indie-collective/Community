import { Box, Link as ChakraLink, Stack, Text } from '@chakra-ui/react';
import { LuExternalLink, LuMapPin } from 'react-icons/lu';
import { useLoaderData } from 'react-router';

import ActionMenu from '../components/ActionMenu';
import Empty from '../components/Empty';
import EventGrid from '../components/EventGrid';
import Link from '../components/Link';
import Markdown from '../components/Markdown';
import { Page, PageHeader, Section } from '../components/Page';
import PlaceMap from '../components/PlaceMap';
import { listVenueEvents } from '../data/events.server';
import { getVenue } from '../data/venues.server';
import isAuthenticated from '../utils/isAuthenticated.server';
import { pageMeta, summarize } from '../utils/meta';
import { pinColor } from '../utils/orgTypes';
import { pageRecordId } from '../utils/pageRecord.server';
import { venuePath } from '../utils/slug';
import { countryName, metaLanguage, translate, useLanguage, useT } from '../i18n';

export const loader = async ({ request, params }) => {
  // By slug, an old slug or UUID; those redirect to the slug (#209).
  const id = await pageRecordId('venue', request, params.id);
  const [venue, events, currentUser] = await Promise.all([
    getVenue(id),
    listVenueEvents(id),
    isAuthenticated(request),
  ]);
  if (!venue) throw new Response('Not Found', { status: 404 });
  return { venue, events, currentUser };
};

const placeOf = (location, language) =>
  [location?.city, countryName(language, location?.country_code) ?? location?.country_code]
    .filter(Boolean)
    .join(', ');

export const meta = ({ data, matches }) => {
  const language = metaLanguage(matches);
  const t = (key, values) => translate(language, key, values);
  if (!data?.venue) return [{ title: t('venue.notFound') }];
  const { venue } = data;
  const place = placeOf(venue.location, language);
  const where = place ? `${venue.name}, ${place}` : venue.name;
  return pageMeta(matches, {
    title: `${venue.name} | ${t('venue.venues')}`,
    shareTitle: venue.name,
    description: summarize(venue.about) || t('venue.metaEvents', { where }),
    path: venuePath(venue),
  });
};

const Venue = () => {
  const { venue, events, currentUser } = useLoaderData();
  const { id, name, about, site, location } = venue;
  const t = useT();
  const language = useLanguage();
  const place = placeOf(location, language);
  const address = [location?.street, location?.city].filter(Boolean).join(', ');
  return (
    <Page>
      <PageHeader
        eyebrow={[t('venue.kind'), place].filter(Boolean).join(' · ')}
        title={name}
        actions={currentUser && <ActionMenu editLink={`/venue/${id}/edit`} />}
      >
        <Stack gap={1} color="muted">
          {location && (
            <Text display="flex" alignItems="flex-start" gap={2}>
              <Box as="span" mt="3px">
                <LuMapPin />
              </Box>
              <span>
                {[location.street, location.city, location.region].filter(Boolean).join(', ')}
                {location.country_code && (
                  <>
                    {(location.street || location.city || location.region) && ', '}
                    <ChakraLink asChild>
                      <Link to={`/country/${location.country_code.toLowerCase()}`}>
                        {countryName(language, location.country_code) ?? location.country_code}
                      </Link>
                    </ChakraLink>
                  </>
                )}
              </span>
            </Text>
          )}
          {site && (
            <ChakraLink href={site} target="_blank" rel="noopener noreferrer">
              {t('event.website')}
              <LuExternalLink />
            </ChakraLink>
          )}
        </Stack>
      </PageHeader>

      {location?.latitude != null && location?.longitude != null && (
        <PlaceMap location={location} id={id} color={pinColor('event')} label={name} address={address} />
      )}

      {about && (
        <Section title={t('footer.about')} maxW="2xl">
          <Markdown value={about} />
        </Section>
      )}

      <Section title={t('atlas.upcomingEvents')}>
        {events.upcoming.length > 0 ? (
          <EventGrid events={events.upcoming} />
        ) : (
          <Empty>{t('venue.nothingPlanned')}</Empty>
        )}
      </Section>

      {events.past.length > 0 && (
        <Section title={t('venue.pastEvents')}>
          <EventGrid events={events.past} />
        </Section>
      )}
    </Page>
  );
};

export default Venue;
