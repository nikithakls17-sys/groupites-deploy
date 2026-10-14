import axios from 'axios';
import { authHeaders, getCurrentUserId } from '../utils/auth';

// Vishnu's Message History and Send Message APIs aren't built yet.
// true  = fake messages kept in memory (reset on page reload)
// false = call the real backend
// TODO: flip to false once the message APIs are merged.
export const USE_MOCK = true;

// Message shape both modes return:
// { _id, sender, recipient, text, createdAt }  (sender/recipient are user ids)

// ---------- Real API ----------

// TODO: confirm these endpoints with Vishnu when his APIs are done.
//   GET  /api/messages/:otherUserId          -> [message, ...] oldest first
//   POST /api/messages  { recipientId, text } -> saved message
async function apiGetConversation(otherUserId) {
  const res = await axios.get(`/api/messages/${otherUserId}`, { headers: authHeaders() });
  return res.data;
}

async function apiSendMessage(recipientId, text) {
  const res = await axios.post('/api/messages', { recipientId, text }, { headers: authHeaders() });
  return res.data;
}

// ---------- Mock ----------

const MOCK_DELAY_MS = 500;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const minutesAgo = (m) => new Date(Date.now() - m * 60 * 1000).toISOString();

const mockConversations = {}; // otherUserId -> messages
let mockIdCounter = 0;

function mockMessage(sender, recipient, text, createdAt = new Date().toISOString()) {
  mockIdCounter += 1;
  return { _id: `mock-${mockIdCounter}`, sender, recipient, text, createdAt };
}

function seedConversation(me, other) {
  return [
    mockMessage(other, me, 'Hey! I saw your post about the weekend hiking group.', minutesAgo(180)),
    mockMessage(me, other, 'Hi! Yes, we usually go Saturday mornings. Interested?', minutesAgo(172)),
    mockMessage(other, me, "Definitely. What trail are you thinking of this week?", minutesAgo(165)),
    mockMessage(me, other, 'Probably Knob Noster State Park, around 8am.', minutesAgo(30)),
    mockMessage(other, me, 'Sounds great, count me in 👍', minutesAgo(5)),
  ];
}

async function mockGetConversation(otherUserId) {
  await wait(MOCK_DELAY_MS);
  const me = getCurrentUserId() || 'me';
  if (!mockConversations[otherUserId]) {
    mockConversations[otherUserId] = seedConversation(me, otherUserId);
  }
  return [...mockConversations[otherUserId]];
}

async function mockSendMessage(recipientId, text) {
  await wait(MOCK_DELAY_MS);
  const me = getCurrentUserId() || 'me';
  const saved = mockMessage(me, recipientId, text);
  mockConversations[recipientId] = [...(mockConversations[recipientId] || []), saved];
  return saved;
}

// ---------- Public functions ----------

// Messages between me and otherUserId, oldest to newest
export function getConversation(otherUserId) {
  return USE_MOCK ? mockGetConversation(otherUserId) : apiGetConversation(otherUserId);
}

// Sends text to recipientId and returns the saved message
export function sendMessage(recipientId, text) {
  return USE_MOCK ? mockSendMessage(recipientId, text) : apiSendMessage(recipientId, text);
}
