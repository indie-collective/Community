import { useLoaderData } from 'react-router';

import { loadOrgList } from '../utils/orgList.server';
import OrgListPage from '../components/OrgListPage';
import { pageMeta } from '../utils/meta';
import { metaT } from '../i18n';

export const loader = ({ request }) => loadOrgList(request, 'association');

export const meta = ({ matches, location }) => {
  const t = metaT(matches);
  return pageMeta(matches, {
    title: t('nav.associations'),
    description: t('associations.metaDescription'),
    path: location.pathname,
  });
};

const Associations = () => (
  <OrgListPage type="association" data={useLoaderData()} />
);

export default Associations;
