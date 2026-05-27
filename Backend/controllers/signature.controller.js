const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const pool = require('../database/db');

exports.signDocument = async (req, res) => {
    try {
        const { documentId } = req.body;

        const [documentRows] = await pool.query('SELECT * FROM documents WHERE id = ?', [documentId]);
        if (!documentRows.length) {
            return res.status(404).json({ error: 'Documento no encontrado' });
        }

        const document = documentRows[0];

        const requesterId = Number(req.user.id);
        const ownerId = Number(document.user_id);
        if (requesterId !== ownerId && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'No autorizado para firmar este documento' });
        }

        const candidates = [
            document.file_path,
            path.join(__dirname, '..', document.file_path || ''),
            path.join(__dirname, '..', 'uploads', document.file_name || '')
        ];
        const filePath = candidates.find((p) => p && fs.existsSync(p));
        if (!filePath) {
            return res.status(404).json({
                error: 'Archivo físico no encontrado para firmar. Vuelve a subir el documento e intenta firmar de nuevo.'
            });
        }

        const fileBuffer = fs.readFileSync(filePath);

        const hash = crypto
            .createHash('sha256')
            .update(fileBuffer)
            .digest('hex');

        const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
            modulusLength: 2048,
        });

        const sign = crypto.createSign('SHA256');
        sign.update(hash);
        sign.end();

        const signature = sign.sign(privateKey, 'hex');

        await pool.query(
            'INSERT INTO signatures(document_id,public_key,private_key,document_hash,signature) VALUES (?,?,?,?,?)',
            [
                documentId,
                publicKey.export({ type: 'pkcs1', format: 'pem' }),
                privateKey.export({ type: 'pkcs1', format: 'pem' }),
                hash,
                signature
            ]
        );

        res.json({ message: 'Documento firmado exitosamente' });

    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.verifySignature = async (req, res) => {
    try {
        const { signatureId } = req.body;

        const [rows] = await pool.query('SELECT * FROM signatures WHERE id = ?', [signatureId]);

        if (!rows.length) {
            return res.status(404).json({ error: 'Firma no encontrada' });
        }

        const signatureRecord = rows[0];
        const publicKey = signatureRecord.public_key;
        const signature = signatureRecord.signature;
        const hash = signatureRecord.document_hash;

        const verify = crypto.createVerify('SHA256');
        verify.update(hash);
        verify.end();

        const isValid = verify.verify(publicKey, signature, 'hex');

        res.json({
            isValid,
            signedAt: signatureRecord.created_at,
            documentId: signatureRecord.document_id
        });

    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.downloadPrivateKeyByDocument = async (req, res) => {
    try {
        const documentId = req.params.id;

        // Verify document exists and owner
        const [docRows] = await pool.query('SELECT * FROM documents WHERE id = ?', [documentId]);
        if (!docRows.length) return res.status(404).json({ error: 'Documento no encontrado' });

        const doc = docRows[0];
        const requesterId = Number(req.user.id);
        const ownerId = Number(doc.user_id);
        if (requesterId !== ownerId && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'No autorizado para descargar la llave' });
        }

        const [sigRows] = await pool.query('SELECT * FROM signatures WHERE document_id = ? ORDER BY created_at DESC LIMIT 1', [documentId]);
        if (!sigRows.length) return res.status(404).json({ error: 'No hay firmas para este documento' });

        const signatureRecord = sigRows[0];
        const privateKey = signatureRecord.private_key;
        if (!privateKey) return res.status(404).json({ error: 'Private key no encontrada' });

        res.setHeader('Content-Disposition', `attachment; filename="private_key_${documentId}.pem"`);
        res.setHeader('Content-Type', 'application/octet-stream');
        res.send(privateKey);

    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};