require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const multer = require('multer');
const { initDb } = require('./config/db');
const adRoutes = require('./routes/adRoutes');

const app = express();
const PORT = process.env.PORT || 5000;

// Trust reverse proxy (Nginx, Cloudflare, Render, AWS, etc.) so req.protocol is 'https' in prod
app.set('trust proxy', true);

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve uploaded ad images statically
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Health check
app.get('/', (_req, res) => {
  res.json({ success: true, message: 'Ad Image Backend API is running.' });
});

// Ad API routes
app.use('/api/ads', adRoutes);

// Multer & general error handler
app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ success: false, message: err.message });
  }
  if (err) {
    return res.status(400).json({ success: false, message: err.message });
  }
});

// Initialize PostgreSQL table and start server
initDb()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialize database:', err);
    process.exit(1);
  });
