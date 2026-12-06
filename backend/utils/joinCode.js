const crypto = require('crypto');
const Team = require('../models/Team');

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function randomGroupCode(length = 6) {
  let code = '';
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i++) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `TP-${code}`;
}

async function generateUniqueJoinCode() {
  for (let attempt = 0; attempt < 15; attempt++) {
    const candidate = randomGroupCode(6);
    const exists = await Team.exists({ joinCode: candidate });
    if (!exists) return candidate;
  }
  return `TP-${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

module.exports = { generateUniqueJoinCode };
