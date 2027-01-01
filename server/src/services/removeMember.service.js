const pool = require('../../db/db_config');
const { lockOwnedTeam, freeTeamSlot, deleteTeamMember, reopenTeam } = require('../models/teams.model');
const { setMatchRemoved, reopenClosedMatches } = require('../models/matches.model');
const { getZoneCompetitionsByIds } = require('../models/wodzone.model');
const { getIO } = require('../socket');
const { notifyRemoval } = require('./push.service');

const fail = (status, message) => Object.assign(new Error(message), { status });

async function removeMemberService({ id_owner, id_team, id_user }) {
  if (Number(id_owner) === Number(id_user)) throw fail(400, 'Le capitaine ne peut pas se retirer');

  const client = await pool().connect();
  try {
    await client.query('BEGIN');

    const team = await lockOwnedTeam({ id_team, id_owner }, client);
    if (!team) throw fail(404, 'Team introuvable');

    const [comp] = await getZoneCompetitionsByIds([team.id_competition]);
    if (!comp || new Date(comp.begin.replace(' ', 'T')) <= new Date()) {
      throw fail(409, 'La compétition a déjà commencé');
    }

    if (!(await freeTeamSlot({ id_team, id_user }, client))) throw fail(404, 'Athlète absent de la team');
    await deleteTeamMember({ id_team, id_user }, client);
    await reopenTeam({ id_team }, client);
    await setMatchRemoved({ id_team, id_user }, client);
    await reopenClosedMatches({ id_user, id_competition: team.id_competition }, client);

    await client.query('COMMIT');
    getIO().to(`user:${id_user}`).emit('match:removed', { id_team });
    notifyRemoval({ id_team, id_user }).catch(e => console.log('[notifyRemoval]', e.message));
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { removeMemberService };