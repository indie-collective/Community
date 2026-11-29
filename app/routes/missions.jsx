import { Box, Button, Grid, Heading, HStack, Stack, Text } from '@chakra-ui/react';
import { useLoaderData } from 'react-router';

import AchievementShelf from '../components/AchievementBadge';
import Link from '../components/Link';
import { Page, PageHeader, Section } from '../components/Page';
import { countGaps, memberStats } from '../data/missions.server';
import isAuthenticated from '../utils/isAuthenticated.server';
import { pageMeta } from '../utils/meta';
import { GAPS, MISSION_SIZE } from '../utils/missions';
import { formatNumber, metaT, useLanguage, useT } from '../i18n';

// Fact-finding missions (#339): choose what to help with.
export const loader = async ({ request }) => {
  const currentUser = await isAuthenticated(request);
  const [counts, stats] = await Promise.all([countGaps(), currentUser ? memberStats(currentUser.id) : null]);
  return { counts, stats, signedIn: Boolean(currentUser) };
};

export const meta = ({ matches, location }) => {
  const t = metaT(matches);
  return pageMeta(matches, {
    title: t('add.missions'),
    description: t('missions.metaDescription'),
    path: location.pathname,
  });
};

const Missions = () => {
  const { counts, stats, signedIn } = useLoaderData();
  const t = useT();
  const language = useLanguage();
  return (
    <Page>
      <PageHeader
        title={t('add.missions')}
        description={t('missions.description', { size: MISSION_SIZE })}
      />
      {stats && (
        <HStack gap={6} mb={{ base: 6, md: 8 }} wrap="wrap" data-testid="my-stats">
          <Text>
            <b>{formatNumber(language, stats.points)}</b> {t('profile.points', { count: stats.points })}
          </Text>
          <Text>
            <b>{formatNumber(language, stats.records)}</b> {t('profile.completed', { count: stats.records })}
          </Text>
        </HStack>
      )}
      {stats && (
        // Every badge, and how far there is to go for those not earned (#377).
        <Section
          title={t('missions.badges')}
          aside={
            <Text color="muted" fontSize="sm">
              {t('missions.earned', { earned: stats.achievements.length, total: stats.progress.length })}
            </Text>
          }
        >
          <AchievementShelf achievements={stats.progress} data-testid="my-badges" />
        </Section>
      )}
      {Object.entries(GAPS).map(([kind, gaps]) => (
        <Section key={kind} title={t(`missionKind.${kind}`)}>
          <Grid templateColumns={['1fr', 'repeat(2, 1fr)', 'repeat(3, 1fr)']} gap={3}>
            {gaps
              .filter((gap) => counts[kind][gap.key] > 0)
              .map((gap) => (
                <Stack key={gap.key} p={4} borderWidth="1px" borderRadius="card" gap={2}>
                  <Heading as="h3" size="sm">
                    {t('missions.missing', { what: t(`gap.${kind}.${gap.key}`).toLocaleLowerCase(language) })}
                  </Heading>
                  <Text fontSize="sm" color="muted">
                    {t('missions.toFind', { count: counts[kind][gap.key] })} ·{' '}
                    {t('missions.pointsEach', { count: gap.weight })}
                  </Text>
                  <Box>
                    {signedIn ? (
                      <Button asChild size="sm">
                        <Link to={`/missions/${kind}/${gap.key}?start=${Date.now()}`} aria-label={t('missions.startLabel', {
                            kind: t(`missionKind.${kind}`),
                            what: t(`gap.${kind}.${gap.key}`).toLocaleLowerCase(language),
                          })}>
                          {t('missions.start')}
                        </Link>
                      </Button>
                    ) : (
                      <Button asChild size="sm" variant="outline">
                        <Link to="/signin">{t('missions.signIn')}</Link>
                      </Button>
                    )}
                  </Box>
                </Stack>
              ))}
          </Grid>
        </Section>
      ))}
    </Page>
  );
};

export default Missions;
