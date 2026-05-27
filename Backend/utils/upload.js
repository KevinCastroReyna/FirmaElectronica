const multer = require('multer');
const fs = require('fs');
const path = require('path');

const uploadsDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
}

const normalizeFileName = (name) => {
    // Fix common latin1/utf8 mismatch and strip risky path characters.
    const decoded = Buffer.from(name, 'latin1').toString('utf8');
    return decoded
        .normalize('NFC')
        .replace(/[\\/:*?"<>|]/g, '_')
        .replace(/\s+/g, ' ')
        .trim();
};

const storage = multer.diskStorage({
    destination: uploadsDir,
    filename: (req, file, cb) => {
        const safeName = normalizeFileName(file.originalname || 'document');
        cb(null, Date.now() + '-' + safeName);
    }
});

module.exports = multer({ storage });