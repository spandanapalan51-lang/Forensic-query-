
// CREATE LUCIDE ICONS
lucide.createIcons();


// =====================================
// PAGE NAVIGATION
// =====================================

const navLinks = document.querySelectorAll("[data-page]");
const pages = document.querySelectorAll(".page");

navLinks.forEach(link => {
    link.addEventListener("click", (e) => {
        e.preventDefault();

        const pageName = link.dataset.page;
        const targetPage = document.getElementById(pageName);

        if (!targetPage) return;

        pages.forEach(page => {
            page.classList.remove("active");
        });

        targetPage.classList.add("active");

        document.querySelectorAll(".nav-link").forEach(item => {
            item.classList.remove("active");
        });

        document.querySelector(
            `.nav-link[data-page="${pageName}"]`
        )?.classList.add("active");
    });
});


// =====================================
// CHAT ELEMENTS
// =====================================

const chatForm = document.getElementById("chat-form");

const chatMessages =
    document.getElementById("chat-messages");

const evidenceContainer =
    document.getElementById("evidence-container");

const questionInput =
    document.getElementById("question-input");


// =====================================
// DISPLAY CHAT MESSAGE
// =====================================

function addMessage(message, type) {

    const div = document.createElement("div");

    div.className =
        type === "user"
            ? "user-message"
            : "bot-message";

    div.textContent = message;

    chatMessages.appendChild(div);

    chatMessages.scrollTop =
        chatMessages.scrollHeight;
}


// =====================================
// LOADING INDICATOR
// =====================================

function showLoading() {

    const loading = document.createElement("div");

    loading.id = "chat-loading";
    loading.className = "bot-message";

    loading.textContent =
        "Searching case documents...";

    chatMessages.appendChild(loading);

    chatMessages.scrollTop =
        chatMessages.scrollHeight;
}


function hideLoading() {

    document.getElementById("chat-loading")?.remove();
}


// =====================================
// DISPLAY SUPPORTING EVIDENCE
// =====================================

function showCitations(citations = []) {

    evidenceContainer.innerHTML = "";

    if (!Array.isArray(citations) || citations.length === 0) {
        return;
    }

    const heading = document.createElement("h3");

    heading.textContent = "Supporting Evidence";
    heading.style.margin = "20px 0 12px";

    evidenceContainer.appendChild(heading);

    citations.forEach(citation => {

        const card = document.createElement("div");

        card.className = "evidence-card";

        // Document name
        const title = document.createElement("h4");

        title.textContent =
            citation.document || "Unknown document";

        // Page number
        const page = document.createElement("p");

        page.textContent =
            `Page: ${citation.page ?? "Not specified"}`;

        // Source ID
        const sourceId = document.createElement("small");

        sourceId.textContent =
            `Source ID: ${citation.document_id || "Not supplied"}`;

        // Evidence excerpt
        const excerpt = document.createElement("p");

        excerpt.className = "evidence-excerpt";

        excerpt.textContent =
            citation.excerpt || "No excerpt supplied.";

        // Relevance score
        const relevance = document.createElement("p");

        if (typeof citation.relevance === "number") {
            relevance.textContent =
                `Retrieval relevance: ${citation.relevance}`;
        }

        // Toggle source excerpt
        const toggle = document.createElement("button");

        toggle.className = "secondary-btn";

        toggle.textContent = "Hide source excerpt";

        toggle.addEventListener("click", () => {

            excerpt.hidden = !excerpt.hidden;

            toggle.textContent = excerpt.hidden
                ? "View source excerpt"
                : "Hide source excerpt";
        });

        card.append(
            title,
            page,
            sourceId,
            excerpt
        );

        if (typeof citation.relevance === "number") {
            card.appendChild(relevance);
        }

        card.appendChild(toggle);

        evidenceContainer.appendChild(card);
    });
}


// =====================================
// CHAT FORM SUBMISSION
// =====================================

if (chatForm) {

    chatForm.addEventListener("submit", async (event) => {

        event.preventDefault();

        const question = questionInput.value.trim();

        if (!question) return;

        // Display user question
        addMessage(question, "user");

        questionInput.value = "";

        evidenceContainer.innerHTML = "";

        // Show loading
        showLoading();

        const sendButton =
            chatForm.querySelector('button[type="submit"]') ||
            chatForm.querySelector("button");

        if (sendButton) {
            sendButton.disabled = true;
        }

        try {

            // Send question to backend
            const result = await API.askQuestion(question);

            hideLoading();

            // Display backend answer
            if (result.insufficient_evidence === true) {

                addMessage(
                    result.answer ||
                    "Insufficient evidence was found in the uploaded documents.",
                    "bot"
                );

            } else {

                addMessage(
                    result.answer ||
                    "The backend returned no answer.",
                    "bot"
                );
            }

            // Display supporting citations
            showCitations(result.citations || []);

        } catch (error) {

            hideLoading();

            console.error("Chat API error:", error);

            addMessage(
                "Unable to retrieve an answer: " +
                error.message,
                "bot"
            );

        } finally {

            if (sendButton) {
                sendButton.disabled = false;
            }

            lucide.createIcons();
        }
    });
}


// =====================================
// DOCUMENT UPLOAD
// =====================================

const fileInput =
    document.getElementById("file-input");

const uploadButton =
    document.getElementById("upload-btn");

const fileList =
    document.getElementById("file-list");

const uploadStatus =
    document.getElementById("upload-status");


if (uploadButton && fileInput) {

    uploadButton.addEventListener("click", () => {
        fileInput.click();
    });

    fileInput.addEventListener("change", async () => {

        const files = Array.from(fileInput.files);

        if (!files.length) return;

        for (const file of files) {

            const fileItem = document.createElement("p");

            fileItem.textContent =
                `Uploading ${file.name}...`;

            fileList?.appendChild(fileItem);

            try {

                // Upload document to backend
                const result =
                    await API.uploadDocument(file);

                fileItem.textContent =
                    `✓ ${file.name} uploaded successfully`;

                fileItem.className = "upload-success";

                if (uploadStatus) {
                    uploadStatus.textContent =
                        result.message ||
                        `${file.name} uploaded successfully.`;
                }

            } catch (error) {

                console.error("Upload error:", error);

                fileItem.textContent =
                    `✗ ${file.name}: ${error.message}`;

                fileItem.className = "upload-error";

                if (uploadStatus) {
                    uploadStatus.textContent =
                        `Upload failed: ${error.message}`;
                }
            }
        }

        // Allow selecting the same file again
        fileInput.value = "";
    });
}

// =====================================
// DASHBOARD STATISTICS
// =====================================

let queryCount = 0;

function updateQueryCount() {
    const counter = document.getElementById("queries-processed");

    if (counter) {
        counter.textContent = queryCount;
    }
}


// Increment after a successful chat request.
// Add queryCount++ and updateQueryCount() immediately
// after receiving a successful API response.


// =====================================
// UPDATE DOCUMENT COUNTERS
// =====================================

function updateDocumentCounters() {

    const total = document.getElementById("total-documents");
    const indexed = document.getElementById("indexed-documents");

    const uploadedFiles = fileList
        ? fileList.querySelectorAll(".upload-success").length
        : 0;

    if (total) {
        total.textContent = uploadedFiles;
    }

    if (indexed) {
        // Upload success does not necessarily mean indexing is complete.
        indexed.textContent = "—";
    }
}
