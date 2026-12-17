const pool = require('../../db/db_config');
const { getProposableMatch, findFreeSlot, setMatchProposed, holdOtherMatches } = require('../models/matches.model');
const { getWMProfilesByIds } = require('../models/users.model');
const { getIO } = require('../socket');
const { notifyProposal } = require('./push.service');

const fail = (status, message) => Object.assign(new Error(message), { status });

async function proposeMatchService({ id_match, id_user }) {
  const db = await pool().connect();
  let match;
  try {
    await db.query('BEGIN');
    match = await getProposableMatch({ id_match, id_user }, db);
    if (!match) throw fail(404, 'Match indisponible');

    const [profile] = await getWMProfilesByIds([match.id_user]);
    const slot = await findFreeSlot({ id_team: match.id_team, gender: profile?.gender ?? null }, db);
    if (!slot) throw fail(409, 'Aucune place libre pour cet athlète');

    await setMatchProposed({ id_match, id_slot: slot.id_slot }, db);
    await holdOtherMatches(match, db);
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    // doublon ou interblocage : une autre proposition est passée en même temps
    if (['23505', '40P01'].includes(error.code)) throw fail(409, 'Athlète indisponible pour le moment');
    throw error;
  } finally {
    db.release();
  }

  getIO().to(`user:${match.id_user}`).emit('match:proposed', { id_match });
  notifyProposal(match).catch(e => console.log('[notifyProposal]', e.message));
}

module.exports = { proposeMatchService };