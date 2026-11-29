import { Alert, Button, Field, HStack, Input, Text } from '@chakra-ui/react';
import { useEffect, useState } from 'react';
import { LuLink } from 'react-icons/lu';
import { useFetcher } from 'react-router';
import { useT } from '../i18n';

const SOURCES = { steam: 'Steam', itch: 'itch.io', bluesky: 'Bluesky' };

/**
 * "Start from a link" on an add form (#338): reads the page and fills the
 * form with what it says, for the person to check. The form keeps the link
 * (`source_url`) so the record remembers where it came from.
 */
const PrefillFromLink = ({ kind, onFields }) => {
  const fetcher = useFetcher();
  const t = useT();
  const [link, setLink] = useState('');
  const [used, setUsed] = useState(null);
  useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data?.fields) return;
    onFields(fetcher.data.fields);
    setUsed(fetcher.data);
    // Once per answer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.state, fetcher.data]);
  const read = () => link.trim() && fetcher.load(`/sources/prefill?${new URLSearchParams({ kind, url: link.trim() })}`);
  return (
    <Field.Root gridColumn="1 / 3">
      <Field.Label htmlFor="prefill">{t('prefill.label')}</Field.Label>
      <HStack width="100%">
        <Input
          id="prefill"
          value={link}
          onChange={(event) => setLink(event.target.value)}
          onKeyDown={(event) => {
            // Not the whole form.
            if (event.key === 'Enter') {
              event.preventDefault();
              read();
            }
          }}
          placeholder="https://…"
          inputMode="url"
        />
        <Button type="button" variant="outline" onClick={read} loading={fetcher.state !== 'idle'}>
          <LuLink />
          {t('prefill.fill')}
        </Button>
      </HStack>
      <Field.HelperText>{t(`prefill.help.${kind}`)}</Field.HelperText>
      {used && <input type="hidden" name="source_url" value={used.url} />}
      {fetcher.data?.error && (
        <Alert.Root status="warning" mt={2}>
          <Alert.Indicator />
          <Alert.Title>{fetcher.data.error}</Alert.Title>
        </Alert.Root>
      )}
      {fetcher.data && !fetcher.data.error && !fetcher.data.fields && (
        <Text fontSize="sm" color="muted" mt={1}>
          {t('prefill.nothing')}
        </Text>
      )}
      {used?.fields && (
        <Text fontSize="sm" color="muted" mt={1} data-testid="prefilled">
          {t('prefill.filled', { source: SOURCES[used.source] ?? t('prefill.thePage') })}
          {used.fields.place &&
            ` ${t('prefill.place', {
              place: [used.fields.place.name, used.fields.place.street, used.fields.place.city].filter(Boolean).join(', '),
            })} ${used.fields.venue ? t('prefill.setAsVenue') : t('prefill.chooseIt')}`}
        </Text>
      )}
    </Field.Root>
  );
};

export default PrefillFromLink;
