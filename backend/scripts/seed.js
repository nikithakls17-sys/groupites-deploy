require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const User = require('../models/User');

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
].map((p) => ({ ...p, bio: '' }));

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