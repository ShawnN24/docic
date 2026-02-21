# Deployment Issue: AWS Early Validation Hook

## Problem
The CDK deployment is failing with:
```
Failed to create ChangeSet: The following hook(s)/validation failed: [AWS::EarlyValidation::PropertyValidation]
```

## Root Cause
Your AWS account has the AWS Early Validation hook enabled, which validates CloudFormation properties before deployment. This hook is blocking the deployment, likely due to a property validation issue.

## Workaround Options

### Option 1: Disable the Early Validation Hook (Recommended)
Contact your AWS administrator to temporarily disable the `AWS::EarlyValidation::PropertyValidation` hook for your account, or request an exception for this stack.

### Option 2: Deploy Using AWS Console
1. Generate the CloudFormation template:
   ```bash
   cd backend
   cdk synth DocsChatbotStack > template.yaml
   ```

2. Go to AWS CloudFormation Console
3. Create Stack → Upload template file
4. Upload `template.yaml`
5. Follow the wizard to deploy

### Option 3: Use Terraform or SAM
Convert the infrastructure to Terraform or AWS SAM, which may not trigger the same validation hooks.

### Option 4: Manual Resource Creation
Create resources manually through AWS Console:
1. S3 bucket for docs
2. DynamoDB table with pk/sk keys
3. Two Lambda functions (process-docs and chat)
4. Lambda Function URL for chat function
5. S3 event notification to trigger process-docs Lambda

## What Was Built

The application includes:

### Backend Infrastructure
- **S3 Bucket**: Stores documentation files
- **DynamoDB Table**: Stores document embeddings and metadata
- **Process Docs Lambda**: Automatically processes uploaded docs, chunks text, generates embeddings
- **Chat Lambda**: Handles chat requests with RAG (Retrieval Augmented Generation)
- **Lambda Function URL**: Public HTTPS endpoint for the chat API

### Frontend
- **Next.js Chat Interface**: Clean, responsive chat UI
- **Real-time messaging**: Send questions and get AI-powered responses
- **Source attribution**: Shows which docs were used to answer

### Lambda Functions
Located in `backend/lambda/`:
- `process-docs/index.py`: Document processing with Bedrock Titan embeddings
- `chat/index.py`: Chat API with Claude 3.5 Sonnet

## Next Steps

1. Work with your AWS administrator to resolve the Early Validation hook issue
2. Once resolved, deploy with: `cd backend && cdk deploy DocsChatbotStack`
3. Upload docs: `.\scripts\upload-docs.ps1 -BucketName <bucket-name>`
4. Update frontend with API URL and deploy separately

## Frontend Deployment (Independent)

Since the backend deployment is blocked, you can deploy the frontend separately:

1. Deploy frontend to Vercel/Netlify:
   ```bash
   cd frontend
   # Set environment variable
   echo "NEXT_PUBLIC_CHAT_API_URL=<your-api-url>" > .env.local
   npm run build
   ```

2. Or use AWS Amplify Console:
   - Connect your GitHub repo
   - Set build settings for Next.js
   - Add environment variable: `NEXT_PUBLIC_CHAT_API_URL`

## Contact
If you need help resolving the Early Validation hook issue, contact your AWS support team or account administrator.
