const express = require('express');
const router = express.Router();
const controller = require('../controllers/conversations.controller');
const verifyJWT = require('../../middleware/verifyJWT');

router.use(verifyJWT);
// ====================================================
router.get('/', controller.listConversations);
router.get('/:id/messages', controller.listMessages);
router.post('/:id/messages', controller.sendMessage);
router.put('/:id/read', controller.markRead);

module.exports = router;