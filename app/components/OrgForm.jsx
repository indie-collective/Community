import { Form } from 'react-router';
import { useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { useForm, Controller } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import {
  Input,
  Button,
  Textarea,
  Grid,
  IconButton,
  Box,
  AspectRatio,
  Image,
  Field,
  HStack,
  RadioCard,
  NativeSelect,
} from '@chakra-ui/react';
import { LuPencil } from 'react-icons/lu';
import TileMap from './TileMap';
import { viewport } from '@mapbox/geo-viewport';

import PlaceField from '../components/PlaceField';
import { DuplicateHint } from './Duplicates';
import PrefillFromLink from './PrefillFromLink';
import usePlaceholder from '../hooks/usePlaceholder';
import useMergeRefs from '../hooks/useMergeRefs';
import { ORG_STATUSES, ORG_TYPES, orgTypeColor } from '../utils/orgTypes';
import ThumbnailFields from './ThumbnailFields';
import { useLanguage, useT } from '../i18n';

// Its messages in the page's language.
const schemaFor = (t) =>
  yup.object().shape({
    type: yup.string().oneOf(['studio', 'association']).required(t('form.required')),
    name: yup.string().required(t('form.required')),
    location: yup.object({
      label: yup.string(),
      value: yup
        .object({
          id: yup.string().nullable(),
          type: yup.string().notOneOf(['country'], t('orgForm.moreThanCountry')),
        })
        .nullable(),
    }),
    about: yup.string().nullable(),
  });

const propTypes = {
  loading: PropTypes.bool.isRequired,
  defaultData: PropTypes.shape({
    logo: PropTypes.any,
    type: PropTypes.oneOf(['studio', 'association']),
    name: PropTypes.string,
    location: PropTypes.shape({
      id: PropTypes.string,
      street: PropTypes.string,
      city: PropTypes.string.isRequired,
      region: PropTypes.string.isRequired,
      country_code: PropTypes.string.isRequired,
      latitude: PropTypes.number.isRequired,
      longitude: PropTypes.number.isRequired,
    }),
    site: PropTypes.string,
    bsky_handle: PropTypes.string,
    about: PropTypes.string,
  }),
};

// Defaults as parameters: React 19 ignores defaultProps on function components.
const OrgForm = ({ defaultData = {}, loading = false, ...rest }) => {
  const placeholder = usePlaceholder();
  const t = useT();
  const language = useLanguage();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- t follows the language
  const validationSchema = useMemo(() => schemaFor(t), [language]);
  const logoRef = useRef();
  const [logo, setLogo] = useState(defaultData.logo);
  const [logoFile, setLogoFile] = useState(null);

  const { id, type = 'studio', status = 'active', name, location: l, site, bsky_handle, about } = defaultData;
  const {
    handleSubmit,
    register,
    control,
    watch,
    setValue,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm({
    resolver: yupResolver(validationSchema),
    defaultValues: {
      type,
      name,
      location: {
        label: l
          ? `${l.street ? l.street + ', ' : ''}${l.city}, ${l.region}, ${
              l.country_code
            }`
          : '',
        value: l || null,
      },
      site,
      bsky_handle: bsky_handle ?? '',
      about,
    },
  });

  const location = watch('location');
  const newOrgName = watch('name');

  const logoProps = register('logo');

  return (
    <Grid
      encType="multipart/form-data"
      gridTemplateColumns="1fr 1fr"
      gap={5}
      {...rest}
      asChild
    >
      <Form onSubmit={handleSubmit}>
        <Field.Root gridColumn="1 / 3">
          <Field.Label>{t('orgForm.logo')}</Field.Label>

          <Box position="relative" w="25%">
            <AspectRatio ratio={1} onClick={() => logoRef.current.click()}>
              <Image
                size="100%"
                objectFit="logo"
                src={logo?.url ?? placeholder}
                alt={t('orgForm.logo')}
                borderRadius="control"
              />
            </AspectRatio>

            <IconButton
              position="absolute"
              right={2}
              bottom={2}
              aria-label={t('orgForm.editLogo')}
              rounded="full"
              onClick={() => logoRef.current.click()}
            >
              <LuPencil />
            </IconButton>
          </Box>

          <Input
            {...logoProps}
            ref={useMergeRefs(logoRef, logoProps.ref)}
            display="none"
            type="file"
            id="logo"
            onChange={(e) => {
              const [file] = e.target.files;

              if (file) {
                setLogo({ url: window.URL.createObjectURL(file) });
                setLogoFile(file);
              }
            }}
            accept="image/*"
          />
          <ThumbnailFields name="logo" file={logoFile} />
        </Field.Root>
        <Field.Root gridColumn="1 / 3" invalid={errors.type} required>
          <Field.Label>{t('orgForm.type')}<Field.RequiredIndicator /></Field.Label>
          <RadioCard.Root
            name="type"
            defaultValue={type}
            variant="solid"
            size="sm"
            width="100%"
          >
            <HStack gap={2} align="stretch">
              {Object.keys(ORG_TYPES).map((value) => (
                <RadioCard.Item
                  key={value}
                  value={value}
                  flex="1"
                  colorPalette={orgTypeColor(value)}
                >
                  <RadioCard.ItemHiddenInput {...register('type')} />
                  <RadioCard.ItemControl justifyContent="center">
                    <RadioCard.ItemText>{t(`orgType.${value}`)}</RadioCard.ItemText>
                  </RadioCard.ItemControl>
                </RadioCard.Item>
              ))}
            </HStack>
          </RadioCard.Root>
          <Field.ErrorText>
            {errors.type && errors.type.message}
          </Field.ErrorText>
        </Field.Root>
        <Field.Root gridColumn="1 / 3">
          <Field.Label>{t('orgForm.status')}</Field.Label>
          <NativeSelect.Root width="12rem">
            <NativeSelect.Field name="status" defaultValue={status}>
              {Object.keys(ORG_STATUSES).map((value) => (
                <option key={value} value={value}>
                  {t(`orgStatus.${value}`)}
                </option>
              ))}
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
          <Field.HelperText>
            {t('orgForm.statusHelp')}
          </Field.HelperText>
        </Field.Root>
        {/* #338: from its website or Bluesky profile. */}
        {!id && (
          <PrefillFromLink
            kind="organization"
            onFields={(fields) => {
              for (const field of ['name', 'about', 'site', 'bsky_handle']) {
                if (fields[field]) setValue(field, fields[field], { shouldValidate: true });
              }
            }}
          />
        )}
        <Field.Root gridColumn="1 / 3" invalid={errors.name} required>
          <Field.Label>{t('form.name')}<Field.RequiredIndicator /></Field.Label>
          <Input
            {...register('name')}
            placeholder={t('orgForm.namePlaceholder')}
          />
          {/* #346: before a second one is added. */}
          {!id && <DuplicateHint kind="organization" name={newOrgName} site={watch('site')} />}
          <Field.ErrorText>
            {errors.name && errors.name.message}
          </Field.ErrorText>
        </Field.Root>
        <Field.Root gridColumn="1 / 3" invalid={errors.location}>
          <Field.Label>{t('form.location')}</Field.Label>

          <Controller
            control={control}
            name="location"
            render={({ field }) => (
              <PlaceField
                {...field}
                placeholder={t('form.locationPlaceholder')}
                onClear={() => {
                  setValue('location', { label: '', value: null });
                  clearErrors('location');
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

          {location.value && (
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

          <Field.ErrorText>
            {errors.location && errors.location.message}
          </Field.ErrorText>
        </Field.Root>
        <Field.Root gridColumn="1 / 3" invalid={errors.site}>
          <Field.Label>{t('form.site')}</Field.Label>
          <Input {...register('site')} placeholder="https://example.com" />
          <Field.ErrorText>
            {errors.site && errors.site.message}
          </Field.ErrorText>
        </Field.Root>
        <Field.Root gridColumn="1 / 3">
          <Field.Label>{t('orgForm.bluesky')}</Field.Label>
          <Input {...register('bsky_handle')} placeholder="studio.bsky.social" />
          <Field.HelperText>{t('orgForm.blueskyHelp')}</Field.HelperText>
        </Field.Root>
        <Field.Root gridColumn="1 / 3" invalid={errors.about}>
          <Field.Label>{t('footer.about')}</Field.Label>
          <Textarea
            {...register('about')}
            minH="15rem"
            resize="vertical"
            placeholder={t('orgForm.aboutPlaceholder')}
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

OrgForm.propTypes = propTypes;

export default OrgForm;
