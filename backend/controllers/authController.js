const bcrypt = require('bcrypt');
const prisma = require('../db/prisma');
const userStore = require('../db/userStore');

const DB_TIMEOUT_MS = 20_000;

function withTimeout(promise, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(
        () => reject(new Error(`${label} timed out — AWS RDS not reachable`)),
        DB_TIMEOUT_MS,
      );
    }),
  ]);
}

function normalizePhone(mobile) {
  return String(mobile || '').replace(/\D/g, '').slice(-10);
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    mobile_number: user.mobile_number,
    created_at: user.created_at,
  };
}

async function verifyPassword(plain, storedHash) {
  if (storedHash.startsWith('$2')) {
    return bcrypt.compare(plain, storedHash);
  }
  return plain === storedHash;
}

exports.signup = async (req, res) => {
  try {
    const { name, mobile_number, password, email, phone } = req.body;
    const mobile = normalizePhone(mobile_number || phone);

    if (!name?.trim() || !mobile || mobile.length !== 10 || !password) {
      return res.status(400).json({
        success: false,
        message: 'Name, valid 10-digit mobile number, and password are required',
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters',
      });
    }

    const existingMobile = await withTimeout(
      userStore.findByMobile(mobile),
      'Database',
    );

    if (existingMobile) {
      return res.status(409).json({
        success: false,
        message: 'User with this mobile number already exists',
      });
    }

    if (email) {
      const existingEmail = await withTimeout(userStore.findByEmail(email), 'Database');
      if (existingEmail) {
        return res.status(409).json({
          success: false,
          message: 'User with this email already exists',
        });
      }
    }

    const user = await withTimeout(
      userStore.createUser({
        name: name.trim(),
        mobile_number: mobile,
        password,
        email,
      }),
      'Database',
    );

    res.status(201).json({
      success: true,
      message: 'Signup successful',
      user: publicUser(user),
      userId: user.id,
    });
  } catch (error) {
    console.error('Signup error:', error.message);

    if (
      error.message?.includes("Can't reach database server") ||
      error.message?.includes('timed out')
    ) {
      return res.status(503).json({
        success: false,
        message:
          'Cannot reach AWS database. Run: npm run aws:check — then allow your IP on port 5432 in RDS security group.',
        detail: error.message,
      });
    }

    res.status(500).json({
      success: false,
      message: 'Server error',
      detail: error.message,
    });
  }
};

exports.getMe = async (req, res) => {
  try {
    const userId = req.query.userId || req.params.userId;
    if (!userId) {
      return res.status(400).json({ success: false, message: 'userId is required' });
    }

    let user = await userStore.findById(userId);
    if (!user) {
      user = await prisma.user.findUnique({ where: { id: userId } });
    }

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'Account not found. Please sign up or log in again.',
      });
    }

    res.json({
      success: true,
      user: publicUser(user),
      userId: user.id,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.login = async (req, res) => {
  try {
    const { mobile_number, password, email, phone } = req.body;
    const mobile = normalizePhone(mobile_number || phone);
    const loginEmail = email ? String(email).trim().toLowerCase() : '';

    if ((!mobile && !loginEmail) || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email or mobile number and password are required',
      });
    }

    let user = null;
    if (loginEmail) {
      user = await withTimeout(userStore.findByEmail(loginEmail), 'Database');
    }
    if (!user && mobile) {
      user = await withTimeout(userStore.findByMobile(mobile), 'Database');
    }

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    const isMatch = await verifyPassword(password, user.password);

    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Wrong password',
      });
    }

    if (!user.password.startsWith('$2')) {
      const hashed = await bcrypt.hash(password, 10);
      await userStore.updatePassword(user.id, hashed);
    }

    res.json({
      success: true,
      message: 'Login successful',
      user: publicUser(user),
      userId: user.id,
    });
  } catch (error) {
    console.error('Login error:', error.message);

    if (
      error.message?.includes("Can't reach database server") ||
      error.message?.includes('timed out')
    ) {
      return res.status(503).json({
        success: false,
        message:
          'Cannot reach AWS database. Run: npm run aws:check — then allow your IP on port 5432.',
        detail: error.message,
      });
    }

    res.status(500).json({
      success: false,
      message: 'Server error',
      detail: error.message,
    });
  }
};
