import { useLoaderData } from 'react-router';

import { loadOrgList } from '../utils/orgList.server';
import OrgListPage from '../components/OrgListPage';
import { pageMeta } from '../utils/meta';
import { metaT } from '../i18n';

export const loader = ({ request }) => loadOrgList(request, 'studio');

export const meta = ({ matches, location }) => {
  const t = metaT(matches);
  return pageMeta(matches, {
    title: t('nav.studios'),
    description: t('studios.metaDescription'),
    path: location.pathname,
  });
};

const Studios = () => <OrgListPage type="studio" data={useLoaderData()} />;

export default Studios;
