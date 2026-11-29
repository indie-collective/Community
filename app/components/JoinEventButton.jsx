import { Button } from '@chakra-ui/react';
import { LuCheck } from 'react-icons/lu';
import { Form, useNavigation } from 'react-router';
import { useT } from '../i18n';

const JoinEventButton = ({
  currentPerson,
  eventId,
  isGoing,
  children,
  ...rest
}) => {
  const navigation = useNavigation();
  const t = useT();

  return (
    <Form method='post' action={`/event/${eventId}/${isGoing ? 'leave' : 'join'}`}>
      <Button
        variant="outline"
        aria-pressed={isGoing}
        size="sm"
        {...rest}
        type="submit"
        disabled={navigation.state === 'submitting'}>{isGoing ? <LuCheck /> : null}{navigation.state === 'submitting' ? t('actions.submitting') : children}</Button>
    </Form>
  );
};

export default JoinEventButton;
