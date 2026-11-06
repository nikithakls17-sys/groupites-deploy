const express = require('express');

// Country / state / city lists for the Profile location picker.
// The full dataset is several megabytes, so it stays on the server and the browser
// only downloads the one list it is showing. Loaded on first use to keep startup light.
const router = express.Router();
let data = null;
const csc = () => (data ||= require('country-state-city'));

const coords = (p) =>
  p.latitude ? { lat: Number(p.latitude), lng: Number(p.longitude) } : { lat: null, lng: null };

// Lists never change, so let the browser keep them for a day
const sendList = (res, list) => {
  res.set('Cache-Control', 'public, max-age=86400');
  res.json(list);
};

// GET /api/places/countries -> [{ name, code }]
router.get('/countries', (req, res) => {
  sendList(res, csc().Country.getAllCountries().map((c) => ({ name: c.name, code: c.isoCode })));
});

// GET /api/places/countries/US/states -> [{ name, code, lat, lng }]
router.get('/countries/:country/states', (req, res) => {
  const states = csc().State.getStatesOfCountry(req.params.country);
  sendList(res, states.map((s) => ({ name: s.name, code: s.isoCode, ...coords(s) })));
});

// GET /api/places/countries/US/states/MO/cities -> [{ name, lat, lng }]
router.get('/countries/:country/states/:state/cities', (req, res) => {
  const cities = csc().City.getCitiesOfState(req.params.country, req.params.state);
  sendList(res, cities.map((c) => ({ name: c.name, ...coords(c) })));
});

module.exports = router;
