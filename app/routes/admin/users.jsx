import { Form, redirect, useActionData, useLoaderData, useSubmit } from 'react-router';
import {
  Table,
  Icon,
  NativeSelect,
  Link as ChakraLink,
  Alert,
  Button,
  HStack,
  Input,
  Avatar,
  Box,
  Text,
} from '@chakra-ui/react';
import PersonLink from '../../components/PersonLink';
import { FaBluesky } from 'react-icons/fa6';
import { LuCircleHelp } from 'react-icons/lu';

import isAuthenticated from '../../utils/isAuthenticated.server';
import {
  countPeople,
  DID_TAKEN,
  linkBluesky,
  listPeople,
  setRole,
} from '../../data/people.server';
import { handleResolver } from '../../utils/bluesky/resolvers.server';
import { PERSON_ROLES } from '../../db/schema.js';
import { listRecentChanges } from '../../data/changes.server';
import { Tooltip } from '../../components/ui/tooltip';
import { PageHeader } from '../../components/Page';
import { metaT, timeAgo, translate, useLanguage, useT } from '../../i18n';
import { languageOf } from '../../i18n/language';

export const action = async ({ request }) => {
  const currentUser = await isAuthenticated(request, true);

  if (!currentUser.isAdmin) {
    throw new Response('Forbidden', {
      status: 403,
    });
  }

  const data = await request.formData();
  const userId = data.get('userId');

  // #159: people who signed up with Discord get their Bluesky account linked
  // by an admin, from its handle. (Not by email: a self-hosted Bluesky server
  // can claim any email is confirmed.)
  if (data.get('intent') === 'link-bluesky') {
    const handle = String(data.get('handle') ?? '')
      .trim()
      .replace(/^@/, '')
      .toLowerCase();
    const did = handle ? await handleResolver.resolve(handle).catch(() => null) : null;
    if (!did) {
      return { error: translate(languageOf(request), 'users.handleNotFound', { handle }) };
    }
    try {
      await linkBluesky(userId, did, handle);
    } catch (error) {
      if (error.message === DID_TAKEN) return { error: translate(languageOf(request), 'users.didTaken') };
      throw error;
    }
    return redirect('/admin/users');
  }

  const role = data.get('role');

  if (!PERSON_ROLES.includes(role)) {
    throw new Response('Bad Request', { status: 400 });
  }
  // An admin can't change their own role, so there's always one left.
  if (userId === currentUser.id) {
    throw new Response('Forbidden', { status: 403 });
  }

  await setRole(userId, role);

  return redirect('/admin/users');
};

export const loader = async ({ request }) => {
  const currentUser = await isAuthenticated(request, true);

  if (!currentUser.isAdmin) {
    throw new Response('Not Found', {
      status: 404,
    });
  }

  const data = {
    currentUser,
    people: await listPeople(),
    nbOfPeople: await countPeople(),
    lastChanges: await listRecentChanges({ limit: 10 }),
  };

  return data;
};

export const meta = ({ matches }) => [
  {
    title: `${metaT(matches)('admin.users')} - ${metaT(matches)('admin.title')}`,
  },
];

const ROLE_LABELS = [
  ['admin', 'users.roleAdmin'],
  ['member', 'users.roleMember'],
  ['restricted', 'users.roleRestricted'],
];

const Profile = () => {
  const submit = useSubmit();
  const { currentUser, people, nbOfPeople } = useLoaderData();
  const actionData = useActionData();
  const t = useT();
  const language = useLanguage();

  return (
    <Box px={{ base: 4, md: 5 }} pt={{ base: 5, md: 7 }} pb={12}>
      <PageHeader eyebrow={t('admin.menu')} title={t('admin.users')} />
      {actionData?.error && (
        <Alert.Root status="error" mb={5}>
          <Alert.Indicator />
          {actionData.error}
        </Alert.Root>
      )}
      <Table.ScrollArea>
        <Table.Root variant="simple">
          <Table.Caption>{t('users.current', { count: nbOfPeople })}</Table.Caption>
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{t('form.name')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('form.email')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('users.socials')}</Table.ColumnHeader>
              <Table.ColumnHeader>
                <Tooltip content={t('users.rolesHelp')}>
                  <Text as="span">
                    {t('users.role')}{' '}
                    <Icon>
                      <LuCircleHelp />
                    </Icon>
                  </Text>
                </Tooltip>
              </Table.ColumnHeader>
              <Table.ColumnHeader>{t('users.created')}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {people.map(
              ({
                id,
                created_at,
                avatar,
                username,
                first_name,
                last_name,
                email,
                isAdmin,
                role,
                bluesky_linked,
                bsky_handle,
              }) => (
                <Table.Row key={id}>
                  <Table.Cell>
                    <Avatar.Root size="xs" verticalAlign="middle" mr={2}>
                      <Avatar.Fallback name={first_name} />
                      <Avatar.Image src={avatar && avatar.thumbnail_url} />
                    </Avatar.Root>
                    <b>
                      {first_name}&nbsp;
                      {last_name}
                    </b>{' '}
                    <Text as="span" color={isAdmin && 'blue.500'}>
                      <PersonLink username={username} color="inherit" />
                    </Text>
                  </Table.Cell>
                  <Table.Cell>{email}</Table.Cell>
                  <Table.Cell>
                    {!bluesky_linked && (
                      <Form method="post">
                        <input type="hidden" name="intent" value="link-bluesky" />
                        <input type="hidden" name="userId" value={id} />
                        <HStack gap={1}>
                          <Input
                            name="handle"
                            size="xs"
                            width="12rem"
                            placeholder="handle.bsky.social"
                            aria-label={t('users.handleOf', { username })}
                            autoCapitalize="none"
                            spellCheck={false}
                          />
                          <Button type="submit" size="xs" colorPalette="blue">
                            {t('profile.link')}
                          </Button>
                        </HStack>
                      </Form>
                    )}
                    {bluesky_linked && (
                      <ChakraLink
                        href={bsky_handle ? `https://bsky.app/profile/${bsky_handle}` : undefined}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={bsky_handle ? t('users.onBluesky', { handle: bsky_handle }) : t('profile.blueskyLinked')}
                        color="blue.500"
                        mr={2}
                      >
                        <FaBluesky />
                      </ChakraLink>
                    )}
                  </Table.Cell>
                  <Table.Cell>
                    <NativeSelect.Root size="sm" width="9rem" disabled={id === currentUser.id}>
                      <NativeSelect.Field
                        aria-label={t('org.roleOf', { name: username })}
                        value={role}
                        onChange={(event) =>
                          submit(
                            { userId: id, role: event.target.value },
                            { method: 'post' }
                          )
                        }
                      >
                        {ROLE_LABELS.map(([value, label]) => (
                          <option key={value} value={value}>
                            {t(label)}
                          </option>
                        ))}
                      </NativeSelect.Field>
                      <NativeSelect.Indicator />
                    </NativeSelect.Root>
                  </Table.Cell>
                  <Table.Cell>
                    <time dateTime={created_at && new Date(created_at).toISOString()} title={created_at && new Date(created_at).toISOString()}>
                      {timeAgo(language, created_at)}
                    </time>
                  </Table.Cell>
                </Table.Row>
              )
            )}
          </Table.Body>
          <Table.Footer>
            <Table.Row>
              <Table.ColumnHeader>{t('form.name')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('form.email')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('users.socials')}</Table.ColumnHeader>
              <Table.ColumnHeader>
                <Tooltip content={t('users.rolesHelp')}>
                  <Text as="span">
                    {t('users.role')}{' '}
                    <Icon>
                      <LuCircleHelp />
                    </Icon>
                  </Text>
                </Tooltip>
              </Table.ColumnHeader>
              <Table.ColumnHeader>{t('users.created')}</Table.ColumnHeader>
            </Table.Row>
          </Table.Footer>
        </Table.Root>
      </Table.ScrollArea>
    </Box>
  );
};

export default Profile;
