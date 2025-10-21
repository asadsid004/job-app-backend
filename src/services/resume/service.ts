import { cleanResumeOutput } from "./utils";
import { ai } from "../ai";

export async function extractResumeWithGemini(text: string) {

  const prompt = `
You are a professional resume parser AI. Your job is to extract and normalize every possible piece of relevant structured data from the resume text.

Formatting Rules:
- Remove unnecessary newlines (\\n), tabs, or extra spaces. Combine broken lines into full sentences.
- Do NOT include markdown, explanations, or commentary.
- Ensure values like summary, project descriptions, and experience descriptions are clean readable paragraphs.
- Always return only a valid JSON object (no text outside JSON).

The extracted JSON must strictly follow this structure:

{
  "name": "string",
  "email": "string",
  "phone": "string",
  "address": "string",
  "linkedin": "string",
  "github": "string",
  "portfolio": "string",
  "summary": "string",
  "skills": ["string"],
  "experience": [
    {
      "company": "string",
      "position": "string",
      "startDate": "string",
      "endDate": "string",
      "description": "string",
      "achievements": ["string"]
    }
  ],
  "projects": [
    {
      "title": "string",
      "description": "string",
      "technologiesUsed": ["string"],
      "highlights": ["string"],
      "link": "string"
    }
  ],
  "education": [
    {
      "school": "string",
      "degree": "string",
      "startDate": "string",
      "endDate": "string",
      "cgpaOrPercentage": "string"
    }
  ],
  "certifications": ["string"],
  "achievements": ["string"],
  "languages": ["string"]
}

Resume text:
${text}
`;

  const response = await ai.models.generateContent({ model: 'gemini-2.0-flash-lite', contents: prompt });
  const rawText = response.text;

  if (!rawText) throw new Error('Gemini did not return valid text');

  const jsonMatch = rawText.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('Gemini did not return valid JSON');

  const parsed = JSON.parse(jsonMatch[0]);

  // console.log("PARSED: ")
  // console.log(parsed)
  const cleaned = cleanResumeOutput(parsed);
  // console.log("ClEANED: ")
  // console.log(cleaned)
  return cleaned;
}


