import { Text } from '@chakra-ui/react';
import { useEffect, useState } from 'react';
import { useFetcher } from 'react-router';

import RecordPicker, { describeEvent } from './RecordPicker';
import useDebounce from '../hooks/useDebounce';
import { useT } from '../i18n';

// The likely previous edition of the event being added (#394), from
// /previous-edition; null for none.
const useSuggestion = (draft) => {
  const fetcher = useFetcher();
  const query = useDebounce(
    draft?.name?.trim().length >= 3
      ? new URLSearchParams({ name: draft.name, start: draft.start ?? '', city: draft.city ?? '' }).toString()
      : '',
    400
  );
  useEffect(() => {
    if (query) fetcher.load(`/previous-edition?${query}`);
    // fetcher is stable enough; reloading on its change would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);
  return (query && fetcher.data?.match) || null;
};

/**
 * The event's previous edition (#203), chosen by searching events by name;
 * sent as `previous_edition_id` (empty for none). `eventId` is the event
 * being edited, which can't be its own previous edition. With `draft`, the
 * `{ name, start, city }` of one being added, it's found by its name until
 * the member chooses.
 */
const PreviousEditionPicker = ({ eventId, defaultValue = null, draft = null }) => {
  // Undefined until they choose, or clear it.
  const [chosen, setChosen] = useState(defaultValue ?? undefined);
  const suggestion = useSuggestion(chosen === undefined ? draft : null);
  const value = chosen === undefined ? suggestion : chosen;
  const t = useT();
  return (
    <>
      <input type="hidden" name="previous_edition_id" value={value?.id ?? ''} />
      <RecordPicker
        source="/search-event"
        label={t('eventForm.searchPrevious')}
        hideLabel
        placeholder="Stunfest 2025…"
        describe={describeEvent}
        excludedIds={eventId ? [eventId] : []}
        value={value}
        onSelect={setChosen}
        onClear={() => setChosen(null)}
      />
      <Text role="status" fontSize="sm">
        {chosen === undefined && suggestion && t('eventForm.foundPrevious', { name: suggestion.name })}
      </Text>
    </>
  );
};

export default PreviousEditionPicker;
