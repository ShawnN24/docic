import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as s3n from 'aws-cdk-lib/aws-s3-notifications';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import { Construct } from 'constructs';
import * as path from 'path';
import * as os from 'os';

export class RepoTemplateTestStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // Get GitHub configuration from CDK context (optional for Amplify deployment)
    const githubOwner = this.node.tryGetContext('githubOwner');
    const githubRepo = this.node.tryGetContext('githubRepo');
    const githubToken = this.node.tryGetContext('githubToken');

    // Detect host architecture for Lambda
    const hostArch = os.arch();
    const lambdaArch = hostArch === 'arm64' ? lambda.Architecture.ARM_64 : lambda.Architecture.X86_64;

    // S3 bucket for documentation storage
    const docsBucket = new s3.Bucket(this, 'DocsBucket', {
      enforceSSL: true,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
      cors: [{
        allowedMethods: [s3.HttpMethods.GET, s3.HttpMethods.PUT],
        allowedOrigins: ['*'],
        allowedHeaders: ['*'],
      }],
    });

    // DynamoDB table for document metadata and embeddings
    const docsTable = new dynamodb.Table(this, 'DocsTable', {
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'sk', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
    });

    // DynamoDB table for GitHub repository metadata
    const reposTable = new dynamodb.Table(this, 'ReposTable', {
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'sk', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
    });

    // Optional: Secrets Manager for GitHub token (can also use user-provided tokens)
    // ADR: GitHub token storage strategy
    // Rationale: Support both stored tokens (convenience) and user-provided tokens (security)
    // Alternative: Require user tokens only (rejected - poor UX for single-user deployments)
    const githubTokenSecret = new secretsmanager.Secret(this, 'GitHubTokenSecret', {
      secretName: `${id}-github-token`,
      description: 'GitHub Personal Access Token for repository access',
    });

    // Lambda function to process documents (triggered by S3 uploads)
    const processDocsFunction = new lambda.Function(this, 'ProcessDocsFunction', {
      runtime: lambda.Runtime.PYTHON_3_12,
      handler: 'index.lambda_handler',
      code: lambda.Code.fromAsset(path.join(__dirname, '..', 'lambda', 'process-docs')),
      timeout: cdk.Duration.minutes(5),
      architecture: lambdaArch,
      environment: {
        DOCS_TABLE_NAME: docsTable.tableName,
        DOCS_BUCKET_NAME: docsBucket.bucketName,
      },
    });

    // Grant permissions to process docs function
    docsTable.grantReadWriteData(processDocsFunction);
    docsBucket.grantRead(processDocsFunction);
    
    // ADR: Bedrock model access for document embedding
    // Rationale: Titan Embeddings V2 provides cost-effective, high-quality embeddings for RAG
    // Alternative: OpenAI embeddings (rejected - requires external API, higher cost)
    processDocsFunction.addToRolePolicy(new iam.PolicyStatement({
      actions: ['bedrock:InvokeModel'],
      resources: [
        `arn:aws:bedrock:${this.region}::foundation-model/amazon.titan-embed-text-v2:0`,
      ],
    }));

    // S3 notification to trigger processing on new uploads
    docsBucket.addEventNotification(
      s3.EventType.OBJECT_CREATED,
      new s3n.LambdaDestination(processDocsFunction),
      { prefix: 'docs/' }
    );

    // Lambda function for GitHub repository sync
    const githubSyncFunction = new lambda.Function(this, 'GitHubSyncFunction', {
      runtime: lambda.Runtime.PYTHON_3_12,
      handler: 'index.lambda_handler',
      code: lambda.Code.fromAsset(path.join(__dirname, '..', 'lambda', 'github-sync')),
      timeout: cdk.Duration.minutes(5),
      architecture: lambdaArch,
      environment: {
        DOCS_BUCKET_NAME: docsBucket.bucketName,
        REPOS_TABLE_NAME: reposTable.tableName,
        GITHUB_TOKEN_SECRET_NAME: githubTokenSecret.secretName,
      },
    });

    // Grant permissions to GitHub sync function
    docsBucket.grantWrite(githubSyncFunction);
    reposTable.grantReadWriteData(githubSyncFunction);
    githubTokenSecret.grantRead(githubSyncFunction);

    // Lambda function to list GitHub repositories
    const listReposFunction = new lambda.Function(this, 'ListReposFunction', {
      runtime: lambda.Runtime.PYTHON_3_12,
      handler: 'index.lambda_handler',
      code: lambda.Code.fromAsset(path.join(__dirname, '..', 'lambda', 'list-repos')),
      timeout: cdk.Duration.seconds(30),
      architecture: lambdaArch,
      environment: {
        REPOS_TABLE_NAME: reposTable.tableName,
        GITHUB_TOKEN_SECRET_NAME: githubTokenSecret.secretName,
      },
    });

    // Grant permissions to list repos function
    reposTable.grantReadData(listReposFunction);
    githubTokenSecret.grantRead(listReposFunction);

    // Lambda function for chat API
    const chatFunction = new lambda.Function(this, 'ChatFunction', {
      runtime: lambda.Runtime.PYTHON_3_12,
      handler: 'index.lambda_handler',
      code: lambda.Code.fromAsset(path.join(__dirname, '..', 'lambda', 'chat')),
      timeout: cdk.Duration.minutes(2),
      architecture: lambdaArch,
      environment: {
        DOCS_TABLE_NAME: docsTable.tableName,
      },
    });

    // Grant permissions to chat function
    docsTable.grantReadData(chatFunction);
    
    // ADR: Claude 3.5 Sonnet V2 for chat responses
    // Rationale: Latest version with improved performance and capabilities
    // Alternative: Claude 3 Opus (rejected - higher cost, overkill for docs Q&A)
    chatFunction.addToRolePolicy(new iam.PolicyStatement({
      actions: ['bedrock:InvokeModel'],
      resources: [
        `arn:aws:bedrock:${this.region}::foundation-model/anthropic.claude-3-5-sonnet-20241022-v2:0`,
        `arn:aws:bedrock:${this.region}::foundation-model/amazon.titan-embed-text-v2:0`,
      ],
    }));

    // Create API Gateway REST API
    const api = new apigateway.RestApi(this, 'ChatApi', {
      restApiName: 'Documentation Chatbot API',
      description: 'API for documentation chatbot with GitHub integration',
      defaultCorsPreflightOptions: {
        allowOrigins: apigateway.Cors.ALL_ORIGINS,
        allowMethods: apigateway.Cors.ALL_METHODS,
        allowHeaders: ['Content-Type', 'Authorization'],
      },
    });

    // API endpoints
    const chatIntegration = new apigateway.LambdaIntegration(chatFunction);
    api.root.addResource('chat').addMethod('POST', chatIntegration);

    const githubSyncIntegration = new apigateway.LambdaIntegration(githubSyncFunction);
    api.root.addResource('github-sync').addMethod('POST', githubSyncIntegration);

    const listReposIntegration = new apigateway.LambdaIntegration(listReposFunction);
    api.root.addResource('repos').addMethod('POST', listReposIntegration);

    // Outputs
    new cdk.CfnOutput(this, 'DocsBucketName', {
      value: docsBucket.bucketName,
      description: 'S3 bucket for documentation storage',
    });

    new cdk.CfnOutput(this, 'DocsTableName', {
      value: docsTable.tableName,
      description: 'DynamoDB table for document metadata',
    });

    new cdk.CfnOutput(this, 'ReposTableName', {
      value: reposTable.tableName,
      description: 'DynamoDB table for GitHub repository metadata',
    });

    new cdk.CfnOutput(this, 'ChatApiUrl', {
      value: api.url + 'chat',
      description: 'Chat API endpoint URL - use this in your frontend NEXT_PUBLIC_CHAT_API_URL',
    });

    new cdk.CfnOutput(this, 'GitHubSyncApiUrl', {
      value: api.url + 'github-sync',
      description: 'GitHub sync API endpoint URL - use this in your frontend NEXT_PUBLIC_GITHUB_SYNC_API_URL',
    });

    new cdk.CfnOutput(this, 'ListReposApiUrl', {
      value: api.url + 'repos',
      description: 'List repos API endpoint URL - use this in your frontend NEXT_PUBLIC_LIST_REPOS_API_URL',
    });

    new cdk.CfnOutput(this, 'GitHubTokenSecretName', {
      value: githubTokenSecret.secretName,
      description: 'Secrets Manager secret name for GitHub token (optional - can use user-provided tokens)',
    });
  }
}
