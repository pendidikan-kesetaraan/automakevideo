export const VOICE_OPTIONS = [
  { id: "id-ID-ArdiNeural", label: "Ardi — Indonesia (Pria Natural)", language: "id" },
  { id: "id-ID-GadisNeural", label: "Gadis — Indonesia (Wanita Natural)", language: "id" },
  { id: "en-US-AndrewNeural", label: "Andrew — English US (Male Warm)", language: "en" },
  { id: "en-US-AriaNeural", label: "Aria — English US (Female Expressive)", language: "en" },
  { id: "en-GB-RyanNeural", label: "Ryan — English UK (Male Documentary)", language: "en" },
  { id: "en-US-AvaNeural", label: "Ava — English US (Female Modern)", language: "en" },
];

export const VISUAL_STYLE_OPTIONS = [
  {
    id: "cinematic",
    label: "Cinematic AI + Smooth Zoom",
    desc: "Visual sinematik dramatis dengan gerakan kamera Ken Burns 30 FPS.",
    badge: "30 FPS Ken Burns",
  },
  {
    id: "stopmotion",
    label: "Stopmotion / Claymation",
    desc: "Gaya diorama clay estetik 10 FPS dengan efek micro-jitter organik.",
    badge: "10 FPS Estetik",
  },
  {
    id: "educational",
    label: "Ilustrasi Edukasi",
    desc: "Ilustrasi editorial cerah & bersih untuk penjelasan fakta dan tutorial.",
    badge: "Editorial Clean",
  },
];

export const DURATION_OPTIONS = [
  { value: 30, label: "30 Detik", sub: "Cepat & punchy (~5 adegan)" },
  { value: 60, label: "60 Detik", sub: "Ideal Shorts (~7 adegan)" },
  { value: 150, label: "2–3 Menit", sub: "Storytelling penuh (~12 adegan)" },
];

export const DEFAULT_BGM_TRACKS = [
  { id: "none", name: "Tanpa Musik Latar", mood: "Clean Voiceover", builtin: true },
  { id: "lofi_chill", name: "Lo-Fi Study Warmth (Bawaan)", mood: "Santai & Fokus", builtin: true },
  { id: "cinematic_pulse", name: "Cinematic Deep Pulse (Bawaan)", mood: "Dramatis & Dokumenter", builtin: true },
  { id: "edu_soft_ambient", name: "Edukasi Soft Ambient (Bawaan)", mood: "Cerita & Penjelasan", builtin: true },
  { id: "tech_minimal", name: "Tech Minimal Horizon (Bawaan)", mood: "Teknologi & Modern", builtin: true },
];

export const YOUTUBE_CATEGORIES = [
  "Education",
  "Science & Technology",
  "Entertainment",
  "Howto & Style",
  "People & Blogs",
  "Film & Animation",
  "Comedy",
  "Gaming",
  "News & Politics",
  "Travel & Events",
  "Music",
  "Sports",
];

export const PIPELINE_STAGES = [
  { key: "scripting", label: "AI Script & SEO", minPct: 10 },
  { key: "voiceover", label: "Voiceover & Subtitle", minPct: 30 },
  { key: "visuals", label: "Visual Adegan", minPct: 52 },
  { key: "rendering", label: "Render FFmpeg", minPct: 80 },
  { key: "ready", label: "Siap Publish", minPct: 100 },
];

export const PUBLISH_CHANNELS = [
  {
    id: "zapier_sheets",
    label: "Zapier Free (Google Sheets Queue)",
    shortLabel: "Zapier Free",
    badge: "100% Gratis • 0 Google Cloud",
    desc: "Mengirim metadata + link MP4 ke Google Sheets Bridge → Zapier 2-step gratis otomatis upload ke YouTube.",
  },
  {
    id: "zapier_webhook",
    label: "Webhook Instan (Zapier / Social Upload API)",
    shortLabel: "Webhook Instan",
    badge: "Instan 1-Klik",
    desc: "Menembak Webhook URL (Zapier Catch Hook / Upload-Post / Blotato / Late) secara langsung.",
  },
  {
    id: "agent_mcp",
    label: "Agent Direct Publish (Zapier MCP)",
    shortLabel: "Agent MCP",
    badge: "Tanpa Setup URL",
    desc: "Menandai video siap tayang agar Agent di chat langsung meng-upload ke YouTube Anda via Zapier MCP.",
  },
];
