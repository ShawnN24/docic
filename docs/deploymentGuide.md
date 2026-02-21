# Deployment Guide

This guide provides step-by-step instructions for deploying the Documentation Chatbot application.

---

## Table of Contents

- [Deployment Guide](#deployment-guide)
  - [Requirements](#requirements)
  - [Pre-Deployment](#pre-deployment)
    - [AWS Account Setup](#aws-account-setup)
    - [CLI Tools Installation](#cli-tools-installation)
    - [Environment Configuration](#environment-configuration)
  - [Deployment](#deployment)
    - [Backend Deployment](#backend-deployment)
    - [Frontend Deployment](#frontend-deployment)
  - [Post-Deployment Verification](#post-deployment-verification)
  - [Troubleshooting](#troubleshooting)

---

## Requirements

Before you deploy, you must have the following:

### Accounts
- [ ] **AWS Account** - [Create an AWS Account](https://aws.amazon.com/)
- [ ] **GitHub Account** with a repository for this project
- [ ] **GitHub Personal Access Token** with repo permissions - [Create Token](https://github.com/settings/tokens)

### CLI Tools
- [ ] **AWS CLI** (v2.x) - [Install AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html)
- [ ] **Node.js** (v18.x or later) - [Install Node.js](https://nodejs.org/)
- [ ] **npm** (v9.x or later) - Included with Node.js
- [ ] **AWS CDK** (v2.x) - Install via `npm install -g aws-cdk`
- [ ] **Python** (v3.12 or later) - [Install Python](https://www.python.org/downloads/)

### Access Permissions
- [ ] AWS IAM user/role with permissions for:
  - CloudFormation
  - Lambda
  - API Gateway
  - S3
  - DynamoDB
  - Amplify
  - Secrets Manager
  - IAM (for role creation)
  - Bedrock (model access)
- [ ] Amazon Bedrock model access enabled for:
  - `anthropic.claude-3-5-sonnet-20241022-v2:0`
  - `amazon.titan-embed-text-v2:0`

### Software Dependencies
- [ ] Git - [Install Git](https://git-scm.com/downloads)

---

## Pre-Deployment

### AWS Account Setup

1. **Configure AWS CLI**
   ```bash
   aws configure
   ```
   Enter your:
   - AWS Access Key ID
   - AWS Secret Access Key
   - Default region: `us-east-1` (or [INSERT_PREFERRED_REGION])
   - Default output format: `json`

2. **Bootstrap CDK** (first-time CDK users only)
   ```bash
   cdk bootstrap aws://[ACCOUNT_ID]/[REGION]
   ```
   Replace `[ACCOUNT_ID]` with your AWS account ID and `[REGION]` with your deployment region (e.g., `us-east-1`)

3. **Enable Bedrock Models**
   - Navigate to AWS Console → Amazon Bedrock → Model access
   - Request access to Claude 3.5 Sonnet and Titan Embeddings V2
   - Wait for approval (usually instant)

### CLI Tools Installation

1. **Install Node.js dependencies for backend**
   ```bash
   cd backend
   npm install
   ```

2. **Install Node.js dependencies for frontend**
   ```bash
   cd frontend
   npm install
   ```

3. **Install AWS CDK globally** (if not already installed)
   ```bash
   npm install -g aws-cdk
   ```

### Environment Configuration

1. **Prepare GitHub Token**
   
   Create a GitHub Personal Access Token with `repo` permissions:
   - Go to GitHub Settings → Developer settings → Personal access tokens → Tokens (classic)
   - Click "Generate new token (classic)"
   - Select `repo` scope
   - Copy the token (you'll need it for deployment)

2. **No additional environment files needed**
   
   All configuration is passed via CDK context variables during deployment.

---

## Deployment

### Backend Deployment

1. **Navigate to the backend directory**
   ```bash
   cd backend
   ```

2. **Synthesize the CloudFormation template** (optional, for review)
   ```bash
   cdk synth
   ```

3. **Deploy the backend stack**
   ```bash
   cdk deploy -c githubOwner=<your-username> -c githubRepo=<repo-name> -c githubToken=<your-token>
   ```
   
   Example:
   ```bash
   cdk deploy -c githubOwner=johndoe -c githubRepo=docs-chatbot -c githubToken=ghp_xxxxxxxxxxxx
   ```
   
   When prompted:
   - Review the IAM changes
   - Type `y` to confirm deployment

4. **Note the outputs**
   
   After deployment, save these outputs:
   - **DocsBucketName**: S3 bucket for documentation
   - **ChatApiUrl**: Chat API endpoint
   - **AmplifyAppUrl**: Frontend application URL
   - **DocsTableName**: DynamoDB table name

### Frontend Deployment

The frontend is automatically deployed via AWS Amplify connected to your GitHub repository.

1. **Upload Documentation Files**
   
   After backend deployment, upload your docs to trigger processing:
   
   **Windows (PowerShell):**
   ```powershell
   .\scripts\upload-docs.ps1 -BucketName <DocsBucketName-from-output>
   ```
   
   **Linux/Mac:**
   ```bash
   chmod +x scripts/upload-docs.sh
   ./scripts/upload-docs.sh <DocsBucketName-from-output>
   ```

2. **Monitor Amplify Build**
   
   - Go to AWS Console → Amplify → Your App
   - Check build status under "Build history"
   - Build should complete in 3-5 minutes

3. **Access the Application**
   
   Use the `AmplifyAppUrl` from deployment outputs to access your chatbot.

---

## Post-Deployment Verification

### Verify Backend Deployment

1. **Check CloudFormation stack status**
   ```bash
   aws cloudformation describe-stacks --stack-name BackendStack
   ```
   
   Expected status: `CREATE_COMPLETE` or `UPDATE_COMPLETE`

2. **Test Chat API endpoint**
   ```bash
   curl -X POST <ChatApiUrl-from-output> -H "Content-Type: application/json" -d "{\"query\":\"What is this project about?\"}"
   ```
   
   Expected response: JSON with `response` and `sources` fields

3. **Check Lambda functions**
   ```bash
   aws lambda list-functions --query "Functions[?contains(FunctionName, 'BackendStack')]"
   ```
   
   Should show `ProcessDocsFunction` and `ChatFunction`

### Verify Frontend Deployment

1. **Access the application**
   
   Navigate to the `AmplifyAppUrl` from deployment outputs

2. **Test basic functionality**
   - [ ] Chat interface loads without errors
   - [ ] Can type and submit questions
   - [ ] Receives responses from the chatbot
   - [ ] Sources are displayed with responses

---

## Troubleshooting

### Common Issues

#### Issue: Bedrock Access Denied
**Symptoms**: Lambda functions fail with "AccessDeniedException" for Bedrock

**Solution**:
- Navigate to AWS Console → Amazon Bedrock → Model access
- Enable access to Claude 3.5 Sonnet and Titan Embeddings V2
- Wait a few minutes for permissions to propagate

#### Issue: No Chat Responses
**Symptoms**: Chat returns "could not find relevant information"

**Solution**:
1. Verify docs were uploaded to S3:
   ```bash
   aws s3 ls s3://<bucket-name>/docs/
   ```
2. Check DynamoDB table has items:
   ```bash
   aws dynamodb scan --table-name <DocsTableName> --select COUNT
   ```
3. Check CloudWatch logs for process-docs Lambda

#### Issue: Amplify Build Fails
**Symptoms**: Amplify build shows failed status

**Solution**:
- Check build logs in AWS Console → Amplify → Build history
- Verify environment variables are set (should be automatic)
- Ensure GitHub token has correct permissions

#### Issue: CDK Bootstrap Error
**Symptoms**: Error message about CDK not being bootstrapped

**Solution**:
```bash
cdk bootstrap aws://[ACCOUNT_ID]/[REGION]
```

#### Issue: Permission Denied
**Symptoms**: Access denied errors during deployment

**Solution**:
- Verify your AWS credentials are configured correctly
- Ensure your IAM user/role has the required permissions
- Check if you're deploying to the correct region

---

## Cleanup

To remove all deployed resources:

```bash
cd backend
cdk destroy
```

> **Warning**: S3 bucket and DynamoDB table have RETAIN policy and must be manually deleted:
```bash
aws s3 rb s3://<bucket-name> --force
aws dynamodb delete-table --table-name <table-name>
```

---

## Next Steps

After successful deployment:
1. Review the [User Guide](./userGuide.md) to learn how to use the application
2. Check the [API Documentation](./APIDoc.md) for integration details
3. See the [Modification Guide](./modificationGuide.md) for customization options

