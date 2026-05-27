const pool = require('../database/db');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const normalizePemText = (value) => String(value || '').replace(/\r/g, '').trim();

const toPemPrivateKey = (rawKey) => {
    const raw = String(rawKey || '').trim().replace(/\\n/g, '\n').replace(/\r/g, '');
    const begin = '-----BEGIN RSA PRIVATE KEY-----';
    const end = '-----END RSA PRIVATE KEY-----';

    if (!raw.includes(begin) || !raw.includes(end)) {
        return raw;
    }

    const body = raw
        .replace(begin, '')
        .replace(end, '')
        .replace(/[^A-Za-z0-9+/=]/g, '');

    const lines = body.match(/.{1,64}/g) || [];
    return `${begin}\n${lines.join('\n')}\n${end}\n`;
};

const isValidProvidedKey = (signatureRecord, providedKey) => {
    const storedPrivate = normalizePemText(signatureRecord?.private_key);
    const providedNormalized = normalizePemText(providedKey);

    // Fast path: exact text match.
    if (storedPrivate === providedNormalized) return true;

    // Robust path: compare derived public keys to tolerate formatting/newline differences.
    try {
        const providedPem = toPemPrivateKey(providedKey);
        const providedPublic = crypto
            .createPublicKey(crypto.createPrivateKey(providedPem))
            .export({ type: 'pkcs1', format: 'pem' })
            .toString();

        const storedPublic = String(signatureRecord?.public_key || '');
        return normalizePemText(providedPublic) === normalizePemText(storedPublic);
    } catch (e) {
        return false;
    }
};

exports.uploadDocument = async (req, res) => {
    try {
        const file = req.file;

        const [insertResult] = await pool.query(
            'INSERT INTO documents(user_id,file_name,original_name,file_path) VALUES (?,?,?,?)',
            [req.user.id, file.filename, file.originalname, file.path]
        );

        const insertId = insertResult.insertId;
        const [rows] = await pool.query('SELECT * FROM documents WHERE id = ?', [insertId]);

        res.json(rows[0]);

    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.getDocuments = async (req, res) => {
    try {
        let rows;
        if (req.user.role === 'admin') {
            [rows] = await pool.query(
                `SELECT d.*, EXISTS(
                    SELECT 1 FROM signatures s WHERE s.document_id = d.id
                ) AS has_signature
                 FROM documents d
                 ORDER BY d.created_at DESC`
            );
        } else {
            [rows] = await pool.query(
                `SELECT d.*, EXISTS(
                    SELECT 1 FROM signatures s WHERE s.document_id = d.id
                ) AS has_signature
                 FROM documents d
                 WHERE d.user_id = ?
                 ORDER BY d.created_at DESC`,
                [req.user.id]
            );
        }

        res.json(rows);

    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.deleteDocument = async (req, res) => {
    try {
        const { id } = req.params;

        const [rows] = await pool.query('SELECT * FROM documents WHERE id = ?', [id]);

        if (!rows.length) {
            return res.status(404).json({ error: 'Documento no encontrado' });
        }

        const doc = rows[0];

        // Attempt to remove file from filesystem
        try {
            if (doc.file_path && fs.existsSync(doc.file_path)) {
                fs.unlinkSync(doc.file_path);
            }
        } catch (err) {
            // Log and continue with DB deletion
            console.error('Error deleting file:', err.message || err);
        }

        // Only allow owner or admin to delete
        const requesterId = Number(req.user.id);
        const ownerId = Number(doc.user_id);

        if (requesterId !== ownerId && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'No autorizado para eliminar este documento' });
        }

        await pool.query('DELETE FROM documents WHERE id = ?', [id]);

        res.json({ message: 'Documento eliminado' });

    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.downloadDocument = async (req, res) => {
    try {
        const { id } = req.params;
        const { key } = req.body;

        const [rows] = await pool.query('SELECT * FROM documents WHERE id = ?', [id]);
        if (!rows.length) return res.status(404).json({ error: 'Documento no encontrado' });

        const doc = rows[0];

        // Only allow owner or admin to download
        const requesterId = Number(req.user.id);
        const ownerId = Number(doc.user_id);
        if (requesterId !== ownerId && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'No autorizado para descargar este documento' });
        }

        // Find latest signature for this document
        const [sigRows] = await pool.query('SELECT * FROM signatures WHERE document_id = ? ORDER BY created_at DESC LIMIT 1', [id]);
        if (!sigRows.length) {
            return res.status(404).json({ error: 'No existe firma asociada al documento' });
        }

        const signatureRecord = sigRows[0];

        if (!key) return res.status(400).json({ error: 'Llave requerida para descargar' });

        if (!isValidProvidedKey(signatureRecord, key)) {
            return res.status(401).json({ error: 'Llave incorrecta' });
        }

        // Send file as download
        if (doc.file_path && fs.existsSync(doc.file_path)) {
            return res.download(doc.file_path, doc.original_name);
        } else {
            return res.status(404).json({ error: 'Archivo no encontrado en el servidor' });
        }

    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.viewDocument = async (req, res) => {
    try {
        const { id } = req.params;
        const { key } = req.body;

        const [rows] = await pool.query('SELECT * FROM documents WHERE id = ?', [id]);
        if (!rows.length) return res.status(404).json({ error: 'Documento no encontrado' });

        const doc = rows[0];

        const requesterId = Number(req.user.id);
        const ownerId = Number(doc.user_id);
        if (requesterId !== ownerId && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'No autorizado para ver este documento' });
        }

        const [sigRows] = await pool.query('SELECT * FROM signatures WHERE document_id = ? ORDER BY created_at DESC LIMIT 1', [id]);
        if (!sigRows.length) return res.status(404).json({ error: 'No existe firma asociada al documento' });

        if (!key) return res.status(400).json({ error: 'Llave requerida para ver el documento' });
        if (!isValidProvidedKey(sigRows[0], key)) {
            return res.status(401).json({ error: 'Llave incorrecta' });
        }

        const candidates = [
            doc.file_path,
            path.join(__dirname, '..', doc.file_path || ''),
            path.join(__dirname, '..', 'uploads', doc.file_name || '')
        ];
        const filePath = candidates.find((p) => p && fs.existsSync(p));
        if (!filePath) return res.status(404).json({ error: 'Archivo no encontrado en el servidor' });

        const ext = path.extname(doc.original_name || '').toLowerCase();
        const mimeMap = {
            '.pdf': 'application/pdf',
            '.txt': 'text/plain; charset=utf-8',
            '.doc': 'application/msword',
            '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        };
        const mimeType = mimeMap[ext] || 'application/octet-stream';

        res.setHeader('Content-Type', mimeType);
        res.setHeader('Content-Disposition', `inline; filename="${doc.original_name}"`);
        fs.createReadStream(filePath).pipe(res);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};