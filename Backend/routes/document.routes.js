const router = require('express').Router();
const upload = require('../utils/upload');
const auth = require('../middleware/auth.middleware');
const controller = require('../controllers/document.controller');

router.post(
    '/',
    auth,
    upload.single('document'),
    controller.uploadDocument
);

router.get('/', auth, controller.getDocuments);

router.delete('/:id', auth, controller.deleteDocument);

// Descargar documento protected: requiere llave en body { key }
router.post('/:id/download', auth, controller.downloadDocument);

// Ver documento protected: requiere llave en body { key }
router.post('/:id/view', auth, controller.viewDocument);

module.exports = router;