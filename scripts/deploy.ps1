# Deployment script for Documentation Chatbot with GitHub Integration (PowerShell)
# Usage: .\scripts\deploy.ps1

param()

$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = Split-Path -Parent $ScriptDir

# Function to print colored output
function Write-Info {
    param([string]$Message)
    Write-Host "[INFO] $Message" -ForegroundColor Green
}

function Write-Error-Custom {
    param([string]$Message)
    Write-Host "[ERROR] $Message" -ForegroundColor Red
}

function Write-Warning-Custom {
    param([string]$Message)
    Write-Host "[WARNING] $Message" -ForegroundColor Yellow
}

# Function to deploy backend
function Deploy-Backend {
    Write-Info "Deploying backend infrastructure..."
    
    Set-Location "$ProjectRoot\backend"
    
    # Install dependencies if needed
    if (-not (Test-Path "node_modules")) {
        Write-Info "Installing backend dependencies..."
        npm install
    }
    
    # Deploy CDK stack
    Write-Info "Deploying CDK stack..."
    npx cdk deploy --require-approval never
    
    # Extract outputs
    Write-Info "Extracting stack outputs..."
    $stackOutputs = aws cloudformation describe-stacks --stack-name DocsChatbotStack --query 'Stacks[0].Outputs' --output json | ConvertFrom-Json
    
    # Parse outputs
    $chatApiUrl = ($stackOutputs | Where-Object { $_.OutputKey -eq "ChatApiUrl" }).OutputValue
    $githubSyncApiUrl = ($stackOutputs | Where-Object { $_.OutputKey -eq "GitHubSyncApiUrl" }).OutputValue
    $listReposApiUrl = ($stackOutputs | Where-Object { $_.OutputKey -eq "ListReposApiUrl" }).OutputValue
    
    Write-Info "Backend deployed successfully!"
    Write-Host ""
    Write-Host "API Endpoints:"
    Write-Host "  Chat API: $chatApiUrl"
    Write-Host "  GitHub Sync API: $githubSyncApiUrl"
    Write-Host "  List Repos API: $listReposApiUrl"
    Write-Host ""
    
    # Update frontend .env file
    Write-Info "Updating frontend environment variables..."
    $envContent = @"
NEXT_PUBLIC_CHAT_API_URL=$chatApiUrl
NEXT_PUBLIC_GITHUB_SYNC_API_URL=$githubSyncApiUrl
NEXT_PUBLIC_LIST_REPOS_API_URL=$listReposApiUrl
"@
    
    $envContent | Out-File -FilePath "$ProjectRoot\frontend\.env" -Encoding UTF8
    
    Write-Info "Frontend .env file updated"
    Write-Host ""
    Write-Host "═══════════════════════════════════════════════════════════════" -ForegroundColor Cyan
    Write-Host "Next Steps:" -ForegroundColor Cyan
    Write-Host "═══════════════════════════════════════════════════════════════" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "1. For local development:" -ForegroundColor Cyan
    Write-Host "   cd frontend; npm install; npm run dev" -ForegroundColor Cyan
    Write-Host "   Then open: http://localhost:3000" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "2. For production deployment with AWS Amplify:" -ForegroundColor Cyan
    Write-Host "   - Go to AWS Amplify Console" -ForegroundColor Cyan
    Write-Host "   - Connect your GitHub repository" -ForegroundColor Cyan
    Write-Host "   - Configure build settings (root: frontend)" -ForegroundColor Cyan
    Write-Host "   - Add environment variables from frontend\.env" -ForegroundColor Cyan
    Write-Host "   - Deploy automatically on git push" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "═══════════════════════════════════════════════════════════════" -ForegroundColor Cyan
}

# Main deployment
try {
    Deploy-Backend
    Write-Info "Deployment complete!"
    
} catch {
    Write-Error-Custom "Deployment failed: $_"
    exit 1
}
