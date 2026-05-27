const bcrypt = require('bcrypt');
const prisma = require('../db/prisma');
const { signAdminToken } = require('../utils/adminToken');
const { generateMangoUserId } = require('../db/ids');

function adminId() {
  return generateMangoUserId().replace('mango_user_', 'mango_admin_');
}

function formatAdminPublic(admin) {
  return {
    id: admin.id,
    username: admin.username,
    name: admin.name,
    email: admin.email,
  };
}

function normalizeLoginInput(value) {
  return String(value || '')
    .trim()
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .toLowerCase();
}

function normalizeLoginPassword(value) {
  return String(value ?? '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\r/g, '');
}

async function findAdminForLogin(login) {
  const raw = normalizeLoginInput(login);
  if (!raw) return null;

  const variants = new Set([raw]);
  if (raw.includes('@')) {
    variants.add(raw);
  } else {
    variants.add(raw.replace(/\s+/g, '_'));
    variants.add(raw.replace(/\s+/g, ''));
  }

  for (const value of variants) {
    const admin = await prisma.admin.findFirst({
      where: {
        OR: [
          { username: { equals: value, mode: 'insensitive' } },
          { email: { equals: value, mode: 'insensitive' } },
        ],
      },
    });
    if (admin) return admin;
  }

  return null;
}

/** Sign in with username + password (admin must exist in database) */
exports.login = async (req, res) => {
  try {
    const login =
      req.body.username ?? req.body.email ?? req.body.login ?? '';
    const username = normalizeLoginInput(login);
    const password = normalizeLoginPassword(req.body.password);

    if (!username || !password) {
      return res.status(400).json({ success: false, message: 'Username and password are required' });
    }

    const admin = await findAdminForLogin(username);

    if (!admin) {
      return res.status(401).json({
        success: false,
        message: 'No admin account found. Use username akula_yagna (with underscore).',
      });
    }

    const match = await bcrypt.compare(password, admin.password);
    if (!match) {
      return res.status(401).json({
        success: false,
        message: 'Incorrect password. Passwords are case-sensitive (e.g. Siva@6586).',
      });
    }

    const token = signAdminToken(admin);

    res.json({
      success: true,
      message: 'Login successful',
      token,
      admin: formatAdminPublic(admin),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.listAdmins = async (req, res) => {
  try {
    const admins = await prisma.admin.findMany({
      select: { id: true, username: true, name: true, email: true, created_at: true },
      orderBy: [{ name: 'asc' }, { username: 'asc' }],
    });
    res.json({ success: true, admins });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.createAdmin = async (req, res) => {
  try {
    const username = String(req.body.username || '').trim().toLowerCase();
    const name = String(req.body.name || '').trim() || 'Admin';
    const email = req.body.email ? String(req.body.email).trim().toLowerCase() : null;
    const password = String(req.body.password || '');

    if (!username || username.length < 2) {
      return res.status(400).json({ success: false, message: 'Username is required (min 2 characters)' });
    }

    if (!password || password.length < 6) {
      return res.status(400).json({ success: false, message: 'Password is required (min 6 characters)' });
    }

    const existing = await prisma.admin.findUnique({ where: { username } });
    if (existing) {
      return res.status(409).json({ success: false, message: 'Username already exists' });
    }

    if (email) {
      const emailTaken = await prisma.admin.findUnique({ where: { email } });
      if (emailTaken) {
        return res.status(409).json({ success: false, message: 'Email already in use' });
      }
    }

    const hash = await bcrypt.hash(password, 10);
    const admin = await prisma.admin.create({
      data: {
        id: adminId(),
        username,
        name,
        email,
        password: hash,
      },
      select: { id: true, username: true, name: true, email: true, created_at: true },
    });

    res.status(201).json({ success: true, message: 'Admin user added', admin });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteAdmin = async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id) {
      return res.status(400).json({ success: false, message: 'Admin id is required' });
    }
    if (req.admin?.id === id) {
      return res.status(400).json({ success: false, message: 'You cannot remove your own account while signed in' });
    }

    const count = await prisma.admin.count();
    if (count <= 1) {
      return res.status(400).json({ success: false, message: 'At least one admin must remain' });
    }

    await prisma.admin.delete({ where: { id } });
    res.json({ success: true, message: 'Admin user removed' });
  } catch (error) {
    if (error.code === 'P2025') {
      return res.status(404).json({ success: false, message: 'Admin not found' });
    }
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.me = async (req, res) => {
  try {
    const admin = await prisma.admin.findUnique({
      where: { id: req.admin.id },
      select: { id: true, username: true, name: true, email: true },
    });
    if (!admin) {
      return res.status(401).json({
        success: false,
        message: 'Account no longer exists — please sign in again',
      });
    }
    res.json({
      success: true,
      admin: formatAdminPublic(admin),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/** Issue a new token while the current one is still valid (extends session). */
exports.refresh = async (req, res) => {
  try {
    const admin = await prisma.admin.findUnique({
      where: { id: req.admin.id },
    });
    if (!admin) {
      return res.status(401).json({
        success: false,
        message: 'Account no longer exists — please sign in again',
      });
    }
    const token = signAdminToken(admin);
    res.json({
      success: true,
      message: 'Session refreshed',
      token,
      admin: formatAdminPublic(admin),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

