// Input checks for every create and update route (express-validator), plus stripping of MongoDB
// operators from request bodies (express-mongo-sanitize).
//
// The rules here check the SHAPE of the input: right type, not too long, a real id. The routes
// keep their own checks for the rest (does the post exist, is it mine, ...).
//
// Text is stored exactly as typed. A "<script>" in a post is just text: React shows it as text
// and never runs it, so nothing is HTML-escaped here (that would show "&lt;" to people).
const { body, param, validationResult } = require('express-validator');
const { sanitize } = require('express-mongo-sanitize');

// express-mongo-sanitize's own middleware rewrites req.query, which Express 5 doesn't allow.
// Express 5's default query parser never builds objects (?email[$gt]= stays a plain string),
// so only the body and route params need cleaning: keys starting with "$" or containing "."
// are removed, so {"email": {"$gt": ""}} can't become a database query.
function sanitizeInput(req, res, next) {
  if (req.body && typeof req.body === 'object') sanitize(req.body);
  if (req.params) sanitize(req.params);
  next();
}

// Runs the rules; on any problem answers 400 { message, errors: [{ field, message }] }
const validate = (rules) => [
  ...rules,
  (req, res, next) => {
    const result = validationResult(req);
    if (result.isEmpty()) return next();
    const errors = result.array({ onlyFirstError: true }).map((e) => ({ field: e.path, message: e.msg }));
    return res.status(400).json({ message: errors[0].message, errors });
  },
];

// --- Building blocks ---
const id = (name, what = 'id') => param(name).isMongoId().withMessage(`Invalid ${what}`);
const text = (field, label, max, { required = false } = {}) => {
  let chain = body(field);
  chain = required ? chain.exists({ values: 'null' }).withMessage(`${label} is required`) : chain.optional({ values: 'null' });
  chain = chain.isString().withMessage(`${label} must be text`).bail().isLength({ max }).withMessage(`${label} can be at most ${max} characters`);
  return required ? chain.bail().custom((v) => v.trim().length > 0).withMessage(`${label} is required`) : chain;
};
// Optional whole number (or empty) from min to max
const wholeNumber = (field, label, min, max) =>
  body(field)
    .optional({ values: 'falsy' })
    .custom((v) => (typeof v === 'number' || typeof v === 'string') && Number.isInteger(Number(v)) && Number(v) >= min && Number(v) <= max)
    .withMessage(`${label} must be a whole number from ${min} to ${max}`);
const coordinate = (field, limit) =>
  body(field)
    .optional({ values: 'falsy' })
    .custom((v) => (typeof v === 'number' || typeof v === 'string') && Number.isFinite(Number(v)) && Math.abs(Number(v)) <= limit)
    .withMessage('Invalid location');
const list = (field, label, max) =>
  body(field).optional({ values: 'null' }).isArray({ max }).withMessage(`${label} must be a list of at most ${max}`);
const listOfText = (field, label, maxItems, maxLength) => [
  list(field, label, maxItems),
  body(`${field}.*`).isString().withMessage(`${label} must be text`).isLength({ max: maxLength }),
];

// Same rule everywhere a password is chosen: 8+ characters with a lowercase letter, a capital
// letter and a number (the seeded demo password "Password123" passes).
const PASSWORD_RULE = 'Password must be at least 8 characters and include a lowercase letter, a capital letter and a number';
const strongPassword = (field) =>
  body(field)
    .isString()
    .withMessage(PASSWORD_RULE)
    .bail()
    .isLength({ min: 8, max: 128 })
    .withMessage(PASSWORD_RULE)
    .bail()
    .matches(/[a-z]/)
    .withMessage(PASSWORD_RULE)
    .matches(/[A-Z]/)
    .withMessage(PASSWORD_RULE)
    .matches(/\d/)
    .withMessage(PASSWORD_RULE);

const email = (field = 'email') =>
  body(field)
    .isString()
    .withMessage('Enter a valid email')
    .bail()
    .trim()
    .isEmail()
    .withMessage('Enter a valid email')
    .isLength({ max: 254 })
    .withMessage('Enter a valid email');

const postFields = [
  text('text', 'Post text', 2000),
  list('images', 'Pictures', 4),
  body('images.*').isString().withMessage("That isn't a picture"),
  body('mode').optional({ values: 'null' }).isString().withMessage('Choose Online or In Person'),
  wholeNumber('peopleNeededMin', 'People needed', 1, 1000),
  wholeNumber('peopleNeededMax', 'People needed', 1, 1000),
  body('eventDate').optional({ values: 'falsy' }).isISO8601().withMessage('Enter a valid date and time'),
  coordinate('here.lat', 90),
  coordinate('here.lng', 180),
];

// --- Rules per route ---
const rules = {
  signup: [email(), strongPassword('password'), text('name', 'Name', 60)],
  login: [
    email(),
    body('password').isString().withMessage('Enter your password').bail().notEmpty().withMessage('Enter your password').isLength({ max: 128 }),
  ],

  profile: [
    text('name', 'Name', 60, { required: true }),
    text('bio', 'Bio', 1000),
    text('city', 'City', 100),
    text('state', 'State', 100),
    text('country', 'Country', 100),
    text('university', 'University', 120),
    text('avatar', 'Profile picture', 400 * 1024),
    coordinate('lat', 90),
    coordinate('lng', 180),
  ],
  categories: listOfText('categories', 'Categories', 100, 60),
  theme: [text('theme', 'Theme', 40), text('mode', 'Mode', 10)],
  freeNow: [text('activity', 'Activity', 20, { required: true }), wholeNumber('hours', 'Hours', 1, 4), coordinate('lat', 90), coordinate('lng', 180)],
  describeFigure: [text('text', 'Description', 200, { required: true })],

  createPost: [
    text('category', 'Category', 60, { required: true }),
    ...postFields,
    body('campusEventId').optional({ values: 'falsy' }).isMongoId().withMessage('Unknown campus event'),
  ],
  editPost: [id('id', 'post id'), text('category', 'Category', 60), ...postFields],
  postId: [id('id', 'post id')],
  reaction: [id('id', 'post id'), text('kind', 'Reaction', 20, { required: true })],
  comment: [id('id', 'post id'), text('text', 'Comment', 1000, { required: true })],
  deleteComment: [id('id', 'post id'), id('commentId', 'comment id')],
  groupMessage: [id('id', 'post id'), text('text', 'Message', 2000, { required: true })],

  directMessage: [
    body('recipientId').optional({ values: 'falsy' }).isMongoId().withMessage('Invalid recipient'),
    body('recipient').optional({ values: 'falsy' }).isMongoId().withMessage('Invalid recipient'),
    body().custom((b) => Boolean(b?.recipientId || b?.recipient)).withMessage('Choose who to send it to'),
    text('text', 'Message', 2000, { required: true }),
  ],
  otherUser: [id('otherUserId', 'user id')],
  userId: [id('userId', 'user id')],
  report: [id('userId', 'user id'), text('reason', 'Reason', 40, { required: true }), text('details', 'Details', 1000)],
  seen: [text('kind', 'Kind', 30)],

  certification: [
    text('name', 'Certification name', 120, { required: true }),
    text('issuer', 'Issuer', 120, { required: true }),
    text('date', 'Date', 10),
    text('link', 'Link', 500),
    text('skill', 'Skill', 60),
  ],
  editCertification: [id('id', 'certification id')],
  certificationId: [id('id', 'certification id')],

  changePassword: [
    body('currentPassword').isString().withMessage('Enter your current password').bail().notEmpty().withMessage('Enter your current password').isLength({ max: 128 }),
    strongPassword('newPassword'),
  ],
  location: [
    text('country', 'Country', 100, { required: true }),
    text('state', 'State', 100),
    text('city', 'City', 100, { required: true }),
    coordinate('lat', 90),
    coordinate('lng', 180),
  ],

  adminReject: [id('id', 'post id'), text('reason', 'Reason', 300)],

  otherEmail: [email()],

  verifyCode: [body('code').isString().withMessage('Enter the 6-digit code').bail().trim().matches(/^\d{6}$/).withMessage('Enter the 6-digit code')],

  addTag: [text('text', 'Skill or interest', 40, { required: true })],
  removeTag: [param('label').isLength({ min: 1, max: 60 }).withMessage('Invalid skill or interest')],
};
rules.editCertification.push(...rules.certification);

module.exports = { sanitizeInput, validate, rules, strongPassword, email, text, id, PASSWORD_RULE };
