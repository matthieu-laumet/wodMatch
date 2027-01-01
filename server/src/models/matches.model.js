const pool = require('../../db/db_config');

async function getMatchesByTeams(teamIds) {
  const { rows } = await pool().query(`
    SELECT m.id_match, m.id_team, m.id_user, m.id_slot, m.status, c.id_conversation,
    m.proposed_at, m.closed_reason, lm.content AS last_message,
    (SELECT count(*)::int FROM wodmatch.matches o
      WHERE o.id_user = m.id_user AND o.id_competition = m.id_competition
        AND o.id_match <> m.id_match AND o.status IN ('matched', 'on_hold')
    ) AS other_matches
    FROM wodmatch.matches m
    LEFT JOIN wodmatch.conversations c ON c.id_team = m.id_team AND c.id_user = m.id_user
    LEFT JOIN LATERAL (
      SELECT msg.content FROM wodmatch.messages msg
      WHERE msg.id_conversation = c.id_conversation
      ORDER BY msg.created_at DESC LIMIT 1
    ) lm ON true
    WHERE m.id_team = ANY($1::int[]) -- AND m.status IN ('matched', 'proposed', 'on_hold', 'confirmed')
    ORDER BY m.created_at DESC`, [teamIds]);
  return rows;
}

async function getMatchesByUser(id_user, compIds) {
  const { rows } = await pool().query(`
    SELECT m.id_match, m.id_competition, m.id_team, m.status, t.name, c.id_conversation
    FROM wodmatch.matches m
    JOIN wodmatch.teams t ON t.id_team = m.id_team
    LEFT JOIN wodmatch.conversations c ON c.id_team = m.id_team AND c.id_user = m.id_user
    WHERE m.id_user = $1 AND m.id_competition = ANY($2::int[]) -- AND m.status IN ('matched', 'proposed', 'on_hold', 'confirmed')
    ORDER BY m.created_at DESC`, [id_user, compIds]);
  return rows;
}

async function getProposableMatch({ id_match, id_user }, db) {
  const { rows } = await db.query(`
    SELECT m.id_match, m.id_team, m.id_user, m.id_slot, m.id_competition
    FROM wodmatch.matches m
    JOIN wodmatch.teams t ON t.id_team = m.id_team
    WHERE m.id_match = $1 AND t.created_by = $2 AND t.status = 'open' AND m.status IN ('matched', 'removed')
    FOR UPDATE OF m`, [id_match, id_user]);
  return rows[0] ?? null;
}

async function findFreeSlot({ id_team, gender }, db) {
  const { rows } = await db.query(`
    SELECT s.id_slot FROM wodmatch.team_slots s
    WHERE s.id_team = $1 AND s.filled_by IS NULL
      AND (s.gender IS NULL OR s.gender = $2)
      AND NOT EXISTS (SELECT 1 FROM wodmatch.matches m WHERE m.id_slot = s.id_slot AND m.status = 'proposed')
    ORDER BY s.gender NULLS LAST, s.id_slot
    LIMIT 1`, [id_team, gender]);
  return rows[0] ?? null;
}

async function countFreeSlot({ id_team }, db = pool()) {
  const { rows } = await db.query(`
    SELECT count(*) FROM wodmatch.team_slots s
    WHERE s.id_team = $1 AND s.filled_by IS NULL
      AND NOT EXISTS (SELECT 1 FROM wodmatch.matches m WHERE m.id_slot = s.id_slot AND m.status = 'proposed');`, [id_team]);
  return rows[0] ?? null;
}

async function setMatchProposed({ id_match, id_slot }, db) {
  await db.query(`
    UPDATE wodmatch.matches
    SET status = 'proposed', proposed_at = now(), id_slot = $2
    WHERE id_match = $1`, [id_match, id_slot]);
}

async function holdOtherMatches({ id_match, id_user, id_competition }, db) {
  await db.query(`
    UPDATE wodmatch.matches SET status = 'on_hold'
    WHERE id_user = $2 AND id_competition = $3 AND id_match <> $1 AND status = 'matched'
  `, [id_match, id_user, id_competition]);
}

async function getDeclinableMatch({ id_match, id_user }, db) {
  const { rows } = await db.query(`
    SELECT m.id_match, m.id_team, m.id_user, m.id_slot, m.id_competition, t.created_by
    FROM wodmatch.matches m
    JOIN wodmatch.teams t ON t.id_team = m.id_team
    WHERE m.id_match = $1 AND m.id_user = $2 AND m.status = 'proposed'
    FOR UPDATE OF m`, [id_match, id_user]);
  return rows[0] ?? null;
}

async function setProposalEnded({ id_match, status, closed_reason = null }, db) {
  const { rowCount } = await db.query(
    `UPDATE wodmatch.matches SET status = $2, closed_reason = $3 WHERE id_match = $1`,
    [id_match, status, closed_reason]);
  return rowCount;
}

async function releaseHeldMatches({ id_user, id_competition }, db) {
  await db.query(`
    UPDATE wodmatch.matches SET status = 'matched'
    WHERE id_user = $1 AND id_competition = $2 AND status = 'on_hold'`, [id_user, id_competition]);
}

// Proposition en cours, appartenant à une team dont je suis le créateur
async function getCancellableMatch({ id_match, id_user }, db) {
  const { rows } = await db.query(`
    SELECT m.id_match, m.id_team, m.id_user, m.id_competition
    FROM wodmatch.matches m
    JOIN wodmatch.teams t ON t.id_team = m.id_team
    WHERE m.id_match = $1 AND t.created_by = $2 AND m.status = 'proposed'
    FOR UPDATE OF m`, [id_match, id_user]);
  return rows[0] ?? null;
}

async function setMatchMatched({ id_match }, db) {
  await db.query(`
    UPDATE wodmatch.matches
    SET status = 'matched', proposed_at = NULL, id_slot = NULL
    WHERE id_match = $1`, [id_match]);
}

async function getExpiredProposals({ hours }) {
  const { rows } = await pool().query(`
    SELECT id_match FROM wodmatch.matches
    WHERE status = 'proposed' AND proposed_at < now() - make_interval(hours => $1)
    ORDER BY proposed_at
    LIMIT 200`, [hours]);
  return rows;
}

async function lockExpiredProposal({ id_match, hours }, db) {
  const { rows } = await db.query(`
    SELECT m.id_match, m.id_team, m.id_user, m.id_competition, t.created_by
    FROM wodmatch.matches m
    JOIN wodmatch.teams t ON t.id_team = m.id_team
    WHERE m.id_match = $1 AND m.status = 'proposed'
      AND m.proposed_at < now() - make_interval(hours => $2)
    FOR UPDATE OF m SKIP LOCKED`, [id_match, hours]);
  return rows[0] ?? null;
}

async function setMatchRemoved({ id_team, id_user }, db) {
  await db.query(`
    UPDATE wodmatch.matches SET status = 'removed'
    WHERE id_team = $1 AND id_user = $2 AND status = 'confirmed'`, [id_team, id_user]);
}

async function reopenClosedMatches({ id_user, id_competition }, db) {
  await db.query(`
    UPDATE wodmatch.matches SET status = 'matched', closed_reason = NULL
    WHERE id_user = $1 AND id_competition = $2
      AND status = 'closed' AND closed_reason = 'joined_other_team'`, [id_user, id_competition]);
}

module.exports = { 
  getMatchesByTeams, getMatchesByUser, getProposableMatch, findFreeSlot, countFreeSlot, setMatchProposed, holdOtherMatches,
  getDeclinableMatch, setProposalEnded, releaseHeldMatches, getCancellableMatch, setMatchMatched,
  getExpiredProposals, lockExpiredProposal, setMatchRemoved, reopenClosedMatches
};