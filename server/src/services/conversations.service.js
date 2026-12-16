const {
  canAccess, getConversations, getMessages, getFirstNames,
  getParticipantIds, insertMessage, getMessageByClientId, upsertRead,
} = require('../models/conversations.model');
const { getIO } = require('../socket');
const { notifyMessage } = require('./push.service');

async function assertAccess(id_conversation, id_user) {
  if (!(await canAccess({ id_conversation, id_user }))) {
    throw Object.assign(new Error('Conversation inaccessible'), { status: 403 });
  }
}

async function listConversationsService(id_user) {
  const rows = await getConversations(id_user);
  const ids = [...new Set(rows.flatMap(r => [r.id_athlete, r.last_sender]).filter(Boolean))];
  const names = await getFirstNames(ids);
  return rows.map(r => ({
    ...r,
    athlete_first_name: names.get(r.id_athlete) ?? null,
    last_sender_first_name: names.get(r.last_sender) ?? null,
  }));
}

async function listMessagesService({ id_conversation, id_user, before }) {
  await assertAccess(id_conversation, id_user);
  const rows = await getMessages({ id_conversation, before });
  const names = await getFirstNames([...new Set(rows.map(r => r.id_sender))]);
  return rows.map(r => ({ ...r, sender_first_name: names.get(r.id_sender) ?? null }));
}

// Temps réel + push : appelé après l'enregistrement
async function broadcast(message) {
  const { id_conversation, id_sender } = message;
  const [participants, names] = await Promise.all([
    getParticipantIds(id_conversation),
    getFirstNames([id_sender]),
  ]);
  const sender_first_name = names.get(id_sender) ?? null;
  const io = getIO();

  // Rooms personnelles des participants actuels : un ancien membre ne reçoit plus rien
  io.to(participants.map(id => `user:${id}`))
    .emit('message:new', { ...message, sender_first_name });

  const watching = new Set(
    (await io.in(`open:${id_conversation}`).fetchSockets()).map(s => s.data.id_user));
  const id_users = participants.filter(id => id !== id_sender && !watching.has(id));
  if (id_users.length) await notifyMessage({ message, id_users, sender_first_name });
}

async function sendMessageService({ id_conversation, id_user, client_id, content }) {
  await assertAccess(id_conversation, id_user);
  const key = { id_conversation, id_sender: id_user, client_id };
  const message = await insertMessage({ ...key, content });
  if (!message) return getMessageByClientId(key); // renvoi : ni doublon ni second push

  broadcast(message).catch(e => console.log('[broadcast]', e.message));
  return message;
}

async function markReadService({ id_conversation, id_user, last_read_id }) {
  await assertAccess(id_conversation, id_user);
  await upsertRead({ id_conversation, id_user, last_read_id });
}

module.exports = { listConversationsService, listMessagesService, sendMessageService, markReadService };