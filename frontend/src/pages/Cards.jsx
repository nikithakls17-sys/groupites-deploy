import { useMemo, useState } from 'react';
import { SKILL_CATEGORIES, getSkillCategory } from '../data/taxonomy';
import { locateMe } from '../utils/geolocation';

// Placeholder "match" people. Swap for a real /api/people (or similar)
// endpoint once the backend exists — each card is grouped under every
// skill-category branch it belongs to, e.g. someone with a "Frontend"
// skill shows up under the "Tech" section.
const MOCK_PEOPLE = [
  { name: 'Jamie Rivera', country: 'United States', state: 'Missouri', city: 'Warrensburg', skills: ['Frontend', 'Piano'], interests: ['Movies', 'Gaming'] },
  { name: 'Priya Nair', country: 'United States', state: 'Missouri', city: 'Warrensburg', skills: ['UI/UX Design', 'Photography'], interests: ['Travel'] },
  { name: 'Morgan Lee', country: 'United States', state: 'Missouri', city: 'Kansas City', skills: ['Data Science', 'Machine Learning'], interests: ['Reading', 'Podcasts'] },
  { name: 'Alex Chen', country: 'Canada', state: 'Ontario', city: 'Toronto', skills: ['Backend', 'Ceramics'], interests: ['Baking'] },
  { name: 'Sam Patel', country: 'India', state: 'Maharashtra', city: 'Mumbai', skills: ['Sports', 'Frontend'], interests: ['Dance'] },
  { name: 'Diego Alvarez', country: 'United States', state: 'California', city: 'Los Angeles', skills: ['Game Development', 'Guitar'], interests: ['Anime', 'Gaming'] },
  { name: 'Emma Wilson', country: 'United Kingdom', state: 'Greater London', city: 'London', skills: ['Marketing', 'Public Speaking'], interests: ['Theater'] },
  { name: 'Noah Kim', country: 'United States', state: 'New York', city: 'New York City', skills: ['Cybersecurity', 'DevOps'], interests: ['Board Games'] },
  { name: 'Olivia Brown', country: 'Australia', state: 'New South Wales', city: 'Sydney', skills: ['Baking', 'Cooking'], interests: ['Hiking'] },
  { name: "Liam O'Connor", country: 'Ireland', state: 'Leinster', city: 'Dublin', skills: ['Writing', 'Editing'], interests: ['History'] },
  { name: 'Sofia Rossi', country: 'Italy', state: 'Lazio', city: 'Rome', skills: ['Painting', 'Sculpting'], interests: ['Photography'] },
  { name: 'Ethan Müller', country: 'Germany', state: 'Berlin', city: 'Berlin', skills: ['Cloud Computing', 'Backend'], interests: ['Esports'] },
];

function matchScore(person, loc) {
  if (loc.city && person.city.toLowerCase() === loc.city.toLowerCase()) return 3;
  if (loc.state && person.state.toLowerCase() === loc.state.toLowerCase()) return 2;
  if (loc.country && person.country.toLowerCase() === loc.country.toLowerCase()) return 1;
  return 0;
}

function PersonCard({ person }) {
  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-200 dark:bg-gray-900 dark:ring-gray-800">
      <h3 className="font-medium text-gray-900 dark:text-gray-100">{person.name}</h3>
      <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
        {[person.city, person.state, person.country].filter(Boolean).join(', ')}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {person.skills.map((skill) => (
          <span
            key={skill}
            className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300"
          >
            {skill}
          </span>
        ))}
        {person.interests.map((interest) => (
          <span
            key={interest}
            className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600 dark:bg-gray-800 dark:text-gray-300"
          >
            {interest}
          </span>
        ))}
      </div>
    </div>
  );
}

export default function Cards() {
  const [locationFilter, setLocationFilter] = useState(null);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState('');

  const handleFindNearby = async () => {
    setLocating(true);
    setLocateError('');
    try {
      const detected = await locateMe();
      if (!detected.country) throw new Error('Could not determine your location.');
      setLocationFilter(detected);
    } catch (err) {
      setLocateError(
        err && err.code === 1
          ? 'Location permission was denied.'
          : 'Could not detect your location. Try again, or browse everyone below.'
      );
    } finally {
      setLocating(false);
    }
  };

  const filteredPeople = useMemo(() => {
    if (!locationFilter) return MOCK_PEOPLE;
    return MOCK_PEOPLE.map((p) => ({ p, score: matchScore(p, locationFilter) }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score)
      .map(({ p }) => p);
  }, [locationFilter]);

  const categories = Object.keys(SKILL_CATEGORIES).filter((category) =>
    filteredPeople.some((p) => p.skills.some((s) => getSkillCategory(s) === category))
  );

  return (
    <div className="min-h-screen bg-gray-50 px-4 py-12 sm:px-6 lg:px-8 dark:bg-gray-950">
      <div className="mx-auto max-w-5xl">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Cards</h1>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Browse members grouped by shared skills, or find people near you.
            </p>
          </div>
          <div className="flex flex-col items-start gap-1 sm:items-end">
            <button
              type="button"
              onClick={handleFindNearby}
              disabled={locating}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {locating ? 'Locating…' : locationFilter ? '📍 Update my location' : '📍 Find people near me'}
            </button>
            {locationFilter && (
              <button
                type="button"
                onClick={() => setLocationFilter(null)}
                className="text-xs text-gray-400 underline hover:text-gray-600 dark:hover:text-gray-200"
              >
                Clear location filter
              </button>
            )}
          </div>
        </div>

        {locateError && (
          <p className="mt-3 text-sm text-amber-600 dark:text-amber-400">{locateError}</p>
        )}
        {locationFilter && (
          <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">
            Showing people near{' '}
            {[locationFilter.city, locationFilter.state, locationFilter.country]
              .filter(Boolean)
              .join(', ')}
            .
          </p>
        )}

        {locationFilter && filteredPeople.length === 0 && (
          <p className="mt-8 text-sm text-gray-500 dark:text-gray-400">
            No members near you yet — clear the filter to browse everyone.
          </p>
        )}

        <div className="mt-8 space-y-10">
          {categories.map((category) => {
            const people = filteredPeople.filter((p) =>
              p.skills.some((s) => getSkillCategory(s) === category)
            );
            return (
              <section key={category}>
                <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
                  {category}
                </h2>
                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {people.map((person) => (
                    <PersonCard key={person.name} person={person} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
