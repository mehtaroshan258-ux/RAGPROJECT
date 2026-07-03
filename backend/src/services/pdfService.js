const PDFModel = require('../models/pdfModel');
const fs = require('fs');
const pdfParse = require('pdf-parse');

class PDFService {
    static async processPDF(filePath, filename, originalName) {
        try {
            console.log('📄 Processing PDF:', originalName);
            
            const dataBuffer = fs.readFileSync(filePath);
            const pdfData = await pdfParse(dataBuffer);
            const fullText = pdfData.text;
            
            if (!fullText || fullText.trim().length === 0) {
                throw new Error('No text found in PDF.');
            }
            
            const chunks = this.splitIntoChunks(fullText, 1000);
            console.log('✂️ Split into', chunks.length, 'chunks');
            
            const documentId = await PDFModel.saveDocument(
                filename,
                originalName,
                filePath
            );
            
            const chunksWithEmbeddings = chunks.map((chunk, index) => ({
                text: chunk,
                embedding: this.generateSimpleEmbedding(chunk)
            }));
            
            await PDFModel.saveChunks(documentId, chunksWithEmbeddings);
            
            return {
                documentId,
                totalChunks: chunks.length,
                totalWords: fullText.split(/\s+/).length
            };
        } catch (error) {
            console.error('❌ PDF processing error:', error);
            throw new Error(`PDF processing failed: ${error.message}`);
        }
    }

    static splitIntoChunks(text, chunkSize) {
        const chunks = [];
        const lines = text.split('\n');
        
        let currentChunk = '';
        for (const line of lines) {
            if ((currentChunk + line).length > chunkSize && currentChunk.length > 0) {
                chunks.push(currentChunk.trim());
                currentChunk = line;
            } else {
                currentChunk += (currentChunk ? '\n' : '') + line;
            }
        }
        
        if (currentChunk.trim()) {
            chunks.push(currentChunk.trim());
        }
        
        return chunks;
    }

    static generateSimpleEmbedding(text) {
        const words = text.toLowerCase().replace(/[^a-z\s]/g, '').split(/\s+/);
        const wordCount = {};
        words.forEach(word => {
            if (word.length > 2) {
                wordCount[word] = (wordCount[word] || 0) + 1;
            }
        });
        return wordCount;
    }

    static async answerQuestion(documentId, question) {
        try {
            console.log('❓ Question:', question);
            
            const allChunks = await PDFModel.getAllChunks(documentId);
            
            if (allChunks.length === 0) {
                return {
                    answer: "❌ No content found in this document.",
                    sources: []
                };
            }
            
            let searchQuestion = question
                .toLowerCase()
                .replace(/[?]/g, '')
                .trim();
            
            searchQuestion = searchQuestion
                .replace(/^(what|explain|define|tell me about)\s+(is|are|does|do|about)\s+/i, '')
                .trim();
            
            console.log('🔍 Searching for:', searchQuestion);
            
            let foundAnswer = null;
            let foundChunk = null;
            
            const fullText = allChunks.map(c => c.chunk_text).join('\n');
            const lines = fullText.split('\n');
            
            for (let i = 0; i < lines.length; i++) {
                let line = lines[i].trim();
                let lineLower = line.toLowerCase().replace(/[?]/g, '');
                
                let cleanLine = lineLower
                    .replace(/^q\d+\s*\.\s*/, '')
                    .replace(/^q\d+\s*/, '')
                    .replace(/^\d+\s*\.\s*/, '')
                    .replace(/^##\s*\d+\s*\.\s*/, '')
                    .trim();
                
                cleanLine = cleanLine
                    .replace(/^(what|explain|define)\s+(is|are|does|do|about)\s+/i, '')
                    .trim();
                
                let isMatch = false;
                
                if (cleanLine === searchQuestion) {
                    isMatch = true;
                }
                else {
                    const qWords = searchQuestion.split(' ').filter(w => w.length > 2);
                    const lWords = cleanLine.split(' ').filter(w => w.length > 2);
                    let matchCount = 0;
                    for (const qw of qWords) {
                        if (lWords.some(lw => lw === qw || lw.includes(qw) || qw.includes(lw))) {
                            matchCount++;
                        }
                    }
                    if (matchCount >= Math.min(qWords.length * 0.6, 2)) {
                        isMatch = true;
                    }
                }
                
                if (isMatch) {
                    // Extract answer from this line and following lines
                    let answer = this.extractAnswer(lines, i);
                    if (answer) {
                        foundAnswer = answer;
                        console.log('✅ Found:', answer);
                        break;
                    }
                }
            }
            
            if (!foundAnswer) {
                const patterns = [
                    new RegExp(`\\d+\\.\\s*${this.escapeRegex(searchQuestion)}\\?*\\s*([^\\n]+)`, 'i'),
                    new RegExp(`${this.escapeRegex(searchQuestion)}\\?*\\s*([^\\n]+)`, 'i'),
                ];
                
                for (const pattern of patterns) {
                    const match = fullText.match(pattern);
                    if (match && match[1]) {
                        let answer = match[1].trim();
                        answer = answer.replace(/^Answer[:\\s]*/i, '');
                        answer = answer.split(/Q\\d+\\.|\\d+\\./)[0].trim();
                        if (answer.length > 3) {
                            foundAnswer = answer;
                            console.log('✅ Found via pattern:', answer);
                            break;
                        }
                    }
                }
            }
            
            let finalAnswer = foundAnswer || "I couldn't find the answer to your question in this document.";
            finalAnswer = this.cleanAnswer(finalAnswer);
            
            await PDFModel.saveChatHistory(documentId, question, finalAnswer);
            
            return {
                answer: `📄 ${finalAnswer}`,
                sources: [{
                    index: 0,
                    preview: fullText.substring(0, 200) + '...'
                }]
            };
        } catch (error) {
            console.error('❌ Answer generation error:', error);
            throw new Error(`Answer generation failed: ${error.message}`);
        }
    }

    static extractAnswer(lines, questionIndex) {
        let answer = '';
        const currentLine = lines[questionIndex];
        
        const ansMatch = currentLine.match(/Answer[:\\s]*([^]*)/i);
        if (ansMatch && ansMatch[1]) {
            answer = ansMatch[1].trim();
            answer = answer.replace(/^Answer[:\\s]*/i, '');
            answer = answer.split(/Q\\d+\\.|\\d+\\./)[0].trim();
            return answer;
        }
        
        const parts = currentLine.split(/[?:]/);
        if (parts.length > 1) {
            let possible = parts.slice(1).join(':').trim();
            if (possible.length > 5) {
                possible = possible.split(/Q\\d+\\.|\\d+\\./)[0].trim();
                return possible;
            }
        }
        
        let answerParts = [];
        for (let i = questionIndex + 1; i < Math.min(questionIndex + 4, lines.length); i++) {
            const line = lines[i].trim();
            if (line.match(/^Q\\d|^\\d+\\.|^##/)) break;
            if (line) {
                let clean = line.replace(/^Answer[:\\s]*/i, '');
                if (clean && !clean.match(/^Q\\d|^\\d+\\./)) {
                    answerParts.push(clean);
                }
            }
        }
        
        if (answerParts.length > 0) {
            answer = answerParts.join(' ');
            answer = answer.split(/Q\\d+\\.|\\d+\\./)[0].trim();
            return answer;
        }
        
        return null;
    }

    static cleanAnswer(answer) {
        if (!answer) return '';
        
        answer = answer.replace(/^Answer[:\\s]*/i, '');
        answer = answer.replace(/^Q\\d+\\.?\\s*/i, '');
        answer = answer.replace(/^\\d+\\.?\\s*/, '');
        answer = answer.replace(/^##\\s*\\d+\\.?\\s*/, '');
        answer = answer.split(/(?:Q\\d+\\.|\\d+\\.\\s*)/)[0].trim();
        answer = answer.replace(/\\s+/g, ' ').trim();
        
        return answer;
    }

    static escapeRegex(string) {
        return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
}

module.exports = PDFService;