require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const User = require('../models/User');

// City coordinates, for the "within N miles" filters
const COORDS = {
  Warrensburg: { lat: 38.7628, lng: -93.736 },
  'Knob Noster': { lat: 38.7667, lng: -93.5586 }, // ~10 mi from Warrensburg
  Sedalia: { lat: 38.7045, lng: -93.2283 }, // ~28 mi
  'Kansas City': { lat: 39.0997, lng: -94.5786 }, // ~50 mi
  Toronto: { lat: 43.6532, lng: -79.3832 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  'Los Angeles': { lat: 34.0522, lng: -118.2437 },
  London: { lat: 51.5072, lng: -0.1276 },
  'New York City': { lat: 40.7128, lng: -74.006 },
  Sydney: { lat: -33.8688, lng: 151.2093 },
  Rome: { lat: 41.9028, lng: 12.4964 },
};

const people = [
  { name: 'Jamie Rivera',  city: 'Warrensburg', state: 'Missouri',   country: 'United States', skills: ['Frontend', 'Piano'],               interests: ['Movies', 'Gaming'] },
  { name: 'Priya Nair',    city: 'Warrensburg', state: 'Missouri',   country: 'United States', skills: ['UI/UX Design', 'Photography'],     interests: ['Travel'] },
  { name: 'Morgan Lee',    city: 'Kansas City', state: 'Missouri',   country: 'United States', skills: ['Data Science', 'Machine Learning'], interests: ['Reading', 'Podcasts'] },
  { name: 'Alex Chen',     city: 'Toronto',     state: 'Ontario',    country: 'Canada',        skills: ['Backend', 'Ceramics'],             interests: ['Baking'] },
  { name: 'Sam Patel',     city: 'Mumbai',      state: 'Maharashtra', country: 'India',        skills: ['Sports', 'Frontend'],              interests: ['Dance'] },
  { name: 'Diego Alvarez', city: 'Los Angeles', state: 'California', country: 'United States', skills: ['Game Development', 'Guitar'],      interests: ['Anime', 'Gaming'] },
  { name: 'Emma Wilson',   city: 'London',      state: 'Greater London', country: 'United Kingdom', skills: ['Marketing', 'Public Speaking'], interests: ['Theater'] },
  { name: 'Noah Kim',      city: 'New York City', state: 'New York', country: 'United States', skills: ['Cybersecurity', 'DevOps'],         interests: ['Board Games'] },
  { name: 'Olivia Brown',  city: 'Sydney',      state: 'New South Wales', country: 'Australia', skills: ['Baking', 'Cooking'],              interests: ['Hiking'] },
  { name: 'Sofia Rossi',   city: 'Rome',        state: 'Lazio',      country: 'Italy',         skills: ['Painting', 'Sculpting'],           interests: ['Photography'] },
  { name: 'Riley Brooks',  city: 'Knob Noster', state: 'Missouri',   country: 'United States', skills: ['Woodworking', 'Drums'],            interests: ['Camping'] },
  { name: 'Casey Morgan',  city: 'Sedalia',     state: 'Missouri',   country: 'United States', skills: ['Cooking', 'Writing'],              interests: ['Gardening'] },
].map((p) => ({ ...p, bio: '', ...COORDS[p.city] }));

(async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    await User.deleteMany({ email: /@seed\.test$/ }); // safe to re-run

    const password = await bcrypt.hash('Password123', 10);
    const docs = people.map((p, i) => ({
      ...p,
      email: `user${i + 1}@seed.test`,
      password,
    }));

    await User.insertMany(docs);
    console.log(`Seeded ${docs.length} users`);
  } catch (err) {
    console.error(err);
  } finally {
    await mongoose.disconnect();
  }
})();