import { Button, Heading, HStack, Stack, Text } from '@chakra-ui/react';
import { LuHouse, LuSearch } from 'react-icons/lu';
import Link from './Link';
import { useT } from '../i18n';

// The statuses with a title of their own (`error.<status>`), and those
// with an explanation (`error.<status>.explanation`).
const TITLED = [400, 404, 405, 418, 500];
const EXPLAINED = [404];

// An error page in the site's type (design pass), with ways onward.
function Error({ statusCode }) {
  const t = useT();
  return (
    <Stack
      align="center"
      textAlign="center"
      gap={4}
      px={4}
      py={{ base: 12, md: 20 }}
    >
      {statusCode && (
        <Text
          fontFamily="heading"
          fontWeight="bold"
          fontSize={{ base: '7xl', md: '8xl' }}
          lineHeight={1}
          color="muted"
          aria-hidden
        >
          {statusCode}
        </Text>
      )}
      <Heading as="h1" size="2xl">
        {statusCode === 404
          ? t('notFound.title')
          : TITLED.includes(statusCode)
            ? t(`error.${statusCode}`)
            : t('error.generic')}
      </Heading>
      <Text color="muted" fontSize="lg" maxW="md">
        {EXPLAINED.includes(statusCode) ? t(`error.${statusCode}.explanation`) : t('error.tryAgain')}
      </Text>
      <HStack gap={3} mt={4} wrap="wrap" justify="center">
        <Button asChild>
          <Link to="/">
            <LuHouse />
            {t('error.home')}
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/search">
            <LuSearch />
            {t('nav.search')}
          </Link>
        </Button>
      </HStack>
    </Stack>
  );
}

export default Error;
