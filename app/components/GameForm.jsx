import { Form, useSubmit } from 'react-router';

import PropTypes from 'prop-types';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { Input, Button, Textarea, Grid, Field, Link as ChakraLink } from '@chakra-ui/react';

import { DuplicateHint } from './Duplicates';
import PrefillFromLink from './PrefillFromLink';
import { useMemo } from 'react';
import { useLanguage, useT } from '../i18n';

// Its messages in the page's language.
const schemaFor = (t) =>
  yup.object().shape({
    name: yup.string().required(t('form.required')),
    about: yup.string().nullable(),
    site: yup.string().url(t('form.url')).nullable(),
  });

const propTypes = {
  loading: PropTypes.bool.isRequired,
  defaultData: PropTypes.shape({
    name: PropTypes.string,
    about: PropTypes.string,
    site: PropTypes.string,
    images: PropTypes.arrayOf(PropTypes.any),
    tags: PropTypes.arrayOf(PropTypes.any),
  }),
};


// Defaults as parameters: React 19 ignores defaultProps on function components.
const GameForm = ({ defaultData = {}, loading = false, ...rest }) => {
  const submit = useSubmit();
  const t = useT();
  const language = useLanguage();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- t follows the language
  const validationSchema = useMemo(() => schemaFor(t), [language]);
  const { id, name, igdb_url, about, site, tags = [] } = defaultData;
  const {
    handleSubmit,
    register,
    watch,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: yupResolver(validationSchema),
    defaultValues: {
      name,
      igdb_url,
      about,
      site,
      tags: tags.map((tag) => tag.name).join(', '),
    },
  });

  const newGameName = watch('name');

  return (
    <Grid
      encType="multipart/form-data"
      gridTemplateColumns="1fr 1fr"
      gap={5}
      method="post"
      {...rest}
      asChild><Form
        onSubmit={handleSubmit((values, event) => {
          submit(event.nativeEvent.submitter || event.currentTarget, {
            method: 'post',
            replace: true,
          });
        })}>
        {/* #338: from its Steam or itch.io page, or its website. */}
        {!id && (
          <PrefillFromLink
            kind="game"
            onFields={(fields) => {
              for (const field of ['name', 'about', 'site']) {
                if (fields[field]) setValue(field, fields[field], { shouldValidate: true });
              }
            }}
          />
        )}
        <Field.Root gridColumn="1 / 3" invalid={errors.name} required>
          <Field.Label>{t('form.name')}<Field.RequiredIndicator /></Field.Label>
          <Input
            {...register('name')}
            placeholder={t('gameForm.namePlaceholder')}
          />
          {/* #346: before a second one is added. */}
          {!id && <DuplicateHint kind="game" name={newGameName} site={watch('site')} />}
          <Field.ErrorText>
            {errors.name && errors.name.message}
          </Field.ErrorText>
        </Field.Root>
        <Field.Root gridColumn="1 / 3" invalid={errors.igdb_url}>
          <Field.Label>IGDB</Field.Label>
          <Input
            {...register('igdb_url')}
            placeholder="https://www.igdb.com/games/super-tractor-simulator-2042"
            type="url"
            pattern="https://www.igdb.com\/games\/(.+)"
          />
          {newGameName?.trim() && (
            <Field.HelperText>
              {t('gameForm.findIgdb')}{' '}
              <ChakraLink
                href={`https://www.igdb.com/search?q=${encodeURIComponent(newGameName.trim())}`}
                target="_blank"
                rel="noopener noreferrer"
                textDecoration="underline"
              >
                {t('gameForm.searchIgdb', { name: newGameName.trim() })}
              </ChakraLink>
              .
            </Field.HelperText>
          )}
          <Field.ErrorText>
            {errors.igdb_url && errors.igdb_url.message}
          </Field.ErrorText>
        </Field.Root>
        <Field.Root gridColumn="1 / 3" invalid={errors.about}>
          <Field.Label>{t('footer.about')}</Field.Label>
          <Textarea
            {...register('about')}
            minH="15rem"
            resize="vertical"
            placeholder={t('gameForm.aboutPlaceholder')}
            whiteSpace="pre-wrap"
          />
          <Field.ErrorText>
            {errors.about && errors.about.message}
          </Field.ErrorText>
        </Field.Root>
        <Field.Root gridColumn="1 / 3" invalid={errors.site}>
          <Field.Label>{t('form.site')}</Field.Label>
          <Input
            {...register('site')}
            placeholder="https://example.com"
            type="url"
          />
          <Field.HelperText>
            {t('gameForm.siteHelp')}
          </Field.HelperText>
          <Field.ErrorText>
            {errors.site && errors.site.message}
          </Field.ErrorText>
        </Field.Root>
        <Field.Root gridColumn="1 / 3" invalid={errors.tags}>
          <Field.Label>{t('form.tags')}</Field.Label>
          <Input
            {...register('tags')}
            placeholder={t('gameForm.tagsPlaceholder')}
          />
          <Field.ErrorText>
            {errors.tags && errors.tags.message}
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
      </Form></Grid>
  );
};

GameForm.propTypes = propTypes;

export default GameForm;
