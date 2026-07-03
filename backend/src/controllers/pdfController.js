const PDFService = require('../services/pdfService');
const fs = require('fs');
const path = require('path');

class PDFController {
    static async uploadPDF(req, res) {
        try {
            if (!req.file) {
                return res.status(400).json({
                    success: false,
                    error: 'No file uploaded'
                });
            }

            const { filename, originalname, path: filePath } = req.file;
            
            const result = await PDFService.processPDF(
                filePath,
                filename,
                originalname
            );
            
            res.status(201).json({
                success: true,
                message: 'PDF uploaded and processed successfully',
                data: result
            });
        } catch (error) {
            console.error('Upload error:', error);
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }

    static async askQuestion(req, res) {
        try {
            const { documentId, question } = req.body;
            
            if (!documentId || !question) {
                return res.status(400).json({
                    success: false,
                    error: 'Document ID and question are required'
                });
            }
            
            const result = await PDFService.answerQuestion(documentId, question);
            
            res.status(200).json({
                success: true,
                data: result
            });
        } catch (error) {
            console.error('Question error:', error);
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }

    static async getAllDocuments(req, res) {
        try {
            const PDFModel = require('../models/pdfModel');
            const documents = await PDFModel.getAllDocuments();
            
            res.status(200).json({
                success: true,
                data: documents
            });
        } catch (error) {
            console.error('Get documents error:', error);
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }
}

module.exports = PDFController;