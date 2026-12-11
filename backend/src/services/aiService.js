import { GoogleGenAI } from "@google/genai";

let aiClient = null;

function getGeminiClient() {
    if (!aiClient) {
        if (!process.env.GEMINI_API_KEY) {
            throw new Error("GEMINI_API_KEY is missing from your .env file.");
        }
        aiClient = new GoogleGenAI({
            apiKey: process.env.GEMINI_API_KEY,
        });
    }
    return aiClient;
}

export async function generateAIResponse({ prompt, contextData }) {
    if (process.env.MOCK_AI === "true") {
        return {
            reply: "[MOCK AI RESPONSE] Stress test mode active.",
            mocked: true,
        };
    }

    const ai = getGeminiClient();

    const fullPrompt = contextData
        ? `Context Data:\n${JSON.stringify(contextData)}\n\nRequest: ${prompt}`
        : prompt;

    const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: fullPrompt,
        config: {
            systemInstruction:
                "You are an AI assistant for an inventory, ordering, and forecasting system. Give concise, actionable answers based on the provided data.",
            temperature: 0.3,
        },
    });

    return {
        reply: response.text,
        mocked: false,
    };
}