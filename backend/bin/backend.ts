#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { RepoTemplateTestStack } from '../lib/backend-stack';

const app = new cdk.App();
new RepoTemplateTestStack(app, 'DocsChatbotStack', {
  env: { 
    account: process.env.CDK_DEFAULT_ACCOUNT, 
    region: process.env.CDK_DEFAULT_REGION 
  },
});