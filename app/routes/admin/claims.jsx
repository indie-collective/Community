import { Alert, Box, Button, Heading, HStack, Link as ChakraLink, Stack, Text } from '@chakra-ui/react';
import { Form, useActionData, useLoaderData, useNavigation } from 'react-router';

import Empty from '../../components/Empty';
import Label from '../../components/Label';
import Link from '../../components/Link';
import ModerationTabs from '../../components/ModerationTabs';
import { PageHeader } from '../../components/Page';
import { decideClaim, listClaims } from '../../data/claims.server';
import { countSuggestions } from '../../data/suggestions.server';
import { metaT, timeAgo, useLanguage, useT } from '../../i18n';
import isAuthenticated from '../../utils/isAuthenticated.server';

// Who says they represent an organisation (#426): the claims that need an
// admin, and every other one, to see or remove.

const requireAdmin = async (request) => {
  const currentUser = await isAuthenticated(request, true);
  if (!currentUser.isAdmin) throw new Response('Not Found', { status: 404 });
  return currentUser;
};

export const loader = async ({ request }) => {
  await requireAdmin(request);
  const [claims, suggestions] = await Promise.all([listClaims(), countSuggestions()]);
  return { ...claims, suggestions };
};

export const action = async ({ request }) => {
  const admin = await requireAdmin(request);
  const data = await request.formData();
  const decision = data.get('intent');
  if (!['approved', 'refused', 'removed'].includes(decision)) throw new Response('Bad Request', { status: 400 });
  return { result: await decideClaim(data.get('claim'), decision, { adminId: admin.id }) };
};

export const meta = ({ matches }) => [{ title: `${metaT(matches)('claims.title')} - ${metaT(matches)('admin.title')}` }];

const Decide = ({ claim, decisions }) => {
  const t = useT();
  const busy = useNavigation().state !== 'idle';
  return (
    <Form method="post" preventScrollReset>
      <input type="hidden" name="claim" value={claim.id} />
      <HStack gap={2} wrap="wrap">
        {decisions.map((decision) => (
          <Button
            key={decision}
            type="submit"
            name="intent"
            value={decision}
            size="sm"
            variant={decision === 'approved' ? undefined : 'outline'}
            disabled={busy}
            aria-label={t(`claims.${decision}Label`, { person: claim.username, org: claim.org.name })}
          >
            {t(`claims.do.${decision}`)}
          </Button>
        ))}
      </HStack>
    </Form>
  );
};

const Claim = ({ claim, children }) => {
  const t = useT();
  const language = useLanguage();
  const { org, username, status } = claim;
  return (
    <Box as="li" py={4} borderBottomWidth="1px" borderColor="rule" data-testid="claim">
      <HStack gap={2} wrap="wrap" mb={1}>
        <ChakraLink asChild fontWeight="medium">
          <Link to={org.path}>{org.name}</Link>
        </ChakraLink>
        <Text>
          {t('claims.by')}{' '}
          <ChakraLink asChild>
            <Link to={`/people/${username}`}>@{username}</Link>
          </ChakraLink>
        </Text>
        <Label tone={status === 'verified' ? 'sun' : 'neutral'}>{t(`claims.status.${status}`)}</Label>
        <Text color="muted" fontSize="sm">
          {timeAgo(language, claim.decided_at ?? claim.created_at)}
          {claim.decided_by && ` · ${t('claims.decidedBy', { person: claim.decided_by })}`}
        </Text>
      </HStack>
      <Stack gap={1} fontSize="sm" color="muted" mb={children ? 3 : 0}>
        {status === 'pending' && claim.reason && <Text color="fg">{t(`claims.reason.${claim.reason}`)}</Text>}
        {claim.proof && <Text>{t(`claims.proof.${claim.proof}`)}</Text>}
        {['pending', 'verified'].includes(status) && !claim.same_account && <Text color="fg.error">{t('claims.otherAccount')}</Text>}
        <HStack gap={4} wrap="wrap">
          {org.bsky_handle && (
            <ChakraLink href={`https://bsky.app/profile/${org.bsky_handle}`} target="_blank" rel="noopener noreferrer">
              @{org.bsky_handle}
            </ChakraLink>
          )}
          {org.site && (
            <ChakraLink href={org.site} target="_blank" rel="noopener noreferrer" overflowWrap="anywhere">
              {org.site}
            </ChakraLink>
          )}
        </HStack>
      </Stack>
      {children}
    </Box>
  );
};

const Claims = () => {
  const { waiting, others, suggestions } = useLoaderData();
  const result = useActionData()?.result;
  const t = useT();
  return (
    <Box px={{ base: 4, md: 5 }} pt={{ base: 5, md: 7 }} pb={12}>
      <PageHeader eyebrow={t('admin.menu')} title={t('claims.title')} description={t('claims.description')} />
      <ModerationTabs value="claims" waiting={suggestions} claims={waiting.length} />
      <Box role="status">
        {result && (
          <Alert.Root status={['gone', 'account'].includes(result) ? 'error' : 'success'} mb={4}>
            <Alert.Indicator />
            <Alert.Title>{t(`claims.result.${result}`)}</Alert.Title>
          </Alert.Root>
        )}
      </Box>

      <Heading as="h2" size="md" mb={2}>
        {t('claims.waiting')}
      </Heading>
      {waiting.length === 0 ? (
        <Empty>{t('claims.noneWaiting')}</Empty>
      ) : (
        <Box as="ul" listStyleType="none" m={0} p={0}>
          {waiting.map((claim) => (
            <Claim key={claim.id} claim={claim}>
              <Decide claim={claim} decisions={['approved', 'refused']} />
            </Claim>
          ))}
        </Box>
      )}

      {others.length > 0 && (
        <>
          <Heading as="h2" size="md" mt={8} mb={2}>
            {t('claims.others')}
          </Heading>
          <Box as="ul" listStyleType="none" m={0} p={0}>
            {others.map((claim) => (
              <Claim key={claim.id} claim={claim}>
                {claim.status === 'verified' && <Decide claim={claim} decisions={['removed']} />}
              </Claim>
            ))}
          </Box>
        </>
      )}
    </Box>
  );
};

export default Claims;
