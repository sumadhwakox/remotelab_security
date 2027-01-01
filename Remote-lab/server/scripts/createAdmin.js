require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../src/models/User');

(async () => {
  try {
    if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required.');
    const name = process.env.ADMIN_NAME;
    const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD;
    if (!name || !email || !password || password.length < 12) {
      throw new Error('Set ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD (at least 12 characters) in the environment before running this script.');
    }
    await mongoose.connect(process.env.MONGODB_URI);
    if (await User.exists({ role: 'admin' })) throw new Error('An admin account already exists. Public admin registration is disabled.');
    const passwordHash = await bcrypt.hash(password, 12);
    await User.create({ name, email, passwordHash, role: 'admin', isActive: true });
    console.log(`Admin account created for ${email}. Remove ADMIN_PASSWORD from your shell environment now.`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
})();
