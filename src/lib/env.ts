import { z } from "zod";

const envSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  GITHUB_CALLBACK_URL: z.string().url().optional(),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z
    .string()
    .default("postgresql://contribflow:contribflow_secret@localhost:5432/contribflow"),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  SESSION_SECRET: z
    .string()
    .min(16)
    .default("contribflow-dev-session-secret-change-in-production"),
  TOKEN_ENCRYPTION_KEY: z
    .string()
    .min(32)
    .default("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"),
  GITHUB_CLIENT_ID: z.string().default(""),
  GITHUB_CLIENT_SECRET: z.string().default(""),
  GITHUB_APP_ID: z.string().default(""),
  GITHUB_APP_SLUG: z.string().default(""),
  GITHUB_PRIVATE_KEY: z.string().default(""),
  GITHUB_WEBHOOK_SECRET: z.string().default(""),
  AI_PROVIDER: z.string().default("openai"),
  AI_API_KEY: z.string().default(""),
  AI_BASE_URL: z.string().default("https://api.openai.com/v1"),
  AI_MODEL: z.string().default("gpt-4o-mini"),
  SMTP_HOST: z.string().default(""),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().default(""),
  SMTP_PASS: z.string().default(""),
  SMTP_FROM: z.string().default("ContribFlow <noreply@contribflow.local>"),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    console.warn("Invalid environment variables, falling back to defaults:", parsed.error.flatten());
    cachedEnv = envSchema.parse({});
    return cachedEnv;
  }
  cachedEnv = parsed.data;
  return cachedEnv;
}

export function isGitHubOAuthConfigured(): boolean {
  const env = getEnv();
  return Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET);
}

export function getGitHubCallbackUrl(): string {
  const env = getEnv();
  return (env.GITHUB_CALLBACK_URL || `${env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/api/auth/github/callback`).replace(/\/$/, "");
}

export function isAIConfigured(): boolean {
  const env = getEnv();
  return Boolean(env.AI_API_KEY);
}
