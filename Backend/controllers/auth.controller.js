const bcrypt = require('bcrypt');
const pool = require('../database/db');
const QRCode = require('qrcode');
const speakeasy = require('speakeasy');
const jwt = require('jsonwebtoken');

exports.register = async (req, res) => {
    try {
        const { full_name, email, password } = req.body;

        const saltRounds = 10;
        const hash = await bcrypt.hash(password, saltRounds);

        const secret = speakeasy.generateSecret({
            name: `FirmaElectronica (${email})`
        });

        const [insertResult] = await pool.query(
            'INSERT INTO users(full_name,email,password_hash,mfa_secret) VALUES(?,?,?,?)',
            [full_name, email, hash, secret.base32]
        );

        const userId = insertResult.insertId;
        const [rows] = await pool.query('SELECT * FROM users WHERE id = ?', [userId]);

        const qr = await QRCode.toDataURL(secret.otpauth_url);

        res.json({
            user: rows[0],
            qr
        });

    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.login = async (req, res) => {
    try {
        const { email, password } = req.body;

        const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);

        if (!rows.length) {
            return res.status(404).json({ error: 'Usuario no encontrado' });
        }

        const user = rows[0];

        const valid = await bcrypt.compare(password, user.password_hash);

        if (!valid) {
            return res.status(401).json({ error: 'Contraseña incorrecta' });
        }

        res.json({
            message: 'Verificar MFA',
            userId: user.id
        });

    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.verifyMFA = async (req, res) => {
    try {
        const { userId, token } = req.body;

        const [rows] = await pool.query('SELECT * FROM users WHERE id = ?', [userId]);

        const user = rows[0];

        const verified = speakeasy.totp.verify({
            secret: user.mfa_secret,
            encoding: 'base32',
            token
        });

        if (!verified) {
            return res.status(401).json({ error: 'Código inválido' });
        }

        const jwtToken = jwt.sign(
            {
                id: user.id,
                email: user.email,
                role: user.role,
                full_name: user.full_name
            },
            process.env.JWT_SECRET,
            { expiresIn: '8h' }
        );

        res.json({ token: jwtToken, user: { id: user.id, email: user.email, full_name: user.full_name, role: user.role } });

    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.me = async (req, res) => {
    try {
        const userId = req.user.id;
        const [rows] = await pool.query('SELECT id, full_name, email, role, created_at FROM users WHERE id = ?', [userId]);
        if (!rows.length) return res.status(404).json({ error: 'Usuario no encontrado' });
        res.json({ user: rows[0] });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};