import { useLoaderData } from 'react-router';

import { loadPublisherList } from '../utils/orgList.server';
import OrgListPage from '../components/OrgListPage';
import { pageMeta } from '../utils/meta';
import { metaT } from '../i18n';

export const loader = ({ request }) => loadPublisherList(request);

export const meta = ({ matches, location }) => {
  const t = metaT(matches);
  return pageMeta(matches, {
    title: t('nav.publishers'),
    description: t('publishers.metaDescription'),
    path: location.pathname,
  });
};

// #331: studios and associations that published games, from their games' roles.
const Publishers = () => <OrgListPage type="publisher" data={useLoaderData()} />;

export default Publishers;
