require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const auth = require('./middleware/auth');

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' })); // posts can carry a few resized pictures

app.get('/', (req, res) => res.send('Groupites API is running'));

app.get('/api/protected-test', auth, (req, res) => {
  res.json({ message: 'You are authenticated', userId: req.user.id });
});

app.use('/api/users', require('./routes/users'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/posts', require('./routes/posts'));

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log('MongoDB connected');
    app.listen(process.env.PORT, () =>
      console.log(`API running on port ${process.env.PORT}`)
    );
  })
  .catch((err) => console.error('MongoDB connection failed:', err.message));