import { GoogleGenAI, Modality } from "@google/genai";

// ====== API Key Management (localStorage) ======
const API_KEY_STORAGE = 'gemini_api_key';
const MODEL_STORAGE = 'selected_model';

let aiInstance: GoogleGenAI | null = null;

export const getApiKey = (): string => {
  return localStorage.getItem(API_KEY_STORAGE) || '';
};

export const setApiKey = (key: string): void => {
  localStorage.setItem(API_KEY_STORAGE, key);
  aiInstance = null; // Force re-initialization
};

export const getSelectedModel = (): string => {
  return localStorage.getItem(MODEL_STORAGE) || 'gemini-3-flash-preview';
};

export const setSelectedModel = (model: string): void => {
  localStorage.setItem(MODEL_STORAGE, model);
};

const getAI = (): GoogleGenAI => {
  const key = getApiKey();
  if (!key) {
    throw new Error('API_KEY_MISSING');
  }
  if (!aiInstance) {
    aiInstance = new GoogleGenAI({ apiKey: key });
  }
  return aiInstance;
};

// ====== Model Fallback & Retry ======
export const TEXT_MODELS = [
  'gemini-3-flash-preview',
  'gemini-3-pro-preview',
  'gemini-2.5-flash',
];

export const IMAGE_MODEL = 'gemini-2.5-flash-image';
export const TTS_MODEL = 'gemini-2.5-flash-preview-tts';

interface RetryOptions {
  models: string[];
  onModelChange?: (model: string) => void;
}

async function callWithRetry<T>(
  fn: (model: string) => Promise<T>,
  options: RetryOptions
): Promise<T> {
  const { models, onModelChange } = options;
  let lastError: any = null;

  for (const model of models) {
    try {
      if (onModelChange) onModelChange(model);
      return await fn(model);
    } catch (err: any) {
      lastError = err;
      const status = err?.status || err?.httpStatusCode || 0;
      const message = err?.message || '';
      const isRetryable =
        status === 429 ||
        status === 503 ||
        message.includes('RESOURCE_EXHAUSTED') ||
        message.includes('overloaded') ||
        message.includes('rate limit');

      console.warn(`Model "${model}" failed${isRetryable ? ' (retryable)' : ''}: ${message}`);

      if (!isRetryable) {
        throw err; // Non-retryable error, fail immediately
      }
      // Continue to next model
    }
  }
  throw lastError;
}

// ====== Types ======
export interface VocabularyItem {
  word: string;
  ipa: string;
  meaning: string;
}

export interface ContentGenerationResult {
  prompt: string;
  readingText: string;
  topicName: string;
  translation: string;
  vocabulary: VocabularyItem[];
}

export type EnglishLevel = "Starters" | "Movers" | "Flyers" | "A1" | "A2" | "B1" | "B2";

export const generateContent = async (
  input: string,
  level: EnglishLevel,
  imageData?: string,
  onModelChange?: (model: string) => void
): Promise<ContentGenerationResult> => {
  const systemInstruction = `You are an expert educational content creator for English learners, strictly following the CEFR (Common European Framework of Reference for Languages) and Cambridge English Qualifications standards.
  
  Your task is to generate:
  1. An image generation prompt for a children's book illustration (2D vector, vibrant, clean).
  2. A reading passage in English appropriate for the level: ${level}.
  3. A short, catchy title/topic name for this lesson (max 5 words).
  4. A Vietnamese translation of the reading passage.
  5. A list of 3-5 key vocabulary words from the text with their IPA pronunciation and Vietnamese meaning.
  
  CEFR & Cambridge Level Guidelines:
  ... (rest of the guidelines) ...
  
  Output the result in JSON format with these keys: "prompt", "readingText", "topicName", "translation", "vocabulary".
  - "prompt": string (English)
  - "readingText": string (English)
  - "topicName": string (English)
  - "translation": string (Vietnamese)
  - "vocabulary": array of objects { "word": string, "ipa": string, "meaning": string }
  
  The "prompt" should be in English, describing the visual scene.
  The "readingText" should be the educational passage.
  The "topicName" should be a specific title for the lesson based on the topic provided.`;

  const parts: any[] = [{ text: `Topic: ${input}\nLevel: ${level}` }];
  if (imageData) {
    parts.push({
      inlineData: {
        mimeType: "image/jpeg",
        data: imageData.split(",")[1],
      },
    });
  }

  return callWithRetry(
    async (model) => {
      const response = await getAI().models.generateContent({
        model,
        contents: { parts },
        config: {
          systemInstruction,
          responseMimeType: "application/json"
        },
      });

      try {
        const result = JSON.parse(response.text || "{}");
        return {
          prompt: result.prompt || "",
          readingText: result.readingText || "",
          topicName: result.topicName || input || "General English",
          translation: result.translation || "",
          vocabulary: result.vocabulary || []
        };
      } catch (e) {
        console.error("Failed to parse JSON response", e);
        return {
          prompt: "",
          readingText: "",
          topicName: input || "General English",
          translation: "",
          vocabulary: []
        };
      }
    },
    { models: TEXT_MODELS, onModelChange }
  );
};

export const generateImage = async (
  prompt: string,
  aspectRatio: "1:1" | "3:4" | "4:3" | "9:16" | "16:9" = "1:1"
): Promise<string> => {
  const response = await getAI().models.generateContent({
    model: IMAGE_MODEL,
    contents: {
      parts: [{ text: prompt }],
    },
    config: {
      imageConfig: {
        aspectRatio,
      },
    },
  });

  for (const part of response.candidates?.[0]?.content?.parts || []) {
    if (part.inlineData) {
      return `data:image/png;base64,${part.inlineData.data}`;
    }
  }

  throw new Error("No image data returned from Gemini");
};

function pcmToWav(base64Pcm: string, sampleRate: number = 24000): string {
  const binaryString = atob(base64Pcm);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }

  const buffer = new ArrayBuffer(44 + bytes.length);
  const view = new DataView(buffer);

  // RIFF identifier
  view.setUint32(0, 0x52494646, false); // "RIFF"
  // file length
  view.setUint32(4, 36 + bytes.length, true);
  // RIFF type
  view.setUint32(8, 0x57415645, false); // "WAVE"
  // format chunk identifier
  view.setUint32(12, 0x666d7420, false); // "fmt "
  // format chunk length
  view.setUint32(16, 16, true);
  // sample format (raw PCM = 1)
  view.setUint16(20, 1, true);
  // channel count (mono = 1)
  view.setUint16(22, 1, true);
  // sample rate
  view.setUint32(24, sampleRate, true);
  // byte rate (sample rate * block align)
  view.setUint32(28, sampleRate * 2, true);
  // block align (channel count * bytes per sample)
  view.setUint16(32, 2, true);
  // bits per sample
  view.setUint16(34, 16, true);
  // data chunk identifier
  view.setUint32(36, 0x64617461, false); // "data"
  // data chunk length
  view.setUint32(40, bytes.length, true);

  // write PCM data
  const pcmView = new Uint8Array(buffer, 44);
  pcmView.set(bytes);

  const blob = new Blob([buffer], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

export const generateAudio = async (text: string, level: EnglishLevel): Promise<string> => {
  let speedInstruction = "Read at a natural pace";
  if (["Starters", "Movers", "Flyers"].includes(level)) {
    speedInstruction = "Read very slowly and clearly, with long pauses between sentences, suitable for young children";
  } else if (["A1", "A2"].includes(level)) {
    speedInstruction = "Read slowly and clearly, suitable for elementary learners";
  }

  const response = await getAI().models.generateContent({
    model: TTS_MODEL,
    contents: [{ parts: [{ text: `${speedInstruction}: ${text}` }] }],
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: 'Kore' },
        },
      },
    },
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (base64Audio) {
    return pcmToWav(base64Audio);
  }

  console.error("Gemini TTS Response:", JSON.stringify(response, null, 2));
  throw new Error("No audio data returned from Gemini");
};

export interface EvaluationResult {
  score: number;
  feedback: string;
  strengths: string[];
  improvements: string[];
}

export const evaluateSpeech = async (
  originalText: string,
  audioData: string,
  level: EnglishLevel,
  onModelChange?: (model: string) => void
): Promise<EvaluationResult> => {
  const systemInstruction = `You are Ms Ly English, a dedicated and encouraging English teacher. Your goal is to help students improve their speaking skills while maintaining high standards.
  
  You will receive:
  1. The original text the student was supposed to read.
  2. An audio recording of the student reading that text.
  
  Your task is to:
  - Transcribe the audio (internally).
  - Compare it with the original text WORD BY WORD.
  - Evaluate the student's performance based on the ${level} level criteria.
  - Provide a score on a scale of 10.0 (e.g., 8.5).
  - Provide constructive feedback in Vietnamese, acting like a real teacher (Ms Ly English).
  - List strengths and areas for improvement.
  
  EVALUATION GUIDELINES (Ms Ly English):
  1. CONTENT ACCURACY: Check if the student reads the words correctly. Small pronunciation errors are okay for lower levels (${level}).
  2. COMPLETENESS: Check if the student attempted to read the entire text.
     - BE CAREFUL: Sometimes the audio might be quiet at the end or have background noise. Do not quickly assume the student "stopped" if you can hear some faint speech or if most of the text was read.
     - If the student clearly stops very early (e.g., only reads 1-2 sentences of a long paragraph), then the score should be lower (below 5.0).
     - If the student reads almost everything but misses the last few words, just mention it in feedback but don't drop the score below 7.0 if the rest was good.
  
  TEACHER FEEDBACK STYLE:
  - Always start with a warm greeting ("Chào con, cô Ly đây!").
  - Be encouraging and positive. Use phrases like "Cô rất khen ngợi...", "Con làm tốt lắm...", "Cô tin con sẽ...".
  - If the score is low, explain the reason clearly but gently. 
    * Instead of "Con chưa hoàn thành", say "Cô thấy con đọc rất hay nhưng hình như đoạn cuối micro chưa thu được tiếng của con, con thử lại nhé!"
  - Mention specific words that were pronounced well or need work.
  
  SCORING SCALE (0-10):
  - 9.0 - 10.0: Excellent. Read the whole text with great pronunciation and rhythm.
  - 7.5 - 8.9: Very good. Read the whole text with some minor pronunciation mistakes.
  - 6.0 - 7.4: Good. Read most of the text (over 80%) but has several pronunciation errors or hesitations.
  - 4.0 - 5.9: Fair. Read about 50-70% of the text or has many errors.
  - 1.0 - 3.9: Poor. Read only a small part or very low accuracy.
  - 0.0 - 0.9: No recognizable speech.
  
  Output the result in JSON format with these keys: "score", "feedback", "strengths" (array), "improvements" (array).`;

  return callWithRetry(
    async (model) => {
      const response = await getAI().models.generateContent({
        model,
        contents: [
          {
            parts: [
              { text: `Original Text: ${originalText}\nTarget Level: ${level}` },
              {
                inlineData: {
                  mimeType: "audio/wav",
                  data: audioData,
                },
              },
            ],
          },
        ],
        config: {
          systemInstruction,
          responseMimeType: "application/json"
        },
      });

      try {
        const result = JSON.parse(response.text || "{}");
        return {
          score: result.score || 0,
          feedback: result.feedback || "Không thể đánh giá.",
          strengths: result.strengths || [],
          improvements: result.improvements || []
        };
      } catch (e) {
        console.error("Failed to parse evaluation response", e);
        throw new Error("Failed to evaluate speech");
      }
    },
    { models: TEXT_MODELS, onModelChange }
  );
};
