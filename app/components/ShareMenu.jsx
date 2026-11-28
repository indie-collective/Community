import {
  Button,
  Dialog,
  Field,
  Input,
  Menu,
  Portal,
  Stack,
} from '@chakra-ui/react';
import { useEffect, useState } from 'react';
import {
  FaBluesky,
  FaFacebook,
  FaLinkedin,
  FaMastodon,
  FaXTwitter,
} from 'react-icons/fa6';
import { LuLink, LuShare2 } from 'react-icons/lu';
import { useRouteLoaderData } from 'react-router';

import { toaster } from './ui/toaster';
import { serverHost, shareLinks } from '../utils/share';
import { useT } from '../i18n';
import DialogClose from './DialogClose';

const MASTODON_INSTANCE = 'mastodon-instance';

const icons = {
  bluesky: FaBluesky,
  mastodon: FaMastodon,
  linkedin: FaLinkedin,
  facebook: FaFacebook,
  x: FaXTwitter,
};

// The Mastodon server people share to, remembered on their device (#408).
function savedServer() {
  try {
    return localStorage.getItem(MASTODON_INSTANCE);
  } catch {
    return null; // Storage blocked: asked every time.
  }
}

function saveServer(server) {
  try {
    localStorage.setItem(MASTODON_INSTANCE, server);
  } catch {
    // Not remembered, that's all.
  }
}

/**
 * Share a game, event or organisation page (#327): the system share sheet
 * where there is one, Bluesky, Mastodon, LinkedIn, Facebook and X as plain
 * links (no third-party scripts), and Copy link.
 */
const ShareMenu = ({ title, path }) => {
  const root = useRouteLoaderData('root');
  const t = useT();
  const [canShare, setCanShare] = useState(false);
  // Only known in the browser, after hydration.
  useEffect(() => setCanShare(typeof navigator.share === 'function'), []);
  // The saved Mastodon server, also only known in the browser.
  const [server, setServer] = useState(null);
  useEffect(() => setServer(savedServer()), []);
  // The dialog asking for it: the first time, or to change it.
  const [asking, setAsking] = useState(false);

  const url = new URL(path, root?.origin ?? 'https://community.indieco.xyz')
    .href;
  const text = `${title} on Indie Collective`;
  const links = shareLinks({ url, text });

  const open = (href) => window.open(href, '_blank', 'noopener,noreferrer');

  const onSelect = async ({ value }) => {
    if (value === 'native') {
      try {
        await navigator.share({ title, text, url });
      } catch {
        // Closed without sharing.
      }
    } else if (value === 'copy') {
      try {
        await navigator.clipboard.writeText(url);
        toaster.create({ title: t('share.copied'), type: 'success' });
      } catch {
        toaster.create({
          title: t('share.copyFailed'),
          description: url,
          type: 'error',
        });
      }
    } else if (value === 'mastodon' && server) {
      open(links.mastodon(server));
    } else if (value === 'mastodon' || value === 'mastodon-server') {
      setAsking(true);
    } else {
      open(links[value]);
    }
  };

  const shareToServer = (event) => {
    event.preventDefault();
    const host = serverHost(
      new FormData(event.currentTarget).get('server') ?? ''
    );
    if (!host) return;
    saveServer(host);
    setServer(host);
    setAsking(false);
    open(links.mastodon(host));
  };

  return (
    <>
      <Menu.Root positioning={{ placement: 'bottom-end' }} onSelect={onSelect}>
        <Menu.Trigger asChild>
          <Button size="sm" variant="outline">
            <LuShare2 />
            {t('share.share')}
          </Button>
        </Menu.Trigger>
        <Portal>
          <Menu.Positioner>
            <Menu.Content>
              {canShare && (
                <>
                  <Menu.Item value="native">
                    <LuShare2 />
                    {t('share.via')}
                  </Menu.Item>
                  <Menu.Separator />
                </>
              )}
              {[
                ['bluesky', 'Bluesky'],
                ['mastodon', 'Mastodon'],
                ['linkedin', 'LinkedIn'],
                ['facebook', 'Facebook'],
                ['x', 'X'],
              ].map(([value, label]) => {
                const Icon = icons[value];
                return (
                  <Menu.Item key={value} value={value}>
                    <Icon />
                    {label}
                  </Menu.Item>
                );
              })}
              {server && (
                <Menu.Item value="mastodon-server" color="muted" fontSize="xs">
                  {t('share.mastodonChange', { server })}
                </Menu.Item>
              )}
              <Menu.Separator />
              <Menu.Item value="copy">
                <LuLink />
                {t('share.copy')}
              </Menu.Item>
            </Menu.Content>
          </Menu.Positioner>
        </Portal>
      </Menu.Root>
      <Dialog.Root
        open={asking}
        onOpenChange={(e) => setAsking(e.open)}
        size="xs"
        placement="center"
      >
        <Portal>
          <Dialog.Backdrop />
          <Dialog.Positioner>
            <Dialog.Content>
              <form onSubmit={shareToServer}>
                <Dialog.Header>
                  <Dialog.Title>{t('share.mastodonTitle')}</Dialog.Title>
                </Dialog.Header>
                <DialogClose />
                <Dialog.Body>
                  <Field.Root required>
                    <Field.Label>{t('share.mastodonServer')}</Field.Label>
                    <Input
                      name="server"
                      defaultValue={server ?? ''}
                      placeholder="mastodon.social"
                      autoComplete="url"
                      autoCapitalize="none"
                      spellCheck={false}
                      autoFocus
                    />
                    <Field.HelperText>
                      {t('share.mastodonHint')}
                    </Field.HelperText>
                  </Field.Root>
                </Dialog.Body>
                <Dialog.Footer>
                  <Stack direction="row" justify="flex-end" w="100%">
                    <Button type="submit">
                      <FaMastodon />
                      {t('share.share')}
                    </Button>
                  </Stack>
                </Dialog.Footer>
              </form>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
    </>
  );
};

export default ShareMenu;
