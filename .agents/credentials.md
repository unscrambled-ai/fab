# GitHub Credentials Management

Sandboxes need GitHub credentials to interact with repositories. This document outlines the approach for securely storing and injecting developer credentials.

## Use Cases

1. **Clone Private Repositories** - Authenticate with GitHub to clone private repos
2. **Push Commits** - Push changes made by the AI agent
3. **Create Pull Requests** - Open PRs via the GitHub API
4. **Read/Write PR Comments** - Interact with PR discussions

## Credential Types

### Personal Access Token (PAT)

The simplest approach - developers provide a GitHub PAT with appropriate scopes:

**Required Scopes:**
- `repo` - Full repository access
- `workflow` - Update GitHub Actions workflows (optional)

**Fine-grained PAT Alternative:**
- Repository: Read and write access
- Pull requests: Read and write access
- Contents: Read and write access

### GitHub App Installation (Future)

For organizations, a GitHub App provides:
- Per-repo permissions
- Better audit logging
- No personal token exposure
- Automatic token refresh

## Storage Design

### Schema

```typescript
// Proposed: src/db/schema/githubCredentials.ts
export const githubCredentials = pgTable("github_credentials", {
  ...baseColumns,
  userId: uuid("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  credentialType: text("credential_type").notNull(), // 'pat' | 'github_app'
  
  // Encrypted storage
  encryptedToken: text("encrypted_token"),  // For PATs
  tokenPrefix: text("token_prefix"),         // First 4 chars for identification
  
  // GitHub App fields (future)
  installationId: text("installation_id"),
  appId: text("app_id"),
  
  // Metadata
  scopes: text("scopes").array(),           // Detected/requested scopes
  expiresAt: standardTimestamp("expires_at"),
  lastUsedAt: standardTimestamp("last_used_at"),
  lastValidatedAt: standardTimestamp("last_validated_at"),
});
```

### Encryption Strategy

GitHub tokens are highly sensitive. Use envelope encryption:

1. **Data Encryption Key (DEK)** - Unique per credential, encrypts the token
2. **Key Encryption Key (KEK)** - AWS KMS, wraps the DEK
3. **Store Both** - Encrypted DEK + encrypted token in database

```typescript
// Example structure
{
  encryptedToken: "AES-256-GCM encrypted PAT",
  encryptedDek: "KMS-wrapped DEK",
  keyId: "alias/fab-credentials"
}
```

## Injection into Sandboxes

When a sandbox starts, credentials are injected as environment variables:

```bash
# Inside the sandbox
GITHUB_TOKEN=ghp_xxxx...
GIT_AUTHOR_NAME="Developer Name"
GIT_AUTHOR_EMAIL="dev@example.com"
```

### Git Configuration

```bash
git config --global credential.helper '!f() { echo "password=${GITHUB_TOKEN}"; }; f'
git config --global url."https://oauth2:${GITHUB_TOKEN}@github.com/".insteadOf "https://github.com/"
```

## Validation

Before using credentials:

1. **Test API access** - `GET /user` to verify token is valid
2. **Check scopes** - Ensure required scopes are present
3. **Cache result** - Store `lastValidatedAt` to avoid repeated checks

```typescript
async function validateGitHubToken(token: string): Promise<{
  valid: boolean;
  scopes: string[];
  user: { login: string; email: string };
}> {
  const response = await fetch("https://api.github.com/user", {
    headers: { Authorization: `Bearer ${token}` },
  });
  
  if (!response.ok) {
    return { valid: false, scopes: [], user: null };
  }
  
  const scopes = response.headers.get("x-oauth-scopes")?.split(", ") ?? [];
  const user = await response.json();
  
  return { valid: true, scopes, user };
}
```

## API Endpoints

### Save Credentials

```http
POST /api/credentials/github
Content-Type: application/json

{
  "token": "ghp_xxxxxxxxxxxx"
}
```

Response includes validated info:
```json
{
  "credential": {
    "id": "uuid",
    "credentialType": "pat",
    "tokenPrefix": "ghp_",
    "scopes": ["repo", "workflow"],
    "githubUsername": "developer",
    "expiresAt": null
  }
}
```

### List Credentials

```http
GET /api/credentials/github
```

### Delete Credentials

```http
DELETE /api/credentials/github/:id
```

## Security Considerations

1. **Never log tokens** - Even partially
2. **Encrypt at rest** - Use KMS-backed encryption
3. **Limit token scope** - Request minimum permissions
4. **Rotate regularly** - Encourage token rotation
5. **Audit access** - Log when credentials are used (not the token itself)

## Implementation Checklist

- [ ] Create `githubCredentials` schema
- [ ] Implement encryption/decryption utilities
- [ ] Add API endpoints for credential management
- [ ] Validate tokens on save
- [ ] Inject credentials into sandbox containers
- [ ] Add credential status to session details
- [ ] Implement token refresh for GitHub Apps
