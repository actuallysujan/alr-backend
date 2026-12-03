const express = require('express');
const path = require('path');
const { pool } = require('../config/db');
const upload = require('../middleware/upload');

const router = express.Router();

const SELECT_COLUMNS =
  'id, title, image_name, image_path, mime_type, redirect_url, is_active, created_at';

const formatAd = (req, row) => {
  const baseUrl = (process.env.BASE_URL || `${req.protocol}://${req.get('host')}`).replace(
    /\/$/,
    ''
  );
  const imagePath = `/api/ads/${row.id}/image`;
  return {
    id: row.id,
    title: row.title,
    image_name: row.image_name,
    image_url: `${baseUrl}${imagePath}`,
    redirect_url: row.redirect_url,
    is_active: row.is_active,
    created_at: row.created_at,
  };
};

// 1. POST /api/ads - Upload and store ad image directly in PostgreSQL (Render-safe)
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
    const isActive =
      body.is_active === undefined
        ? true
        : body.is_active === 'true' || body.is_active === true;
    const singleActive = body.single_active === 'true' || body.single_active === true;

    const ext = path.extname(req.file.originalname).toLowerCase() || '.png';
    const imageName = `ad-${Date.now()}${ext}`;

    if (singleActive && isActive) {
      await pool.query('UPDATE ads SET is_active = FALSE WHERE is_active = TRUE');
    }

    const result = await pool.query(
      `INSERT INTO ads (title, image_name, image_path, mime_type, image_data, redirect_url, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING ${SELECT_COLUMNS}`,
      [
        title,
        imageName,
        `/uploads/${imageName}`,
        req.file.mimetype,
        req.file.buffer,
        redirectUrl,
        isActive,
      ]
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

// 2. GET /api/ads/active - Fetch active ad image(s) to show on Flutter after login
router.get('/active', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT ${SELECT_COLUMNS} FROM ads WHERE is_active = TRUE ORDER BY created_at DESC`
    );

    const ads = result.rows.map((row) => formatAd(req, row));

    return res.status(200).json({
      success: true,
      ad: ads[0] || null,
      ads,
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

// 3. GET /api/ads/:id/image - Serve raw image binary directly from PostgreSQL
router.get('/:id/image', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      'SELECT image_data, mime_type FROM ads WHERE id = $1',
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0].image_data) {
      return res.status(404).json({ success: false, message: 'Ad image not found.' });
    }

    const { image_data, mime_type } = result.rows[0];
    res.setHeader('Content-Type', mime_type || 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.send(image_data);
  } catch (error) {
    console.error('Error serving ad image:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to load ad image.',
      error: error.message,
    });
  }
});

// 4. GET /api/ads - List all ads (active + inactive)
router.get('/', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT ${SELECT_COLUMNS} FROM ads ORDER BY created_at DESC`
    );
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

// 5. PATCH /api/ads/:id/status - Toggle or set ad active/inactive status
router.patch('/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const body = req.body || {};

    let result;
    if (typeof body.is_active === 'boolean') {
      result = await pool.query(
        `UPDATE ads SET is_active = $1 WHERE id = $2 RETURNING ${SELECT_COLUMNS}`,
        [body.is_active, id]
      );
    } else {
      result = await pool.query(
        `UPDATE ads SET is_active = NOT is_active WHERE id = $1 RETURNING ${SELECT_COLUMNS}`,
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

// 6. DELETE /api/ads/:id - Delete an ad from PostgreSQL
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query('DELETE FROM ads WHERE id = $1 RETURNING id', [id]);

    if (result.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Ad not found.' });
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
