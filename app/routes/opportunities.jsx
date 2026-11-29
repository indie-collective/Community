import { Checkbox, NativeSelect, Text } from '@chakra-ui/react';
import { Form, useLoaderData, useSubmit } from 'react-router';

import CountryCombobox from '../components/CountryCombobox';
import OpportunityList from '../components/OpportunityList';
import { FilterBar, Page, PageHeader } from '../components/Page';
import { listOpportunities, listOpportunityCountries } from '../data/opportunities.server';
import { requireFeature } from '../data/featureFlags.server';
import isAuthenticated from '../utils/isAuthenticated.server';
import { pageMeta } from '../utils/meta';
import { OPPORTUNITY_KINDS } from '../utils/opportunities';
import { metaT, useT } from '../i18n';

// Every current opportunity (#345), filtered by kind, country and remote.
export const loader = async ({ request }) => {
  const params = new URL(request.url).searchParams;
  const kind = OPPORTUNITY_KINDS.some(([value]) => value === params.get('kind')) ? params.get('kind') : null;
  const country = params.get('country')?.toUpperCase() || null;
  const remote = params.get('remote') === 'on';
  const currentUser = await isAuthenticated(request);
  // Behind their feature flag (/admin/flags).
  await requireFeature('opportunities', currentUser);
  const [opportunities, countries] = await Promise.all([
    listOpportunities({ kind, country, remote }),
    listOpportunityCountries(),
  ]);
  return { currentUser, opportunities, facets: { countries }, selected: { kind, country, remote } };
};

export const meta = ({ matches, location }) => {
  const t = metaT(matches);
  return pageMeta(matches, {
    title: t('nav.opportunities'),
    description: t('opportunities.metaDescription'),
    path: location.pathname,
  });
};

const Opportunities = () => {
  const { opportunities, currentUser, facets, selected } = useLoaderData();
  const submit = useSubmit();
  const t = useT();
  const change = (event) => submit(event.currentTarget.form);
  return (
    <Page>
      <PageHeader
        title={t('nav.opportunities')}
        description={t('opportunities.description')}
      />
      <Form method="get">
        <FilterBar>
          <CountryCombobox countries={facets.countries} defaultValue={selected.country} onChange={(form) => submit(form)} />
          <NativeSelect.Root size="sm" width="auto">
            <NativeSelect.Field name="kind" aria-label={t('opportunities.kind')} defaultValue={selected.kind ?? ''} onChange={change} borderRadius="control" width="auto">
              <option value="">{t('opportunities.everyKind')}</option>
              {OPPORTUNITY_KINDS.map(([value]) => (
                <option key={value} value={value}>
                  {t(`opportunityKind.${value}`)}
                </option>
              ))}
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
          <Checkbox.Root name="remote" value="on" defaultChecked={selected.remote}>
            <Checkbox.HiddenInput onChange={change} />
            <Checkbox.Control>
              <Checkbox.Indicator />
            </Checkbox.Control>
            <Checkbox.Label>{t('opportunity.remote')}</Checkbox.Label>
          </Checkbox.Root>
        </FilterBar>
      </Form>
      {opportunities.length > 0 ? (
        <OpportunityList opportunities={opportunities} currentUser={currentUser} />
      ) : (
        <Text color="muted" py={10} textAlign="center">
          {t('opportunities.none')}
        </Text>
      )}
    </Page>
  );
};

export default Opportunities;
