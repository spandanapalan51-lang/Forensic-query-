
const API_BASE_URL = "http://localhost:3000";

const API = {

    async request(endpoint, options = {}) {

        const response = await fetch(
            `${API_BASE_URL}${endpoint}`,
            options
        );

        const result = await response.json().catch(() => ({}));

        if (!response.ok) {
            throw new Error(
                result.message ||
                result.detail ||
                `Server error: ${response.status}`
            );
        }

        return result;
    },

    async askQuestion(question, caseId = "CASE001") {

        return this.request("/api/chat", {
            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({
                case_id: caseId,
                question: question
            })
        });
    },

    async uploadDocument(file) {

        const formData = new FormData();

        formData.append("file", file);

        return this.request("/api/documents/upload", {
            method: "POST",
            body: formData
        });
    },

    async getDocuments() {

        return this.request("/api/documents");
    },

    async getDocument(documentId) {

        return this.request(
            `/api/documents/${encodeURIComponent(documentId)}`
        );
    }
};
