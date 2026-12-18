import {
  Avatar,
  Box,
  Heading,
  Text,
  Button,
  Stack,
  Switch,
  Link as ChakraLink,
  Field,
  Icon,
  Alert,
  HStack,
  Input,
} from '@chakra-ui/react';
import { FaBluesky, FaMoon, FaSun } from 'react-icons/fa6';
import { LuPencil } from 'react-icons/lu';
import { Form, useLoaderData, useSearchParams } from 'react-router';
import Link from '../components/Link';

import { getProfile } from '../data/people.server';
import isAuthenticated from '../utils/isAuthenticated.server';
import { calendarToken } from '../utils/calendarToken.server';
import { rsvpSettings } from '../data/rsvps.server';
import { listFollowing } from '../data/notifications.server';
import FollowButton from '../components/FollowButton';
import { SubscribeMenu } from '../components/CalendarMenus';
import RsvpSettings from '../components/RsvpSettings';
import { useColorMode } from '../components/ui/color-mode';
import { PageHeader } from '../components/Page';
import { metaT, translate, useT } from '../i18n';

export const loader = async ({ request }) => {
  const currentUser = await isAuthenticated(request, true);

  return {
    currentUser: await getProfile(currentUser.id),
    // #342: the private address of their events calendar.
    calendarPath: `/my-calendar/${await calendarToken(currentUser.id)}`,
    // #343: what they follow, and their notifications as a private feed.
    following: await listFollowing(currentUser.id),
    feedPath: `/my-feed/${await calendarToken(currentUser.id)}`,
    // #428: their RSVPs on their own account.
    rsvps: await rsvpSettings(currentUser),
  };
};

export const meta = ({ matches }) => [
  {
    title: metaT(matches)('profile.yours'),
  },
];

const Profile = () => {
  const { colorMode, toggleColorMode } = useColorMode();
  const [searchParams] = useSearchParams();
  const t = useT();

  const { currentUser, calendarPath, following, feedPath, rsvps } = useLoaderData();
  const {
    username,
    first_name,
    last_name,
    about,
    avatar,
    bluesky_linked,
    bsky_handle,
  } = currentUser;
  // Known errors in the page's language (the account one is passed in English).
  const error = searchParams.get('error');
  const errorText = error === translate('en', 'users.didTaken') ? t('users.didTaken') : error;

  return (
    <Box maxW="560px" mx="auto" px={{ base: 4, md: 5 }} pt={{ base: 5, md: 7 }} pb={12}>
      <PageHeader title={t('profile.yours')} />
      <Stack
        gap={5}
        borderWidth="1px"
        mb={10}
        p={3}
        borderRadius="card"
        align="center"
        position="relative"
      >
        <Box position="absolute" alignSelf="flex-end">
          <Button asChild>
            <Link to="/profile/edit">
              <LuPencil />
              {t('actions.edit')}
            </Link>
          </Button>
        </Box>

        <Avatar.Root size="2xl" margin="1rem">
          <Avatar.Fallback name={first_name} />
          <Avatar.Image src={avatar?.thumbnail_url} />
        </Avatar.Root>

        <Box as="header" textAlign="center">
          <Heading as="h3">
            {first_name} {last_name}
          </Heading>
          <Heading as="span" size="sm" color="muted">
            @{username}
          </Heading>
          {/* #341 */}
          <Text fontSize="sm" mt={2}>
            <ChakraLink asChild>
              <Link to={`/people/${username}`}>{t('profile.viewPublic')}</Link>
            </ChakraLink>
          </Text>
        </Box>

        <Stack
          as="section"
          alignSelf="stretch"
          gap={3}
          aria-labelledby="sign-in-methods"
        >
          <Heading as="h4" size="sm" id="sign-in-methods">
            {t('profile.signInMethods')}
          </Heading>
          {error && (
            <Alert.Root status="error">
              <Alert.Indicator />
              {errorText}
            </Alert.Root>
          )}
          {bluesky_linked ? (
            <HStack>
              <Icon color="blue.500">
                <FaBluesky />
              </Icon>
              <Text>
                {t('profile.blueskyLinked')}
                {bsky_handle && (
                  <>
                    {` ${t('profile.as')} `}
                    <ChakraLink
                      href={`https://bsky.app/profile/${bsky_handle}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      @{bsky_handle}
                    </ChakraLink>
                  </>
                )}
              </Text>
            </HStack>
          ) : (
            <Form method="post" action="/profile/bluesky">
              <Field.Root>
                <Field.Label>{t('profile.linkBluesky')}</Field.Label>
                <HStack width="100%">
                  <Input
                    name="handle"
                    placeholder={t('signin.handlePlaceholder')}
                    autoCapitalize="none"
                    spellCheck={false}
                  />
                  <Button
                    type="submit"
                    name="intent"
                    value="link"
                    colorPalette="blue"
                  >
                    <FaBluesky />
                    {t('profile.link')}
                  </Button>
                </HStack>
                <Field.HelperText>
                  {t('profile.linkHelp')}
                </Field.HelperText>
              </Field.Root>
            </Form>
          )}
        </Stack>

        <Stack as="section" alignSelf="stretch" gap={2} aria-labelledby="following">
          <Heading as="h4" size="sm" id="following">
            {t('follow.following')}
          </Heading>
          {following.length === 0 ? (
            <Text fontSize="sm" color="muted">
              {t('profile.followHint')}
            </Text>
          ) : (
            <Stack gap={2}>
              {following.map((item) => (
                <HStack key={`${item.type}:${item.id}`} justify="space-between">
                  <ChakraLink asChild>
                    <Link to={item.path}>{item.name}</Link>
                  </ChakraLink>
                  <FollowButton type={item.type} id={item.id} following />
                </HStack>
              ))}
            </Stack>
          )}
          <Text fontSize="sm" color="muted">
            {t('profile.feed')}{' '}
            <ChakraLink href={feedPath} type="application/atom+xml">
              {t('profile.privateFeed')}
            </ChakraLink>
            .
          </Text>
        </Stack>

        <Stack as="section" alignSelf="stretch" gap={2} aria-labelledby="my-calendar">
          <Heading as="h4" size="sm" id="my-calendar">
            {t('profile.calendar')}
          </Heading>
          <Text fontSize="sm" color="muted">
            {t('profile.calendarHelp')}
          </Text>
          <Box>
            <SubscribeMenu label={t('profile.addToCalendar')} calendarPath={calendarPath} />
          </Box>
        </Stack>

        {rsvps && <RsvpSettings {...rsvps} profileHidden={currentUser.profile_hidden} result={searchParams.get('rsvps')} />}

        {about && (
          <Box
            bg="canvas"
            borderRadius="control"
            alignSelf="stretch"
            padding={5}
          >
            <Text>{about}</Text>
          </Box>
        )}

        <Switch.Root
          colorPalette="blue"
          size="lg"
          checked={colorMode === 'dark'}
          onCheckedChange={toggleColorMode}
        >
          <Switch.HiddenInput />
          <Switch.Control>
            <Switch.Thumb />
            <Switch.Indicator fallback={<Icon as={FaMoon} color="muted" />}>
              <Icon as={FaSun} color="yellow.400" />
            </Switch.Indicator>
          </Switch.Control>
          <Switch.Label>{t('profile.darkMode')}</Switch.Label>
        </Switch.Root>
      </Stack>
      <Stack align="center">
        <Form action="/logout" method="post" to="/logout">
          <Button variant="plain" type="submit">
            {t('profile.logout')}
          </Button>
        </Form>
      </Stack>
    </Box>
  );
};

export default Profile;
