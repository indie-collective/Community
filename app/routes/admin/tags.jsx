import { redirect, useLoaderData, Form } from 'react-router';
import { Box, Table, Input, Button, NativeSelect } from '@chakra-ui/react';

import isAuthenticated from '../../utils/isAuthenticated.server'
import { addTag, deleteTag, listTags, mergeTags } from '../../data/tags.server';
import { PageHeader } from '../../components/Page';
import { metaT, useT } from '../../i18n';

export const loader = async ({ request }) => {
  const currentUser = await isAuthenticated(request, true);

  if (!currentUser.isAdmin) {
    throw new Response('Not Found', { status: 404 });
  }

  const tags = await listTags();

  return { tags };
};

export const action = async ({ request }) => {
  const currentUser = await isAuthenticated(request, true);

  if (!currentUser.isAdmin) {
    throw new Response('Forbidden', { status: 403 });
  }

  const data = await request.formData();
  const intent = data.get('intent');

  if (intent === 'add') {
    const name = data.get('name');
    if (name) {
      await addTag(name);
    }
  } else if (intent === 'delete') {
    const id = data.get('tagId');
    if (id) {
      await deleteTag(id);
    }
  } else if (intent === 'merge') {
    const fromId = data.get('fromId');
    const toId = data.get('toId');
    if (fromId && toId && fromId !== toId) {
      await mergeTags(fromId, toId);
    }
  }

  return redirect('/admin/tags');
};

export const meta = ({ matches }) => [{
  title: `${metaT(matches)('admin.tags')} - ${metaT(matches)('admin.title')}`
}];

const TagsAdmin = () => {
  const { tags } = useLoaderData();
  const t = useT();

  return (
    <Box px={{ base: 4, md: 5 }} pt={{ base: 5, md: 7 }} pb={12}>
      <PageHeader eyebrow={t('admin.menu')} title={t('admin.tags')} />
      <Box method="post" mb={5} display="flex" gap={2} asChild><Form>
          <Input name="name" placeholder={t('tags.newName')} />
          <input type="hidden" name="intent" value="add" />
          <Button type="submit">
            {t('tags.add')}
          </Button>
        </Form></Box>
      <Box method="post" mb={10} display="flex" gap={2} asChild><Form>
          <NativeSelect.Root>
            <NativeSelect.Field name="fromId" placeholder={t('tags.mergeFrom')} flex="1">
              {tags.map((tag) => (
                <option key={tag.id} value={tag.id}>
                  {tag.name}
                </option>
              ))}
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
          <NativeSelect.Root>
            <NativeSelect.Field name="toId" placeholder={t('tags.mergeInto')} flex="1">
              {tags.map((tag) => (
                <option key={tag.id} value={tag.id}>
                  {tag.name}
                </option>
              ))}
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
          <input type="hidden" name="intent" value="merge" />
          <Button type="submit">
            {t('tags.merge')}
          </Button>
        </Form></Box>
      <Table.ScrollArea>
        <Table.Root variant="simple">
          <Table.Caption>{t('tags.existing', { count: tags.length })}</Table.Caption>
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{t('form.name')}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign='end'>{t('tags.usedBy')}</Table.ColumnHeader>
              <Table.ColumnHeader></Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {tags.map((tag) => (
              <Table.Row key={tag.id}>
                <Table.Cell>{tag.name}</Table.Cell>
                <Table.Cell textAlign='end'>{tag._count.game_tag}</Table.Cell>
                <Table.Cell>
                  <Form method="post">
                    <input type="hidden" name="tagId" value={tag.id} />
                    <input type="hidden" name="intent" value="delete" />
                    <Button size="sm" variant="outline" type="submit">
                      {t('actions.delete')}
                    </Button>
                  </Form>
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      </Table.ScrollArea>
    </Box>
  );
};

export default TagsAdmin;
