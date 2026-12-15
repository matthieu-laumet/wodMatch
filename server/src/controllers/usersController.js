const { getWMUserById, updateHideOneUserProfile, getAllBlockedAthletes, insertOneBlockedUser, deleteOneBlockedUser, getAllVisiblesAthleteLists, verifyVisibilityAndGetEmail, syncUserIdentity, getAthleteProfileById } = require("../models/users.model");
const { onboardingUserService, updateUserProlfilService, updateUserService } = require("../services/users.service");
const { listUserTempFilenamesService } = require("../services/leevia.service");

async function getCurrentWMUser(req, res) {
  try {
    const id_user = req.id_user;
    const result = await getWMUserById({ id_user });
    if (result) syncUserIdentity({ id_user }).catch(e => console.error('[syncUserIdentity]', e.message));
    res.status(200).send(result);
  } catch (error) {
    console.log(error.message)
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

async function onboardingUser(req, res) {
  try {
    const id_user = req.id_user;
    const { levels, userBio, userFunReps, skills, userSearchMode } = req.body;
    const result = await onboardingUserService({ id_user, levels, userBio, userFunReps, skills, userSearchMode });
    res.status(200).send(result);
  } catch (error) {
    console.log('[onboardingUser]', error.message)
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Erreur serveur' });
  }
}

async function updateUserProlfil(req, res) {
  try {
    const id_user = req.id_user;
    const { bio, levels } = req.body;
    const result = await updateUserProlfilService({ id_user, bio, levels });
    res.status(200).send(result);
  } catch (error) {
    console.log(error.message)
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

async function updateUserEmail(req, res) {
  try {
    const id_user = req.id_user;
    const { email } = req.body;
    const result = await updateUserService({ id_user, type: 'e-mail', payload: { email }});
    res.status(200).send(result);
  } catch (error) {
    console.log('[updateUserEmail]', error.message)
    res.status(error.status || 500).json({ error: 'Erreur serveur' });
  }
}

async function updateUserTelephone(req, res) {
  try {
    const id_user = req.id_user;
    const { telephone } = req.body;
    const result = await updateUserService({ id_user, type: 'téléphone', payload: { telephone } });
    res.status(200).send(result);
  } catch (error) {
    console.log('[updateUserTelephone]', error.message)
    res.status(error.status || 500).json({ error: 'Erreur serveur' });
  }
}

async function handleHideUserProfil(req, res) {
  try {
    const id_user = req.id_user;
    const { is_hidden } = req.body;
    const result = await updateHideOneUserProfile({ id_user, is_hidden });
    res.status(200).send(result);
  } catch (error) {
    console.log('[handleHideUserProfil]', error.message)
    res.status(error.status || 500).json({ error: 'Erreur serveur' });
  }
}

async function getBlockedAthlets(req, res) {
  try {
    const id_user = req.id_user;
    const result = await getAllBlockedAthletes({ id_user });
    res.status(200).send(result);
  } catch (error) {
    console.log('[getBlockedAthlets]', error.message)
    res.status(error.status || 500).json({ error: 'Erreur serveur' });
  }
}

async function addBlockedUser(req, res) {
  try {
    const id_user = req.id_user;
    const { blocked_email, contact_fullname, id_user_blocked } = req.body;

    const { email, fullname } = id_user_blocked
      ? await verifyVisibilityAndGetEmail({ id_user, id_user_blocked })
      : { email: blocked_email, fullname: contact_fullname };

    await insertOneBlockedUser({ id_user, blocked_email: email, contact_fullname: fullname, id_user_blocked });
    res.status(200).send({ message: 'insertion ok' });
  } catch (error) {
    console.log('[addBlockedUser]', error.message)
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Erreur serveur' });
  }
}

async function deleteBlockedUser(req, res) {
  try {
    const id_blocked_user_contact = Number(req.params.id_blocked_user_contact);
    if (!Number.isInteger(id_blocked_user_contact) || id_blocked_user_contact <= 0) {
      return res.status(400).json({ error: 'Requête invalide' });
    }
    await deleteOneBlockedUser({ id_user: req.id_user, id_blocked_user_contact });
    res.status(200).json({ message: 'suppression ok' });
  } catch (error) {
    console.log('[deleteBlockedUser]', error.message);
    res.status(error.status || 500).json({ error: 'Erreur serveur' });
  }
}

async function getVisiblesAthleteLists(req, res) {
  try {
    const id_user = req.id_user;
    const results = await getAllVisiblesAthleteLists({ id_user });
    res.status(200).send(results);
  } catch (error) {
    console.log('[getVisiblesAthleteLists]', error.message)
    res.status(error.status || 500).json({ error: 'Erreur serveur' });
  }
}

async function getAthleteProfile(req, res) {
  try {
    const id_athlete = Number(req.params.id_user);
    if (!Number.isInteger(id_athlete) || id_athlete <= 0) {
      return res.status(400).json({ error: 'Requête invalide' });
    }
    const result = await getAthleteProfileById({ id_user: id_athlete, id_viewer: req.id_user });
    let photos = [];
    try {
      const slot = n => (/^\d+-/.test(n) ? parseInt(n, 10) : 99);
      photos = (await listUserTempFilenamesService(id_athlete))
        .map(f => f.filename.split('/').pop())
        .sort((a, b) => slot(a) - slot(b));
    } catch (e) {
      console.error('[getAthleteProfile] photos', e.message); // le profil s'affiche quand même
    }
    res.status(200).send({ ...result, photos });
  } catch (error) {
    console.log('[getAthleteProfile]', error.message);
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Erreur serveur' });
  }
}

module.exports = {
  onboardingUser, getCurrentWMUser, updateUserProlfil, updateUserEmail, updateUserTelephone, handleHideUserProfil,
  getBlockedAthlets, addBlockedUser, deleteBlockedUser, getVisiblesAthleteLists, getAthleteProfile
}