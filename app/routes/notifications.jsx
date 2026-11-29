import { Box, Link as ChakraLink, Stack, Text } from '@chakra-ui/react';
import { useLoaderData } from 'react-router';

import Link from '../components/Link';
import { Page, PageHeader } from '../components/Page';
import { listNotifications, markAllRead } from '../data/notifications.server';
import isAuthenticated from '../utils/isAuthenticated.server';
import { metaT, timeAgo, useLanguage, useT } from '../i18n';
import { noticeText } from '../utils/noticeText';

// What happened to what a member follows (#343). Seen once shown.
export const loader = async ({ request }) => {
  const currentUser = await isAuthenticated(request, true);
  const notifications = await listNotifications(currentUser.id);
  await markAllRead(currentUser.id);
  return { notifications };
};

export const meta = ({ matches }) => [{ title: metaT(matches)('nav.notifications') }];

const Notifications = () => {
  const { notifications } = useLoaderData();
  const t = useT();
  const language = useLanguage();
  return (
    <Page>
      <PageHeader
        title={t('nav.notifications')}
        description={t('notifications.description')}
      />
      {notifications.length === 0 ? (
        <Text color="muted">
          {t('notifications.empty')}
        </Text>
      ) : (
        <Stack gap={0} as="ul" listStyleType="none" m={0} p={0}>
          {notifications.map((notification) => (
            <Box
              as="li"
              key={notification.id}
              py={3}
              borderBottomWidth="1px"
              data-testid="notification"
              data-unread={notification.read ? undefined : ''}
              fontWeight={notification.read ? 'normal' : 'semibold'}
            >
              <ChakraLink asChild>
                <Link to={notification.path}>{noticeText(language, notification)}</Link>
              </ChakraLink>
              <Text fontSize="sm" color="muted" fontWeight="normal">
                {timeAgo(language, notification.created_at)}
              </Text>
            </Box>
          ))}
        </Stack>
      )}
    </Page>
  );
};

export default Notifications;
