#!/bin/bash
# Deployment script for Documentation Chatbot with GitHub Integration
# Usage: ./scripts/deploy.sh

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Function to print colored output
print_info() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_note() {
    echo -e "${BLUE}[NOTE]${NC} $1"
}

# Function to deploy backend
deploy_backend() {
    print_info "Deploying backend infrastructure..."
    
    cd "$PROJECT_ROOT/backend"
    
    # Install dependencies if needed
    if [ ! -d "node_modules" ]; then
        print_info "Installing backend dependencies..."
        npm install
    fi
    
    # Deploy CDK stack
    print_info "Deploying CDK stack..."
    npx cdk deploy --require-approval never
    
    # Extract outputs
    print_info "Extracting stack outputs..."
    STACK_OUTPUTS=$(aws cloudformation describe-stacks --stack-name DocsChatbotStack --query 'Stacks[0].Outputs' --output json)
    
    # Parse outputs
    CHAT_API_URL=$(echo $STACK_OUTPUTS | jq -r '.[] | select(.OutputKey=="ChatApiUrl") | .OutputValue')
    GITHUB_SYNC_API_URL=$(echo $STACK_OUTPUTS | jq -r '.[] | select(.OutputKey=="GitHubSyncApiUrl") | .OutputValue')
    LIST_REPOS_API_URL=$(echo $STACK_OUTPUTS | jq -r '.[] | select(.OutputKey=="ListReposApiUrl") | .OutputValue')
    
    print_info "Backend deployed successfully!"
    echo ""
    echo "API Endpoints:"
    echo "  Chat API: $CHAT_API_URL"
    echo "  GitHub Sync API: $GITHUB_SYNC_API_URL"
    echo "  List Repos API: $LIST_REPOS_API_URL"
    echo ""
    
    # Update frontend .env file
    print_info "Updating frontend environment variables..."
    cat > "$PROJECT_ROOT/frontend/.env" <<EOF
NEXT_PUBLIC_CHAT_API_URL=$CHAT_API_URL
NEXT_PUBLIC_GITHUB_SYNC_API_URL=$GITHUB_SYNC_API_URL
NEXT_PUBLIC_LIST_REPOS_API_URL=$LIST_REPOS_API_URL
EOF
    
    print_info "Frontend .env file updated"
    echo ""
    print_note "═══════════════════════════════════════════════════════════════"
    print_note "Next Steps:"
    print_note "═══════════════════════════════════════════════════════════════"
    print_note ""
    print_note "1. For local development:"
    print_note "   cd frontend && npm install && npm run dev"
    print_note "   Then open: http://localhost:3000"
    print_note ""
    print_note "2. For production deployment with AWS Amplify:"
    print_note "   - Go to AWS Amplify Console"
    print_note "   - Connect your GitHub repository"
    print_note "   - Configure build settings (root: frontend)"
    print_note "   - Add environment variables from frontend/.env"
    print_note "   - Deploy automatically on git push"
    print_note ""
    print_note "═══════════════════════════════════════════════════════════════"
}

# Main deployment
deploy_backend

print_info "Deployment complete!"
