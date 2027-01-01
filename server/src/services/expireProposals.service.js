const pool = require('../../db/db_config');
const { getExpiredProposals, lockExpiredProposal, setProposalEnded, releaseHeldMatches } = require('../models/matches.model');
const { getIO } = require('../socket');
const { notifyProposalExpired } = require('./push.service');

const PROPOSAL_TTL_HOURS = 48;

async function expireOne(id_match) {
  const db = await pool().connect();
  let match;
  try {
    await db.query('BEGIN');
    // Revérifie sous verrou : l'athlète a pu répondre entre-temps
    match = await lockExpiredProposal({ id_match, hours: PROPOSAL_TTL_HOURS }, db);
    if (match) {
      await setProposalEnded({ id_match, status: 'expired', closed_reason: 'no_response' }, db);
      await releaseHeldMatches(match, db);
    }
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }

  if (!match) return;
  console.log('[expireOne] emit match:expired', id_match, `user:${match.created_by}`, `user:${match.id_user}`);
  getIO().to(`user:${match.created_by}`).to(`user:${match.id_user}`).emit('match:expired', { id_match });
  notifyProposalExpired(match).catch(e => console.log('[notifyProposalExpired]', e.message));
}

async function expireProposalsService() {
  const expired = await getExpiredProposals({ hours: PROPOSAL_TTL_HOURS });
  for (const { id_match } of expired) {
    // Un échec sur un match ne bloque pas les suivants
    await expireOne(id_match).catch(e => console.log('[expireOne]', id_match, e.message));
  }
}

module.exports = { expireProposalsService };