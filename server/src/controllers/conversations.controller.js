const {
  listConversationsService, listMessagesService, sendMessageService, markReadService,
} = require('../services/conversations.service');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = n => Number.isInteger(n) && n > 0 && n <= 2147483647;
const invalid = res => res.status(400).json({ error: 'Requête invalide' });

const handle = (name, fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    console.log(`[${name}]`, error.message); // jamais le contenu du message
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Erreur serveur' });
  }
};

const listConversations = handle('listConversations', async (req, res) => {
  res.json(await listConversationsService(req.id_user));
});

const listMessages = handle('listMessages', async (req, res) => {
  const id_conversation = Number(req.params.id);
  const before = req.query.before ? Number(req.query.before) : null;
  if (!isId(id_conversation) || (before !== null && !isId(before))) return invalid(res);
  res.json(await listMessagesService({ id_conversation, id_user: req.id_user, before }));
});

const sendMessage = handle('sendMessage', async (req, res) => {
  const id_conversation = Number(req.params.id);
  const { client_id } = req.body;
  const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
  if (!isId(id_conversation) || !UUID.test(client_id) || !content || [...content].length > 2000) {
    return invalid(res);
  }
  res.status(201).json(await sendMessageService({
    id_conversation, id_user: req.id_user, client_id, content,
  }));
});

const markRead = handle('markRead', async (req, res) => {
  const id_conversation = Number(req.params.id);
  const last_read_id = Number(req.body.last_read_id);
  if (!isId(id_conversation) || !isId(last_read_id)) return invalid(res);
  await markReadService({ id_conversation, id_user: req.id_user, last_read_id });
  res.json({ ok: true });
});

module.exports = { listConversations, listMessages, sendMessage, markRead };