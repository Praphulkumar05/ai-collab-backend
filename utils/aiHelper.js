// aiHelper.js
const axios = require("axios");

const PERPLEXITY_API_KEY = process.env.PERPLEXITY_API_KEY;
const PERPLEXITY_API_URL = "https://api.perplexity.ai/chat/completions";

const chatWithDoc = async (question, contextText) => {
  try {
    const payload = {
      model: "sonar-pro",
      messages: [
        {
          role: "user",
          content: `Context:\n${contextText}\n\nQuestion: ${question}`,
        },
      ],
      max_tokens: 400,
    };

    const response = await axios.post(PERPLEXITY_API_URL, payload, {
      headers: {
        Authorization: `Bearer ${PERPLEXITY_API_KEY}`,
        "Content-Type": "application/json",
      },
    });

    return response.data.choices?.[0]?.message?.content || "";
  } catch (err) {
    console.error("Perplexity API error:", err.response?.data || err.message);
    return "";
  }
};

module.exports = { chatWithDoc };
