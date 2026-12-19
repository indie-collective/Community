import { Box, Grid, Image, Link as ChakraLink, Text } from '@chakra-ui/react';
import { FaBluesky } from 'react-icons/fa6';

import { timeAgo, useLanguage, useT } from '../i18n';
import { Section } from './Page';

/** An organisation's latest posts (#427), in their author's words: text, first image, and a link to each on Bluesky. */
const BlueskyPosts = ({ posts = [], handle }) => {
  const t = useT();
  const language = useLanguage();
  if (posts.length === 0) return null;
  return (
    <Section
      title={t('news.title')}
      data-testid="news"
      aside={
        <ChakraLink href={`https://bsky.app/profile/${handle}`} target="_blank" rel="noopener noreferrer" fontSize="sm">
          <FaBluesky aria-hidden />
          {t('news.by', { handle })}
        </ChakraLink>
      }
    >
      <Grid as="ul" listStyleType="none" m={0} p={0} gap={{ base: 6, md: 5 }} templateColumns={{ base: '1fr', md: 'repeat(3, minmax(0, 1fr))' }}>
        {posts.map(({ key, url, text, lang, date, image, video }) => (
          <Box as="li" key={key} minW={0} pt={3} borderTopWidth="1px" borderColor="rule">
            <ChakraLink href={url} target="_blank" rel="noopener noreferrer" fontSize="sm" color="muted" mb={2}>
              <time dateTime={date}>{t('news.posted', { when: timeAgo(language, date) })}</time>
            </ChakraLink>
            {text && (
              <Text lang={lang ?? undefined} whiteSpace="pre-line" overflowWrap="anywhere" lineClamp={8}>
                {text}
              </Text>
            )}
            {image && (
              <Image
                src={image.src}
                // Its author may not have described it.
                alt={image.alt || t('news.image')}
                lang={(image.alt && lang) || undefined}
                width={image.width ?? undefined}
                height={image.height ?? undefined}
                w="100%"
                h="auto"
                maxH="320px"
                objectFit="cover"
                borderRadius="card"
                loading="lazy"
                mt={text ? 3 : 0}
              />
            )}
            {video && (
              <Text fontSize="sm" color="muted" mt={2}>
                {t('news.video')}
              </Text>
            )}
          </Box>
        ))}
      </Grid>
    </Section>
  );
};

export default BlueskyPosts;
