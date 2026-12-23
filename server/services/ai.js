import { createGoogleGenerativeAI } from '@ai-sdk/google';;
import { generateObject } from 'ai';
import pMap from "p-map";

import {
    FileCodeSchema,
    FilePlanSchema,
    RevisionResultSchema
} from './aiSchemas.js';

import {
    buildFileCodeSystem,
    FILE_PLAN_SYSTEM,
    REVISE_SYSTEM
} from './prompts.js';

import { normalizeContent } from './contentNormalizer.js';

import {
    validateAndFixCode,
    validateRevisionContent,
    validateJSSyntax
} from './codeValidator.js';
// --- OpenRouter Model Client Setup ---
// const MODEL = process.env.OPENROUTER_MODEL || "gpt-6-luna";
// const MAX_CONCURRENCY = parseInt(process.env.AI_MAX_CONCURRENCY || "6", 10)

// const openrouter = createOpenAI({
//     baseURL: "https://openrouter.ai/api/v1",
//     apiKey: process.env.OPENROUTER_API_KEY,
// })

// const model = openrouter(MODEL);


// --- Anthropic Claude Model Setup ---

// --- Google Gemini Model Setup ---

const MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";

const MAX_CONCURRENCY = parseInt(
    process.env.AI_MAX_CONCURRENCY || "3",
    10
);

const google = createGoogleGenerativeAI({
    apiKey: process.env.GEMINI_API_KEY,
});

const model = google(MODEL);

// Generate a single file's code

async function generateSingleFile(file, allFiles, prompt, alreadyGeneratedFiles) {
    const system = buildFileCodeSystem(allFiles, alreadyGeneratedFiles);

    const userMsg = `Project: ${prompt}\n\nWrite the complete code for: ${file.path}\nPurpose: ${file.description}`;

    console.log(`[AI] Creating file: ${file.path}...`);

    let object;
    let code = "";

    const attempts = 3;
    const maxRepairAttempts = 3;

    // STEP 1: Generate initial code
    for (let i = 1; i <= attempts; i++) {
        try {
            ({ object } = await generateObject({
                model,
                schema: FileCodeSchema,
                system,
                prompt: userMsg,
                maxRetries: 2,
                abortSignal: AbortSignal.timeout(120_000),
            }));

            code = normalizeContent(object.code);

            if (!code.trim()) {
                throw new Error("Generated code is empty");
            }

            break;

        } catch (err) {
            console.error(`[AI] ${file.path} attempt ${i} failed: ${err.message}`);

            if (i === attempts) throw err;
        }
    }

    // STEP 2: Validate and fix generated code
    let validation = validateAndFixCode(code, file.path, {
        allPlannedFiles: allFiles
    });

    code = validation.code;

    // STEP 3: AI Self-Healing / Auto Repair
    for (let i = 1; i <= maxRepairAttempts; i++) {

        // Check validation errors
        const errors = validation.errors || [];

        if (errors.length === 0) {
            console.log(`[AI] No validation errors found: ${file.path}`);
            break;
        }

        console.log(`[AI] Error detected in ${file.path}`);
        console.log(`[AI] Starting repair attempt ${i}...`);

        if (i === maxRepairAttempts) {
            throw new Error(
                `Unable to fix ${file.path} after ${maxRepairAttempts} attempts:\n${errors.join("\n")}`
            );
        }

        // STEP 4: Send errors to AI for analysis and repair
        const repairPrompt = `
You are an expert senior software engineer and debugging specialist.

PROJECT:
${prompt}

FILE:
${file.path}

FILE PURPOSE:
${file.description}

CURRENT CODE:
\`\`\`
${code}
\`\`\`

ERRORS:
${errors.map((error, index) => `${index + 1}. ${error}`).join("\n")}

YOUR TASK:
1. Read and understand every error carefully.
2. Find the root cause of each error.
3. Fix all identified errors.
4. Maintain the existing functionality and design.
5. Do not remove working code unnecessarily.
6. Check imports, exports, dependencies and file paths.
7. Return the complete corrected file.
8. Do not return explanations or partial code.
`;

        try {
            const { object: repairedObject } = await generateObject({
                model,
                schema: FileCodeSchema,
                system,
                prompt: repairPrompt,
                maxRetries: 2,
                abortSignal: AbortSignal.timeout(120_000),
            });

            const repairedCode = normalizeContent(repairedObject.code);

            if (!repairedCode.trim()) {
                throw new Error("AI returned empty repaired code");
            }

            code = repairedCode;

            // STEP 5: Validate repaired code again
            validation = validateAndFixCode(code, file.path, {
                allPlannedFiles: allFiles
            });

            code = validation.code;

            console.log(`[AI] Repair attempt ${i} completed for ${file.path}`);

        } catch (err) {
            console.error(`[AI] Repair attempt ${i} failed: ${err.message}`);

            if (i === maxRepairAttempts) {
                throw err;
            }
        }
    }

    console.log(`[AI] Created file: ${file.path} (${code.length} chars)`);

    return { path: file.path, code };
}


// Generate project files: plan first, then build files in order with fallback retries
export async function generateProject(prompt, callbacks) {
    // Phase 1: Plan
    console.log(`[AI] Phase 1: Planning file structure for: "${prompt.slice(0, 80)}..."`);
    const { object: plan } = await generateObject({
        model,
        schema: FilePlanSchema,
        system: FILE_PLAN_SYSTEM,
        prompt: `Plan a React website for: ${prompt}`,
        maxRetries: 2,
    });

    if (!plan.files.find((f) => f.path === "/App.js")) {
        plan.files.unshift({
            path: "/App.js",
            description: "Main application entry point",
            exports: "default App",
            imports: ["./styles.css"],
        })
    }

    if (!plan.files.find((f) => f.path === "/styles.css")) {
        plan.files.push({
            path: "/styles.css",
            description: "Global CSS: Google Font import, keyframe animations, utility classes",
            exports: "none",
            imports: [],
        })
    }

    if (callbacks?.onPlan) {
        await callbacks.onPlan(plan)
    }

    console.log(`[AI] Phase 2: Generating ${plan.files.length} files in parallel (concurrency=${MAX_CONCURRENCY}): ${plan.files.map((f) => f.path).join(", ")}`);


    const files = {};
    let pendingFiles = plan.files.map((f) => ({ ...f }));

    const maxRetryRounds = 2;

    for (let round = 0; round <= maxRetryRounds; round++) {
        if (pendingFiles.length === 0) break;

        if (round > 0) {
            console.log(
                `[AI] Retry round ${round}/${maxRetryRounds} for ${pendingFiles.length} failed files: ${pendingFiles.map((f) => f.path).join(", ")}`,
            );
        }

        const results = await pMap(
            pendingFiles,
            async (file) => {
                try {
                    if (callbacks?.onFileStart) {
                        await callbacks.onFileStart(file.path)
                    }

                    const singleResult = await generateSingleFile(file, plan.files, prompt, files)

                    if (callbacks?.onFileComplete) {
                        await callbacks.onFileComplete(file.path, singleResult.code)
                    }
                    return { success: true, file, result: singleResult }
                } catch (err) {
                    return { success: false, file, error: err };
                }
            },
            { concurrency: MAX_CONCURRENCY },
        )

        const failedFiles = [];
        for (const entry of results) {
            if (entry.success) {
                const { path, code } = entry.result;
                files[path.startsWith("/") ? path : "/" + path] = code;
            } else {
                console.warn(`[AI] File ${entry.file.path} failed in round ${round}: ${entry.error?.message || entry.error}`);
                failedFiles.push(entry.file)
            }
        }
        pendingFiles = failedFiles;
    }

    if (pendingFiles.length > 0) {
        const failedPaths = pendingFiles.map((f) => f.path).join(", ");

        console.error(
            `[AI] Failed to generate ${pendingFiles.length} files after all retry rounds: ${failedPaths}`
        );

        for (const failedFile of pendingFiles) {
            const filePath = failedFile.path.startsWith("/")
                ? failedFile.path
                : "/" + failedFile.path;

            const ext = filePath.split(".").pop()?.toLowerCase();

            if (ext === "css") {
                files[filePath] =
                    `/* ${failedFile.description} — Generation failed, please retry */\n`;
            } else {
                files[filePath] =
                    "import React from 'react';\n\n" +
                    "// ⚠️ This file could not be generated. Please retry.\n" +
                    `// Purpose: ${failedFile.description}\n\n` +
                    "export default function Placeholder() {\n" +
                    "  return (\n" +
                    "    <div className='p-8 text-center text-zinc-400'>\n" +
                    "      <p>⚠️ Component failed to generate. Please try again.</p>\n" +
                    "    </div>\n" +
                    "  );\n" +
                    "}\n";
            }
        }
    }

    if (!files["/App.js"]) {
        throw new Error("AI did not generate /App.js entry point");
    }

    return { files, description: plan.projectDescription }
}

export async function reviseProject(prompt, manifest, relevantFiles, recentMessages) {
    const contextParts = [];

    contextParts.push("## Current Project Files (manifest)");
    contextParts.push("```");
    for (const f of manifest) {
        contextParts.push(`${f.path} (${f.hash}, ${f.size}B)`)
    }
    contextParts.push("```");

    if (Object.keys(relevantFiles).length > 0) {
        contextParts.push("\n## File Contents (for reference)");
        for (const [path, content] of Object.entries(relevantFiles)) {
            contextParts.push(`\n### ${path}\n\`\`\`\n${content}\n\`\`\``)
        }
    }

    if (recentMessages.length > 0) {
        contextParts.push("\n## Recent Conversation");
        for (const msg of recentMessages.slice(-3)) {
            contextParts.push(`${msg.role}: ${msg.content}`)
        }
    }

    contextParts.push(`\n## Revision Request\n${prompt}`);

    console.log("[AI] Revising project...");

    const { object: rawParsed } = await generateObject({
        model,
        schema: RevisionResultSchema,
        system: REVISE_SYSTEM,
        prompt: contextParts.join("\n"),
        maxRetries: 2
    })

    if (rawParsed && Array.isArray(rawParsed.operations)) {
        rawParsed.operations = rawParsed.operations.map((op) => {
            if (!op || typeof op !== "object") return op;

            let opStr = String(op.op || "").trim().toLowerCase();

            if (["create", "add", "new"].includes(opStr)) op.op = "create";
            else if (["update", "edit", "modify", "patch"].includes(opStr)) op.op = "update";
            else if (["delete", "remove", "del", "rm"].includes(opStr)) op.op = "delete";

            if (op.path && typeof op.path === "string" && !op.path.startsWith("/")) {
                op.path = "/" + op.path;
            }

            if (op.content) op.content = normalizeContent(op.content);
            if (op.search) op.search = normalizeContent(op.search);
            if (op.replace) op.replace = normalizeContent(op.replace);

            if (op.op === "create" && op.content) {
                const validation = validateRevisionContent(op.content, op.path, "create");
                op.content = validation.content;
                if (validation.warnings.length > 0) {
                    console.log(`[Validator] Revision Create adjustments for ${op.path}:\n  - ${validation.warnings.join("\n  - ")}`);
                }
            } else if (op.op === "update" && op.replace) {
                const validation = validateRevisionContent(op.replace, op.path, "update");
                op.replace = validation.content;
                if (validation.warnings.length > 0) {
                    console.log(`[Validator] Revision Update adjustments for ${op.path}:\n  - ${validation.warnings.join("\n  - ")}`);
                }
            }
            return op;
        })
    }
    return rawParsed;
}