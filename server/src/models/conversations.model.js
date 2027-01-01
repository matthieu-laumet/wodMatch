const pool = require('../../db/db_config');

// Participant = l'athlète ou un membre de la team (c = conversations, $n = utilisateur)
const isParticipant = n => `(c.id_user = ${n} OR EXISTS (
  SELECT 1 FROM wodmatch.team_members x WHERE x.id_team = c.id_team AND x.id_user = ${n}))`;

async function createConversation({ id_team, id_user }, db) {
  await (db ?? pool()).query(`
    INSERT INTO wodmatch.conversations (id_team, id_user) VALUES ($1, $2)
    ON CONFLICT (id_team, id_user) DO NOTHING`, [id_team, id_user]);
}

async function canAccess({ id_conversation, id_user }) {
  const { rowCount } = await pool().query(`
    SELECT 1 FROM wodmatch.conversations c
    WHERE c.id_conversation = $1 AND ${isParticipant('$2')}`, [id_conversation, id_user]);
  return rowCount > 0;
}

async function getParticipantIds(id_conversation) {
  const { rows } = await pool().query(`
    SELECT id_user FROM wodmatch.conversations WHERE id_conversation = $1
    UNION
    SELECT tm.id_user FROM wodmatch.conversations c
    JOIN wodmatch.team_members tm ON tm.id_team = c.id_team
    WHERE c.id_conversation = $1`, [id_conversation]);
  return rows.map(r => r.id_user).filter(Boolean);
}

async function getConversations(id_user) {
  const { rows } = await pool().query(`
    SELECT c.id_conversation, c.id_team, c.id_user AS id_athlete,
        t.name AS team_name, t.id_competition,
        m.content AS last_message, m.id_sender AS last_sender, m.created_at AS last_message_at,
        (SELECT COUNT(*)::int FROM wodmatch.messages u
            WHERE u.id_conversation = c.id_conversation AND u.id_sender <> $1
            AND u.id_message > COALESCE(r.last_read_id, 0)) AS unread
    FROM wodmatch.conversations c
    JOIN wodmatch.teams t ON t.id_team = c.id_team
    LEFT JOIN wodmatch.conversation_reads r ON r.id_conversation = c.id_conversation AND r.id_user = $1
    LEFT JOIN LATERAL (
      SELECT content, id_sender, created_at FROM wodmatch.messages
      WHERE id_conversation = c.id_conversation
      ORDER BY id_message DESC LIMIT 1
    ) m ON true
    WHERE ${isParticipant('$1')}
    ORDER BY COALESCE(m.created_at, c.created_at) DESC`, [id_user]);
  return rows;
}

async function getMessages({ id_conversation, before }) {
  const { rows } = await pool().query(`
    SELECT id_message::int AS id_message, id_sender, client_id, content, created_at, edited_at
    FROM wodmatch.messages
    WHERE id_conversation = $1 AND ($2::bigint IS NULL OR id_message < $2)
    ORDER BY id_message DESC
    LIMIT 30`, [id_conversation, before]);
  return rows;
}

async function insertMessage({ id_conversation, id_sender, client_id, content }) {
  const { rows } = await pool().query(`
    INSERT INTO wodmatch.messages (id_conversation, id_sender, client_id, content)
    VALUES ($1, $2, $3, $4)
    ON CONFLICT (id_conversation, id_sender, client_id) DO NOTHING
    RETURNING id_message::int AS id_message, id_conversation, id_sender, client_id, content, created_at`,
    [id_conversation, id_sender, client_id, content]);
  return rows[0] ?? null;
}

async function getMessageByClientId({ id_conversation, id_sender, client_id }) {
  const { rows } = await pool().query(`
    SELECT id_message::int AS id_message, id_conversation, id_sender, client_id, content, created_at
    FROM wodmatch.messages
    WHERE id_conversation = $1 AND id_sender = $2 AND client_id = $3`,
    [id_conversation, id_sender, client_id]);
  return rows[0] ?? null;
}

async function upsertRead({ id_conversation, id_user, last_read_id }) {
  await pool().query(`
    INSERT INTO wodmatch.conversation_reads (id_conversation, id_user, last_read_id)
    VALUES ($1, $2, LEAST($3::bigint, COALESCE(
      (SELECT MAX(id_message) FROM wodmatch.messages WHERE id_conversation = $1), 0)))
    ON CONFLICT (id_conversation, id_user) DO UPDATE
      SET last_read_id = GREATEST(conversation_reads.last_read_id, EXCLUDED.last_read_id)`,
    [id_conversation, id_user, last_read_id]);
}

async function getMessagePushTargets({ id_conversation, id_users }) {
  const { rows } = await pool().query(`
    SELECT upt.token, t.name AS team_name, t.id_competition, c.id_user AS id_athlete
    FROM wodmatch.conversations c
    JOIN wodmatch.teams t ON t.id_team = c.id_team
    JOIN wodmatch.user_push_tokens upt ON upt.id_user = ANY($2::int[])
    WHERE c.id_conversation = $1`, [id_conversation, id_users]);
  return rows;
}

async function updateOneMessage({ content, id_conversation, id_message, id_sender }) {
  const { rows } = await pool().query(`
    UPDATE wodmatch.messages SET content = $1, edited_at = now()
    WHERE id_conversation = $2 AND id_message = $3 AND id_sender = $4
    RETURNING id_message::int AS id_message, id_conversation, id_sender, client_id, content, created_at, edited_at`,
    [content, id_conversation, id_message, id_sender]);
  return rows[0] ?? null;
}

async function deleteOneMessage({ id_conversation, id_message, id_sender }) {
  const { rows } = await pool().query(`
    DELETE FROM wodmatch.messages
    WHERE id_conversation = $1 AND id_message = $2 AND id_sender = $3
    RETURNING id_message::int AS id_message, id_conversation;`,
    [id_conversation, id_message, id_sender]);
  return rows[0] ?? null;
}

// Base WODZONE
async function getFirstNames(ids) {
  if (!ids.length) return new Map();
  const { rows } = await pool({ bdd: 'WODZONE' }).query(
    `SELECT id, INITCAP(first_name) AS first_name FROM wodzone.users WHERE id = ANY($1::int[])`, [ids]);
  return new Map(rows.map(r => [r.id, r.first_name]));
}

async function isLocked(id_conversation) {
  const { rowCount } = await pool().query(`
    SELECT 1 FROM wodmatch.conversations c
    JOIN wodmatch.matches m ON m.id_team = c.id_team AND m.id_user = c.id_user
    WHERE c.id_conversation = $1
      AND m.status IN ('declined', 'expired', 'withdrawn', 'closed')`, [id_conversation]);
  return rowCount > 0;
}

module.exports = {
  createConversation, canAccess, getParticipantIds, getConversations, getMessages,
  insertMessage, getMessageByClientId, upsertRead, getMessagePushTargets, getFirstNames,
  updateOneMessage, deleteOneMessage, isLocked
};