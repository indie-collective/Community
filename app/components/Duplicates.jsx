import { Alert, Box, Button, Dialog, Input, Link as ChakraLink, List, Portal, Text } from '@chakra-ui/react';
import { useEffect, useState } from 'react';
import { useFetcher } from 'react-router';

import Link from './Link';
import { toaster } from './ui/toaster';
import useDebounce from '../hooks/useDebounce';
import DialogClose from './DialogClose';
import { useT } from '../i18n';

// Why a record may be the same (duplicates.server.js).
const REASONS = {
  'same website': 'duplicates.sameSite',
  'same name': 'duplicates.sameName',
  'similar name': 'duplicates.similarName',
};

// Likely matches for a name (and website), from /duplicates.
const useLikely = (kind, name, { site, exclude } = {}) => {
  const fetcher = useFetcher();
  const debounced = useDebounce(`${name ?? ''}\n${site ?? ''}`, 400);
  useEffect(() => {
    const [n, s] = debounced.split('\n');
    if (n.trim().length < 2 && !s) return;
    const params = new URLSearchParams({ kind, name: n });
    if (s) params.set('site', s);
    if (exclude) params.set('exclude', exclude);
    fetcher.load(`/duplicates?${params}`);
    // fetcher is stable enough; reloading on its change would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced, kind, exclude]);
  return (debounced.trim() && fetcher.data?.matches) || [];
};

/**
 * "Is it one of these?" under an add form's name (#346): records that may
 * be the one being added, before a second one is made.
 */
export const DuplicateHint = ({ kind, name, site }) => {
  const matches = useLikely(kind, name, { site });
  const t = useT();
  if (matches.length === 0) return null;
  return (
    <Alert.Root status="warning" mt={2} data-testid="duplicate-hint">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>{t('duplicates.oneOfThese')}</Alert.Title>
        <Alert.Description>
          <List.Root ps={4}>
            {matches.map((match) => (
              <List.Item key={match.id}>
                <ChakraLink asChild>
                  <Link to={match.path} target="_blank">
                    {match.name}
                  </Link>
                </ChakraLink>{' '}
                <Text as="span" color="muted" fontSize="sm">
                  ({t(REASONS[match.reason] ?? 'duplicates.similarName')})
                </Text>
              </List.Item>
            ))}
          </List.Root>
        </Alert.Description>
      </Alert.Content>
    </Alert.Root>
  );
};

/** Members report that a record is the same as another (#346). */
export const ReportDuplicate = ({ kind, id, isOpen, onClose }) => {
  const [query, setQuery] = useState('');
  const matches = useLikely(kind, query, { exclude: id });
  const fetcher = useFetcher();
  const t = useT();
  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data?.flagged) {
      toaster.create({ title: t('duplicates.thanks'), type: 'success' });
      onClose();
    }
    // Once per report.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.state, fetcher.data]);
  return (
    <Dialog.Root open={isOpen} onOpenChange={({ open }) => !open && onClose()}>
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content>
            <Dialog.Header>
              <Dialog.Title>{t('actions.duplicate')}</Dialog.Title>
            </Dialog.Header>
            <DialogClose />
            <Dialog.Body>
              <Text mb={3}>{t(`duplicates.which.${kind}`)}</Text>
              <Input
                aria-label={t(`duplicates.search.${kind}`)}
                placeholder={t('duplicates.placeholder')}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                mb={3}
              />
              <Box>
                {matches.map((match) => (
                  <Button
                    key={match.id}
                    variant="ghost"
                    width="100%"
                    justifyContent="flex-start"
                    loading={fetcher.state !== 'idle'}
                    onClick={() =>
                      fetcher.submit({ kind, id, other: match.id }, { method: 'post', action: '/duplicates/flag' })
                    }
                  >
                    {match.name}
                  </Button>
                ))}
              </Box>
            </Dialog.Body>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
};
