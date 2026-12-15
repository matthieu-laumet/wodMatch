const path = require('path');
const { pipeline } = require('stream');
const sharp = require('sharp');
const {
  getImageRaw, uploadOneImg, getUserTempImagesService, reorderTempImagesService,
  listUserTempFilenamesService, invalidateTempList,
  getUserAvatarStreamService,
} = require('../services/leevia.service');
const { webdavClient, userTempDir } = require('../utils/leevia.utils');
const crypto = require('crypto');
const { assertCanViewAthlete } = require('../models/users.model');

const IMG_EXT = '(jpg|jpeg|png|gif|webp)';
const ALLOWED_PATH_PATTERN = new RegExp(
  `^(` +
    `app\\/competitions\\/\\d+\\/[\\w.-]+\\.${IMG_EXT}` +
    `|app\\/users\\/[\\w.-]+\\.${IMG_EXT}` +
    `|wodmatch\\/teams\\/\\d+\\/[\\w.-]+\\.${IMG_EXT}` +
    `|[\\w.-]+\\.${IMG_EXT}` +
  `)$`, 'i'
);
// const ALLOWED_PATH_PATTERN = /^(app\/competitions\/\d+\/[\w-]+\.(jpg|jpeg|png|gif|webp)|app\/users\/[\w-]+\.(jpg|jpeg|png|gif|webp)|[\w-]+\.(jpg|jpeg|png|gif|webp))$/i;

async function getImage(req, res) {
  try {
    let filename;
    try {
      filename = decodeURIComponent(req.params.filename);
    } catch {
      return res.status(400).json({ error: 'Nom de fichier invalide' });
    }

    if (!filename || filename.includes('..') || !ALLOWED_PATH_PATTERN.test(filename)) {
      return res.status(400).json({ error: 'Nom de fichier invalide' });
    }
    const { data, contentType } = await getImageRaw(filename);
    
    res.set('Content-Type', contentType);
    res.set('Cache-Control', 'public, max-age=86400');
    res.set('ETag', `"${crypto.createHash('md5').update(filename).digest('hex')}"`);
    res.send(data);
  } catch (error) {
    if (error.message === 'Nom de fichier invalide') {
      return res.status(400).json({ error: error.message });
    }
    if (error.response?.status === 404) {
      return res.status(404).json({ error: 'Avatar non trouvé' });
    }
    res.status(500).json({ error: 'Erreur serveur' });
  }
}


async function uploadImg(req, res) {
  try {
    const result = await uploadOneImg({ file: req.file });
    res.json(result);
  } catch (error) {
    console.error('Erreur upload avatar:', error.message);
    if (error.message === 'Aucun fichier fourni') {
      return res.status(400).json({ error: error.message });
    }
    res.status(500).json({ error: "Erreur lors de l'upload de l'avatar" });
  }
}


async function uploadTempImages(req, res) {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: 'Aucun fichier fourni' });
    }
    const id_user = req.id_user;
    const slot = req.body.slot !== undefined ? parseInt(req.body.slot) : null;
    const results = await Promise.all(
      req.files.map(file => uploadOneImg({ file, prefix: userTempDir(id_user), slot }))
    );
    invalidateTempList(id_user);
    res.json(results);
  } catch (error) {
    console.error('Erreur upload temp:', error.message);
    res.status(500).json({ error: "Erreur lors de l'upload" });
  }
}

async function reorderTempImages(req, res) {
  try {
    const id_user = req.id_user;
    const { filenames } = req.body; // tableau ordonné des filenames actuels
    const results = await reorderTempImagesService({ filenames, id_user })
    invalidateTempList(id_user);
    res.json(results);
  } catch (error) {
    console.error('Erreur reorder:', error.message);
    if (error.message === 'Nom de fichier invalide') return res.status(400).json({ error: error.message });
    res.status(500).json({ error: "Erreur lors du renommage" });
  }
}


async function getUserTempImages(req, res) {
  try {
    const images = await getUserTempImagesService(req.id_user); // [{filename, url}]
    res.json(images);
  } catch (error) {
    console.error('Erreur getUserTempImages:', error.message);
    if (error.response?.status === 429) {
      return res.status(503).json({ error: 'Stockage temporairement saturé, réessayez dans un instant' });
    }
    res.status(500).json({ error: 'Erreur lors de la récupération des images' });
  }
}

async function deleteTempImage(req, res) {
  try {
    const filename = decodeURIComponent(req.params.filename);
    if (!filename) return res.status(400).json({ error: 'Filename manquant' });

    const id_user = req.id_user;
    // Sécurité : on s'assure que le fichier appartient bien à l'utilisateur
    if (!filename.startsWith(userTempDir(id_user)) || filename.includes('..')) {
      return res.status(403).json({ error: 'Accès refusé' });
    }
    await webdavClient.delete(filename);
    invalidateTempList(id_user);
    res.json({ success: true });
  } catch (error) {
    console.error('Erreur suppression temp:', error.message);
    res.status(500).json({ error: 'Erreur lors de la suppression' });
  }
}


async function listTempImagesNames(req, res) {
  try {
    res.json(await listUserTempFilenamesService(req.id_user));
  } catch (error) {
    console.error('Erreur listTempImagesNames:', error.message);
    const status = error.response?.status === 429 ? 503 : 500;
    res.status(status).json({ error: 'Erreur lors de la récupération des images' });
  }
}

async function getTempImage(req, res) {
  const name = path.basename(req.params.filename);
  if (!/\.(jpe?g|png|webp)$/i.test(name)) return res.sendStatus(400);

  try {
    const upstream = await webdavClient.get(`${userTempDir(req.id_user)}${name}`, { responseType: 'stream' });
    res.set({
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'private, max-age=86400',
    });
    const thumb = sharp()
      .rotate()
      .resize({ width: 600, withoutEnlargement: true })
      .jpeg({ quality: 80 });

    pipeline(upstream.data, thumb, res, err => {
      if (err) {
        console.error('Erreur stream thumb:', err.message);
        if (!res.headersSent) res.sendStatus(500);
      }
    });
  } catch (e) {
    res.sendStatus(e.response?.status === 404 ? 404 : 502);
  }
}


async function getUserAvatar(req, res) {
  const id = parseInt(req.params.id_user, 10);
  if (!Number.isInteger(id)) return res.sendStatus(400);

  try {
    const stream = await getUserAvatarStreamService(id);
    if (!stream) return res.sendStatus(404);

    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400', });
    const thumb = sharp().rotate().resize({ width: 200, height: 200, fit: 'cover' }).jpeg({ quality: 80 });

    pipeline(stream, thumb, res, err => {
      if (err) {
        console.error('Erreur stream avatar:', err.message);
        if (!res.headersSent) res.sendStatus(500);
      }
    });
  } catch (e) {
    console.error('Erreur getUserAvatar:', e.message);
    res.sendStatus(e.response?.status === 404 ? 404 : 502);
  }
}

async function getUserPhoto(req, res) {
  const id = parseInt(req.params.id_user, 10);
  const name = path.basename(req.params.filename);
  if (!Number.isInteger(id) || !/^(\d+-)?[\w.-]+\.(jpe?g|png|webp)$/i.test(name)) return res.sendStatus(400);

  try {
    await assertCanViewAthlete({ id_user: id, id_viewer: req.id_user });
    const upstream = await webdavClient.get(`${userTempDir(id)}${name}`, { responseType: 'stream' });
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400' });
    const img = sharp().rotate().resize({ width: 1080, withoutEnlargement: true }).jpeg({ quality: 80 });
    pipeline(upstream.data, img, res, err => {
      if (err) {
        console.error('Erreur stream user-photo:', err.message);
        if (!res.headersSent) res.sendStatus(500);
      }
    });
  } catch (e) {
    if (e.status) return res.sendStatus(e.status);
    res.sendStatus(e.response?.status === 404 ? 404 : 502);
  }
}

module.exports = {
  getImage, uploadImg, uploadTempImages, getUserTempImages, reorderTempImages,
  deleteTempImage, listTempImagesNames, getTempImage, getUserAvatar, getUserPhoto
}