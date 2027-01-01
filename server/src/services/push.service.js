const { getMessagePushTargets } = require("../models/conversations.model");
const { getLikePushData, getMatchPushData, deletePushTokens } = require("../models/pushTokens.model");

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

async function sendPush(messages) {
  const res = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(messages),
  });
  if (!res.ok) throw new Error(`Expo push HTTP ${res.status}`);

  const { data: tickets = [] } = await res.json();
  const dead = tickets
    .map((t, i) => (t.status === 'error' && t.details?.error === 'DeviceNotRegistered' ? messages[i].to : null))
    .filter(Boolean);
  if (dead.length) await deletePushTokens(dead);
}

async function notifyCaptainOfLike({ id_team_to, id_user_from }) {
  const { tokens, from_first_name, id_competition } = await getLikePushData({ id_team_to, id_user_from });
  if (!tokens.length) return;

  await sendPush(tokens.map(to => ({
    to,
    sound: 'default',
    title: 'Nouveau like 💪',
    body: `${from_first_name ?? 'Quelqu\u2019un'} veut rejoindre ta team !`,
    data: { type: 'like', id_team: id_team_to, id_competition },
  })));
}

async function notifyMatch({ id_team, id_user, to }) {
  const { rows, athlete_first_name } = await getMatchPushData({
    id_team, id_user,
    toAthlete: to.includes('athlete'),
    toCaptain: to.includes('captain'),
  });
  if (!rows.length) return;

  await sendPush(rows.map(r => ({
    to: r.token,
    sound: 'default',
    title: "C'est un match 💪",
    body: r.is_captain
      ? `${athlete_first_name ?? 'Un athlète'} a liké ta team, c'est un match, discutez-en !`
      : `${r.team_name} a validé ta rep, c'est un match, discutez-en !`,
    data: { type: 'match', id_team, id_competition: r.id_competition },
  })));
}


async function notifyMessage({ message, id_users, sender_first_name }) {
  const { id_conversation, id_sender, content } = message;
  const targets = await getMessagePushTargets({ id_conversation, id_users });
  if (!targets.length) return;

  const name = sender_first_name ?? 'Nouveau message';
  await sendPush(targets.map(t => ({
    to: t.token,
    sound: 'default',
    title: t.id_athlete === id_sender ? name : `${name} · ${t.team_name}`,
    body: content.length > 120 ? `${content.slice(0, 117)}...` : content,
    data: { type: 'message', id_conversation, id_competition: t.id_competition },
  })));
}

async function notifyProposal({ id_team, id_user }) {
  const { rows } = await getMatchPushData({ id_team, id_user, toAthlete: true, toCaptain: false });
  if (!rows.length) return;

  await sendPush(rows.map(r => ({
    to: r.token,
    sound: 'default',
    title: 'Une place pour toi 🔥',
    body: `${r.team_name} te propose une place. Tu as 48 h pour répondre.`,
    data: { type: 'proposal', id_team, id_competition: r.id_competition },
  })));
}

async function notifyProposalDeclined({ id_team, id_user }) {
  const { rows, athlete_first_name } = await getMatchPushData({ id_team, id_user, toAthlete: false, toCaptain: true });
  if (!rows.length) return;

  await sendPush(rows.map(r => ({
    to: r.token,
    sound: 'default',
    title: 'Proposition refusée',
    body: `${athlete_first_name ?? 'L’athlète'} a refusé la place. Elle est de nouveau libre.`,
    data: { type: 'proposal_declined', id_team, id_competition: r.id_competition },
  })));
}

async function notifyProposalCancelled({ id_team, id_user }) {
  const { rows } = await getMatchPushData({ id_team, id_user, toAthlete: true, toCaptain: false });
  if (!rows.length) return;

  await sendPush(rows.map(r => ({
    to: r.token,
    sound: 'default',
    title: 'Proposition retirée',
    body: `${r.team_name} a retiré sa proposition.`,
    data: { type: 'proposal_cancelled', id_team, id_competition: r.id_competition },
  })));
}

async function notifyProposalExpired({ id_team, id_user }) {
  const { rows, athlete_first_name } = await getMatchPushData({ id_team, id_user, toAthlete: true, toCaptain: true });
  if (!rows.length) return;

  await sendPush(rows.map(r => ({
    to: r.token,
    sound: 'default',
    title: 'Proposition expirée',
    body: r.is_captain
      ? `${athlete_first_name ?? 'L’athlète'} n’a pas répondu à temps. La place est de nouveau libre.`
      : `Tu n’as pas répondu à temps à la proposition de ${r.team_name}.`,
    data: { type: 'proposal_expired', id_team, id_competition: r.id_competition },
  })));
}

async function notifyRemoval({ id_team, id_user }) {
  const { rows } = await getMatchPushData({ id_team, id_user, toAthlete: true, toCaptain: false });
  if (!rows.length) return;

  await sendPush(rows.map(r => ({
    to: r.token,
    sound: 'default',
    title: 'Changement dans ta team',
    body: `Tu ne fais plus partie de la team ${r.team_name}.`,
    data: { type: 'removed', id_team, id_competition: r.id_competition },
  })));
}

module.exports = { 
  sendPush, notifyCaptainOfLike, notifyMatch, notifyMessage, notifyProposal, notifyProposalDeclined,
  notifyProposalCancelled, notifyProposalExpired, notifyRemoval
};