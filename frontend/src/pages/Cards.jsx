// Placeholder "match" cards. Swap MOCK_CARDS for real data from the
// backend once that endpoint exists.
const MOCK_CARDS = [
  { name: 'Jamie Rivera', skills: ['Frontend', 'Piano'], location: 'Kansas City, Missouri' },
  { name: 'Alex Chen', skills: ['Backend', 'Ceramics'], location: 'Toronto, Ontario' },
  { name: 'Sam Patel', skills: ['Sports', 'Frontend'], location: 'Mumbai, Maharashtra' },
];

export default function Cards() {
  return (
    <div className="min-h-screen bg-gray-50 px-4 py-12 sm:px-6 lg:px-8 dark:bg-gray-950">
      <div className="mx-auto max-w-4xl">
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Cards</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Browse members whose skills and interests match yours.
        </p>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {MOCK_CARDS.map((card) => (
            <div
              key={card.name}
              className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-200 dark:bg-gray-900 dark:ring-gray-800"
            >
              <h2 className="font-medium text-gray-900 dark:text-gray-100">{card.name}</h2>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{card.location}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {card.skills.map((skill) => (
                  <span
                    key={skill}
                    className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
