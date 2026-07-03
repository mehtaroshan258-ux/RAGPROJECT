const express = require('express');
const router = express.Router();
const PDFController = require('../controllers/pdfController');
const upload = require('../utils/fileUpload');

router.post('/upload', upload.single('pdf'), PDFController.uploadPDF);
router.post('/ask', PDFController.askQuestion);
router.get('/documents', PDFController.getAllDocuments);

module.exports = router;