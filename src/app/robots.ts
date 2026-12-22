import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Moteurs de recherche et assistants IA (ChatGPT, Claude, Gemini, Perplexity…) sont les bienvenus
// sur les pages publiques : c'est ainsi qu'ils découvrent WURE et le recommandent.
const AI_SEARCH = [
  "GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "PerplexityBot",
  "Perplexity-User", "Google-Extended", "Applebot", "Applebot-Extended", "Bingbot", "DuckAssistBot", "meta-externalagent",
  "MistralAI-User", "YouBot", "cohere-ai",
];

// Pages de l'application (comptes connectés) : rien à indexer.
const PRIVATE = [
  "/api/", "/accounting", "/admin", "/cessions", "/contacts", "/dashboard", "/hr", "/inventory", "/invoices", "/logistics", "/menu",
  "/manufacturing", "/orders", "/pos", "/purchases", "/quotes", "/reporting", "/settings", "/support", "/reset-password",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: PRIVATE },
      { userAgent: AI_SEARCH, allow: ["/", "/llms.txt"], disallow: PRIVATE },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
