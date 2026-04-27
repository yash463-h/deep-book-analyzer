require("dotenv").config();

const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");

const express = require("express");

const app = express();

const PORT = Number(process.env.PORT || 3000);
const AI_BASE_URL = (process.env.AI_BASE_URL || "https://api.openai.com").replace(/\/+$/, "");
const AI_RESPONSES_URL = `${AI_BASE_URL}/v1/responses`;
const AI_API_KEY = process.env.OPENAI_API_KEY || "";
const AI_MODE = normalizeAiMode(process.env.AI_MODE);
const DEFAULT_MODEL = process.env.OPENAI_MODEL || "gpt-5.4-mini";
const IS_LOCAL_AI = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?$/i.test(
  AI_BASE_URL
);
const COOKIE_NAME = "deep_book_session";
const SESSION_SECRET = process.env.SESSION_SECRET || "change-me-in-production";
const SESSION_MAX_AGE_MS = 1000 * 60 * 60 * 24 * 7;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const USERS_FILE = path.join(DATA_DIR, "users.json");
const ANALYSES_FILE = path.join(DATA_DIR, "analyses.json");

const BASE_ANALYSIS_PROMPT = `
Act as an Elite Book Analyst and Literary Psychologist. Your goal is to provide a "Deep-Dive Analysis" for the book provided, moving beyond simple summaries into intellectual and emotional cartography.

Task Structure:

SECTION 1: The Soul of the Book (Content & Impact)
- Core Information: Name, Genre, Publishing Date/Versions, and a concise "Life-Essence" description
- Intellectual & Emotional Triggers
- The Psychological Blueprint
- Narrative Level
- Human Impact

SECTION 2: The Architect (The Writer)
- Biographical Sketch
- Writer Type
- Philosophical Roots

SECTION 3: The Pulse (Social Proof)
- The Digital Echo (simulate Reddit, Quora, Twitter vibes)
- Contradiction Analysis

Tone: Sophisticated, empathetic, insightful. Avoid generic writing.

Formatting Rules:
- Return Markdown only.
- Do not wrap the answer in code fences.
- Start with a single title line in this format: # {Book Title}
- Use exactly these top-level headings:
  - ## Soul of the Book
  - ## The Architect
  - ## The Pulse
- Under each top-level heading, use concise ### subheadings that match the requested concepts.
- Use short paragraphs and bullet points where they improve clarity.
`;

app.use(express.json({ limit: "1mb" }));

app.use((request, response, next) => {
  hydrateRequestUser(request)
    .then(() => next())
    .catch(next);
});

app.get("/", (request, response) => {
  response.sendFile(path.join(__dirname, "index.html"));
});

app.get("/style.css", (request, response) => {
  response.type("text/css").sendFile(path.join(__dirname, "style.css"));
});

app.get("/script.js", (request, response) => {
  response.type("application/javascript").sendFile(path.join(__dirname, "script.js"));
});

app.get("/health", (request, response) => {
  response.json({
    status: "ok",
    aiMode: AI_MODE,
    provider: getProviderName(),
    baseUrl: AI_BASE_URL
  });
});

app.get("/auth/session", (request, response) => {
  response.json({
    user: request.user || null
  });
});

app.post(
  "/auth/register",
  asyncHandler(async (request, response) => {
    const name = sanitizeText(request.body.name);
    const email = sanitizeText(request.body.email).toLowerCase();
    const password = typeof request.body.password === "string" ? request.body.password : "";

    if (!name || !email || !password) {
      return response.status(400).json({ error: "Name, email, and password are required." });
    }

    if (!isValidEmail(email)) {
      return response.status(400).json({ error: "Please enter a valid email address." });
    }

    if (password.length < 6) {
      return response.status(400).json({ error: "Password must be at least 6 characters long." });
    }

    const users = await readStore(USERS_FILE, []);
    const existingUser = users.find((user) => user.email === email);

    if (existingUser) {
      return response.status(409).json({ error: "An account with that email already exists." });
    }

    const { salt, hash } = hashPassword(password);
    const user = {
      id: crypto.randomUUID(),
      name,
      email,
      passwordSalt: salt,
      passwordHash: hash,
      createdAt: new Date().toISOString()
    };

    users.push(user);
    await writeStore(USERS_FILE, users);
    setSessionCookie(response, user.id);

    response.status(201).json({
      user: sanitizeUser(user)
    });
  })
);

app.post(
  "/auth/login",
  asyncHandler(async (request, response) => {
    const email = sanitizeText(request.body.email).toLowerCase();
    const password = typeof request.body.password === "string" ? request.body.password : "";

    if (!email || !password) {
      return response.status(400).json({ error: "Email and password are required." });
    }

    const users = await readStore(USERS_FILE, []);
    const user = users.find((item) => item.email === email);

    if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      return response.status(401).json({ error: "Invalid email or password." });
    }

    setSessionCookie(response, user.id);

    response.json({
      user: sanitizeUser(user)
    });
  })
);

app.post("/auth/logout", (request, response) => {
  clearSessionCookie(response);
  response.json({ success: true });
});

app.post(
  "/analyze",
  asyncHandler(async (request, response) => {
    const bookTitle = sanitizeText(request.body.bookTitle);

    if (!bookTitle) {
      return response.status(400).json({ error: "A book title is required." });
    }

    if (AI_MODE !== "demo" && !AI_API_KEY && !IS_LOCAL_AI) {
      return response.status(500).json({
        error: "The AI API key is missing. Add a valid key in your .env file, point AI_BASE_URL to a local Ollama server, or enable AI_MODE=demo."
      });
    }

    const analysisResult = await generateAnalysis(bookTitle);
    const analysis = analysisResult.analysis;
    const createdAt = new Date().toISOString();
    const sections = splitAnalysisSections(analysis);

    let historyId = null;
    let savedToHistory = false;

    if (request.user) {
      const entry = await saveAnalysisEntry({
        userId: request.user.id,
        title: bookTitle,
        analysis,
        sections,
        model: analysisResult.model,
        provider: analysisResult.provider,
        createdAt
      });

      historyId = entry.id;
      savedToHistory = true;
    }

    response.json({
      title: bookTitle,
      analysis,
      sections,
      model: analysisResult.model,
      provider: analysisResult.provider,
      generatedAt: createdAt,
      historyId,
      savedToHistory
    });
  })
);

app.get(
  "/history",
  requireAuth,
  asyncHandler(async (request, response) => {
    const analyses = await readStore(ANALYSES_FILE, []);
    const items = analyses
      .filter((item) => item.userId === request.user.id)
      .sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt))
      .map((item) => ({
        id: item.id,
        title: item.title,
        createdAt: item.createdAt,
        model: item.model,
        excerpt: item.excerpt
      }));

    response.json({ items });
  })
);

app.get(
  "/history/:id",
  requireAuth,
  asyncHandler(async (request, response) => {
    const entry = await getOwnedAnalysis(request.user.id, request.params.id);

    if (!entry) {
      return response.status(404).json({ error: "Saved analysis not found." });
    }

    response.json({
      title: entry.title,
      analysis: entry.analysis,
      sections: entry.sections,
      model: entry.model,
      provider: entry.provider || "unknown",
      generatedAt: entry.createdAt,
      historyId: entry.id,
      savedToHistory: true
    });
  })
);

app.get(
  "/history/:id/export",
  requireAuth,
  asyncHandler(async (request, response) => {
    const entry = await getOwnedAnalysis(request.user.id, request.params.id);

    if (!entry) {
      return response.status(404).json({ error: "Saved analysis not found." });
    }

    const format = (sanitizeText(request.query.format) || "md").toLowerCase();
    const safeTitle = slugify(entry.title);

    if (format === "json") {
      response.setHeader("Content-Type", "application/json; charset=utf-8");
      response.setHeader("Content-Disposition", `attachment; filename="${safeTitle}.json"`);
      return response.send(
        JSON.stringify(
          {
            title: entry.title,
            generatedAt: entry.createdAt,
            model: entry.model,
            sections: entry.sections,
            analysis: entry.analysis
          },
          null,
          2
        )
      );
    }

    if (format === "txt") {
      response.setHeader("Content-Type", "text/plain; charset=utf-8");
      response.setHeader("Content-Disposition", `attachment; filename="${safeTitle}.txt"`);
      return response.send(buildPlainTextExport(entry));
    }

    response.setHeader("Content-Type", "text/markdown; charset=utf-8");
    response.setHeader("Content-Disposition", `attachment; filename="${safeTitle}.md"`);
    return response.send(entry.analysis);
  })
);

app.delete(
  "/history/:id",
  requireAuth,
  asyncHandler(async (request, response) => {
    const analyses = await readStore(ANALYSES_FILE, []);
    const nextAnalyses = analyses.filter(
      (item) => !(item.userId === request.user.id && item.id === request.params.id)
    );

    if (nextAnalyses.length === analyses.length) {
      return response.status(404).json({ error: "Saved analysis not found." });
    }

    await writeStore(ANALYSES_FILE, nextAnalyses);
    response.json({ success: true });
  })
);

app.use((request, response) => {
  response.status(404).json({ error: "Route not found." });
});

app.use((error, request, response, next) => {
  console.error("Unhandled error:", error);
  response.status(500).json({ error: error.message || "Unexpected server error." });
});

bootstrap();

async function bootstrap() {
  await ensureDataStore();

  if (!process.env.SESSION_SECRET) {
    console.warn("SESSION_SECRET is not set. Add a strong value before deploying this app.");
  }

  console.log(`AI mode: ${AI_MODE}`);
  console.log(`AI provider base URL: ${AI_BASE_URL}`);

  app.listen(PORT, () => {
    console.log(`Deep Book Analyzer is running at http://localhost:${PORT}`);
  });
}

function asyncHandler(handler) {
  return (request, response, next) => {
    Promise.resolve(handler(request, response, next)).catch(next);
  };
}

async function hydrateRequestUser(request) {
  request.user = null;

  const cookies = parseCookies(request.headers.cookie);
  const token = cookies[COOKIE_NAME];

  if (!token) {
    return;
  }

  const session = verifySessionToken(token);

  if (!session) {
    return;
  }

  const users = await readStore(USERS_FILE, []);
  const user = users.find((item) => item.id === session.userId);

  if (user) {
    request.user = sanitizeUser(user);
  }
}

function requireAuth(request, response, next) {
  if (!request.user) {
    return response.status(401).json({ error: "Please sign in to use this feature." });
  }

  next();
}

async function ensureDataStore() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await ensureStoreFile(USERS_FILE, []);
  await ensureStoreFile(ANALYSES_FILE, []);
}

async function ensureStoreFile(filePath, fallbackValue) {
  try {
    await fs.access(filePath);
  } catch (error) {
    await fs.writeFile(filePath, `${JSON.stringify(fallbackValue, null, 2)}\n`, "utf-8");
  }
}

async function readStore(filePath, fallbackValue) {
  await ensureStoreFile(filePath, fallbackValue);
  const raw = await fs.readFile(filePath, "utf-8");

  try {
    return JSON.parse(raw);
  } catch (error) {
    return fallbackValue;
  }
}

async function writeStore(filePath, value) {
  const tempPath = `${filePath}.tmp`;
  await fs.writeFile(tempPath, `${JSON.stringify(value, null, 2)}\n`, "utf-8");
  await fs.rename(tempPath, filePath);
}

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt
  };
}

function sanitizeText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}

function verifyPassword(password, salt, hash) {
  const candidate = crypto.scryptSync(password, salt, 64).toString("hex");
  return safeEqual(candidate, hash);
}

function createSessionToken(userId) {
  const payload = Buffer.from(
    JSON.stringify({
      userId,
      exp: Date.now() + SESSION_MAX_AGE_MS
    })
  ).toString("base64url");
  const signature = signPayload(payload);
  return `${payload}.${signature}`;
}

function verifySessionToken(token) {
  const [payload, signature] = String(token).split(".");

  if (!payload || !signature) {
    return null;
  }

  const expectedSignature = signPayload(payload);

  if (!safeEqual(signature, expectedSignature)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf-8"));

    if (!parsed.exp || parsed.exp < Date.now()) {
      return null;
    }

    return parsed;
  } catch (error) {
    return null;
  }
}

function signPayload(payload) {
  return crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
}

function safeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left));
  const rightBuffer = Buffer.from(String(right));

  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function setSessionCookie(response, userId) {
  const token = createSessionToken(userId);
  const cookieParts = [
    `${COOKIE_NAME}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.floor(SESSION_MAX_AGE_MS / 1000)}`
  ];

  if (process.env.NODE_ENV === "production") {
    cookieParts.push("Secure");
  }

  response.setHeader("Set-Cookie", cookieParts.join("; "));
}

function clearSessionCookie(response) {
  response.setHeader(
    "Set-Cookie",
    `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${
      process.env.NODE_ENV === "production" ? "; Secure" : ""
    }`
  );
}

function parseCookies(cookieHeader = "") {
  return cookieHeader
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .reduce((collection, item) => {
      const separatorIndex = item.indexOf("=");

      if (separatorIndex === -1) {
        return collection;
      }

      const key = item.slice(0, separatorIndex).trim();
      const value = item.slice(separatorIndex + 1).trim();
      collection[key] = decodeURIComponent(value);
      return collection;
    }, {});
}

async function saveAnalysisEntry({ userId, title, analysis, sections, model, provider, createdAt }) {
  const analyses = await readStore(ANALYSES_FILE, []);
  const entry = {
    id: crypto.randomUUID(),
    userId,
    title,
    analysis,
    sections,
    model,
    provider: provider || "unknown",
    createdAt,
    excerpt: createExcerpt(sections.soul || analysis)
  };

  analyses.push(entry);
  await writeStore(ANALYSES_FILE, analyses);
  return entry;
}

async function getOwnedAnalysis(userId, analysisId) {
  const analyses = await readStore(ANALYSES_FILE, []);
  return analyses.find((item) => item.userId === userId && item.id === analysisId) || null;
}

function createExcerpt(text) {
  return stripMarkdown(text)
    .replace(/\s+/g, " ")
    .slice(0, 150)
    .trim();
}

function splitAnalysisSections(markdown) {
  return {
    soul: extractSection(markdown, "Soul of the Book", "The Architect"),
    architect: extractSection(markdown, "The Architect", "The Pulse"),
    pulse: extractSection(markdown, "The Pulse")
  };
}

function extractSection(content, title, nextTitle) {
  const currentHeading = new RegExp(`^##\\s+${escapeForRegex(title)}\\s*$`, "im");
  const startMatch = currentHeading.exec(content);

  if (!startMatch || typeof startMatch.index !== "number") {
    return "";
  }

  const contentStart = startMatch.index + startMatch[0].length;
  const remainingContent = content.slice(contentStart).trimStart();

  if (!nextTitle) {
    return remainingContent.trim();
  }

  const nextHeading = new RegExp(`^##\\s+${escapeForRegex(nextTitle)}\\s*$`, "im");
  const nextMatch = nextHeading.exec(remainingContent);

  if (!nextMatch || typeof nextMatch.index !== "number") {
    return remainingContent.trim();
  }

  return remainingContent.slice(0, nextMatch.index).trim();
}

function stripMarkdown(text) {
  return String(text || "")
    .replace(/^###\s+/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/^- /gm, "• ")
    .trim();
}

function buildPlainTextExport(entry) {
  return [
    entry.title,
    "",
    "Soul of the Book",
    stripMarkdown(entry.sections.soul),
    "",
    "The Architect",
    stripMarkdown(entry.sections.architect),
    "",
    "The Pulse",
    stripMarkdown(entry.sections.pulse)
  ].join("\n");
}

function slugify(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "deep-book-analysis";
}

function escapeForRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function generateAnalysis(bookTitle) {
  if (AI_MODE === "demo") {
    return {
      analysis: buildDemoAnalysis(bookTitle),
      model: "demo-analyst-v1",
      provider: "demo"
    };
  }

  const prompt = `${BASE_ANALYSIS_PROMPT}\nBook to analyze: ${bookTitle}`;
  const headers = {
    "Content-Type": "application/json"
  };

  if (AI_API_KEY) {
    headers.Authorization = `Bearer ${AI_API_KEY}`;
  }

  const apiResponse = await fetch(AI_RESPONSES_URL, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: DEFAULT_MODEL,
      input: prompt,
      max_output_tokens: 1800
    })
  });

  const data = await apiResponse.json().catch(() => null);

  if (!apiResponse.ok) {
    const apiError = data && data.error && data.error.message ? data.error.message : null;
    throw new Error(apiError || "The AI provider returned an unsuccessful response.");
  }

  if (data && data.error && data.error.message) {
    throw new Error(data.error.message);
  }

  const outputText = extractOutputText(data);

  if (!outputText) {
    throw new Error("The AI provider returned an empty analysis.");
  }

  return {
    analysis: outputText,
    model: DEFAULT_MODEL,
    provider: getProviderName()
  };
}

function extractOutputText(payload) {
  if (payload && typeof payload.output_text === "string" && payload.output_text.trim()) {
    return payload.output_text.trim();
  }

  if (!payload || !Array.isArray(payload.output)) {
    return "";
  }

  const textSegments = payload.output.flatMap((item) => {
    if (!item || !Array.isArray(item.content)) {
      return [];
    }

    return item.content
      .filter((contentItem) => contentItem && contentItem.type === "output_text")
      .map((contentItem) => contentItem.text || "");
  });

  return textSegments.join("\n").trim();
}

function normalizeAiMode(value) {
  return String(value || "remote").trim().toLowerCase() === "demo" ? "demo" : "remote";
}

function getProviderName() {
  if (AI_MODE === "demo") {
    return "demo";
  }

  return IS_LOCAL_AI ? "local-compatible" : "hosted-compatible";
}

function buildDemoAnalysis(bookTitle) {
  const descriptor = parseBookDescriptor(bookTitle);
  const seed = hashString(`${descriptor.title}|${descriptor.author}`);
  const genre = pickFrom(
    [
      "literary fiction",
      "psychological drama",
      "philosophical fiction",
      "social critique",
      "historical reflection",
      "moral thriller"
    ],
    seed
  );
  const atmosphere = pickFrom(
    [
      "slow-burning and intimate",
      "morally electric",
      "dreamlike but severe",
      "meditative and bruising",
      "restless and sharply observant",
      "hauntingly interior"
    ],
    seed + 1
  );
  const writerType = pickFrom(
    [
      "the moral anatomist",
      "the psychological cartographer",
      "the myth-breaker",
      "the memory excavator",
      "the social diagnostician",
      "the philosopher-storyteller"
    ],
    seed + 2
  );
  const philosophicalRoot = pickFrom(
    [
      "existential inquiry",
      "ethical realism",
      "trauma and memory studies",
      "social power analysis",
      "intimacy as a moral test",
      "identity as performance"
    ],
    seed + 3
  );
  const impactLine = pickFrom(
    [
      "It lingers less as a plot than as a private weather system.",
      "Its force comes from the way it rewires the reader's attention.",
      "It leaves the reader with questions that feel personally addressed.",
      "Its deepest success is emotional precision rather than spectacle.",
      "The work remains alive because it unsettles certainty without collapsing into vagueness.",
      "Its aftereffect is reflective rather than merely dramatic."
    ],
    seed + 4
  );
  const digitalEcho = pickFrom(
    [
      "Online readers would likely divide between those calling it transformative and those calling it emotionally exhausting.",
      "The digital conversation would probably swing between admiration for its insight and impatience with its ambiguity.",
      "In internet discourse, the book would invite quote-sharing, argument, and intensely personal confession.",
      "Its online life would be driven by readers who feel seen by it and readers who feel accused by it.",
      "It would likely produce threads about symbolism, moral discomfort, and whether the ending liberates or indicts the reader.",
      "The strongest public reactions would come from readers treating it as both a story and a personality test."
    ],
    seed + 5
  );

  return [
    `# ${descriptor.title}`,
    "",
    "## Soul of the Book",
    "",
    "### Core Information",
    `- **Name:** ${descriptor.title}`,
    `- **Author Context:** ${descriptor.author}`,
    `- **Genre Lens:** ${genre}`,
    "- **Publishing Date / Versions:** Demo mode does not verify bibliographic facts and instead focuses on presentation structure.",
    `- **Life-Essence:** A ${atmosphere} work that turns reading into an examination of motive, vulnerability, and self-deception.`,
    "",
    "### Intellectual & Emotional Triggers",
    `The book invites the reader to track not only what happens, but what each choice reveals about fear, desire, pride, and longing. In demo mode, the analysis emphasizes likely reader triggers: moral ambiguity, private shame, unspoken power, and the ache between who people are and who they wish to appear to be.`,
    "",
    "### The Psychological Blueprint",
    `At its center, the work behaves like a study of inner contradiction. Characters are rarely moved by one clean motive; instead, they are split between hunger and restraint, self-knowledge and self-protection. The emotional design suggests that identity in this book is not stable essence but negotiated performance.`,
    "",
    "### Narrative Level",
    `The narrative operates on two levels at once: surface story and subterranean confession. Even when the prose appears calm, the underlying energy is diagnostic, as though the book is quietly observing what the characters cannot bear to say aloud.`,
    "",
    "### Human Impact",
    impactLine,
    "",
    "## The Architect",
    "",
    "### Biographical Sketch",
    `In this demo version, ${descriptor.author} is treated as a writerly presence rather than a fact-checked biography. The emphasis is on how an author with this tonal signature might approach memory, conscience, and social friction.`,
    "",
    "### Writer Type",
    `${descriptor.author} reads here like ${writerType}: a writer more interested in pressure, conscience, and consequence than in simplistic heroism.`,
    "",
    "### Philosophical Roots",
    `The work appears rooted in ${philosophicalRoot}. Its questions are not merely narrative but civilizational: how people justify themselves, how power hides inside tenderness, and how language can both reveal and disguise truth.`,
    "",
    "## The Pulse",
    "",
    "### The Digital Echo",
    digitalEcho,
    "",
    "### Contradiction Analysis",
    `The major contradiction is that the book can feel both intimate and accusatory. Readers may experience it as compassionate because it understands human fracture, yet severe because it refuses easy absolution. That tension is precisely what gives the work cultural durability.`,
    "",
    "### Demo Note",
    "This output was generated in demo mode for showcasing the product without a paid AI backend. The structure and tone are real to the product vision, but the literary specifics are illustrative rather than verified."
  ].join("\n");
}

function parseBookDescriptor(bookTitle) {
  const normalized = String(bookTitle || "").trim();

  if (!normalized) {
    return {
      title: "Unknown Book",
      author: "Unknown Author"
    };
  }

  if (normalized.includes(" - ")) {
    const [title, author] = normalized.split(/\s-\s(.+)/);
    return {
      title: title.trim(),
      author: author ? author.trim() : "Unknown Author"
    };
  }

  if (/\sby\s/i.test(normalized)) {
    const parts = normalized.split(/\sby\s/i);
    return {
      title: parts[0].trim(),
      author: parts.slice(1).join(" by ").trim() || "Unknown Author"
    };
  }

  return {
    title: normalized,
    author: "Unknown Author"
  };
}

function hashString(value) {
  return Array.from(String(value)).reduce((sum, character, index) => {
    return sum + character.charCodeAt(0) * (index + 1);
  }, 0);
}

function pickFrom(options, seed) {
  return options[Math.abs(seed) % options.length];
}
