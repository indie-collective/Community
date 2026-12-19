import { useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { useForm, Controller } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import {
  Input,
  Button,
  Textarea,
  AspectRatio,
  Image,
  IconButton,
  Box,
  Grid,
  Switch,
  Field,
  HStack,
  NativeSelect,
  Text,
  Checkbox,
  Fieldset,
} from '@chakra-ui/react';
import { LuPencil } from 'react-icons/lu';
import TileMap from './TileMap';
import { viewport } from '@mapbox/geo-viewport';

import PlaceField from './PlaceField';
import usePlaceholder from '../hooks/usePlaceholder';
import useMergeRefs from '../hooks/useMergeRefs';
import { Form, useSubmit } from 'react-router';
import { dateToZonedInput } from '../utils/eventTime';
import ThumbnailFields from './ThumbnailFields';
import PreviousEditionPicker from './PreviousEditionPicker';
import { DuplicateHint } from './Duplicates';
import PrefillFromLink from './PrefillFromLink';
import { ATTENDANCES } from '../utils/eventAttendance';
import { useLanguage, useT } from '../i18n';

// Its messages in the page's language.
const schemaFor = (t) => yup.object().shape({
  name: yup.string().required(t('form.required')),
  canceled: yup.bool().default(false),
  about: yup.string().nullable(),
  location: yup.object({
    label: yup.string(),
    value: yup
      .object({
        id: yup.string().nullable(),
        type: yup
          .string()
          .notOneOf(['country'], t('orgForm.moreThanCountry')),
      })
      .nullable(),
  }),
  start: yup
    .date()
    .default(() => {
      const now = new Date();
      return now.toISOString();
    })
    .typeError(t('form.date'))
    .required(t('form.required')),
  end: yup
    .date()
    .default(() => {
      const now = new Date();
      now.setHours(now.getHours() + 1);
    })
    .typeError(t('form.date'))
    .when('start', (start, schema) => schema.min(start, t('eventForm.endAfterStart')))
    .required(t('form.required')),
});

const propTypes = {
  loading: PropTypes.bool.isRequired,
  defaultData: PropTypes.shape({
    cover: PropTypes.any,
    name: PropTypes.string,
    status: PropTypes.oneOf(['ongoing', 'canceled']),
    about: PropTypes.string,
    location: PropTypes.shape({
      id: PropTypes.string,
      street: PropTypes.string,
      city: PropTypes.string.isRequired,
      region: PropTypes.string.isRequired,
      country_code: PropTypes.string.isRequired,
      latitude: PropTypes.number.isRequired,
      longitude: PropTypes.number.isRequired,
    }),
    start: PropTypes.string,
    end: PropTypes.string,
  }),
};

// Defaults as parameters: React 19 ignores defaultProps on function components.
const EventForm = ({ defaultData = {}, loading = false, ...rest }) => {
  const submit = useSubmit();
  const placeholder = usePlaceholder();
  const t = useT();
  const language = useLanguage();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- t follows the language
  const validationSchema = useMemo(() => schemaFor(t), [language]);
  const {
    name,
    status,
    starts_at: startsAt,
    ends_at: endsAt,
    time_zone: timeZone,
    location: l,
    venue: savedVenue,
    about,
    id: eventId,
    site,
    ticket_url: ticketUrl,
    attendance: savedAttendance,
    online_url: onlineUrl,
    previous_edition: previousEdition,
    hosts = [],
  } = defaultData;
  // #347: online events have no place, but a link and a time zone.
  const [attendance, setAttendance] = useState(savedAttendance ?? 'in_person');
  // #390: the name for a new venue: from a prefilled event's page, the place
  // of interest picked, or typed.
  const [venueName, setVenueName] = useState(defaultData.venue_name ?? '');
  // An address known without the picker, until one is picked: from a link
  // (no point on the map), or from a venue set aside.
  const [prefilledPlace, setPrefilledPlace] = useState(null);
  const [zones, setZones] = useState([]);
  const [browserZone, setBrowserZone] = useState(null);
  useEffect(() => {
    setZones(Intl.supportedValuesOf?.('timeZone') ?? []);
    setBrowserZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  }, []);
  const coverRef = useRef();
  const [cover, setCover] = useState(defaultData.cover);
  const [coverFile, setCoverFile] = useState(null);
  const {
    handleSubmit,
    register,
    control,
    watch,
    setValue,
    setError,
    formState: { errors },
  } = useForm({
    resolver: yupResolver(validationSchema),
    defaultValues: {
      name,
      canceled: status === 'canceled',
      // Wall-clock time where the event happens, as the action reads it (#204).
      start: startsAt ? dateToZonedInput(startsAt, timeZone) : undefined,
      end: endsAt ? dateToZonedInput(endsAt, timeZone) : undefined,
      location: {
        label: l
          ? [savedVenue?.name, l.street, l.city, l.region, l.country_code]
              .filter(Boolean)
              .join(', ')
          : '',
        value: l || null,
        venue: savedVenue ?? undefined,
      },
      about,
    },
  });

  const location = watch('location');
  const newEventName = watch('name');

  const coverProps = register('cover');

  return (
    <Grid
      encType="multipart/form-data"
      // minmax(0, 1fr): let the date inputs shrink instead of widening the page.
      gridTemplateColumns="repeat(2, minmax(0, 1fr))"
      gap={5}
      method="post"
      {...rest}
      asChild
    >
      <Form
        onSubmit={handleSubmit((values, event) => {
          submit(event.nativeEvent.submitter || event.currentTarget, {
            method: 'post',
            replace: true,
          });
        })}
      >
        {/* #338: from its page or ticketing page. */}
        {!eventId && (
          <PrefillFromLink
            kind="event"
            onFields={(fields) => {
              for (const field of ['name', 'about']) {
                if (fields[field]) setValue(field, fields[field], { shouldValidate: true });
              }
              if (fields.starts_at) setValue('start', fields.starts_at.local);
              if (fields.ends_at) setValue('end', fields.ends_at.local);
              if (fields.attendance) setAttendance(fields.attendance);
              // #390: the venue we know by that name, or one to add.
              if (fields.venue) {
                setValue('location', {
                  label: fields.venue.name,
                  value: fields.venue.location,
                  venue: { id: fields.venue.id, name: fields.venue.name },
                });
                setVenueName('');
                setPrefilledPlace(null);
              } else if (fields.place?.name) {
                setVenueName(fields.place.name);
                setPrefilledPlace(fields.place.country_code ? fields.place : null);
              }
              // Fields the form doesn't control, once shown.
              setTimeout(() => {
                const set = (name, value) => {
                  const input = document.querySelector(`[name="${name}"]`);
                  if (input && value) input.value = value;
                };
                set('site', fields.site);
                set('ticket_url', fields.ticket_url);
                set('online_url', fields.online_url);
              });
            }}
          />
        )}
        <Field.Root gridColumn="1 / 3" invalid={errors.name} required>
          <Field.Label htmlFor="name">
            {t('form.name')}
            <Field.RequiredIndicator />
          </Field.Label>
          <Input
            {...register('name')}
            id="name"
            placeholder={t('eventForm.namePlaceholder')}
          />
          {/* #346: before a second one is added. */}
          {!eventId && <DuplicateHint kind="event" name={newEventName} />}
          <Field.ErrorText>
            {errors.name && errors.name.message}
          </Field.ErrorText>
        </Field.Root>
        <Field.Root gridColumn="1 / 3" invalid={errors.canceled} display="flex">
          <Field.Label>{t('eventForm.canceled')}</Field.Label>
          <Controller
            name="canceled"
            control={control}
            defaultValue={status}
            render={({ field }) => (
              <Switch.Root
                name={field.name}
                checked={!!field.value}
                onCheckedChange={({ checked }) => field.onChange(checked)}
                colorPalette="red"
              >
                <Switch.HiddenInput ref={field.ref} onBlur={field.onBlur} />
                <Switch.Control />
              </Switch.Root>
            )}
          />
          <Field.ErrorText>
            {errors.canceled && errors.canceled.message}
          </Field.ErrorText>
        </Field.Root>
        <Field.Root gridColumn="1 / 3">
          <Field.Label htmlFor="attendance">{t('filters.where')}</Field.Label>
          <NativeSelect.Root>
            <NativeSelect.Field
              id="attendance"
              name="attendance"
              value={attendance}
              onChange={(event) => setAttendance(event.target.value)}
            >
              {ATTENDANCES.map(([value]) => (
                <option key={value} value={value}>
                  {t(`attendance.${value}`)}
                </option>
              ))}
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
        </Field.Root>
        {attendance !== 'in_person' && (
          <Field.Root gridColumn="1 / 3">
            <Field.Label htmlFor="online_url">{t('eventForm.onlineLink')}</Field.Label>
            <Input
              id="online_url"
              name="online_url"
              defaultValue={onlineUrl ?? ''}
              placeholder={t('eventForm.onlinePlaceholder')}
              inputMode="url"
            />
          </Field.Root>
        )}
        {attendance === 'online' && (
          <Field.Root gridColumn="1 / 3">
            <Field.Label htmlFor="time_zone">{t('eventForm.timeZone')}</Field.Label>
            <NativeSelect.Root>
              <NativeSelect.Field
                id="time_zone"
                name="time_zone"
                defaultValue={
                  savedAttendance === 'online' ? timeZone : undefined
                }
                key={browserZone ?? 'server'}
              >
                {[
                  ...new Set([
                    timeZone ?? browserZone ?? 'Europe/Paris',
                    ...zones,
                  ]),
                ]
                  .filter(Boolean)
                  .map((zone) => (
                    <option key={zone} value={zone}>
                      {zone.replaceAll('_', ' ')}
                    </option>
                  ))}
              </NativeSelect.Field>
              <NativeSelect.Indicator />
            </NativeSelect.Root>
            <Field.HelperText>
              {t('eventForm.timeZoneHelp')}
            </Field.HelperText>
          </Field.Root>
        )}
        <Field.Root invalid={errors.start} required>
          <Field.Label htmlFor="start">
            {t('eventForm.start')}
            <Field.RequiredIndicator />
          </Field.Label>
          <Input
            {...register('start')}
            id="start"
            type="datetime-local"
            pattern="[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}"
            placeholder={t('eventForm.startPlaceholder')}
          />
          <Field.ErrorText>
            {errors.start && errors.start.message}
          </Field.ErrorText>
        </Field.Root>
        <Field.Root gridColumn="2 / 3" invalid={errors.end} required>
          <Field.Label htmlFor="end">
            {t('eventForm.end')}
            <Field.RequiredIndicator />
          </Field.Label>
          <Input
            {...register('end')}
            id="end"
            type="datetime-local"
            pattern="[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}"
            placeholder={t('eventForm.endPlaceholder')}
          />
          <Field.ErrorText>{errors.end && errors.end.message}</Field.ErrorText>
        </Field.Root>
        {attendance !== 'online' && (
          <Field.Root gridColumn="1 / 3">
            <Field.Label>{t('form.location')}</Field.Label>

            <Controller
              control={control}
              name="location"
              render={({ field }) => (
                <PlaceField
                  {...field}
                  venues
                  placeholder={t('eventForm.placePlaceholder')}
                  onChange={(next) => {
                    field.onChange(next);
                    setVenueName(next.venueName ?? '');
                    setPrefilledPlace(null);
                  }}
                  onClear={() => {
                    setValue('location', { label: '', value: null });
                    setVenueName('');
                    setPrefilledPlace(null);
                  }}
                  onError={() => {
                    setError('location', {
                      type: 'custom',
                      message: t('form.placeError'),
                    });
                  }}
                />
              )}
            />

            <input type="hidden" name="venue_id" value={location.venue?.id ?? ''} />
            {prefilledPlace &&
              ['street', 'city', 'region', 'country_code', 'latitude', 'longitude'].map(
                (key) =>
                  prefilledPlace[key] && (
                    <input key={key} type="hidden" name={key} value={prefilledPlace[key]} />
                  )
              )}
            {location.venue ? (
              <HStack mt={2} gap={2} data-testid="event-venue">
                <Text fontSize="sm">
                  {t('eventForm.atVenue')} <b>{location.venue.name}</b>
                </Text>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  colorPalette="gray"
                  onClick={() => {
                    // The address stays, without the venue's name.
                    const v = location.value;
                    setPrefilledPlace(
                      v && {
                        street: v.street,
                        city: v.city,
                        region: v.region,
                        country_code: v.country_code ?? v.countryCode,
                        latitude: v.latitude,
                        longitude: v.longitude,
                      }
                    );
                    setValue('location', { label: location.label, value: v });
                  }}
                >
                  {t('eventForm.notAVenue')}
                </Button>
              </HStack>
            ) : (
              (location.value || venueName || prefilledPlace) && (
                <Box width="100%" mt={2}>
                  <Field.Label htmlFor="venue_name">{t('eventForm.venueName')}</Field.Label>
                  <Input
                    id="venue_name"
                    name="venue_name"
                    value={venueName}
                    onChange={(event) => setVenueName(event.target.value)}
                    placeholder={t('eventForm.venuePlaceholder')}
                  />
                  <Field.HelperText>
                    {t('eventForm.venueHelp')}
                  </Field.HelperText>
                </Box>
              )
            )}

            {location.value?.latitude != null && location.value?.longitude != null && (
              <Box
                width="100%"
                height="100px"
                overflow="hidden"
                borderRadius="control"
                mt={2}
              >
                <TileMap
                  defaultWidth={800}
                  defaultHeight={100}
                  center={[location.value.latitude, location.value.longitude]}
                  zoom={
                    location.value.bbox
                      ? viewport(location.value.bbox, [474, 100]).zoom
                      : 16
                  }
                  mouseEvents={false}
                  touchEvents={false}
                />
              </Box>
            )}
          </Field.Root>
        )}
        <Field.Root gridColumn="1 / 3">
          <Field.Label htmlFor="cover">{t('eventForm.cover')}</Field.Label>

          {/* The field lays its children out at their own width, and an
              AspectRatio has none: without a width the cover collapses. */}
          <Box position="relative" w="full">
            <AspectRatio ratio={3} onClick={() => coverRef.current.click()}>
              <Image
                size="100%"
                objectFit="cover"
                src={cover?.url ?? placeholder}
                alt={t('eventForm.coverAlt')}
                borderRadius="control"
              />
            </AspectRatio>

            <IconButton
              position="absolute"
              right={2}
              bottom={2}
              aria-label={t('eventForm.editCover')}
              rounded="full"
              onClick={() => coverRef.current.click()}
            >
              <LuPencil />
            </IconButton>
          </Box>

          <Input
            {...coverProps}
            ref={useMergeRefs(coverRef, coverProps.ref)}
            display="none"
            type="file"
            id="cover"
            onChange={(e) => {
              const [file] = e.target.files;

              if (file) {
                setCover({ url: window.URL.createObjectURL(file) });
                setCoverFile(file);
              }
            }}
            accept="image/*"
          />
          <ThumbnailFields name="cover" file={coverFile} />
        </Field.Root>
        <Field.Root>
          <Field.Label htmlFor="site">{t('event.website')}</Field.Label>
          <Input
            id="site"
            name="site"
            defaultValue={site ?? ''}
            placeholder="https://…"
            inputMode="url"
          />
        </Field.Root>
        <Field.Root>
          <Field.Label htmlFor="ticket_url">{t('event.tickets')}</Field.Label>
          <Input
            id="ticket_url"
            name="ticket_url"
            defaultValue={ticketUrl ?? ''}
            placeholder="https://…"
            inputMode="url"
          />
        </Field.Root>
        <Field.Root gridColumn="1 / 3">
          <Field.Label>{t('eventForm.previous')}</Field.Label>
          <PreviousEditionPicker
            eventId={eventId}
            defaultValue={previousEdition}
            // #394: found by the name of the one being added.
            draft={eventId ? null : { name: newEventName, start: watch('start'), city: location?.value?.city }}
          />
          <Field.HelperText>
            {t('eventForm.previousHelp')}
          </Field.HelperText>
        </Field.Root>
        {/* #394: the edition before's organisers, kept unless unticked. */}
        {hosts.length > 0 && (
          <Fieldset.Root gridColumn="1 / 3">
            <Fieldset.Legend>{t('eventForm.sameHosts')}</Fieldset.Legend>
            {hosts.map((host) => (
              <Checkbox.Root key={host.id} name="hosts" value={host.id} defaultChecked>
                <Checkbox.HiddenInput />
                <Checkbox.Control />
                <Checkbox.Label>{host.name}</Checkbox.Label>
              </Checkbox.Root>
            ))}
          </Fieldset.Root>
        )}
        <Field.Root gridColumn="1 / 3" invalid={errors.about}>
          <Field.Label htmlFor="about">{t('footer.about')}</Field.Label>
          <Textarea
            {...register('about')}
            id="about"
            minH="15rem"
            resize="vertical"
            placeholder={t('gameForm.aboutPlaceholder')}
            whiteSpace="pre-wrap"
          />
          <Field.ErrorText>
            {errors.about && errors.about.message}
          </Field.ErrorText>
        </Field.Root>
        <Button
          gridColumn="1 / 3"
          mt={3}
          type="submit"
          loading={loading}
          disabled={loading}
        >
          {t('form.submit')}
        </Button>
      </Form>
    </Grid>
  );
};

EventForm.propTypes = propTypes;

export default EventForm;
