import { Box, Button, Code, HStack, NativeSelect, Text } from '@chakra-ui/react';
import { useState } from 'react';
import { LuCopy } from 'react-icons/lu';
import { useRouteLoaderData } from 'react-router';

import { toaster } from './ui/toaster';
import { useT } from '../i18n';

/**
 * "On your site" (#349): the code for an organisation's widget, its upcoming
 * events or its games, to paste in its own site.
 */
const EmbedCode = ({ org, hasGames, hasEvents }) => {
  const origin = useRouteLoaderData('root')?.origin ?? 'https://community.indieco.xyz';
  const t = useT();
  const [widget, setWidget] = useState(hasEvents ? 'events' : 'games');
  const code = `<iframe src="${origin}/embed/org/${org.slug || org.id}/${widget}" width="100%" height="400" style="border:0" title="${t(
    `embed.title.${widget}`,
    { name: org.name.replace(/"/g, '&quot;') }
  )}"></iframe>`;
  return (
    <Box as="section" mb={{ base: 8, md: 10 }} aria-labelledby="embed" maxW="2xl">
      <Text as="h2" id="embed" fontWeight="semibold" mb={1}>
        {t('embed.heading')}
      </Text>
      <Text fontSize="sm" color="muted" mb={2}>
        {t(`embed.hint.${widget}`, { name: org.name })}
      </Text>
      <HStack mb={2}>
        {hasEvents && hasGames && (
          <NativeSelect.Root size="sm" width="auto">
            <NativeSelect.Field aria-label={t('embed.widget')} value={widget} onChange={(event) => setWidget(event.target.value)}>
              <option value="events">{t('atlas.upcomingEvents')}</option>
              <option value="games">{t('nav.games')}</option>
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
        )}
        <Button
          size="sm"
          variant="outline"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              toaster.create({ title: t('embed.copied'), type: 'success' });
            } catch {
              toaster.create({ title: t('embed.copyFailed'), type: 'error' });
            }
          }}
        >
          <LuCopy />
          {t('embed.copy')}
        </Button>
      </HStack>
      <Code display="block" whiteSpace="pre-wrap" overflowWrap="anywhere" p={3} fontSize="xs" data-testid="embed-code">
        {code}
      </Code>
    </Box>
  );
};

export default EmbedCode;
