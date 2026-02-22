# GitHub Integration Guide

This guide explains how to use the GitHub repository integration feature to automatically sync documentation from your GitHub repositories.

## Overview

The chatbot now supports automatic ingestion of documentation from GitHub repositories. Users can:
- Connect their GitHub account using a Personal Access Token
- Browse their accessible repositories
- Select repositories to sync documentation from
- Ask questions about the synced documentation

## Architecture

### Components

1. **GitHub Sync Lambda** (`backend/lambda/github-sync/`)
   - Fetches documentation from GitHub repositories
   - Recursively scans the `docs/` folder
   - Uploads files to S3 with repository metadata
   - Updates sync status in DynamoDB

2. **List Repos Lambda** (`backend/lambda/list-repos/`)
   - Lists user's GitHub repositories
   - Shows sync status for each repository
   - Supports pagination for large repository lists

3. **Repos DynamoDB Table**
   - Stores repository metadata
   - Tracks sync status and file counts
   - Schema: `pk: REPO#{owner}#{repo}`, `sk: METADATA`

4. **GitHub Token Secret** (Secrets Manager)
   - Optional storage for GitHub Personal Access Tokens
   - Supports both stored tokens and user-provided tokens

### Data Flow

```
User → Frontend → API Gateway → List Repos Lambda → GitHub API
                                                   ↓
                                              DynamoDB (sync status)

User → Frontend → API Gateway → GitHub Sync Lambda → GitHub API
                                                    ↓
                                                  S3 (docs/)
                                                    ↓
                                              Process Docs Lambda
                                                    ↓
                                              DynamoDB (embeddings)
```

## Setup

### 1. Deploy Backend

```bash
cd backend
npm install
cdk deploy
```

Note the output values:
- `GitHubSyncApiUrl`
- `ListReposApiUrl`
- `GitHubTokenSecretName`

### 2. Configure Frontend

Update `frontend/.env` with the API URLs from the deployment:

```env
NEXT_PUBLIC_CHAT_API_URL=https://your-api-id.execute-api.region.amazonaws.com/prod/chat
NEXT_PUBLIC_GITHUB_SYNC_API_URL=https://your-api-id.execute-api.region.amazonaws.com/prod/github-sync
NEXT_PUBLIC_LIST_REPOS_API_URL=https://your-api-id.execute-api.region.amazonaws.com/prod/repos
```

### 3. (Optional) Store GitHub Token in Secrets Manager

For convenience, you can store a GitHub token in Secrets Manager:

```bash
aws secretsmanager put-secret-value \
  --secret-id RepoTemplateTestStack-github-token \
  --secret-string "ghp_your_github_token_here"
```

Alternatively, users can provide their own tokens through the UI.

## Usage

### Creating a GitHub Personal Access Token

1. Go to [GitHub Settings → Developer settings → Personal access tokens](https://github.com/settings/tokens/new)
2. Click "Generate new token (classic)"
3. Give it a descriptive name (e.g., "Documentation Chatbot")
4. Select the `repo` scope (required to access repository contents)
5. Click "Generate token"
6. Copy the token (you won't be able to see it again)

### Syncing a Repository

1. Open the chatbot frontend
2. Click "Manage Repositories" button
3. Paste your GitHub Personal Access Token
4. Click "Load Repos"
5. Browse your repositories
6. Click "Sync Docs" on any repository with a `docs/` folder
7. Wait for the sync to complete
8. Start asking questions about the documentation

### Supported File Types

The sync process currently supports text-based documentation files:
- Markdown (`.md`)
- Text files (`.txt`)
- Any UTF-8 encoded text file

Files are processed and chunked for optimal retrieval.

## Security Considerations

### Token Storage

- **User-provided tokens**: Tokens are sent with each request but never stored
- **Secrets Manager tokens**: Stored securely, accessed only by Lambda functions
- **IAM permissions**: Lambda functions have read-only access to Secrets Manager

### GitHub API Rate Limits

- Authenticated requests: 5,000 requests/hour
- The sync process makes 1 request per directory + 1 per file
- Large repositories may take several minutes to sync

### Private Repositories

- Tokens with `repo` scope can access private repositories
- Ensure users understand what repositories they're granting access to
- Consider using fine-grained tokens for production deployments

## API Reference

### POST /repos

List user's GitHub repositories.

**Request:**
```json
{
  "token": "ghp_your_github_token"
}
```

**Response:**
```json
{
  "repositories": [
    {
      "name": "my-repo",
      "owner": "username",
      "full_name": "username/my-repo",
      "description": "Repository description",
      "private": false,
      "updated_at": "2024-01-01T00:00:00Z",
      "html_url": "https://github.com/username/my-repo",
      "synced": true,
      "file_count": 15
    }
  ],
  "total": 1
}
```

### POST /github-sync

Sync documentation from a GitHub repository.

**Request:**
```json
{
  "owner": "username",
  "repo": "my-repo",
  "token": "ghp_your_github_token"
}
```

**Response:**
```json
{
  "message": "Successfully synced 15 files from username/my-repo",
  "files_uploaded": 15
}
```

## Troubleshooting

### "No docs folder found in repository"

The repository must have a `docs/` folder at the root level. Create one and add documentation files.

### "Failed to fetch repositories"

- Verify the GitHub token is valid
- Check the token has `repo` scope
- Ensure the token hasn't expired

### "Failed to sync repository"

- Check CloudWatch logs for the GitHub Sync Lambda
- Verify the repository exists and is accessible
- Check GitHub API rate limits

### Sync takes a long time

- Large repositories with many files take longer to process
- Each file triggers the document processing pipeline
- Consider syncing only essential documentation

## Future Enhancements

Potential improvements for the GitHub integration:

1. **Incremental sync**: Only sync changed files
2. **Branch selection**: Allow users to choose which branch to sync
3. **File filtering**: Sync only specific file types or paths
4. **Webhook integration**: Auto-sync on repository updates
5. **OAuth flow**: Replace PAT with GitHub OAuth for better UX
6. **Multi-repo queries**: Search across multiple synced repositories
