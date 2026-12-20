
const express = require("express");
const cors = require("cors");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const pdfParse = require("pdf-parse");
const mammoth = require("mammoth");

const app = express();
const PORT = 3000;

// =====================================
// CONFIGURATION
// =====================================

const uploadDir = path.join(__dirname, "uploads");

fs.mkdirSync(uploadDir, { recursive: true });

app.use(cors({
    origin: (origin, callback) => {
        if (
            !origin ||
            /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
        ) {
            return callback(null, true);
        }

        callback(new Error("Origin not allowed by CORS"));
    }
}));

app.use(express.json());

// In-memory document index.
// This is a prototype; it resets when the server restarts.
const documents = [];
const documentChunks = [];


// =====================================
// FILE UPLOAD CONFIGURATION
// =====================================

const upload = multer({
    storage: multer.memoryStorage(),

    limits: {
        fileSize: 10 * 1024 * 1024
    },

    fileFilter: (req, file, callback) => {
        const extension =
            path.extname(file.originalname).toLowerCase();

        const allowed = [".pdf", ".docx", ".txt"];

        if (!allowed.includes(extension)) {
            return callback(
                new Error("Only PDF, DOCX and TXT files are allowed.")
            );
        }

        callback(null, true);
    }
});


// =====================================
// TEXT EXTRACTION
// =====================================

async function extractDocumentText(file) {

    const extension =
        path.extname(file.originalname).toLowerCase();

    let text = "";
    let pages = [];

    // TXT
    if (extension === ".txt") {

        text = file.buffer.toString("utf8");

        pages = [{
            page: 1,
            text
        }];
    }

    // DOCX
    else if (extension === ".docx") {

        const result = await mammoth.extractRawText({
            buffer: file.buffer
        });

        text = result.value;

        pages = [{
            page: null,
            text
        }];
    }

    // PDF
    else if (extension === ".pdf") {

        const result = await pdfParse(file.buffer, {
            pagerender: async (pageData) => {

                const content =
                    await pageData.getTextContent();

                const pageText = content.items
                    .map(item => item.str)
                    .join(" ");

                pages.push({
                    page: pages.length + 1,
                    text: pageText
                });

                return pageText;
            }
        });

        text = result.text;

        // Fallback if page extraction returned no page details
        if (pages.length === 0 && text.trim()) {
            pages = [{
                page: null,
                text
            }];
        }
    }

    return {
        text: text.trim(),
        pages
    };
}


// =====================================
// SPLIT DOCUMENT INTO SEARCHABLE CHUNKS
// =====================================

function createChunks(document, pages) {

    const chunks = [];

    const chunkSize = 1000;
    const overlap = 150;

    for (const pageData of pages) {

        const pageText = pageData.text || "";

        if (!pageText.trim()) continue;

        for (
            let start = 0;
            start < pageText.length;
            start += chunkSize - overlap
        ) {

            const excerpt = pageText
                .slice(start, start + chunkSize)
                .trim();

            if (!excerpt) continue;

            chunks.push({
                document_id: document.document_id,
                document: document.filename,
                page: pageData.page,
                excerpt
            });
        }
    }

    return chunks;
}


// =====================================
// SEARCH HELPERS
// =====================================

const stopWords = new Set([
    "the", "and", "for", "that", "this",
    "with", "from", "what", "when", "where",
    "which", "who", "was", "were", "are",
    "is", "in", "on", "to", "of", "a",
    "an", "it", "by", "as", "at", "be",
    "about", "has", "have", "had", "do",
    "does", "did", "can", "could"
]);

function getSearchTerms(question) {

    return question
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter(word =>
            word.length > 1 && !stopWords.has(word)
        );
}


function searchEvidence(question) {

    const terms = getSearchTerms(question);

    if (!terms.length) return [];

    const results = [];

    for (const chunk of documentChunks) {

        const content = chunk.excerpt.toLowerCase();

        const matchedTerms = terms.filter(term =>
            content.includes(term)
        );

        if (matchedTerms.length === 0) continue;

        const relevance =
            matchedTerms.length / terms.length;

        results.push({
            ...chunk,
            relevance
        });
    }

    return results
        .sort((a, b) => b.relevance - a.relevance)
        .slice(0, 5);
}


// =====================================
// HEALTH CHECK
// =====================================

app.get("/", (req, res) => {

    res.json({
        message: "ForensicQuery backend is running!",
        status: "success"
    });

});


// =====================================
// UPLOAD AND INDEX DOCUMENT
// =====================================

app.post("/api/documents/upload", (req, res) => {

    upload.single("file")(req, res, async (error) => {

        if (error) {
            return res.status(400).json({
                message: error.message
            });
        }

        if (!req.file) {
            return res.status(400).json({
                message: "Please select a document."
            });
        }

        const documentId = crypto.randomUUID();

        const extension =
            path.extname(req.file.originalname).toLowerCase();

        const storedFilename =
            `${crypto.randomUUID()}${extension}`;

        const filePath =
            path.join(uploadDir, storedFilename);

        try {

            // Extract text
            const extracted = await extractDocumentText(req.file);

            if (!extracted.text) {

                return res.status(422).json({
                    message:
                        "No readable text found. This may be a scanned PDF requiring OCR."
                });
            }

            // Save uploaded file
            fs.writeFileSync(filePath, req.file.buffer);

            const document = {
                document_id: documentId,
                filename: req.file.originalname,
                stored_filename: storedFilename,
                size: req.file.size,
                type: extension,
                status: "indexed",
                uploaded_at: new Date().toISOString()
            };

            // Create searchable chunks
            const chunks = createChunks(
                document,
                extracted.pages
            );

            if (chunks.length === 0) {
                fs.unlinkSync(filePath);

                return res.status(422).json({
                    message: "No searchable text could be extracted."
                });
            }

            documents.push(document);
            documentChunks.push(...chunks);

            res.status(201).json({
                message: "Document uploaded and indexed successfully.",
                document_id: documentId,
                filename: document.filename,
                status: document.status,
                chunks_created: chunks.length
            });

        } catch (error) {

            console.error("Document processing error:", error);

            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
            }

            res.status(500).json({
                message: "Unable to process this document."
            });
        }
    });
});


// =====================================
// GET ALL DOCUMENTS
// =====================================

app.get("/api/documents", (req, res) => {

    res.json({
        documents
    });

});


// =====================================
// GET ONE DOCUMENT
// =====================================

app.get("/api/documents/:documentId", (req, res) => {

    const document = documents.find(
        item => item.document_id === req.params.documentId
    );

    if (!document) {
        return res.status(404).json({
            message: "Document not found."
        });
    }

    res.json(document);

});


// =====================================
// ASK QUESTIONS ACROSS DOCUMENTS
// =====================================

app.post("/api/chat", (req, res) => {

    const { case_id, question } = req.body;

    if (!question || !question.trim()) {
        return res.status(400).json({
            message: "Please enter a question."
        });
    }

    const matches = searchEvidence(question);

    if (matches.length === 0) {

        return res.json({
            case_id: case_id || "CASE001",
            answer:
                "I could not find supporting evidence for this question in the uploaded documents.",
            insufficient_evidence: true,
            citations: []
        });
    }

    const citations = matches.map(match => ({
        document_id: match.document_id,
        document: match.document,
        page: match.page,
        excerpt: match.excerpt,
        relevance: Number(match.relevance.toFixed(2))
    }));

    res.json({
        case_id: case_id || "CASE001",

        answer:
            "I found the following relevant passages in the uploaded documents. Please review the supporting excerpts before drawing a conclusion.",

        insufficient_evidence: false,

        citations
    });

});


// =====================================
// ERROR HANDLER
// =====================================

app.use((error, req, res, next) => {

    console.error(error);

    res.status(500).json({
        message: "An unexpected server error occurred."
    });

});


// =====================================
// START SERVER
// =====================================

app.listen(PORT, () => {

    console.log("----------------------------------");
    console.log("ForensicQuery Backend Started");
    console.log(`Server: http://localhost:${PORT}`);
    console.log("Document extraction and search enabled");
    console.log("----------------------------------");

});
