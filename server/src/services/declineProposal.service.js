const pool = require('../../db/db_config');
const { getDeclinableMatch, setProposalEnded, releaseHeldMatches } = require('../models/matches.model');
const { getIO } = require('../socket');
const { notifyProposalDeclined } = require('./push.service');

async function declineProposalService({ id_match, id_user }) {
  const db = await pool().connect();
  let match;
  try {
    await db.query('BEGIN');
    match = await getDeclinableMatch({ id_match, id_user }, db);
    if (!match) throw Object.assign(new Error('Proposition indisponible'), { status: 404 });

    await setProposalEnded({ id_match, status: 'declined' }, db);
    await releaseHeldMatches(match, db);
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }

  getIO().to(`user:${match.created_by}`).emit('match:declined', { id_match });
  notifyProposalDeclined(match).catch(e => console.log('[notifyProposalDeclined]', e.message));
}

module.exports = { declineProposalService };