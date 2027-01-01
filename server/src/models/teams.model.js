const pool = require('../../db/db_config');

async function getOpenTeamsByOwner(id_user) {
  const { rows } = await pool().query(`
    SELECT 
      t.id_team, t.name, t.id_competition, t.id_division, t.created_by,
      (SELECT json_agg(json_build_object('id', s.id_slot, 'gender', s.gender, 'filledBy', s.filled_by) ORDER BY s.id_slot)
        FROM wodmatch.team_slots s WHERE s.id_team = t.id_team
      ) AS slots
    FROM wodmatch.teams t
    WHERE t.created_by = $1 AND t.status IN ('open', 'full')
    ORDER BY t.created_at DESC`, [id_user]);
  return rows;
}

async function getTeamIfOwner({ id_team, id_user }, db) {
  const { rows } = await (db ?? pool()).query(`
    SELECT id_team, id_competition FROM wodmatch.teams
    WHERE id_team = $1 AND created_by = $2 AND status = 'open'
  `, [id_team, id_user]);
  return rows[0] ?? null;
}

async function lockOwnedTeam({ id_team, id_owner }, db) {
  const { rows } = await db.query(`
    SELECT id_team, id_competition FROM wodmatch.teams
    WHERE id_team = $1 AND created_by = $2 AND status IN ('open', 'full')
    FOR UPDATE`, [id_team, id_owner]);
  return rows[0] ?? null;
}

async function freeTeamSlot({ id_team, id_user }, db) {
  const { rowCount } = await db.query(`
    UPDATE wodmatch.team_slots SET filled_by = NULL
    WHERE id_team = $1 AND filled_by = $2`, [id_team, id_user]);
  return rowCount;
}

async function deleteTeamMember({ id_team, id_user }, db) {
  await db.query(
    'DELETE FROM wodmatch.team_members WHERE id_team = $1 AND id_user = $2',
    [id_team, id_user]);
}

async function reopenTeam({ id_team }, db) {
  await db.query(`
    UPDATE wodmatch.teams SET status = 'open', updated_at = now()
    WHERE id_team = $1`, [id_team]);
}

module.exports = { 
  getOpenTeamsByOwner, getTeamIfOwner,
  lockOwnedTeam, freeTeamSlot, deleteTeamMember, reopenTeam
};