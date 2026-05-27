const router = require('express').Router();
const authController = require('../controllers/auth.controller');

router.post('/register', authController.register);
router.post('/login', authController.login);
router.post('/verify-mfa', authController.verifyMFA);
const auth = require('../middleware/auth.middleware');
router.get('/me', auth, authController.me);

module.exports = router;