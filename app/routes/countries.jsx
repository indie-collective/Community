import { useLoaderData } from 'react-router';

import countryNames from '../assets/countries.json';
import continents from '../assets/continents.json';
import { countryTable } from '../utils/countryTable';
import CountriesTable from '../components/CountriesTable';
import { pageMeta } from '../utils/meta';
import { listCountryFacts } from '../data/countries.server';
import { Page, PageHeader } from '../components/Page';
import { metaT, useT } from '../i18n';

// Every country with something placed in it, as a periodic table (#258).
export const loader = async () => {
  const { locations, gameLinks, events } = await listCountryFacts();

  return {
    countries: countryTable({
      locations,
      gameLinks,
      events,
      names: countryNames,
      continents,
    }),
  };
};

export const meta = ({ matches, location }) => {
  const t = metaT(matches);
  return pageMeta(matches, {
    title: t('countries.metaTitle'),
    description: t('countries.metaDescription'),
    path: location.pathname,
  });
};

const CountriesPage = () => {
  const { countries } = useLoaderData();
  const t = useT();

  return (
    <Page>
      <PageHeader
        title={t('nav.countries')}
        description={t('countries.description')}
      />
      <CountriesTable countries={countries} />
    </Page>
  );
};

export default CountriesPage;
