import { Alert, Avatar, Box, HStack, Link as ChakraLink, List, Text } from '@chakra-ui/react';
import { FaBluesky } from 'react-icons/fa6';
import { LuBadgeCheck } from 'react-icons/lu';
import { useLoaderData } from 'react-router';

import AchievementShelf from '../components/AchievementBadge';
import EventGrid from '../components/EventGrid';
import Empty from '../components/Empty';
import Link from '../components/Link';
import Markdown from '../components/Markdown';
import { Page, PageHeader, Section } from '../components/Page';
import { getPublicProfile } from '../data/profiles.server';
import isAuthenticated from '../utils/isAuthenticated.server';
import { pageMeta, summarize } from '../utils/meta';
import { formatNumber, metaT, useLanguage, useT } from '../i18n';

// A member's public page (#341): who they are, the events they go to, and
// what they've added to the directory.
export const loader = async ({ request, params }) => {
  const viewer = await isAuthenticated(request);
  const profile = await getPublicProfile(params.username, { viewerId: viewer?.id });
  if (!profile) throw new Response('Not Found', { status: 404 });
  return { profile };
};

const fullName = (profile) => profile.first_name ?? '';

export const meta = ({ data, matches }) => {
  const t = metaT(matches);
  return data
    ? pageMeta(matches, {
        title: `${fullName(data.profile)} (@${data.profile.username})`,
        description:
          summarize(data.profile.about) ||
          t('profile.metaDescription', { name: fullName(data.profile) || `@${data.profile.username}` }),
        image: data.profile.avatar?.url,
        path: `/people/${data.profile.username}`,
        type: 'profile',
      })
    : [{ title: t('notFound.title') }];
};

const PersonPage = () => {
  const { profile } = useLoaderData();
  const { username, about, bsky_handle, avatar, since, attending, contributions, own, hidden, represents = [] } = profile;
  const name = fullName(profile);
  const t = useT();
  const language = useLanguage();

  return (
    <Page>
      {own && hidden && (
        <Alert.Root status="info" mb={6}>
          <Alert.Indicator />
          <Alert.Title>
            {t('profile.hidden')}{' '}
            <ChakraLink asChild>
              <Link to="/profile/edit">{t('profile.showIt')}</Link>
            </ChakraLink>
          </Alert.Title>
        </Alert.Root>
      )}
      <HStack gap={{ base: 4, md: 6 }} align="center" mb={{ base: 6, md: 8 }}>
        <Avatar.Root size="2xl">
          <Avatar.Fallback name={name || username} />
          {avatar && <Avatar.Image src={avatar.thumbnail_url} alt="" />}
        </Avatar.Root>
        <PageHeader
          mb={0}
          flex="1"
          minW={0}
          eyebrow={t('profile.memberSince', { year: String(new Date(since).getUTCFullYear()) })}
          title={name || `@${username}`}
          actions={
            own && (
              <ChakraLink asChild fontSize="sm">
                <Link to="/profile/edit">{t('profile.edit')}</Link>
              </ChakraLink>
            )
          }
        >
          <HStack gap={4} wrap="wrap" color="muted" fontSize="sm">
            <Text>@{username}</Text>
            {bsky_handle && (
              <ChakraLink href={`https://bsky.app/profile/${bsky_handle}`} target="_blank" rel="noopener noreferrer">
                <FaBluesky />@{bsky_handle}
              </ChakraLink>
            )}
            {/* #426 */}
            {represents.length > 0 && (
              <HStack gap={1} wrap="wrap" data-testid="represents">
                <LuBadgeCheck aria-hidden />
                <Text>{t('claim.represents')}</Text>
                {represents.map((org, i) => (
                  <Text as="span" key={org.id}>
                    <ChakraLink asChild>
                      <Link to={org.path}>{org.name}</Link>
                    </ChakraLink>
                    {i < represents.length - 1 && ','}
                  </Text>
                ))}
              </HStack>
            )}
          </HStack>
        </PageHeader>
      </HStack>

      {about && (
        <Box mb={{ base: 8, md: 10 }} maxW="2xl">
          <Markdown value={about} />
        </Box>
      )}

      <Section title={t('profile.contributions')}>
        {/* #339: from missions and every edit. */}
        <Box mb={5} data-testid="badges">
          <Text mb={profile.badges.length > 0 ? 4 : 0}>
            <b>{formatNumber(language, profile.points)}</b> {t('profile.points', { count: profile.points })} ·{' '}
            <b>{formatNumber(language, profile.completed)}</b> {t('profile.completed', { count: profile.completed })}
          </Text>
          {/* Their badges, as medals (#377). */}
          {profile.badges.length > 0 && <AchievementShelf achievements={profile.badges} />}
        </Box>
        <Text mb={4} data-testid="contribution-counts">
          {t('profile.counts', {
            added: t('profile.records', { count: contributions.added }),
            edited: t('profile.edits', { count: contributions.edited }),
          })}
        </Text>
        {contributions.latest.length > 0 && (
          <List.Root gap={1} ps={5}>
            {contributions.latest.map((change) => (
              <List.Item key={change.id}>
                {t(`profile.${change.operation === 'create' ? 'added' : 'edited'}.${change.kind}`)}{' '}
                <ChakraLink asChild>
                  <Link to={change.path}>{change.name}</Link>
                </ChakraLink>{' '}
                <Text as="span" color="muted" fontSize="sm">
                  {t('profile.on')}{' '}
                  <time dateTime={new Date(change.created_at).toISOString()}>
                    {new Date(change.created_at).toLocaleDateString(language, {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                      timeZone: 'UTC',
                    })}
                  </time>
                </Text>
              </List.Item>
            ))}
          </List.Root>
        )}
      </Section>

      {attending.upcoming.length > 0 && (
        <Section title={t('profile.goingTo')}>
          <EventGrid events={attending.upcoming} />
        </Section>
      )}
      {attending.past.length > 0 && (
        <Section title={t('profile.wentTo')}>
          <EventGrid events={attending.past} />
        </Section>
      )}
      {attending.upcoming.length === 0 && attending.past.length === 0 && contributions.latest.length === 0 && (
        <Empty>{t('profile.nothing')}</Empty>
      )}
    </Page>
  );
};

export default PersonPage;
