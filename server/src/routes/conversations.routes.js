const express = require('express');
const router = express.Router();
const controller = require('../controllers/conversations.controller');
const verifyJWT = require('../../middleware/verifyJWT');
const validateProtectedRoutes = require('../../middleware/validateProtectedRoutes');

router.use(validateProtectedRoutes([
  '/get-conversations',
  /^\/\d+\/messages$/,
  /^\/\d+\/messages\/\d+$/,   // ajouté
  /^\/\d+\/read$/,
  /^\/\d+\/content-message$/,
]));


router.use(verifyJWT);
// ====================================================
router.get('/get-conversations', controller.listConversations);
router.get('/:id/messages', controller.listMessages);
router.post('/:id/messages', controller.sendMessage);
router.put('/:id/read', controller.markRead);
router.put('/:id/content-message', controller.updateMessage);
router.delete('/:id/messages/:id_message', controller.deleteMessage);

module.exports = router;