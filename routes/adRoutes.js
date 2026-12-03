const express = require('express');
const fs = require('fs');
const path = require('path');
const { pool } = require('../config/db');
const upload = require('../middleware/upload');

const router = express.Router();

const formatAd = (req, row) => {
  const baseUrl = (process.env.BASE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
  return {
    id: row.id,
    title: row.title,
    image_name: row.image_name,
    image_path: row.image_path,
    image_url: `${baseUrl}${row.image_path}`,
    redirect_url: row.redirect_url,
    is_active: row.is_active,
    created_at: row.created_at,
  };
};

// 1. POST /api/ads - Upload and store an ad image in backend + PostgreSQL
router.post('/', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'Please upload an image file using the "image" field.',
      });
    }

    const body = req.body || {};
    const title = body.title || null;
    const redirectUrl = body.redirect_url || null;
    const isActive = body.is_active === undefined ? true : body.is_active === 'true' || body.is_active === true;
    const singleActive = body.single_active === 'true' || body.single_active === true;

    const imageName = req.file.filename;
    const imagePath = `/uploads/${imageName}`;

    // Optional: deactivate previous ads if only 1 active post-login ad is desired
    if (singleActive && isActive) {
      await pool.query('UPDATE ads SET is_active = FALSE WHERE is_active = TRUE');
    }

    const result = await pool.query(
      `INSERT INTO ads (title, image_name, image_path, redirect_url, is_active)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [title, imageName, imagePath, redirectUrl, isActive]
    );

    return res.status(201).json({
      success: true,
      message: 'Ad image uploaded successfully.',
      ad: formatAd(req, result.rows[0]),
    });
  } catch (error) {
    console.error('Error uploading ad:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to upload ad image.',
      error: error.message,
    });
  }
});

// 2. GET /api/ads/active - Fetch active ad image(s) to show on frontend after login
router.get('/active', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM ads WHERE is_active = TRUE ORDER BY created_at DESC'
    );

    const ads = result.rows.map((row) => formatAd(req, row));

    return res.status(200).json({
      success: true,
      ad: ads[0] || null, // Latest active ad (ideal for a single post-login popup/banner)
      ads,                // All active ads (in case frontend displays multiple/carousel)
    });
  } catch (error) {
    console.error('Error fetching active ads:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch active ad.',
      error: error.message,
    });
  }
});

// 3. GET /api/ads - List all ads (active + inactive) for admin/management
router.get('/', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM ads ORDER BY created_at DESC');
    const ads = result.rows.map((row) => formatAd(req, row));

    return res.status(200).json({
      success: true,
      count: ads.length,
      ads,
    });
  } catch (error) {
    console.error('Error fetching ads:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch ads.',
      error: error.message,
    });
  }
});

// 4. PATCH /api/ads/:id/status - Toggle or set ad active/inactive status
router.patch('/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const body = req.body || {};

    let result;
    if (typeof body.is_active === 'boolean') {
      result = await pool.query(
        'UPDATE ads SET is_active = $1 WHERE id = $2 RETURNING *',
        [body.is_active, id]
      );
    } else {
      result = await pool.query(
        'UPDATE ads SET is_active = NOT is_active WHERE id = $1 RETURNING *',
        [id]
      );
    }

    if (result.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Ad not found.' });
    }

    return res.status(200).json({
      success: true,
      message: 'Ad status updated.',
      ad: formatAd(req, result.rows[0]),
    });
  } catch (error) {
    console.error('Error updating ad status:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to update ad status.',
      error: error.message,
    });
  }
});

// 5. DELETE /api/ads/:id - Delete an ad from PostgreSQL and remove its image file
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query('DELETE FROM ads WHERE id = $1 RETURNING *', [id]);

    if (result.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Ad not found.' });
    }

    const deletedAd = result.rows[0];
    const filePath = path.join(__dirname, '..', 'uploads', deletedAd.image_name);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    return res.status(200).json({
      success: true,
      message: 'Ad deleted successfully.',
    });
  } catch (error) {
    console.error('Error deleting ad:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to delete ad.',
      error: error.message,
    });
  }
});

module.exports = router;
