import { Button } from '@chakra-ui/react';
import { LuPlus } from 'react-icons/lu';
import { useLoaderData } from 'react-router';
import Link from '../components/Link';

import { listEvents, listEventsBetween } from '../data/events.server';
import isAuthenticated from '../utils/isAuthenticated.server';
import EventGrid from '../components/EventGrid';
import EventDiary from '../components/EventDiary';
import { SubscribeMenu } from '../components/CalendarMenus';
import Filters, { NEAR_RADII } from '../components/Filters';
import { placeAt } from '../utils/mapFocus';
import { monthGridInstants, monthOf, parseMonth } from '../utils/eventCalendar';
import Empty, { EmptyAction } from '../components/Empty';
import { pageMeta } from '../utils/meta';
import { Page, PageHeader, Section } from '../components/Page';
import { countryName, metaT, useLanguage, useT } from '../i18n';

export const loader = async ({ request }) => {
  const { searchParams } = new URL(request.url);
  const country = searchParams.get('country');
  const period = searchParams.get('period') || 'upcoming';
  // #347: in person or online, and near a place (the visitor's, from the browser).
  const where = ['in_person', 'online'].includes(searchParams.get('where'))
    ? searchParams.get('where')
    : null;
  const near = placeAt(searchParams.get('near'));
  const km = NEAR_RADII.includes(Number(searchParams.get('km')))
    ? Number(searchParams.get('km'))
    : 50;

  // The calendar's month, unless the list is a whole year's.
  const today = new Date().toISOString().slice(0, 10);
  const month = parseMonth(searchParams.get('month'));
  const shownMonth = period === 'upcoming' ? (month ?? monthOf(today)) : null;

  const currentUser = await isAuthenticated(request);

  const [{ events, pastEvents, countries, years }, monthEvents] =
    await Promise.all([
      listEvents({ country, period, where, near, km }),
      shownMonth
        ? listEventsBetween({
            ...monthGridInstants(shownMonth),
            country,
            where,
            near,
            km,
          })
        : [],
    ]);

  const data = {
    today,
    shownMonth,
    monthEvents,
    events,
    pastEvents, // Only populated if period is upcoming
    facets: {
      countries,
      years,
    },
    selected: {
      country,
      period,
      month,
      where,
      near: near && searchParams.get('near'),
      km,
    },
    currentUser,
  };
  return data;
};

export const meta = ({ matches, location }) => {
  const t = metaT(matches);
  return pageMeta(matches, {
    title: t('nav.events'),
    description: t('events.metaDescription'),
    path: location.pathname,
  });
};

// One grid for every list of events (#311: upcoming ones were in a carousel
// that rendered nothing).
// A list with nothing in it: the picture, and for members the way to add one.
const NoEvents = ({ children, member }) => {
  const t = useT();
  return (
    <Empty
      picture
      action={member && <EmptyAction to="/events/create">{t('lists.events.add')}</EmptyAction>}
    >
      {children}
    </Empty>
  );
};

const Events = () => {
  const {
    today,
    shownMonth,
    monthEvents,
    events,
    pastEvents,
    currentUser,
    facets,
    selected,
  } = useLoaderData();
  const t = useT();
  const language = useLanguage();
  const isPeriodUpcoming = selected.period === 'upcoming';
  const where = [
    selected.where === 'online'
      ? t('events.whereOnline')
      : selected.where === 'in_person'
        ? t('events.whereInPerson')
        : '',
    selected.country
      ? t('events.whereCountry', { country: countryName(language, selected.country) ?? selected.country })
      : '',
    selected.near ? t('events.whereNear', { km: selected.km }) : '',
  ].join('');

  return (
    <Page>
      <PageHeader
        title={t('lists.events.title')}
        description={t('lists.events.description')}
        actions={
          <>
            <SubscribeMenu
              calendarPath={
                selected.country
                  ? `/country/${selected.country.toLowerCase()}/calendar.ics`
                  : '/calendar.ics'
              }
              feedPath={`/events/feed.xml${selected.country ? `?country=${selected.country}` : ''}`}
            />
            {currentUser && (
              <Button asChild size="sm">
                <Link to="/events/create">
                  <LuPlus />
                  {t('lists.events.add')}
                </Link>
              </Button>
            )}
          </>
        }
      />
      <Filters facets={facets} selected={selected} type="event" />
      {isPeriodUpcoming ? (
        <>
          <EventDiary
            key={`${selected.country}-${selected.where}-${selected.near}`}
            month={shownMonth}
            initialToday={today}
            monthEvents={monthEvents}
            upcoming={events}
            currentUserId={currentUser?.id}
            empty={<NoEvents member={currentUser}>{t('events.noUpcoming', { where })}</NoEvents>}
          />
          {pastEvents.length > 0 && (
            <Section title={t('lists.events.recently')}>
              <EventGrid events={pastEvents} />
            </Section>
          )}
        </>
      ) : events.length > 0 ? (
        <EventGrid events={events} />
      ) : (
        <NoEvents member={currentUser}>
          {t('events.noneIn', { where, year: selected.period })}
        </NoEvents>
      )}
    </Page>
  );
};

export default Events;
