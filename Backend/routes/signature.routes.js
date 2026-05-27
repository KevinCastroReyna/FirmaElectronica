const router = require('express').Router();

const auth = require('../middleware/auth.middleware');
const controller = require('../controllers/signature.controller');

router.post('/sign', auth, controller.signDocument);

router.post('/verify', auth, controller.verifySignature);

router.get('/document/:id/private-key', auth, controller.downloadPrivateKeyByDocument);

module.exports = router;