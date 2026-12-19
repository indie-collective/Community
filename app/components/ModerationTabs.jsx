import { Box, HStack } from '@chakra-ui/react';

import { useT } from '../i18n';
import Link from './Link';

/**
 * Between the moderation pages: every change (#309), what sources
 * suggest (#425) and who claims an organisation (#426), with how many wait. Links that look like tabs, as each is
 * a page of its own.
 */
const ModerationTabs = ({ value, waiting, claims }) => {
  const t = useT();
  const tabs = [
    ['changes', '/admin/changes', t('moderation.tab.changes')],
    ['suggestions', '/admin/suggestions', t('moderation.tab.suggestions', { count: waiting })],
    ['claims', '/admin/claims', t('moderation.tab.claims', { count: claims })],
  ];
  return (
    <HStack as="nav" aria-label={t('admin.moderation')} gap={1} mb={4} borderBottomWidth="1px" borderColor="rule">
      {tabs.map(([key, to, label]) => (
        <Box
          asChild
          key={key}
          px={3}
          py={2}
          mb="-1px"
          fontSize="sm"
          fontWeight="medium"
          borderBottomWidth="2px"
          borderColor={key === value ? 'fg' : 'transparent'}
          color={key === value ? 'fg' : 'muted'}
        >
          <Link to={to} aria-current={key === value ? 'page' : undefined}>
            {label}
          </Link>
        </Box>
      ))}
    </HStack>
  );
};

export default ModerationTabs;
