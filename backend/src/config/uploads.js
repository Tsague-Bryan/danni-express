const path = require('path');

// Set UPLOADS_DIR to a persistent volume path in production. The local default
// stays inside backend/uploads for existing development installations.
const uploadsDir = process.env.UPLOADS_DIR
  ? path.resolve(process.env.UPLOADS_DIR)
  : path.join(__dirname, '../../uploads');

module.exports = uploadsDir;
