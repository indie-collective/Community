import { useCallback, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import {
  Input,
  Button,
  Textarea,
  Avatar,
  IconButton,
  InputGroup,
  Spinner,
  Field,
  Float,
  Checkbox,
} from '@chakra-ui/react';
import { LuCheck, LuX, LuPencil } from 'react-icons/lu';
import { Form, useFetcher, useSubmit } from 'react-router';
import debounce from 'lodash.debounce';
import useMergeRefs from '../hooks/useMergeRefs';
import ThumbnailFields from './ThumbnailFields';
import { useLanguage, useT } from '../i18n';

// Last name and About are optional, as at sign-up: null in the database
// for accounts created without them (#177).
// Its messages in the page's language.
const schemaFor = (t) =>
  yup.object().shape({
    username: yup.string().required(t('form.required')),
    firstName: yup.string().required(t('form.required')),
    lastName: yup.string().nullable(),
    about: yup.string().nullable(),
  });

const propTypes = {
  loading: PropTypes.bool,
  defaultData: PropTypes.shape({
    username: PropTypes.any,
    avatar: PropTypes.any,
    firstName: PropTypes.string,
    lastName: PropTypes.string,
    about: PropTypes.string,
  }),
};


// Defaults as parameters: React 19 ignores defaultProps on function components.
const ProfileForm = ({ loading = false, defaultData = {}, ...rest }) => {
  const avatarRef = useRef();
  const t = useT();
  const language = useLanguage();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- t follows the language
  const validationSchema = useMemo(() => schemaFor(t), [language]);
  const {
    email,
    username,
    first_name: firstName,
    last_name: lastName,
    about,
    profile_hidden: profileHidden,
  } = defaultData;
  const [avatar, setAvatar] = useState(defaultData.avatar);
  const [avatarFile, setAvatarFile] = useState(null);
  const submit = useSubmit();
  const fetcher = useFetcher();
  const {
    handleSubmit,
    register,
    formState: { errors },
  } = useForm({
    resolver: yupResolver(validationSchema),
    // Inputs hold strings: null columns would fail the string schema.
    defaultValues: {
      username: username ?? '',
      firstName: firstName ?? '',
      lastName: lastName ?? '',
      about: about ?? '',
    },
  });

  const avatarProps = register('avatar');

  const checkUsernameAvailability = useCallback(
    debounce((newUsername) => {
      fetcher.load(`/check-username-availability?q=${newUsername}`);
    }, 300),
    [fetcher]
  );

  return (
    <Form
      method="post"
      onSubmit={handleSubmit((values, event) => {
        submit(event.nativeEvent.submitter || event.currentTarget, {
          method: 'post',
          replace: true,
        });
      })}
      {...rest}
      encType="multipart/form-data"
    >
      <Field.Root mb={5} alignItems="center">
        <Field.Label htmlFor="avatar">
          <Avatar.Root size="2xl" margin="1rem">
            <Avatar.Fallback />
            <Avatar.Image src={avatar} />
            <Float placement="bottom-end" offsetX="1" offsetY="1">
              <IconButton
                aria-label={t('profileForm.editAvatar')}
                rounded="full"
                onClick={() => avatarRef.current.click()}
              >
                <LuPencil />
              </IconButton>
            </Float>
          </Avatar.Root>
        </Field.Label>

        <Input
          display="none"
          type="file"
          id="avatar"
          name="avatar"
          ref={useMergeRefs(avatarRef, avatarProps.ref)}
          onChange={(e) => {
            const [file] = e.target.files;

            if (file) {
              setAvatar(window.URL.createObjectURL(file));
              setAvatarFile(file);
            }
          }}
          accept="image/*"
        />
        <ThumbnailFields name="avatar" file={avatarFile} />
      </Field.Root>
      <Field.Root mb={5}>
        <Field.Label htmlFor="email">{t('form.email')}</Field.Label>
        <Input
          id="email"
          name="email"
          type="email"
          placeholder="jmj@indieco.xyz"
          value={email}
          disabled
        />
      </Field.Root>
      <Field.Root mb={5}>
        <Field.Label htmlFor="username">{t('profileForm.username')}</Field.Label>
        <InputGroup
          endElement={
            fetcher.data &&
            (fetcher.state === 'loading' ? (
              <Spinner />
            ) : fetcher.data.available ? (
              <LuCheck color="var(--chakra-colors-brand)" />
            ) : (
              <LuX color="red.500" />
            ))
          }
        >
          <Input
            {...register('username', {
              onChange: (e) => checkUsernameAvailability(e.target.value),
            })}
            id="username"
            placeholder="jeanmicheljam"
          />
        </InputGroup>
        <Field.ErrorText>
          {errors.username && errors.username.message}
        </Field.ErrorText>
      </Field.Root>
      <Field.Root mb={5} invalid={errors.firstName} required>
        <Field.Label htmlFor="firstName">{t('profileForm.firstName')}<Field.RequiredIndicator /></Field.Label>
        <Input
          {...register('firstName')}
          id="firstName"
          placeholder="Jean-Michel"
        />
        <Field.ErrorText>
          {errors.firstName && errors.firstName.message}
        </Field.ErrorText>
      </Field.Root>
      <Field.Root mb={5} invalid={errors.lastName}>
        <Field.Label htmlFor="lastName">{t('profileForm.lastName')}</Field.Label>
        <Input {...register('lastName')} id="lastName" placeholder="Jam" />
        <Field.ErrorText>
          {errors.lastName && errors.lastName.message}
        </Field.ErrorText>
      </Field.Root>
      <Field.Root mb={5} invalid={errors.about}>
        <Field.Label htmlFor="about">{t('footer.about')}</Field.Label>
        <Textarea
          id="about"
          placeholder={t('profileForm.aboutPlaceholder')}
          {...register('about')}
          resize="vertical"
          whiteSpace="pre-wrap"
          minH="100px"
        />
        <Field.ErrorText>
          {errors.about && errors.about.message}
        </Field.ErrorText>
      </Field.Root>
      {/* #341: profiles are public unless hidden here. */}
      <Field.Root mb={5}>
        <Checkbox.Root name="profile_hidden" value="on" defaultChecked={!!profileHidden}>
          <Checkbox.HiddenInput />
          <Checkbox.Control>
            <Checkbox.Indicator />
          </Checkbox.Control>
          <Checkbox.Label>{t('profileForm.hide')}</Checkbox.Label>
        </Checkbox.Root>
        <Field.HelperText>
          {t('profileForm.hideHelp')}
        </Field.HelperText>
      </Field.Root>
      <Button
        type="submit"
        w="100%"
        mt={3}
        disabled={loading}
        loading={loading}
      >
        {t('form.save')}
      </Button>
    </Form>
  );
};

ProfileForm.propTypes = propTypes;

export default ProfileForm;
