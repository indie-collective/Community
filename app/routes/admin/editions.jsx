import { Alert, Box, Button, Checkbox, Link as ChakraLink, Text } from '@chakra-ui/react';
import { Form, useActionData, useLoaderData, useNavigation } from 'react-router';

import Empty from '../../components/Empty';
import Link from '../../components/Link';
import { PageHeader } from '../../components/Page';
import { dismissEdition, linkEditions, listUnlinkedEditions } from '../../data/editions.server';
import { metaT, useLanguage, useT } from '../../i18n';
import { formatEventDate } from '../../utils/eventTime';
import isAuthenticated from '../../utils/isAuthenticated.server';

// Recurring events whose editions aren't linked (#394), to link in bulk.

// Each link is a change of its own, with its history and notices.
const PER_PAGE = 25;

const requireAdmin = async (request) => {
  const currentUser = await isAuthenticated(request, true);
  if (!currentUser.isAdmin) throw new Response('Not Found', { status: 404 });
  return currentUser;
};

export const loader = async ({ request }) => {
  await requireAdmin(request);
  const found = await listUnlinkedEditions();
  return { editions: found.slice(0, PER_PAGE), total: found.length };
};

export const action = async ({ request }) => {
  const admin = await requireAdmin(request);
  const data = await request.formData();
  if (data.get('dismiss')) {
    const [eventId, previousId] = data.get('dismiss').split(':');
    await dismissEdition(eventId, previousId, { personId: admin.id });
    return { dismissed: true };
  }
  const pairs = data.getAll('pair').slice(0, PER_PAGE).map((pair) => pair.split(':'));
  return { linked: await linkEditions(pairs, { authorId: admin.id }) };
};

export const meta = ({ matches }) => [{ title: `${metaT(matches)('admin.editions')} - ${metaT(matches)('admin.title')}` }];

const Edition = ({ event }) => {
  const language = useLanguage();
  return (
    <Text as="span">
      <ChakraLink asChild fontWeight="semibold">
        <Link to={event.path}>{event.name}</Link>
      </ChakraLink>{' '}
      <Text as="span" fontSize="sm" color="muted">
        {[formatEventDate(event.starts_at, event.time_zone, { time: false, locale: language }), event.city].filter(Boolean).join(' · ')}
      </Text>
    </Text>
  );
};

const Editions = () => {
  const { editions, total } = useLoaderData();
  const linked = useActionData()?.linked;
  const busy = useNavigation().state !== 'idle';
  const t = useT();
  return (
    <Box px={{ base: 4, md: 5 }} pt={{ base: 5, md: 7 }} pb={12}>
      <PageHeader eyebrow={t('admin.menu')} title={t('admin.editions')} description={t('editions.description')} />
      <Box role="status">
        {linked !== undefined && (
          <Alert.Root status={linked ? 'success' : 'info'} mb={4}>
            <Alert.Indicator />
            <Alert.Title>{t('editions.linked', { count: linked })}</Alert.Title>
          </Alert.Root>
        )}
      </Box>
      {editions.length === 0 ? (
        <Empty>{t('editions.none')}</Empty>
      ) : (
        <Form method="post" preventScrollReset>
          <Box as="ul" listStyleType="none" m={0} p={0} mb={4}>
            {editions.map(({ event, previous, near }) => {
              const pair = `${event.id}:${previous.id}`;
              return (
                <Box
                  as="li"
                  key={pair}
                  display="flex"
                  flexWrap="wrap"
                  alignItems="center"
                  gap={3}
                  py={3}
                  borderBottomWidth="1px"
                  borderColor="rule"
                  data-testid="edition"
                >
                  {/* The likeliest only: same city or organiser. */}
                  <Checkbox.Root name="pair" value={pair} defaultChecked={near}>
                    <Checkbox.HiddenInput aria-label={t('editions.linkLabel', { event: event.name, previous: previous.name })} />
                    <Checkbox.Control />
                  </Checkbox.Root>
                  <Box flex="1" minW="240px">
                    <Edition event={event} />
                    <Text>
                      <Text as="span" color="muted">
                        {t('editions.after')}
                      </Text>{' '}
                      <Edition event={previous} />
                    </Text>
                    {near && (
                      <Text fontSize="sm" color="muted">
                        {t('editions.near')}
                      </Text>
                    )}
                  </Box>
                  <Button
                    type="submit"
                    name="dismiss"
                    value={pair}
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    aria-label={t('editions.dismissLabel', { event: event.name, previous: previous.name })}
                  >
                    {t('editions.dismiss')}
                  </Button>
                </Box>
              );
            })}
          </Box>
          <Button type="submit" disabled={busy}>
            {t('editions.link')}
          </Button>
          {total > editions.length && (
            <Text mt={3} fontSize="sm" color="muted">
              {t('editions.more', { count: total - editions.length })}
            </Text>
          )}
        </Form>
      )}
    </Box>
  );
};

export default Editions;
