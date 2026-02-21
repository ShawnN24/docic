# PowerShell script to upload documentation files to S3 for processing
# Usage: .\scripts\upload-docs.ps1 -BucketName <bucket-name>

param(
    [Parameter(Mandatory=$true)]
    [string]$BucketName
)

$DocsDir = "docs"

if (-not (Test-Path $DocsDir)) {
    Write-Error "Error: docs directory not found"
    exit 1
}

Write-Host "Uploading documentation files to s3://$BucketName/docs/" -ForegroundColor Green

# Upload all markdown and text files from docs directory
aws s3 sync $DocsDir "s3://$BucketName/docs/" `
    --exclude "*" `
    --include "*.md" `
    --include "*.txt" `
    --delete

Write-Host "Upload complete!" -ForegroundColor Green
Write-Host "The Lambda function will automatically process these files and create embeddings."
