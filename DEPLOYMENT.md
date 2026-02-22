# Deployment Guide

Quick deployment guide for the Documentation Chatbot with GitHub Integration.

## Prerequisites

- AWS CLI configured with appropriate credentials
- Node.js 18+ and npm
- AWS CDK CLI (`npm install -g aws-cdk`)
- GitHub Personal Access Token (for Amplify deployment)

## Quick Deploy

### Option 1: Deploy Everything (Recommended)

**Linux/Mac:**
```bash
chmod +x scripts/deploy.sh
./scripts/deploy.sh all
```

**Windows (PowerShell):**
```powershell
.\scripts\deploy.ps1 -Target all
```

This will:
1. Deploy the backend infrastructure (CDK stack)
2. Extract API endpoints
3. Update frontend environment variables
4. Optionally deploy frontend to AWS Amplify

### Option 2: Deploy Backend Only

**Linux/Mac:**
```bash
./scripts/deploy.sh backend
```

**Windows (PowerShell):**
```powershell
.\scripts\deploy.ps1 -Target backend
```

### Option 3: Deploy Frontend Only

**To AWS Amplify:**

**Linux/Mac:**
```bash
./scripts/deploy.sh frontend
```

**Windows (PowerShell):**
```powershell
.\scripts\deploy.ps1 -Target frontend -FrontendMode amplify
```

**Local Development Server:**

**Linux/Mac:**
```bash
./scripts/deploy.sh frontend local
```

**Windows (PowerShell):**
```powershell
.\scripts\deploy.ps1 -Target frontend -FrontendMode local
```

## Manual Deployment

### Backend (CDK)

```bash
cd backend
npm install
cdk bootstrap  # First time only
cdk deploy
```

### Frontend (Next.js)

**Development:**
```bash
cd frontend
npm install
npm run dev
```

**Production Build:**
```bash
cd frontend
npm install
npm run build
npm start
```

## AWS Amplify Setup

### First-Time Setup

1. Create a GitHub Personal Access Token:
   - Go to https://github.com/settings/tokens/new
   - Select `repo` scope
   - Generate and copy the token

2. Run the deployment script:
   ```bash
   ./scripts/deploy.sh frontend
   ```

3. When prompted, provide:
   - GitHub Personal Access Token
   - Repository owner (your GitHub username)
   - Repository name

### Subsequent Deployments

The script will detect the existing Amplify app and trigger a new deployment automatically.

## Environment Variables

After backend deployment, the following environment variables are automatically set in `frontend/.env`:

```env
NEXT_PUBLIC_CHAT_API_URL=https://xxx.execute-api.region.amazonaws.com/prod/chat
NEXT_PUBLIC_GITHUB_SYNC_API_URL=https://xxx.execute-api.region.amazonaws.com/prod/github-sync
NEXT_PUBLIC_LIST_REPOS_API_URL=https://xxx.execute-api.region.amazonaws.com/prod/repos
```

## Post-Deployment

### Enable Bedrock Models

Ensure you have access to the following Bedrock models in your AWS region:
- `anthropic.claude-3-5-sonnet-20241022-v2:0`
- `amazon.titan-embed-text-v2:0`

To enable:
1. Go to AWS Bedrock Console
2. Navigate to "Model access"
3. Request access to Claude 3.5 Sonnet V2 and Titan Embeddings V2

### Optional: Store GitHub Token in Secrets Manager

For convenience, you can store a GitHub token in Secrets Manager:

```bash
aws secretsmanager put-secret-value \
  --secret-id DocsChatbotStack-github-token \
  --secret-string "ghp_your_github_token_here"
```

This allows the system to use a default token instead of requiring users to provide one.

## Monitoring

### CloudWatch Logs

View Lambda logs:
```bash
# Chat function
aws logs tail /aws/lambda/DocsChatbotStack-ChatFunction... --follow

# GitHub sync function
aws logs tail /aws/lambda/DocsChatbotStack-GitHubSyncFunction... --follow

# Process docs function
aws logs tail /aws/lambda/DocsChatbotStack-ProcessDocsFunction... --follow
```

### Amplify Console

Monitor frontend deployments:
```
https://console.aws.amazon.com/amplify/home
```

## Troubleshooting

### Backend Deployment Fails

**Issue:** CDK bootstrap not run
```bash
cd backend
cdk bootstrap
```

**Issue:** Insufficient IAM permissions
- Ensure your AWS credentials have permissions for CloudFormation, Lambda, DynamoDB, S3, API Gateway, and Secrets Manager

### Frontend Deployment Fails

**Issue:** GitHub token invalid
- Generate a new token with `repo` scope
- Re-run deployment script

**Issue:** Build fails
```bash
cd frontend
npm install
npm run build  # Check for errors
```

### Runtime Errors

**Issue:** "Access denied" for Bedrock models
- Enable model access in Bedrock Console
- Wait 5-10 minutes for permissions to propagate

**Issue:** CORS errors
- Verify API Gateway CORS configuration
- Check that frontend is using correct API URLs

## Cleanup

To remove all resources:

```bash
cd backend
cdk destroy

# Delete Amplify app (if deployed)
aws amplify delete-app --app-id <APP_ID>
```

## Cost Estimation

Approximate monthly costs (us-west-2):
- **Lambda**: ~$5-10 (depends on usage)
- **DynamoDB**: ~$1-5 (on-demand pricing)
- **S3**: ~$1 (for document storage)
- **API Gateway**: ~$3.50 per million requests
- **Bedrock**: Pay per token (varies by usage)
- **Amplify**: ~$0.01 per build minute + $0.15/GB served

Total: ~$10-30/month for light usage

## Support

For issues or questions:
1. Check CloudWatch logs for error details
2. Review the troubleshooting section above
3. Consult AWS documentation for specific services
