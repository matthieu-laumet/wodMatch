const { createConversation } = require('../models/conversations.model');
const { isTeamSwipable, insertSwipe, hasTeamLikedUser, insertMatch, hasUserLikedTeam, insertTeamSwipe } = require('../models/swipes.model');
const { getTeamIfOwner } = require('../models/teams.model');
const { withTransaction } = require('../utils/pool.utils');
const { notifyCaptainOfLike, notifyMatch } = require('./push.service');

const pushError = e => console.log('[push]', e.message);

async function recordSwipeService({ id_user, id_competition, id_team_to, direction }) {
  const result = await withTransaction(async (db) => {
    const swipable = await isTeamSwipable({ id_team: id_team_to, id_competition, id_user }, db);
    if (!swipable) throw Object.assign(new Error('Team introuvable'), { status: 404 });

    const created = await insertSwipe({ id_competition, id_user, id_team_to, direction }, db);

    // Pas de match si c'est un pass, ou si le swipe existait déjà (double tap)
    if (direction !== 'like' || !created) return { match: false, kind: null };

    const liked = await hasTeamLikedUser({ id_team: id_team_to, id_user }, db);
    if (!liked) return { match: false, kind: 'like' };

    await insertMatch({ id_competition, id_team: id_team_to, id_user }, db);
    await createConversation({ id_team: id_team_to, id_user }, db);
    return { match: true, kind: 'match' };
  });

  // Après le commit : une erreur de push ne peut plus rien annuler
  if (result.kind === 'like') {
    notifyCaptainOfLike({ id_team_to, id_user_from: id_user }).catch(pushError);
  }
  if (result.kind === 'match') {
    notifyMatch({ id_team: id_team_to, id_user, to: ['captain'] }).catch(pushError);
  }

  return { match: result.match };
}

async function respondToLikeService({ id_user, id_team, id_user_to, direction }) {
  const result = await withTransaction(async (db) => {
    const team = await getTeamIfOwner({ id_team, id_user }, db);
    if (!team) throw Object.assign(new Error('Team introuvable'), { status: 404 });

    if (!(await hasUserLikedTeam({ id_user: id_user_to, id_team }, db)))
      throw Object.assign(new Error('Aucun like à traiter'), { status: 409 });

    const created = await insertTeamSwipe({
      id_competition: team.id_competition, id_team, id_user_to, direction,
    }, db);
    if (!created) throw Object.assign(new Error('Déjà traité'), { status: 409 });

    if (direction === 'like') { // match
      await insertMatch({
        id_competition: team.id_competition, id_team, id_user: id_user_to, status: 'matched',
      }, db);
      await createConversation({ id_team, id_user: id_user_to }, db);
    }
    return { match: direction === 'like' };
  });

  // Seul l'athlète est notifié : le capitaine vient de cliquer
  if (result.match) {
    notifyMatch({ id_team, id_user: id_user_to, to: ['athlete'] }).catch(pushError);
  }

  return result;
}

module.exports = { recordSwipeService, respondToLikeService };