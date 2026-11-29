import { Box, Field, Image, Input, NativeSelect, Stack, Textarea } from '@chakra-ui/react';
import { useEffect, useState } from 'react';

import { GAME_ROLES } from '../utils/gameRoles';
import { MilestoneFields } from './GameTimeline';
import RecordPicker, { ORGANIZATION_CREATE } from './RecordPicker';
import PlaceField from './PlaceField';
import ThumbnailFields from './ThumbnailFields';
import { useT } from '../i18n';

// How a mission fills a gap in place (#339, #378), by the gap's `input`
// (utils/missions' GAPS): the fields of the mission's own form, which its
// action hands to data/missions' fillGap.

// Each text input's label and placeholder: `missionInput.<input>` and
// `missionInput.<input>.placeholder`.
const TextInput = ({ input }) => {
  const t = useT();
  const placeholder = t(`missionInput.${input}.placeholder`);
  return (
    <Field.Root>
      <Field.Label htmlFor="value">{t(`missionInput.${input}`)}</Field.Label>
      {input === 'text' ? (
        <Textarea id="value" name="value" minH="8rem" placeholder={placeholder} />
      ) : (
        <Input id="value" name="value" placeholder={placeholder} />
      )}
    </Field.Root>
  );
};

// A studio or association: found by name, or added when it isn't there
// (#374). Sent as `id`, or `name` and `type` for a new one.
const OrganizationInput = ({ kind }) => {
  const [picked, setPicked] = useState(null);
  const t = useT();
  const label = kind === 'game' ? t('orgType.studio') : t('missionInput.organiser');
  return (
    <Stack gap={3}>
      <Box data-testid={picked ? 'mission-picked' : undefined}>
        <RecordPicker
          source="/search-org"
          label={label}
          value={picked && (picked.id ? picked : { ...picked, name: t('missionInput.new', { name: picked.name }) })}
          onClear={() => setPicked(null)}
          onSelect={setPicked}
          createOptions={ORGANIZATION_CREATE}
          onCreate={setPicked}
        />
        {picked?.id && <input type="hidden" name="id" value={picked.id} />}
        {picked && !picked.id && (
          <>
            <input type="hidden" name="name" value={picked.name} />
            <input type="hidden" name="type" value={picked.type} />
          </>
        )}
      </Box>
      {kind === 'game' && (
        <Field.Root width="auto">
          <Field.Label htmlFor="role">{t('missionInput.role')}</Field.Label>
          <NativeSelect.Root width="12rem">
            <NativeSelect.Field id="role" name="role" defaultValue="developer">
              {GAME_ROLES.map(([value]) => (
                <option key={value} value={value}>
                  {t(`gameRole.${value}`)}
                </option>
              ))}
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
        </Field.Root>
      )}
    </Stack>
  );
};

// One image, with its thumbnail and size (see ThumbnailFields).
const ImageInput = ({ label }) => {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return (
    <Field.Root>
      <Field.Label htmlFor="upload">{label}</Field.Label>
      <Input id="upload" name="upload" type="file" accept="image/*" pt={1.5} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      <ThumbnailFields name="upload" file={file} />
      {preview && <Image src={preview} alt="" mt={2} maxH="12rem" borderRadius="control" />}
    </Field.Root>
  );
};

// A place from Mapbox's suggestions, sent as its fields (street, city,
// region, country_code, latitude, longitude), as on the record's form.
const PlaceInput = () => {
  const [place, setPlace] = useState({ label: '', value: null });
  const t = useT();
  return (
    <Field.Root>
      <Field.Label>{t('form.location')}</Field.Label>
      <PlaceField
        value={place}
        placeholder={t('form.locationPlaceholder')}
        onChange={setPlace}
        onClear={() => setPlace({ label: '', value: null })}
      />
    </Field.Root>
  );
};

const IMAGE_LABELS = { images: 'missionInput.image', logo: 'orgForm.logo', cover: 'eventForm.cover' };

/** The fields that fill `gap` on a record of `kind`. */
const MissionInput = ({ kind, gap }) => {
  const t = useT();
  switch (gap.input) {
    case 'organization':
      return <OrganizationInput kind={kind} />;
    case 'image':
      return <ImageInput label={t(IMAGE_LABELS[gap.key])} />;
    case 'place':
      return <PlaceInput />;
    case 'milestone':
      return <MilestoneFields />;
    default:
      return <TextInput input={gap.input} />;
  }
};

export default MissionInput;
