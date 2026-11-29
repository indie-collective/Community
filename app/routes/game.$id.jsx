import {
  Box,
  Stack,
  Heading,
  Text,
  Grid,
  AspectRatio,
  Button,
  useDisclosure,
  Dialog,
  Portal,
  Link as ChakraLink,
} from '@chakra-ui/react';
import { LuPlus, LuExternalLink } from 'react-icons/lu';

import {
  Form,
  isRouteErrorResponse,
  useFetcher,
  useLoaderData,
  useRouteError,
} from 'react-router';
import Link from '../components/Link';

import isAuthenticated from '../utils/isAuthenticated.server';
import { getGame } from '../data/games.server';
import OrgCard from '../components/OrgCard';
// Named, not default: React Router wraps a route module's default export and
// drops the props passed to it here.
import { LinkPicker, ORGANIZATION_CREATE } from '../components/RecordPicker';
import Markdown from '../components/Markdown';
import MotionGallery from '../components/MotionGallery';
import ActionMenu from '../components/ActionMenu';
import ShareMenu from '../components/ShareMenu';
import OpportunityList from '../components/OpportunityList';
import { listOpportunities } from '../data/opportunities.server';
import { isFeatureOn } from '../data/featureFlags.server';
import { isFollowing } from '../data/notifications.server';
import FollowButton from '../components/FollowButton';
import SourceCredit from '../components/SourceCredit';
import { listRecordSources } from '../data/sources.server';
import { ReportDuplicate } from '../components/Duplicates';
import { Page, PageHeader, Section } from '../components/Page';
import TagList from '../components/TagList';
import { GAME_ROLES } from '../utils/gameRoles';
import { gameShareImage, pageMeta, summarize } from '../utils/meta';
import Empty from '../components/Empty';
import GameTimeline from '../components/GameTimeline';
import { pageRecordId } from '../utils/pageRecord.server';
import { gamePath } from '../utils/slug';
import DialogClose from '../components/DialogClose';
import { formatList, metaLanguage, translate, useLanguage, useT } from '../i18n';

export const loader = async ({ request, params, context }) => {
  // By slug, an old slug or UUID; those redirect to the slug (#209).
  const id = await pageRecordId('game', request, params.id);

  // Stale IGDB data is refreshed after the response (#254).
  const game = await getGame(id, { context });

  if (!game)
    throw new Response('Not Found', {
      status: 404,
    });

  const currentUser = await isAuthenticated(request);
  const data = {
    game,
    currentUser,
    // Behind their feature flag (/admin/flags).
    opportunities: (await isFeatureOn('opportunities', currentUser)) ? await listOpportunities({ gameId: id }) : null,
    following: await isFollowing(currentUser?.id, 'game', id),
    // #338: where some of it came from.
    sources: await listRecordSources('game', id),
  };

  return data;
};

export const meta = ({ data, matches }) => {
  const language = metaLanguage(matches);
  const t = (key, values) => translate(language, key, values);
  if (!data?.game)
    return [
      {
        title: t('game.notFoundTitle'),
      },
    ];
  const { game } = data;
  // Without an "about", describe it from what we know (#196).
  const studios = (game.entities ?? [])
    .map((entity) => entity?.name)
    .filter(Boolean);
  const tags = (game.tags ?? []).map((tag) => tag?.name).filter(Boolean);
  const generated = [
    studios.length ? t('game.metaBy', { studios: formatList(language, studios) }) : t('game.metaIndie'),
    tags.length ? t('game.metaTagged', { tags: tags.join(', ') }) : '',
  ]
    .filter(Boolean)
    .join(', ');
  return pageMeta(matches, {
    title: `${game.name} - ${t('nav.games')}`,
    shareTitle: game.name,
    description: summarize(game.about) || `${generated}.`,
    image: gameShareImage(game),
    path: gamePath(game),
  });
};

const Game = () => {
  const { game, currentUser, opportunities, following, sources } = useLoaderData();
  const fetcher = useFetcher();
  const t = useT();
  const language = useLanguage();

  const deleteModal = useDisclosure();
  // #346
  const reportModal = useDisclosure();

  const {
    id,
    name,
    site,
    about,
    game_image,
    game_entity,
    game_tag,
    game_event,
    game_milestone,
    igdb_game,
  } = game;
  const images = game_image.map(({ image }) => image);
  const tags = game_tag.map(({ tag }) => tag);
  // A studio with two roles (#335) is credited twice but is one studio.
  const entities = [
    ...new Map(game_entity.map(({ entity }) => [entity.id, entity])).values(),
  ];
  const rolesOf = (orgId) =>
    game_entity
      .filter(({ entity }) => entity.id === orgId)
      .map(({ role }) => role ?? 'developer');
  const events = game_event.map(({ event }) => event);

  const igdb_images = igdb_game
    ? igdb_game.screenshots.map((image) => ({
        external: true,
        url: image.url.replace('t_thumb', 't_screenshot_huge'),
        thumbnail_url: image.url.replace('t_thumb', 't_screenshot_med'),
      }))
    : [];
  const gallery = images.concat(igdb_images);
  // Members get the gallery without pictures too: it's where they add them.
  const hasPictures = gallery.length > 0 || Boolean(currentUser);
  const hasDetails = tags.length > 0 || Boolean(about) || Boolean(site);

  // What kind of page this is, and who made it (design pass).
  const makers = entities.slice(0, 2).map((entity) => entity.name);
  const eyebrow = [
    t('game.kind'),
    makers.length > 0 &&
      t('game.by', {
        names: formatList(language, entities.length > 2 ? [...makers, t('game.others')] : makers),
      }),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Page>
      <PageHeader
        eyebrow={eyebrow}
        title={name}
        actions={
          <>
            <ShareMenu title={name} path={gamePath(game)} />
            {currentUser && <FollowButton type="game" id={id} following={following} />}
            {currentUser && (
              <ActionMenu
                editLink={`/game/${id}/edit`}
                onDelete={currentUser.isAdmin ? deleteModal.onOpen : undefined}
                onReportDuplicate={reportModal.onOpen}
              />
            )}
          </>
        }
      />
      {/* The pictures and what the game is, side by side on wide screens
          (the pictures first on narrow ones). */}
      <Grid
        mb={{ base: 8, md: 10 }}
        gap={{ base: 5, lg: 8 }}
        alignItems="start"
        templateColumns={{
          base: 'minmax(0, 1fr)',
          lg: hasPictures && hasDetails ? 'minmax(0, 1.65fr) minmax(0, 1fr)' : 'minmax(0, 1fr)',
        }}
      >
        {hasPictures && (
          <MotionGallery
            gameId={id}
            gameName={name}
            images={gallery}
            currentUser={currentUser}
            fetcher={fetcher}
          />
        )}

        {hasDetails && (
          <Stack gap={4} align="flex-start" maxW="540px">
            {tags?.length > 0 && <TagList tags={tags} size="md" linked />}

            {about && (
              <Box>
                <Markdown value={about} />
                <SourceCredit sources={sources} field="about" value={about} />
              </Box>
            )}

            {site && (
              <Button asChild variant="outline">
                <ChakraLink
                  href={site}
                  title={site.replace(/https?:\/\//, '')}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t('record.visitWebsite')}
                  <LuExternalLink />
                </ChakraLink>
              </Button>
            )}
          </Stack>
        )}
      </Grid>
      {(currentUser || entities.length > 0) && (
        <Section title={t('game.madeBy')}>
          <Grid
            gap={2}
            templateColumns="repeat(auto-fill, minmax(220px, 1fr))"
          >
            {game_entity.map(({ entity: author, role }) => (
              <OrgCard
                key={`${author.id}-${role}`}
                {...author}
                involvement={role ?? 'developer'}
                // #335: its other roles on this game, which it can't take twice.
                takenRoles={rolesOf(author.id).filter(
                  (other) => other !== role
                )}
                onInvolvementChange={
                  currentUser
                    ? (newRole) =>
                        fetcher.submit(
                          { id: author.id, from: role, role: newRole },
                          {
                            method: 'post',
                            action: `/game/${id}/companies/role`,
                          }
                        )
                    : undefined
                }
                onRemove={
                  currentUser
                    ? () =>
                        fetcher.submit(
                          { id: author.id, role },
                          {
                            method: 'post',
                            action: `/game/${id}/companies/delete`,
                          }
                        )
                    : null
                }
              />
            ))}
            {currentUser && entities.length === 0 && (
              <Empty gridColumn="1 / -1">{t('game.noAuthors')}</Empty>
            )}
            {currentUser && (
              <LinkPicker
                label={t('game.addAuthor')}
                source="/search-org"
                triggerProps={{ alignSelf: 'center', justifySelf: 'flex-start' }}
                // Credited again, a studio takes another role (#335): only
                // those with every role are left out.
                excludedIds={entities
                  .map((entity) => entity.id)
                  .filter((orgId) => rolesOf(orgId).length === GAME_ROLES.length)}
                createOptions={ORGANIZATION_CREATE}
                onSelect={(author) =>
                  fetcher.submit(
                    { id: author.id },
                    { method: 'post', action: `/game/${id}/companies/add` }
                  )
                }
                // Not found: added, linked, then opened to fill in (#374).
                onCreate={(record) =>
                  fetcher.submit(record, { method: 'post', action: `/game/${id}/companies/add` })
                }
              />
            )}
          </Grid>
        </Section>
      )}
      <GameTimeline
        gameId={id}
        milestones={game_milestone}
        events={events}
        igdbReleaseDate={igdb_game?.first_release_date}
        currentUser={currentUser}
      />
      {igdb_game?.videos.length > 0 && (
        <Section title={t('game.videos')}>
          <Grid
            gap={3}
            templateColumns={[
              'repeat(1, 1fr)',
              'repeat(2, 1fr)',
              'repeat(3, 1fr)',
            ]}
          >
            {igdb_game?.videos?.map(({ id, name, video_id }) => (
              <AspectRatio key={id} ratio={16 / 9}>
                <Box
                  as="iframe"
                  objectFit="cover"
                  width="100%"
                  height="100%"
                  title={name}
                  src={`https://www.youtube.com/embed/${video_id}`}
                  allowFullScreen
                />
              </AspectRatio>
            ))}
          </Grid>
        </Section>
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
                <Dialog.Content
                  action={`/game/${id}/delete`}
                  method="post"
                  asChild
                >
                  <Form>
                    <Dialog.Header>{t('game.deleteTitle')}</Dialog.Header>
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
                <Link to={`/opportunities/new?for=game:${id}`}>{t('opportunity.post')}</Link>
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
      {currentUser && (
        <ReportDuplicate kind="game" id={id} isOpen={reportModal.open} onClose={reportModal.onClose} />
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
        <Heading>{t('game.notFound')}</Heading>
        <Text>{t('record.createIt')}</Text>
        <Box mt={10}>
          <Button m="auto" mb={10} size="lg" asChild>
            <Link to="/games/create">
              <LuPlus />
              {t('add.game')}
            </Link>
          </Button>
        </Box>
      </Stack>
    );
  }

  return <Text>{t('error.generic')}</Text>;
}

export default Game;
