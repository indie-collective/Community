import { Box, Grid, Button } from '@chakra-ui/react';
import { Suspense } from 'react';
import { LuPlus } from 'react-icons/lu';
import { useLoaderData } from 'react-router';
import Link from '../components/Link';

import { listRecentOrganizations } from '../data/organizations.server';
import isAuthenticated from '../utils/isAuthenticated.server';
import OrgCard, { OrgCardSkeleton } from '../components/OrgCard';
import { pageMeta } from '../utils/meta';
import { Page, PageHeader } from '../components/Page';
import Reveal from '../components/Reveal';
import { metaT, useT } from '../i18n';

const PAGE_SIZE = 50;

export const loader = async ({ request }) => {
  const currentUser = await isAuthenticated(request);

  const orgs = await listRecentOrganizations({ limit: PAGE_SIZE });

  const data = {
    orgs,
    currentUser,
  };

  // return deferred(data);
  return data;
};

export const meta = ({ matches, location }) => {
  const t = metaT(matches);
  return pageMeta(matches, {
    title: t('orgs.metaTitle'),
    description: t('orgs.metaDescription'),
    path: location.pathname,
  });
};

const OrgsList = () => {
  // const orgs = useAsyncValue();
  const { orgs = [] } = useLoaderData();

  return orgs.map((org, index) => (
    <Box key={org.id} minW={0}>
      <Reveal index={index}>
        <OrgCard {...org} />
      </Reveal>
    </Box>
  ));
};

const Orgs = () => {
  const { currentUser } = useLoaderData();
  const t = useT();

  return (
    <Page>
      <PageHeader
        title={t('sort.newest')}
        description={t('orgs.description')}
        actions={
          currentUser && (
            <Button asChild size="sm">
              <Link to="/orgs/create">
                <LuPlus />
                {t('home.addOrg')}
              </Link>
            </Button>
          )
        }
      />
      <Grid
        gap={2}
        templateColumns="repeat(auto-fill, minmax(220px, 1fr))"
      >
        <Suspense
          fallbackElement={[...new Array(PAGE_SIZE)].map((_, i) => (
            <Box key={i} minW={0}>
              <OrgCardSkeleton />
            </Box>
          ))}
        >
          {/* <Await resolve={orgs}> */}
          <OrgsList />
          {/* </Await> */}
        </Suspense>
      </Grid>
    </Page>
  );
};

export default Orgs;
