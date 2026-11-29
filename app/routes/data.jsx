import { Box, Button, Code, Heading, Link as ChakraLink, List, Stack, Table, Text } from '@chakra-ui/react';
import { Form, useLoaderData, useNavigation } from 'react-router';

import { Page, PageHeader, Section } from '../components/Page';
import { listExports, publishExport } from '../data/openData.server';
import isAuthenticated from '../utils/isAuthenticated.server';
import { pageMeta } from '../utils/meta';
import { FILES, LICENCE } from '../utils/openData';
import getOrigin from '../utils/origin.server';
import { metaT, useT } from '../i18n';

// Open data (#304): the weekly exports, their licence and their fields.
export const loader = async ({ request }) => {
  const [currentUser, exports] = await Promise.all([isAuthenticated(request), listExports()]);
  return { exports, isAdmin: Boolean(currentUser?.isAdmin) };
};

export const action = async ({ request }) => {
  const currentUser = await isAuthenticated(request, true);
  if (!currentUser.isAdmin) throw new Response('Not Found', { status: 404 });
  return publishExport({ origin: getOrigin(request) });
};

export const meta = ({ matches, location }) => {
  const t = metaT(matches);
  return pageMeta(matches, {
    title: t('data.title'),
    description: t('data.metaDescription'),
    path: location.pathname,
  });
};

// A file's messages: `data.<file without .csv or _>` and `….<column>`.
const fileKey = (file) => `data.${file.replace('.csv', '').replace(/_/g, '')}`;

const size = (bytes) => (bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`);

const OpenData = () => {
  const { exports, isAdmin } = useLoaderData();
  const navigation = useNavigation();
  const t = useT();
  // The JSON file's name goes in the sentence as code.
  const [zipBefore, zipAfter] = t('data.zip', { file: '\u0000' }).split('\u0000');
  const latest = exports.some((file) => file.name.endsWith('.zip'));
  return (
    <Page>
      <PageHeader
        title={t('data.title')}
        description={t('data.description')}
      />

      <Stack gap={3} mb={{ base: 8, md: 10 }} maxW="2xl">
        {latest ? (
          <Stack direction={{ base: 'column', sm: 'row' }} gap={3}>
            <Button asChild>
              <a href="/data/latest.zip">{t('data.downloadCsv')}</a>
            </Button>
            <Button asChild variant="outline">
              <a href="/data/latest.json">{t('data.downloadJson')}</a>
            </Button>
          </Stack>
        ) : (
          <Text color="muted">{t('data.firstExport')}</Text>
        )}
        <Text>
          {t('data.under')}{' '}
          <ChakraLink href={LICENCE.url} target="_blank" rel="noopener noreferrer">
            {LICENCE.name}
          </ChakraLink>
          {t('data.licence', { attribution: LICENCE.attribution })}
        </Text>
        <Text color="muted" fontSize="sm">
          {t('data.notIncluded')}
        </Text>
        {isAdmin && (
          <Form method="post">
            <Button type="submit" size="sm" variant="outline" loading={navigation.state !== 'idle'}>
              {t('data.exportNow')}
            </Button>
          </Form>
        )}
      </Stack>

      {exports.length > 0 && (
        <Section title={t('data.every')}>
          <List.Root ps={5}>
            {exports.map((file) => (
              <List.Item key={file.name}>
                <ChakraLink href={`/data/${file.name}`}>{file.name}</ChakraLink>{' '}
                <Text as="span" color="muted" fontSize="sm">
                  ({size(file.size)})
                </Text>
              </List.Item>
            ))}
          </List.Root>
        </Section>
      )}

      <Section title={t('data.whatsIn')}>
        <Text mb={4}>
          {zipBefore}
          <Code>community.json</Code>
          {zipAfter}
        </Text>
        <Stack gap={8}>
          {FILES.map(([file, , columns]) => (
            <Box key={file}>
              <Heading as="h3" size="md" mb={1}>
                <Code>{file}</Code>
              </Heading>
              <Text color="muted" mb={2}>
                {t(fileKey(file))}
              </Text>
              <Table.Root size="sm" variant="outline">
                <Table.Body>
                  {columns.map(([name]) => (
                    <Table.Row key={name}>
                      <Table.Cell width="12rem">
                        <Code>{name}</Code>
                      </Table.Cell>
                      <Table.Cell>{t(`${fileKey(file)}.${name}`)}</Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table.Root>
            </Box>
          ))}
        </Stack>
      </Section>
    </Page>
  );
};

export default OpenData;
