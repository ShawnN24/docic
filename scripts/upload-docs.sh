#!/bin/bash

# Script to upload documentation files to S3 for processing
# Usage: ./scripts/upload-docs.sh <bucket-name>

if [ -z "$1" ]; then
  echo "Usage: ./scripts/upload-docs.sh <bucket-name>"
  echo "Example: ./scripts/upload-docs.sh my-docs-bucket-123456"
  exit 1
fi

BUCKET_NAME=$1
DOCS_DIR="docs"

if [ ! -d "$DOCS_DIR" ]; then
  echo "Error: docs directory not found"
  exit 1
fi

echo "Uploading documentation files to s3://${BUCKET_NAME}/docs/"

# Upload all markdown files from docs directory
aws s3 sync "$DOCS_DIR" "s3://${BUCKET_NAME}/docs/" \
  --exclude "*" \
  --include "*.md" \
  --include "*.txt" \
  --delete

echo "Upload complete!"
echo "The Lambda function will automatically process these files and create embeddings."
