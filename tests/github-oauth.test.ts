// @vitest-environment node
import { describe, expect, it } from "vitest";
import { getGitHubCallbackUrl } from "@/lib/env";
import { oauthErrorCode } from "@/app/api/auth/github/callback/route";

describe("GitHub OAuth safety helpers", () => {
  it("derives the local callback URL without exposing configuration secrets", () => {
    expect(getGitHubCallbackUrl()).toBe("http://localhost:3000/api/auth/github/callback");
  });

  it("classifies safe callback failure categories", () => {
    expect(oauthErrorCode(Object.assign(new Error("database persistence failed"), { status: 500 }))).toBe("oauth_database_error");
    expect(oauthErrorCode(new Error('column "syncStateJson" does not exist'))).toBe("oauth_database_schema_error");
    expect(oauthErrorCode(new Error("GitHub token exchange rejected: bad_verification_code"))).toBe("github_token_exchange_error");
    expect(oauthErrorCode(Object.assign(new Error("bad credentials"), { status: 401 }))).toBe("github_oauth_config_error");
    expect(oauthErrorCode(new Error("unexpected failure"))).toBe("oauth_callback_error");
  });
});
