const pool = require('../../db/db_config');
const { getCancellableMatch, setMatchMatched, releaseHeldMatches } = require('../models/matches.model');
const { getIO } = require('../socket');
const { notifyProposalCancelled } = require('./push.service');

async function cancelProposalService({ id_match, id_user }) {
  const db = await pool().connect();
  let match;
  try {
    await db.query('BEGIN');
    match = await getCancellableMatch({ id_match, id_user }, db);
    if (!match) throw Object.assign(new Error('Proposition indisponible'), { status: 404 });

    await setMatchMatched({ id_match }, db);
    await releaseHeldMatches(match, db); // utilise match.id_user (athlète) + id_competition
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }

  getIO().to(`user:${match.id_user}`).emit('match:cancelled', { id_match });
  notifyProposalCancelled(match).catch(e => console.log('[notifyProposalCancelled]', e.message));
}

module.exports = { cancelProposalService };