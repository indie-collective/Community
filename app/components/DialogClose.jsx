import { CloseButton, Dialog } from '@chakra-ui/react';

import { useT } from '../i18n';

/**
 * A dialog's ✕, in its top corner. `Dialog.CloseTrigger` renders nothing on its own,
 * so dialogs could only be closed with Escape or a click outside.
 */
const DialogClose = () => {
  const t = useT();
  return (
    <Dialog.CloseTrigger asChild>
      <CloseButton size="sm" aria-label={t('actions.close')} />
    </Dialog.CloseTrigger>
  );
};

export default DialogClose;
