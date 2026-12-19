// The likely previous edition of an event being added (#394), for its form.
import { suggestPreviousEdition } from '../data/editions.server';

export async function loader({ request }) {
  const params = new URL(request.url).searchParams;
  const name = params.get('name')?.trim() ?? '';
  if (name.length < 3) return { match: null };
  return {
    match: await suggestPreviousEdition({ name, startsAt: params.get('start'), city: params.get('city') }),
  };
}
