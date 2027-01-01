const { cancelProposalService } = require("../services/cancelProposal.service");
const { declineProposalService } = require("../services/declineProposal.service");
const { getLikesHubService } = require("../services/likesHub.service");
const { proposeMatchService } = require("../services/proposeMatch.service");
const { removeMemberService } = require("../services/removeMember.service");

async function getHub(req, res) {
  try {
    const result = await getLikesHubService({ id_user: req.id_user });
    res.status(200).send(result);
  } catch (error) {
    console.log('[getHub]', error.message);
    res.status(error.status || 500).json({ error: 'Erreur serveur' });
  }
}

async function proposePlace(req, res) {
  const id_match = Number(req.body.id_match);
  if (!Number.isInteger(id_match) || id_match <= 0) {
    return res.status(400).json({ error: 'id_match invalide' });
  }
  try {
    await proposeMatchService({ id_match, id_user: req.id_user });
    res.status(200).json({ ok: true });
  } catch (error) {
    console.log('[proposePlace]', error.message);
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Erreur serveur' });
  }
}

async function declinePlace(req, res) {
  const id_match = Number(req.body.id_match);
  if (!Number.isInteger(id_match) || id_match <= 0) {
    return res.status(400).json({ error: 'id_match invalide' });
  }
  try {
    await declineProposalService({ id_match, id_user: req.id_user });
    res.status(200).json({ ok: true });
  } catch (error) {
    console.log('[declinePlace]', error.message);
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Erreur serveur' });
  }
}

async function cancelPlace(req, res) {
  const id_match = Number(req.body.id_match);
  if (!Number.isInteger(id_match) || id_match <= 0) {
    return res.status(400).json({ error: 'id_match invalide' });
  }
  try {
    await cancelProposalService({ id_match, id_user: req.id_user });
    res.status(200).json({ ok: true });
  } catch (error) {
    console.log('[cancelPlace]', error.message);
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Erreur serveur' });
  }
}

async function removeMember(req, res) {
  const id_team = Number(req.body.id_team);
  const id_user = Number(req.body.id_user);
  if (!Number.isInteger(id_team) || !Number.isInteger(id_user)) {
    return res.status(400).json({ error: 'Paramètres invalides' });
  }
  try {
    await removeMemberService({ id_owner: req.id_user, id_team, id_user });
    res.status(200).json({ success: true });
  } catch (error) {
    console.log('[removeMember]', error.message);
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Erreur serveur' });
  }
}

module.exports = { getHub, proposePlace, declinePlace, cancelPlace, removeMember };