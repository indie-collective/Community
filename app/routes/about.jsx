import {
  Box,
  Link as ChakraLink,
  SimpleGrid,
  Stack,
  Text,
} from '@chakra-ui/react';

import { useLoaderData } from 'react-router';

import { pageMeta } from '../utils/meta';
import { Page, PageHeader, Section } from '../components/Page';
import { countEvents } from '../data/events.server';
import { countGames } from '../data/games.server';
import { countOrganizations } from '../data/organizations.server';
import { formatNumber, metaT, useLanguage, useT } from '../i18n';

export const loader = async () => {
  const [gamesCount, entitiesCount, eventsCount] = await Promise.all([
    countGames(),
    countOrganizations(),
    countEvents(),
  ]);
  return { gamesCount, entitiesCount, eventsCount };
};

export const meta = ({ matches, location }) => {
  const t = metaT(matches);
  return pageMeta(matches, {
    title: t('footer.about'),
    description: t('about.metaDescription'),
    path: location.pathname,
  });
};

// A section of prose: its h2 and paragraphs, at a readable width.
const Prose = ({ title, children }) => (
  <Section title={title} maxW="2xl">
    <Stack gap={4}>{children}</Stack>
  </Section>
);

const AboutPage = () => {
  const { gamesCount, entitiesCount, eventsCount } = useLoaderData();
  const t = useT();
  const language = useLanguage();
  const stats = [
    [gamesCount, t('home.countGames', { count: gamesCount })],
    [entitiesCount, t('home.countOrgs', { count: entitiesCount })],
    [eventsCount, t('home.countEvents', { count: eventsCount })],
  ];

  return (
    <Page>
      <PageHeader
        title={t('footer.about')}
        description={t('about.description')}
      />

      <SimpleGrid
        as="ul"
        listStyleType="none"
        columns={{ base: 1, sm: 3 }}
        gap={3}
        mb={{ base: 8, md: 10 }}
        maxW="2xl"
      >
        {stats.map(([value, label]) => (
          <Box
            as="li"
            key={label}
            p={4}
            bg="surface"
            borderRadius="card"
            shadow="raised"
          >
            <Text
              fontFamily="heading"
              fontWeight="semibold"
              fontSize="3xl"
              lineHeight="1.1"
            >
              {formatNumber(language, value)}
            </Text>
            <Text color="muted">{label}</Text>
          </Box>
        ))}
      </SimpleGrid>

      <Prose title={t('about.whyTitle')}>
        <Text>{t('about.why1')}</Text>
        <Text>{t('about.why2')}</Text>
      </Prose>

      <Prose title={t('about.openTitle')}>
        <Text>{t('about.open')}</Text>
      </Prose>

      <Prose title={t('about.originsTitle')}>
        <Text>{t('about.origins')}</Text>
        <Text>
          {t('about.learnMore')}{' '}
          <ChakraLink href="https://indieco.xyz/" textDecoration="underline">
            {t('about.visitTheirSite')}
          </ChakraLink>
          .
        </Text>
        <Text fontWeight="semibold">{t('about.together')}</Text>
      </Prose>
    </Page>
  );
};

export default AboutPage;
