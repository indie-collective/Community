import { Button, HStack, IconButton, Menu, Portal } from '@chakra-ui/react';
import { LuBadgeCheck, LuCalendarPlus, LuCopy, LuEllipsis, LuPencil, LuTrash2 } from 'react-icons/lu';
import Link from './Link';
import { useT } from '../i18n';

/**
 * A record page's actions for members (design pass): Edit, in plain sight,
 * and in a "More actions" menu, claiming an organisation (#426), creating an
 * event's next edition (#394), Report a duplicate (#346) and Delete, for
 * admins only (#309). The same on game, organisation and event pages.
 *
 * v3 idioms: asChild on the trigger (without it the IconButton was a
 * <button> nested in the trigger's <button>), items rendered as router
 * links through asChild, and icons as children.
 */
const ActionMenu = ({ editLink, onDelete, onReportDuplicate, onClaim, claimLabel, nextEditionLink, ...props }) => {
  const t = useT();
  return (
  <HStack gap={1} {...props}>
    {editLink && (
      <Button asChild size="sm" variant="outline">
        <Link to={editLink}>
          <LuPencil />
          {t('actions.edit')}
        </Link>
      </Button>
    )}
    {(onDelete || onReportDuplicate || onClaim || nextEditionLink) && (
      <Menu.Root positioning={{ placement: 'bottom-end' }}>
        <Menu.Trigger asChild>
          <IconButton
            aria-label={t('actions.more')}
            size="sm"
            variant="ghost"
          >
            <LuEllipsis />
          </IconButton>
        </Menu.Trigger>
        <Portal>
          <Menu.Positioner>
            <Menu.Content>
              {onClaim && (
                <Menu.Item value="claim" onSelect={onClaim}>
                  <LuBadgeCheck />
                  {claimLabel}
                </Menu.Item>
              )}
              {nextEditionLink && (
                <Menu.Item value="next-edition" asChild>
                  <Link to={nextEditionLink}>
                    <LuCalendarPlus />
                    {t('actions.nextEdition')}
                  </Link>
                </Menu.Item>
              )}
              {onReportDuplicate && (
                <Menu.Item value="duplicate" onSelect={onReportDuplicate}>
                  <LuCopy />
                  {t('actions.duplicate')}
                </Menu.Item>
              )}
              {onReportDuplicate && onDelete && <Menu.Separator />}
              {onDelete && (
                <Menu.Item value="delete" color="fg.error" onSelect={onDelete}>
                  <LuTrash2 />
                  {t('actions.delete')}
                </Menu.Item>
              )}
            </Menu.Content>
          </Menu.Positioner>
        </Portal>
      </Menu.Root>
    )}
  </HStack>
  );
};

export default ActionMenu;
