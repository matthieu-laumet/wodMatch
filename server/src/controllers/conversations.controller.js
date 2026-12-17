const {
  listConversationsService, listMessagesService, sendMessageService, markReadService,
  updateMessageService,
  deleteMessageService,
} = require('../services/conversations.service');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = n => Number.isInteger(n) && n > 0 && n <= 2147483647;

async function listConversations(req, res) {
  try {
    const result = await listConversationsService(req.id_user);
    res.status(200).send(result);
  } catch (error) {
    console.log('[listConversations]', error.message);
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Erreur serveur' });
  }
}

async function listMessages(req, res) {
  try {
    const id_conversation = Number(req.params.id);
    const before = req.query.before ? Number(req.query.before) : null;
    if (!isId(id_conversation) || (before !== null && !isId(before))) {
      return res.status(400).json({ error: 'Requête invalide' });
    }
    const result = await listMessagesService({ id_conversation, id_user: req.id_user, before });
    res.status(200).send(result);
  } catch (error) {
    console.log('[listMessages]', error.message);
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Erreur serveur' });
  }
}

async function sendMessage(req, res) {
  try {
    const id_conversation = Number(req.params.id);
    const { client_id } = req.body;
    const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
    if (!isId(id_conversation) || !UUID.test(client_id) || !content || [...content].length > 2000) {
      return res.status(400).json({ error: 'Requête invalide' });
    }
    const result = await sendMessageService({ id_conversation, id_user: req.id_user, client_id, content });
    res.status(201).send(result);
  } catch (error) {
    console.log('[sendMessage]', error.message); // jamais le contenu du message
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Erreur serveur' });
  }
}

async function markRead(req, res) {
  try {
    const id_conversation = Number(req.params.id);
    const last_read_id = Number(req.body.last_read_id);
    if (!isId(id_conversation) || !isId(last_read_id)) {
      return res.status(400).json({ error: 'Requête invalide' });
    }
    await markReadService({ id_conversation, id_user: req.id_user, last_read_id });
    res.status(200).json({ ok: true });
  } catch (error) {
    console.log('[markRead]', error.message);
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Erreur serveur' });
  }
}

async function updateMessage(req, res) {
  try {
    const id_conversation = Number(req.params.id);
    const id_message = Number(req.body.id_message);
    const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
    if (!isId(id_conversation) || !isId(id_message) || !content || [...content].length > 2000) {
      return res.status(400).json({ error: 'Requête invalide' });
    }
    const result = await updateMessageService({ id_conversation, id_user: req.id_user, id_message, content });
    res.status(200).send(result);
  } catch (error) {
    console.log('[updateMessage]', error.message);
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Erreur serveur' });
  }
}

async function deleteMessage(req, res) {
  try {
    const id_conversation = Number(req.params.id);
    const id_message = Number(req.params.id_message);
    if (!isId(id_conversation) || !isId(id_message)) {
      return res.status(400).json({ error: 'Requête invalide' });
    }
    const result = await deleteMessageService({ id_conversation, id_user: req.id_user, id_message });
    res.status(200).send(result);
  } catch (error) {
    console.log('[deleteMessage]', error.message);
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Erreur serveur' });
  }
}

module.exports = { listConversations, listMessages, sendMessage, markRead, updateMessage, deleteMessage };