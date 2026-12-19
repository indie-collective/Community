import {
  Box,
  Text,
  Heading,
  Grid,
  Image,
  Flex,
  Button,
  useDisclosure,
  Link as ChakraLink,
  Stack,
  Dialog,
  Portal,
  HStack,
} from '@chakra-ui/react';

import { LuBadgeCheck, LuPlus, LuExternalLink, LuMapPin } from 'react-icons/lu';

import { useLoaderData, Form, isRouteErrorResponse, useRouteError, useRouteLoaderData, useSearchParams } from 'react-router';
import Link from '../components/Link';
import Label from '../components/Label';

import isAuthenticated from '../utils/isAuthenticated.server';
import { getOrganization } from '../data/organizations.server';
import { isVerified, myClaim } from '../data/claims.server';
import { ClaimDialog, ClaimStatus } from '../components/ClaimOrg';
import GameCard from '../components/GameCard';
import BlueskyPosts from '../components/BlueskyPosts';
import EventGrid from '../components/EventGrid';
import PlaceMap from '../components/PlaceMap';
import usePlaceholder from '../hooks/usePlaceholder';
import Markdown from '../components/Markdown';
import ActionMenu from '../components/ActionMenu';
import ShareMenu from '../components/ShareMenu';
import EmbedCode from '../components/EmbedCode';
import OpportunityList from '../components/OpportunityList';
import { listOpportunities } from '../data/opportunities.server';
import { isFeatureOn } from '../data/featureFlags.server';
import { isFollowing } from '../data/notifications.server';
import FollowButton from '../components/FollowButton';
import SourceCredit from '../components/SourceCredit';
import { listRecordSources } from '../data/sources.server';
import { ReportDuplicate } from '../components/Duplicates';
import { SubscribeMenu } from '../components/CalendarMenus';
import { Page, PageHeader, Section } from '../components/Page';
import { pageMeta, shareImage, summarize } from '../utils/meta';
import { pinColor } from '../utils/orgTypes';
import Empty, { EmptyAction } from '../components/Empty';
import { FaBluesky } from 'react-icons/fa6';
import { latestPosts } from '../utils/blueskyNews.server';
import { pageRecordId } from '../utils/pageRecord.server';
import { orgPath } from '../utils/slug';
import DialogClose from '../components/DialogClose';
import { metaT, useCountryName, useT } from '../i18n';

export const loader = async ({ request, params }) => {
  // By slug, an old slug or UUID; those redirect to the slug (#209).
  const id = await pageRecordId('organization', request, params.id);

  const currentUser = await isAuthenticated(request);

  const org = await getOrganization(id);

  if (!org) {
    throw new Response('Not Found', {
      status: 404,
    });
  }

  return {
    org,
    currentUser,
    // Behind their feature flag (/admin/flags).
    opportunities: (await isFeatureOn('opportunities', currentUser)) ? await listOpportunities({ organizationId: id }) : null,
    following: await isFollowing(currentUser?.id, 'organization', id),
    // #338: where some of it came from.
    sources: await listRecordSources('organization', id),
    // #426: kept by its own people, and whether the viewer is one.
    verified: await isVerified(id),
    claim: await myClaim(id, currentUser?.id),
    // #427: what it posts on Bluesky.
    posts: await latestPosts(org.bsky_handle),
  };
};

export const meta = ({ data, matches }) => {
  const t = metaT(matches);
  if (!data?.org) return [{ title: t('org.notFound') }];
  const { org } = data;
  // Without an "about", describe it from what we know (#196).
  const kind = t(org.type === 'association' ? 'org.metaAssociation' : 'org.metaStudio');
  const place = [org.location?.city, org.location?.country_code]
    .filter(Boolean)
    .join(', ');
  return pageMeta(matches, {
    title: org.name,
    description:
      summarize(org.about) || `${place ? t('org.metaIn', { kind, place }) : kind}.`,
    image: shareImage(org.logo, org.name),
    path: orgPath(org),
  });
};

const Org = () => {
  const placeholder = usePlaceholder('square');
  const { org, currentUser, opportunities, following, sources, verified, claim, posts } = useLoaderData();
  const [searchParams] = useSearchParams();
  const { features } = useRouteLoaderData('root') ?? {};
  const t = useT();
  const countryName = useCountryName();

  const deleteModal = useDisclosure();
  // #346
  const reportModal = useDisclosure();
  // #426
  const claimModal = useDisclosure();

  const {
    id,
    name,
    type,
    status,
    site,
    bsky_handle,
    about,
    location,
    logo,
    game_entity,
    entity_event,
  } = org;

  const games = game_entity.map(({ game }) => game);
  // Each game once per section, with every role it had there (#335).
  const byGame = (links) => [
    ...links
      .reduce((all, { game, role }) => {
        const roles = all.get(game.id)?.roles ?? [];
        return all.set(game.id, {
          game,
          roles: [...roles, role ?? 'developer'],
        });
      }, new Map())
      .values(),
  ];
  const published = byGame(
    game_entity.filter(({ role }) => role === 'publisher')
  );
  const made = byGame(game_entity.filter(({ role }) => role !== 'publisher'));
  const events = entity_event.map(({ event }) => event);

  return (
    <Page>
      {currentUser && <ClaimStatus org={org} claim={claim} verified={verified} result={searchParams.get('claim')} />}
      <Flex gap={{ base: 4, md: 5 }} align="flex-start" mb={{ base: 6, md: 8 }}>
        <Image
          boxSize={{ base: '72px', md: '96px' }}
          flexShrink={0}
          objectFit="cover"
          src={logo?.thumbnail_url ?? placeholder}
          alt=""
          borderRadius="card"
          bg="surface"
          // The clicked card's image moves here (view transitions, CardLink).
          data-vt-hero=""
          css={{ viewTransitionName: 'record-image' }}
        />
        <PageHeader
          flex="1"
          minW={0}
          mb={0}
          // What kind of page this is, and where (design pass).
          eyebrow={[
            type && t(`orgType.${type}`),
            location &&
              [location.city, countryName(location.country_code)]
                .filter(Boolean)
                .join(', '),
          ]
            .filter(Boolean)
            .join(' · ')}
          title={name}
          actions={
            <>
              <ShareMenu title={name} path={orgPath(org)} />
              {currentUser && <FollowButton type="organization" id={id} following={following} />}
              {/* #342: its events in a calendar app. */}
              {entity_event.length > 0 && (
                <SubscribeMenu label={t('org.eventsCalendar')} calendarPath={`${orgPath(org)}/calendar.ics`} />
              )}
              {currentUser && (
                <ActionMenu
                  editLink={`/org/${id}/edit`}
                  onDelete={currentUser.isAdmin ? deleteModal.onOpen : undefined}
                  onReportDuplicate={reportModal.onOpen}
                  onClaim={currentUser.canEdit && !claim ? claimModal.onOpen : undefined}
                  claimLabel={t(type === 'association' ? 'claim.mine.association' : 'claim.mine.studio')}
                />
              )}
            </>
          }
        >
          <HStack gap={4} wrap="wrap" fontSize="sm" color="muted">
            {verified && (
              <HStack gap={1} color="fg" title={t('claim.verifiedHelp')} data-testid="verified">
                <LuBadgeCheck aria-hidden />
                <Text fontWeight="medium">{t('claim.verified')}</Text>
              </HStack>
            )}
            {status && status !== 'active' && (
              <Label tone="neutral">{t(`orgStatus.${status}`)}</Label>
            )}
            {location && (
              <HStack gap={1}>
                <LuMapPin />
                <Text>
                  {[location.city, location.region].filter(Boolean).join(', ')}
                  {(location.city || location.region) && ', '}
                  <ChakraLink asChild>
                    <Link
                      to={`/country/${location.country_code.toLowerCase()}`}
                    >
                      {countryName(location.country_code)}
                    </Link>
                  </ChakraLink>
                </Text>
              </HStack>
            )}
            {site && (
              <ChakraLink href={site} target="_blank" rel="noopener noreferrer">
                {site.replace(/https?:\/\//, '').replace(/\/$/, '')}
                <LuExternalLink />
              </ChakraLink>
            )}
            {bsky_handle && (
              <ChakraLink
                href={`https://bsky.app/profile/${bsky_handle}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Bluesky: @${bsky_handle}`}
              >
                <FaBluesky />@{bsky_handle}
              </ChakraLink>
            )}
          </HStack>
        </PageHeader>
      </Flex>

      {/* #337: where it is, at city level. */}
      {location?.latitude && location?.longitude && (
        <PlaceMap
          location={location}
          id={id}
          color={pinColor(type)}
          logo={logo}
          label={
            [location.city, countryName(location.country_code)]
              .filter(Boolean)
              .join(', ') || name
          }
        />
      )}

      {about && (
        <Box mb={{ base: 8, md: 10 }} maxW="2xl">
          <Markdown value={about} />
          <SourceCredit sources={sources} field="about" value={about} />
        </Box>
      )}
      {[
        // #331: what it published apart from what it made or helped with.
        [t('nav.games'), made],
        [t('org.publishedTitle'), published],
      ].map(
        ([heading, links]) =>
          links.length > 0 && (
            <Section key={heading} title={heading} count={links.length} countLabel={t('count.games', { count: links.length })}>
              <Grid
                gap={3}
                templateColumns={[
                  'repeat(2, 1fr)',
                  'repeat(2, 1fr)',
                  'repeat(3, 1fr)',
                  'repeat(4, 1fr)',
                ]}
              >
                {links.map(({ game, roles }) => (
                  <Box minW={0} key={game.id}>
                    <GameCard {...game} showStudio={false} />
                    {/* #40: how this organisation took part, when not only as the developer. */}
                    {roles.some(
                      (role) => role !== 'developer' && role !== 'publisher'
                    ) && (
                      <Text fontSize="sm" color="muted" mt={1}>
                        {roles.map((role) => t(`gameRole.${role}`)).join(', ')}
                      </Text>
                    )}
                  </Box>
                ))}
              </Grid>
            </Section>
          )
      )}
      <BlueskyPosts posts={posts} handle={bsky_handle} />
      {events.length > 0 && (
        <Section title={t('org.hostedEvents')} count={events.length} countLabel={t('count.events', { count: events.length })}>
          <EventGrid events={events} />
        </Section>
      )}
      {/* Empty sections stay hidden from visitors; members get a way in (#198). */}
      {currentUser && (games.length === 0 || events.length === 0) && (
        <Stack gap={2} mb={{ base: 8, md: 10 }}>
          {games.length === 0 && (
            <Empty action={<EmptyAction to="/games/create">{t('lists.games.add')}</EmptyAction>}>
              {t('org.noGames')}
            </Empty>
          )}
          {events.length === 0 && (
            <Empty action={<EmptyAction to="/events/create">{t('lists.events.add')}</EmptyAction>}>
              {t('org.noEvents')}
            </Empty>
          )}
        </Stack>
      )}
      {currentUser && (
        <Box>
          <Dialog.Root
            open={deleteModal.open}
            onOpenChange={(e) => {
              if (!e.open) {
                deleteModal.onClose();
              }
            }}
          >
            <Portal>
              <Dialog.Backdrop />
              <Dialog.Positioner>
                <Dialog.Content action={`./delete`} method="post" asChild>
                  <Form>
                    <Dialog.Header>{t('org.deleteTitle')}</Dialog.Header>
                    <DialogClose />
                    <Dialog.Body>
                      <Text>{t('record.deleteConfirm', { name })}</Text>
                    </Dialog.Body>
                    <Dialog.Footer>
                      <Button
                        type="submit"
                        loading={false}
                        loadingText={t('record.deleting')}
                        colorPalette="red"
                        mr={3}
                      >
                        {t('actions.delete')}
                      </Button>
                      <Button variant="ghost" onClick={deleteModal.onClose}>
                        {t('actions.cancel')}
                      </Button>
                    </Dialog.Footer>
                  </Form>
                </Dialog.Content>
              </Dialog.Positioner>
            </Portal>
          </Dialog.Root>
        </Box>
      )}
      {/* #345: what it's looking for. */}
      {opportunities && (opportunities.length > 0 || currentUser) && (
        <Section
          title={t('nav.opportunities')}
          aside={
            currentUser && (
              <Button asChild size="sm" variant="outline">
                <Link to={`/opportunities/new?for=organization:${id}`}>{t('opportunity.post')}</Link>
              </Button>
            )
          }
        >
          {opportunities.length > 0 ? (
            <OpportunityList opportunities={opportunities} currentUser={currentUser} showFor={false} />
          ) : (
            <Empty>{t('opportunity.emptyHint')}</Empty>
          )}
        </Section>
      )}
      {/* #349: its games or events on its own site. */}
      {/* The widgets go with the API, behind its flag (/admin/flags). */}
      {features?.api && (games.length > 0 || events.length > 0) && (
        <EmbedCode org={org} hasGames={games.length > 0} hasEvents={events.length > 0} />
      )}
      {currentUser && <ClaimDialog org={org} isOpen={claimModal.open} onClose={claimModal.onClose} />}
      {currentUser && (
        <ReportDuplicate kind="organization" id={id} isOpen={reportModal.open} onClose={reportModal.onClose} />
      )}
    </Page>
  );
};

export function ErrorBoundary() {
  const error = useRouteError();
  const t = useT();

  if (isRouteErrorResponse(error)) {
    return (
      <Stack textAlign="center" mt={20}>
        <Heading>{t('org.notFound')}</Heading>
        <Text>{t('record.createIt')}</Text>
        <Box mt={10}>
          <Button m="auto" mb={10} size="lg" asChild>
            <Link to="/orgs/create">
              <LuPlus />
              {t('add.organization')}
            </Link>
          </Button>
        </Box>
      </Stack>
    );
  }

  return <Text>{t('error.generic')}</Text>;
}

export default Org;
