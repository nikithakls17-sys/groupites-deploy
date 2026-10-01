require('dotenv').config();
const express = require('express');
const cors = require('cors');
const auth = require('./middleware/auth');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/protected-test', auth, (req, res) => {
  res.json({ message: 'You are authenticated', userId: req.user.id });
});

app.listen(process.env.PORT, () =>
  console.log(`API running on port ${process.env.PORT}`)
);