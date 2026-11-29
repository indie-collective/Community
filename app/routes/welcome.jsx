import { LuPencil, LuExternalLink, LuStar } from 'react-icons/lu';
import {
    Box,
  Button,
  Checkbox,
  Heading,
  Input,
  Link as ChakraLink,
  SimpleGrid,
  Text,
  Field,
  Icon,
} from '@chakra-ui/react';
import {
  data,
  redirect,
  Form,
  useActionData,
  useLoaderData,
  useNavigation,
} from 'react-router';
import Link from '../components/Link';
import { FaDiscord } from 'react-icons/fa6';

import isAuthenticated from '../utils/isAuthenticated.server';
import { setEmail } from '../data/people.server';
import { commitSession, getSession } from '../utils/session.server';
import toSessionUser from '../utils/sessionUser.server';
import { translate, useT } from '../i18n';
import { languageOf } from '../i18n/language';

export const loader = async ({ request }) => {
  const currentUser = await isAuthenticated(request, true);

  return { currentUser };
};

export async function action({ request }) {
  const currentUser = await isAuthenticated(request, true);

  if (!currentUser) {
    return redirect('/login');
  }

  const formData = await request.formData();

  try {
    const email = formData.get('email');

    await setEmail(currentUser.id, email);

    const updatedUser = toSessionUser({
      ...currentUser,
      email,
    });

    // manually get the session
    let session = await getSession(request.headers.get('cookie'));
    // and store the new email in the session data
    // 'user' is the key every read uses; remix-auth v4 has no sessionKey.
    session.set('user', updatedUser);

    // commit the session
    let headers = new Headers({ 'Set-Cookie': await commitSession(session) });

    return data({ currentUser: updatedUser }, { headers });
  } catch {
    const values = Object.fromEntries(formData);
    return {
      errors: {
        email: translate(languageOf(request), 'welcome.emailTaken'),
      },
      values,
    };
  }
}

export default function Welcome() {
  const { currentUser } = useLoaderData();
  const actionData = useActionData();

  const navigation = useNavigation();
  const t = useT();

  if ((!actionData && !currentUser.email) || actionData?.errors) {
    return (
      <Box px={{ base: 4, md: 5 }} pt={{ base: 5, md: 7 }} pb={12}>
        <Box py={{ base: 8, md: 12 }} textAlign="center">
          <Heading as="h1" size="2xl" mb={3}>
            {t('welcome.almost')}
          </Heading>
          <Text fontSize="lg" color="muted">
            {t('welcome.moreInfo')}
          </Text>
        </Box>
        <Box maxWidth="lg" m="auto">
          <Form method="post">
            <Field.Root mb={5} invalid={actionData?.errors.email} required>
              <Field.Label htmlFor="email">{t('form.email')}<Field.RequiredIndicator /></Field.Label>
              <Input
                type="email"
                name="email"
                placeholder="test@example.com"
                defaultValue={actionData?.values.email}
              />
              <Field.ErrorText>{actionData?.errors.email}</Field.ErrorText>
            </Field.Root>

            <Field.Root mb={10} required>
              <Checkbox.Root>
                <Checkbox.HiddenInput />
                <Checkbox.Control>
                  <Checkbox.Indicator />
                </Checkbox.Control>
                <Checkbox.Label>
                  {t('welcome.agree')}
                </Checkbox.Label>
              </Checkbox.Root>
            </Field.Root>

            <Button
              type="submit"
              width="100%"
              loading={navigation.state === 'submitting'}
            >
              {t('form.submit')}
            </Button>
          </Form>
        </Box>
      </Box>
    );
  }

  return (
    <Box px={{ base: 4, md: 5 }} pt={{ base: 5, md: 7 }} pb={12} textAlign="center">
      <Box py={{ base: 8, md: 12 }}>
        <Heading as="h1" size="2xl" mb={3}>
          {t('welcome.title')}
        </Heading>
        <Text fontSize="lg" color="muted">{t('welcome.whatNow')}</Text>
      </Box>
      <SimpleGrid columns={{ base: 1, sm: 2, md: 3 }} columnGap={8} rowGap={16}>
        <Box>
          <Icon boxSize={10} mb={5}>
            <LuStar />
          </Icon>
          <Heading as="h3" size="md" mb={5}>
            {t('welcome.profileTitle')}
          </Heading>
          <Text mb={2}>
            {t('welcome.profileText')}
          </Text>
          <Button asChild>
            <Link to="/profile">{t('welcome.goToProfile')}</Link>
          </Button>
        </Box>

        <Box>
          <Icon boxSize={10} mb={5}>
            <FaDiscord />
          </Icon>
          <Heading as="h3" size="md" mb={5}>
            {t('welcome.helpTitle')}
          </Heading>
          <Text mb={2}>
            {t('welcome.helpText')}
          </Text>
          <Button
            style={{ textDecoration: 'none' }}
            textDecoration="none"
            asChild
          >
            <ChakraLink
              href="https://discord.gg/KxZVu2ZZYs"
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('welcome.discord')}
              <LuExternalLink />
            </ChakraLink>
          </Button>
        </Box>

        {currentUser.canEdit ? (
          <Box>
            <Icon boxSize={10} mb={5}>
              <LuPencil />
            </Icon>
            <Heading as="h3" size="md" mb={5}>
              {t('welcome.contributeTitle')}
            </Heading>
            <Text mb={2}>
              {t('welcome.contributeText')}
            </Text>
            <Button asChild>
              <Link to="/contribute">{t('home.contribute')}</Link>
            </Button>
          </Box>
        ) : (
          <Box>
            <Icon boxSize={10} mb={5}>
              <LuPencil />
            </Icon>
            <Heading as="h3" size="md" mb={5}>
              {t('welcome.pausedTitle')}
            </Heading>
            <Text mb={2}>
              {t('welcome.pausedText')}
            </Text>
          </Box>
        )}
      </SimpleGrid>
    </Box>
  );
}
