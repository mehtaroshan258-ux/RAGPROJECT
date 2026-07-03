const pool = require('../config/database');

class PDFModel {
    static async saveDocument(filename, originalName, filePath) {
        const [result] = await pool.query(
            'INSERT INTO documents (filename, original_name, file_path) VALUES (?, ?, ?)',
            [filename, originalName, filePath]
        );
        return result.insertId;
    }

    static async saveChunks(documentId, chunks) {
        const values = chunks.map((chunk, index) => [
            documentId,
            chunk.text,
            index,
            JSON.stringify(chunk.embedding)
        ]);

        const [result] = await pool.query(
            'INSERT INTO chunks (document_id, chunk_text, chunk_index, embedding) VALUES ?',
            [values]
        );
        return result;
    }

    static async getAllChunks(documentId) {
        const [rows] = await pool.query(
            `SELECT chunk_text, chunk_index 
             FROM chunks 
             WHERE document_id = ? 
             ORDER BY chunk_index ASC`,
            [documentId]
        );
        return rows;
    }

    static async getAllDocuments() {
        const [rows] = await pool.query(
            'SELECT id, original_name, uploaded_at FROM documents ORDER BY uploaded_at DESC'
        );
        return rows;
    }

    static async getDocumentById(id) {
        const [rows] = await pool.query(
            'SELECT * FROM documents WHERE id = ?',
            [id]
        );
        return rows[0];
    }

    static async saveChatHistory(documentId, question, answer) {
        const [result] = await pool.query(
            'INSERT INTO chat_history (document_id, question, answer) VALUES (?, ?, ?)',
            [documentId, question, answer]
        );
        return result;
    }

    static async getChatHistory(documentId) {
        const [rows] = await pool.query(
            'SELECT question, answer, asked_at FROM chat_history WHERE document_id = ? ORDER BY asked_at DESC LIMIT 10',
            [documentId]
        );
        return rows;
    }
}

module.exports = PDFModel;