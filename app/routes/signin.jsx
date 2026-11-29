import {
  Alert,
  Box,
  Button,
  HStack,
  Stack,
  Text,
  Separator,
  Icon,
  Field,
  Input,
} from '@chakra-ui/react';

import { Form, redirect, useActionData, useLoaderData, useNavigation, useSearchParams } from 'react-router';
import { FaBluesky } from 'react-icons/fa6';

import { authenticator } from '../utils/auth.server';
import { devSignIn } from '../utils/devSignIn.server';
import { createBlueskyClient } from '../utils/bluesky/oauth.server';
import getOrigin from '../utils/origin.server';
import isAuthenticated from '../utils/isAuthenticated.server';
import { commitSession, getSession } from '../utils/session.server';
import toSessionUser from '../utils/sessionUser.server';
import SigninForm from '../components/SigninForm';
import { safeRedirectPath } from '../utils/safeRedirect';
import { pageMeta } from '../utils/meta';
import { PageHeader } from '../components/Page';
import { metaT, translate, useT } from '../i18n';
import { languageOf } from '../i18n/language';

// Where to go after signing in: the page that required it (#178).
const prevOf = (request) => safeRedirectPath(new URL(request.url).searchParams.get('prev'));

export let loader = async ({ request }) => {
  const user = await isAuthenticated(request);

  if (user) return redirect(prevOf(request));
  return { devSignIn: devSignIn() };
};

// Starts a Bluesky sign-in (#157): to the account's authorization server,
// found from the handle, or to bsky.social's when none is given.
async function startBlueskySignIn(request, form) {
  const handle = String(form.get('handle') ?? '')
    .trim()
    .replace(/^@/, '');
  try {
    const url = await createBlueskyClient(getOrigin(request)).authorize(
      handle || 'https://bsky.social',
      { state: prevOf(request) }
    );
    return redirect(url.href);
  } catch (error) {
    console.error('Bluesky sign-in failed to start:', error);
    const language = languageOf(request);
    return {
      blueskyError: handle
        ? translate(language, 'signin.notFound', { handle })
        : translate(language, 'signin.unreachable'),
    };
  }
}

export let action = async ({ request }) => {
  const form = await request.clone().formData();
  if (form.get('intent') === 'bluesky') return startBlueskySignIn(request, form);

  try {
    const user = await authenticator.authenticate('user-pass', request);

    const session = await getSession(request.headers.get('cookie'));

    session.set('user', toSessionUser(user));

    return redirect(prevOf(request), {
      headers: {
        'Set-Cookie': await commitSession(session),
      },
    });
  } catch (error) {
    if (error instanceof Error) {
      return { error: error.message };
    }

    throw error;
  }
};

export const meta = ({ matches, location }) =>
  pageMeta(matches, {
    title: metaT(matches)('nav.signIn'),
    path: location.pathname,
  });

const SignIn = () => {
  const navigation = useNavigation();
  const actionData = useActionData();
  const loaderData = useLoaderData();
  const [searchParams] = useSearchParams();
  const t = useT();
  // Posts back here, keeping `prev`. Spelled out from the parsed query (#406): left
  // implicit, the server re-encodes it ('prev=%2F') but the browser keeps the URL as
  // written ('prev=/'), and the attributes don't match when the page hydrates.
  const action = searchParams.size ? `/signin?${searchParams}` : '/signin';

  return (
    <Box maxW="480px" mx="auto" px={{ base: 4, md: 5 }} pt={{ base: 5, md: 7 }} pb={12}>
      <PageHeader
        title={t('nav.signIn')}
        description={t('signin.description')}
        mb={0}
      />
      {(actionData?.blueskyError || searchParams.get('error')) && (
        <Alert.Root status="error" mt={5}>
          <Alert.Indicator />
          {actionData?.blueskyError ?? searchParams.get('error')}
        </Alert.Root>
      )}
      <Form method="post" action={action} replace>
        <input type="hidden" name="intent" value="bluesky" />
        <Stack gap={2} mt={5} mb={3}>
          <Field.Root>
            <Field.Label>{t('signin.handle')}</Field.Label>
            <Input
              name="handle"
              placeholder={t('signin.handlePlaceholder')}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
            />
            <Field.HelperText>
              {t('signin.handleHelp')}
            </Field.HelperText>
          </Field.Root>
          <Button
            type="submit"
            colorPalette="blue"
            w="100%"
            loading={
              navigation.state === 'submitting' &&
              navigation.formData?.get('intent') === 'bluesky'
            }
          >
            {t('signin.withBluesky')}
            <Icon boxSize="5">
              <FaBluesky />
            </Icon>
          </Button>
        </Stack>
      </Form>
      {loaderData?.devSignIn && (
        <Stack gap={5}>
          <HStack>
            <Separator flex="1" borderColor="rule" />
            <Text fontSize="sm" whiteSpace="nowrap" color="muted">
              {t('signin.or')}
            </Text>
            <Separator flex="1" borderColor="rule" />
          </HStack>
          {actionData?.error && (
            <Alert.Root status="error" mb="10px">
              <Alert.Indicator />
              {actionData?.error}
            </Alert.Root>
          )}

          <SigninForm action={action} loading={navigation.state === 'submitting'} />
        </Stack>
      )}
    </Box>
  );
};

export default SignIn;
