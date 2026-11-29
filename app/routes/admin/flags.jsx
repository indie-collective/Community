import { Box, Button, HStack, NativeSelect, Table, Text } from '@chakra-ui/react';
import { useFetcher, useLoaderData } from 'react-router';

import Label from '../../components/Label';
import { PageHeader } from '../../components/Page';
import { flagStates, setFlagState } from '../../data/featureFlags.server';
import { FEATURE_FLAGS, FLAG_STATES } from '../../utils/featureFlags';
import isAuthenticated from '../../utils/isAuthenticated.server';
import { metaT, useT } from '../../i18n';

// Feature flags: parts of the site hidden until they're ready, shown to
// admins only to try them out, or to everyone.

const requireAdmin = async (request) => {
  const currentUser = await isAuthenticated(request, true);
  if (!currentUser.isAdmin) throw new Response('Not Found', { status: 404 });
};

export const loader = async ({ request }) => {
  await requireAdmin(request);
  const states = await flagStates();
  return { flags: FEATURE_FLAGS.map((flag) => ({ ...flag, state: states[flag.key] })) };
};

export const action = async ({ request }) => {
  await requireAdmin(request);
  const form = await request.formData();
  try {
    await setFlagState(form.get('key'), form.get('state'));
  } catch {
    throw new Response('Bad Request', { status: 400 });
  }
  return { saved: form.get('key') };
};

export const meta = ({ matches }) => [{ title: `${metaT(matches)('admin.flags')} - ${metaT(matches)('admin.title')}` }];


const FlagRow = ({ flag }) => {
  const fetcher = useFetcher();
  const t = useT();
  const label = t(`feature.${flag.key}`);
  // What it's being set to, while it saves.
  const state = fetcher.formData?.get('state') ?? flag.state;
  return (
    <Table.Row data-testid="flag">
      <Table.Cell>
        <Text fontWeight="semibold">{label}</Text>
        <Text color="muted" fontSize="sm">
          {t(`feature.${flag.key}.description`)}
        </Text>
      </Table.Cell>
      <Table.Cell>
        <Label tone={state === 'on' ? 'sun' : 'neutral'} data-testid="flag-state">{t(`flagState.${state}`)}</Label>
      </Table.Cell>
      <Table.Cell>
        <fetcher.Form method="post">
          <input type="hidden" name="key" value={flag.key} />
          <HStack gap={2}>
            <NativeSelect.Root size="sm" width="auto">
              <NativeSelect.Field name="state" aria-label={t('flags.whoSees', { feature: label })} defaultValue={flag.state}>
                {FLAG_STATES.map(([value]) => (
                  <option key={value} value={value}>
                    {t(`flagState.${value}`)}
                  </option>
                ))}
              </NativeSelect.Field>
              <NativeSelect.Indicator />
            </NativeSelect.Root>
            <Button type="submit" size="sm" loading={fetcher.state !== 'idle'}>
              {t('form.save')}
            </Button>
          </HStack>
        </fetcher.Form>
      </Table.Cell>
    </Table.Row>
  );
};

const Flags = () => {
  const { flags } = useLoaderData();
  const t = useT();
  return (
    <Box px={{ base: 4, md: 5 }} pt={{ base: 5, md: 7 }} pb={12}>
      <PageHeader
        eyebrow={t('admin.menu')}
        title={t('admin.flags')}
        description={t('flags.description')}
      />
      <Table.ScrollArea>
        <Table.Root size="sm">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{t('flags.feature')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('flags.shownTo')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('actions.change')}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {flags.map((flag) => (
              <FlagRow key={flag.key} flag={flag} />
            ))}
          </Table.Body>
        </Table.Root>
      </Table.ScrollArea>
    </Box>
  );
};

export default Flags;
