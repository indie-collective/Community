import PropTypes from 'prop-types';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { Input, Button, Field } from '@chakra-ui/react';
import { Form, useSubmit } from 'react-router';
import { useMemo } from 'react';
import { useLanguage, useT } from '../i18n';



// Its messages in the page's language.
const schemaFor = (t) =>
  yup.object().shape({
    email: yup.string().email(t('form.emailInvalid')).required(t('form.required')),
  });

const propTypes = {
  /** Where it posts: the current page when not given. */
  action: PropTypes.string,
  loading: PropTypes.bool.isRequired,
};

const SigninForm = ({ action, loading }) => {
  const submit = useSubmit();
  const t = useT();
  const language = useLanguage();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- t follows the language
  const validationSchema = useMemo(() => schemaFor(t), [language]);
  const {
    handleSubmit,
    register,
    formState: { errors },
  } = useForm({
    resolver: yupResolver(validationSchema),
  });

  return (
    <Form
      method="post"
      action={action}
      onSubmit={handleSubmit((values, event) => {
        submit(event.nativeEvent.submitter || event.currentTarget, {
          method: 'post',
          replace: true,
        });
      })}
    >
      <Field.Root mb={5} invalid={errors.email} required>
        <Field.Label htmlFor="email">{t('form.email')}<Field.RequiredIndicator /></Field.Label>
        <Input
          {...register('email')}
          id="email"
          type="email"
          placeholder="jmj@indieco.xyz"
        />
        <Field.ErrorText>
          {errors.email && errors.email.message}
        </Field.ErrorText>
      </Field.Root>
      <Button
        type="submit"
        display="block"
        ml="auto"
        mt={8}
        disabled={loading}
        loading={loading}
        width="100%"
      >
        {t('nav.signIn')}
      </Button>
    </Form>
  );
};

SigninForm.propTypes = propTypes;

export default SigninForm;
