import { Link as ChakraLink, Text } from '@chakra-ui/react';
import { LuExternalLink } from 'react-icons/lu';

import { useT } from '../i18n';

const NAMES = { steam: 'Steam', itch: 'itch.io', bluesky: 'Bluesky' };

/**
 * Where a field came from (#338), when a source filled it in and it's
 * unchanged since: "Description from Steam". Others' texts belong to them.
 */
const SourceCredit = ({ sources = [], field, value, label }) => {
  const t = useT();
  const source = value && sources.find((candidate) => candidate.filled?.[field] === value);
  if (!source) return null;
  return (
    <Text fontSize="sm" color="muted" mt={2} data-testid="source-credit">
      {t('source.from', { what: label ?? t('source.description') })}{' '}
      <ChakraLink href={source.url} target="_blank" rel="noopener noreferrer">
        {NAMES[source.source] ?? t('source.website')}
        <LuExternalLink />
      </ChakraLink>
    </Text>
  );
};

export default SourceCredit;
