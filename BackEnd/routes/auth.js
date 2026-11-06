import express from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import db from '../database.js';

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key-change-in-production';
const SALT_ROUNDS = 10;

// Emails are matched case-insensitively so "Ann@x.com" and "ann@x.com" are one account.
const normalizeEmail = (email) => (typeof email === 'string' ? email.trim().toLowerCase() : '');
const isNonEmptyString = (value) => typeof value === 'string' && value.length > 0;

// Register
router.post('/register', (req, res) => {
  const { name, password, confirmPassword } = req.body ?? {};
  const email = normalizeEmail(req.body?.email);

  // Validation
  if (typeof name !== 'string' || !name.trim() || !email ||
      !isNonEmptyString(password) || !isNonEmptyString(confirmPassword)) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  if (password !== confirmPassword) {
    return res.status(400).json({ error: 'Passwords do not match' });
  }

  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  // Check if email already exists
  db.get('SELECT id FROM users WHERE LOWER(email) = ?', [email], (err, row) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }

    if (row) {
      return res.status(409).json({ error: 'Email already registered' });
    }

    // Hash password
    bcrypt.hash(password, SALT_ROUNDS, (err, hashedPassword) => {
      if (err) {
        return res.status(500).json({ error: 'Error hashing password' });
      }

      // Insert user
      db.run(
        'INSERT INTO users (name, email, password) VALUES (?, ?, ?)',
        [name.trim(), email, hashedPassword],
        function(err) {
          if (err) {
            return res.status(500).json({ error: 'Error creating user' });
          }

          const userId = this.lastID;

          // Create JWT token
          const token = jwt.sign({ userId, email }, JWT_SECRET, { expiresIn: '7d' });

          res.status(201).json({
            message: 'User registered successfully',
            userId,
            email,
            name: name.trim(),
            token
          });
        }
      );
    });
  });
});

// Login
router.post('/login', (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const password = req.body?.password;

  // Validation
  if (!email || !isNonEmptyString(password)) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  // Find user by email
  db.get('SELECT id, name, email, password FROM users WHERE LOWER(email) = ?', [email], (err, user) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }

    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Compare passwords
    bcrypt.compare(password, user.password, (err, isMatch) => {
      if (err) {
        return res.status(500).json({ error: 'Error comparing passwords' });
      }

      if (!isMatch) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      // Create JWT token
      const token = jwt.sign({ userId: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });

      res.json({
        message: 'Login successful',
        userId: user.id,
        email: user.email,
        name: user.name,
        token
      });
    });
  });
});

export default router;
