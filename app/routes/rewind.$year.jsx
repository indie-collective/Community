import {
    Box,
  Container,
  Heading,
  Text,
  SimpleGrid,
  VStack,
  HStack,
  Circle,
  Icon,
  Flex,
} from '@chakra-ui/react';


import { useLoaderData } from 'react-router';
import { pageMeta } from '../utils/meta';
import { FIRST_REWIND_YEAR, latestRewindYear, rewindYear } from '../utils/rewind';
import Link from '../components/Link';
import Empty from '../components/Empty';
import { FaCalendarAlt, FaGamepad, FaUsers, FaBuilding, FaMapMarkerAlt, FaHashtag } from 'react-icons/fa';
import { getYearInReview } from '../data/rewind.server';
import { countryName, metaT, useLanguage, useT } from '../i18n';

const MotionBox = Box;

export const loader = async ({ params }) => {
  const year = rewindYear(params.year);
  if (!year) throw new Response('Not Found', { status: 404 });
  return { year, latest: latestRewindYear(), ...(await getYearInReview(year)) };
};

export const meta = ({ data, matches }) => {
  const t = metaT(matches);
  return data
    ? pageMeta(matches, {
        title: t('rewind.title', { year: String(data.year) }),
        path: `/rewind/${data.year}`,
        description: t('rewind.metaDescription', { year: String(data.year) }),
      })
    : [{ title: t('rewind.notFound') }];
};

const StatCard = ({ icon, label, value, delay, href }) => {
  const bgColor = 'surface';
  const textColor = 'muted';

  const content = (
    <VStack gap={4} align="start">
      <Circle size="40px" bg="canvas" color="brand">
        <Icon as={icon} />
      </Circle>
      <VStack gap={0} align="start">
        <Text fontSize="sm" color={textColor} fontWeight="medium">
          {label}
        </Text>
        <Heading size="xl">{value}</Heading>
      </VStack>
    </VStack>
  );

  return (
    <MotionBox
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay }}
      viewport={{ once: true }}
      bg={bgColor}
      p={6}
      borderRadius="card"
      borderWidth="1px"
      borderColor="rule"
      {...(href ? {
        as: Link,
        to: href,
        _hover: { transform: 'translateY(-5px)', transition: '0.2s' },
        cursor: 'pointer'
      } : {})}
    >
      {content}
    </MotionBox>
  );
};

const RewindPage = () => {
  const {
    eventsCount,
    gamesCount,
    studiosCount,
    associationsCount,
    topTags,
    topLocations,
    year,
    latest,
  } = useLoaderData();
  const t = useT();
  const language = useLanguage();
  const y = String(year);

  const sectionBg = 'canvas';
  const barTrack = 'canvas';
  const placeHover = 'canvas';
  const cardBg = 'surface';

  // The years before and after, when they have a rewind.
  const years = (
    <HStack justify="center" gap={6} mt={4}>
      {year > FIRST_REWIND_YEAR && <Link to={`/rewind/${year - 1}`}>← {year - 1}</Link>}
      {year < latest && <Link to={`/rewind/${year + 1}`}>{year + 1} →</Link>}
    </HStack>
  );

  const hasData = eventsCount > 0 || gamesCount > 0 || studiosCount > 0 || associationsCount > 0;

  if (!hasData) {
    return (
      <Box bg={sectionBg} minH="100vh" display="flex" alignItems="center" justifyContent="center">
        <VStack gap={6} textAlign="center">
          <Heading as="h1" size="2xl" fontWeight="600">{t('rewind.title', { year: y })}</Heading>
          <Text fontSize="xl" color="muted">{t('rewind.empty')}</Text>
          <Text>{t('rewind.beFirst', { year: y })}</Text>
          {years}
        </VStack>
      </Box>
    );
  }

  return (
    <Box bg={sectionBg} minH="100vh">
      <Container maxW="container.xl" py={20}>
        <VStack gap={20} align="stretch">
          {/* Hero Section */}
          <MotionBox
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8 }}
            textAlign="center"
          >
            <Heading as="h1" size="4xl" mb={4} fontWeight="600" letterSpacing="-0.03em">
              {t('rewind.title', { year: y })}
            </Heading>
            <Text fontSize="2xl" color="muted" fontWeight="medium">
              {t('rewind.lede')}
            </Text>
            {years}
          </MotionBox>

          {/* Main Stats */}
          <SimpleGrid columns={{ base: 1, md: 2, lg: 4 }} gap={8}>
            <StatCard icon={FaCalendarAlt} label={t('rewind.events')} value={eventsCount} delay={0.1} href="/events" />
            <StatCard icon={FaGamepad} label={t('rewind.games')} value={gamesCount} delay={0.2} href="/games" />
            <StatCard icon={FaBuilding} label={t('rewind.studios')} value={studiosCount} delay={0.3} href="/studios" />
            <StatCard icon={FaUsers} label={t('rewind.associations')} value={associationsCount} delay={0.4} href="/associations" />
          </SimpleGrid>

          {/* Detailed Sections */}
          <SimpleGrid columns={{ base: 1, lg: 2 }} gap={10}>
            {/* Top Tags */}
            <MotionBox
              initial={{ opacity: 0, x: -30 }}
              whileInView={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.6 }}
              viewport={{ once: true }}
              bg={cardBg}
              p={8}
              borderRadius="panel"
              borderWidth="1px"
              borderColor="rule"
              overflow="hidden"
              position="relative"
            >
              <VStack align="start" gap={6} zIndex={1} position="relative">
                <HStack>
                  <Icon color="brand" w={6} h={6} asChild><FaHashtag /></Icon>
                  <Heading size="lg">{t('rewind.trends')}</Heading>
                </HStack>
                <Text color="muted">{t('rewind.trendsText')}</Text>

                {topTags.length > 0 ? (
                  <VStack align="stretch" w="100%" gap={6}>
                    {topTags.map((tag, idx) => (
                      <Box key={tag.name} _hover={{ color: 'primary.fg' }} asChild><Link to={`/games?tags=${encodeURIComponent(tag.name)}`}>
                          <Flex justify="space-between" mb={2}>
                            <Text fontWeight="bold" fontSize="md">{tag.name}</Text>
                            <Text color="primary.fg" fontWeight="semibold">{t('search.count.game', { count: tag.count })}</Text>
                          </Flex>
                          <Box h="10px" bg={barTrack} borderRadius="full">
                            <MotionBox
                              initial={{ width: 0 }}
                              whileInView={{ width: `${(tag.count / topTags[0].count) * 100}%` }}
                              transition={{ duration: 1, delay: idx * 0.1, ease: "easeOut" }}
                              viewport={{ once: true }}
                              h="100%"
                              bg="brand"
                              borderRadius="full"
                            />
                          </Box>
                        </Link></Box>
                    ))}
                  </VStack>
                ) : (
                  <Empty w="100%">{t('rewind.noTags')}</Empty>
                )}
              </VStack>
            </MotionBox>

            {/* Top Locations */}
            <MotionBox
              initial={{ opacity: 0, x: 30 }}
              whileInView={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.6 }}
              viewport={{ once: true }}
              bg={cardBg}
              p={8}
              borderRadius="panel"
              borderWidth="1px"
              borderColor="rule"
            >
              <VStack align="start" gap={6}>
                <HStack>
                  <Icon color="brand" w={6} h={6} asChild><FaMapMarkerAlt /></Icon>
                  <Heading size="lg">{t('rewind.places')}</Heading>
                </HStack>
                <Text color="muted">{t('rewind.placesText', { year: y })}</Text>

                {topLocations.length > 0 ? (
                  <VStack align="stretch" w="100%" gap={6}>
                    {topLocations.map((loc, idx) => (
                      <HStack
                        key={`${loc.city}-${loc.country}`}
                        justify="space-between"
                        p={3}
                        borderRadius="control"
                        _hover={{ bg: placeHover }}
                        transition="0.2s"
                        asChild><Link key={idx} to={`/search?q=${encodeURIComponent(loc.city)}`}>
                          <HStack gap={4}>
                            <Circle size="36px" bg="ink" color="canvas" fontSize="sm" fontWeight="600">
                              {idx + 1}
                            </Circle>
                            <VStack align="start" gap={0}>
                              <Text fontWeight="bold" fontSize="md">{loc.city}</Text>
                              <Text fontSize="xs" color="muted">{countryName(language, loc.country) ?? loc.country}</Text>
                            </VStack>
                          </HStack>
                          <Box textAlign="right">
                            <Text fontWeight="600" fontSize="lg">{loc.total}</Text>
                            <Text fontSize="xs" color="muted">{t('rewind.activities')}</Text>
                          </Box>
                        </Link></HStack>
                    ))}
                  </VStack>
                ) : (
                  <Empty w="100%">{t('rewind.noPlaces')}</Empty>
                )}
              </VStack>
            </MotionBox>
          </SimpleGrid>

          {/* Footer Message */}
          <MotionBox
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            transition={{ duration: 1 }}
            viewport={{ once: true }}
            textAlign="center"
            py={10}
          >
            <Heading size="xl" mb={4} fontWeight="600">
              {t('rewind.thanks', { year: y })}
            </Heading>
            <Text color="muted" fontSize="lg" maxW="2xl" mx="auto">
              {t('rewind.outro', { next: String(year + 1) })}
            </Text>
          </MotionBox>
        </VStack>
      </Container>
    </Box>
  );
};

export default RewindPage;
