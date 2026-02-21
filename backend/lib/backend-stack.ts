import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as s3n from 'aws-cdk-lib/aws-s3-notifications';
import { Construct } from 'constructs';
import * as path from 'path';
import * as os from 'os';

export class RepoTemplateTestStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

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
    
    // Enable point-in-time recovery using L1 construct to avoid deprecation warning
    const cfnTable = docsTable.node.defaultChild as dynamodb.CfnTable;
    cfnTable.pointInTimeRecoverySpecification = {
      pointInTimeRecoveryEnabled: true,
    };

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
    
    // ADR: Claude 3.5 Sonnet for chat responses
    // Rationale: Best balance of quality, speed, and cost for conversational AI
    // Alternative: Claude 3 Opus (rejected - higher cost, overkill for docs Q&A)
    chatFunction.addToRolePolicy(new iam.PolicyStatement({
      actions: ['bedrock:InvokeModel'],
      resources: [
        `arn:aws:bedrock:${this.region}::foundation-model/anthropic.claude-3-5-sonnet-20240620-v1:0`,
        `arn:aws:bedrock:${this.region}::foundation-model/amazon.titan-embed-text-v2:0`,
      ],
    }));

    // Create Function URL for chat API
    const chatFunctionUrl = chatFunction.addFunctionUrl({
      authType: lambda.FunctionUrlAuthType.NONE,
      cors: {
        allowedOrigins: ['*'],
        allowedMethods: [lambda.HttpMethod.POST, lambda.HttpMethod.OPTIONS],
        allowedHeaders: ['Content-Type', 'Authorization'],
      },
    });

    // Outputs
    new cdk.CfnOutput(this, 'DocsBucketName', {
      value: docsBucket.bucketName,
      description: 'S3 bucket for documentation storage',
    });

    new cdk.CfnOutput(this, 'DocsTableName', {
      value: docsTable.tableName,
      description: 'DynamoDB table for document metadata',
    });

    new cdk.CfnOutput(this, 'ChatApiUrl', {
      value: chatFunctionUrl.url,
      description: 'Chat API endpoint URL - use this in your frontend NEXT_PUBLIC_CHAT_API_URL',
    });
  }
}
