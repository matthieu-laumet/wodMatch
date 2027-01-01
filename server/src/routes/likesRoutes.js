const express = require('express');
const router = express.Router();
const likesController = require('../controllers/likes.controller');
const verifyJWT = require('../../middleware/verifyJWT');
const validateProtectedRoutes = require('../../middleware/validateProtectedRoutes');

router.use(validateProtectedRoutes([
  '/get-likes-hub', '/propose-place', '/decline-proposal', '/cancel-proposal', '/remove-member'
]));
router.use(verifyJWT);
router.get('/get-likes-hub', likesController.getHub);
router.post('/propose-place', likesController.proposePlace);
router.post('/decline-proposal', likesController.declinePlace);
router.post('/cancel-proposal', likesController.cancelPlace);
router.post('/remove-member', likesController.removeMember);

module.exports = router;